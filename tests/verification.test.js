'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSandbox } = require('./helpers/load-module');

const sandbox = createSandbox();
sandbox.load('modules/verification.js');
const V = sandbox.get('Verification');

function approx(actual, expected, tolerance = 1e-12) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≉ ${expected}`);
}

test('Brier score uses the quadratic probability score for the matched binary event', () => {
  approx(V.brierScore(0.8, true), 0.04);
  approx(V.brierScore(0.2, true), 0.64);
  approx(V.brierScore(0.8, false), 0.64);
  approx(V.brierScore(0.2, false), 0.04);
});

test('Brier endpoints and invalid inputs', () => {
  assert.equal(V.brierScore(0, true), 1);
  assert.equal(V.brierScore(1, true), 0);
  assert.equal(V.brierScore(0, false), 0);
  assert.equal(V.brierScore(1, false), 1);
  for (const bad of [-0.01, 1.01, NaN, Infinity, null, undefined, '0.5']) {
    assert.equal(V.brierScore(bad, true), null, `probability ${String(bad)} must be rejected`);
  }
  assert.equal(V.brierScore(0.5, 'yes'), null);
  assert.equal(V.brierScore(0.5, 1), null);
});

test('absolute error stays in the original metric units and distinguishes zero from missing', () => {
  assert.equal(V.absoluteError(5, 2), 3); // mm, not a percentage
  assert.equal(V.absoluteError(0, 0), 0);
  assert.equal(V.absoluteError(0, 2), 2);
  assert.equal(V.absoluteError(null, 0), null);
  assert.equal(V.absoluteError(undefined, 0), null);
  assert.equal(V.absoluteError('3', 0), null);
  assert.equal(V.absoluteError(NaN, 0), null);
});

test('summaries count valid values only and never turn missing into zero', () => {
  const s = V.summarize([0.04, null, 0.64, undefined, NaN, 0]);
  assert.equal(s.count, 3);
  assert.equal(s.excluded, 3);
  approx(s.mean, (0.04 + 0.64 + 0) / 3);
  const empty = V.summarize([]);
  assert.equal(empty.count, 0);
  assert.equal(empty.excluded, 0);
  assert.equal(empty.mean, null);
});

test('dates use the location timezone, including DST and the date line', () => {
  assert.equal(V.localDate('2026-01-01T04:30:00Z', 'America/Toronto'), '2025-12-31');
  assert.equal(V.localDate('2026-01-01T04:30:00Z', 'Asia/Tokyo'), '2026-01-01');
  assert.equal(V.localDate('2026-01-01T09:59:00Z', 'Pacific/Kiritimati'), '2026-01-01');
  assert.equal(V.localDate('2026-01-01T10:00:00Z', 'Pacific/Kiritimati'), '2026-01-02');
  // 2026-03-08 is the US/Canada spring-forward day.
  assert.equal(V.localDate('2026-03-09T03:59:00Z', 'America/Toronto'), '2026-03-08');
  assert.equal(V.localDate('2026-03-09T04:00:00Z', 'America/Toronto'), '2026-03-09');
  assert.equal(V.isDayComplete('2026-03-08', 'America/Toronto', '2026-03-09T03:59:00Z'), false);
  assert.equal(V.isDayComplete('2026-03-08', 'America/Toronto', '2026-03-09T04:00:00Z'), true);
  // Fall-back day.
  assert.equal(V.localDate('2026-11-02T04:59:00Z', 'America/Toronto'), '2026-11-01');
  assert.equal(V.isDayComplete('2026-11-01', 'America/Toronto', '2026-11-02T05:00:00Z'), true);
  // Date-line fixture: same instant is still "yesterday" in UTC+14.
  assert.equal(V.isDayComplete('2026-01-01', 'Pacific/Kiritimati', '2026-01-01T09:59:00Z'), false);
  assert.equal(V.isDayComplete('2026-01-01', 'Pacific/Kiritimati', '2026-01-01T10:00:00Z'), true);
});

test('date validation rejects impossible calendar dates', () => {
  assert.equal(V.isValidDateString('2025-02-30'), false);
  assert.equal(V.isValidDateString('2024-02-29'), true);
  assert.equal(V.isValidDateString('2025-1-1'), false);
  assert.equal(V.daysBetween('2026-01-01', '2026-01-03'), 2);
  assert.equal(V.daysBetween('nope', '2026-01-03'), null);
});

function makeDefaultProvenance(dates) {
  const byModel = {};
  for (const modelId of ['gem_regional', 'ecmwf_ifs025']) {
    byModel[modelId] = {};
    for (const date of dates) {
      byModel[modelId][date] = {};
      for (const key of ['tempMax', 'tempMin', 'precipAmount']) {
        byModel[modelId][date][key] = { requestedModelId: modelId, actualSourceModelId: modelId, kind: 'native' };
      }
    }
  }
  return { schemaVersion: 1, byModel };
}

function makeData(overrides = {}) {
  const dates = overrides.dates || ['2026-01-01', '2026-01-02'];
  const daily = {
    time: dates,
    temperature_2m_max_gem_regional: [1, null],
    temperature_2m_min_gem_regional: [-5, -6],
    precipitation_probability_max_gem_regional: [40, 55],
    precipitation_sum_gem_regional: [0, 2.4],
    snowfall_sum_gem_regional: [0, 3.5],
    windspeed_10m_max_gem_regional: [10, 20],
    windgusts_10m_max_gem_regional: [20, 30],
    weather_code_gem_regional: [1, 71],
    temperature_2m_max_ecmwf_ifs025: [2, 3],
    temperature_2m_min_ecmwf_ifs025: [-4, -7],
    precipitation_probability_max_ecmwf_ifs025: [30, 65],
    precipitation_sum_ecmwf_ifs025: [0.4, 1.1],
    snowfall_sum_ecmwf_ifs025: [0, 1.5],
    windspeed_10m_max_ecmwf_ifs025: [11, 22],
    windgusts_10m_max_ecmwf_ifs025: [21, 32],
    weather_code_ecmwf_ifs025: [2, 73]
  };
  if (overrides.daily) Object.assign(daily, overrides.daily);
  return {
    timezone: overrides.timezone || 'America/Toronto',
    daily,
    provenance: overrides.provenance || makeDefaultProvenance(dates)
  };
}

const config = {
  modelA: 'gem_regional',
  modelB: 'ecmwf_ifs025',
  nameA: 'GEM (Canada)',
  nameB: 'ECMWF (Euro)'
};

function makeRecord(now = '2026-01-01T15:00:00Z', data = makeData()) {
  return V.buildForecastRecord({
    data, config, lat: 45.4215, lon: -75.6972, city: 'Ottawa', country: 'Canada', now
  });
}

test('buildForecastRecord keeps probability, amount, snow and temperature separate', () => {
  const record = makeRecord();
  assert.equal(record.schemaVersion, 2);
  assert.equal(record.savedDate, '2026-01-01');
  assert.equal(record.timezone, 'America/Toronto');
  assert.equal(record.location.key, '45.422,-75.697');
  assert.equal(record.simulation, false);
  assert.equal(V.isVerificationEligible(record), true);

  const dayA = record.forecasts.modelA.days[0];
  assert.equal(dayA.precipProbabilityMax, 40);
  assert.equal(dayA.precipAmount, 0);
  assert.equal(dayA.snowAmount, 0);
  assert.equal(dayA.tempMax, 1);
  assert.equal(dayA.leadDays, 0);
  // Missing remains missing, never zero.
  assert.equal(record.forecasts.modelA.days[1].tempMax, null);
  assert.equal(record.forecasts.modelA.days[1].precipAmount, 2.4);
  assert.equal(record.probabilitySemantics.scored, false);
  assert.equal(record.forecasts.modelA.id, 'gem_regional');
  assert.equal(record.forecasts.modelB.id, 'ecmwf_ifs025');
  assert.equal(record.source.modelRunTime, null);
  assert.match(record.source.note, /collection|retrieval|retrieved/i);
});

test('buildForecastRecord copies per-variable provenance for fallback values', () => {
  const fallbackEntry = { requestedModelId: 'gem_regional', actualSourceModelId: 'gem_global', kind: 'fallback', reason: 'missing-regional-value', issuedAt: null };
  const data = makeData({
    provenance: { schemaVersion: 1, byModel: { gem_regional: { '2026-01-02': { tempMax: fallbackEntry, windSpeedMax: fallbackEntry } } } }
  });
  const record = V.buildForecastRecord({ data, config, lat: 45, lon: -75, now: '2026-01-01T15:00:00Z' });
  assert.equal(record.forecasts.modelA.days[1].provenance.tempMax.actualSourceModelId, 'gem_global');
  assert.equal(record.forecasts.modelA.days[1].provenance.windSpeedMax.actualSourceModelId, 'gem_global');
  assert.equal(record.forecasts.modelA.days[0].provenance.tempMax, undefined);
  assert.equal(record.forecasts.modelB.days[1].provenance.tempMax, undefined, 'fallback provenance must not be copied to the other model');
});

test('buildForecastRecord rejects invalid inputs instead of inventing data', () => {
  assert.throws(() => V.buildForecastRecord({ data: null, config, lat: 1, lon: 1 }));
  assert.throws(() => V.buildForecastRecord({ data: makeData(), config, lat: 999, lon: 1 }));
  assert.throws(() => V.buildForecastRecord({ data: makeData(), config: {}, lat: 1, lon: 1 }));
});

test('legacy records are retained but explicitly unverified', () => {
  const legacy = V.markLegacyRecord({ savedDate: '2025-12-20', forecasts: { modelA: { days: [] } } });
  assert.equal(legacy.legacy, true);
  assert.equal(legacy.verificationEligible, false);
  assert.equal(legacy.savedDate, '2025-12-20');
  assert.equal(V.isVerificationEligible(legacy), false);
  assert.equal(V.isVerificationEligible({ ...makeRecord(), simulation: true }), false);
});

test('evaluateDay compares temperatures and amounts in their own units and never scores the hourly-max probability', () => {
  const record = makeRecord();
  record.id = 'record-1';
  const actual = {
    date: '2026-01-02',
    tempMaxC: 10,
    tempMinC: 2,
    precipitationSumMm: 2,
    rainSumMm: 0.5,
    snowfallSumCm: 0,
    source: { provider: 'test archive', dataKind: 'reanalysis', fetchedAt: 'x' }
  };
  const result = V.evaluateDay(record, '2026-01-02', actual, '2026-01-04T00:00:00Z');
  // GEM day 2: tempMax null, tempMin -6, precipAmount 2.4; ECMWF: 3, -7, 1.1
  assert.equal(result.metrics.tempMax.errors.A, null);
  assert.equal(result.metrics.tempMax.errors.B, 7);
  assert.equal(result.metrics.tempMax.closer, null); // only comparisons where BOTH are valid
  assert.equal(result.metrics.tempMin.errors.A, 8);
  assert.equal(result.metrics.tempMin.errors.B, 9);
  assert.equal(result.metrics.tempMin.closer, 'A');
  approx(result.metrics.precipAmount.errors.A, 0.4);
  approx(result.metrics.precipAmount.errors.B, 0.9);
  assert.equal(result.metrics.precipAmount.unit, 'mm');
  assert.equal(result.metrics.tempMax.unit, '°C');
  // 5 mm vs 2 mm would be 3 mm — the old code's percentage/amount mix is gone.
  assert.equal(V.absoluteError(5, 2), 3);
  // A probability is stored for display but is not a day-level scored event.
  assert.equal(result.probability.scored, false);
  assert.equal(result.probability.A, 55);
  assert.equal(result.probability.B, 65);
  assert.equal(result.metrics.precipAmount.predictions.A, 2.4);
  assert.ok(result.verifiedAt.startsWith('2026-01-04'));
});

test('evaluateDay treats zero as a valid value and missing observations as unscored', () => {
  const data = makeData({
    dates: ['2026-01-01'],
    daily: {
      time: ['2026-01-01'],
      temperature_2m_max_gem_regional: [0],
      temperature_2m_min_gem_regional: [0],
      precipitation_sum_gem_regional: [0],
      temperature_2m_max_ecmwf_ifs025: [0],
      temperature_2m_min_ecmwf_ifs025: [0],
      precipitation_sum_ecmwf_ifs025: [0]
    }
  });
  const record = V.buildForecastRecord({ data, config, lat: 45, lon: -75, now: '2026-01-01T15:00:00Z' });
  record.id = 'zero-record';
  const result = V.evaluateDay(record, '2026-01-01', {
    tempMaxC: 0, tempMinC: 0, precipitationSumMm: 0, rainSumMm: 0, snowfallSumCm: 0
  }, '2026-01-02T00:00:00Z');
  assert.equal(result.metrics.tempMax.errors.A, 0);
  assert.equal(result.metrics.tempMin.errors.A, 0);
  assert.equal(result.metrics.precipAmount.errors.A, 0);
  assert.equal(result.metrics.precipAmount.closer, 'tie');
  assert.equal(result.observation.status, 'available');

  const missing = V.evaluateDay(record, '2026-01-01', {
    tempMaxC: null, tempMinC: null, precipitationSumMm: null
  });
  assert.equal(missing.observation.status, 'unavailable');
  assert.equal(missing.metrics.tempMax.closer, null);
  assert.equal(missing.metrics.precipAmount.errors.A, null);
});

test('extractActuals aligns by date and treats empty archive rows as missing', () => {
  const response = {
    daily: {
      time: ['2026-01-01', '2026-01-02'],
      temperature_2m_max: [1.2, 5.4],
      temperature_2m_min: [-3, -1],
      precipitation_sum: [0, 2.5],
      rain_sum: [0, 2.5],
      snowfall_sum: [0, 0]
    }
  };
  const second = V.extractActuals(response, '2026-01-02', 'fetched');
  assert.equal(second.tempMaxC, 5.4);
  assert.equal(second.precipitationSumMm, 2.5);
  assert.match(second.source.dataKind, /reanalysis/i);
  assert.equal(V.extractActuals(response, '2026-01-03'), null);
  assert.equal(V.extractActuals({ daily: { time: ['2026-01-01'], temperature_2m_max: [null], precipitation_sum: [null] } }, '2026-01-01'), null);
});

test('evaluateDay marks shared actual source and unknown provenance as incomparable per metric', () => {
  const record = makeRecord();
  record.forecasts.modelA.days[0].provenance.tempMax = { actualSourceModelId: 'gem_global', kind: 'fallback' };
  record.forecasts.modelB.days[0].provenance.tempMax = { actualSourceModelId: 'gem_global', kind: 'native' };
  delete record.forecasts.modelA.days[0].provenance.tempMin;
  delete record.forecasts.modelB.days[0].provenance.tempMin;
  const result = V.evaluateDay(record, '2026-01-01', {
    date: '2026-01-01', tempMaxC: 0, tempMinC: 0, precipitationSumMm: 0,
    rainSumMm: 0, snowfallSumCm: 0, source: { provider: 'synthetic fixture', dataKind: 'fixture' }
  }, '2026-01-02T00:00:00Z');
  assert.equal(result.metrics.tempMax.comparable, false);
  assert.equal(result.metrics.tempMax.exclusion, 'shared-source');
  assert.equal(result.metrics.tempMax.closer, null);
  assert.ok(Number.isFinite(result.metrics.tempMax.errors.A));
  assert.equal(result.metrics.tempMin.comparable, false);
  assert.equal(result.metrics.tempMin.exclusion, 'unknown-source');
  assert.equal(result.metrics.precipAmount.comparable, true);
  assert.notEqual(result.metrics.precipAmount.closer, null);
});
