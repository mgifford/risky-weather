'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSandbox } = require('./helpers/load-module');

function setupApi() {
  let fetchHandler = async () => ({ ok: false, status: 500, json: async () => ({}) });
  const sandbox = createSandbox({
    globals: { fetch: (...args) => fetchHandler(...args) }
  });
  sandbox.load('modules/model_registry.js');
  sandbox.load('modules/api.js');
  return {
    API: sandbox.get('API'),
    setFetch(handler) { fetchHandler = handler; }
  };
}

function jsonResponse(data) {
  return { ok: true, status: 200, json: async () => data };
}

test('blendForecasts aligns by date, keeps other models, and records per-variable provenance', () => {
  const sandbox = createSandbox();
  sandbox.load('modules/api.js');
  const API = sandbox.get('API');

  // Deliberately unsorted regional dates; global has one extra day.
  const regional = {
    timezone: 'America/Toronto',
    daily_units: {
      temperature_2m_max_gem_regional: '°C', temperature_2m_min_gem_regional: '°C',
      temperature_2m_max_ecmwf_ifs025: '°C', precipitation_sum_gem_regional: 'mm'
    },
    daily: {
      time: ['2026-01-02', '2026-01-01'],
      temperature_2m_max_gem_regional: [20, 10],
      temperature_2m_min_gem_regional: [null, -1],
      temperature_2m_max_ecmwf_ifs025: [21, 11],
      precipitation_sum_gem_regional: [1, 2]
    }
  };
  const global = {
    timezone: 'America/Toronto',
    daily_units: {
      temperature_2m_max_gem_global: '°C', temperature_2m_min_gem_global: '°C', precipitation_sum_gem_global: 'mm'
    },
    daily: {
      time: ['2026-01-01', '2026-01-02', '2026-01-03'],
      temperature_2m_max_gem_global: [99, 30, 40],
      temperature_2m_min_gem_global: [-2, -8, -3],
      precipitation_sum_gem_global: [7, 8, 9]
    }
  };

  const out = API.blendForecasts(regional, global, 'gem_regional', 'gem_global', 'ecmwf_ifs025');
  assert.deepEqual(Array.from(out.daily.time), ['2026-01-01', '2026-01-02', '2026-01-03']);
  // Regional values stay on their own dates (not shifted by index).
  assert.deepEqual(Array.from(out.daily.temperature_2m_max_gem_regional), [10, 20, 40]);
  // Missing regional value uses GEM Global for the same date, never ECMWF.
  assert.deepEqual(Array.from(out.daily.temperature_2m_min_gem_regional), [-1, -8, -3]);
  // Other model arrays are realigned to the union, missing dates are null.
  assert.deepEqual(Array.from(out.daily.temperature_2m_max_ecmwf_ifs025), [11, 21, null]);
  assert.equal(out.provenance.byModel.gem_regional['2026-01-01'].tempMax.actualSourceModelId, 'gem_regional');
  assert.equal(out.provenance.byModel.gem_regional['2026-01-02'].tempMin.actualSourceModelId, 'gem_global');
  assert.equal(out.provenance.byModel.gem_regional['2026-01-03'].tempMax.actualSourceModelId, 'gem_global');
  assert.equal(out.provenance.byModel.gem_regional['2026-01-01'].tempMin.actualSourceModelId, 'gem_regional');
  assert.equal(out.provenance.byModel.ecmwf_ifs025['2026-01-01'].tempMax.actualSourceModelId, 'ecmwf_ifs025');
  // Input object was not mutated.
  assert.deepEqual(Array.from(regional.daily.time), ['2026-01-02', '2026-01-01']);
  assert.equal(regional.provenance, undefined);
});

