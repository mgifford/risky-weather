'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSandbox } = require('./helpers/load-module');

function loadUnits(withStorage = false) {
  const sandbox = createSandbox({ withLocalStorage: withStorage });
  sandbox.load('modules/units.js');
  return { Units: sandbox.get('Units'), localStorage: sandbox.localStorage };
}

test('temperature conversions are exact before display rounding', () => {
  const { Units } = loadUnits();
  assert.equal(Units.celsiusToFahrenheit(-40), -40);
  assert.equal(Units.celsiusToFahrenheit(0), 32);
  assert.equal(Units.celsiusToFahrenheit(100), 212);
  assert.equal(Units.celsiusDeltaToFahrenheit(5), 9);
  assert.equal(Units.fahrenheitToCelsius(32), 0);
});

test('wind and precipitation conversions use the documented factors', () => {
  const { Units } = loadUnits();
  assert.equal(Units.kmhToMph(1.609344), 1);
  assert.equal(Units.mmToInches(25.4), 1);
  assert.equal(Units.cmToInches(2.54), 1);
});

test('metric display keeps °C and differences, with missing distinguished from zero', () => {
  const { Units } = loadUnits();
  Units.setActiveSystem('metric');
  assert.equal(Units.formatTemp(0), '0°C');
  assert.equal(Units.formatTemp(-40), '-40°C');
  assert.equal(Units.formatTemp(null), '--');
  assert.equal(Units.formatTemp(undefined), '--');
  assert.equal(Units.formatTemp(NaN), '--');
  assert.equal(Units.formatTempDelta(5), '5.0°C');
  assert.equal(Units.formatSignedTempDelta(-2.5), '-2.5°C');
  assert.equal(Units.formatSpeed(0), '0 km/h');
  assert.equal(Units.formatPrecip(0), '0.0 mm');
  assert.equal(Units.formatSnow(0), '0.0 cm');
});

test('US display converts absolute temperatures and deltas differently', () => {
  const { Units } = loadUnits();
  Units.setActiveSystem('us');
  assert.equal(Units.formatTemp(0), '32°F');
  assert.equal(Units.formatTemp(100), '212°F');
  assert.equal(Units.formatTemp(-40), '-40°F');
  assert.equal(Units.formatTempDelta(5), '9.0°F');
  assert.equal(Units.formatSignedTempDelta(5), '+9.0°F');
  assert.equal(Units.formatTempDelta(0), '0.0°F');
  assert.equal(Units.formatSpeed(16.09344), '10 mph');
  assert.equal(Units.formatPrecip(25.4), '1.0 in');
  assert.equal(Units.formatSnow(2.54), '1.0 in');
  assert.equal(Units.formatTemp(null), '--');
  assert.equal(Units.formatTempDelta(null), '--');
});

test('verification metric values convert for display but keep their canonical input', () => {
  const { Units } = loadUnits();
  Units.setActiveSystem('metric');
  const metric = Units.formatMetricValue(20, '°C', 1);
  assert.equal(metric, '20.0 °C');
  assert.equal(Units.formatMetricValue(25.4, 'mm', 1), '25.4 mm');
  assert.equal(Units.formatMetricValue(null, 'mm'), 'Not scored');

  Units.setActiveSystem('us');
  assert.equal(Units.formatMetricValue(20, '°C', 1), '68.0 °F');
  assert.equal(Units.formatMetricValue(25.4, 'mm', 1), '1.0 in');
  assert.equal(Units.formatMetricValue(0, 'mm', 1), '0.0 in');
  assert.equal(Units.formatMetricValue(undefined, '°C'), 'Not scored');

  // Verification errors are differences: no +32 offset.
  assert.equal(Units.formatMetricDifference(5, '°C', 1), '9.0 °F');
  assert.equal(Units.formatMetricDifference(0, '°C', 1), '0.0 °F');
  assert.equal(Units.formatMetricDifference(25.4, 'mm', 1), '1.0 in');
  assert.equal(Units.formatMetricDifference(null, '°C'), 'Not scored');
});

test('automatic units use only the selected location country metadata', () => {
  const { Units } = loadUnits();
  assert.equal(Units.resolveSystem('auto', 'US'), 'us');
  assert.equal(Units.resolveSystem('auto', 'us'), 'us');
  assert.equal(Units.resolveSystem('auto', 'PR'), 'us');
  assert.equal(Units.resolveSystem('auto', 'GU'), 'us');
  assert.equal(Units.resolveSystem('auto', 'GB'), 'metric');
  assert.equal(Units.resolveSystem('auto', 'CA'), 'metric');
  assert.equal(Units.resolveSystem('auto', null), 'metric');
  assert.equal(Units.resolveSystem('auto', ''), 'metric');
  assert.equal(Units.resolveSystem('metric', 'US'), 'metric');
  assert.equal(Units.resolveSystem('us', 'GB'), 'us');
});

test('the explicit preference persists and invalid values fall back to auto', () => {
  const first = loadUnits(true);
  assert.equal(first.Units.getPreference(), 'auto');
  first.Units.setPreference('us');
  assert.equal(first.localStorage.getItem(first.Units.PREFERENCE_KEY), 'us');

  const second = createSandbox({ withLocalStorage: true });
  second.localStorage.setItem('app_units', 'bogus');
  second.load('modules/units.js');
  assert.equal(second.get('Units').getPreference(), 'auto');
});

test('preference readback from storage is used for the next context', () => {
  const sandbox = createSandbox({ withLocalStorage: true });
  sandbox.localStorage.setItem('app_units', 'us');
  sandbox.load('modules/units.js');
  const Units = sandbox.get('Units');
  assert.equal(Units.getPreference(), 'us');
  assert.equal(Units.resolveSystem(Units.getPreference(), 'GB'), 'us');
});
