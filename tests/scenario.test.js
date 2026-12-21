'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSandbox } = require('./helpers/load-module');

const sandbox = createSandbox();
sandbox.load('modules/scenario.js');
const Scenario = sandbox.get('Scenario');

test('a named scenario is a simulation with a validated name', () => {
  const o = Scenario.parseOverrides('?scenario=tropicalNight');
  assert.equal(o.scenario, 'tropicalNight');
  assert.equal(o.mode, 'scenario');
  assert.equal(Scenario.isSimulation(o), true);
  assert.equal(o.invalid.length, 0);
});

test('unknown scenarios and invalid numeric overrides are rejected, not applied', () => {
  for (const query of [
    '?scenario=not-a-scenario',
    '?t_out=hot',
    '?t_out=999',
    '?rh_out=-1',
    '?dp_out=500',
    '?rain_48h=-2',
    '?snow_24h=10000',
    '?tmin_overnight=nope',
    '?season=monsoon',
    '?now=not-a-date'
  ]) {
    const o = Scenario.parseOverrides(query);
    assert.ok(o.invalid.length >= 1, `${query} should be rejected`);
    assert.equal(o.scenario, undefined);
    for (const key of ['t_out', 'rh_out', 'dp_out', 'rain_48h', 'snow_24h', 'tmin_overnight', 'season', 'now']) {
      assert.equal(o[key], undefined, `${query} must not apply ${key}`);
    }
    assert.equal(o.mode, 'real');
    assert.equal(Scenario.isSimulation(o), false);
  }
});

test('boundary and zero values are valid', () => {
  const o = Scenario.parseOverrides('?t_out=0&rh_out=0&rain_48h=0&snow_24h=0&tmin_overnight=-70&season=winter&now=2026-01-01T00:00:00Z');
  assert.equal(o.t_out, 0);
  assert.equal(o.rh_out, 0);
  assert.equal(o.rain_48h, 0);
  assert.equal(o.snow_24h, 0);
  assert.equal(o.tmin_overnight, -70);
  assert.equal(o.season, 'winter');
  assert.equal(o.mode, 'scenario');
  assert.equal(o.invalid.length, 0);
});

test('any numeric override makes a labelled simulation and changes the mode', () => {
  const o = Scenario.parseOverrides('?rain_48h=12.5');
  assert.equal(o.rain_48h, 12.5);
  assert.equal(o.mode, 'scenario');
  assert.equal(Scenario.isSimulation(o), true);
  const badge = Scenario.getScenarioModeBadge(o);
  assert.match(badge.text, /Simulation/i);
  assert.match(badge.text, /not saved or scored/i);
});

test('debug-only is not a simulation and gets no simulation badge', () => {
  const o = Scenario.parseOverrides('?debug=1');
  assert.equal(o.mode, 'real');
  assert.equal(Scenario.isSimulation(o), false);
  assert.equal(Scenario.getScenarioModeBadge(o), null);
});

test('invalid overrides are explained visibly even when no simulation applies', () => {
  const o = Scenario.parseOverrides('?scenario=notreal');
  const badge = Scenario.getScenarioModeBadge(o);
  assert.ok(badge);
  assert.match(badge.text, /invalid|rejected/i);
  assert.match(badge.text, /scenario/);
});

function baseForecast() {
  return {
    timezone: 'UTC',
    daily: {
      time: ['2026-01-01', '2026-01-02', '2026-01-03'],
      temperature_2m_max_gem_regional: [1, 2, 3],
      temperature_2m_min_gem_regional: [-1, -2, -3],
      temperature_2m_max_ecmwf_ifs025: [4, 5, 6],
      temperature_2m_min_ecmwf_ifs025: [-4, -5, -6],
      precipitation_sum_gem_regional: [1, 1, 1],
      precipitation_sum_ecmwf_ifs025: [2, 2, 2],
      provenance: { byDate: { '2026-01-01': { tempMax: 'gem_regional' } } }
    },
    provenance: { byDate: { '2026-01-01': { tempMax: 'gem_regional' } } },
    current: { temperature_2m: 4, relative_humidity_2m: 50 }
  };
}

test('applyOverrides leaves the live forecast untouched and marks the copy as simulation', () => {
  const original = baseForecast();
  const snapshot = JSON.stringify(original);
  const o = Scenario.parseOverrides('?scenario=heatDay');
  const out = Scenario.applyOverrides(original, o, { modelA: 'gem_regional', modelB: 'ecmwf_ifs025' });

  assert.equal(JSON.stringify(original), snapshot);
  assert.notEqual(out, original);
  assert.equal(out.simulation, true);
  assert.equal(out.provenance, null);
  // Scenario values reach both model slots so the real comparison UI can render.
  assert.equal(out.daily.temperature_2m_max_gem_regional[0], 35);
  assert.equal(out.daily.temperature_2m_max_ecmwf_ifs025[0], 35);
  assert.equal(out.daily.temperature_2m_min_gem_regional[0], 25);
  assert.equal(out.daily.weather_code_ecmwf_ifs025[0], 0);
});

test('numeric overrides update both model series and unsuffixed aliases for actions', () => {
  const original = baseForecast();
  const o = Scenario.parseOverrides('?rain_48h=10&t_out=0');
  const out = Scenario.applyOverrides(original, o, { modelA: 'gem_regional', modelB: 'ecmwf_ifs025' });
  assert.deepEqual(Array.from(out.daily.precipitation_sum_gem_regional).slice(0, 3), [5, 5, 0]);
  assert.deepEqual(Array.from(out.daily.precipitation_sum_ecmwf_ifs025).slice(0, 3), [5, 5, 0]);
  assert.deepEqual(Array.from(out.daily.precipitation_sum).slice(0, 3), [5, 5, 0]);
  assert.equal(out.current.temperature_2m, 0);
  assert.equal(out.simulation, true);
  assert.equal(original.current.temperature_2m, 4);
});

test('non-simulation overrides never alter forecast data', () => {
  const original = baseForecast();
  const o = Scenario.parseOverrides('?debug=1');
  const out = Scenario.applyOverrides(original, o, {});
  assert.equal(out, original);
});
