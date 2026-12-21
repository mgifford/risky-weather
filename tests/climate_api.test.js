'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSandbox } = require('./helpers/load-module');

function setup(fetchImpl) {
  const sandbox = createSandbox({ globals: fetchImpl ? { fetch: fetchImpl } : {} });
  sandbox.load('modules/climate_api.js');
  return sandbox.get('ClimateAPI');
}

const VALID = {
  lat: 45.42, lon: -75.7, startYear: 1981, endYear: 2010,
  modelIds: ['MPI_ESM1_2_XR']
};

test('buildRequest fixes units, timezone, fields and the seasonal boundary month', () => {
  const api = setup();
  const { url, fields, startYear } = api.buildRequest(VALID);
  const query = new URL(url).searchParams;
  assert.equal(new URL(url).origin + new URL(url).pathname, 'https://climate-api.open-meteo.com/v1/climate');
  assert.equal(query.get('latitude'), '45.42');
  assert.equal(query.get('longitude'), '-75.7');
  assert.equal(query.get('start_date'), '1980-12-01');
  assert.equal(query.get('end_date'), '2010-12-31');
  assert.equal(query.get('models'), 'MPI_ESM1_2_XR');
  assert.equal(query.get('daily'), 'temperature_2m_mean,temperature_2m_max,temperature_2m_min,precipitation_sum');
  assert.equal(query.get('timezone'), 'auto');
  assert.equal(query.get('temperature_unit'), 'celsius');
  assert.equal(query.get('precipitation_unit'), 'mm');
  assert.equal(startYear, 1980);
  assert.equal(fields.length, 4);

  const noBoundary = new URL(api.buildRequest({ ...VALID, includeSeasonBoundary: false }).url).searchParams;
  assert.equal(noBoundary.get('start_date'), '1981-01-01');
});

test('invalid coordinates, periods, fields, models and unsupported modes never build a request', () => {
  const api = setup();
  const cases = [
    { ...VALID, lat: 95 },
    { ...VALID, startYear: 2010, endYear: 2000 },
    { ...VALID, startYear: 1950 },
    { ...VALID, endYear: 2050 },
    { ...VALID, modelIds: ['not-a-model'] },
    { ...VALID, modelIds: ['MPI_ESM1_2_XR', 'MPI_ESM1_2_XR'] },
    { ...VALID, fields: ['temperature_2m_mean', 'temperature_2m_mean'] },
    { ...VALID, fields: ['soil_moisture_0_to_7cm'] },
    { ...VALID, warmingLevel: 1.5 },
    { ...VALID, scenario: 'SSP5-8.5' }
  ];
  for (const bad of cases) {
    const check = api.validateRequest(bad);
    assert.equal(check.ok, false);
    assert.throws(() => api.buildRequest(bad), /Climate request is invalid/);
  }
  assert.equal(api.validateRequest(VALID).ok, true);
});

test('fetchWindow calls one URL, returns data and cost metadata, and validates before fetch', async () => {
  let calls = 0;
  let seenUrl = null;
  const api = setup(async url => {
    calls++;
    seenUrl = url;
    return {
      ok: true, status: 200,
      headers: { get: name => name === 'x-ratelimit-cost' ? '15.66' : null },
      json: async () => ({ daily: { time: ['2000-01-01'] } })
    };
  });
  const result = await api.fetchWindow({ ...VALID, startYear: 2000, endYear: 2001 });
  assert.equal(calls, 1);
  assert.equal(new URL(seenUrl).searchParams.get('models'), 'MPI_ESM1_2_XR');
  assert.equal(result.meta.source, 'open-meteo-climate');
  assert.equal(result.meta.rateLimitCost, 15.66);
  assert.equal(result.meta.requestedModels[0], 'MPI_ESM1_2_XR');
  assert.ok(result.meta.retrievedAt);

  let invalidCalls = 0;
  const invalidApi = setup(async () => { invalidCalls++; throw new Error('should not fetch'); });
  await assert.rejects(invalidApi.fetchWindow({ ...VALID, modelIds: ['not-a-model'] }), /Climate request is invalid/);
  assert.equal(invalidCalls, 0);
});

test('fetchWindow exposes HTTP failure and aborted/timed-out requests', async () => {
  const failed = setup(async () => ({ ok: false, status: 503, headers: { get: () => null }, json: async () => ({}) }));
  await assert.rejects(failed.fetchWindow(VALID), /Climate API returned 503/);

  const aborted = setup(async () => { const error = new Error('aborted'); error.name = 'AbortError'; throw error; });
  await assert.rejects(aborted.fetchWindow(VALID), /aborted or timed out/);
});
