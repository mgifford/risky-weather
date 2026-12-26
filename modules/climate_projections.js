/**
 * Climate projection calculation kernel.
 *
 * Pure daily-series summaries for the Phase 4B time-period comparison. No
 * network, rendering, storage or scoring code. Inputs are the daily arrays
 * returned by the Open-Meteo Climate API for one named model.
 */

const ClimateProjections = (() => {
    const VERSION = 1;
    const MIN_COVERAGE = 0.9;
    const BASELINE = Object.freeze({ startYear: 1981, endYear: 2010, label: '1981–2010' });
    const FUTURE = Object.freeze({ startYear: 2011, endYear: 2040, label: '2011–2040' });

    const METRICS = {
        meanTemperature: {
            field: 'temperature_2m_mean', label: 'Mean daily temperature', unit: '°C',
            aggregation: 'mean', threshold: null, operator: null, changeUnit: '°C'
        },
        hotDays: {
            field: 'temperature_2m_max', label: 'Days with daily maximum above 30°C', unit: 'days',
            aggregation: 'count', threshold: 30, operator: '>', changeUnit: 'days'
        },
        warmNights: {
            field: 'temperature_2m_min', label: 'Warm nights with daily minimum above 20°C', unit: 'days',
            aggregation: 'count', threshold: 20, operator: '>', changeUnit: 'days'
        },
        precipitationTotal: {
            field: 'precipitation_sum', label: 'Total precipitation', unit: 'mm',
            aggregation: 'sum', threshold: null, operator: null, changeUnit: 'mm'
        }
    };

    const CAPABILITIES = Object.freeze({
        timePeriod: true,
        warmingLevels: false,
        scenarioSelection: false,
        probabilisticLikelihood: false
    });

    const SEASONS = {
        winter: { north: [12, 1, 2], south: [6, 7, 8] },
        spring: { north: [3, 4, 5], south: [9, 10, 11] },
        summer: { north: [6, 7, 8], south: [12, 1, 2] },
        autumn: { north: [9, 10, 11], south: [3, 4, 5] }
    };

    function isLeapYear(year) {
        return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    }

    function daysInYear(year) {
        return isLeapYear(year) ? 366 : 365;
    }

    function expectedDays(window) {
        let total = 0;
        for (let year = window.startYear; year <= window.endYear; year++) total += daysInYear(year);
        return total;
    }

    /**
     * Calendar-based season for a date label. December belongs to the next
     * label year's winter so a season is never split across the year boundary.
     * The readable name depends on the hemisphere; the four grouping keys are
     * fixed (winter, spring, summer, autumn).
     */
    function seasonForDate(dateString, latitude) {
        const month = Number(String(dateString).slice(5, 7));
        const year = Number(String(dateString).slice(0, 4));
        if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isFinite(year)) return null;
        const hemisphere = latitude < 0 ? 'south' : 'north';
        let name = null;
        for (const [season, months] of Object.entries(SEASONS)) {
            if (months[hemisphere].includes(month)) { name = season; break; }
        }
        if (!name) return null;
        return { key: name, name, code: seasonCode(name, latitude), seasonYear: month === 12 ? year + 1 : year };
    }

    function seasonCode(name, latitude) {
        const north = { winter: 'DJF', spring: 'MAM', summer: 'JJA', autumn: 'SON' };
        const south = { winter: 'JJA', spring: 'SON', summer: 'DJF', autumn: 'MAM' };
        return (latitude < 0 ? south : north)[name] || null;
    }

    function seasonExpectedDays(name, latitude, window) {
        const hemisphere = latitude < 0 ? 'south' : 'north';
        const months = SEASONS[name][hemisphere];
        let total = 0;
        for (let year = window.startYear; year <= window.endYear; year++) {
            for (const month of months) {
                const monthYear = month === 12 ? year - 1 : year;
                total += new Date(Date.UTC(monthYear, month, 0)).getUTCDate();
            }
        }
        return total;
    }

    function findFieldKey(daily, field, modelId) {
        const suffixed = `${field}_${modelId}`;
        if (Array.isArray(daily[suffixed])) return suffixed;
        const matching = Object.keys(daily).filter(key => key === field || key.startsWith(`${field}_`));
        // Only a genuinely single-model response may use the unsuffixed name.
        if (matching.length === 1 && matching[0] === field) return field;
        return null;
    }

    function getSeries(response, modelId, spec) {
        const daily = response && response.daily;
        if (!daily || !Array.isArray(daily.time)) return { status: 'unavailable', reason: 'missing-daily-data' };
        const key = findFieldKey(daily, spec.field, modelId);
        if (!key) return { status: 'unavailable', reason: 'missing-model-field' };
        const values = daily[key];
        if (!Array.isArray(values) || values.length !== daily.time.length) {
            return { status: 'unavailable', reason: 'series-length-mismatch' };
        }
        const returnedUnit = response.daily_units ? response.daily_units[key] : null;
        // The temperature field itself is still stored in °C even when the
        // metric's output is a count of days; counts use the threshold's °C.
        const inputUnit = spec.aggregation === 'count' ? '°C' : spec.unit;
        if (returnedUnit !== inputUnit) {
            return { status: 'incompatible-unit', unit: returnedUnit || null, expectedUnit: inputUnit };
        }
        return {
            status: 'ok', key, dates: daily.time.slice(),
            values: values.map(value => (typeof value === 'number' && Number.isFinite(value) ? value : null))
        };
    }

    function aggregate(values, spec, expected) {
        const valid = values.filter(value => value !== null);
        const coverage = expected > 0 ? valid.length / expected : 0;
        if (valid.length === 0) {
            return { status: 'unavailable', value: null, validDays: 0, expectedDays: expected, coverage };
        }
        const requiredCoverage = spec.aggregation === 'mean' ? MIN_COVERAGE : 1;
        if (coverage < requiredCoverage) {
            return { status: 'insufficient-coverage', value: null, validDays: valid.length, expectedDays: expected, coverage, requiredCoverage };
        }
        let value;
        if (spec.aggregation === 'mean') value = valid.reduce((sum, item) => sum + item, 0) / valid.length;
        else if (spec.aggregation === 'sum') value = valid.reduce((sum, item) => sum + item, 0);
        else {
            value = valid.filter(item => {
                if (spec.operator === '>') return item > spec.threshold;
                if (spec.operator === '>=') return item >= spec.threshold;
                throw new Error(`Unsupported threshold operator: ${spec.operator}`);
            }).length;
        }
        return { status: 'ok', value, validDays: valid.length, expectedDays: expected, coverage };
    }

    function annualBreakdown(dates, values, spec, window) {
        const annual = [];
        for (let year = window.startYear; year <= window.endYear; year++) {
            const subset = [];
            for (let index = 0; index < dates.length; index++) {
                if (Number(String(dates[index]).slice(0, 4)) === year) subset.push(values[index]);
            }
            annual.push({ year, ...aggregate(subset, spec, daysInYear(year)) });
        }
        return annual;
    }

    function seasonalBreakdown(dates, values, spec, window, latitude) {
        const seasonal = {};
        for (const name of Object.keys(SEASONS)) {
            const subset = [];
            for (let index = 0; index < dates.length; index++) {
                const info = seasonForDate(dates[index], latitude);
                if (info && info.name === name && info.seasonYear >= window.startYear && info.seasonYear <= window.endYear) {
                    subset.push(values[index]);
                }
            }
            seasonal[name] = {
                ...aggregate(subset, spec, seasonExpectedDays(name, latitude, window)),
                code: seasonCode(name, latitude)
            };
        }
        return seasonal;
    }

    function validateDates(dates, window) {
        const seen = new Set();
        for (let index = 0; index < dates.length; index++) {
            const date = dates[index];
            if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
                return { reason: 'invalid-date-format', index, date };
            }
            const [year, month, day] = date.split('-').map(Number);
            const parsed = new Date(Date.UTC(year, month - 1, day));
            if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) {
                return { reason: 'invalid-calendar-date', index, date };
            }
            const inWindow = year >= window.startYear && year <= window.endYear;
            const seasonalBoundary = year === window.startYear - 1 && month === 12;
            if (!inWindow && !seasonalBoundary) {
                return { reason: 'out-of-window-date', index, date };
            }
            if (seen.has(date)) return { reason: 'duplicate-date', index, date };
            seen.add(date);
        }
        return null;
    }

    /**
     * Summarize all supported metrics for one model over one named window.
     * Mean temperature requires at least 90% coverage; counts and sums require
     * complete daily coverage. A below-threshold value is null, never a partial
     * total presented as complete.
     */
    function summarizePeriod(response, options = {}) {
        const window = options.window || BASELINE;
        const metrics = {};
        const dates = response && response.daily && Array.isArray(response.daily.time) ? response.daily.time : [];
        const dateProblem = validateDates(dates, window);
        for (const [key, spec] of Object.entries(METRICS)) {
            const series = getSeries(response, options.modelId, spec);
            if (series.status !== 'ok') {
                metrics[key] = { ...series, value: null, label: spec.label, unit: spec.changeUnit };
                continue;
            }
            if (dateProblem) {
                metrics[key] = {
                    status: 'invalid-dates', reason: dateProblem.reason, value: null,
                    label: spec.label, unit: spec.changeUnit, field: spec.field,
                    threshold: spec.threshold, operator: spec.operator, annual: [], seasonal: {}
                };
                continue;
            }
            const inWindow = [];
            for (let index = 0; index < series.dates.length; index++) {
                const year = Number(String(series.dates[index]).slice(0, 4));
                if (year >= window.startYear && year <= window.endYear) inWindow.push(series.values[index]);
            }
            const result = aggregate(inWindow, spec, expectedDays(window));
            metrics[key] = {
                ...result,
                label: spec.label,
                unit: spec.changeUnit,
                field: spec.field,
                threshold: spec.threshold,
                operator: spec.operator,
                annual: series.status === 'ok' ? annualBreakdown(series.dates, series.values, spec, window) : [],
                seasonal: series.status === 'ok' ? seasonalBreakdown(series.dates, series.values, spec, window, options.latitude) : {}
            };
        }
        return {
            status: dateProblem ? 'invalid-dates' : 'ok',
            version: VERSION,
            modelId: options.modelId,
            latitude: options.latitude,
            window: { ...window },
            expectedDays: expectedDays(window),
            metrics
        };
    }

    function comparePeriods(baselineResponse, futureResponse, options = {}) {
        const baselineWindow = options.baselineWindow || BASELINE;
        const futureWindow = options.futureWindow || FUTURE;
        const baseline = summarizePeriod(baselineResponse, { modelId: options.modelId, latitude: options.latitude, window: baselineWindow });
        const future = summarizePeriod(futureResponse, { modelId: options.modelId, latitude: options.latitude, window: futureWindow });
        const metrics = {};
        for (const key of Object.keys(METRICS)) {
            const a = baseline.metrics[key];
            const b = future.metrics[key];
            const bothPresent = a.status === 'ok' && b.status === 'ok';
            const comparableCoverage = bothPresent && Math.abs(a.coverage - b.coverage) < 1e-9;
            const invalidDates = a.status === 'invalid-dates' || b.status === 'invalid-dates';
            metrics[key] = {
                unit: METRICS[key].changeUnit,
                baseline: a,
                future: b,
                change: comparableCoverage ? b.value - a.value : null,
                status: comparableCoverage ? 'ok' : (bothPresent ? 'incomparable-coverage' : (invalidDates ? 'invalid-dates' : 'unavailable'))
            };
        }
        return {
            version: VERSION,
            modelId: options.modelId,
            latitude: options.latitude,
            baselineWindow: { ...baselineWindow },
            futureWindow: { ...futureWindow },
            baseline,
            future,
            metrics
        };
    }

    function median(values) {
        if (!values.length) return null;
        const sorted = values.slice().sort((a, b) => a - b);
        const middle = Math.floor(sorted.length / 2);
        return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
    }

    /**
     * Summarize changes across models. This is a range and median of model
     * changes, not a confidence interval or a probability distribution.
     */
    function summarizeChanges(comparisons) {
        if (!Array.isArray(comparisons) || !comparisons.length) {
            return { modelCount: 0, metrics: {} };
        }
        const metrics = {};
        for (const [key, spec] of Object.entries(METRICS)) {
            const values = [];
            for (const comparison of comparisons) {
                const metric = comparison.metrics && comparison.metrics[key];
                if (metric && metric.status === 'ok' && Number.isFinite(metric.change)) {
                    values.push({ modelId: comparison.modelId, change: metric.change });
                }
            }
            const numeric = values.map(item => item.change).sort((a, b) => a - b);
            metrics[key] = {
                unit: spec.changeUnit,
                modelCount: numeric.length,
                medianChange: median(numeric),
                minChange: numeric.length ? numeric[0] : null,
                maxChange: numeric.length ? numeric[numeric.length - 1] : null,
                values
            };
        }
        return { modelCount: comparisons.length, metrics };
    }

    return {
        VERSION,
        MIN_COVERAGE,
        BASELINE,
        FUTURE,
        METRICS,
        CAPABILITIES,
        isLeapYear,
        daysInYear,
        expectedDays,
        validateDates,
        seasonForDate,
        summarizePeriod,
        comparePeriods,
        summarizeChanges
    };
})();
