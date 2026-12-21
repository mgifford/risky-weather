'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSandbox } = require('./helpers/load-module');

function setup() {
  const sandbox = createSandbox();
  sandbox.load('modules/weathernext_ensemble.js');
  return sandbox.get('WeatherNextEnsemble');
}

const TIMES = ['2026-12-21T00:00', '2026-12-21T06:00', '2026-12-21T12:00', '2026-12-21T18:00'];

function ensemblePayload({ members = 64, includeBase = false, times = TIMES, unit = '°C', missingMember = null } = {}) {
  const hourly = { time: times.slice() };
  const hourly_units = { time: 'iso8601' };
  for (let index = 1; index <= members; index++) {
    const key = `temperature_2m_member${String(index).padStart(2, '0')}`;
    hourly[key] = times.map((_, timeIndex) => index + timeIndex);
    hourly_units[key] = unit;
    if (missingMember === index) hourly[key][1] = null;
  }
  if (includeBase) {
    hourly.temperature_2m = times.map(() => 999);
    hourly_units.temperature_2m = unit;
  }
  return { timezone: 'America/Toronto', hourly_units, hourly };
}

test('WeatherNext capability metadata records the documented 64-member native 6-hour model', () => {
  const WE = setup();
  assert.equal(WE.MODEL.id, 'google_weathernext2_ensemble');
  assert.equal(WE.MODEL.expectedMembers, 64);
  assert.equal(WE.MODEL.nativeCadenceHours, 6);
  assert.equal(WE.MODEL.endpoint, 'https://ensemble-api.open-meteo.com/v1/ensemble');
  assert.match(WE.MODEL.attribution, /Google DeepMind/);
  assert.equal(WE.CAPABILITIES.weatherNext3RawMembers, false);
  assert.equal(WE.CAPABILITIES.probabilisticConfidenceInterval, false);
});

test('summarizeTimeSlot uses explicit member values and documented quantiles', () => {
  const WE = setup();
  const payload = ensemblePayload({ members: 64 });
  const result = WE.summarizeTimeSlot(payload, { time: TIMES[0] });
  assert.equal(result.status, 'ok');
  assert.equal(result.usableMembers, 64);
  assert.equal(result.expectedMembers, 64);
  assert.equal(result.complete, true);
  assert.equal(result.unlabelledBasePresent, false);
  assert.equal(result.distribution.n, 64);
  assert.equal(result.distribution.min, 1);
  assert.equal(result.distribution.max, 64);
  assert.equal(result.distribution.median, 32.5);
  assert.ok(Math.abs(result.distribution.p10 - 7.3) < 1e-12);
  assert.ok(Math.abs(result.distribution.p90 - 57.7) < 1e-12);
  assert.equal(result.distribution.method, 'Hyndman-Fan type 7 linear interpolation');
});

test('an unsuffixed base series is reported but never credited as a member value', () => {
  const WE = setup();
  const payload = ensemblePayload({ members: 63, includeBase: true });
  const result = WE.summarizeTimeSlot(payload, { time: TIMES[0] });
  assert.equal(result.status, 'ok');
  assert.equal(result.usableMembers, 63);
  assert.equal(result.complete, false);
  assert.equal(result.unlabelledBasePresent, true);
  assert.equal(result.unlabelledBaseExcluded, true);
  assert.equal(result.distribution.max, 63, 'the 999 base series must not enter the distribution');
  assert.ok(result.missingMembers.includes('member64'));
});

test('missing and non-finite member values reduce n without becoming zero', () => {
  const WE = setup();
  const payload = ensemblePayload({ members: 64, missingMember: 2 });
  payload.hourly.temperature_2m_member03[1] = 'not-a-number';
  const result = WE.summarizeTimeSlot(payload, { time: TIMES[1] });
  assert.equal(result.status, 'ok');
  assert.equal(result.usableMembers, 62);
  assert.equal(result.complete, false);
  assert.deepEqual(Array.from(result.invalidMembers).sort(), ['member02', 'member03']);
  assert.equal(result.distribution.n, 62);
  assert.equal(result.distribution.min, 2);
  assert.equal(result.distribution.max, 65);
});

test('duplicate member identifiers and incompatible units are rejected', () => {
  const WE = setup();
  const duplicate = ensemblePayload({ members: 3 });
  duplicate.hourly.temperature_2m_member1 = duplicate.hourly.temperature_2m_member01.slice();
  assert.throws(() => WE.summarizeTimeSlot(duplicate, { time: TIMES[0] }), /duplicate member/i);

  const wrongUnit = ensemblePayload({ members: 64, unit: '°F' });
  assert.throws(() => WE.summarizeTimeSlot(wrongUnit, { time: TIMES[0] }), /unit/i);
});

test('non-native time intervals and WeatherNext 3 mean/percentile payloads do not produce a member distribution', () => {
  const WE = setup();
  const hourly = ['2026-12-21T00:00', '2026-12-21T01:00'];
  const oneHourly = ensemblePayload({ members: 2, times: hourly });
  assert.throws(() => WE.summarizeTimeSlot(oneHourly, { time: hourly[0] }), /native|cadence/i);

  const wn3 = {
    hourly_units: { time: 'iso8601', temperature_2m: '°C', temperature_2m_p10: '°C', temperature_2m_p90: '°C' },
    hourly: {
      time: TIMES.slice(),
      temperature_2m: [1, 2, 3, 4],
      temperature_2m_p10: [0, 1, 2, 3],
      temperature_2m_p90: [3, 4, 5, 6]
    }
  };
  const result = WE.summarizeTimeSlot(wn3, { time: TIMES[0] });
  assert.equal(result.status, 'unavailable');
  assert.equal(result.reason, 'no-ensemble-members');
});
