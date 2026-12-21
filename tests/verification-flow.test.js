'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSandbox } = require('./helpers/load-module');

let V;

function setup() {
  const sandbox = createSandbox({ withLocalStorage: true });
  sandbox.load('modules/verification.js');
  sandbox.load('modules/storage.js');
  sandbox.load('modules/battles.js');
  V = sandbox.get('Verification');
  return {
    sandbox,
    localStorage: sandbox.localStorage,
    V,
    Storage: sandbox.get('Storage'),
    Battles: sandbox.get('Battles')
  };
}

const CONFIG = {
  modelA: 'gem_regional',
  modelB: 'ecmwf_ifs025',
  nameA: 'GEM (Canada)',
  nameB: 'ECMWF (Euro)'
};

const FIELD_BY_KEY = {
  tempMax: 'temperature_2m_max',
  tempMin: 'temperature_2m_min',
  precipAmount: 'precipitation_sum',
  precipProbabilityMax: 'precipitation_probability_max'
};
const DEFAULTS = { tempMax: 10, tempMin: 0, precipAmount: 1, precipProbabilityMax: 50 };

function dailyArray(spec, count) {
  if (spec === undefined) return null;
  if (Array.isArray(spec)) {
    return Array.from({ length: count }, (_, i) => spec[i] === undefined ? null : spec[i]);
  }
  return Array.from({ length: count }, (_, i) => typeof spec === 'function' ? spec(i) : spec);
}

