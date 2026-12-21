'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSandbox } = require('./helpers/load-module');

function setup() {
  const sandbox = createSandbox({
    globals: { Calculations: { isCanadianLocation: () => true } }
  });
  sandbox.load('modules/model_registry.js');
  sandbox.load('modules/geo.js');
  return sandbox.get('Geo');
}

test('Geo model config comes from the registry pair and labels', () => {
  const geo = setup();
  const canada = geo.getModelConfig(45.42, -75.7, 'CA');
  assert.equal(canada.modelA, 'gem_regional');
  assert.equal(canada.modelB, 'ecmwf_ifs025');
  assert.equal(canada.nameA, 'GEM (Canada)');
  assert.equal(canada.nameB, 'ECMWF (Euro)');
  assert.equal(canada.colorA, 'var(--gem-color)');
  assert.equal(canada.isCanada, true);

  const uk = geo.getModelConfig(51.5, -0.1, 'GB');
  assert.equal(uk.modelA, 'ecmwf_ifs025');
  assert.equal(uk.modelB, 'gfs_seamless');
  assert.equal(uk.nameA, 'ECMWF (Euro)');
  assert.equal(uk.nameB, 'GFS (USA)');
  assert.equal(uk.isCanada, false);
});

test('missing country metadata uses the global pair instead of the legacy Canadian rectangle', () => {
  const geo = setup();
  const noCountry = geo.getModelConfig(45.42, -75.7, null);
  assert.equal(noCountry.modelA, 'ecmwf_ifs025');
  assert.equal(noCountry.modelB, 'gfs_seamless');
  // The flag still supports Canada-specific almanac/alert links.
  assert.equal(noCountry.isCanada, true);
});

test('a validated requested pair overrides the country default only when eligible', () => {
  const geo = setup();
  const override = geo.getModelConfig(51.5, -0.1, 'GB', ['ecmwf_ifs025', 'gem_global']);
  assert.equal(override.modelA, 'ecmwf_ifs025');
  assert.equal(override.modelB, 'gem_global');
  assert.equal(override.nameB, 'GEM Global');
  const rejected = geo.getModelConfig(51.5, -0.1, 'GB', ['gem_regional', 'ecmwf_ifs025']);
  assert.equal(rejected.modelA, 'ecmwf_ifs025');
  assert.equal(rejected.modelB, 'gfs_seamless');
});
