/**
 * Climate Data Module
 * Single source of truth for the climate numbers used by the UI.
 *
 * IMPORTANT: the numbers below are UNVERIFIED LEGACY ILLUSTRATIONS, not current
 * observations and not authoritative estimates. They were present in the
 * repository at the reviewed baseline commit (41a364d). They have deliberately
 * not been updated, scraped or replaced with new constants.
 *
 * Reviewed baseline: commit 41a364d (see docs/CLIMATE_ESTIMATES.md).
 * All dates are fixed and stored as ISO-8601 UTC strings. "Now" is always an
 * optional, injectable argument so callers and tests can use a fixed clock.
 *
 * Browser usage: this file defines the global `ClimateData` (loaded by
 * index.html). In Node tests it can be loaded with node:vm.
 */

const ClimateData = (() => {
    'use strict';

    const MODEL_VERSION = '1.0.0';
    const REVIEWED_BASELINE_COMMIT = '41a364d';
    const REVIEWED_AT = '2026-12-20';
    const GT_TO_TONNES = 1000000000;
    const SECONDS_PER_YEAR = 365.25 * 24 * 60 * 60;
    const MS_PER_SECOND = 1000;
    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const LEGACY_NOTICE = 'Illustrative legacy estimate — not current or authoritative and not independently verified.';
    const SOURCE_COMMIT_URL = 'https://github.com/mgifford/risky-weather/blob/41a364d/';

    function deepFreeze(value) {
        if (value && typeof value === 'object' && !Object.isFrozen(value)) {
            Object.freeze(value);
            Object.keys(value).forEach((key) => deepFreeze(value[key]));
        }
        return value;
    }

    /**
     * The single, versioned source data record. Everything the UI shows is
     * derived from this object; no other climate module may hard-code values.
     *
     * Required provenance fields per record: sourceTitle/sourceUrl, release,
     * publicationDate (+ publicationNote when unknown), asOf, units, baseline,
     * scenario, probability, uncertainty and assumptions.
     */
    const DATA_RECORD = deepFreeze({
        schema: 'risky-weather.climate-estimates',
        schemaVersion: 1,
        recordId: 'climate-estimates-legacy-illustration',
        recordVersion: MODEL_VERSION,
        status: 'illustrative-legacy-unverified',
        verified: false,
        notice: LEGACY_NOTICE,
        reviewedBaselineCommit: REVIEWED_BASELINE_COMMIT,
        reviewedAt: REVIEWED_AT,

        carbonBudget: {
            id: 'carbon-budget-illustration',
            label: 'Illustrative carbon budget countdown — simplified constant-rate estimate',
            kind: 'illustrative-legacy-estimate',
            status: 'legacy-unverified',
            verified: false,
            sourceTitle: 'Risky Weather legacy live-counter script (live-counter/live-counter.py)',
            sourceUrl: SOURCE_COMMIT_URL + 'live-counter/live-counter.py',
            release: 'risky-weather@41a364d — legacy live-counter code, not a scientific release',
            publicationDate: 'unknown',
            publicationNote: 'live-counter.py records no publication date. It was reviewed from the repository snapshot at commit 41a364d on ' + REVIEWED_AT + '.',
            asOf: '2025-01-01T00:00:00.000Z',
            units: 'GtCO2 for the remaining budget; GtCO2 per year for the annual emissions rate',
            baseline: '1.5 °C above pre-industrial — legacy label only; the baseline period and method are not documented',
            scenario: 'Simplified constant-rate illustration: net global CO2 emissions stay at the legacy 42.2 GtCO2 per year. This is not a climate-model scenario or a projection.',
            probability: 'Unknown for the 130 GtCO2 value. The legacy script mentions an IPCC AR6 67%-chance 400 GtCO2 budget from 2020 but gives no source for the adjusted 130 GtCO2 value.',
            uncertainty: 'Unknown — no uncertainty range or statistical basis is supplied by the legacy source.',
            assumptions: [
                'The legacy 130 GtCO2 remaining 1.5 °C budget is the starting point as of 1 Jan 2025, although it is neither sourced nor current.',
                'Net global CO2 emissions stay constant at the legacy 42.2 GtCO2 per year for the whole illustration.',
                'Elapsed time is measured in 365.25-day years from the fixed as-of date.',
                'Feedbacks, other greenhouse gases, policy change and Earth-system uncertainty are not represented.',
                'The projected exhaustion date is an arithmetic result, not a physical deadline or a forecast.'
            ],
            remainingBudgetGtCO2: 130,
            annualEmissionsGtCO2: 42.2,
            daysPerYear: 365.25
        },

        cumulativeEmissions: {
            id: 'cumulative-emissions-illustration',
            label: 'Illustrative cumulative CO2 emissions since Jan 1, 2025 — simplified constant-rate estimate',
            kind: 'illustrative-legacy-estimate',
            status: 'legacy-unverified',
            verified: false,
            sourceTitle: 'Risky Weather legacy live-counter script (live-counter/live-counter.py)',
            sourceUrl: SOURCE_COMMIT_URL + 'live-counter/live-counter.py',
            release: 'risky-weather@41a364d — legacy live-counter code, not a scientific release',
            publicationDate: 'unknown',
            publicationNote: 'live-counter.py records no publication date. It was reviewed from the repository snapshot at commit 41a364d on ' + REVIEWED_AT + '.',
            asOf: '2025-01-01T00:00:00.000Z',
            units: 'GtCO2 cumulative since the as-of date; GtCO2 per year for the legacy rate assumption',
            baseline: 'A stated historical start date (1 Jan 2025), not a pre-industrial temperature baseline',
            scenario: 'The same simplified constant legacy rate as the carbon budget illustration.',
            probability: 'Not applicable — this is an arithmetic cumulative illustration, not a probability estimate.',
            uncertainty: 'Unknown — no uncertainty range or statistical basis is supplied; the rate is a legacy assumption.',
            assumptions: [
                'The legacy 42.2 GtCO2 per year rate applies constantly from 1 Jan 2025.',
                'Elapsed time is measured in 365.25-day years from the fixed start date.',
                'The cumulative total is not a current annual emissions estimate and is not capped at the illustrative budget.',
                'The legacy rate is not a measurement and is not current.'
            ],
            derivedFrom: 'carbonBudget.annualEmissionsGtCO2',
            currentAnnualEmissionsGtCO2PerYear: null,
            currentAnnualEmissionsStatus: 'unknown',
            currentAnnualEmissionsNote: 'No current annual emissions estimate is sourced in this record. The legacy 42.2 GtCO2 per year value is only a constant-rate assumption, not a current measurement.'
        },

        warming: {
            id: 'warming-extrapolation',
            label: 'Illustrative warming extrapolation — simplified constant-rate estimate',
            kind: 'illustrative-legacy-estimate',
            status: 'legacy-unverified',
            verified: false,
            sourceTitle: 'Risky Weather legacy live-counter data (live-counter/data.js)',
            sourceUrl: SOURCE_COMMIT_URL + 'live-counter/data.js',
            release: 'risky-weather@41a364d — legacy live-counter data, not a scientific release',
            publicationDate: '2025-12-14T22:40:21.000Z',
            publicationNote: 'The legacy data.js header says "Generated on 2025-12-14 22:40:21 UTC".',
            asOf: '2025-12-14T22:40:21.000Z',
            units: '°C for the temperature change; °C per second for the rate',
            baseline: 'Legacy label "Global Warming Since 1880" — the baseline period and averaging method are not documented',
            scenario: 'No emissions scenario: an instantaneous linear extrapolation from a legacy counter anchor, not a climate-model projection.',
            probability: 'Not applicable — this is not a probabilistic estimate.',
            uncertainty: 'Unknown — no uncertainty range is supplied; the anchor and rate are not independently verified and are not a current measured value.',
            assumptions: [
                'The legacy anchor of 1.3411 °C on 14 Dec 2025 is the starting point, although it is neither sourced nor current.',
                'Warming increases at a constant 0.00000000634 °C per second after the anchor.',
                'No lag, feedback, emissions scenario or Earth-system uncertainty is represented.',
                'Elapsed time is measured from the fixed anchor, never from the start of the current year.'
            ],
            anchorWarmingC: 1.3411,
            rateCPerSecond: 0.00000000634
        }
    });

    // ---------------------------------------------------------------------
    // Date helpers. Fixed ISO strings are parsed only when a result is built;
    // display/current time is never stored in the record and never mutates it.
    // ---------------------------------------------------------------------

    function toValidDate(now) {
        if (now === undefined) return new Date();
        const value = new Date(now);
        if (Number.isNaN(value.getTime())) {
            throw new TypeError('ClimateData: "now" must be a valid Date, timestamp or date string');
        }
        return value;
    }

    function cloneDate(value) {
        return new Date(value.getTime());
    }

    function pad2(n) {
        return n < 10 ? '0' + n : String(n);
    }

    function formatUtcDateLabel(value) {
        const d = value instanceof Date ? value : new Date(value);
        if (Number.isNaN(d.getTime())) return 'invalid date';
        return MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate() + ', ' + d.getUTCFullYear();
    }

    function formatIsoDate(value) {
        const d = value instanceof Date ? value : new Date(value);
        if (Number.isNaN(d.getTime())) return 'invalid date';
        return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
    }

    // ---------------------------------------------------------------------
    // Rounding and formatting. These are the only places display precision is
    // chosen: whole GtCO2 for carbon quantities and one decimal for °C.
    // ---------------------------------------------------------------------

    function roundTo(value, digits) {
        const factor = Math.pow(10, digits);
        return Math.round((value + Number.EPSILON) * factor) / factor;
    }

    function formatWholeNumber(value) {
        return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    }

    /** Round a carbon quantity to the nearest whole GtCO2. */
    function formatGtCO2(value) {
        if (typeof value !== 'number' || !Number.isFinite(value)) return 'unknown';
        return formatWholeNumber(value) + ' GtCO2';
    }

    /** Round a temperature to one decimal place and always show the sign. */
    function formatWarmingCelsius(value) {
        if (typeof value !== 'number' || !Number.isFinite(value)) return 'unknown';
        const rounded = roundTo(value, 1);
        const sign = rounded > 0 ? '+' : (rounded < 0 ? '-' : '');
        return sign + Math.abs(rounded).toFixed(1) + ' °C';
    }

    /** A deliberately coarse duration; never seconds, minutes or hours. */
    function formatDuration(seconds) {
        if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return '0 days';
        const days = seconds / 86400;
        if (days < 1) return 'less than 1 day';
        if (days < 60) {
            const wholeDays = Math.round(days);
            return 'about ' + wholeDays + (wholeDays === 1 ? ' day' : ' days');
        }
        const years = seconds / SECONDS_PER_YEAR;
        if (years < 1) {
            const months = Math.max(1, Math.round(days / (365.25 / 12)));
            return 'about ' + months + (months === 1 ? ' month' : ' months');
        }
        const rounded = roundTo(years, 1);
        const text = rounded % 1 === 0 ? String(rounded) : rounded.toFixed(1);
        return 'about ' + text + (rounded === 1 ? ' year' : ' years');
    }

    // ---------------------------------------------------------------------
    // Carbon budget. No reference date is derived from the current year.
    // ---------------------------------------------------------------------

    function getReferenceDate() {
        return new Date(DATA_RECORD.carbonBudget.asOf);
    }

    function getReferenceLabel() {
        return formatUtcDateLabel(DATA_RECORD.carbonBudget.asOf);
    }

    function getWarmingAnchorDate() {
        return new Date(DATA_RECORD.warming.asOf);
    }

    function getWarmingAnchorLabel() {
        return formatUtcDateLabel(DATA_RECORD.warming.asOf);
    }

    /**
     * Illustrative remaining budget under the legacy constant-rate assumption.
     *
     * @param {Date|string|number} [now] injectable clock; defaults to the current time.
     * @returns {object} status is 'before-baseline', 'active' or 'exhausted'.
     */
    function getCarbonBudget(now) {
        const when = toValidDate(now);
        const record = DATA_RECORD.carbonBudget;
        const asOf = new Date(record.asOf);
        const elapsedMs = when.getTime() - asOf.getTime();
        const beforeBaseline = elapsedMs < 0;
        const countedMs = beforeBaseline ? 0 : elapsedMs;
        const secondsPerYearMs = SECONDS_PER_YEAR * MS_PER_SECOND;
        const elapsedYears = countedMs / secondsPerYearMs;
        const rawDepletedGtCO2 = record.annualEmissionsGtCO2 * elapsedYears;
        const rawRemainingGtCO2 = record.remainingBudgetGtCO2 - rawDepletedGtCO2;
        const exhausted = rawRemainingGtCO2 <= 0;
        const remainingGtCO2 = exhausted ? 0 : rawRemainingGtCO2;
        const depletedGtCO2 = Math.min(record.remainingBudgetGtCO2, rawDepletedGtCO2);
        const timeRemainingSeconds = exhausted ? 0 : (remainingGtCO2 / record.annualEmissionsGtCO2) * SECONDS_PER_YEAR;
        const exhaustionMs = asOf.getTime() +
            (record.remainingBudgetGtCO2 / record.annualEmissionsGtCO2) * secondsPerYearMs;
        const status = beforeBaseline ? 'before-baseline' : (exhausted ? 'exhausted' : 'active');

        return {
            status: status,
            now: cloneDate(when),
            asOf: cloneDate(asOf),
            remainingGtCO2: remainingGtCO2,
            remainingBudgetGtCO2: remainingGtCO2,
            currentBudgetTonnes: remainingGtCO2 * GT_TO_TONNES,
            depletedGtCO2: depletedGtCO2,
            timeRemainingSeconds: timeRemainingSeconds,
            annualEmissionsGtCO2: record.annualEmissionsGtCO2,
            projectedExhaustionDate: new Date(exhaustionMs),
            exhausted: exhausted,
            beforeBaseline: beforeBaseline,
            isIllustrative: true,
            isAuthoritative: false,
            isPhysicalDeadline: false,
            recordId: DATA_RECORD.recordId,
            recordVersion: DATA_RECORD.recordVersion
        };
    }

    /**
     * Illustrative cumulative CO2 since the fixed start date. This is separate
     * from any estimate of current annual emissions (which this record does not
     * contain: see currentAnnualEmissionsStatus === 'unknown').
     */
    function getCumulativeEmissions(now) {
        const when = toValidDate(now);
        const record = DATA_RECORD.carbonBudget;
        const meta = DATA_RECORD.cumulativeEmissions;
        const asOf = new Date(meta.asOf);
        const elapsedMs = when.getTime() - asOf.getTime();
        const beforeBaseline = elapsedMs < 0;
        const countedMs = beforeBaseline ? 0 : elapsedMs;
        const elapsedYears = countedMs / (SECONDS_PER_YEAR * MS_PER_SECOND);
        const cumulativeGtCO2 = record.annualEmissionsGtCO2 * elapsedYears;

        return {
            status: beforeBaseline ? 'before-baseline' : 'accumulating',
            now: cloneDate(when),
            asOf: cloneDate(asOf),
            cumulativeGtCO2: cumulativeGtCO2,
            cumulativeTonnes: cumulativeGtCO2 * GT_TO_TONNES,
            annualEmissionsGtCO2: record.annualEmissionsGtCO2,
            currentAnnualEmissionsGtCO2PerYear: null,
            currentAnnualEmissionsStatus: meta.currentAnnualEmissionsStatus,
            isCumulativeSince: meta.asOf,
            isCurrentEmissionsEstimate: false,
            isIllustrative: true,
            isAuthoritative: false,
            beforeBaseline: beforeBaseline,
            recordId: DATA_RECORD.recordId,
            recordVersion: DATA_RECORD.recordVersion
        };
    }

    /**
     * Instantaneous linear extrapolation from the legacy warming anchor.
     * This is NOT a measured temperature and NOT a scientifically estimated
     * long-term global warming level.
     */
    function getWarmingEstimate(now) {
        const when = toValidDate(now);
        const record = DATA_RECORD.warming;
        const anchor = new Date(record.asOf);
        const elapsedMs = when.getTime() - anchor.getTime();
        const beforeAnchor = elapsedMs < 0;
        const elapsedSeconds = beforeAnchor ? 0 : elapsedMs / MS_PER_SECOND;
        const extrapolatedC = record.anchorWarmingC + record.rateCPerSecond * elapsedSeconds;
        const roundedC = roundTo(extrapolatedC, 1);

        return {
            status: beforeAnchor ? 'before-anchor' : 'extrapolated',
            now: cloneDate(when),
            asOf: cloneDate(anchor),
            anchorWarmingC: record.anchorWarmingC,
            rateCPerSecond: record.rateCPerSecond,
            elapsedSeconds: elapsedSeconds,
            extrapolatedC: extrapolatedC,
            roundedC: roundedC,
            displayC: formatWarmingCelsius(extrapolatedC),
            beforeAnchor: beforeAnchor,
            isExtrapolation: true,
            isMeasured: false,
            isLongTermEstimate: false,
            isIllustrative: true,
            isAuthoritative: false,
            recordId: DATA_RECORD.recordId,
            recordVersion: DATA_RECORD.recordVersion
        };
    }

    // ---------------------------------------------------------------------
    // Static, accessible text summaries.
    // Source, date, method and the rounded estimate are all in the text.
    // ---------------------------------------------------------------------

    function summarizeCarbonBudget(budget) {
        const record = DATA_RECORD.carbonBudget;
        const date = formatIsoDate(budget.now);
        const asOf = formatUtcDateLabel(budget.asOf);
        const remaining = formatGtCO2(budget.remainingGtCO2);
        const parts = [LEGACY_NOTICE];

        if (budget.status === 'before-baseline') {
            parts.push('On ' + date + ', before the ' + asOf + ' reference date, no depletion is applied: the illustration shows the ' +
                remaining + ' legacy budget as of the reference date.');
        } else if (budget.status === 'exhausted') {
            parts.push('On ' + date + ', this simplified constant-rate illustration gives an exhausted legacy budget: ' +
                remaining + ' would remain (the as-of budget was ' + formatGtCO2(record.remainingBudgetGtCO2) + ').');
        } else {
            parts.push('On ' + date + ', about ' + remaining + ' would remain under a simplified constant-rate illustration, or ' +
                formatDuration(budget.timeRemainingSeconds) + ' at the assumed rate.');
        }

        parts.push('Method: start from the legacy ' + formatGtCO2(record.remainingBudgetGtCO2) + ' as of ' + asOf +
            ' and subtract elapsed time at a constant ' + record.annualEmissionsGtCO2 +
            ' GtCO2 per year, using 365.25-day years; rounded to the nearest whole GtCO2.');
        parts.push('Source: the legacy Risky Weather live-counter script (live-counter.py) at repository commit ' +
            DATA_RECORD.reviewedBaselineCommit + '; source publication date unknown; reviewed ' + DATA_RECORD.reviewedAt +
            '. This value is retained only as an illustrative legacy estimate, not independently verified.');
        parts.push('Assumes constant net global CO2 emissions, the unverified legacy budget, and no feedbacks or policy change; uncertainty is unknown. ' +
            'The projected exhaustion date is not a physical deadline.');
        return parts.join(' ');
    }

    function getCarbonBudgetSummary(now) {
        return summarizeCarbonBudget(getCarbonBudget(now));
    }

    function summarizeCumulativeEmissions(emissions) {
        const record = DATA_RECORD.carbonBudget;
        const meta = DATA_RECORD.cumulativeEmissions;
        const date = formatIsoDate(emissions.now);
        const asOf = formatUtcDateLabel(emissions.asOf);
        const parts = [LEGACY_NOTICE];

        if (emissions.beforeBaseline) {
            parts.push('On ' + date + ', before the ' + asOf + ' start date, no cumulative total is shown for this illustration.');
        } else {
            parts.push('On ' + date + ', about ' + formatGtCO2(emissions.cumulativeGtCO2) +
                ' of cumulative CO2 would have been emitted since ' + asOf + ' under a simplified constant-rate illustration.');
        }

        parts.push('This is a cumulative total since a stated date, not an estimate of current annual emissions. ' +
            'Current annual global CO2 emissions are unknown in this record; ' + record.annualEmissionsGtCO2 +
            ' GtCO2 per year is only the legacy constant-rate assumption.');
        parts.push('Method: ' + record.annualEmissionsGtCO2 + ' GtCO2 per year × elapsed time since ' + asOf +
            ', with a 365.25-day year; rounded to the nearest whole GtCO2.');
        parts.push('Source: the legacy Risky Weather live-counter script (live-counter.py) at repository commit ' +
            DATA_RECORD.reviewedBaselineCommit + '; source publication date unknown; reviewed ' + DATA_RECORD.reviewedAt +
            '. This value is retained only as an illustrative legacy estimate, not independently verified.');
        parts.push('Assumes constant net global CO2 emissions; uncertainty is unknown. The cumulative total is not capped at the illustrative budget. ' +
            meta.currentAnnualEmissionsNote);
        return parts.join(' ');
    }

    function getCumulativeEmissionsSummary(now) {
        return summarizeCumulativeEmissions(getCumulativeEmissions(now));
    }

    function summarizeWarming(estimate) {
        const record = DATA_RECORD.warming;
        const date = formatIsoDate(estimate.now);
        const anchorDate = formatUtcDateLabel(estimate.asOf);
        const parts = ['Illustrative legacy estimate — not a measured temperature, not current or authoritative and not independently verified.'];

        if (estimate.beforeAnchor) {
            parts.push('On ' + date + ', before the ' + anchorDate + ' anchor date, no extrapolation is applied: the illustration shows the legacy anchor of about ' +
                formatWarmingCelsius(estimate.anchorWarmingC) + ' only.');
        } else {
            parts.push('On ' + date + ', a simplified constant-rate linear extrapolation from the legacy anchor of about ' +
                formatWarmingCelsius(estimate.anchorWarmingC) + ' on ' + anchorDate + ' gives about ' +
                formatWarmingCelsius(estimate.extrapolatedC) + '.');
        }

        parts.push('Method: anchor plus a constant ' + record.rateCPerSecond + ' °C per second of elapsed time; rounded to one decimal place (°C).');
        parts.push('Source: the legacy Risky Weather live-counter data (live-counter/data.js, generated ' + anchorDate +
            ') at repository commit ' + DATA_RECORD.reviewedBaselineCommit + '; reviewed ' + DATA_RECORD.reviewedAt +
            '. This value is retained only as an illustrative legacy estimate, not independently verified.');
        parts.push('This is an instantaneous linear extrapolation, not a scientifically estimated long-term global warming level or a climate-model projection. ' +
            'It assumes a constant rate and an unverified legacy baseline labelled "Global Warming Since 1880"; uncertainty is unknown.');
        return parts.join(' ');
    }

    function getWarmingSummary(now) {
        return summarizeWarming(getWarmingEstimate(now));
    }

    // ---------------------------------------------------------------------
    // Display-ready headlines (still rounded) so both carbon blocks share the
    // same wording and neither can invent its own number or deadline.
    // ---------------------------------------------------------------------

    function getCarbonBudgetDisplay(now) {
        const budget = getCarbonBudget(now);
        let text;
        if (budget.status === 'before-baseline') {
            text = 'Before the reference date — illustration not applied (' + formatGtCO2(budget.remainingGtCO2) +
                ' as of ' + formatUtcDateLabel(budget.asOf) + ')';
        } else if (budget.status === 'exhausted') {
            text = 'Illustrative legacy budget exhausted — 0 GtCO2 remains under the constant-rate assumption';
        } else {
            text = 'About ' + formatGtCO2(budget.remainingGtCO2) + ' would remain — ' +
                formatDuration(budget.timeRemainingSeconds) + ' at the assumed constant rate';
        }
        return { text: text, summary: summarizeCarbonBudget(budget), estimate: budget };
    }

    function getCumulativeEmissionsDisplay(now) {
        const emissions = getCumulativeEmissions(now);
        let text;
        if (emissions.beforeBaseline) {
            text = 'Before the start date — no cumulative total is shown';
        } else {
            text = 'About ' + formatGtCO2(emissions.cumulativeGtCO2) + ' cumulative since ' +
                formatUtcDateLabel(emissions.asOf) + ' — illustrative';
        }
        return { text: text, summary: summarizeCumulativeEmissions(emissions), estimate: emissions };
    }

    function getWarmingDisplay(now) {
        const estimate = getWarmingEstimate(now);
        let text;
        if (estimate.beforeAnchor) {
            text = 'Anchor only: about ' + formatWarmingCelsius(estimate.anchorWarmingC) +
                ' — no extrapolation before ' + formatUtcDateLabel(estimate.asOf);
        } else {
            text = 'About ' + formatWarmingCelsius(estimate.extrapolatedC) +
                ' — illustrative linear extrapolation, not a measurement';
        }
        return { text: text, summary: summarizeWarming(estimate), estimate: estimate };
    }

    // ---------------------------------------------------------------------
    // Deprecated numeric accessors kept only for any external caller of the
    // previous API. They use the repaired model and accept an injected clock.
    // The UI modules do not use them; use the structured getters above.
    // ---------------------------------------------------------------------

    function getCurrentWarming(now) {
        return getWarmingEstimate(now).roundedC;
    }

    function getEmissionsSince2025(now) {
        return getCumulativeEmissions(now).cumulativeTonnes;
    }

    return Object.freeze({
        MODEL_VERSION: MODEL_VERSION,
        REVIEWED_BASELINE_COMMIT: REVIEWED_BASELINE_COMMIT,
        DATA_RECORD: DATA_RECORD,
        getCarbonBudget: getCarbonBudget,
        getCumulativeEmissions: getCumulativeEmissions,
        getWarmingEstimate: getWarmingEstimate,
        getCarbonBudgetSummary: getCarbonBudgetSummary,
        getCumulativeEmissionsSummary: getCumulativeEmissionsSummary,
        getWarmingSummary: getWarmingSummary,
        getCarbonBudgetDisplay: getCarbonBudgetDisplay,
        getCumulativeEmissionsDisplay: getCumulativeEmissionsDisplay,
        getWarmingDisplay: getWarmingDisplay,
        getReferenceDate: getReferenceDate,
        getReferenceLabel: getReferenceLabel,
        getWarmingAnchorDate: getWarmingAnchorDate,
        getWarmingAnchorLabel: getWarmingAnchorLabel,
        formatGtCO2: formatGtCO2,
        formatWarmingCelsius: formatWarmingCelsius,
        formatDuration: formatDuration,
        formatUtcDateLabel: formatUtcDateLabel,
        formatIsoDate: formatIsoDate,
        getCurrentWarming: getCurrentWarming,
        getEmissionsSince2025: getEmissionsSince2025
    });
})();
