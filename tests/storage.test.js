'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSandbox } = require('./helpers/load-module');

function setup() {
  const sandbox = createSandbox({ withLocalStorage: true });
  sandbox.load('modules/verification.js');
  sandbox.load('modules/storage.js');
  return {
    sandbox,
    localStorage: sandbox.localStorage,
    Storage: sandbox.get('Storage'),
    Verification: sandbox.get('Verification')
  };
}

function makeRecord(overrides = {}) {
  return {
    schemaVersion: 2,
    id: overrides.id || 'rec-1',
    savedDate: overrides.savedDate || '2026-01-02',
    collectedAt: overrides.collectedAt || '2026-01-02T15:00:00.000Z',
    lat: overrides.lat ?? 45.4215,
    lon: overrides.lon ?? -75.6972,
    location: {
      key: overrides.locationKey || '45.422,-75.697',
      lat: overrides.lat ?? 45.4215,
      lon: overrides.lon ?? -75.6972,
      timezone: 'America/Toronto'
    },
    forecasts: {
      modelA: { id: 'gem_regional', name: 'GEM (Canada)', days: [] },
      modelB: { id: 'ecmwf_ifs025', name: 'ECMWF (Euro)', days: [] }
    },
    simulation: false,
    legacy: false,
    ...overrides
  };
}

test('v6 history is migrated as flagged legacy data and old wins are not carried forward', () => {
  const { Storage, localStorage } = setup();
  const legacy = {
    savedDate: '2025-12-20',
    lat: 45.42,
    lon: -75.69,
    forecasts: {
      modelA: { name: 'GEM', days: [{ date: '2025-12-20', tempMax: 1, tempMin: -5, precip: 80 }] },
      modelB: { name: 'ECMWF', days: [{ date: '2025-12-20', tempMax: 2, tempMin: -6, precip: 60 }] }
    }
  };
  localStorage.setItem('history_v6', JSON.stringify([legacy]));
  localStorage.setItem('scoreboard_v6', JSON.stringify({ a: 7, b: 4, start: '2025-12-01' }));
  localStorage.setItem('last_scored_date_v6', '2025-12-21');

  const history = Storage.getHistoricalForecasts();
  assert.equal(history.length, 1);
  assert.equal(history[0].legacy, true);
  assert.equal(history[0].verificationEligible, false);
  assert.equal(history[0].schemaVersion, 0);
  assert.equal(history[0].forecasts.modelA.days[0].precip, 80); // original preserved, not reinterpreted
  assert.equal(Storage.getHistoryCount(), 0);
  assert.equal(Storage.getEligibleForecasts().length, 0);
  assert.equal(Storage.getLegacyForecasts().length, 1);

  // Original v6 data and scoreboard remain in localStorage for inspection.
  assert.ok(localStorage.getItem('history_v6'));
  assert.ok(localStorage.getItem('scoreboard_v6'));
  const scoreboard = Storage.getScoreboard();
  assert.equal(scoreboard.a, 0);
  assert.equal(scoreboard.b, 0);
  assert.equal(scoreboard.retired, true);

  // Migration is idempotent.
  Storage.migrateLegacyHistory();
  assert.equal(Storage.getHistoricalForecasts().length, 1);
});

test('same-day snapshots from two locations both survive and are not overwritten', () => {
  const { Storage } = setup();
  assert.equal(Storage.saveForecastRecord(makeRecord({
    id: 'ottawa-1', locationKey: '45.422,-75.697', lat: 45.4215, lon: -75.6972
  })), true);
  assert.equal(Storage.saveForecastRecord(makeRecord({
    id: 'toronto-1', locationKey: '43.653,-79.383', lat: 43.6532, lon: -79.3832
  })), true);

  const all = Storage.getEligibleForecasts();
  assert.equal(all.length, 2);
  assert.ok(all.some(record => record.id === 'ottawa-1'));
  assert.ok(all.some(record => record.id === 'toronto-1'));
});

test('a reload for the same location and collection date replaces only that day snapshot', () => {
  const { Storage } = setup();
  Storage.saveForecastRecord(makeRecord({ id: 'old', collectedAt: '2026-01-02T13:00:00.000Z' }));
  Storage.saveForecastRecord(makeRecord({ id: 'new', collectedAt: '2026-01-02T19:00:00.000Z' }));
  const all = Storage.getEligibleForecasts();
  assert.equal(all.length, 1);
  assert.equal(all[0].id, 'new');
});

test('a record with verification results is never overwritten by a fresh forecast', () => {
  const { Storage } = setup();
  Storage.saveForecastRecord(makeRecord({ id: 'verified-record' }));
  Storage.saveVerification('verified-record', '2026-01-02', { schemaVersion: 1, value: 1 });
  Storage.saveForecastRecord(makeRecord({ id: 'later-record' }));

  const all = Storage.getEligibleForecasts();
  assert.equal(all.length, 2);
  assert.ok(all.some(record => record.id === 'verified-record'));
  assert.ok(all.some(record => record.id === 'later-record'));
  assert.equal(Storage.getVerification('verified-record', '2026-01-02').value, 1);
});

