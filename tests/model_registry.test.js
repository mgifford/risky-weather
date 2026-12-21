'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSandbox } = require('./helpers/load-module');

function setup() {
  const sandbox = createSandbox();
  sandbox.load('modules/model_registry.js');
  return sandbox.get('ModelRegistry');
}

test('default pairs use country metadata, not a bounding-box country guess', () => {
  const registry = setup();
  assert.deepEqual(Array.from(registry.defaultPairFor('CA')), ['gem_regional', 'ecmwf_ifs025']);
  assert.deepEqual(Array.from(registry.defaultPairFor('ca')), ['gem_regional', 'ecmwf_ifs025']);
  for (const code of ['US', 'GB', 'FR', null, undefined, '']) {
    assert.deepEqual(Array.from(registry.defaultPairFor(code)), ['ecmwf_ifs025', 'gfs_seamless']);
  }
});

test('registry exposes provenance, fallback and capability metadata', () => {
  const registry = setup();
  assert.equal(registry.all().length, 4);
  assert.equal(registry.get('gem_regional').fallbackModelId, 'gem_global');
  assert.equal(registry.fallbackFor('gem_regional'), 'gem_global');
  assert.equal(registry.fallbackFor('ecmwf_ifs025'), null);
  assert.equal(registry.fallbackFor('missing'), null);
  assert.match(registry.get('gfs_seamless').product, /RRFS/);
  assert.match(registry.get('ecmwf_ifs025').coverage.description, /not the 9 km/);
  assert.equal(registry.get('gem_regional').supportedMetrics.length, 8);
  assert.equal(registry.metric('precipitation_probability_max').unit, '%');
  assert.match(registry.metric('precipitation_probability_max').semantics, /not a whole-day probability/);
  assert.equal(registry.nameFor('ecmwf_ifs025'), 'ECMWF (Euro)');
  assert.equal(registry.colorFor('gem_regional'), 'var(--gem-color)');
  assert.equal(registry.nameFor('unknown'), 'unknown');
});

test('blend variables are generated from the registry metric fields', () => {
  const registry = setup();
  const variables = registry.blendVariables('gem_regional', 'gem_global');
  assert.equal(Object.keys(variables).length, 8);
  assert.deepEqual(JSON.parse(JSON.stringify(variables.tempMax)), {
    reg: 'temperature_2m_max_gem_regional',
    fallback: 'temperature_2m_max_gem_global'
  });
  assert.equal(variables.precipAmount.fallback, 'precipitation_sum_gem_global');
});

test('pair validation accepts only two distinct known model IDs', () => {
  const registry = setup();
  assert.deepEqual(Array.from(registry.validatePair(['ecmwf_ifs025', 'gfs_seamless'])), ['ecmwf_ifs025', 'gfs_seamless']);
  assert.equal(registry.validatePair(['ecmwf_ifs025']), null);
  assert.equal(registry.validatePair(['ecmwf_ifs025', 'ecmwf_ifs025']), null);
  assert.equal(registry.validatePair(['ecmwf_ifs025', 'not-a-model']), null);
  assert.equal(registry.validatePair(null), null);
});