test('GEM Global failure does not fall back to copying the comparison model', async () => {
  const { API, setFetch } = setupApi();
  const calls = [];
  const regional = {
    timezone: 'UTC',
    daily_units: {
      temperature_2m_max_gem_regional: '°C', temperature_2m_max_ecmwf_ifs025: '°C'
    },
    daily: {
      time: ['2026-01-01', '2026-01-02'],
      temperature_2m_max_gem_regional: [1, 2],
      temperature_2m_max_ecmwf_ifs025: [3, 4]
    }
  };
  setFetch(async (url) => {
    calls.push(url);
    if (calls.length === 1) return jsonResponse(regional);
    return { ok: false, status: 503 };
  });
  const result = await API.fetchForecast(45, -75, 'gem_regional', 'ecmwf_ifs025', true);
  assert.equal(calls.length, 2);
  assert.ok(calls[0].includes('models=gem_regional%2Cecmwf_ifs025'));
  assert.ok(calls[1].includes('models=gem_global'));
  assert.ok(!calls.some(url => /models=ecmwf_ifs025(&|$)/.test(url)));
  assert.deepEqual(Array.from(result.daily.time), ['2026-01-01', '2026-01-02']);
  assert.deepEqual(Array.from(result.daily.temperature_2m_max_gem_regional), [1, 2]);
});

test('forecast requests ask for explicit metric units', async () => {
  const { API, setFetch } = setupApi();
  let requestUrl = null;
  setFetch(async (url) => {
    requestUrl = new URL(url);
    return jsonResponse({ timezone: 'UTC', daily: { time: ['2026-01-01'] } });
  });
  await API.fetchForecast(45, -75, 'ecmwf_ifs025', 'gfs_seamless', false);
  assert.equal(requestUrl.searchParams.get('temperature_unit'), 'celsius');
  assert.equal(requestUrl.searchParams.get('precipitation_unit'), 'mm');
  assert.equal(requestUrl.searchParams.get('wind_speed_unit'), 'kmh');
  assert.equal(requestUrl.searchParams.get('timezone'), 'auto');
});

test('actual-weather requests fetch temperatures and amounts, not forecast-only probability', async () => {
  const { API, setFetch } = setupApi();
  let requestUrl = null;
  setFetch(async (url) => {
    requestUrl = new URL(url);
    return jsonResponse({ daily: { time: ['2026-01-01'], temperature_2m_max: [1], temperature_2m_min: [-1], precipitation_sum: [2] } });
  });
  await API.fetchActualWeather(45, -75, '2026-01-01', '2026-01-02');
  const daily = requestUrl.searchParams.get('daily').split(',');
  assert.ok(daily.includes('temperature_2m_max'));
  assert.ok(daily.includes('temperature_2m_min'));
  assert.ok(daily.includes('precipitation_sum'));
  assert.ok(daily.includes('rain_sum'));
  assert.ok(daily.includes('snowfall_sum'));
  assert.ok(!daily.includes('precipitation_probability_max'));
  assert.equal(requestUrl.searchParams.get('start_date'), '2026-01-01');
  assert.equal(requestUrl.searchParams.get('end_date'), '2026-01-02');
  assert.equal(requestUrl.searchParams.get('models'), 'era5');

  let dayUrl = null;
  setFetch(async (url) => {
    dayUrl = new URL(url);
    return jsonResponse({ daily: { time: ['2026-01-01'] } });
  });
  await API.fetchHistoricalDay(45, -75, '2026-01-01');
  const dayDaily = dayUrl.searchParams.get('daily').split(',');
  assert.ok(dayDaily.includes('temperature_2m_max'));
  assert.ok(dayDaily.includes('temperature_2m_min'));
  assert.ok(!dayDaily.includes('precipitation_probability_max'));
  assert.ok(!dayDaily.includes('wind_speed_10m_max'));
  assert.equal(dayUrl.searchParams.get('models'), 'era5');
});

test('an archive HTTP error is surfaced as null rather than as dry weather', async () => {
  const { API, setFetch } = setupApi();
  setFetch(async () => ({ ok: false, status: 429, json: async () => ({}) }));
  const result = await API.fetchActualWeather(45, -75, '2026-01-01');
  assert.equal(result, null);
});
