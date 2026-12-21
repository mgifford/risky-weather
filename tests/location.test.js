'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSandbox } = require('./helpers/load-module');

const sandbox = createSandbox();
sandbox.load('modules/model_registry.js');
sandbox.load('modules/location.js');
const Location = sandbox.get('Location');

test('coordinates are finite, in range, and zero is valid', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(Location.validCoordinates(0, 0))), { lat: 0, lon: 0 });
  assert.deepEqual(JSON.parse(JSON.stringify(Location.validCoordinates('45.4', '-75.7'))), { lat: 45.4, lon: -75.7 });
  assert.equal(Location.validCoordinates('', 0), null);
  assert.equal(Location.validCoordinates(null, 0), null);
  assert.equal(Location.validCoordinates(91, 0), null);
  assert.equal(Location.validCoordinates(0, 181), null);
  assert.equal(Location.validCoordinates('12abc', 0), null);
  assert.equal(Location.validCoordinates(NaN, 0), null);
});

test('normalize produces one canonical selection shape and rounds to about 1 km', () => {
  const s = Location.normalize({
    id: 123,
    name: '  London  ',
    region: 'England',
    country: 'United Kingdom',
    countryCode: 'gb',
    timezone: 'Europe/London',
    lat: 51.5074,
    lon: -0.1278,
    source: 'manual'
  });
  assert.equal(s.lat, 51.51);
  assert.equal(s.lon, -0.13);
  assert.equal(s.city, 'London');
  assert.equal(s.displayName, 'London, England, United Kingdom');
  assert.equal(s.countryCode, 'GB');
  assert.equal(s.id, '123');
  assert.equal(s.timezone, 'Europe/London');
  assert.equal(s.source, 'manual');
  assert.equal(Location.normalize({ lat: 0, lon: 0, name: 'Null Island' }).lat, 0);
  assert.equal(Location.normalize({ lat: 99, lon: 0 }), null);
  assert.equal(Location.normalize({ lat: 1, lon: 2, timezone: 'Not/AZone' }).timezone, null);
});

test('shared links prefer valid coordinates and keep the city label as a label', () => {
  const parsed = Location.parseShareParams('?lat=43.65&lon=-79.38&city=London&place=42&region=Ontario&country=Canada&cc=ca&tz=America%2FToronto&lang=fr');
  assert.equal(parsed.notices.length, 0);
  assert.equal(parsed.language, 'fr');
  assert.equal(parsed.selection.source, 'shared');
  assert.equal(parsed.selection.name, 'London');
  assert.equal(parsed.selection.lat, 43.65);
  assert.equal(parsed.selection.countryCode, 'CA');
  assert.equal(parsed.selection.id, '42');
  assert.equal(parsed.cityOnly, null);
});

test('zero coordinates are valid in a share URL', () => {
  const parsed = Location.parseShareParams('?lat=0&lon=0&city=Null%20Island');
  assert.ok(parsed.selection);
  assert.equal(parsed.selection.lat, 0);
  assert.equal(parsed.selection.lon, 0);
  assert.equal(parsed.selection.name, 'Null Island');
});

test('invalid, incomplete and contradictory URL values have deterministic outcomes', () => {
  const missing = Location.parseShareParams('?lat=45.42&city=Ottawa');
  assert.equal(missing.selection, null);
  assert.equal(missing.cityOnly, 'Ottawa');
  assert.match(missing.notices.join(' '), /both latitude and longitude/i);

  const bad = Location.parseShareParams('?lat=100&lon=-75&city=Ottawa');
  assert.equal(bad.selection, null);
  assert.equal(bad.cityOnly, 'Ottawa');
  assert.match(bad.notices.join(' '), /not valid/i);

  const missingCoord = Location.parseShareParams('?lon=-75');
  assert.equal(missingCoord.selection, null);
  assert.equal(missingCoord.cityOnly, null);

  const badLang = Location.parseShareParams('?lang=de');
  assert.equal(badLang.language, null);
  assert.match(badLang.notices.join(' '), /language/i);

  const noParams = Location.parseShareParams('');
  assert.equal(noParams.selection, null);
  assert.equal(noParams.cityOnly, null);
});