test('simulation records never enter live storage', () => {
  const { Storage } = setup();
  const saved = Storage.saveForecastRecord(makeRecord({ id: 'sim', simulation: true }));
  assert.equal(saved, false);
  assert.equal(Storage.getEligibleForecasts().length, 0);
  assert.equal(Storage.getHistoricalForecasts().length, 0);
});

test('verification results round-trip by record id and date', () => {
  const { Storage } = setup();
  Storage.saveVerification('rec-1', '2026-01-02', { schemaVersion: 1, metrics: {} });
  assert.equal(Storage.getVerification('rec-1', '2026-01-02').schemaVersion, 1);
  assert.equal(Storage.getVerification('rec-1', '2026-01-03'), null);
  assert.equal(Object.keys(Storage.getVerifications()).length, 1);
});

test('corrupt stored JSON is handled without throwing', () => {
  const { Storage, localStorage } = setup();
  localStorage.setItem('history_v7', '{not json');
  assert.deepEqual(Array.from(Storage.getHistoricalForecasts()).length, 0);
  assert.deepEqual(Object.keys(Storage.getVerifications()), []);
});

test('clearAll removes new and legacy keys', () => {
  const { Storage, localStorage } = setup();
  localStorage.setItem('history_v6', '[]');
  localStorage.setItem('scoreboard_v6', '{}');
  localStorage.setItem('riskyWeather:rssCache', '{}');
  localStorage.setItem('climate_projection_cache_v1', '{}');
  localStorage.setItem('someOtherApp:key', 'keep');
  Storage.saveLocation(45, -75, 'Ottawa');
  Storage.clearAll();
  assert.equal(localStorage.getItem('history_v7'), null);
  assert.equal(localStorage.getItem('verifications_v7'), null);
  assert.equal(localStorage.getItem('scoreboard_v6'), null);
  assert.equal(localStorage.getItem('user_loc_v6'), null);
  assert.equal(localStorage.getItem('riskyWeather:rssCache'), null);
  assert.equal(localStorage.getItem('climate_projection_cache_v1'), null);
  assert.equal(localStorage.getItem('someOtherApp:key'), 'keep');
});

test('storage writes that throw fall back to memory and report a non-persistent session', () => {
  const { sandbox, localStorage, Storage } = setup();
  const originalSet = localStorage.setItem.bind(localStorage);
  let failWrites = true;
  localStorage.setItem = (key, value) => {
    if (failWrites) throw new Error('QuotaExceededError');
    originalSet(key, value);
  };

  Storage.saveLocation(45.42, -75.69, 'Ottawa');
  assert.equal(Storage.getLocation().city, 'Ottawa');
  assert.equal(Storage.getStorageStatus().persistent, false);
  assert.match(Storage.getStorageStatus().issue, /QuotaExceeded/);

  failWrites = false;
  Storage.saveLocation(43.65, -79.38, 'Toronto');
  assert.equal(Storage.getLocation().city, 'Toronto');
});

test('updateUrl writes rounded validated coordinates and preserves unrelated query parameters', () => {
  const win = {
    location: { search: '?lat=0&lon=0&city=Old&blocks=education&debug=1&lang=en', origin: 'https://mgifford.github.io', pathname: '/risky-weather/' },
    history: {
      replaceState(state, title, url) {
        this.lastUrl = url;
        win.location.search = new URL(url).search;
      }
    }
  };
  const sandbox = createSandbox({
    withLocalStorage: true,
    globals: { window: win, I18n: { getCurrentLanguage: () => 'en' } }
  });
  sandbox.load('modules/location.js');
  sandbox.load('modules/verification.js');
  sandbox.load('modules/storage.js');
  const Location = sandbox.get('Location');
  const Storage = sandbox.get('Storage');

  const selection = Location.normalize({
    name: 'London', region: 'England', country: 'United Kingdom', countryCode: 'GB',
    timezone: 'Europe/London', lat: 51.5074, lon: -0.1278, id: 42, source: 'manual'
  });
  Storage.updateUrl(selection, 'en');
  const params = new URL(win.history.lastUrl).searchParams;
  assert.equal(params.get('lat'), '51.51');
  assert.equal(params.get('lon'), '-0.13');
  assert.equal(params.get('city'), 'London');
  assert.equal(params.get('place'), '42');
  assert.equal(params.get('cc'), 'GB');
  assert.equal(params.get('tz'), 'Europe/London');
  assert.equal(params.get('blocks'), 'education');
  assert.equal(params.get('debug'), '1');

  const share = new URL(Storage.getShareUrl(selection));
  assert.equal(share.pathname, '/risky-weather/');
  assert.equal(share.searchParams.get('lat'), '51.51');

  Storage.clearLocationParamsFromUrl();
  const cleared = new URL(win.history.lastUrl).searchParams;
  assert.equal(cleared.get('lat'), null);
  assert.equal(cleared.get('city'), null);
  assert.equal(cleared.get('blocks'), 'education');

  const parsed = Storage.getUrlParams();
  assert.ok(parsed);
});

