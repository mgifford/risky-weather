'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSandbox } = require('./helpers/load-module');

const FIELDS = [
  ['tempMax', 'temperature_2m_max', '°C'],
  ['tempMin', 'temperature_2m_min', '°C'],
  ['precipProbabilityMax', 'precipitation_probability_max', '%'],
  ['precipAmount', 'precipitation_sum', 'mm'],
  ['snowAmount', 'snowfall_sum', 'cm'],
  ['windSpeedMax', 'windspeed_10m_max', 'km/h'],
  ['windGustsMax', 'windgusts_10m_max', 'km/h'],
  ['weatherCode', 'weather_code', 'wmo code']
];

function responseFor(models, times, perModel) {
  const daily = { time: times };
  const daily_units = { time: 'iso8601' };
  for (const [index, model] of models.entries()) {
    for (const [, field, unit] of FIELDS) {
      const key = `${field}_${model}`;
      daily[key] = times.map((_, day) => {
        const spec = perModel && perModel[model] && perModel[model][field];
        if (spec === null) return null;
        if (typeof spec === 'function') return spec(day);
        if (Array.isArray(spec)) return spec[day] ?? null;
        return 1 + index + day;
      });
      daily_units[key] = unit;
    }
  }
  return { timezone: 'America/Toronto', daily_units, daily };
}

function singleModelResponse(model, times, perField) {
  const daily = { time: times };
  const daily_units = { time: 'iso8601' };
  for (const [, field, unit] of FIELDS) {
    if (perField && Object.prototype.hasOwnProperty.call(perField, field)) {
      daily[field] = perField[field];
      daily_units[field] = unit;
    }
  }
  return { timezone: 'America/Toronto', daily_units, daily };
}

function setup(fetchImpl) {
  const sandbox = createSandbox({ globals: { fetch: fetchImpl } });
  sandbox.load('modules/model_registry.js');
  sandbox.load('modules/api.js');
  return sandbox.get('API');
}

test('GEM Regional A and ECMWF B keep independent per-model provenance for every field', async () => {
  const times = ['2026-01-01', '2026-01-02'];
  const primary = responseFor(['gem_regional', 'ecmwf_ifs025'], times);
  for (const model of ['gem_regional', 'ecmwf_ifs025']) {
    primary.daily[`precipitation_probability_max_${model}`] = [40, 50];
    primary.daily_units[`precipitation_probability_max_${model}`] = '%';
  }
  const calls = [];
  const API = setup(async url => {
    calls.push(url);
    return { ok: true, status: 200, json: async () => primary };
  });
  const result = await API.fetchForecast(45, -75, 'gem_regional', 'ecmwf_ifs025', true);
  assert.equal(calls.length, 1, 'a complete regional series must not make a fallback request');
  const a = result.provenance.byModel.gem_regional['2026-01-01'];
  const b = result.provenance.byModel.ecmwf_ifs025['2026-01-01'];
  for (const [key] of FIELDS) {
    assert.ok(a[key] && b[key], `${key} needs provenance for both models`);
    if (key === 'precipProbabilityMax') {
      assert.equal(a[key].kind, 'provider-derived');
      assert.equal(b[key].kind, 'provider-derived');
      assert.equal(a[key].actualSourceModelId, null);
      assert.equal(b[key].actualSourceModelId, null);
    } else {
      assert.equal(a[key].actualSourceModelId, 'gem_regional');
      assert.equal(b[key].actualSourceModelId, 'ecmwf_ifs025');
      assert.equal(a[key].kind, 'native');
      assert.equal(b[key].kind, 'native');
    }
    assert.equal(a[key].requestedModelId, 'gem_regional');
    assert.equal(b[key].requestedModelId, 'ecmwf_ifs025');
    assert.equal(a[key].provider, 'Open-Meteo Forecast API');
    assert.equal(a[key].issuedAt, null);
    assert.ok(a[key].collectedAt);
  }
});