function makeDefaultProvenance(dates) {
  const byModel = {};
  for (const modelId of [CONFIG.modelA, CONFIG.modelB]) {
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

function makeData(timezone, dates, values = {}) {
  const daily = { time: dates };
  for (const [key, field] of Object.entries(FIELD_BY_KEY)) {
    for (const [modelName, modelId] of [['a', CONFIG.modelA], ['b', CONFIG.modelB]]) {
      const spec = values[modelName]?.[key];
      const arr = dailyArray(spec === undefined ? DEFAULTS[key] : spec, dates.length);
      daily[`${field}_${modelId}`] = arr;
    }
  }
  return { timezone, daily, provenance: makeDefaultProvenance(dates) };
}

let counter = 0;
function makeRecord({ id, now, timezone = 'America/Toronto', dates, lat = 45.4215, lon = -75.6972, a, b }) {
  const record = V.buildForecastRecord({
    data: makeData(timezone, dates, { a, b }),
    config: CONFIG,
    lat,
    lon,
    city: 'Test City',
    country: 'Testland',
    now
  });
  record.id = id || `record-${++counter}`;
  return record;
}

function nextDate(date) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function rangeDates(start, end) {
  const out = [];
  for (let d = start; d <= end; d = nextDate(d)) out.push(d);
  return out;
}

function archiveFor(dates, valueFor) {
  const day = date => (typeof valueFor === 'function' ? valueFor(date) : (valueFor[date] || { tempMax: 10, tempMin: 0, precip: 2 }));
  return {
    daily: {
      time: dates,
      temperature_2m_max: dates.map(d => day(d).tempMax),
      temperature_2m_min: dates.map(d => day(d).tempMin),
      precipitation_sum: dates.map(d => day(d).precip),
      rain_sum: dates.map(d => day(d).precip),
      snowfall_sum: dates.map(() => 0)
    }
  };
}

test('eligible past forecasts are verified once across visits, independent of the newest record', async () => {
  const { V: _V, Storage, Battles } = setup();
  const calls = [];
  let actuals = {};

  async function fetchActual(lat, lon, start, end) {
    calls.push({ lat, lon, start, end });
    return archiveFor(rangeDates(start, end), actuals);
  }

  // Day 1: save a 3-day forecast; nothing has completed yet in Toronto.
  const r1 = makeRecord({ id: 'r1', now: '2026-01-01T15:00:00Z', dates: ['2026-01-01', '2026-01-02', '2026-01-03'], a: { tempMax: [8, 9, 10] }, b: { tempMax: [9, 8, 11] } });
  assert.equal(r1.savedDate, '2026-01-01');
  assert.equal(Storage.saveForecastRecord(r1), true);
  let summary = await Battles.verifyEligibleDays({ now: '2026-01-01T15:00:00Z', fetchActual });
  assert.equal(summary.candidates, 0);
  assert.equal(calls.length, 0);

  // Day 2: visit again and save another forecast. Jan 1 (from the *older* record) is now complete.
  const r2 = makeRecord({ id: 'r2', now: '2026-01-02T15:00:00Z', dates: ['2026-01-02', '2026-01-03'], a: { tempMax: [11, 12] }, b: { tempMax: [12, 13] } });
  Storage.saveForecastRecord(r2);
  summary = await Battles.verifyEligibleDays({ now: '2026-01-02T15:00:00Z', fetchActual });
  assert.equal(summary.candidates, 1);
  assert.equal(summary.verifiedThisRun, 1);
  assert.deepEqual(calls.map(c => [c.start, c.end]), [['2026-01-01', '2026-01-01']]);
  assert.ok(Storage.getVerification('r1', '2026-01-01'));
  assert.equal(Object.keys(Storage.getVerifications()).length, 1);

  // Refresh on the same day: no duplicate verification, no extra fetch.
  summary = await Battles.verifyEligibleDays({ now: '2026-01-02T15:00:00Z', fetchActual });
  assert.equal(summary.candidates, 0);
  assert.equal(summary.verifiedThisRun, 0);
  assert.equal(calls.length, 1);
  assert.equal(Object.keys(Storage.getVerifications()).length, 1);

  // Day 3: another forecast. Both older snapshots that predicted Jan 2 are now
  // eligible — verification is not tied to the newest record.
  const r3 = makeRecord({ id: 'r3', now: '2026-01-03T15:00:00Z', dates: ['2026-01-03', '2026-01-04'] });
  Storage.saveForecastRecord(r3);
  summary = await Battles.verifyEligibleDays({ now: '2026-01-03T15:00:00Z', fetchActual });
  assert.equal(summary.candidates, 2);
  assert.equal(summary.verifiedThisRun, 2);
  assert.ok(Storage.getVerification('r1', '2026-01-02'));
  assert.ok(Storage.getVerification('r2', '2026-01-02'));
  assert.equal(Object.keys(Storage.getVerifications()).length, 3);
  assert.deepEqual(calls[1].start, '2026-01-02');

  // Re-run again: idempotent.
  summary = await Battles.verifyEligibleDays({ now: '2026-01-03T15:00:00Z', fetchActual });
  assert.equal(summary.candidates, 0);
  assert.equal(Object.keys(Storage.getVerifications()).length, 3);

  const aggregate = Battles.getSummary({ now: '2026-01-03T15:00:00Z' });
  assert.equal(aggregate.verifiedDays, 3);
  assert.ok(aggregate.groups.some(group => group.metrics.tempMax && group.metrics.tempMax.sampleCount >= 1));
  assert.equal(aggregate.pendingCandidates, 0);
});

test('a different city never reuses the first city\'s observations, and same-day snapshots survive', async () => {
  const { Storage, Battles } = setup();
  const ottawa = makeRecord({ id: 'ottawa', now: '2026-01-01T15:00:00Z', dates: ['2026-01-01'], lat: 45.4215, lon: -75.6972 });
  const toronto = makeRecord({ id: 'toronto', now: '2026-01-01T15:00:00Z', dates: ['2026-01-01'], lat: 43.6532, lon: -79.3832 });
  assert.equal(Storage.saveForecastRecord(ottawa), true);
  assert.equal(Storage.saveForecastRecord(toronto), true);
  assert.equal(Storage.getEligibleForecasts().length, 2);

  const calls = [];
  async function fetchActual(lat, lon, start, end) {
    calls.push({ lat, lon, start, end });
    const isOttawa = Math.abs(lat - 45.4215) < 0.01;
    return archiveFor(rangeDates(start, end), () => ({
      tempMax: isOttawa ? 1 : 20,
      tempMin: isOttawa ? -4 : 5,
      precip: isOttawa ? 0 : 7
    }));
  }

  const summary = await Battles.verifyEligibleDays({ now: '2026-01-02T15:00:00Z', fetchActual });
  assert.equal(summary.verifiedThisRun, 2);
  assert.equal(calls.length, 2);
  // Each request is for one location only and its own coordinates.
  assert.ok(calls.some(c => Math.abs(c.lat - 45.4215) < 0.01));
  assert.ok(calls.some(c => Math.abs(c.lat - 43.6532) < 0.01));
  assert.equal(Storage.getVerification('ottawa', '2026-01-01').metrics.tempMax.actual, 1);
  assert.equal(Storage.getVerification('toronto', '2026-01-01').metrics.tempMax.actual, 20);
  assert.equal(Storage.getVerification('ottawa', '2026-01-01').metrics.precipAmount.actual, 0);
  assert.equal(Storage.getVerification('toronto', '2026-01-01').metrics.precipAmount.actual, 7);
  // Same-day, same-coordinates snapshots for different locations are still both stored.
  assert.equal(Storage.getEligibleForecasts().length, 2);
});

test('late or unavailable archive data stays pending and is never scored as zero', async () => {
  const { Storage, Battles } = setup();
  const record = makeRecord({ id: 'pending', now: '2026-01-01T15:00:00Z', dates: ['2026-01-01'] });
  Storage.saveForecastRecord(record);
  const now = '2026-01-03T15:00:00Z';

  let summary = await Battles.verifyEligibleDays({ now, fetchActual: async () => null });
  assert.equal(summary.candidates, 1);
  assert.equal(summary.pending, 1);
  assert.equal(summary.verifiedThisRun, 0);
  assert.equal(Object.keys(Storage.getVerifications()).length, 0);
  assert.equal(Battles.getSummary({ now }).pendingCandidates, 1);
  assert.equal(Battles.getSummary({ now }).verifiedDays, 0);

  // An archive row exists but all values are missing (e.g. not yet processed).
  summary = await Battles.verifyEligibleDays({
    now,
    fetchActual: async (lat, lon, start, end) => ({
      daily: {
        time: rangeDates(start, end),
        temperature_2m_max: [null], temperature_2m_min: [null], precipitation_sum: [null]
      }
    })
  });
  assert.equal(summary.pending, 1);
  assert.equal(Object.keys(Storage.getVerifications()).length, 0);

  // A network error is an unavailable/pending result, not dry weather.
  summary = await Battles.verifyEligibleDays({ now, fetchActual: async () => { throw new Error('archive 503'); } });
  assert.equal(summary.pending, 1);
  assert.equal(summary.unavailable, 1);
  assert.equal(summary.errors.length, 1);
  assert.equal(Object.keys(Storage.getVerifications()).length, 0);

  // Later the archive catches up.
  summary = await Battles.verifyEligibleDays({
    now,
    fetchActual: async (lat, lon, start, end) => archiveFor(rangeDates(start, end), () => ({ tempMax: 9, tempMin: -1, precip: 0 }))
  });
  assert.equal(summary.verifiedThisRun, 1);
  assert.equal(summary.pending, 0);
  assert.equal(Object.keys(Storage.getVerifications()).length, 1);
  assert.equal(Storage.getVerification('pending', '2026-01-01').metrics.precipAmount.actual, 0);
  assert.equal(Battles.getSummary({ now }).pendingCandidates, 0);
});

test('summary excludes days where a model value is missing instead of declaring a loss', async () => {
  const { Storage, Battles } = setup();
  // GEM has no max-temperature value; ECMWF predicts 10 and the observation is 10.
  const record = makeRecord({
    id: 'missing-model', now: '2026-01-01T15:00:00Z', dates: ['2026-01-01'],
    a: { tempMax: [null] }, b: { tempMax: [10] }
  });
  Storage.saveForecastRecord(record);
  const summary = await Battles.verifyEligibleDays({
    now: '2026-01-02T15:00:00Z',
    fetchActual: async (lat, lon, start, end) => archiveFor(rangeDates(start, end), () => ({ tempMax: 10, tempMin: 0, precip: 1 }))
  });
  assert.equal(summary.verifiedThisRun, 1);

  const result = Storage.getVerification('missing-model', '2026-01-01');
  assert.equal(result.metrics.tempMax.errors.A, null);
  assert.equal(result.metrics.tempMax.errors.B, 0);
  assert.equal(result.metrics.tempMax.closer, null);

  const aggregate = Battles.getSummary({ now: '2026-01-02T15:00:00Z' });
  const group = aggregate.groups.find(item => item.metrics.tempMax);
  assert.equal(group.metrics.tempMax.sampleCount, 0);
  assert.equal(group.metrics.tempMax.excludedByReason['missing-prediction'], 1);
  assert.equal(group.metrics.tempMax.left, null);
  assert.equal(group.metrics.tempMax.right, null);
  // Other metrics with both values remain comparable.
  assert.equal(group.metrics.tempMin.sampleCount, 1);
});

test('day completion uses the location timezone at the date line', () => {
  const { V, Battles } = setup();
  const record = makeRecord({
    id: 'kiritimati', now: '2026-01-01T09:59:00Z', timezone: 'Pacific/Kiritimati',
    dates: ['2026-01-01', '2026-01-02']
  });
  assert.equal(record.savedDate, '2026-01-01');
  assert.equal(V.isDayComplete('2026-01-01', record.location.timezone, '2026-01-01T09:59:00Z'), false);
  assert.equal(Battles.getCandidates([record], {}, '2026-01-01T09:59:00Z').length, 0);
  const candidates = Battles.getCandidates([record], {}, '2026-01-01T10:00:00Z');
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].date, '2026-01-01');
});

test('DST day boundaries are handled in the location timezone', () => {
  const { Battles } = setup();
  const record = makeRecord({
    id: 'dst', now: '2026-03-08T15:00:00Z', timezone: 'America/Toronto',
    dates: ['2026-03-08', '2026-03-09']
  });
  assert.equal(record.savedDate, '2026-03-08');
  assert.equal(Battles.getCandidates([record], {}, '2026-03-09T03:59:00Z').length, 0);
  assert.equal(Battles.getCandidates([record], {}, '2026-03-09T04:00:00Z').length, 1);
});
