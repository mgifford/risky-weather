'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSandbox } = require('./helpers/load-module');

function setup() {
  const sandbox = createSandbox({ withLocalStorage: true });
  sandbox.load('modules/verification.js');
  sandbox.load('modules/storage.js');
  sandbox.load('modules/battles.js');
  return sandbox.get('Battles');
}

function result({
  id, locationKey, date = '2026-01-01', savedDate = '2025-12-31', collectedAt = '2025-12-31T12:00:00Z',
  leadDays = 1, a = 'x', b = 'y', nameA = 'Model X', nameB = 'Model Y', errorA = 2, errorB = 1,
  actualSourceA, actualSourceB, comparable = true, exclusion = null, actual = 0
}) {
  const sourceA = actualSourceA === undefined ? a : actualSourceA;
  const sourceB = actualSourceB === undefined ? b : actualSourceB;
  return {
    schemaVersion: 1, recordId: id, locationKey, date, savedDate, collectedAt,
    leadDays, models: { A: { id: a, name: nameA }, B: { id: b, name: nameB } },
    observation: { source: { provider: 'synthetic fixture', dataKind: 'fixture; not observations' } },
    metrics: {
      tempMax: {
        label: 'Daily maximum temperature', unit: '°C', actual,
        predictions: { A: 2, B: 1 }, errors: { A: errorA, B: errorB },
        closer: errorA < errorB ? 'A' : errorB < errorA ? 'B' : 'tie',
        actualSourceA: sourceA, actualSourceB: sourceB, comparable, exclusion
      }
    }
  };
}

test('summary groups by location and actual model pair instead of pooling slots', () => {
  const Battles = setup();
  const verifications = {
    'ottawa-xy|2026-01-01': result({ id: 'ottawa-xy', locationKey: 'ottawa-key', errorA: 2, errorB: 1 }),
    'ottawa-yz|2026-01-01': result({ id: 'ottawa-yz', locationKey: 'ottawa-key', a: 'y', b: 'z', nameA: 'Model Y', nameB: 'Model Z', errorA: 4, errorB: 3 }),
    'toronto-xy|2026-01-01': result({ id: 'toronto-xy', locationKey: 'toronto-key', errorA: 10, errorB: 0 })
  };
  const summary = Battles.getSummary({ verifications, records: [] });
  assert.equal(summary.groups.length, 3);
  const ottawaXY = summary.groups.find(group => group.locationKey === 'ottawa-key' && group.leftId === 'x' && group.rightId === 'y');
  const ottawaYZ = summary.groups.find(group => group.locationKey === 'ottawa-key' && group.leftId === 'y' && group.rightId === 'z');
  const torontoXY = summary.groups.find(group => group.locationKey === 'toronto-key' && group.leftId === 'x' && group.rightId === 'y');
  assert.equal(ottawaXY.metrics.tempMax.sampleCount, 1);
  assert.equal(ottawaXY.metrics.tempMax.left, 2);
  assert.equal(ottawaXY.metrics.tempMax.right, 1);
  assert.equal(ottawaYZ.metrics.tempMax.left, 4);
  assert.equal(ottawaYZ.metrics.tempMax.right, 3);
  assert.equal(torontoXY.metrics.tempMax.left, 10);
  assert.equal(torontoXY.metrics.tempMax.right, 0);
  assert.equal(summary.metrics?.tempMax?.label, undefined, 'the ambiguous pooled summary must not remain');
});

test('reverse model order produces the same canonical pair with aligned errors', () => {
  const Battles = setup();
  const verifications = {
    'reverse|2026-01-01': result({
      id: 'reverse', locationKey: 'loc', a: 'y', b: 'x', nameA: 'Model Y', nameB: 'Model X',
      errorA: 7, errorB: 1.5, actualSourceA: 'y', actualSourceB: 'x'
    })
  };
  const summary = Battles.getSummary({ verifications, records: [] });
  assert.equal(summary.groups.length, 1);
  const group = summary.groups[0];
  assert.equal(group.leftId, 'x');
  assert.equal(group.rightId, 'y');
  assert.equal(group.leftName, 'Model X');
  assert.equal(group.rightName, 'Model Y');
  assert.equal(group.metrics.tempMax.left, 1.5);
  assert.equal(group.metrics.tempMax.right, 7);
});

