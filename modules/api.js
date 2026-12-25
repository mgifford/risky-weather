/**
 * API Module
 * Handles all HTTP requests to Open-Meteo services
 */

const API = (() => {
    const BASE_FORECAST = 'https://api.open-meteo.com/v1/forecast';
    const BASE_ARCHIVE = 'https://archive-api.open-meteo.com/v1/archive';
    // Verification reference data is explicitly ERA5. Keep this name fixed so
    // the reference cannot change silently with provider defaults; ERA5 is
    // ECMWF-derived and the UI carries the shared-origin caveat.
    const VERIFICATION_ARCHIVE_MODEL = 'era5';
    const BASE_GEOCODING = 'https://geocoding-api.open-meteo.com/v1/reverse';

    const CONFIG = {
        FORECAST_TIMEOUT: 10000,
        ARCHIVE_TIMEOUT: 15000,
        GEOCODING_TIMEOUT: 5000
    };

    function linkAbort(externalSignal, controller) {
        if (!externalSignal) return () => {};
        if (externalSignal.aborted) {
            controller.abort();
            return () => {};
        }
        const onAbort = () => controller.abort();
        externalSignal.addEventListener('abort', onAbort, { once: true });
        return () => externalSignal.removeEventListener('abort', onAbort);
    }

    // Simple in-memory cache for expensive API responses
    const RESPONSE_CACHE = {
        historicalYears: {},
        historicalNormals: {},
        TTL: 24 * 60 * 60 * 1000, // 24 hours
        NORMALS_TTL: 6 * 60 * 60 * 1000 // 6 hours; bounded below
    };
    const MAX_NORMALS_CACHE_ENTRIES = 24;

    const PROVENANCE_SCHEMA_VERSION = 1;
    const FALLBACK_METRIC_DEFS = {
        tempMax: { field: 'temperature_2m_max', unit: '°C', semantics: 'daily maximum' },
        tempMin: { field: 'temperature_2m_min', unit: '°C', semantics: 'daily minimum' },
        precipProbabilityMax: { field: 'precipitation_probability_max', unit: '%', semantics: 'maximum of preceding-hour probabilities; not a whole-day probability' },
        precipAmount: { field: 'precipitation_sum', unit: 'mm', semantics: 'daily total' },
        snowAmount: { field: 'snowfall_sum', unit: 'cm', semantics: 'daily snowfall' },
        windSpeedMax: { field: 'windspeed_10m_max', unit: 'km/h', semantics: 'daily maximum wind speed' },
        windGustsMax: { field: 'windgusts_10m_max', unit: 'km/h', semantics: 'daily maximum wind gust' },
        weatherCode: { field: 'weather_code', unit: 'wmo code', semantics: 'provider weather code' }
    };

    function forecastMetrics() {
        const source = typeof ModelRegistry !== 'undefined' && ModelRegistry.metrics
            ? ModelRegistry.metrics : FALLBACK_METRIC_DEFS;
        return Object.entries(source).map(([key, spec]) => ({
            key, field: spec.field, unit: spec.unit, semantics: spec.semantics || ''
        }));
    }

    function isValidForecastDate(value) {
        if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
        const date = new Date(`${value}T00:00:00Z`);
        return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
    }

    function validateForecastStructure(data) {
        if (!data || !data.daily || !Array.isArray(data.daily.time)) {
            throw new Error('Forecast response has no daily time series.');
        }
        const seen = new Set();
        for (const date of data.daily.time) {
            if (!isValidForecastDate(date)) throw new Error('Forecast response contains an invalid local date.');
            if (seen.has(date)) throw new Error('Forecast response contains duplicate local dates.');
            seen.add(date);
        }
        if (!data.timezone || typeof data.timezone !== 'string') throw new Error('Forecast response is missing its local timezone.');
        try { new Intl.DateTimeFormat('en-US', { timeZone: data.timezone }).format(0); }
        catch (error) { throw new Error(`Forecast response has an invalid timezone: ${data.timezone}`); }
        return data.daily.time;
    }

    function unitMatches(spec, unit) {
        const actual = String(unit || '').trim().toLowerCase();
        const expected = String(spec.unit || '').trim().toLowerCase();
        return actual === expected || (spec.key === 'weatherCode' && actual === 'wmo code');
    }

    function findSeriesKey(data, spec, modelId, singleModel) {
        const suffixed = `${spec.field}_${modelId}`;
        const hasSuffixed = Array.isArray(data.daily[suffixed]);
        const hasPlain = Array.isArray(data.daily[spec.field]);
        if (singleModel) {
            if (hasSuffixed && hasPlain) throw new Error(`Ambiguous single-model response for ${spec.field}.`);
            if (hasSuffixed) return suffixed;
            if (hasPlain) return spec.field;
            return null;
        }
        if (hasSuffixed) return suffixed;
        if (hasPlain) throw new Error(`Ambiguous unsuffixed response field in a multi-model response: ${spec.field}.`);
        return null;
    }

    function provenanceEntry({ requestedModelId, actualSourceModelId, kind, reason, collectedAt, spec, sourceDescription, sharedWith, fallbackModelId }) {
        const entry = {
            requestedModelId,
            actualSourceModelId,
            provider: 'Open-Meteo Forecast API',
            kind,
            reason,
            collectedAt,
            issuedAt: null,
            units: spec.unit,
            semantics: spec.semantics
        };
        if (sourceDescription) entry.sourceDescription = sourceDescription;
        if (sharedWith) entry.sharedWith = sharedWith;
        if (fallbackModelId) entry.fallbackModelId = fallbackModelId;
        return entry;
    }

    /**
     * Add the per-model, per-date, per-metric provenance record. This function
     * reads only fields that belong to the requested model. A provider-derived
     * probability is never credited to a deterministic model identity.
     */
    function annotateBaseProvenance(data, modelIds, collectedAt) {
        const dates = validateForecastStructure(data);
        const byModel = {};
        const metrics = forecastMetrics();
        for (const modelId of modelIds) {
            const model = typeof ModelRegistry !== 'undefined' ? ModelRegistry.get(modelId) : null;
            byModel[modelId] = {};
            for (const date of dates) byModel[modelId][date] = {};
            for (const spec of metrics) {
                const key = findSeriesKey(data, spec, modelId, modelIds.length === 1);
                if (!key) {
                    for (const date of dates) {
                        byModel[modelId][date][spec.key] = provenanceEntry({
                            requestedModelId: modelId, actualSourceModelId: null, kind: 'missing',
                            reason: 'missing-value', collectedAt, spec
                        });
                    }
                    continue;
                }
                const values = data.daily[key];
                if (values.length !== dates.length) throw new Error(`Forecast series length mismatch for ${key}.`);
                const firstValue = values.find(value => value !== null && value !== undefined);
                if (firstValue !== undefined && !unitMatches(spec, data.daily_units && data.daily_units[key])) {
                    throw new Error(`Incompatible unit for ${key}: ${data.daily_units ? data.daily_units[key] : 'missing'}.`);
                }
                for (let index = 0; index < dates.length; index++) {
                    const value = values[index];
                    if (value === null || value === undefined) {
                        byModel[modelId][dates[index]][spec.key] = provenanceEntry({
                            requestedModelId: modelId, actualSourceModelId: null, kind: 'missing',
                            reason: 'missing-value', collectedAt, spec
                        });
                    } else if (typeof value !== 'number' || !Number.isFinite(value)) {
                        values[index] = null;
                        byModel[modelId][dates[index]][spec.key] = provenanceEntry({
                            requestedModelId: modelId, actualSourceModelId: null, kind: 'unknown',
                            reason: 'invalid-non-finite-value', collectedAt, spec
                        });
                    } else if (spec.key === 'precipProbabilityMax') {
                        byModel[modelId][dates[index]][spec.key] = provenanceEntry({
                            requestedModelId: modelId, actualSourceModelId: null, kind: 'provider-derived',
                            reason: 'provider-derived-probability',
                            sourceDescription: model && model.probabilitySource ? model.probabilitySource : 'provider ensemble-derived probability',
                            collectedAt, spec
                        });
                    } else {
                        byModel[modelId][dates[index]][spec.key] = provenanceEntry({
                            requestedModelId: modelId, actualSourceModelId: modelId, kind: 'native',
                            reason: 'native-requested-model', collectedAt, spec
                        });
                    }
                }
            }
        }
        data.provenance = {
            schemaVersion: PROVENANCE_SCHEMA_VERSION,
            collectedAt,
            issuedAt: null,
            timezone: data.timezone,
            byModel
        };
        return data;
    }

    function modelNeedsFallback(data, modelId) {
        const days = data.provenance && data.provenance.byModel && data.provenance.byModel[modelId];
        if (!days) return true;
        for (const date of Object.keys(days)) {
            for (const entry of Object.values(days[date])) {
                if (entry.kind === 'missing' || entry.kind === 'unknown') return true;
            }
        }
        return false;
    }

    function markFallbackUnavailable(data, modelId) {
        const days = data.provenance && data.provenance.byModel && data.provenance.byModel[modelId];
        if (!days) return;
        for (const date of Object.keys(days)) {
            for (const entry of Object.values(days[date])) {
                if (entry.kind === 'missing' || entry.kind === 'unknown') entry.reason = 'fallback-unavailable';
            }
        }
    }

    function emptyProvenanceEntry(modelId, spec, collectedAt) {
        return provenanceEntry({
            requestedModelId: modelId, actualSourceModelId: null, kind: 'missing',
            reason: 'missing-value', collectedAt, spec
        });
    }

    /**
     * Merge same-family fallback values into only the regional model's missing
     * fields. Dates are aligned by ISO date; valid regional values and the
     * other model are never overwritten. Fallback data may be a single-model
     * response (unsuffixed fields) or the already validated comparator data.
     */
    function applyFallbackToData(baseData, fallbackData, regionalId, fallbackId, options = {}) {
        validateForecastStructure(fallbackData);
        const clone = typeof structuredClone === 'function'
            ? structuredClone(baseData) : JSON.parse(JSON.stringify(baseData));
        const baseDates = baseData.daily.time.slice();
        const fallbackDates = fallbackData.daily.time.slice();
        const allDates = Array.from(new Set([...baseDates, ...fallbackDates])).sort().slice(0, 7);
        const baseIndex = new Map(baseDates.map((date, index) => [date, index]));
        const fallbackIndex = new Map(fallbackDates.map((date, index) => [date, index]));
        const metrics = forecastMetrics();
        for (const key of Object.keys(baseData.daily)) {
            if (key === 'time') continue;
            clone.daily[key] = allDates.map(date => {
                const index = baseIndex.get(date);
                return index === undefined ? null : (baseData.daily[key] && baseData.daily[key][index] !== undefined ? baseData.daily[key][index] : null);
            });
        }
        clone.daily.time = allDates;
        clone.provenance = clone.provenance && clone.provenance.byModel ? clone.provenance : baseData.provenance;
        for (const modelId of Object.keys(clone.provenance.byModel)) {
            for (const date of allDates) {
                if (!clone.provenance.byModel[modelId][date]) {
                    clone.provenance.byModel[modelId][date] = {};
                    for (const spec of metrics) {
                        clone.provenance.byModel[modelId][date][spec.key] = emptyProvenanceEntry(modelId, spec, options.collectedAt || new Date().toISOString());
                    }
                }
            }
        }
        for (const spec of metrics) {
            const regKey = `${spec.field}_${regionalId}`;
            if (!Array.isArray(clone.daily[regKey])) clone.daily[regKey] = new Array(allDates.length).fill(null);
        }
        const fallbackKeys = {};
        for (const spec of metrics) {
            fallbackKeys[spec.key] = findSeriesKey(fallbackData, spec, fallbackId, true);
            if (fallbackKeys[spec.key]) {
                const values = fallbackData.daily[fallbackKeys[spec.key]];
                const first = values.find(value => value !== null && value !== undefined);
                if (first !== undefined && !unitMatches(spec, fallbackData.daily_units && fallbackData.daily_units[fallbackKeys[spec.key]])) {
                    throw new Error(`Incompatible fallback unit for ${fallbackKeys[spec.key]}.`);
                }
                if (values.length !== fallbackData.daily.time.length) throw new Error(`Fallback series length mismatch for ${fallbackKeys[spec.key]}.`);
            }
        }
        for (const date of allDates) {
            const targetIndex = allDates.indexOf(date);
            const base = baseIndex.get(date);
            const fbIndex = fallbackIndex.get(date);
            for (const spec of metrics) {
                const regKey = `${spec.field}_${regionalId}`;
                const current = clone.daily[regKey][targetIndex];
                if (current !== null && current !== undefined) continue;
                const fallbackKey = fallbackKeys[spec.key];
                let fallbackValue = null;
                if (fallbackKey && fbIndex !== undefined) fallbackValue = fallbackData.daily[fallbackKey][fbIndex];
                if (fallbackValue === null || fallbackValue === undefined) continue;
                if (typeof fallbackValue !== 'number' || !Number.isFinite(fallbackValue)) continue;
                clone.daily[regKey][targetIndex] = fallbackValue;
                if (spec.key === 'precipProbabilityMax') {
                    const fallbackModel = typeof ModelRegistry !== 'undefined' ? ModelRegistry.get(fallbackId) : null;
                    clone.provenance.byModel[regionalId][date][spec.key] = provenanceEntry({
                        requestedModelId: regionalId, actualSourceModelId: null, kind: 'provider-derived',
                        reason: 'missing-regional-value', sourceDescription: fallbackModel && fallbackModel.probabilitySource
                            ? fallbackModel.probabilitySource : 'provider ensemble-derived probability',
                        collectedAt: options.collectedAt, sharedWith: options.sharedWith || null, fallbackModelId: fallbackId, spec
                    });
                } else {
                    clone.provenance.byModel[regionalId][date][spec.key] = provenanceEntry({
                        requestedModelId: regionalId, actualSourceModelId: fallbackId, kind: 'fallback',
                        reason: 'missing-regional-value', collectedAt: options.collectedAt,
                        sharedWith: options.sharedWith || null, fallbackModelId: fallbackId, spec
                    });
                }
            }
        }
        return clone;
    }

    async function fetchSingleModelForecast(lat, lon, modelId, externalSignal) {
        const params = new URLSearchParams({
            latitude: lat,
            longitude: lon,
            daily: 'temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,snowfall_sum,windspeed_10m_max,windgusts_10m_max,weather_code',
            models: modelId,
            timezone: 'auto',
            temperature_unit: 'celsius',
            precipitation_unit: 'mm',
            wind_speed_unit: 'kmh'
        });
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), CONFIG.FORECAST_TIMEOUT);
        const detachAbort = linkAbort(externalSignal, controller);
        try {
            const response = await fetch(`${BASE_FORECAST}?${params}`, { signal: controller.signal });
            if (!response.ok) throw new Error(`Fetch failed: ${response.status}`);
            return await response.json();
        } finally {
            clearTimeout(timeoutId);
            detachAbort();
        }
    }

    /**
     * Fetch forecast data for two models. A documented same-family fallback is
     * requested only when a missing/unknown field requires it, for whichever
     * model occupies which column.
     */
    async function fetchForecast(lat, lon, modelA, modelB, isCanada = false, externalSignal = null) {
        const params = new URLSearchParams({
            latitude: lat,
            longitude: lon,
            daily: 'temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,snowfall_sum,windspeed_10m_max,windgusts_10m_max,weather_code',
            models: `${modelA},${modelB}`,
            timezone: 'auto',
            temperature_unit: 'celsius',
            precipitation_unit: 'mm',
            wind_speed_unit: 'kmh'
        });

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), CONFIG.FORECAST_TIMEOUT);
        const detachAbort = linkAbort(externalSignal, controller);

        try {
            const response = await fetch(`${BASE_FORECAST}?${params}`, { signal: controller.signal });
            if (!response.ok) throw new Error(`API returned ${response.status}`);
            let data = await response.json();
            const collectedAt = new Date().toISOString();
            annotateBaseProvenance(data, [modelA, modelB], collectedAt);
            for (const [requested, other] of [[modelA, modelB], [modelB, modelA]]) {
                const fallbackId = typeof ModelRegistry !== 'undefined'
                    ? ModelRegistry.fallbackFor(requested)
                    : (requested === 'gem_regional' ? 'gem_global' : null);
                if (!fallbackId || !modelNeedsFallback(data, requested)) continue;
                const sharedWith = fallbackId === modelA || fallbackId === modelB ? fallbackId : null;
                let fallbackData;
                let fallbackCollectedAt = collectedAt;
                if (sharedWith) {
                    fallbackData = data;
                } else {
                    try {
                        fallbackData = await fetchSingleModelForecast(lat, lon, fallbackId, externalSignal);
                        fallbackCollectedAt = new Date().toISOString();
                    } catch (fallbackError) {
                        console.warn(`${fallbackId} fallback fetch failed: ${fallbackError.message}`);
                        markFallbackUnavailable(data, requested);
                        continue;
                    }
                }
                data = applyFallbackToData(data, fallbackData, requested, fallbackId, {
                    sharedWith, collectedAt: fallbackCollectedAt, comparatorId: other
                });
            }
            return data;
        } catch (error) {
            throw new Error(`Forecast fetch failed: ${error.message}`);
        } finally {
            clearTimeout(timeoutId);
            detachAbort();
        }
    }

    /**
     * Compatibility helper for tests and callers that already hold a regional
     * response and a fallback response. fetchForecast is the normal entrypoint.
     */
    function blendForecasts(regionalData, globalData, regionalId = 'gem_regional', fallbackId = 'gem_global', comparatorId = null) {
        const base = typeof structuredClone === 'function'
            ? structuredClone(regionalData) : JSON.parse(JSON.stringify(regionalData));
        const modelIds = [regionalId];
        if (comparatorId) modelIds.push(comparatorId);
        if (!base.provenance || !base.provenance.byModel) {
            annotateBaseProvenance(base, modelIds, new Date().toISOString());
        }
        return applyFallbackToData(base, globalData, regionalId, fallbackId, {
            collectedAt: new Date().toISOString()
        });
    }

    /**
     * Fetch historical data for accuracy verification
     */
    async function fetchHistoricalDay(lat, lon, date) {
        const params = new URLSearchParams({
            latitude: lat,
            longitude: lon,
            start_date: date,
            end_date: date,
            daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum,rain_sum,snowfall_sum',
            timezone: 'auto',
            temperature_unit: 'celsius',
            precipitation_unit: 'mm',
            models: VERIFICATION_ARCHIVE_MODEL
        });

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), CONFIG.ARCHIVE_TIMEOUT);

        try {
            const response = await fetch(`${BASE_ARCHIVE}?${params}`, { signal: controller.signal });
            if (!response.ok) throw new Error(`API returned ${response.status}`);
            return await response.json();
        } catch (error) {
            throw new Error(`Historical day fetch failed: ${error.message}`);
        } finally {
            clearTimeout(timeoutId);
        }
    }

    /**
     * Fetch 74 years of historical data for warming stripes
     * Large request but cacheable locally
     */
    async function fetchHistoricalYears(lat, lon, startYear = 1950, endYear = 2023) {
        const cacheKey = `${lat},${lon},${startYear},${endYear}`;
        const cached = RESPONSE_CACHE.historicalYears[cacheKey];
        if (cached && (Date.now() - cached.timestamp) < RESPONSE_CACHE.TTL) {
            console.log(`[CACHE HIT] fetchHistoricalYears for ${cacheKey}`);
            return cached.data;
        }

        const params = new URLSearchParams({
            latitude: lat,
            longitude: lon,
            start_date: `${startYear}-01-01`,
            end_date: `${endYear}-12-31`,
            daily: 'temperature_2m_mean',
            timezone: 'auto'
        });

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), CONFIG.ARCHIVE_TIMEOUT);

        try {
            const response = await fetch(`${BASE_ARCHIVE}?${params}`, { signal: controller.signal });
            if (!response.ok) {
                // Handle rate limiting explicitly
                if (response.status === 429) {
                    console.warn('Historical years fetch rate limited (429)');
                    return { rateLimited: true };
                }
                throw new Error(`API returned ${response.status}`);
            }
            const data = await response.json();
            RESPONSE_CACHE.historicalYears[cacheKey] = { data, timestamp: Date.now() };
            console.log(`[CACHE SET] fetchHistoricalYears for ${cacheKey}`);
            return data;
        } catch (error) {
            console.error(`Historical years fetch failed: ${error.message}`);
            return null;
        } finally {
            clearTimeout(timeoutId);
        }
    }

    /**
     * Fetch historical highs/lows for today's date across past years
     * Returns average, record high, and record low for comparison
     */
    async function fetchHistoricalNormals(lat, lon, monthDay, yearsBack = 10) {
        const today = new Date();
        const currentYear = today.getFullYear();
        const startYear = currentYear - yearsBack;
        const endDate = today.toISOString().split('T')[0];
        const cacheKey = `${Number(lat).toFixed(2)},${Number(lon).toFixed(2)}|${monthDay}|${yearsBack}|${currentYear}`;
        const cached = RESPONSE_CACHE.historicalNormals[cacheKey];
        if (cached && (Date.now() - cached.timestamp) < RESPONSE_CACHE.NORMALS_TTL) {
            return cached.data;
        }

        // Fetch a date range covering the last N years, including current year to calculate recent averages
        const params = new URLSearchParams({
            latitude: lat,
            longitude: lon,
            start_date: `${startYear}-01-01`,
            end_date: endDate,
            daily: 'temperature_2m_max,temperature_2m_min',
            timezone: 'auto'
        });

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), CONFIG.ARCHIVE_TIMEOUT);

        try {
            const response = await fetch(`${BASE_ARCHIVE}?${params}`, { signal: controller.signal });
            if (!response.ok) {
                if (response.status === 429) {
                    console.warn('Historical normals fetch rate limited (429)');
                    return { rateLimited: true };
                }
                throw new Error(`API returned ${response.status}`);
            }

            const data = await response.json();
            const times = data.daily?.time || [];
            const highsAll = data.daily?.temperature_2m_max || [];
            const lowsAll = data.daily?.temperature_2m_min || [];

            if (!times.length || !highsAll.length || !lowsAll.length) return null;

            const entries = times.map((t, i) => ({
                dateStr: t,
                date: new Date(`${t}T00:00:00Z`),
                month: Number(t.slice(5, 7)),
                day: Number(t.slice(8, 10)),
                high: highsAll[i],
                low: lowsAll[i]
            }));

            const targetMD = monthDay; // MM-DD
            const targetMonth = Number(monthDay.slice(0, 2));
            const targetDay = Number(monthDay.slice(3));
            const prevMonth = targetMonth === 1 ? 12 : targetMonth - 1;

            const todayBaseline = computeDayStats(entries, targetMD, currentYear);
            const rollingBaseline = computeRollingWindow(entries, targetMonth, targetDay, currentYear);
            const recent31 = computeRecentWindow(entries, today, 31);
            const monthStats = computeMonthlyStats(entries, targetMonth, prevMonth, currentYear);

            const result = {
                today: todayBaseline,
                rolling31: {
                    baseline: rollingBaseline,
                    recent: recent31,
                    windowDays: 31
                },
                month: monthStats
            };
            RESPONSE_CACHE.historicalNormals[cacheKey] = { data: result, timestamp: Date.now() };
            const keys = Object.keys(RESPONSE_CACHE.historicalNormals);
            if (keys.length > MAX_NORMALS_CACHE_ENTRIES) {
                keys.sort((a, b) => RESPONSE_CACHE.historicalNormals[a].timestamp - RESPONSE_CACHE.historicalNormals[b].timestamp)
                    .slice(0, keys.length - MAX_NORMALS_CACHE_ENTRIES)
                    .forEach(key => delete RESPONSE_CACHE.historicalNormals[key]);
            }
            return result;
        } catch (error) {
            console.error(`Historical normals fetch failed: ${error.message}`);
            return null;
        } finally {
            clearTimeout(timeoutId);
        }
    }

    function computeStats(list) {
        const highs = list.map(e => e.high).filter(v => v != null);
        const lows = list.map(e => e.low).filter(v => v != null);
        if (!highs.length || !lows.length) return null;
        return {
            avgHigh: highs.reduce((a, b) => a + b, 0) / highs.length,
            avgLow: lows.reduce((a, b) => a + b, 0) / lows.length,
            recordHigh: Math.max(...highs),
            recordLow: Math.min(...lows),
            yearsOfData: highs.length
        };
    }

    function computeDayStats(entries, targetMD, currentYear) {
        const dayEntries = entries.filter(e => e.dateStr.slice(5) === targetMD && e.date.getFullYear() <= currentYear - 1);
        return computeStats(dayEntries);
    }

    function computeRollingWindow(entries, month, day, currentYear) {
        const windowKeys = buildWindowKeys(month, day, 15);
        const windowEntries = entries.filter(e => windowKeys.has(e.dateStr.slice(5)) && e.date.getFullYear() <= currentYear - 1);
        return computeStats(windowEntries);
    }

    function computeRecentWindow(entries, today, days) {
        const cutoff = new Date(today);
        cutoff.setDate(cutoff.getDate() - (days - 1));
        const recentEntries = entries.filter(e => e.date >= cutoff && e.date <= today && e.date.getFullYear() === today.getFullYear());
        return computeStats(recentEntries);
    }

    function computeMonthlyStats(entries, currentMonth, prevMonth, currentYear) {
        const prevActual = entries.filter(e => e.date.getFullYear() === currentYear && e.month === prevMonth);
        const prevBaseline = entries.filter(e => e.month === prevMonth && e.date.getFullYear() <= currentYear - 1);

        const currentBaseline = entries.filter(e => e.month === currentMonth && e.date.getFullYear() <= currentYear - 1);

        return {
            previous: {
                month: prevMonth,
                actual: computeStats(prevActual),
                baseline: computeStats(prevBaseline)
            },
            current: {
                month: currentMonth,
                baseline: computeStats(currentBaseline)
            }
        };
    }

    function buildWindowKeys(month, day, span) {
        const base = new Date(Date.UTC(2001, month - 1, day));
        const keys = new Set();
        for (let offset = -span; offset <= span; offset++) {
            const d = new Date(base);
            d.setUTCDate(base.getUTCDate() + offset);
            const m = String(d.getUTCMonth() + 1).padStart(2, '0');
            const dd = String(d.getUTCDate()).padStart(2, '0');
            keys.add(`${m}-${dd}`);
        }
        return keys;
    }

    /**
     * Fetch Environment Canada (ECCC) Almanac averages/extremes for a station and month-day.
     * Placeholder implementation using a CSV pattern; returns null if unavailable.
     */
    async function fetchECCCAlmanac(stationId, month, day) {
        try {
            const url = `https://climate.weather.gc.ca/climate_data/bulk_data_e.html?format=csv&stationID=${stationId}&timeframe=3`;
            const resp = await fetch(url, { signal: AbortSignal.timeout(5000) });
            if (!resp.ok) throw new Error(`ECCC almanac fetch failed: ${resp.status}`);
            const text = await resp.text();
            const lines = text.split(/\r?\n/);
            const md = `${month}-${String(day).padStart(2,'0')}`;
            const target = lines.find(l => l.includes(md));
            if (!target) return null;
            const cols = target.split(',');
            return {
                date: md,
                avgHigh: parseFloat(cols[5] || 'NaN'),
                avgLow: parseFloat(cols[6] || 'NaN'),
                recHigh: parseFloat(cols[7] || 'NaN'),
                recLow: parseFloat(cols[8] || 'NaN')
            };
        } catch (e) {
            console.warn('ECCC almanac unavailable or endpoint changed:', e.message);
            return null;
        }
    }

    // GDACS integration removed.

    /**
     * Reverse geocode to get city name from coordinates
     * Uses Open-Meteo primary, falls back to Nominatim if needed
     */
    async function getCityName(lat, lon) {
        // If running from file:// or origin null, skip Open-Meteo reverse geocoding (CORS)
        const isFileProtocol = typeof window !== 'undefined' && window.location && window.location.protocol === 'file:';
        const originIsNull = typeof window !== 'undefined' && window.location && (window.location.origin === 'null' || window.location.origin === 'about:blank');

        // Prefer a quick IP-based lookup first (works without extra API key)
        try {
            const ipResp = await fetch('https://ipwho.is/');
            if (ipResp.ok) {
                const ipData = await ipResp.json();
                if (ipData && ipData.city) {
                    // Add region/state if available (format: "City-Region")
                    const region = ipData.region_code || ipData.region;
                    if (region) {
                        return `${ipData.city}-${region}`;
                    }
                    return ipData.city;
                }
            }
        } catch (err) {
            // ignore ipwho.is failures, move to other fallbacks
        }

        if (!isFileProtocol && !originIsNull) {
            // Try Open-Meteo first
            const params = new URLSearchParams({
                latitude: lat,
                longitude: lon,
                count: 1,
                language: 'en',
                format: 'json'
            });

            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), CONFIG.GEOCODING_TIMEOUT);

            try {
                const response = await fetch(`${BASE_GEOCODING}?${params}`, { signal: controller.signal });
                if (response.ok) {
                    const data = await response.json();
                    if (data.results?.[0]) {
                        clearTimeout(timeoutId);
                        const result = data.results[0];
                        const name = result.name;
                        // Add region/admin1 if available (format: "City-Region")
                        const region = result.admin1 || result.country_code;
                        if (region && region !== name) {
                            return `${name}-${region}`;
                        }
                        return name;
                    }
                }
            } catch (error) {
                console.error(`Open-Meteo geocoding failed: ${error.message}`);
            } finally {
                clearTimeout(timeoutId);
            }
        }

        // Fallback: Try Nominatim (OpenStreetMap)
        try {
            const nominatimUrl = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}`;
            const response = await fetch(nominatimUrl);
            if (response.ok) {
                const data = await response.json();
                // Try to get city, town, or village name
                const name = data.address?.city ||
                           data.address?.town ||
                           data.address?.village ||
                           data.address?.county ||
                           null;
                if (name) {
                    // Add state/region if available (format: "City-Region")
                    const region = data.address?.state || data.address?.county || data.address?.country_code?.toUpperCase();
                    if (region && region !== name) {
                        return `${name}-${region}`;
                    }
                    return name;
                }
            }
        } catch (error) {
            console.error(`Nominatim geocoding failed: ${error.message}`);
        }

        // Final fallback: Generate approximate location name from coordinates
        const latDir = lat > 0 ? 'N' : 'S';
        const lonDir = lon > 0 ? 'E' : 'W';
        const absLat = Math.abs(lat).toFixed(2);
        const absLon = Math.abs(lon).toFixed(2);
        return `${absLat}°${latDir} ${absLon}°${lonDir}`;
    }

    /**
     * Fetch actual weather data for a specific date range
     * Used to verify forecast accuracy against what actually happened
     */
    async function fetchActualWeather(lat, lon, startDate, endDate = null) {
        const end = endDate || startDate;
        const params = new URLSearchParams({
            latitude: lat,
            longitude: lon,
            start_date: startDate,
            end_date: end,
            daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum,rain_sum,snowfall_sum',
            timezone: 'auto',
            temperature_unit: 'celsius',
            precipitation_unit: 'mm',
            models: VERIFICATION_ARCHIVE_MODEL
        });

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), CONFIG.ARCHIVE_TIMEOUT);

        try {
            const url = `${BASE_ARCHIVE}?${params}`;
            console.log(`Fetching actual weather: ${url}`);
            const response = await fetch(url, { signal: controller.signal });
            if (!response.ok) throw new Error(`API returned ${response.status}`);
            const data = await response.json();
            console.log(`Got actual weather for ${startDate}:`, data);
            return data;
        } catch (error) {
            console.warn(`Actual weather fetch failed for ${startDate}: ${error.message}`);
            return null;
        } finally {
            clearTimeout(timeoutId);
        }
    }

    /**
     * Fetch current weather conditions
     * Returns temperature, weather code, and other current conditions
     * Note: Open-Meteo returns single observation, not model-specific data
     */
    async function fetchCurrentWeather(lat, lon, externalSignal = null) {
        const params = new URLSearchParams({
            latitude: lat,
            longitude: lon,
            current: 'temperature_2m,weather_code,relative_humidity_2m,apparent_temperature,precipitation,wind_speed_10m',
            timezone: 'auto'
        });

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), CONFIG.FORECAST_TIMEOUT);
        const detachAbort = linkAbort(externalSignal, controller);

        try {
            const response = await fetch(`${BASE_FORECAST}?${params}`, { signal: controller.signal });
            if (!response.ok) throw new Error(`API returned ${response.status}`);
            const data = await response.json();
            return data;
        } catch (error) {
            if (!externalSignal || !externalSignal.aborted) {
                console.warn(`Current weather fetch failed: ${error.message}`);
            }
            return null;
        } finally {
            clearTimeout(timeoutId);
            detachAbort();
        }
    }

    /**
     * Fetch current weather from Environment Canada for Canadian locations
     * Uses GeoJSON stations API to find nearest weather station
     * Returns standardized current weather object
     */
    async function fetchEnvironmentCanadaWeather(lat, lon) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), CONFIG.FORECAST_TIMEOUT);

        try {
            // Step 1: Find the nearest weather station
            const geoUrl = `https://api.weather.gc.ca/collections/stations/items?limit=10&f=json`;
            const geoResponse = await fetch(geoUrl, { signal: controller.signal });
            if (!geoResponse.ok) throw new Error(`GeoJSON API returned ${geoResponse.status}`);
            const geoData = await geoResponse.json();

            // Find nearest station by calculating distance
            let nearestStation = null;
            let minDistance = Infinity;

            if (geoData.features) {
                for (const feature of geoData.features) {
                    const [stationLon, stationLat] = feature.geometry.coordinates;
                    const dx = stationLon - lon;
                    const dy = stationLat - lat;
                    const distance = Math.sqrt(dx * dx + dy * dy);

                    if (distance < minDistance) {
                        minDistance = distance;
                        nearestStation = feature.properties.id;
                    }
                }
            }

            if (!nearestStation) throw new Error('No weather station found');

            // Step 2: Fetch current conditions from the nearest station
            const wxUrl = `https://api.weather.gc.ca/collections/weather-observations-daily-results/items?station_id=${nearestStation}&limit=1&f=json`;
            const wxResponse = await fetch(wxUrl, { signal: controller.signal });
            if (!wxResponse.ok) throw new Error(`Weather API returned ${wxResponse.status}`);
            const wxData = await wxResponse.json();

            if (!wxData.features || wxData.features.length === 0) {
                throw new Error('No weather data for station');
            }

            // Convert EC data to format similar to Open-Meteo for comparison
            const obs = wxData.features[0].properties;
            return {
                source: 'environment_canada',
                current: {
                    time: obs.date_obs || new Date().toISOString(),
                    temperature_2m: obs.mean_temp !== null ? obs.mean_temp : null,
                    relative_humidity_2m: obs.rel_humidity !== null ? obs.rel_humidity : null,
                    precipitation: obs.precip_total !== null ? obs.precip_total : null,
                    wind_speed_10m: obs.wind_spd !== null ? obs.wind_spd : null,
                    // Weather code mapping (simplified)
                    weather_code: mapECWeatherCode(obs.weather_code)
                },
                station_id: nearestStation
            };
        } catch (error) {
            console.warn(`Environment Canada fetch failed: ${error.message}`);
            return null;
        } finally {
            clearTimeout(timeoutId);
        }
    }

    /**
     * Map Environment Canada weather codes to WMO codes for consistency
     */
    function mapECWeatherCode(ecCode) {
        // Simplified mapping - EC uses different codes
        // For now, return null to indicate we don't have a reliable mapping
        return null;
    }

    return {
        fetchForecast,
        fetchHistoricalDay,
        fetchHistoricalYears,
        fetchHistoricalNormals,
        getCityName,
        fetchECCCAlmanac,
        fetchActualWeather,
        fetchCurrentWeather,
        fetchEnvironmentCanadaWeather,
        blendForecasts
    };
})();
