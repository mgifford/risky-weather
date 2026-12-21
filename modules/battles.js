/**
 * Battles Module
 * Orchestrates idempotent forecast verification and summarises per-metric
 * comparisons. There is deliberately no single "overall winner": temperature
 * errors (degrees Celsius) and precipitation amounts (millimetres) are not
 * commensurate, and a probability is not an amount.
 */

const Battles = (() => {
    'use strict';
    const MAX_RANGE_DAYS = 31;

    function verificationKey(recordId, date) {
        return `${recordId}|${date}`;
    }

    function getDayDates(record) {
        const dates = new Set();
        for (const modelKey of ['modelA', 'modelB']) {
            const days = record?.forecasts?.[modelKey]?.days || [];
            for (const day of days) {
                if (day && typeof day.date === 'string') dates.add(day.date);
            }
        }
        return Array.from(dates).sort();
    }

    /**
     * Complete forecast days that have not yet been verified. Independent of
     * which record happens to be newest and never based on the UTC date.
     */
    function getCandidates(records, verifications, now) {
        const candidates = [];
        for (const record of records || []) {
            if (!Verification.isVerificationEligible(record)) continue;
            for (const date of getDayDates(record)) {
                if (!Verification.isDayComplete(date, record.location.timezone, now)) continue;
                if (verifications[verificationKey(record.id, date)]) continue;
                candidates.push({ record, date });
            }
        }
        return candidates;
    }

    function chunkByRange(candidates) {
        // Group by location + contiguous date span. Archive requests are only
        // ever made for one location and one explicit date range.
        const byLocation = new Map();
        for (const candidate of candidates) {
            const key = candidate.record.location.key;
            if (!byLocation.has(key)) byLocation.set(key, []);
            byLocation.get(key).push(candidate);
        }
        const groups = [];
        for (const [locationKey, list] of byLocation) {
            const byDate = new Map();
            for (const item of list) if (!byDate.has(item.date)) byDate.set(item.date, []);
            for (const item of list) byDate.get(item.date).push(item);
            const dates = Array.from(byDate.keys()).sort();
            for (let i = 0; i < dates.length; i += MAX_RANGE_DAYS) {
                const chunk = dates.slice(i, i + MAX_RANGE_DAYS);
                groups.push({
                    locationKey,
                    start: chunk[0],
                    end: chunk[chunk.length - 1],
                    dates: chunk,
                    items: chunk.flatMap(date => byDate.get(date)),
                    record: list[0].record
                });
            }
        }
        return groups;
    }

    /**
     * Verify all eligible completed days.
     * @param {object} [options]
     * @param {Date} [options.now] fixed clock for tests
     * @param {Function} [options.fetchActual] (lat, lon, start, end) => response
     * @param {Array} [options.records] record list override for tests
     * @param {object} [options.verifications] verification store override
     */
    async function verifyEligibleDays(options = {}) {
        const now = options.now instanceof Date ? options.now : (options.now ? new Date(options.now) : new Date());
        const fetchActual = options.fetchActual || ((lat, lon, start, end) => API.fetchActualWeather(lat, lon, start, end));
        const records = options.records || Storage.getEligibleForecasts();
        const verifications = options.verifications || Storage.getVerifications();
        const candidates = getCandidates(records, verifications, now);
        const summary = {
            candidates: candidates.length,
            verifiedThisRun: 0,
            pending: 0,
            unavailable: 0,
            errors: []
        };
        if (candidates.length === 0) return summary;

        const groups = chunkByRange(candidates);
        for (const group of groups) {
            let data = null;
            let fetchFailed = false;
            try {
                data = await fetchActual(group.record.lat, group.record.lon, group.start, group.end);
            } catch (error) {
                fetchFailed = true;
                summary.errors.push(`${group.locationKey}: ${error.message || 'archive fetch failed'}`);
            }
            if (!data || !data.daily) {
                summary.pending += group.items.length;
                if (fetchFailed) summary.unavailable += group.items.length;
                continue;
            }

            const fetchedAt = new Date().toISOString();
            for (const item of group.items) {
                const actual = Verification.extractActuals(data, item.date, fetchedAt);
                if (!actual) {
                    summary.pending++;
                    continue;
                }
                const result = Verification.evaluateDay(item.record, item.date, actual, now);
                if (!result) {
                    summary.pending++;
                    continue;
                }
                Storage.saveVerification(item.record.id, item.date, result);
                summary.verifiedThisRun++;
            }
        }
        return summary;
    }

    function meanOf(values) {
        const valid = values.filter(value => Verification.isFiniteNumber(value));
        if (valid.length === 0) return null;
        return valid.reduce((sum, value) => sum + value, 0) / valid.length;
    }

    /**
     * Summarise stored verification results.
     * Only days where BOTH models have a valid error are compared, broken
     * down by lead time. Missing values are counted as excluded, never as a
     * loss or as zero error.
     */
    function getSummary(options = {}) {
        const now = options.now instanceof Date ? options.now : (options.now ? new Date(options.now) : new Date());
        const records = Storage.getEligibleForecasts();
        const verifications = Storage.getVerifications();
        const results = Object.values(verifications)
            .filter(result => result && result.schemaVersion === 1 && result.metrics)
            .sort((a, b) => String(b.date).localeCompare(String(a.date)) ||
                String(b.verifiedAt || '').localeCompare(String(a.verifiedAt || '')));

        const metricKeys = ['tempMax', 'tempMin', 'precipAmount'];
        const metrics = {};
        for (const key of metricKeys) {
            const rows = results.map(result => ({ result, metric: result.metrics[key] })).filter(row => row.metric);
            const common = rows.filter(row => Verification.isFiniteNumber(row.metric.errors.A) && Verification.isFiniteNumber(row.metric.errors.B));

            const byLeadMap = new Map();
            for (const row of common) {
                const lead = Verification.isFiniteNumber(row.result.leadDays) ? row.result.leadDays : 'unknown';
                if (!byLeadMap.has(lead)) byLeadMap.set(lead, { leadDays: lead, a: [], b: [], count: 0 });
                const bucket = byLeadMap.get(lead);
                bucket.a.push(row.metric.errors.A);
                bucket.b.push(row.metric.errors.B);
                bucket.count++;
            }
            const byLead = Array.from(byLeadMap.values())
                .sort((x, y) => String(x.leadDays).localeCompare(String(y.leadDays)))
                .map(bucket => ({
                    leadDays: bucket.leadDays,
                    count: bucket.count,
                    unit: rows[0]?.metric.unit || null,
                    a: meanOf(bucket.a),
                    b: meanOf(bucket.b)
                }));

            metrics[key] = {
                label: rows[0]?.metric.label || key,
                unit: rows[0]?.metric.unit || null,
                count: common.length,
                excluded: rows.length - common.length,
                a: meanOf(common.map(row => row.metric.errors.A)),
                b: meanOf(common.map(row => row.metric.errors.B)),
                byLead
            };
        }

        const candidates = getCandidates(records, verifications, now);
        return {
            verifiedDays: results.length,
            totalRecords: records.length,
            legacyRecords: Storage.getLegacyForecasts().length,
            pendingCandidates: candidates.length,
            metrics,
            days: results,
            latest: results[0] || null
        };
    }

    return {
        verifyEligibleDays,
        getSummary,
        getCandidates,
        verificationKey
    };
})();
