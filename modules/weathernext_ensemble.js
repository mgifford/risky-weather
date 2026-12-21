/**
 * WeatherNext 2 ensemble normalization and distribution summary.
 *
 * Pure member validation for the optional experimental WeatherNext path.
 * No fetch, DOM, storage or scoring code. The provider's WeatherNext 2
 * response contains an unsuffixed base series plus member01...memberNN.
 * The base series is not assumed to be a member or an ensemble mean, so it
 * is reported separately and never enters the member distribution.
 */

const WeatherNextEnsemble = (() => {
    'use strict';

    const VERSION = 1;
    const QUANTILE_METHOD = 'Hyndman-Fan type 7 linear interpolation';

    const MODEL = Object.freeze({
        id: 'google_weathernext2_ensemble',
        name: 'WeatherNext 2',
        provider: 'Open-Meteo Ensemble API',
        endpoint: 'https://ensemble-api.open-meteo.com/v1/ensemble',
        sourceUrl: 'https://open-meteo.com/en/docs/google-weathernext-api',
        attribution: 'Google DeepMind WeatherNext 2, accessed via Open-Meteo.',
        type: 'global ensemble',
        expectedMembers: 64,
        nativeCadenceHours: 6,
        horizonHours: 360,
        temporalResolution: 'native'
    });

    const CAPABILITIES = Object.freeze({
        weatherNext2RawMembers: true,
        weatherNext3RawMembers: false,
        probabilisticConfidenceInterval: false,
        globalWarmingLevels: false
    });

    function isFiniteNumber(value) {
        return typeof value === 'number' && Number.isFinite(value);
    }

    function quantile(sorted, p) {
        if (!sorted.length) return null;
        const index = (sorted.length - 1) * p;
        const lower = Math.floor(index);
        const upper = Math.ceil(index);
        if (lower === upper) return sorted[lower];
        return sorted[lower] + (sorted[upper] - sorted[lower]) * (index - lower);
    }

    function summarizeDistribution(values) {
        const valid = (Array.isArray(values) ? values : [])
            .filter(isFiniteNumber)
            .slice()
            .sort((a, b) => a - b);
        if (!valid.length) {
            return { status: 'unavailable', n: 0, min: null, p10: null, median: null, p90: null, max: null, mean: null, range: null, method: QUANTILE_METHOD };
        }
        return {
            status: 'ok',
            n: valid.length,
            min: valid[0],
            p10: quantile(valid, 0.10),
            median: quantile(valid, 0.50),
            p90: quantile(valid, 0.90),
            max: valid[valid.length - 1],
            mean: valid.reduce((sum, value) => sum + value, 0) / valid.length,
            range: valid[valid.length - 1] - valid[0],
            method: QUANTILE_METHOD
        };
    }

    function memberIdFromKey(key, variable) {
        const prefix = `${variable}_member`;
        if (!key.startsWith(prefix)) return null;
        const suffix = key.slice(prefix.length);
        if (!/^\d+$/.test(suffix)) return null;
        const number = Number(suffix);
        if (!Number.isInteger(number) || number < 1) return null;
        return `member${String(number).padStart(2, '0')}`;
    }

    function expectedMemberId(number) {
        return `member${String(number).padStart(2, '0')}`;
    }

    function assertNativeCadence(times, expectedHours = MODEL.nativeCadenceHours) {
        if (!Array.isArray(times) || !times.length) throw new Error('WeatherNext response has no hourly times.');
        for (let index = 1; index < times.length; index++) {
            const previous = new Date(`${times[index - 1]}Z`).getTime();
            const current = new Date(`${times[index]}Z`).getTime();
            if (!Number.isFinite(previous) || !Number.isFinite(current)) {
                throw new Error('WeatherNext response contains an invalid time.');
            }
            if (current - previous !== expectedHours * 3600000) {
                throw new Error(`WeatherNext response is not at the documented native ${expectedHours}-hour cadence.`);
            }
        }
    }

    function findMemberKeys(hourly, variable) {
        const found = new Map();
        for (const key of Object.keys(hourly)) {
            if (!key.startsWith(`${variable}_member`)) continue;
            const id = memberIdFromKey(key, variable);
            if (!id) throw new Error(`Invalid ensemble member identifier: ${key}`);
            if (found.has(id)) throw new Error(`Duplicate member identifier: ${id}`);
            found.set(id, key);
        }
        return found;
    }

    function summarizeTimeSlot(payload, options = {}) {
        const variable = options.variable || 'temperature_2m';
        const expectedMembers = options.expectedMembers || MODEL.expectedMembers;
        const hourly = payload && payload.hourly;
        if (!hourly || !Array.isArray(hourly.time)) throw new Error('WeatherNext response has no hourly data.');
        const times = hourly.time;
        const wantedTime = options.time;
        const timeIndex = times.indexOf(wantedTime);
        if (timeIndex < 0) throw new Error(`WeatherNext response does not contain time ${wantedTime}.`);
        assertNativeCadence(times);

        const members = findMemberKeys(hourly, variable);
        if (!members.size) {
            return {
                status: 'unavailable', reason: 'no-ensemble-members', variable, time: wantedTime,
                expectedMembers, usableMembers: 0, complete: false,
                unlabelledBasePresent: Array.isArray(hourly[variable]),
                unlabelledBaseExcluded: Array.isArray(hourly[variable]),
                missingMembers: Array.from({ length: expectedMembers }, (_, i) => expectedMemberId(i + 1)),
                invalidMembers: [], distribution: summarizeDistribution([])
            };
        }

        if (Array.isArray(hourly[variable])) {
            const unit = payload.hourly_units && payload.hourly_units[variable];
            if (unit !== '°C') throw new Error(`Incompatible unit for ${variable}: ${unit || 'missing'}. Expected °C.`);
        }
        for (const key of members.values()) {
            if (payload.hourly_units && payload.hourly_units[key] !== '°C') {
                throw new Error(`Incompatible unit for ${key}: ${payload.hourly_units[key] || 'missing'}. Expected °C.`);
            }
            if (!Array.isArray(hourly[key]) || hourly[key].length !== times.length) {
                throw new Error(`WeatherNext member series length mismatch for ${key}.`);
            }
        }

        const values = [];
        const invalidMembers = [];
        for (const [id, key] of Array.from(members.entries()).sort((a, b) => a[0].localeCompare(b[0]))) {
            const value = hourly[key][timeIndex];
            if (isFiniteNumber(value)) values.push(value);
            else invalidMembers.push(id);
        }
        const missingMembers = [];
        for (let number = 1; number <= expectedMembers; number++) {
            const id = expectedMemberId(number);
            if (!members.has(id)) missingMembers.push(id);
        }
        const unlabelledBasePresent = Array.isArray(hourly[variable]);
        return {
            status: values.length ? 'ok' : 'unavailable',
            variable, time: wantedTime, expectedMembers,
            usableMembers: values.length, complete: values.length === expectedMembers,
            unlabelledBasePresent, unlabelledBaseExcluded: unlabelledBasePresent,
            missingMembers, invalidMembers, distribution: summarizeDistribution(values)
        };
    }

    return {
        VERSION,
        QUANTILE_METHOD,
        MODEL,
        CAPABILITIES,
        summarizeDistribution,
        summarizeTimeSlot,
        assertNativeCadence
    };
})();
