'use strict';

/**
 * Climate estimate tests (issue #11, section 0C).
 *
 * Run with: node --test tests/climate.test.js
 *
 * No dependencies. The browser modules are classic scripts that declare a
 * top-level `const ClimateData` (and UI module constants); they are loaded
 * here with node:vm and the binding is read from the same script context.
 */

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const SECOND = 1000;
const SECONDS_PER_YEAR = 365.25 * 24 * 60 * 60;
const AS_OF_ISO = '2025-01-01T00:00:00.000Z';
const ANCHOR_ISO = '2025-12-14T22:40:21.000Z';

function readModule(relativePath) {
    return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

function loadClimateData(options) {
    const opts = options || {};
    const source = readModule('modules/climate_data.js');
    const context = vm.createContext(Object.assign({}, opts.sandbox || {}));
    vm.runInContext(source + '\n;globalThis.__ClimateData = ClimateData;', context, {
        filename: 'modules/climate_data.js'
    });
    return context.__ClimateData;
}

function utc(year, monthIndex, day, hours, minutes, seconds, ms) {
    return new Date(Date.UTC(year, monthIndex, day, hours || 0, minutes || 0, seconds || 0, ms || 0));
}

function frozenDateClass(iso) {
    const fixedTime = new Date(iso).getTime();
    class FrozenDate extends Date {
        constructor(...args) {
            if (args.length === 0) super(fixedTime);
            else super(...args);
        }
        static now() {
            return fixedTime;
        }
    }
    return FrozenDate;
}

const ClimateData = loadClimateData();

// ---------------------------------------------------------------------------
// Data model
// ---------------------------------------------------------------------------

test('data record is versioned, frozen and carries required provenance fields', () => {
    const record = ClimateData.DATA_RECORD;

    assert.equal(record.schema, 'risky-weather.climate-estimates');
    assert.equal(record.schemaVersion, 1);
    assert.equal(record.recordVersion, '1.0.0');
    assert.equal(record.reviewedBaselineCommit, '41a364d');
    assert.equal(record.reviewedAt, '2026-12-20');
    assert.equal(record.verified, false);
    assert.match(record.status, /illustrative-legacy-unverified/);
    assert.equal(Object.isFrozen(record), true);
    assert.equal(Object.isFrozen(record.carbonBudget), true);
    assert.equal(Object.isFrozen(record.warming), true);
    assert.equal(Object.isFrozen(record.cumulativeEmissions), true);
    assert.equal(Object.isFrozen(record.warming.assumptions), true);

    for (const key of ['carbonBudget', 'cumulativeEmissions', 'warming']) {
        const entry = record[key];
        assert.equal(typeof entry.sourceUrl, 'string', key + '.sourceUrl');
        assert.match(entry.sourceUrl, /^https:\/\/github\.com\/mgifford\/risky-weather\/blob\/41a364d\//, key);
        assert.equal(typeof entry.release, 'string', key + '.release');
        assert.match(entry.release, /41a364d/, key + '.release');
        assert.equal(typeof entry.publicationDate, 'string', key + '.publicationDate');
        assert.ok(entry.publicationDate.length > 0, key + '.publicationDate');
        assert.equal(typeof entry.asOf, 'string', key + '.asOf');
        assert.equal(Number.isNaN(Date.parse(entry.asOf)), false, key + '.asOf parses');
        assert.equal(typeof entry.units, 'string', key + '.units');
        assert.equal(typeof entry.baseline, 'string', key + '.baseline');
        assert.equal(typeof entry.scenario, 'string', key + '.scenario');
        assert.equal(typeof entry.uncertainty, 'string', key + '.uncertainty');
        assert.ok(Array.isArray(entry.assumptions) && entry.assumptions.length > 0, key + '.assumptions');
        assert.equal(entry.verified, false, key + '.verified');
    }

    assert.equal(record.carbonBudget.asOf, AS_OF_ISO);
    assert.equal(record.warming.asOf, ANCHOR_ISO);
    assert.equal(record.cumulativeEmissions.asOf, AS_OF_ISO);
    assert.equal(record.carbonBudget.publicationDate, 'unknown');
    assert.equal(record.warming.publicationDate, ANCHOR_ISO);

    // The legacy inputs are retained only as labelled illustrations.
    assert.equal(record.carbonBudget.remainingBudgetGtCO2, 130);
    assert.equal(record.carbonBudget.annualEmissionsGtCO2, 42.2);
    assert.equal(record.warming.anchorWarmingC, 1.3411);
    assert.equal(record.warming.rateCPerSecond, 0.00000000634);
    assert.match(record.notice, /Illustrative legacy estimate/);
    assert.match(record.notice, /not current or authoritative/);
    assert.match(record.notice, /not independently verified/);

    // No current-emissions estimate is claimed.
    assert.equal(record.cumulativeEmissions.currentAnnualEmissionsGtCO2PerYear, null);
    assert.equal(record.cumulativeEmissions.currentAnnualEmissionsStatus, 'unknown');
    assert.match(record.cumulativeEmissions.currentAnnualEmissionsNote, /not a current measurement/);
});

test('the record is immutable at runtime', () => {
    const isTypeError = (error) => Boolean(error) && error.name === 'TypeError';
    assert.throws(() => {
        'use strict';
        ClimateData.DATA_RECORD.carbonBudget.remainingBudgetGtCO2 = 1;
    }, isTypeError);
    assert.throws(() => {
        'use strict';
        ClimateData.DATA_RECORD.warming.assumptions.push('invented');
    }, isTypeError);
});

test('reference dates are fixed and do not follow the current year', () => {
    // A module loaded while the clock is in 2031 must still use the fixed dates.
    const FrozenDate = frozenDateClass('2031-06-15T12:00:00.000Z');
    const frozen = loadClimateData({ sandbox: { Date: FrozenDate } });

    assert.equal(frozen.getReferenceLabel(), 'Jan 1, 2025');
    assert.equal(frozen.getWarmingAnchorLabel(), 'Dec 14, 2025');
    assert.equal(frozen.getReferenceDate().toISOString(), AS_OF_ISO);
    assert.equal(frozen.getWarmingAnchorDate().toISOString(), ANCHOR_ISO);
    assert.equal(frozen.DATA_RECORD.carbonBudget.asOf, AS_OF_ISO);

    const budget = frozen.getCarbonBudget(); // defaults to the fake 2031 clock
    assert.equal(budget.status, 'exhausted');
    assert.equal(budget.remainingGtCO2, 0);
    assert.equal(budget.asOf.toISOString(), AS_OF_ISO);

    const warming = frozen.getWarmingEstimate();
    assert.equal(warming.asOf.toISOString(), ANCHOR_ISO);

    // Asking again with an explicit clock cannot change the stored record.
    assert.equal(frozen.getReferenceLabel(), 'Jan 1, 2025');
    assert.equal(frozen.DATA_RECORD.carbonBudget.asOf, AS_OF_ISO);
});

// ---------------------------------------------------------------------------
// Carbon budget
// ---------------------------------------------------------------------------

test('Jan 1 never refills the same remaining budget across years', () => {
    let previous = Infinity;
    const januaryFirst = [];

    for (let year = 2025; year <= 2031; year += 1) {
        const budget = ClimateData.getCarbonBudget(utc(year, 0, 1));
        januaryFirst.push({ year, remaining: budget.remainingGtCO2 });

        assert.ok(
            budget.remainingGtCO2 <= previous + 1e-9,
            `Jan 1 ${year} must not increase remaining budget (${budget.remainingGtCO2} > ${previous})`
        );
        previous = budget.remainingGtCO2;
    }

    assert.equal(januaryFirst[0].remaining, 130);
    assert.equal(januaryFirst[januaryFirst.length - 1].remaining, 0);
    assert.ok(januaryFirst.slice(1).every((entry) => entry.remaining < 130));

    for (let year = 2025; year < 2028; year += 1) {
        const before = ClimateData.getCarbonBudget(utc(year, 11, 31, 23, 59, 59, 999));
        const after = ClimateData.getCarbonBudget(utc(year + 1, 0, 1, 0, 0, 0, 0));
        assert.ok(
            after.remainingGtCO2 < before.remainingGtCO2,
            `Dec 31 ${year} -> Jan 1 ${year + 1} must fall at a constant positive emission rate`
        );
    }
});

test('a date before the baseline is explicit: no back-extrapolation and no negative depletion', () => {
    const before = ClimateData.getCarbonBudget('2024-06-01T00:00:00.000Z');
    const baseline = ClimateData.getCarbonBudget(AS_OF_ISO);

    assert.equal(before.status, 'before-baseline');
    assert.equal(before.beforeBaseline, true);
    assert.equal(before.exhausted, false);
    assert.equal(before.remainingGtCO2, 130);
    assert.equal(before.depletedGtCO2, 0);
    assert.equal(before.currentBudgetTonnes, 130000000000);
    assert.equal(before.timeRemainingSeconds, baseline.timeRemainingSeconds);

    const emissionsBefore = ClimateData.getCumulativeEmissions('2024-06-01T00:00:00.000Z');
    assert.equal(emissionsBefore.status, 'before-baseline');
    assert.equal(emissionsBefore.beforeBaseline, true);
    assert.equal(emissionsBefore.cumulativeGtCO2, 0);

    const summary = ClimateData.getCarbonBudgetSummary('2024-06-01T00:00:00.000Z');
    assert.match(summary, /before the Jan 1, 2025 reference date/);
    assert.match(summary, /no depletion is applied/);
    assert.equal(
        ClimateData.getCarbonBudgetDisplay('2024-06-01T00:00:00.000Z').text.startsWith('Before the reference date'),
        true
    );
});

test('an exhausted budget clamps at zero and stays exhausted', () => {
    const start = ClimateData.getCarbonBudget(AS_OF_ISO);
    const exhaustion = start.projectedExhaustionDate;

    assert.equal(exhaustion.toISOString(), '2028-01-31T04:15:55.450Z');
    assert.equal(start.isPhysicalDeadline, false);

    const justBefore = ClimateData.getCarbonBudget(new Date(exhaustion.getTime() - SECOND));
    assert.equal(justBefore.status, 'active');
    assert.ok(justBefore.remainingGtCO2 > 0);
    assert.ok(justBefore.timeRemainingSeconds > 0);

    const exhausted = ClimateData.getCarbonBudget(new Date(exhaustion.getTime() + SECOND));
    assert.equal(exhausted.status, 'exhausted');
    assert.equal(exhausted.beforeBaseline, false);
    assert.equal(exhausted.exhausted, true);
    assert.equal(exhausted.remainingGtCO2, 0);
    assert.equal(exhausted.currentBudgetTonnes, 0);
    assert.equal(exhausted.timeRemainingSeconds, 0);
    assert.equal(exhausted.depletedGtCO2, 130);

    const later = ClimateData.getCarbonBudget('2035-01-01T00:00:00.000Z');
    assert.equal(later.remainingGtCO2, 0);
    assert.equal(later.status, 'exhausted');

    const summary = ClimateData.getCarbonBudgetSummary(new Date(exhaustion.getTime() + SECOND));
    assert.match(summary, /exhausted legacy budget/);
    assert.match(summary, /0 GtCO2 would remain/);
    assert.match(ClimateData.getCarbonBudgetDisplay(new Date(exhaustion.getTime() + SECOND)).text, /exhausted/);

    // Still not a certain physical deadline for any date.
    assert.equal(later.isPhysicalDeadline, false);
    assert.match(ClimateData.getCarbonBudgetSummary(later.now), /not a physical deadline/);
});

test('carbon budget values follow the documented constant-rate formula and accept an injected clock', () => {
    const now = new Date('2026-12-20T00:00:00.000Z');
    const elapsedYears = (now.getTime() - Date.parse(AS_OF_ISO)) / (SECONDS_PER_YEAR * SECOND);
    const expectedRemaining = 130 - 42.2 * elapsedYears;
    const budget = ClimateData.getCarbonBudget(now);

    assert.ok(Math.abs(budget.remainingGtCO2 - expectedRemaining) < 1e-9);
    assert.ok(Math.abs(budget.timeRemainingSeconds - (expectedRemaining / 42.2) * SECONDS_PER_YEAR) < 1e-6);
    assert.equal(budget.annualEmissionsGtCO2, 42.2);

    // The same injected clock always gives the same answer (no hidden current time).
    assert.equal(ClimateData.getCarbonBudget(now).remainingGtCO2, budget.remainingGtCO2);
    assert.equal(ClimateData.getCarbonBudget(new Date(now.getTime())).remainingGtCO2, budget.remainingGtCO2);
});

test('cumulative emissions are distinct from current annual emissions', () => {
    const now = new Date('2026-12-20T00:00:00.000Z');
    const elapsedYears = (now.getTime() - Date.parse(AS_OF_ISO)) / (SECONDS_PER_YEAR * SECOND);
    const emissions = ClimateData.getCumulativeEmissions(now);

    assert.ok(Math.abs(emissions.cumulativeGtCO2 - 42.2 * elapsedYears) < 1e-9);
    assert.ok(emissions.cumulativeGtCO2 > 80 && emissions.cumulativeGtCO2 < 90);
    assert.equal(emissions.isCumulativeSince, AS_OF_ISO);
    assert.equal(emissions.isCurrentEmissionsEstimate, false);
    assert.equal(emissions.currentAnnualEmissionsGtCO2PerYear, null);
    assert.equal(emissions.currentAnnualEmissionsStatus, 'unknown');
    assert.equal(emissions.cumulativeTonnes, emissions.cumulativeGtCO2 * 1000000000);

    // The cumulative total keeps growing after the illustrative budget is exhausted.
    const later = ClimateData.getCumulativeEmissions('2040-01-01T00:00:00.000Z');
    assert.ok(later.cumulativeGtCO2 > 130);

    const summary = ClimateData.getCumulativeEmissionsSummary(now);
    assert.match(summary, /cumulative total since a stated date, not an estimate of current annual emissions/);
    assert.match(summary, /Current annual global CO2 emissions are unknown/);
    assert.match(summary, /42\.2 GtCO2 per year is only the legacy constant-rate assumption/);
    assert.match(summary, /about 83 GtCO2/);
    assert.match(summary, /since Jan 1, 2025/);
    assert.equal(
        ClimateData.getCumulativeEmissionsDisplay(now).text,
        'About 83 GtCO2 cumulative since Jan 1, 2025 — illustrative'
    );
});

// ---------------------------------------------------------------------------
// Warming
// ---------------------------------------------------------------------------

test('warming is anchored to its fixed date, injectable, and labelled an extrapolation', () => {
    const anchor = new Date(ANCHOR_ISO);
    const atAnchor = ClimateData.getWarmingEstimate(anchor);

    assert.equal(atAnchor.status, 'extrapolated');
    assert.equal(atAnchor.asOf.toISOString(), ANCHOR_ISO);
    assert.equal(atAnchor.extrapolatedC, 1.3411);
    assert.equal(atAnchor.roundedC, 1.3);
    assert.equal(atAnchor.displayC, '+1.3 °C');
    assert.equal(atAnchor.isExtrapolation, true);
    assert.equal(atAnchor.isMeasured, false);
    assert.equal(atAnchor.isLongTermEstimate, false);
    assert.equal(atAnchor.isAuthoritative, false);

    const oneYear = new Date(anchor.getTime() + SECONDS_PER_YEAR * SECOND);
    const later = ClimateData.getWarmingEstimate(oneYear);
    const expected = 1.3411 + 0.00000000634 * SECONDS_PER_YEAR;
    assert.ok(Math.abs(later.extrapolatedC - expected) < 1e-12);
    assert.equal(later.roundedC, 1.5);
    assert.equal(later.displayC, '+1.5 °C');

    // Warming rises with the clock and never resets on Jan 1.
    let previous = -Infinity;
    for (let year = 2026; year <= 2030; year += 1) {
        const value = ClimateData.getWarmingEstimate(utc(year, 0, 1)).extrapolatedC;
        assert.ok(value > previous);
        previous = value;
    }

    // The same injected clock always gives the same answer.
    assert.equal(ClimateData.getWarmingEstimate(oneYear).extrapolatedC, later.extrapolatedC);
});

test('warming before its anchor is explicit and shows the anchor only', () => {
    const before = ClimateData.getWarmingEstimate('2025-01-01T00:00:00.000Z');
    assert.equal(before.status, 'before-anchor');
    assert.equal(before.beforeAnchor, true);
    assert.equal(before.elapsedSeconds, 0);
    assert.equal(before.extrapolatedC, 1.3411);
    assert.equal(before.roundedC, 1.3);

    const summary = ClimateData.getWarmingSummary('2025-01-01T00:00:00.000Z');
    assert.match(summary, /before the Dec 14, 2025 anchor date/);
    assert.match(summary, /no extrapolation is applied/);
    assert.equal(
        ClimateData.getWarmingDisplay('2025-01-01T00:00:00.000Z').text.startsWith('Anchor only'),
        true
    );
});

test('warming summary distinguishes instantaneous extrapolation from long-term warming', () => {
    const now = new Date('2026-12-20T00:00:00.000Z');
    const summary = ClimateData.getWarmingSummary(now);

    assert.match(summary, /not a measured temperature/);
    assert.match(summary, /not current or authoritative/);
    assert.match(summary, /not independently verified/);
    assert.match(summary, /instantaneous linear extrapolation/);
    assert.match(summary, /not a scientifically estimated long-term global warming level/);
    assert.match(summary, /not a scientifically estimated long-term global warming level or a climate-model projection/);
    assert.match(summary, /rounded to one decimal place/);
    assert.match(summary, /Dec 14, 2025/);
    assert.match(summary, /41a364d/);
    assert.match(summary, /2026-12-20/);
    assert.match(summary, /about \+1\.5 °C/);
    assert.match(summary, /Method:/);
    assert.match(summary, /Source:/);
    assert.ok(!summary.includes('1.3411'), 'the summary must use the rounded anchor value');
});

// ---------------------------------------------------------------------------
// Rounding, summaries and clocks
// ---------------------------------------------------------------------------

test('rounding: whole GtCO2, one decimal °C, and coarse durations', () => {
    assert.equal(ClimateData.formatGtCO2(129.4), '129 GtCO2');
    assert.equal(ClimateData.formatGtCO2(129.5), '130 GtCO2');
    assert.equal(ClimateData.formatGtCO2(1234567.8), '1,234,568 GtCO2');
    assert.equal(ClimateData.formatGtCO2(130), '130 GtCO2');

    assert.equal(ClimateData.formatWarmingCelsius(1.3411), '+1.3 °C');
    assert.equal(ClimateData.formatWarmingCelsius(1.25), '+1.3 °C');
    assert.equal(ClimateData.formatWarmingCelsius(1.55), '+1.6 °C');
    assert.match(ClimateData.formatWarmingCelsius(1.3411), /^[+-]\d+\.\d °C$/);

    assert.equal(ClimateData.formatDuration(365.25 * 86400), 'about 1 year');
    assert.equal(ClimateData.formatDuration(400 * 86400), 'about 1.1 years');
    assert.equal(ClimateData.formatDuration(182.625 * 86400), 'about 6 months');
    assert.equal(ClimateData.formatDuration(59.6 * 86400), 'about 60 days');
    assert.equal(ClimateData.formatDuration(0), '0 days');

    const carbonDisplay = ClimateData.getCarbonBudgetDisplay('2026-12-20T00:00:00.000Z');
    assert.equal(carbonDisplay.text, 'About 47 GtCO2 would remain — about 1.1 years at the assumed constant rate');
    assert.doesNotMatch(carbonDisplay.text, /\d+\.\d+ GtCO2/);

    const warmingDisplay = ClimateData.getWarmingDisplay('2026-12-20T00:00:00.000Z');
    assert.equal(warmingDisplay.text, 'About +1.5 °C — illustrative linear extrapolation, not a measurement');
    assert.match(warmingDisplay.text, /^About [+-]\d\.\d °C/);
});

test('each accessible summary contains the rounded estimate, date, source and method', () => {
    const now = new Date('2026-12-20T12:00:00.000Z');
    const summaries = [
        ClimateData.getCarbonBudgetSummary(now),
        ClimateData.getCumulativeEmissionsSummary(now),
        ClimateData.getWarmingSummary(now)
    ];

    for (const summary of summaries) {
        assert.match(summary, /^Illustrative legacy estimate/);
        assert.match(summary, /not current or authoritative/);
        assert.match(summary, /not independently verified/);
        assert.match(summary, /2026-12-20/);
        assert.match(summary, /Method:/);
        assert.match(summary, /Source:/);
        assert.match(summary, /41a364d/);
        assert.match(summary, /reviewed 2026-12-20/);
    }

    assert.match(summaries[0], /about 47 GtCO2/);
    assert.match(summaries[0], /rounded to the nearest whole GtCO2/);
    assert.match(summaries[0], /not a physical deadline/);
    assert.match(summaries[0], /365\.25-day years/);
    assert.match(summaries[0], /Source publication date unknown/i);
    assert.doesNotMatch(summaries[0], /time to 1\.5/i);

    assert.match(summaries[1], /about 83 GtCO2/);
    assert.match(summaries[1], /current annual emissions/);

    assert.match(summaries[2], /about \+1\.5 °C/);
    assert.match(summaries[2], /rounded to one decimal place/);
});

test('every calculation function rejects an invalid injected clock', () => {
    const functions = [
        ClimateData.getCarbonBudget,
        ClimateData.getCumulativeEmissions,
        ClimateData.getWarmingEstimate,
        ClimateData.getCarbonBudgetSummary,
        ClimateData.getCumulativeEmissionsSummary,
        ClimateData.getWarmingSummary,
        ClimateData.getCarbonBudgetDisplay,
        ClimateData.getCumulativeEmissionsDisplay,
        ClimateData.getWarmingDisplay
    ];

    for (const fn of functions) {
        assert.equal(typeof fn, 'function');
        assert.throws(() => fn(new Date('not a date')), /ClimateData: "now"/);
        assert.throws(() => fn('not a date either'), /ClimateData: "now"/);
    }
});

// ---------------------------------------------------------------------------
// Static checks for the UI modules
// ---------------------------------------------------------------------------

const UI_FILES = ['modules/carbon.js', 'modules/carbon_live.js', 'modules/warming.js', 'modules/emissions.js'];

test('UI modules hide ticking displays and provide static summaries without live regions', () => {
    for (const file of UI_FILES) {
        const source = readModule(file);

        assert.match(source, /aria-hidden="true"/, file + ' must hide its ticking numeric display');
        assert.doesNotMatch(source, /aria-live/i, file + ' must not announce interval updates');
        assert.match(source, /prefers-reduced-motion/, file + ' must respect reduced motion');
        assert.match(source, /climate-summary/, file + ' must include a static summary paragraph');
        assert.match(source, /pauseButton\.hidden = true/, file + ' must stop automatic updates for reduced motion');
        assert.match(source, /UPDATE_INTERVAL_MS = 60000/, file + ' must not tick rapidly');
        assert.match(source, /aria-controls=/, file + ' pause button must identify what it controls');
        assert.match(source, /target="_blank" rel="noopener noreferrer"/, file + ' source links need safe rel');
        assert.doesNotMatch(source, /setInterval\(\s*update\s*,\s*(?:100|200|250|500|1000)\s*\)/);
        assert.doesNotMatch(
            source,
            /\b(?:130|42\.2|1\.3411|0\.00000000634)\b/,
            file + ' must not restate climate constants; use the shared record'
        );
    }

    assert.match(readModule('modules/carbon.js'), /getCarbonBudgetSummary/);
    assert.match(readModule('modules/carbon.js'), /getCarbonBudgetDisplay/);
    assert.match(readModule('modules/carbon_live.js'), /getCarbonBudgetSummary/);
    assert.match(readModule('modules/carbon_live.js'), /getCarbonBudgetDisplay/);
    assert.match(readModule('modules/warming.js'), /getWarmingSummary/);
    assert.match(readModule('modules/warming.js'), /getWarmingDisplay/);
    assert.match(readModule('modules/emissions.js'), /getCumulativeEmissionsSummary/);
    assert.match(readModule('modules/emissions.js'), /getCumulativeEmissionsDisplay/);
});

test('legacy annual-reset code, the static 2029 deadline and 8-decimal display are gone', () => {
    const data = readModule('modules/climate_data.js');
    const carbon = readModule('modules/carbon.js');

    assert.doesNotMatch(data, /getUTCFullYear\(\)\s*,\s*0\s*,\s*1/);
    assert.doesNotMatch(data, /Date\.UTC\(\s*now/);
    assert.doesNotMatch(data, /toFixed\(8\)/);
    assert.doesNotMatch(carbon, /TARGET_DATE|2029-07-22/);
    assert.doesNotMatch(carbon, /2029/);

    for (const file of UI_FILES.concat('modules/climate_data.js')) {
        assert.doesNotMatch(readModule(file), /toFixed\(\s*[5-9]\s*\)/, file + ' must not show excessive precision');
    }

    // Fixed dates live only in the versioned record.
    assert.match(data, /recordVersion/);
    assert.match(data, /reviewedBaselineCommit/);
    assert.match(carbon, /const Carbon = \(\(\) =>/);
    assert.match(readModule('modules/carbon_live.js'), /const CarbonLive = \(\(\) =>/);
    assert.match(readModule('modules/warming.js'), /const Warming = \(\(\) =>/);
    assert.match(readModule('modules/emissions.js'), /const Emissions = \(\(\) =>/);
});

test('live-counter no longer defines a second set of climate constants', () => {
    const data = readModule('live-counter/data.js');
    const widget = readModule('live-counter/global-counter.js');
    const python = readModule('live-counter/live-counter.py');

    assert.match(data, /ClimateData\.DATA_RECORD/);
    assert.doesNotMatch(data, /\b(?:130|42\.2|1\.3411|0\.00000000634)\b/);
    assert.doesNotMatch(data, /REMAINING_SECONDS/);

    assert.match(widget, /getCarbonBudgetSummary/);
    assert.match(widget, /getWarmingSummary/);
    assert.doesNotMatch(widget, /setInterval\s*\(/);
    assert.doesNotMatch(widget, /seededRandom|DAILY_SEED/);

    assert.match(python, /retired/i);
    assert.match(python, /modules\/climate_data\.js/);
    assert.doesNotMatch(python, /\b(?:130|42\.2|1\.3411|0\.00000000634)\b/);
});

// ---------------------------------------------------------------------------
// Minimal DOM smoke test: rendering does not reintroduce the old problems.
// ---------------------------------------------------------------------------

class FakeElement {
    constructor() {
        this._html = '';
        this._text = '';
        this.hidden = false;
        this.listeners = {};
        this.children = [];
        this.attributes = {};
    }
    set innerHTML(value) { this._html = String(value); }
    get innerHTML() { return this._html; }
    set textContent(value) { this._text = String(value); }
    get textContent() { return this._text; }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    addEventListener(type, handler) { this.listeners[type] = handler; }
    appendChild(child) { this.children.push(child); return child; }
}

function renderUiModule(file, globalName, containerId, reducedMotion) {
    const container = new FakeElement();
    const subElements = new Map();
    container.querySelector = (selector) => {
        if (!subElements.has(selector)) subElements.set(selector, new FakeElement());
        return subElements.get(selector);
    };

    const intervalCalls = [];
    const cleared = [];
    const document = {
        getElementById(id) { return id === containerId ? container : null; },
        createElement() { return new FakeElement(); }
    };
    const window = {
        matchMedia(query) {
            return { matches: Boolean(reducedMotion) && query === '(prefers-reduced-motion: reduce)' };
        }
    };
    let nextIntervalId = 0;
    const context = vm.createContext({
        console,
        document,
        window,
        setInterval(fn, ms) { intervalCalls.push(ms); nextIntervalId += 1; return nextIntervalId; },
        clearInterval(id) { cleared.push(id); }
    });

    vm.runInContext(readModule('modules/climate_data.js') + '\n;globalThis.ClimateData = ClimateData;', context);
    vm.runInContext(readModule(file) + '\n;globalThis.__Ui = ' + globalName + ';', context);
    context.__Ui.render(containerId);

    return {
        container,
        subElements,
        intervalCalls,
        cleared,
        climateData: context.ClimateData
    };
}

test('rendered climate blocks contain an aria-hidden display and a static accessible summary', () => {
    const cases = [
        ['modules/carbon.js', 'Carbon', 'carbon-section', '#carbon-countdown', '#carbon-estimate-summary'],
        ['modules/carbon_live.js', 'CarbonLive', 'carbon-live-section', '#carbon-live-countdown', '#carbon-live-estimate-summary'],
        ['modules/warming.js', 'Warming', 'warming-section', '#warming-counter', '#warming-summary'],
        ['modules/emissions.js', 'Emissions', 'emissions-section', '#emissions-counter', '#emissions-summary']
    ];

    for (const [file, globalName, containerId, valueSelector, summarySelector] of cases) {
        const rendered = renderUiModule(file, globalName, containerId, false);
        const html = rendered.container.innerHTML;

        assert.match(html, /Illustrative /, file + ' title must use the illustrative label');
        assert.match(html, /aria-hidden="true"/, file + ' rendered display must be aria-hidden');
        assert.doesNotMatch(html, /aria-live/, file + ' rendered block must not have a live region');
        assert.match(html, /class="climate-summary"/, file + ' must have a static summary');
        assert.match(html, /<button type="button" class="climate-pause" aria-controls=/, file + ' pause control');
        assert.match(html, /rel="noopener noreferrer"/, file + ' external source link is safe');

        const summary = rendered.subElements.get(summarySelector).textContent;
        assert.match(summary, /^Illustrative legacy estimate/, file + ' summary content');
        assert.match(summary, /Method:/, file + ' summary method');
        assert.match(summary, /Source:/, file + ' summary source');

        const display = rendered.subElements.get(valueSelector).textContent;
        assert.ok(display.length > 0, file + ' display is filled');
        assert.doesNotMatch(display, /NaN|undefined/, file + ' display must not contain NaN/undefined');
        assert.equal(rendered.intervalCalls.length, 1, file + ' starts one slow interval');
        assert.equal(rendered.intervalCalls[0], 60000, file + ' update interval');
    }
});

test('reduced motion leaves the static views without starting a timer', () => {
    const cases = [
        ['modules/carbon.js', 'Carbon', 'carbon-section'],
        ['modules/carbon_live.js', 'CarbonLive', 'carbon-live-section'],
        ['modules/warming.js', 'Warming', 'warming-section'],
        ['modules/emissions.js', 'Emissions', 'emissions-section']
    ];

    for (const [file, globalName, containerId] of cases) {
        const rendered = renderUiModule(file, globalName, containerId, true);
        assert.equal(rendered.intervalCalls.length, 0, file + ' must not start a timer for reduced motion');
        assert.ok(rendered.container.innerHTML.length > 0, file + ' still renders static content');
        assert.equal(rendered.subElements.get('.climate-pause').hidden, true, file + ' hides the unused pause control');
    }
});

test('a missing climate data module fails visibly instead of showing numbers', () => {
    const container = new FakeElement();
    const document = {
        getElementById() { return container; },
        createElement() { return new FakeElement(); }
    };
    const context = vm.createContext({ console, document, window: { matchMedia: () => ({ matches: false }) } });
    vm.runInContext(readModule('modules/carbon.js') + '\n;globalThis.__Ui = Carbon;', context);
    context.__Ui.render('carbon-section');

    assert.equal(container.children.length, 1);
    assert.match(container.children[0].textContent, /unavailable/i);
    assert.match(container.children[0].textContent, /No numbers are shown/);
});

test('live-counter data shim is empty without ClimateData and mirrors the shared record with it', () => {
    const dataSource = readModule('live-counter/data.js');
    const alone = vm.createContext({});
    vm.runInContext(dataSource + '\n;globalThis.__CONFIG = CONFIG_DATA;', alone);
    assert.equal(alone.__CONFIG.status, 'unavailable');
    assert.match(alone.__CONFIG.notice, /Load modules\/climate_data\.js first/);

    const context = vm.createContext({});
    vm.runInContext(readModule('modules/climate_data.js') + '\n;globalThis.ClimateData = ClimateData;', context);
    vm.runInContext(dataSource + '\n;globalThis.__CONFIG = CONFIG_DATA;', context);
    const config = context.__CONFIG;
    assert.equal(config.status, context.ClimateData.DATA_RECORD.status);
    assert.equal(config.recordVersion, context.ClimateData.DATA_RECORD.recordVersion);
    assert.equal(config.CARBON_AS_OF, AS_OF_ISO);
    assert.equal(config.CARBON_REMAINING_BUDGET_GTCO2, 130);
    assert.equal(config.CARBON_ANNUAL_EMISSIONS_GTCO2, 42.2);
    assert.equal(config.WARMING_AS_OF, ANCHOR_ISO);
    assert.equal(config.WARMING_ANCHOR_C, 1.3411);
});

test('methodology document records the baseline, model fields, formulas, limits and block URLs', () => {
    const doc = readModule('docs/CLIMATE_ESTIMATES.md');
    for (const term of [
        '41a364d', 'DATA_RECORD', 'asOf', 'release', 'publicationDate', 'units',
        'baseline', 'scenario', 'uncertainty', 'assumptions', '365.25',
        'before-baseline', 'exhausted', 'rounded', 'one decimal', 'whole GtCO2',
        'not independently verified', 'prefers-reduced-motion', 'aria-hidden',
        '?blocks=carbon', '?blocks=carbon-live', '?blocks=warming', '?blocks=emissions',
        'not a physical deadline', 'instantaneous linear extrapolation'
    ]) {
        assert.ok(doc.includes(term), 'docs/CLIMATE_ESTIMATES.md should include: ' + term);
    }
    assert.match(doc, /22 tests, 22 pass, 0 fail/);
});