test('GEM Regional works in the B column, fills only missing fields from an unsuffixed single-model fallback, and preserves ECMWF provenance', async () => {
  const times = ['2026-01-01', '2026-01-02'];
  const primary = responseFor(['ecmwf_ifs025', 'gem_regional'], times, {
    gem_regional: { temperature_2m_max: [null, null] }
  });
  // Regional has a native first day; only its second-day max is missing.
  primary.daily.temperature_2m_max_gem_regional = [12.2, null];
  const fallback = singleModelResponse('gem_global', times, {
    temperature_2m_max: [99, 9.9],
    temperature_2m_min: [-4, -5]
  });
  const calls = [];
  const API = setup(async url => {
    calls.push(url);
    return { ok: true, status: 200, json: async () => (url.includes('models=gem_global') ? fallback : primary) };
  });
  const result = await API.fetchForecast(45, -75, 'ecmwf_ifs025', 'gem_regional', true);
  assert.equal(calls.length, 2);
  assert.ok(calls[1].includes('models=gem_global'));
  assert.equal(result.daily.temperature_2m_max_gem_regional[0], 12.2, 'valid regional value must not be overwritten');
  assert.equal(result.daily.temperature_2m_max_gem_regional[1], 9.9, 'unsuffixed single-model fallback value must be read by date');
  assert.equal(result.daily.temperature_2m_min_gem_regional[1], primary.daily.temperature_2m_min_gem_regional[1]);
  assert.equal(result.daily.temperature_2m_max_ecmwf_ifs025[1], primary.daily.temperature_2m_max_ecmwf_ifs025[1]);

  const filled = result.provenance.byModel.gem_regional['2026-01-02'].tempMax;
  assert.equal(filled.kind, 'fallback');
  assert.equal(filled.actualSourceModelId, 'gem_global');
  assert.equal(filled.requestedModelId, 'gem_regional');
  assert.equal(filled.reason, 'missing-regional-value');
  const native = result.provenance.byModel.gem_regional['2026-01-01'].tempMax;
  assert.equal(native.kind, 'native');
  assert.equal(native.actualSourceModelId, 'gem_regional');
  const ecmwf = result.provenance.byModel.ecmwf_ifs025['2026-01-02'].tempMax;
  assert.equal(ecmwf.kind, 'native');
  assert.equal(ecmwf.actualSourceModelId, 'ecmwf_ifs025');
});

test('using GEM Global as the comparator reuses its validated data without another request and marks the shared source', async () => {
  const times = ['2026-01-01', '2026-01-02'];
  const primary = responseFor(['gem_regional', 'gem_global'], times, {
    gem_regional: { temperature_2m_max: [null, 5] }
  });
  const calls = [];
  const API = setup(async url => {
    calls.push(url);
    return { ok: true, status: 200, json: async () => primary };
  });
  const result = await API.fetchForecast(45, -75, 'gem_regional', 'gem_global', true);
  assert.equal(calls.length, 1, 'the comparator is already the fallback model');
  assert.equal(result.daily.temperature_2m_max_gem_regional[0], result.daily.temperature_2m_max_gem_global[0]);
  const p = result.provenance.byModel.gem_regional['2026-01-01'].tempMax;
  assert.equal(p.kind, 'fallback');
  assert.equal(p.actualSourceModelId, 'gem_global');
  assert.equal(p.sharedWith, 'gem_global');
  assert.equal(result.provenance.byModel.gem_global['2026-01-01'].tempMax.kind, 'native');
});

test('zero remains a real native value and is not a missing-value fallback trigger', async () => {
  const times = ['2026-01-01', '2026-01-02'];
  const primary = responseFor(['gem_regional', 'ecmwf_ifs025'], times);
  for (const model of ['gem_regional', 'ecmwf_ifs025']) {
    primary.daily[`temperature_2m_max_${model}`] = [0, 0];
    primary.daily[`precipitation_probability_max_${model}`] = [0, 0];
  }
  const calls = [];
  const API = setup(async url => { calls.push(url); return { ok: true, status: 200, json: async () => primary }; });
  const result = await API.fetchForecast(45, -75, 'gem_regional', 'ecmwf_ifs025', true);
  assert.equal(calls.length, 1);
  assert.equal(result.daily.temperature_2m_max_gem_regional[0], 0);
  assert.equal(result.provenance.byModel.gem_regional['2026-01-01'].tempMax.kind, 'native');
});

test('duplicate dates and incompatible units fail explicitly before any fallback request', async () => {
  const times = ['2026-01-01', '2026-01-01'];
  const duplicate = responseFor(['gem_regional', 'ecmwf_ifs025'], times);
  let calls = 0;
  const API = setup(async url => { calls++; return { ok: true, status: 200, json: async () => duplicate }; });
  await assert.rejects(API.fetchForecast(45, -75, 'gem_regional', 'ecmwf_ifs025', true), /duplicate local dates/);
  assert.equal(calls, 1);

  const badUnit = responseFor(['gem_regional', 'ecmwf_ifs025'], ['2026-01-01', '2026-01-02']);
  badUnit.daily_units.temperature_2m_max_gem_regional = '°F';
  let badCalls = 0;
  const badApi = setup(async url => { badCalls++; return { ok: true, status: 200, json: async () => badUnit }; });
  await assert.rejects(badApi.fetchForecast(45, -75, 'gem_regional', 'ecmwf_ifs025', true), /Incompatible unit/);
  assert.equal(badCalls, 1);
});