test('lead buckets are numeric, independent and do not double-count a valid date/lead sample', () => {
  const Battles = setup();
  const verifications = {
    'lead3|2026-01-04': result({ id: 'lead3', locationKey: 'loc', date: '2026-01-04', savedDate: '2026-01-01', collectedAt: '2026-01-01T12:00:00Z', leadDays: 3, errorA: 9, errorB: 3 }),
    'lead10|2026-01-02': result({ id: 'lead10', locationKey: 'loc', date: '2026-01-02', savedDate: '2025-12-23', collectedAt: '2025-12-23T12:00:00Z', leadDays: 10, errorA: 10, errorB: 4 }),
    'lead1|2026-01-02': result({ id: 'lead1', locationKey: 'loc', date: '2026-01-02', savedDate: '2026-01-01', collectedAt: '2026-01-01T18:00:00Z', leadDays: 1, errorA: 1, errorB: 2 }),
    'lead1-later|2026-01-02': result({ id: 'lead1-later', locationKey: 'loc', date: '2026-01-02', savedDate: '2026-01-01', collectedAt: '2026-01-01T20:00:00Z', leadDays: 1, errorA: 99, errorB: 88 })
  };
  const summary = Battles.getSummary({ verifications, records: [] });
  const group = summary.groups.find(g => g.locationKey === 'loc' && g.leftId === 'x' && g.rightId === 'y');
  const metric = group.metrics.tempMax;
  assert.deepEqual(metric.byLead.map(bucket => bucket.leadDays), [1, 3, 10]);
  assert.equal(metric.sampleCount, 3);
  assert.equal(metric.distinctValidDays, 2);
  const lead1 = metric.byLead.find(bucket => bucket.leadDays === 1);
  assert.equal(lead1.sampleCount, 1);
  assert.equal(lead1.left, 1, 'the earliest eligible sample wins a duplicate key');
  assert.equal(metric.byLead.find(bucket => bucket.leadDays === 10).left, 10);
});

test('shared actual source is excluded and measured separately from native pairs', () => {
  const Battles = setup();
  const verifications = {
    'shared|2026-01-01': result({ id: 'shared', locationKey: 'loc', actualSourceA: 'gem_global', actualSourceB: 'gem_global', comparable: false, exclusion: 'shared-source' }),
    'native|2026-01-02': result({ id: 'native', locationKey: 'loc', date: '2026-01-02', savedDate: '2026-01-01', collectedAt: '2026-01-01T12:00:00Z', errorA: 2, errorB: 1 })
  };
  const summary = Battles.getSummary({ verifications, records: [] });
  assert.equal(summary.groups.length, 1);
  const metric = summary.groups[0].metrics.tempMax;
  assert.equal(metric.sampleCount, 1);
  assert.equal(metric.left, 2);
  assert.equal(metric.right, 1);
  assert.equal(metric.excludedByReason['shared-source'], 1);
});

test('fallback actual source pairs are excluded from the requested model pair at field level', () => {
  const Battles = setup();
  const verifications = {
    'fallback-field|2026-01-01': result({
      id: 'fallback-field', locationKey: 'loc', actualSourceA: 'gem_global', actualSourceB: 'y',
      errorA: 1, errorB: 9
    })
  };
  const summary = Battles.getSummary({ verifications, records: [] });
  const group = summary.groups.find(item => item.leftId === 'x' && item.rightId === 'y');
  assert.equal(group.metrics.tempMax.sampleCount, 0);
  assert.equal(group.metrics.tempMax.left, null);
  assert.equal(group.metrics.tempMax.excludedByReason['fallback-source'], 1);
});
