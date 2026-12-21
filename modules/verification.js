/**
 * Verification Module
 * Pure scoring, validation and record-normalisation helpers for forecast
 * verification. No DOM, network or storage access belongs in this file.
 *
 * Scientific contract (see VERIFICATION_METHODOLOGY.md):
 *  - A probability is scored only when it is the probability of the exact
 *    binary event that the observation records. Brier score is (p - y)^2.
 *  - Amounts and temperatures are scored with absolute error in their own
 *    units. A probability is never compared with an amount.
 *  - Missing or invalid values are unscored. Zero is a valid value.
 *  - The Open-Meteo `precipitation_probability_max` field is the maximum of
 *    hourly probabilities for the local day. It is NOT a day-level
 *    "will it rain?" probability, so it is displayed but not Brier-scored.
 */

const Verification = (() => {
    'use strict';

    const SCHEMA_VERSION = 2;
    const VERIFICATION_SCHEMA_VERSION = 1;

    // Metrics that the live pipeline is allowed to score. Every entry names
    // both the Open-Meteo daily field and the internal, unit-suffixed value.
    const METRICS = {
        tempMax: {
            field: 'temperature_2m_max',
            recordField: 'tempMax',
            actualField: 'temperature_2m_max',
            label: 'Daily maximum temperature',
            unit: '°C',
            kind: 'temperature'
        },
        tempMin: {
            field: 'temperature_2m_min',
            recordField: 'tempMin',
            actualField: 'temperature_2m_min',
            label: 'Daily minimum temperature',
            unit: '°C',
            kind: 'temperature'
        },
        precipAmount: {
            field: 'precipitation_sum',
            recordField: 'precipAmount',
            actualField: 'precipitation_sum',
            label: 'Total precipitation amount',
            unit: 'mm',
            kind: 'amount'
        }
    };

    // Display-only fields captured in v2 records for transparency and future
    // verification phases. They are not used for scoring today.
    const DISPLAY_FIELDS = {
        precipProbabilityMax: 'precipitation_probability_max',
        snowAmount: 'snowfall_sum',
        windSpeedMax: 'windspeed_10m_max',
        windGustsMax: 'windgusts_10m_max',
        weatherCode: 'weather_code'
    };

    const PROBABILITY_SEMANTICS = {
        field: 'precipitation_probability_max',
        unit: '%',
        aggregation: 'maximum of the hourly precipitation probabilities for the local calendar day',
        event: null,
        scored: false,
        reason: 'The provider field is a maximum hourly probability, not a probability for a defined whole-day event. Label it as such and do not Brier-score it.'
    };

    function isFiniteNumber(value) {
        return typeof value === 'number' && Number.isFinite(value);
    }

    function isValidLatLon(lat, lon) {
        return isFiniteNumber(lat) && isFiniteNumber(lon) &&
            lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
    }

    function isValidDateString(value) {
        if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
        const [y, m, d] = value.split('-').map(Number);
        const date = new Date(Date.UTC(y, m - 1, d));
        return date.getUTCFullYear() === y &&
            date.getUTCMonth() === m - 1 &&
            date.getUTCDate() === d;
    }

    function isValidTimeZone(timeZone) {
        if (typeof timeZone !== 'string' || !timeZone) return false;
        try {
            new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date());
            return true;
        } catch (error) {
            return false;
        }
    }

    /**
     * Local calendar date (YYYY-MM-DD) of an instant in an IANA time zone.
     * Falls back to the UTC date only when the zone is missing/invalid.
     */
    function localDate(input, timeZone) {
        const date = input instanceof Date ? input : new Date(input);
        if (!Number.isFinite(date.getTime())) return null;
        const zone = isValidTimeZone(timeZone) ? timeZone : 'UTC';
        try {
            const parts = new Intl.DateTimeFormat('en-CA', {
                timeZone: zone,
                year: 'numeric',
                month: '2-digit',
                day: '2-digit'
            }).formatToParts(date);
            const values = {};
            for (const part of parts) values[part.type] = part.value;
            return `${values.year}-${values.month}-${values.day}`;
        } catch (error) {
            return date.toISOString().slice(0, 10);
        }
    }

    /** Whole-day difference between two valid YYYY-MM-DD dates. */
    function daysBetween(startDate, endDate) {
        if (!isValidDateString(startDate) || !isValidDateString(endDate)) return null;
        const start = Date.parse(startDate + 'T00:00:00Z');
        const end = Date.parse(endDate + 'T00:00:00Z');
        return Math.round((end - start) / 86400000);
    }

    /**
     * A forecast day is complete only after its local calendar date has
     * ended in the forecast location's own time zone. Never use the browser
     * time zone or the UTC date shortcut here.
     */
    function isDayComplete(validDate, timeZone, now) {
        if (!isValidDateString(validDate)) return false;
        const today = localDate(now instanceof Date ? now : new Date(now), timeZone);
        if (!today) return false;
        return validDate < today;
    }

    /** Brier score for a probability in [0, 1] and a binary outcome. */
    function brierScore(probability, occurred) {
        if (!isFiniteNumber(probability) || probability < 0 || probability > 1) return null;
        if (occurred !== true && occurred !== false) return null;
        const outcome = occurred ? 1 : 0;
        return (probability - outcome) * (probability - outcome);
    }

    /** Absolute error in the original units of the metric. */
    function absoluteError(predicted, actual) {
        if (!isFiniteNumber(predicted) || !isFiniteNumber(actual)) return null;
        return Math.abs(predicted - actual);
    }

    /**
     * Summarise a list of score values. Missing (null/undefined/non-finite)
     * values are counted as excluded, never silently treated as zero.
     */
    function summarize(values) {
        let count = 0;
        let sum = 0;
        let excluded = 0;
        for (const value of values || []) {
            if (isFiniteNumber(value)) {
                count++;
                sum += value;
            } else {
                excluded++;
            }
        }
        return {
            count,
            excluded,
            mean: count > 0 ? sum / count : null
        };
    }

    function locationKey(lat, lon) {
        if (!isValidLatLon(lat, lon)) return null;
        return `${Number(lat.toFixed(3))},${Number(lon.toFixed(3))}`;
    }

    function toNumberOrNull(value) {
        return isFiniteNumber(value) ? value : null;
    }

    /**
     * Build the v2 forecast record from an Open-Meteo forecast response.
     * The original numeric values are captured before any display formatting.
     */
    function buildForecastRecord({ data, config, lat, lon, city = '', country = '', now = new Date() }) {
        if (!data || !data.daily || !Array.isArray(data.daily.time)) {
            throw new Error('Cannot build a forecast record without daily time data');
        }
        if (!isValidLatLon(lat, lon)) throw new Error('Invalid coordinates');
        if (!config || !config.modelA || !config.modelB) throw new Error('Missing model identifiers');

        const collected = now instanceof Date ? now : new Date(now);
        if (!Number.isFinite(collected.getTime())) throw new Error('Invalid collection time');

        const timezone = isValidTimeZone(data.timezone) ? data.timezone : 'UTC';
        const savedDate = localDate(collected, timezone);
        const provenanceByModel = data.provenance && data.provenance.byModel ? data.provenance.byModel : null;

        function modelDays(modelId) {
            const modelProvenance = provenanceByModel && provenanceByModel[modelId] ? provenanceByModel[modelId] : null;
            return data.daily.time.map((date, index) => {
                if (!isValidDateString(date)) return null;
                const day = {
                    date,
                    leadDays: daysBetween(savedDate, date),
                    tempMax: toNumberOrNull(data.daily[`temperature_2m_max_${modelId}`]?.[index]),
                    tempMin: toNumberOrNull(data.daily[`temperature_2m_min_${modelId}`]?.[index]),
                    precipProbabilityMax: toNumberOrNull(data.daily[`precipitation_probability_max_${modelId}`]?.[index]),
                    precipAmount: toNumberOrNull(data.daily[`precipitation_sum_${modelId}`]?.[index]),
                    snowAmount: toNumberOrNull(data.daily[`snowfall_sum_${modelId}`]?.[index]),
                    windSpeedMax: toNumberOrNull(data.daily[`windspeed_10m_max_${modelId}`]?.[index]),
                    windGustsMax: toNumberOrNull(data.daily[`windgusts_10m_max_${modelId}`]?.[index]),
                    weatherCode: toNumberOrNull(data.daily[`weather_code_${modelId}`]?.[index]),
                    provenance: {}
                };
                const dayProvenance = modelProvenance ? (modelProvenance[date] || {}) : {};
                for (const field of ['tempMax', 'tempMin', 'precipProbabilityMax', 'precipAmount', 'snowAmount', 'windSpeedMax', 'windGustsMax', 'weatherCode']) {
                    if (dayProvenance[field]) day.provenance[field] = dayProvenance[field];
                }
                return day;
            }).filter(day => day !== null);
        }

        const daysA = modelDays(config.modelA);
        const daysB = modelDays(config.modelB);
        // Keep a stable, date-aligned union. Missing model days remain absent
        // instead of being filled with zeroes or another model's values.
        const allDates = Array.from(new Set([...daysA, ...daysB].map(day => day.date))).sort();
        function align(days) {
            const byDate = new Map(days.map(day => [day.date, day]));
            return allDates.map(date => byDate.get(date)).filter(Boolean);
        }
        const alignedA = align(daysA);
        const alignedB = align(daysB);

        return {
            schemaVersion: SCHEMA_VERSION,
            savedDate,
            collectedAt: collected.toISOString(),
            lat: Number(lat),
            lon: Number(lon),
            location: {
                key: locationKey(lat, lon),
                lat: Number(lat),
                lon: Number(lon),
                city: city || '',
                country: country || '',
                timezone
            },
            timezone,
            source: {
                provider: 'Open-Meteo Forecast API',
                url: 'https://open-meteo.com/en/docs',
                retrievedAt: collected.toISOString(),
                modelRunTime: null,
                note: 'The forecast response does not expose an exact model run time; collectedAt is the retrieval time.'
            },
            probabilitySemantics: PROBABILITY_SEMANTICS,
            forecasts: {
                modelA: { id: config.modelA, name: config.nameA || config.modelA, days: alignedA },
                modelB: { id: config.modelB, name: config.nameB || config.modelB, days: alignedB }
            },
            provenanceSchemaVersion: data.provenance && Number.isFinite(data.provenance.schemaVersion)
                ? data.provenance.schemaVersion : null,
            simulation: false,
            legacy: false
        };
    }

    /** Mark a pre-v7 record as legacy/unverified without discarding it. */
    function markLegacyRecord(record) {
        if (!record || typeof record !== 'object') return null;
        return {
            ...record,
            schemaVersion: 0,
            legacy: true,
            verificationEligible: false,
            legacyNote: 'Saved by an earlier version. Location, probability window, units or provenance may be ambiguous, so this record is kept for reference only and is not scored.'
        };
    }

    /**
     * A record is eligible for verification only when it came from the v2
     * pipeline, is not a simulation, and carries the identity fields needed
     * to compare it with the right location and time zone.
     */
    function isVerificationEligible(record) {
        if (!record || record.schemaVersion !== SCHEMA_VERSION) return false;
        if (record.legacy || record.simulation) return false;
        if (!record.location || !record.location.key || !isValidTimeZone(record.location.timezone)) return false;
        if (!record.forecasts || !record.forecasts.modelA || !record.forecasts.modelB) return false;
        if (!record.forecasts.modelA.id || !record.forecasts.modelB.id) return false;
        return true;
    }

    function findDay(record, modelKey, date) {
        const days = record?.forecasts?.[modelKey]?.days;
        if (!Array.isArray(days)) return null;
        return days.find(day => day.date === date) || null;
    }

    /**
     * Convert an Open-Meteo archive response into the actual-observation
     * shape used by evaluateDay. Arrays are looked up by date explicitly.
     */
    function extractActuals(archiveResponse, date, fetchedAt = new Date().toISOString()) {
        if (!archiveResponse || !archiveResponse.daily || !Array.isArray(archiveResponse.daily.time)) return null;
        const index = archiveResponse.daily.time.indexOf(date);
        if (index === -1) return null;
        const daily = archiveResponse.daily;
        const actual = {
            date,
            tempMaxC: toNumberOrNull(daily.temperature_2m_max?.[index]),
            tempMinC: toNumberOrNull(daily.temperature_2m_min?.[index]),
            precipitationSumMm: toNumberOrNull(daily.precipitation_sum?.[index]),
            rainSumMm: toNumberOrNull(daily.rain_sum?.[index]),
            snowfallSumCm: toNumberOrNull(daily.snowfall_sum?.[index]),
            source: {
                provider: 'Open-Meteo Historical Weather API',
                url: 'https://open-meteo.com/en/docs/historical-weather-api',
                fetchedAt,
                dataKind: 'reanalysis / modelled historical data, not a direct station observation'
            }
        };
        const hasAnyValue = [actual.tempMaxC, actual.tempMinC, actual.precipitationSumMm]
            .some(value => isFiniteNumber(value));
        return hasAnyValue ? actual : null;
    }

    /**
     * Evaluate one forecast day against one observed day.
     * Returns structured per-metric results. A metric is only "scored" when
     * both models and the observation have valid finite values; a model that
     * is missing data is not declared the loser.
     */
    function evaluateDay(record, date, actual, verifiedAt = new Date()) {
        if (!isVerificationEligible(record)) return null;
        if (!actual) return null;

        const dayA = findDay(record, 'modelA', date);
        const dayB = findDay(record, 'modelB', date);
        if (!dayA && !dayB) return null;

        const actualByMetric = {
            tempMax: actual.tempMaxC,
            tempMin: actual.tempMinC,
            precipAmount: actual.precipitationSumMm
        };
        const metrics = {};
        const sourceFor = (day, key) => {
            const entry = day && day.provenance && day.provenance[key];
            if (!entry || typeof entry !== 'object') return { id: null, kind: 'unknown' };
            return { id: entry.actualSourceModelId || null, kind: entry.kind || 'unknown' };
        };

        for (const key of Object.keys(METRICS)) {
            const predictedA = dayA ? dayA[METRICS[key].recordField] : null;
            const predictedB = dayB ? dayB[METRICS[key].recordField] : null;
            const observed = actualByMetric[key];
            const errorA = absoluteError(predictedA, observed);
            const errorB = absoluteError(predictedB, observed);
            const sourceA = sourceFor(dayA, key);
            const sourceB = sourceFor(dayB, key);
            let exclusion = null;
            if (!isFiniteNumber(observed)) exclusion = 'missing-observation';
            else if (!isFiniteNumber(predictedA) || !isFiniteNumber(predictedB)) exclusion = 'missing-prediction';
            else if (!sourceA.id || !sourceB.id) exclusion = 'unknown-source';
            else if (sourceA.id === sourceB.id) exclusion = 'shared-source';
            const comparable = exclusion === null;
            let closer = null;
            if (comparable && errorA !== null && errorB !== null) {
                closer = errorA < errorB ? 'A' : errorB < errorA ? 'B' : 'tie';
            }
            metrics[key] = {
                label: METRICS[key].label,
                unit: METRICS[key].unit,
                actual: isFiniteNumber(observed) ? observed : null,
                predictions: { A: isFiniteNumber(predictedA) ? predictedA : null, B: isFiniteNumber(predictedB) ? predictedB : null },
                errors: { A: errorA, B: errorB },
                closer,
                actualSourceA: sourceA.id,
                actualSourceB: sourceB.id,
                sourceKindA: sourceA.kind,
                sourceKindB: sourceB.kind,
                comparable,
                exclusion
            };
        }

        const pA = dayA ? dayA.precipProbabilityMax : null;
        const pB = dayB ? dayB.precipProbabilityMax : null;

        let observationStatus = 'unavailable';
        if (isFiniteNumber(actual.tempMaxC) || isFiniteNumber(actual.tempMinC) || isFiniteNumber(actual.precipitationSumMm)) {
            observationStatus = 'available';
        }

        return {
            schemaVersion: VERIFICATION_SCHEMA_VERSION,
            recordId: record.id,
            locationKey: record.location.key,
            date,
            savedDate: record.savedDate,
            collectedAt: record.collectedAt,
            leadDays: dayA && isFiniteNumber(dayA.leadDays) ? dayA.leadDays : (dayB ? dayB.leadDays : null),
            models: {
                A: { id: record.forecasts.modelA.id, name: record.forecasts.modelA.name, provenance: dayA && dayA.provenance ? dayA.provenance : {} },
                B: { id: record.forecasts.modelB.id, name: record.forecasts.modelB.name, provenance: dayB && dayB.provenance ? dayB.provenance : {} }
            },
            observation: {
                status: observationStatus,
                tempMaxC: isFiniteNumber(actual.tempMaxC) ? actual.tempMaxC : null,
                tempMinC: isFiniteNumber(actual.tempMinC) ? actual.tempMinC : null,
                precipitationSumMm: isFiniteNumber(actual.precipitationSumMm) ? actual.precipitationSumMm : null,
                rainSumMm: isFiniteNumber(actual.rainSumMm) ? actual.rainSumMm : null,
                snowfallSumCm: isFiniteNumber(actual.snowfallSumCm) ? actual.snowfallSumCm : null,
                source: actual.source || null
            },
            metrics,
            probability: {
                A: isFiniteNumber(pA) ? pA : null,
                B: isFiniteNumber(pB) ? pB : null,
                scored: false,
                semantics: PROBABILITY_SEMANTICS.reason
            },
            verifiedAt: verifiedAt instanceof Date ? verifiedAt.toISOString() : new Date(verifiedAt).toISOString()
        };
    }

    return {
        SCHEMA_VERSION,
        VERIFICATION_SCHEMA_VERSION,
        METRICS,
        DISPLAY_FIELDS,
        PROBABILITY_SEMANTICS,
        isFiniteNumber,
        isValidLatLon,
        isValidDateString,
        isValidTimeZone,
        localDate,
        daysBetween,
        isDayComplete,
        brierScore,
        absoluteError,
        summarize,
        locationKey,
        buildForecastRecord,
        markLegacyRecord,
        isVerificationEligible,
        extractActuals,
        evaluateDay
    };
})();
