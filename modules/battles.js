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

    function canonicalPair(a, b) {
        if (!a || !b) return null;
        return String(a) <= String(b) ? [a, b] : [b, a];
    }

    function metricSource(result, slot, key) {
        const metric = result.metrics && result.metrics[key];
        if (!metric) return null;
        const explicit = slot === 'A' ? metric.actualSourceA : metric.actualSourceB;
        if (explicit !== undefined) return explicit || null;
        const provenance = result.models && result.models[slot] && result.models[slot].provenance;
        const entry = provenance && provenance[key];
        return entry && typeof entry === 'object' ? entry.actualSourceModelId || null : null;
    }

    /**
     * Decide whether one stored metric comparison is valid. New results carry
     * per-metric provenance; older schema-1 results may only carry the
     * models[*].provenance map, so derive the same check from that map.
     */
    function classifyComparison(result, key) {
        const metric = result.metrics && result.metrics[key];
        if (!metric) return { status: 'excluded', reason: 'missing-metric' };
        if (metric.comparable === false) return { status: 'excluded', reason: metric.exclusion || 'excluded' };
        if (!Verification.isFiniteNumber(metric.actual)) return { status: 'excluded', reason: 'missing-observation' };
        if (!metric.errors || !Verification.isFiniteNumber(metric.errors.A) || !Verification.isFiniteNumber(metric.errors.B)) {
            return { status: 'excluded', reason: 'missing-prediction' };
        }
        const sourceA = metricSource(result, 'A', key);
        const sourceB = metricSource(result, 'B', key);
        if (!sourceA || !sourceB) return { status: 'excluded', reason: 'unknown-source' };
        if (sourceA === sourceB) return { status: 'excluded', reason: 'shared-source' };
        if (metric.comparable === true) return { status: 'comparable', sourceA, sourceB };
        return { status: 'comparable', sourceA, sourceB };
    }

    function emptyMetricSummary(label, unit) {
        return {
            label: label || '', unit: unit || null,
            sampleCount: 0, distinctValidDays: 0, dateStart: null, dateEnd: null,
            left: null, right: null,
            excluded: 0, excludedByReason: {}, byLead: []
        };
    }

    function finalizeMetric(summary, samples) {
        summary.sampleCount = samples.length;
        summary.distinctValidDays = new Set(samples.map(sample => sample.date)).size;
        const dates = samples.map(sample => sample.date).filter(Boolean).sort();
        summary.dateStart = dates[0] || null;
        summary.dateEnd = dates[dates.length - 1] || null;
        summary.excluded = Object.values(summary.excludedByReason).reduce((sum, count) => sum + count, 0);
        if (!samples.length) return summary;
        summary.left = meanOf(samples.map(sample => sample.leftError));
        summary.right = meanOf(samples.map(sample => sample.rightError));
        const buckets = new Map();
        for (const sample of samples) {
            const key = sample.leadDays === 'unknown' ? 'unknown' : String(sample.leadDays);
            if (!buckets.has(key)) buckets.set(key, {
                key, leadDays: sample.leadDays, samples: []
            });
            buckets.get(key).samples.push(sample);
        }
        summary.byLead = Array.from(buckets.values())
            .map(bucket => ({
                leadDays: bucket.leadDays,
                sampleCount: bucket.samples.length,
                distinctValidDays: new Set(bucket.samples.map(sample => sample.date)).size,
                left: meanOf(bucket.samples.map(sample => sample.leftError)),
                right: meanOf(bucket.samples.map(sample => sample.rightError))
            }))
            .sort((a, b) => {
                if (a.leadDays === 'unknown') return 1;
                if (b.leadDays === 'unknown') return -1;
                return a.leadDays - b.leadDays;
            });
        return summary;
    }

    function earlierSample(candidate, existing) {
        const candidateAt = String(candidate.collectedAt || candidate.savedDate || '');
        const existingAt = String(existing.collectedAt || existing.savedDate || '');
        if (candidateAt !== existingAt) return candidateAt < existingAt;
        return String(candidate.resultId || '') < String(existing.resultId || '');
    }

    /**
     * Build location/requested-model-pair summary groups from stored
     * verification results. Only actual-source pairs equal to the requested
     * pair contribute to a group's means; fallback source pairs and shared
     * sources are counted as exclusions instead of being compared as if they
     * were the requested model. Reverse A/B order is canonical and aligned.
     */
    function buildGroups(results, records) {
        const recordById = new Map((records || []).filter(record => record && record.id).map(record => [record.id, record]));
        const names = new Map();
        for (const result of results) {
            for (const slot of ['A', 'B']) {
                const model = result.models && result.models[slot];
                if (model && model.id && model.name) names.set(model.id, model.name);
            }
        }
        if (typeof ModelRegistry !== 'undefined') {
            for (const [id, name] of names) if (!name) names.set(id, ModelRegistry.nameFor(id));
        }
        const groupMap = new Map();
        const sampleMap = new Map();
        for (const result of results) {
            const aId = result.models && result.models.A && result.models.A.id;
            const bId = result.models && result.models.B && result.models.B.id;
            const pair = canonicalPair(aId, bId);
            if (!pair) continue;
            const [leftId, rightId] = pair;
            const groupKey = `${result.locationKey}|${leftId}|${rightId}`;
            if (!groupMap.has(groupKey)) {
                const record = recordById.get(result.recordId);
                groupMap.set(groupKey, {
                    key: groupKey, locationKey: result.locationKey,
                    location: {
                        key: result.locationKey,
                        city: record && record.location ? record.location.city || '' : '',
                        timezone: record && record.location ? record.location.timezone || '' : ''
                    },
                    leftId, rightId,
                    leftName: names.get(leftId) || leftId,
                    rightName: names.get(rightId) || rightId,
                    metrics: {}
                });
            }
            const group = groupMap.get(groupKey);
            for (const key of ['tempMax', 'tempMin', 'precipAmount']) {
                const metric = result.metrics && result.metrics[key];
                if (!metric) continue;
                if (!group.metrics[key]) {
                    group.metrics[key] = {
                        ...emptyMetricSummary(metric.label, metric.unit),
                        _samples: new Map()
                    };
                }
                const summary = group.metrics[key];
                const classified = classifyComparison(result, key);
                if (classified.status !== 'comparable') {
                    summary.excludedByReason[classified.reason] = (summary.excludedByReason[classified.reason] || 0) + 1;
                    continue;
                }
                const actualPair = canonicalPair(classified.sourceA, classified.sourceB);
                if (!actualPair || actualPair[0] !== leftId || actualPair[1] !== rightId) {
                    summary.excludedByReason['fallback-source'] = (summary.excludedByReason['fallback-source'] || 0) + 1;
                    continue;
                }
                const leftError = classified.sourceA === leftId ? metric.errors.A : metric.errors.B;
                const rightError = classified.sourceA === leftId ? metric.errors.B : metric.errors.A;
                const leadDays = Verification.isFiniteNumber(result.leadDays) ? result.leadDays : 'unknown';
                const sampleKey = `${result.locationKey}|${leftId}|${rightId}|${key}|${result.date}|${leadDays}`;
                const candidate = {
                    date: result.date, leadDays, leftError, rightError,
                    collectedAt: result.collectedAt, savedDate: result.savedDate, resultId: result.recordId
                };
                if (!sampleMap.has(sampleKey) || earlierSample(candidate, sampleMap.get(sampleKey))) {
                    sampleMap.set(sampleKey, candidate);
                }
            }
        }
        const groups = Array.from(groupMap.values());
        for (const group of groups) {
            for (const [key, summary] of Object.entries(group.metrics)) {
                const samples = [];
                for (const [sampleKey, sample] of sampleMap) {
                    if (sampleKey.startsWith(`${group.locationKey}|${group.leftId}|${group.rightId}|${key}|`)) samples.push(sample);
                }
                delete summary._samples;
                finalizeMetric(summary, samples);
            }
        }
        return groups.sort((a, b) => a.key.localeCompare(b.key));
    }

    /**
     * Summarise stored verification results in explicit location/requested
     * model-pair groups. There is no pooled A/B metric and no slot-based label.
     */
    function getSummary(options = {}) {
        const now = options.now instanceof Date ? options.now : (options.now ? new Date(options.now) : new Date());
        const records = options.records !== undefined ? options.records : Storage.getEligibleForecasts();
        const verifications = options.verifications !== undefined ? options.verifications : Storage.getVerifications();
        const results = Object.values(verifications)
            .filter(result => result && result.schemaVersion === 1 && result.metrics)
            .sort((a, b) => String(b.date).localeCompare(String(a.date)) ||
                String(b.verifiedAt || '').localeCompare(String(a.verifiedAt || '')));
        const groups = buildGroups(results, records);
        const candidates = getCandidates(records, verifications, now);
        return {
            verifiedDays: results.length,
            totalRecords: records.length,
            legacyRecords: Storage.getLegacyForecasts().length,
            pendingCandidates: candidates.length,
            groups,
            days: results,
            latest: results[0] || null
        };
    }

    return {
        verifyEligibleDays,
        getSummary,
        buildGroups,
        canonicalPair,
        getCandidates,
        verificationKey
    };
})();