test('last-known forecast cache keeps at most five locations and is cleared with history data', () => {
  const { Storage } = setup();
  const entry = { savedAt: '2026-12-20T12:00:00.000Z', forecast: { daily: { time: ['2026-12-20'] }, provenance: { schemaVersion: 1, byModel: { modelA: {}, modelB: {} } } }, current: null };
  for (let i = 0; i < 6; i++) {
    Storage.saveCachedForecast('loc-' + i, { ...entry, savedAt: `2026-12-${10 + i}T12:00:00.000Z` });
  }
  assert.equal(Storage.getCachedForecast('loc-0'), null, 'oldest entry is evicted');
  assert.equal(Storage.getCachedForecast('loc-5').savedAt, '2026-12-15T12:00:00.000Z');
  assert.equal(Storage.getCachedForecast('loc-5').forecast.daily.time[0], '2026-12-20');
  assert.equal(Storage.getCachedForecast({}), null);

  Storage.clearHistoryData();
  assert.equal(Storage.getCachedForecast('loc-5'), null);
});

test('date-only provenance records and derived results are quarantined and preserved', () => {
  const { Storage, localStorage } = setup();
  const ambiguous = makeRecord({ id: 'ambiguous-1', savedDate: '2026-01-01' });
  ambiguous.forecasts.modelA.days = [{
    date: '2026-01-01', tempMax: 1, tempMin: 0, precipAmount: 0,
    provenance: { tempMax: 'gem_regional', tempMin: 'gem_global' }
  }];
  ambiguous.forecasts.modelB.days = [{
    date: '2026-01-01', tempMax: 2, tempMin: 1, precipAmount: 1,
    provenance: { tempMax: 'gem_regional', tempMin: 'gem_global' }
  }];
  const current = makeRecord({ id: 'current-1', savedDate: '2026-01-02', provenanceSchemaVersion: 1 });
  localStorage.setItem('history_v7', JSON.stringify([ambiguous, current]));
  localStorage.setItem('verifications_v7', JSON.stringify({
    'ambiguous-1|2026-01-01': { schemaVersion: 1, recordId: 'ambiguous-1', date: '2026-01-01' },
    'current-1|2026-01-02': { schemaVersion: 1, recordId: 'current-1', date: '2026-01-02' }
  }));
  localStorage.setItem('app_units', 'metric');

  const history = Storage.getHistoricalForecasts();
  const old = history.find(record => record.id === 'ambiguous-1');
  const fresh = history.find(record => record.id === 'current-1');
  assert.equal(old.legacy, true);
  assert.equal(old.provenanceQuarantined, true);
  assert.equal(old.schemaVersion, 0);
  assert.equal(old.forecasts.modelA.days[0].tempMax, 1, 'raw values remain inspectable');
  assert.equal(fresh.legacy, false);
  assert.equal(Storage.getEligibleForecasts().length, 1);
  assert.equal(Storage.getEligibleForecasts()[0].id, 'current-1');

  const activeVerifications = Storage.getVerifications();
  assert.equal(activeVerifications['ambiguous-1|2026-01-01'], undefined);
  assert.ok(activeVerifications['current-1|2026-01-02']);
  assert.equal(localStorage.getItem('app_units'), 'metric');

  const quarantine = JSON.parse(localStorage.getItem('history_provenance_quarantine_v1'));
  assert.equal(quarantine.length, 1);
  assert.equal(quarantine[0].id, 'ambiguous-1');
  assert.equal(quarantine[0].forecasts.modelB.days[0].provenance.tempMax, 'gem_regional');
  const savedVerifications = JSON.parse(localStorage.getItem('verifications_provenance_quarantine_v1'));
  assert.equal(savedVerifications.length, 1);
  assert.equal(savedVerifications[0].key, 'ambiguous-1|2026-01-01');

  Storage.migrateProvenanceHistory();
  assert.equal(JSON.parse(localStorage.getItem('history_provenance_quarantine_v1')).length, 1, 'migration is idempotent');
  assert.equal(Storage.getEligibleForecasts().length, 1);
});

test('old cached forecasts without by-model provenance are quarantined and excluded from reuse', () => {
  const { Storage, localStorage } = setup();
  const oldEntry = { savedAt: '2026-12-20T12:00:00.000Z', forecast: { daily: { time: ['2026-12-20'] }, provenance: { byDate: { '2026-12-20': { tempMax: 'gem_regional' } } } } };
  const newEntry = { savedAt: '2026-12-21T12:00:00.000Z', forecast: { daily: { time: ['2026-12-21'] }, provenance: { schemaVersion: 1, byModel: { modelA: {}, modelB: {} } } } };
  localStorage.setItem('forecast_cache_v1', JSON.stringify({ old: oldEntry, current: newEntry }));
  assert.equal(Storage.getCachedForecast('old'), null);
  assert.ok(Storage.getCachedForecast('current'));
  const quarantine = JSON.parse(localStorage.getItem('forecast_cache_provenance_quarantine_v1'));
  assert.equal(quarantine.length, 1);
  assert.equal(quarantine[0].key, 'old');
  assert.equal(quarantine[0].entry.forecast.provenance.byDate['2026-12-20'].tempMax, 'gem_regional');
});