test('legacy city-only shares can be geocoded, and search metadata is preserved', () => {
  const parsed = Location.parseShareParams('?city=Ch%C3%A9cy&lang=en');
  assert.equal(parsed.selection, null);
  assert.equal(parsed.cityOnly, 'Chécy');

  const result = Location.fromGeocoderResult({
    id: 987, name: 'Chécy', admin1: 'Centre-Val de Loire', country: 'France',
    country_code: 'FR', timezone: 'Europe/Paris', latitude: 47.89, longitude: 2.02
  });
  assert.equal(result.id, '987');
  assert.equal(result.countryCode, 'FR');
  assert.equal(result.timezone, 'Europe/Paris');
  assert.equal(result.source, 'manual');
  assert.equal(result.lat, 47.89);
});

test('remembered locations keep their shape and are relabelled as remembered', () => {
  const oldShape = Location.fromStored({ lat: 45.42, lon: -75.69, city: 'Ottawa', country: 'Canada' });
  assert.equal(oldShape.name, 'Ottawa');
  assert.equal(oldShape.source, 'remembered');
  assert.equal(oldShape.country, 'Canada');

  const newShape = Location.fromStored({
    name: 'Toronto', region: 'Ontario', country: 'Canada', countryCode: 'CA',
    timezone: 'America/Toronto', lat: 43.65, lon: -79.38, id: 2, source: 'manual'
  });
  assert.equal(newShape.source, 'remembered');
  assert.equal(newShape.id, '2');
});

test('share query round-trips without exposing more than two decimal places', () => {
  const selection = Location.normalize({
    name: 'London', region: 'England', country: 'United Kingdom', countryCode: 'GB',
    timezone: 'Europe/London', lat: 51.5074, lon: -0.1278, id: 42, source: 'manual'
  });
  const query = Location.toShareQuery(selection, 'en');
  assert.equal(query.get('lat'), '51.51');
  assert.equal(query.get('lon'), '-0.13');
  assert.equal(query.get('city'), 'London');
  assert.equal(query.get('place'), '42');
  assert.equal(query.get('region'), 'England');
  assert.equal(query.get('country'), 'United Kingdom');
  assert.equal(query.get('cc'), 'GB');
  assert.equal(query.get('tz'), 'Europe/London');
  assert.equal(query.get('lang'), 'en');

  const roundTrip = Location.parseShareParams('?' + query.toString());
  assert.equal(roundTrip.selection.id, '42');
  assert.equal(roundTrip.selection.timezone, 'Europe/London');
  assert.equal(roundTrip.selection.name, 'London');
});

test('versioned model-pair share params are allowlisted and old URLs keep working', () => {
  const valid = Location.parseShareParams('?lat=51.5&lon=-0.1&models=ecmwf_ifs025,gfs_seamless&models_v=1');
  assert.equal(valid.notices.length, 0);
  assert.equal(valid.modelPair[0], 'ecmwf_ifs025');
  assert.equal(valid.modelPair[1], 'gfs_seamless');

  const old = Location.parseShareParams('?lat=51.5&lon=-0.1');
  assert.equal(old.modelPair, null);
  assert.equal(old.notices.length, 0);

  for (const query of [
    '?models=ecmwf_ifs025,gfs_seamless&models_v=2',
    '?models=ecmwf_ifs025,not-a-model&models_v=1',
    '?models=ecmwf_ifs025,ecmwf_ifs025&models_v=1',
    '?models=ecmwf_ifs025&models_v=1'
  ]) {
    const parsed = Location.parseShareParams(query);
    assert.equal(parsed.modelPair, null);
    assert.match(parsed.notices.join(' '), /model/i);
  }
});
