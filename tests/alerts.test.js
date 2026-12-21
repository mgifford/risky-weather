'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSandbox } = require('./helpers/load-module');

const sandbox = createSandbox();
sandbox.load('modules/alerts.js');
const Alerts = sandbox.get('Alerts');

const NO_ALERT_XML = `<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="en-ca">
<title>Ottawa - Weather Alert - Environment Canada</title>
<link rel="related" href="https://weather.gc.ca/index_e.html" type="text/html"/>
<updated>2026-12-15T08:54:49Z</updated>
<entry>
  <title>No watches or warnings in effect, Ottawa</title>
  <link type="text/html" href="https://weather.gc.ca/index_e.html"/>
  <updated>2026-12-15T08:54:49Z</updated>
  <category term="Warnings and Watches"/>
  <summary type="html">No watches or warnings in effect.</summary>
</entry>
</feed>`;

const ACTIVE_XML = `<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="en-ca">
<title>Vancouver - Weather Alert - Environment Canada</title>
<link rel="related" href="https://weather.gc.ca/index_e.html" type="text/html"/>
<updated>2026-12-21T02:27:44Z</updated>
<entry>
  <title>YELLOW WARNING - SNOWFALL, Highway 3</title>
  <link type="text/html" href="https://weather.gc.ca/warnings/report_highway_e.html?mesoCode=bcrm41"/>
  <updated>2026-12-21T02:27:44Z</updated>
  <summary type="html"><b>Persons in or near this area</b> should take care &amp; check warnings.</summary>
</entry>
<entry>
  <title>SPECIAL WEATHER STATEMENT, Coquihalla Highway</title>
  <link type="text/html" href="https://weather.gc.ca/warnings/report_highway_e.html?mesoCode=bcrm46"/>
  <updated>2026-12-20T22:59:19Z</updated>
  <summary type="html">Issued: 3:59 PM PST Sunday 20 December 2026</summary>
</entry>
</feed>`;

test('feed URLs use the current coordinate-based Environment Canada endpoints', () => {
  assert.equal(Alerts.feedUrl(45.421, -75.697, 'en'), 'https://weather.gc.ca/rss/alerts/45.421_-75.697_e.xml');
  assert.equal(Alerts.feedUrl(45.421, -75.697, 'fr'), 'https://meteo.gc.ca/rss/alerts/45.421_-75.697_f.xml');
  assert.equal(Alerts.feedUrl('nope', -75), null);
});

test('a successful explicit no-alert entry is reported as none, not as "no alerts" for a failure', () => {
  const result = Alerts.parseFeed(NO_ALERT_XML, { now: '2026-12-15T10:00:00Z', url: 'example-feed' });
  assert.equal(result.state, 'none');
  assert.equal(result.stale, false);
  assert.equal(result.alerts.length, 0);
  assert.match(result.feedTitle, /Ottawa/);
  assert.equal(result.feedUpdatedAt, '2026-12-15T08:54:49.000Z');
  assert.equal(result.sourceUrl, 'https://weather.gc.ca/index_e.html');
});

test('active alerts expose titles, textual summaries, safe links and timestamps', () => {
  const result = Alerts.parseFeed(ACTIVE_XML, { now: '2026-12-21T03:00:00Z' });
  assert.equal(result.state, 'active');
  assert.equal(result.alerts.length, 2);
  assert.equal(result.alerts[0].title, 'YELLOW WARNING - SNOWFALL, Highway 3');
  assert.equal(result.alerts[0].summary, 'Persons in or near this area should take care & check warnings.');
  assert.equal(result.alerts[0].link, 'https://weather.gc.ca/warnings/report_highway_e.html?mesoCode=bcrm41');
  assert.ok(!result.alerts[0].summary.includes('<'));
  assert.equal(result.alerts[0].updated, '2026-12-21T02:27:44.000Z');
});

test('an age over 24 hours is a distinct stale state, preserving what was last reported', () => {
  const none = Alerts.parseFeed(NO_ALERT_XML, { now: '2026-12-21T03:00:00Z' });
  assert.equal(none.state, 'stale');
  assert.equal(none.stale, true);
  assert.equal(none.staleKind, 'none');
  assert.equal(none.alerts.length, 0);

  const active = Alerts.parseFeed(ACTIVE_XML, { now: '2026-12-22T03:00:00Z' });
  assert.equal(active.state, 'stale');
  assert.equal(active.staleKind, 'active');
  assert.equal(active.alerts.length, 2);
  assert.match(active.reason, /last updated/i);
});

test('empty, malformed and timestamp-less feeds are unavailable — never none', () => {
  for (const xml of [
    '',
    '<feed><title>No title</title></feed>',
    '<feed><title>Ottawa</title><entry><title>No watches or warnings in effect</title></entry></feed>',
    '<not-xml'
  ]) {
    const result = Alerts.parseFeed(xml, { now: '2026-12-15T10:00:00Z' });
    assert.equal(result.state, 'unavailable', `expected unavailable for: ${xml.slice(0, 30)}`);
    assert.equal(result.alerts.length, 0);
  }
});

test('untrusted entry links are discarded instead of becoming clickable', () => {
  const xml = ACTIVE_XML.replace(
    'https://weather.gc.ca/warnings/report_highway_e.html?mesoCode=bcrm41',
    'javascript:alert(document.cookie)'
  );
  const result = Alerts.parseFeed(xml, { now: '2026-12-21T03:00:00Z' });
  assert.equal(result.state, 'active');
  assert.equal(result.alerts[0].link, null);
  assert.equal(Alerts.isTrustedAlertLink('https://weather.gc.ca/warnings/report_highway_e.html'), true);
  assert.equal(Alerts.isTrustedAlertLink('https://evil.example/alert'), false);
  assert.equal(Alerts.isTrustedAlertLink('data:text/html,hi'), false);
});

test('load returns active on a successful response and unavailable on HTTP failure, with an official link', async () => {
  const active = await Alerts.load({
    lat: 45.421, lon: -75.697, now: '2026-12-21T03:00:00Z',
    fetchImpl: async () => ({ ok: true, status: 200, text: async () => ACTIVE_XML })
  });
  assert.equal(active.state, 'active');
  assert.ok(active.officialUrl.includes('weather.gc.ca'));

  const failed = await Alerts.load({
    lat: 45.421, lon: -75.697, now: '2026-12-21T03:00:00Z',
    fetchImpl: async () => ({ ok: false, status: 404, text: async () => '' })
  });
  assert.equal(failed.state, 'unavailable');
  assert.match(failed.reason, /HTTP 404/);
  assert.equal(failed.alerts.length, 0);
  assert.ok(failed.officialUrl);
  assert.ok(!failed.state.includes('none'));
});

test('load turns network errors and timeouts into visible unavailable states', async () => {
  const netError = await Alerts.load({
    lat: 45.421, lon: -75.697, now: '2026-12-21T03:00:00Z',
    fetchImpl: async () => { throw new Error('network down'); }
  });
  assert.equal(netError.state, 'unavailable');
  assert.match(netError.reason, /network down/);

  const abort = await Alerts.load({
    lat: 45.421, lon: -75.697, now: '2026-12-21T03:00:00Z',
    fetchImpl: async () => { const err = new Error('aborted'); err.name = 'AbortError'; throw err; }
  });
  assert.equal(abort.state, 'unavailable');
  assert.match(abort.reason, /timed out/i);
});
