'use strict';

/**
 * Browser regression test. Serves the static app under a GitHub-Pages-style
 * subpath and mocks all remote services with Playwright routes (no live
 * weather API is used). Run with: node --test tests/browser.test.js
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { chromium } = require('playwright');
const AxeBuilder = require('@axe-core/playwright').default;

const ROOT = path.resolve(__dirname, '..');

async function launchBrowser() {
  // Local dev has Google Chrome; CI installs Playwright Chromium instead.
  try {
    return await chromium.launch({ channel: 'chrome', headless: true });
  } catch (error) {
    return chromium.launch({ headless: true });
  }
}

const PREFIX = '/risky-weather/';

const NO_ALERT_XML = `<feed xmlns="http://www.w3.org/2005/Atom"><title>Ottawa - Weather Alert - Environment Canada</title><updated>2026-12-21T05:00:00Z</updated><entry><title>No watches or warnings in effect, Ottawa</title><updated>2026-12-21T05:00:00Z</updated><summary type="html">No watches or warnings in effect.</summary></entry></feed>`;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.yml': 'text/yaml; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json'
};

function startStaticServer(root = ROOT, prefix = PREFIX) {
  const base = path.resolve(root);
  return new Promise(resolve => {
    const server = http.createServer(async (req, res) => {
      try {
        const url = new URL(req.url, 'http://localhost');
        if (!url.pathname.startsWith(prefix)) {
          res.statusCode = 404;
          res.end('not found');
          return;
        }
        let rel = decodeURIComponent(url.pathname.slice(prefix.length));
        if (!rel || rel.endsWith('/')) rel += 'index.html';
        const file = path.resolve(base, rel);
        if (file !== base && !file.startsWith(base + path.sep)) {
          res.statusCode = 403;
          res.end('forbidden');
          return;
        }
        const buffer = await fs.readFile(file);
        res.statusCode = 200;
        res.setHeader('Content-Type', MIME[path.extname(file)] || 'application/octet-stream');
        res.setHeader('Cache-Control', 'no-store');
        res.end(buffer);
      } catch (error) {
        res.statusCode = 404;
        res.end('not found');
      }
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

function datesFrom(startDate, count = 7) {
  const start = new Date(startDate + 'T00:00:00Z');
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(start);
    d.setUTCDate(d.getUTCDate() + i);
    return d.toISOString().slice(0, 10);
  });
}

function datesFromToday(count = 7) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
  return datesFrom(today, count);
}

function forecastPayload(startDate = null, models = 'ecmwf_ifs025,gfs_seamless') {
  const time = startDate ? datesFrom(startDate, 7) : datesFromToday(7);
  const modelIds = (models || 'ecmwf_ifs025,gfs_seamless').split(',').map(id => id.trim()).filter(Boolean);
  const modelA = modelIds[0] || 'ecmwf_ifs025';
  const modelB = modelIds[1] || null;
  const daily = { time };
  const base = {
    temperature_2m_max: [7, 8, 9, 8, 7, 6, 5],
    temperature_2m_min: [2, 2, 3, 4, 3, 2, 1],
    precipitation_probability_max: [20, 30, 40, 35, 25, 15, 10],
    precipitation_sum: [0, 1.2, 2.4, 0.5, 0, 0, 0],
    snowfall_sum: [0, 0, 0, 0, 0, 0, 0],
    windspeed_10m_max: [12, 14, 16, 15, 13, 11, 10],
    windgusts_10m_max: [22, 24, 28, 26, 23, 20, 18],
    weather_code: [1, 2, 3, 61, 2, 1, 0]
  };
  for (const [field, values] of Object.entries(base)) {
    daily[`${field}_${modelA}`] = values.slice();
    if (modelB && modelB !== modelA) {
      daily[`${field}_${modelB}`] = values.map((value, index) => value + (index === 3 ? 1 : 0));
    }
  }
  const daily_units = { time: 'iso8601' };
  for (const [field, values] of Object.entries(base)) {
    for (const modelId of modelIds) {
      daily_units[`${field}_${modelId}`] = field.startsWith('temperature') ? '°C'
        : field === 'precipitation_probability_max' ? '%'
        : field === 'precipitation_sum' ? 'mm'
        : field === 'snowfall_sum' ? 'cm'
        : field.startsWith('wind') ? 'km/h' : 'wmo code';
    }
  }
  return { timezone: 'Europe/London', daily_units, daily };
}

function climatePayload(startDate, endDate, models, fields) {
  const modelIds = String(models || '').split(',').filter(Boolean);
  const fieldList = String(fields || '').split(',').filter(Boolean);
  const dates = [];
  const cursor = new Date(startDate + 'T00:00:00Z');
  const last = new Date(endDate + 'T00:00:00Z');
  while (cursor <= last) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  const isFuture = startDate >= '2010-12-01';
  const daily = { time: dates };
  const dailyUnits = { time: 'iso8601' };
  fieldList.forEach(field => {
    modelIds.forEach((modelId, index) => {
      const change = (index + 1) * 0.5;
      const offset = isFuture ? change : 0;
      const value = field.startsWith('temperature') ? 10 + offset : 2 + offset;
      daily[`${field}_${modelId}`] = dates.map(() => value);
      dailyUnits[`${field}_${modelId}`] = field.startsWith('temperature') ? '°C' : 'mm';
    });
  });
  return { timezone: 'America/Toronto', daily_units: dailyUnits, daily };
}

async function installRoutes(page, options = {}) {
  await page.route('**/*', async route => {
    const requestUrl = new URL(route.request().url());
    const host = requestUrl.hostname;
    if (host === '127.0.0.1' || host === 'localhost') return route.continue();
    if (host === 'api.open-meteo.com' && requestUrl.pathname.includes('/v1/forecast')) {
      const params = requestUrl.searchParams;
      if (params.has('current')) {
        return route.fulfill({
          json: {
            timezone: 'Europe/London',
            current: {
              time: new Date().toISOString(), temperature_2m: 9, weather_code: 1,
              relative_humidity_2m: 80, apparent_temperature: 7, precipitation: 0, wind_speed_10m: 8
            }
          }
        });
      }
      if (params.has('models') && params.has('daily')) {
        if (options.failForecast) return route.abort();
        const start = options.getForecastStart && options.getForecastStart();
        if (options.forecastHandler) return options.forecastHandler(route, requestUrl, start);
        return route.fulfill({ json: forecastPayload(start, params.get('models')) });
      }
    }
    if (host === 'geocoding-api.open-meteo.com') {
      const results = options.geocodeResults ? options.geocodeResults(requestUrl) : [];
      return route.fulfill({ json: { results } });
    }
    if (host === 'weather.gc.ca' || host === 'meteo.gc.ca') {
      return route.fulfill({ contentType: 'text/xml', body: NO_ALERT_XML });
    }
    if (host === 'archive-api.open-meteo.com') {
      if (options.onArchive) return options.onArchive(route, requestUrl);
      return route.fulfill({ json: { daily: { time: [] } } });
    }
    if (host === 'ipwho.is') {
      return route.fulfill({ json: {} });
    }
    if (host === 'climate-api.open-meteo.com') {
      if (options.climateHandler) return options.climateHandler(route, requestUrl);
      return route.fulfill({ status: 500, json: {} });
    }
    if (host.endsWith('open-meteo.com')) {
      return route.fulfill({ json: {} });
    }
    // Unexpected third-party call: fail loudly in the test output.
    return route.abort();
  });
}

test('GitHub Pages subpath: the page loads, renders forecast data, saves a v2 record, and reload is idempotent', async t => {
  const { server, port } = await startStaticServer();
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); server.close(); });
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  const externalRequests = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('request', request => {
    try {
      const requestUrl = new URL(request.url());
      if (requestUrl.hostname !== '127.0.0.1') externalRequests.push(requestUrl.origin + requestUrl.pathname);
    } catch (error) {}
  });
  await installRoutes(page);

  const url = `http://127.0.0.1:${port}${PREFIX}?lat=51.5074&lon=-0.1278&blocks=education`;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#forecast-list tr', { timeout: 15000 });
  await page.waitForFunction(() =>
    document.querySelectorAll('#forecast-list tr').length === 7 &&
    document.getElementById('label-model-a').textContent.includes('ECMWF')
  , null, { timeout: 15000 });

  const initial = await page.evaluate(() => ({
    title: document.title,
    caption: document.querySelector('#seven-day caption')?.textContent || '',
    modelA: document.getElementById('label-model-a').textContent,
    modelB: document.getElementById('label-model-b').textContent,
    rows: document.querySelectorAll('#forecast-list tr').length,
    battle: document.getElementById('battle-history-section').textContent,
    alertSectionState: document.getElementById('weather-alerts-section')?.dataset.state,
    alertsText: document.getElementById('alerts-content').textContent,
    history: JSON.parse(localStorage.getItem('history_v7') || '[]'),
    scoreboardV7: localStorage.getItem('scoreboard_v7'),
    verificationCount: Object.keys(JSON.parse(localStorage.getItem('verifications_v7') || '{}')).length
  }));

  assert.equal(initial.modelA, 'ECMWF (Euro)');
  assert.equal(initial.modelB, 'GFS (USA)');
  assert.equal(initial.rows, 7);
  assert.match(initial.caption, /maximum hourly precipitation probability/i);
  assert.match(initial.battle, /No verified forecasts yet/);
  assert.doesNotMatch(initial.battle, /🏆/); // no overall-winner banner is reintroduced
  assert.equal(initial.alertSectionState, 'unsupported');
  assert.match(initial.alertsText, /does not have an official alerts integration/i);
  assert.match(initial.alertsText, /not a statement that no alerts are in effect/i);
  assert.equal(initial.history.length, 1);
  assert.equal(initial.history[0].schemaVersion, 2);
  assert.equal(initial.history[0].timezone, 'Europe/London');
  assert.equal(initial.history[0].forecasts.modelA.id, 'ecmwf_ifs025');
  assert.ok(initial.history[0].forecasts.modelA.days[0].precipProbabilityMax === 20);
  assert.ok(initial.history[0].forecasts.modelA.days[0].precipAmount === 0);
  assert.equal(initial.verificationCount, 0);
  assert.equal(initial.scoreboardV7, null);
  assert.equal(externalRequests.length, 3, `primary London view should make 3 provider requests, saw: ${externalRequests.join(', ')}`);
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(consoleErrors, []);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() =>
    document.querySelectorAll('#forecast-list tr').length === 7
  , null, { timeout: 15000 });
  const afterReload = await page.evaluate(() => ({
    history: JSON.parse(localStorage.getItem('history_v7') || '[]'),
    verificationCount: Object.keys(JSON.parse(localStorage.getItem('verifications_v7') || '{}')).length
  }));
  assert.equal(afterReload.history.length, 1, 'reload must replace today\'s same-location snapshot, not add duplicates');
  assert.equal(afterReload.verificationCount, 0);
});

test('DOM safety: markup-like text from geocoder, history and feeds is displayed as text, not executed', async t => {
  const { server, port } = await startStaticServer();
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); server.close(); });
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await installRoutes(page);

  await page.goto(`http://127.0.0.1:${port}${PREFIX}?lat=51.5074&lon=-0.1278&blocks=education`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('#forecast-list tr').length === 7, null, { timeout: 15000 });
  await page.evaluate(() => { window.__xss = 0; });

  const payload = '<img src=x onerror="window.__xss=1">';
  const city = await page.evaluate((markup) => {
    UI.displayCityResults([{ name: markup, region: '<b>R</b>', country: '<svg onload="window.__xss=2">', lat: 1, lon: 2 }], () => {});
    const list = document.getElementById('city-search-results');
    return {
      hasMarkupElements: !!list.querySelector('img, svg, b'),
      text: list.textContent,
      xss: window.__xss
    };
  }, payload);
  assert.equal(city.hasMarkupElements, false);
  assert.equal(city.xss, 0);
  assert.ok(city.text.includes(payload));

  const history = await page.evaluate((markup) => {
    UI.renderHistoryEvent({ event: markup, formattedDate: '1 January 2026', link: 'javascript:window.__xss=3' });
    const content = document.getElementById('history-content');
    return {
      hasMarkupElements: !!content.querySelector('img'),
      hasJavascriptLink: !!content.querySelector('a[href^="javascript:"]'),
      text: content.textContent,
      xss: window.__xss
    };
  }, payload);
  assert.equal(history.hasMarkupElements, false);
  assert.equal(history.hasJavascriptLink, false);
  assert.equal(history.xss, 0);
  assert.ok(history.text.includes(payload));

  const alerts = await page.evaluate((markup) => {
    UI.renderAlerts({
      state: 'active',
      alerts: [{ title: markup, summary: '<script>window.__xss=4</script>', link: 'javascript:window.__xss=5', updated: new Date().toISOString() }],
      feedTitle: markup,
      feedUpdatedAt: new Date().toISOString(),
      fetchedAt: new Date().toISOString(),
      sourceName: 'Environment Canada',
      sourceUrl: 'https://weather.gc.ca/'
    });
    const content = document.getElementById('alerts-content');
    const result = {
      hasMarkupElements: !!content.querySelector('img, script, svg'),
      hasJavascriptLink: !!content.querySelector('a[href^="javascript:"]'),
      text: content.textContent,
      xss: window.__xss
    };
    UI.renderAlerts({ state: 'unavailable', reason: 'Environment Canada returned HTTP 404.', officialUrl: 'https://weather.gc.ca/' });
    result.unavailableText = document.getElementById('alerts-content').textContent;
    result.unavailableHasOfficialLink = !!content.querySelector('a[href="https://weather.gc.ca/"]');
    return result;
  }, payload);
  assert.equal(alerts.hasMarkupElements, false);
  assert.equal(alerts.hasJavascriptLink, false);
  assert.equal(alerts.xss, 0);
  assert.ok(alerts.text.includes(payload));
  assert.match(alerts.unavailableText, /cannot tell whether alerts are in effect/i);
  assert.equal(alerts.unavailableHasOfficialLink, true);

  const alertStates = await page.evaluate(() => {
    const content = document.getElementById('alerts-content');
    const now = new Date().toISOString();
    const read = () => content.textContent;
    const result = {};

    UI.renderAlerts({ state: 'loading' });
    result.loading = read();
    UI.renderAlerts({
      state: 'none', feedUpdatedAt: now, fetchedAt: now,
      feedTitle: 'Ottawa - Weather Alert - Environment Canada',
      sourceUrl: 'https://weather.gc.ca/'
    });
    result.none = read();
    result.noneHasOfficialLink = !!content.querySelector('a[href="https://weather.gc.ca/"]');
    UI.renderAlerts({
      state: 'stale', staleKind: 'none', feedUpdatedAt: now, fetchedAt: now,
      alerts: [], feedTitle: 'Ottawa - Weather Alert - Environment Canada',
      sourceUrl: 'https://weather.gc.ca/'
    });
    result.stale = read();
    UI.renderAlerts({ state: 'unsupported', officialUrl: 'https://weather.gc.ca/' });
    result.unsupported = read();
    return result;
  });
  assert.match(alertStates.loading, /checking environment canada alerts/i);
  assert.match(alertStates.none, /reports no watches or warnings in effect/i);
  assert.equal(alertStates.noneHasOfficialLink, true);
  assert.match(alertStates.stale, /stale/i);
  assert.match(alertStates.unsupported, /does not have an official alerts integration/i);

  const cache = await page.evaluate((markup) => {
    Storage.saveLocation({ name: markup, city: markup, lat: 1, lon: 2, source: 'manual' });
    UI.showCacheInspector();
    const content = document.getElementById('cache-content');
    return {
      hasMarkupElements: !!content.querySelector('img'),
      text: content.textContent,
      xss: window.__xss
    };
  }, payload);
  assert.equal(cache.hasMarkupElements, false);
  assert.equal(cache.xss, 0);
  assert.ok(cache.text.includes(payload));
  assert.deepEqual(pageErrors, []);
});

test('climate blocks load without errors and show labelled illustrative summaries', async t => {
  const { server, port } = await startStaticServer();
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); server.close(); });
  const context = await browser.newContext({ serviceWorkers: 'block' });

  const blocks = [
    ['carbon', '#carbon-estimate-summary', '#carbon-countdown'],
    ['carbon-live', '#carbon-live-estimate-summary', '#carbon-live-countdown'],
    ['warming', '#warming-summary', '#warming-counter'],
    ['emissions', '#emissions-summary', '#emissions-counter']
  ];

  for (const [block, summarySelector, counterSelector] of blocks) {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await installRoutes(page);
    await page.goto(`http://127.0.0.1:${port}${PREFIX}?lat=51.5074&lon=-0.1278&blocks=${block}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector(summarySelector, { timeout: 15000 });
    await page.waitForFunction(selector => {
      const el = document.querySelector(selector);
      return el && el.textContent.trim().length > 20;
    }, summarySelector, { timeout: 15000 });
    const summary = await page.locator(summarySelector).textContent();
    assert.match(summary, /illustrat|unverified|not a current/i, `${block} summary must state its estimate status`);
    assert.equal(await page.locator(counterSelector).getAttribute('aria-hidden'), 'true');
    assert.equal(await page.locator('.climate-summary').count(), 1);
    assert.deepEqual(errors, [], `${block} should not throw`);
    await page.close();
  }
});


test('mocked browser revisit: previous eligible forecast is verified once and refresh does not double-count', async t => {
  const { server, port } = await startStaticServer();
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); server.close(); });
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));

  let forecastStart = '2026-01-01';
  const verificationFetches = [];
  await installRoutes(page, {
    getForecastStart: () => forecastStart,
    onArchive: (route, requestUrl) => {
      const start = requestUrl.searchParams.get('start_date');
      const end = requestUrl.searchParams.get('end_date');
      if (start === end && start === '2026-01-01') {
        verificationFetches.push([start, end]);
        return route.fulfill({
          json: {
            daily: {
              time: ['2026-01-01'],
              temperature_2m_max: [7], temperature_2m_min: [2],
              precipitation_sum: [1.2], rain_sum: [1.2], snowfall_sum: [0]
            }
          }
        });
      }
      return route.fulfill({ json: { daily: { time: [] } } });
    }
  });

  await page.clock.install({ time: new Date('2026-01-01T15:00:00Z') });
  const base = `http://127.0.0.1:${port}${PREFIX}?lat=51.5074&lon=-0.1278&blocks=education`;
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() =>
    document.querySelectorAll('#forecast-list tr').length === 7 &&
    document.getElementById('battle-history-section').textContent.includes('No verified forecasts yet')
  , null, { timeout: 15000 });
  const day1Stored = await page.evaluate(() => JSON.parse(localStorage.getItem('history_v7') || '[]').length);
  assert.equal(day1Stored, 1);
  assert.equal(verificationFetches.length, 0);

  // Next local day: reload. The older record's Jan 1 prediction must now be verified.
  await page.clock.setSystemTime(new Date('2026-01-02T15:00:00Z'));
  forecastStart = '2026-01-02';
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() =>
    document.getElementById('battle-history-section').textContent.includes('Verified forecast days: 1')
  , null, { timeout: 15000 });
  const afterDay2 = await page.evaluate(() => ({
    records: JSON.parse(localStorage.getItem('history_v7') || '[]').length,
    results: Object.keys(JSON.parse(localStorage.getItem('verifications_v7') || '{}'))
  }));
  assert.equal(afterDay2.records, 2);
  assert.equal(afterDay2.results.length, 1);
  assert.equal(verificationFetches.length, 1);
  assert.match(afterDay2.results[0], /2026-01-01$/);

  // Refresh on the same day: no new archive fetch, no duplicate verification.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() =>
    document.getElementById('battle-history-section').textContent.includes('Verified forecast days: 1')
  , null, { timeout: 15000 });
  const afterRefresh = await page.evaluate(() => ({
    records: JSON.parse(localStorage.getItem('history_v7') || '[]').length,
    results: Object.keys(JSON.parse(localStorage.getItem('verifications_v7') || '{}')).length
  }));
  assert.equal(afterRefresh.records, 2);
  assert.equal(afterRefresh.results, 1);
  assert.equal(verificationFetches.length, 1);
  assert.deepEqual(pageErrors, []);
  const englishCaveat = await page.locator('#battle-history-section .verification-reference-caveat').textContent();
  assert.match(englishCaveat, /may favour ECMWF/);
  assert.match(englishCaveat, /not measured/);
  assert.match(englishCaveat, /not neutral rankings/);

  await page.click('#language-toggle-btn');
  await page.waitForFunction(() => document.documentElement.lang === 'fr');
  await page.waitForFunction(() => document.getElementById('battle-history-section').textContent.includes('Comparaisons de prévisions vérifiées'));
  const frenchCaveat = await page.locator('#battle-history-section .verification-reference-caveat').textContent();
  assert.match(frenchCaveat, /réanalyse ERA5/);
  assert.match(frenchCaveat, /produit ECMWF/);
  assert.match(frenchCaveat, /pas des classements neutres/);
  const detailText = await page.locator('.verification-day').first().textContent();
  assert.match(detailText, /Délai de prévision/);
  assert.match(detailText, /Prévision enregistrée le/);
  assert.match(detailText, /Source d’observation/);
  assert.match(detailText, /Une seule comparaison est un exemple/);
  assert.match(detailText, /Erreur égale/);
  assert.match(detailText, /Le champ fournisseur est une probabilité horaire maximale/);
  assert.match(detailText, /réanalyse \/ données historiques modélisées/);
  assert.match(await page.locator('.verification-day caption').first().textContent(), /Prévision vérifiée pour/);
});

test('fresh visit: no automatic IP or device lookup; manual search chooses a validated city with metadata', async t => {
  const { server, port } = await startStaticServer();
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); server.close(); });
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  const requestHosts = [];
  page.on('request', request => {
    try { requestHosts.push(new URL(request.url()).hostname); } catch (error) {}
  });
  await page.addInitScript(() => {
    window.__geoRequested = 0;
    try {
      Object.defineProperty(navigator, 'geolocation', {
        configurable: true,
        value: { getCurrentPosition() { window.__geoRequested++; } }
      });
    } catch (error) {}
  });
  await installRoutes(page, {
    geocodeResults: () => [{
      id: 2643743, name: 'London', latitude: 51.5074, longitude: -0.1278,
      country: 'United Kingdom', country_code: 'GB', admin1: 'England',
      timezone: 'Europe/London'
    }]
  });

  const base = `http://127.0.0.1:${port}${PREFIX}?blocks=education`;
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() =>
    document.querySelectorAll('#forecast-list tr').length === 7 &&
    document.getElementById('location-source').textContent.includes('Example location')
  , null, { timeout: 15000 });

  const initial = await page.evaluate(() => ({
    location: document.getElementById('location-display').textContent,
    source: document.getElementById('location-source').textContent,
    geo: window.__geoRequested,
    storedLocation: localStorage.getItem('user_loc_v6'),
    privacy: document.getElementById('privacy-and-location')?.textContent || '',
    notice: document.getElementById('location-notice').textContent
  }));
  assert.match(initial.location, /Ottawa/);
  assert.match(initial.source, /Example location, not your location/);
  assert.equal(initial.geo, 0);
  assert.equal(initial.storedLocation, null, 'the example must not be saved as the user location');
  assert.match(initial.notice, /example location, not your location/i);
  assert.match(initial.privacy, /Nothing asks for your device location or your IP address/);
  assert.equal(requestHosts.filter(host => host === 'ipwho.is').length, 0);
  assert.equal(requestHosts.filter(host => host === 'geocoding-api.open-meteo.com').length, 0);

  await page.fill('#city-search-input', 'London');
  await page.waitForSelector('.city-result-item', { timeout: 15000 });
  await page.click('.city-result-item');
  await page.waitForFunction(() =>
    document.getElementById('location-display').textContent === 'London, England, United Kingdom' &&
    document.getElementById('label-model-a').textContent === 'ECMWF (Euro)' &&
    document.querySelectorAll('#forecast-list tr').length === 7
  , null, { timeout: 15000 });

  const selected = await page.evaluate(() => {
    const params = new URLSearchParams(location.search);
    return {
      source: document.getElementById('location-source').textContent,
      stored: JSON.parse(localStorage.getItem('user_loc_v6') || 'null'),
      params: Object.fromEntries(params.entries()),
      geo: window.__geoRequested
    };
  });
  assert.match(selected.source, /City chosen by you/);
  assert.equal(selected.stored.name, 'London');
  assert.equal(selected.stored.countryCode, 'GB');
  assert.equal(selected.stored.timezone, 'Europe/London');
  assert.equal(selected.stored.id, '2643743');
  assert.equal(selected.stored.lat, 51.51);
  assert.equal(selected.stored.lon, -0.13);
  assert.equal(selected.params.place, '2643743');
  assert.equal(selected.params.lat, '51.51');
  assert.equal(selected.params.lon, '-0.13');
  assert.equal(selected.params.cc, 'GB');
  assert.equal(selected.params.tz, 'Europe/London');
  assert.equal(selected.params.blocks, 'education');
  assert.equal(selected.geo, 0);
  assert.equal(requestHosts.filter(host => host === 'ipwho.is').length, 0);
});


test('deterministic axe scan: mocked page has no serious or critical WCAG 2.2 A/AA violations in light, dark and forced-colors states', async t => {
  const { server, port } = await startStaticServer();
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); server.close(); });
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  await installRoutes(page);
  await page.goto(`http://127.0.0.1:${port}${PREFIX}?lat=51.5074&lon=-0.1278&blocks=education`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('#forecast-list tr').length === 7, null, { timeout: 15000 });

  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'])
    .analyze();
  const blocking = (results.violations || []).filter(v => ['serious', 'critical'].includes(v.impact));
  const summary = blocking.map(v => `${v.id} (${v.impact}): ${v.nodes.length} node(s)`).join('; ');
  assert.deepEqual(blocking.map(v => v.id), [], `axe findings: ${summary}`);
  assert.equal(results.passes.length > 0, true);

  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'dark');
  await page.waitForTimeout(300);
  const darkResults = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'])
    .analyze();
  const darkBlocking = (darkResults.violations || []).filter(v => ['serious', 'critical'].includes(v.impact));
  assert.deepEqual(darkBlocking.map(v => v.id), [], `dark axe findings: ${JSON.stringify(darkBlocking.map(v => ({ id: v.id, nodes: v.nodes.map(n => ({ target: n.target, failureSummary: n.failureSummary, html: n.html })) })))}`);

  await page.emulateMedia({ forcedColors: 'active' });
  await page.waitForFunction(() => window.matchMedia('(forced-colors: active)').matches);
  await page.waitForTimeout(300);
  const forcedResults = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'])
    .analyze();
  const forcedBlocking = (forcedResults.violations || []).filter(v => ['serious', 'critical'].includes(v.impact));
  assert.deepEqual(forcedBlocking.map(v => v.id), [], `forced-colors axe findings: ${JSON.stringify(forcedBlocking.map(v => ({ id: v.id, nodes: v.nodes.map(n => ({ target: n.target, failureSummary: n.failureSummary, html: n.html })) })))}`);
});


test('a failed forecast refresh shows timestamped saved data with a visible stale label', async t => {
  const { server, port } = await startStaticServer();
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); server.close(); });
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  const routeOptions = {};
  await installRoutes(page, routeOptions);
  const url = `http://127.0.0.1:${port}${PREFIX}?lat=51.5074&lon=-0.1278&blocks=education`;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('#forecast-list tr').length === 7, null, { timeout: 15000 });
  const cachedBefore = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('forecast_cache_v1') || '{}')).length);
  assert.equal(cachedBefore, 1);

  routeOptions.failForecast = true;
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => {
    const el = document.getElementById('data-freshness');
    return el && !el.hidden && /may be stale/i.test(el.textContent);
  }, null, { timeout: 15000 });
  const stale = await page.evaluate(() => ({
    text: document.getElementById('data-freshness').textContent,
    rows: document.querySelectorAll('#forecast-list tr').length,
    historyLength: JSON.parse(localStorage.getItem('history_v7') || '[]').length,
    cacheEntries: Object.keys(JSON.parse(localStorage.getItem('forecast_cache_v1') || '{}')).length
  }));
  assert.match(stale.text, /Showing saved forecast data retrieved at/);
  assert.match(stale.text, /It may be stale/);
  assert.equal(stale.rows, 7);
  assert.equal(stale.historyLength, 1, 'stale cached data must not be re-saved as a fresh forecast snapshot');
  assert.equal(stale.cacheEntries, 1);

  routeOptions.failForecast = false;
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('#forecast-list tr').length === 7, null, { timeout: 15000 });
  assert.equal(await page.locator('#data-freshness').isHidden(), true);
});

test('service worker registers at the subpath scope and an offline reload uses cached app assets', async t => {
  const { server, port } = await startStaticServer();
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); server.close(); });
  const context = await browser.newContext();
  const page = await context.newPage();
  await installRoutes(page);
  const url = `http://127.0.0.1:${port}${PREFIX}?lat=51.5074&lon=-0.1278&blocks=education`;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('#forecast-list tr').length === 7, null, { timeout: 15000 });

  const registration = await page.evaluate(async () => {
    const ready = await navigator.serviceWorker.ready;
    for (let i = 0; i < 100 && !navigator.serviceWorker.controller; i++) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    await caches.open('other-app-cache').then(cache => cache.put('/other-app', new Response('other app')));
    return {
      scope: ready.scope,
      hasController: !!navigator.serviceWorker.controller,
      caches: await caches.keys()
    };
  });
  assert.equal(registration.scope, `http://127.0.0.1:${port}${PREFIX}`);
  assert.equal(registration.hasController, true);
  assert.ok(registration.caches.some(name => name.startsWith('risky-weather-')));

  // Remove the Playwright route mocks so being offline really fails network.
  await page.unroute('**/*');
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.getElementById('data-freshness') && !document.getElementById('data-freshness').hidden, null, { timeout: 15000 });
  const offline = await page.evaluate(async () => ({
    heading: document.querySelector('h1')?.textContent || '',
    freshness: document.getElementById('data-freshness').textContent,
    rows: document.querySelectorAll('#forecast-list tr').length,
    caches: await caches.keys()
  }));
  assert.match(offline.heading, /Risky/);
  assert.match(offline.freshness, /It may be stale/);
  assert.equal(offline.rows, 7);
  assert.ok(offline.caches.includes('other-app-cache'), 'unrelated origin cache must survive');
  await context.setOffline(false);
});

test('service worker update waits for a user reload, serves coherent B assets and then works offline', async t => {
  const releaseRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'risky-weather-release-'));
  t.after(() => fs.rm(releaseRoot, { recursive: true, force: true }));
  await fs.cp(ROOT, releaseRoot, {
    recursive: true,
    filter: source => !source.includes(`${path.sep}node_modules`) && !source.includes(`${path.sep}.git`)
  });
  const indexFile = path.join(releaseRoot, 'index.html');
  const appFile = path.join(releaseRoot, 'modules', 'app.js');
  const workerFile = path.join(releaseRoot, 'service-worker.js');
  async function markRelease(release) {
    let html = await fs.readFile(indexFile, 'utf8');
    html = html.includes('__HTML_RELEASE__')
      ? html.replace(/window\.__HTML_RELEASE__ = '[AB]';/, `window.__HTML_RELEASE__ = '${release}';`)
      : html.replace('</head>', `<script>window.__HTML_RELEASE__ = '${release}';</script></head>`);
    await fs.writeFile(indexFile, html);
    let app = await fs.readFile(appFile, 'utf8');
    app = app.includes('__APP_RELEASE__')
      ? app.replace(/window\.__APP_RELEASE__ = '[AB]';/, `window.__APP_RELEASE__ = '${release}';`)
      : `window.__APP_RELEASE__ = '${release}';\n` + app;
    await fs.writeFile(appFile, app);
    const worker = await fs.readFile(workerFile, 'utf8');
    await fs.writeFile(workerFile, worker.replace(/'v5'/, release === 'A' ? "'v5'" : "'v6'"));
  }
  await markRelease('A');
  const { server, port } = await startStaticServer(releaseRoot);
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); server.close(); });
  const context = await browser.newContext();
  const page = await context.newPage();
  await installRoutes(page);
  const base = `http://127.0.0.1:${port}${PREFIX}`;
  await page.goto(`${base}?lat=51.5074&lon=-0.1278&blocks=education`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('#forecast-list tr').length === 7, null, { timeout: 15000 });
  const first = await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    for (let i = 0; i < 100 && !navigator.serviceWorker.controller; i++) await new Promise(resolve => setTimeout(resolve, 100));
    await caches.open('other-app-cache').then(cache => cache.put('/other-app', new Response('other app')));
    return { html: window.__HTML_RELEASE__, app: window.__APP_RELEASE__, caches: await caches.keys(), controlled: Boolean(navigator.serviceWorker.controller) };
  });
  assert.equal(first.controlled, true);
  assert.equal(first.html, 'A');
  assert.equal(first.app, 'A');
  assert.ok(first.caches.some(name => name.includes('risky-weather-') && !name.includes('v6')));

  await page.unroute('**/*');
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.getElementById('data-freshness') && !document.getElementById('data-freshness').hidden, null, { timeout: 15000 });
  assert.equal(await page.evaluate(() => window.__APP_RELEASE__), 'A');
  const missingScript = await page.evaluate(async () => {
    try {
      const response = await fetch('./missing-module.js');
      return { status: response.status, type: response.headers.get('content-type') || '', text: (await response.text()).slice(0, 60) };
    } catch (error) { return { error: error.name }; }
  });
  assert.ok(missingScript.error || missingScript.status === 404);
  assert.equal(/<html/i.test(missingScript.text || ''), false, 'a missing script must not get the cached HTML navigation fallback');
  await context.setOffline(false);
  await installRoutes(page);

  const page2 = await context.newPage();
  await installRoutes(page2);
  await page2.goto(`${base}?lat=51.5074&lon=-0.1278&blocks=education`, { waitUntil: 'domcontentloaded' });
  await page2.waitForFunction(() => document.querySelectorAll('#forecast-list tr').length === 7, null, { timeout: 15000 });
  assert.equal(await page2.evaluate(() => window.__APP_RELEASE__), 'A');

  await markRelease('B');
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    await registration.update();
  });
  for (const tab of [page, page2]) {
    await tab.waitForFunction(() => {
      const notice = document.getElementById('update-notice');
      return Boolean(notice && !notice.hidden);
    }, null, { timeout: 15000 });
  }
  assert.equal(await page.evaluate(() => window.__HTML_RELEASE__), 'A', 'the prompt must not silently replace the loaded page');
  assert.equal(await page.evaluate(() => window.__APP_RELEASE__), 'A');
  assert.equal(await page2.evaluate(() => window.__APP_RELEASE__), 'A');

  await page.click('#update-reload-btn');
  await page.waitForFunction(() => window.__HTML_RELEASE__ === 'B' && window.__APP_RELEASE__ === 'B', null, { timeout: 15000 });
  await page.waitForFunction(() => document.querySelectorAll('#forecast-list tr').length === 7, null, { timeout: 15000 });
  const updated = await page.evaluate(async () => ({ html: window.__HTML_RELEASE__, app: window.__APP_RELEASE__, caches: await caches.keys() }));
  assert.equal(updated.html, 'B');
  assert.equal(updated.app, 'B');
  assert.ok(updated.caches.some(name => name.includes('v6')));
  assert.equal(updated.caches.some(name => /risky-weather-v5$/.test(name)), false);
  assert.ok(updated.caches.includes('other-app-cache'), 'unrelated cache must survive the update');

  assert.equal(await page2.evaluate(() => window.__APP_RELEASE__), 'A', 'the second tab must wait for its own reload choice');
  assert.equal(await page2.locator('#update-notice').isVisible(), true, 'the second tab must keep the update prompt');
  await page2.click('#update-reload-btn');
  await page2.waitForFunction(() => window.__HTML_RELEASE__ === 'B' && window.__APP_RELEASE__ === 'B', null, { timeout: 15000 });
  await page2.close();

  await page.unroute('**/*');
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.getElementById('data-freshness') && !document.getElementById('data-freshness').hidden, null, { timeout: 15000 });
  assert.equal(await page.evaluate(() => window.__APP_RELEASE__), 'B');
  assert.equal(await page.evaluate(() => document.querySelectorAll('#forecast-list tr').length), 7);
  await context.setOffline(false);
});

test('a French URL language applies the new location and privacy strings on first load', async t => {
  const { server, port } = await startStaticServer();
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); server.close(); });
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  await installRoutes(page);
  await page.goto(`http://127.0.0.1:${port}${PREFIX}?lat=51.5074&lon=-0.1278&lang=fr&blocks=education`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('#forecast-list tr').length === 7, null, { timeout: 15000 });
  const text = await page.evaluate(() => ({
    lang: document.documentElement.lang,
    device: document.getElementById('use-device-location-btn').textContent,
    approx: document.getElementById('use-approx-location-btn').textContent,
    privacy: document.getElementById('privacy-and-location').querySelector('summary').textContent,
    choices: document.querySelector('#privacy-and-location p:nth-of-type(2)')?.textContent || ''
  }));
  assert.equal(text.lang, 'fr');
  assert.match(text.device, /Utiliser la localisation de mon appareil/);
  assert.match(text.approx, /Localisation approximative par mon adresse IP/);
  assert.match(text.privacy, /Confidentialité, localisation et données enregistrées/);
  assert.match(text.choices, /Rien ne demande la localisation de votre appareil/);
});

test('unit preference: auto is metric outside the US; an explicit US choice persists with no refetch or history change', async t => {
  const { server, port } = await startStaticServer();
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); server.close(); });
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  const requests = [];
  page.on('request', request => {
    try {
      const requestUrl = new URL(request.url());
      if (requestUrl.hostname !== '127.0.0.1') requests.push(requestUrl.hostname + requestUrl.pathname);
    } catch (error) {}
  });
  await installRoutes(page);
  const url = `http://127.0.0.1:${port}${PREFIX}?lat=51.5074&lon=-0.1278&blocks=education`;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('#forecast-list tr').length === 7, null, { timeout: 15000 });

  const before = await page.evaluate(() => ({
    select: document.getElementById('unit-system-select').value,
    today: document.getElementById('val-model-a').textContent,
    caption: document.getElementById('seven-day-caption').textContent,
    history: localStorage.getItem('history_v7'),
    verifications: localStorage.getItem('verifications_v7')
  }));
  assert.equal(before.select, 'auto');
  assert.match(before.today, /°C/);
  assert.match(before.caption, /°C/);
  const requestCountBeforeSwitch = requests.length;

  await page.selectOption('#unit-system-select', 'us');
  await page.waitForFunction(() => document.getElementById('val-model-a').textContent.includes('°F'), null, { timeout: 15000 });
  const after = await page.evaluate(() => ({
    today: document.getElementById('val-model-a').textContent,
    current: document.getElementById('current-temp').textContent,
    caption: document.getElementById('seven-day-caption').textContent,
    preference: localStorage.getItem('app_units'),
    history: localStorage.getItem('history_v7'),
    verifications: localStorage.getItem('verifications_v7'),
    select: document.getElementById('unit-system-select').value
  }));
  assert.match(after.today, /45°F/);
  assert.match(after.current, /48°F/);
  assert.match(after.caption, /°F/);
  assert.equal(after.select, 'us');
  assert.equal(after.preference, 'us');
  assert.equal(requests.length, requestCountBeforeSwitch, 'changing units must not request weather again');
  assert.equal(after.history, before.history, 'changing units must not overwrite forecast history');
  assert.equal(after.verifications, before.verifications, 'changing units must not alter verification data');

  const verification = await page.evaluate(() => {
    UI.renderRealityCheck({
      date: '2026-01-01', savedDate: '2025-12-31', collectedAt: '2025-12-31T12:00:00Z', leadDays: 1,
      models: { A: { id: 'a', name: 'A' }, B: { id: 'b', name: 'B' } },
      metrics: {
        tempMax: { label: 'Daily maximum temperature', unit: '°C', actual: 20, predictions: { A: 15, B: 25 }, errors: { A: 5, B: 5 }, closer: 'tie' },
        tempMin: { label: 'Daily minimum temperature', unit: '°C', actual: 10, predictions: { A: 10, B: 12 }, errors: { A: 0, B: 2 }, closer: 'A' },
        precipAmount: { label: 'Total precipitation amount', unit: 'mm', actual: 25.4, predictions: { A: 38.1, B: 12.7 }, errors: { A: 12.7, B: 12.7 }, closer: 'tie' }
      },
      probability: { A: 20, B: 50, semantics: 'Not a whole-day probability.' },
      observation: { source: { provider: 'fixture', dataKind: 'reanalysis', fetchedAt: '2026-01-02T00:00:00Z' } }
    });
    return document.getElementById('reality-content').textContent;
  });
  assert.match(verification, /68\.0 °F/);
  assert.match(verification, /9\.0 °F/);
  assert.match(verification, /1\.0 in/);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('#forecast-list tr').length === 7, null, { timeout: 15000 });
  const reloaded = await page.evaluate(() => ({
    select: document.getElementById('unit-system-select').value,
    today: document.getElementById('val-model-a').textContent
  }));
  assert.equal(reloaded.select, 'us');
  assert.match(reloaded.today, /°F/);
});

test('unit preference: automatic uses the selected US country metadata', async t => {
  const { server, port } = await startStaticServer();
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); server.close(); });
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  await installRoutes(page);
  await page.goto(`http://127.0.0.1:${port}${PREFIX}?lat=40.7128&lon=-74.006&city=New%20York&cc=US&blocks=education`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('#forecast-list tr').length === 7, null, { timeout: 15000 });
  const text = await page.evaluate(() => ({
    select: document.getElementById('unit-system-select').value,
    today: document.getElementById('val-model-a').textContent,
    source: document.getElementById('location-source').textContent
  }));
  assert.equal(text.select, 'auto');
  assert.match(text.source, /Shared link location/);
  assert.match(text.today, /°F/);
});

test('theme: System is the default, explicit Light/Dark persists, and system colour changes are followed', async t => {
  const { server, port } = await startStaticServer();
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); server.close(); });
  const context = await browser.newContext({ serviceWorkers: 'block', colorScheme: 'dark' });
  const page = await context.newPage();
  await installRoutes(page);
  await page.goto(`http://127.0.0.1:${port}${PREFIX}?lat=51.5074&lon=-0.1278&blocks=education`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('#forecast-list tr').length === 7, null, { timeout: 15000 });

  const read = () => page.evaluate(() => ({
    theme: document.documentElement.getAttribute('data-theme'),
    stored: localStorage.getItem('preferred-theme'),
    light: document.getElementById('btn-light').getAttribute('aria-pressed'),
    dark: document.getElementById('btn-dark').getAttribute('aria-pressed'),
    system: document.getElementById('btn-system').getAttribute('aria-pressed')
  }));
  const initial = await read();
  assert.equal(initial.theme, 'dark');
  assert.equal(initial.stored, null);
  assert.equal(initial.system, 'true');
  assert.equal(initial.light, 'false');
  assert.equal(initial.dark, 'false');

  await page.click('#btn-light');
  const light = await read();
  assert.equal(light.theme, null);
  assert.equal(light.stored, 'light');
  assert.equal(light.light, 'true');
  assert.equal(light.system, 'false');

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('#forecast-list tr').length === 7, null, { timeout: 15000 });
  assert.equal((await read()).theme, null, 'an explicit light choice overrides a dark system setting');

  await page.click('#btn-system');
  assert.equal((await read()).theme, 'dark', 'System applies the current dark media preference');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === null, null, { timeout: 5000 });
  assert.equal((await read()).theme, null);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'dark', null, { timeout: 5000 });
  assert.equal((await read()).system, 'true');
});

test('model selection: switching pairs updates requests, URL and history; share links carry the choice and default resets it', async t => {
  const { server, port } = await startStaticServer();
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); server.close(); });
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await installRoutes(page);
  const url = `http://127.0.0.1:${port}${PREFIX}?lat=51.5074&lon=-0.1278&city=London&cc=GB&blocks=education`;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('#forecast-list tr').length === 7, null, { timeout: 15000 });

  const initial = await page.evaluate(() => {
    const options = [...document.querySelectorAll('#model-a-select option')].map(option => ({
      value: option.value, text: option.textContent, disabled: option.disabled
    }));
    return {
      a: document.getElementById('model-a-select').value,
      b: document.getElementById('model-b-select').value,
      labelA: document.querySelector('label[for="model-a-select"]').textContent,
      labelB: document.querySelector('label[for="model-b-select"]').textContent,
      options,
      search: window.location.search,
      share: Storage.getShareUrl(Storage.getLocation())
    };
  });
  assert.equal(initial.a, 'ecmwf_ifs025');
  assert.equal(initial.b, 'gfs_seamless');
  assert.equal(initial.labelA, 'Model A');
  assert.equal(initial.labelB, 'Model B');
  assert.equal(new URLSearchParams(initial.search).get('models'), null);
  assert.equal(new URL(initial.share).searchParams.get('models'), null);
  const unavailable = initial.options.find(option => option.value === 'gem_regional');
  assert.equal(unavailable.disabled, true);
  assert.match(unavailable.text, /unavailable for this location/);

  const switched = page.waitForResponse(response => {
    if (!response.url().includes('/v1/forecast')) return false;
    return new URL(response.url()).searchParams.get('models') === 'ecmwf_ifs025,gem_global';
  });
  await page.selectOption('#model-b-select', 'gem_global');
  await switched;
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('history_v7') || '[]')
    .some(record => record.forecasts?.modelB?.id === 'gem_global'), null, { timeout: 15000 });
  const changed = await page.evaluate(() => ({
    search: window.location.search,
    a: document.getElementById('model-a-select').value,
    b: document.getElementById('model-b-select').value,
    status: document.getElementById('model-selection-status').textContent,
    share: Storage.getShareUrl(Storage.getLocation()),
    record: JSON.parse(localStorage.getItem('history_v7') || '[]').find(record => record.forecasts?.modelB?.id === 'gem_global')
  }));
  const changedParams = new URLSearchParams(changed.search);
  assert.equal(changedParams.get('models_v'), '1');
  assert.equal(changedParams.get('models'), 'ecmwf_ifs025,gem_global');
  assert.equal(new URL(changed.share).searchParams.get('models'), 'ecmwf_ifs025,gem_global');
  assert.equal(changed.a, 'ecmwf_ifs025');
  assert.equal(changed.b, 'gem_global');
  assert.match(changed.status, /Model comparison: ECMWF \(Euro\) and GEM Global/);
  assert.equal(changed.record.forecasts.modelA.id, 'ecmwf_ifs025');
  assert.equal(changed.record.forecasts.modelB.id, 'gem_global');

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('#forecast-list tr').length === 7, null, { timeout: 15000 });
  assert.equal(await page.inputValue('#model-b-select'), 'gem_global');
  assert.equal(new URLSearchParams(await page.evaluate(() => window.location.search)).get('models'), 'ecmwf_ifs025,gem_global');

  const reset = page.waitForResponse(response => {
    if (!response.url().includes('/v1/forecast')) return false;
    return new URL(response.url()).searchParams.get('models') === 'ecmwf_ifs025,gfs_seamless';
  });
  await page.click('#model-default-btn');
  await reset;
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('history_v7') || '[]')
    .some(record => record.forecasts?.modelB?.id === 'gfs_seamless'), null, { timeout: 15000 });
  const afterReset = await page.evaluate(() => ({
    search: window.location.search,
    b: document.getElementById('model-b-select').value
  }));
  assert.equal(afterReset.b, 'gfs_seamless');
  assert.equal(new URLSearchParams(afterReset.search).has('models'), false);
  assert.equal(new URLSearchParams(afterReset.search).has('models_v'), false);
  assert.deepEqual(pageErrors, []);
});

test('model selection: an unavailable shared pair falls back to defaults with a visible explanation', async t => {
  const { server, port } = await startStaticServer();
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); server.close(); });
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  await installRoutes(page);
  const url = `http://127.0.0.1:${port}${PREFIX}?lat=51.5074&lon=-0.1278&city=London&cc=GB&models=gem_regional,ecmwf_ifs025&models_v=1`;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('#forecast-list tr').length === 7, null, { timeout: 15000 });
  const state = await page.evaluate(() => ({
    search: window.location.search,
    a: document.getElementById('model-a-select').value,
    b: document.getElementById('model-b-select').value,
    message: document.getElementById('model-selection-status').textContent,
    hidden: document.getElementById('model-selection-status').hidden
  }));
  assert.equal(new URLSearchParams(state.search).has('models'), false);
  assert.equal(state.a, 'ecmwf_ifs025');
  assert.equal(state.b, 'gfs_seamless');
  assert.equal(state.hidden, false);
  assert.match(state.message, /not available for this location/i);
});

test('projections page: explicit load, three-model table/chart, cache, unit switching and axe', async t => {
  const { server, port } = await startStaticServer();
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); server.close(); });
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  const pageErrors = [];
  const climateRequests = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('request', request => {
    if (request.url().includes('climate-api.open-meteo.com')) climateRequests.push(request.url());
  });
  await installRoutes(page, {
    climateHandler: async (route, requestUrl) => {
      const params = requestUrl.searchParams;
      return route.fulfill({
        json: climatePayload(params.get('start_date'), params.get('end_date'), params.get('models'), params.get('daily'))
      });
    }
  });
  const url = `http://127.0.0.1:${port}${PREFIX}projections.html?lat=45.42&lon=-75.69&city=Ottawa&cc=CA&lang=en`;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#projection-load-button');
  assert.equal(climateRequests.length, 0, 'projection request must wait for the explicit button');
  assert.match(await page.textContent('#projection-current-location'), /Selected location: Ottawa/);
  assert.equal(await page.locator('input[name="projection-model"]:checked').count(), 3);
  await page.evaluate(() => {
    const fourth = document.querySelectorAll('input[name="projection-model"]')[3];
    fourth.checked = true;
    fourth.dispatchEvent(new Event('change', { bubbles: true }));
  });
  assert.equal(await page.locator('input[name="projection-model"]:checked').count(), 3);
  assert.match(await page.textContent('#projection-status'), /no more than 3 models/i);

  await page.click('#projection-load-button');
  await page.waitForFunction(() => /median change/.test(document.getElementById('projection-headline').textContent), null, { timeout: 20000 });
  assert.equal(climateRequests.length, 2, 'one baseline and one future request only');
  assert.equal(await page.locator('#projection-table-body tr').count(), 3);
  assert.equal(await page.locator('#projection-chart .projection-bar-row').count(), 3);
  const baselineUrl = new URL(climateRequests.find(request => request.includes('1980-12-01')));
  assert.equal(baselineUrl.searchParams.get('daily'), 'temperature_2m_mean');
  assert.equal(baselineUrl.searchParams.get('models').split(',').length, 3);
  assert.equal(baselineUrl.searchParams.get('temperature_unit'), 'celsius');
  assert.match(await page.textContent('#projection-headline'), /median change \+1\.0 °C/);
  assert.match(await page.textContent('#projection-headline'), /range \+0\.5 °C to \+1\.5 °C across 3 models/);
  assert.match(await page.textContent('#projection-table-body'), /10\.0 °C/);
  assert.match(await page.textContent('#projection-table-body'), /\+0\.5 °C/);
  assert.equal(await page.locator('#projection-chart').getAttribute('aria-hidden'), 'true');

  await page.waitForFunction(() => !document.getElementById('projection-load-button').disabled);
  await page.click('#projection-load-button');
  await page.waitForFunction(() => /saved climate summary/.test(document.getElementById('projection-status').textContent), null, { timeout: 5000 });
  await page.waitForTimeout(150);
  assert.equal(climateRequests.length, 2, 'repeat click must use the cached summary');

  await page.selectOption('#projection-units', 'us');
  await page.waitForFunction(() => /\+1\.8 °F/.test(document.getElementById('projection-headline').textContent), null, { timeout: 5000 });
  assert.match(await page.textContent('#projection-table-body'), /50\.0 °F/);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#projection-load-button');
  assert.equal(climateRequests.length, 2, 'reload must not fetch before the button');
  await page.click('#projection-load-button');
  await page.waitForFunction(() => /median change/.test(document.getElementById('projection-headline').textContent), null, { timeout: 5000 });
  assert.equal(climateRequests.length, 2, 'cached summary must survive reload');
  assert.equal(await page.locator('#projection-table-body tr').count(), 3);

  await page.evaluate(() => {
    const all = JSON.parse(localStorage.getItem('climate_projection_cache_v1') || '{}');
    for (const record of Object.values(all)) {
      record.schemaVersion = 1;
      record.savedAt = new Date().toISOString();
    }
    for (const [key, record] of Object.entries(all)) {
      const parts = key.split('|');
      parts[1] = '1';
      all[parts.join('|')] = record;
    }
    localStorage.setItem('climate_projection_cache_v1', JSON.stringify(all));
  });
  await page.click('#projection-load-button');
  const refetchDeadline = Date.now() + 10000;
  while (climateRequests.length < 4 && Date.now() < refetchDeadline) {
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  assert.equal(climateRequests.length, 4, 'legacy schema-1 summary must not be reused after the calculation fix');
  await page.waitForFunction(() => !document.getElementById('projection-load-button').disabled, null, { timeout: 5000 });
  const cacheAfterFix = await page.evaluate(() => {
    const all = JSON.parse(localStorage.getItem('climate_projection_cache_v1') || '{}');
    return { keys: Object.keys(all), schemas: Object.values(all).map(record => record.schemaVersion) };
  });
  assert.ok(cacheAfterFix.keys.every(key => key.includes('|2|')), 'cache identity includes calculation version 2');
  assert.ok(cacheAfterFix.schemas.every(version => version === 2), 'new summary uses cache schema 2');

  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'])
    .analyze();
  const blocking = (results.violations || []).filter(v => ['serious', 'critical'].includes(v.impact));
  assert.deepEqual(blocking.map(v => v.id), [], `axe findings: ${blocking.map(v => v.id + ': ' + v.nodes.length).join('; ')}`);
  assert.deepEqual(pageErrors, []);
});


test('provenance UI: GEM fallback is shown in the correct model column in both model orders', async t => {
  const { server, port } = await startStaticServer();
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); server.close(); });
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  const requests = [];
  await installRoutes(page, {
    forecastHandler: async (route, requestUrl, start) => {
      const params = requestUrl.searchParams;
      const models = params.get('models');
      requests.push(models);
      if (models === 'gem_global') {
        const data = forecastPayload(start, 'gem_global');
        for (const container of [data.daily, data.daily_units]) {
          for (const key of Object.keys(container)) {
            if (key === 'time') continue;
            if (key.endsWith('_gem_global')) container[key.slice(0, -'_gem_global'.length)] = container[key];
            delete container[key];
          }
        }
        return route.fulfill({ json: data });
      }
      const data = forecastPayload(start, models);
      if (models.includes('gem_regional')) data.daily.temperature_2m_max_gem_regional[1] = null;
      return route.fulfill({ json: data });
    }
  });
  for (const [models, regionalColumn] of [
    ['gem_regional,ecmwf_ifs025', 'a'],
    ['ecmwf_ifs025,gem_regional', 'b']
  ]) {
    requests.length = 0;
    await page.goto(`http://127.0.0.1:${port}${PREFIX}?lat=45.42&lon=-75.69&city=Ottawa&cc=CA&models=${models}&models_v=1&blocks=education`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelectorAll('#forecast-list tr').length === 7, null, { timeout: 15000 });
    const row = page.locator('#forecast-list tr').nth(1);
    const cellA = row.locator('td').nth(1);
    const cellB = row.locator('td').nth(2);
    const target = regionalColumn === 'a' ? cellA : cellB;
    const other = regionalColumn === 'a' ? cellB : cellA;
    await target.waitFor({ state: 'visible' });
    assert.match(await target.textContent(), /GEM Global fallback for max temperature/, `fallback note in ${regionalColumn} column`);
    assert.doesNotMatch(await other.textContent(), /GEM Global fallback/, 'the other model must not inherit GEM provenance');
    assert.equal(requests.length, 2, 'one primary request plus one GEM Global fallback');
    assert.match(await page.textContent('#seven-day-caption'), /provider-derived from ensemble members/);
    const record = await page.evaluate(() => JSON.parse(localStorage.getItem('history_v7') || '[]').find(item => !item.legacy));
    const regional = record.forecasts[regionalColumn === 'a' ? 'modelA' : 'modelB'];
    const otherModel = record.forecasts[regionalColumn === 'a' ? 'modelB' : 'modelA'];
    assert.equal(regional.days[1].provenance.tempMax.actualSourceModelId, 'gem_global');
    assert.equal(regional.days[1].provenance.tempMax.kind, 'fallback');
    assert.equal(otherModel.days[1].provenance.tempMax.actualSourceModelId, otherModel.id);
  }

  await page.click('#language-toggle-btn');
  await page.waitForFunction(() => document.documentElement.lang === 'fr');
  const frenchTarget = page.locator('#forecast-list tr').nth(1).locator('td').nth(2);
  await page.waitForFunction(() => {
    const cell = document.querySelector('#forecast-list tr:nth-child(2) td:nth-child(3)');
    return Boolean(cell && cell.textContent.includes('Source de repli GEM Global pour température maximale'));
  });
  assert.match(await frenchTarget.textContent(), /Source de repli GEM Global pour température maximale/);
  assert.match(await page.textContent('#seven-day-caption'), /Comparaison des modèles sur sept jours/);
  assert.match(await page.textContent('#seven-day-caption'), /données collectées/i);
});

test('cache inspector is a keyboard modal: focus enters, Tab stays inside, Escape and close restore the opener', async t => {
  const { server, port } = await startStaticServer();
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); server.close(); });
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  await installRoutes(page);
  await page.goto(`http://127.0.0.1:${port}${PREFIX}?lat=51.5074&lon=-0.1278&blocks=education`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('#forecast-list tr').length === 7, null, { timeout: 15000 });

  await page.focus('#view-cache-btn');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.getElementById('cache-modal').open === true);
  assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'cache-modal-title');
  assert.equal(await page.locator('#cache-modal').getAttribute('role'), null, 'native dialog supplies the dialog role');

  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => Boolean(document.activeElement.closest('#cache-modal'))), true, `Tab ${i + 1} stayed in the modal`);
  }
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.getElementById('cache-modal').open === false);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'view-cache-btn');

  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.getElementById('cache-modal').open === true);
  await page.click('#close-cache-btn');
  await page.waitForFunction(() => document.getElementById('cache-modal').open === false);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'view-cache-btn');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.getElementById('cache-modal').open === true);
  assert.equal(await page.getAttribute('#cache-modal', 'aria-labelledby'), 'cache-modal-title');
});

test('main language toggle is visible and switches in place without fetching or changing saved history', async t => {
  const { server, port } = await startStaticServer();
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); server.close(); });
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  const requests = [];
  const missingTranslations = [];
  page.on('request', request => {
    try { if (new URL(request.url()).hostname !== '127.0.0.1') requests.push(request.url()); } catch (error) {}
  });
  page.on('console', message => {
    if (message.type() === 'warning' && message.text().includes('Translation missing for key:')) missingTranslations.push(message.text());
  });
  await installRoutes(page);
  await page.goto(`http://127.0.0.1:${port}${PREFIX}?lat=51.5074&lon=-0.1278&blocks=education`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('#forecast-list tr').length === 7, null, { timeout: 15000 });
  const before = await page.evaluate(() => ({
    lang: document.documentElement.lang,
    languageDisplay: getComputedStyle(document.getElementById('language-toggle-btn')).display,
    languageLabel: document.getElementById('language-toggle-btn').getAttribute('aria-label'),
    history: localStorage.getItem('history_v7'),
    verifications: localStorage.getItem('verifications_v7')
  }));
  assert.equal(before.lang, 'en');
  assert.notEqual(before.languageDisplay, 'none');
  assert.match(before.languageLabel, /Switch language to Français/);
  const requestCount = requests.length;

  await page.click('#language-toggle-btn');
  await page.waitForFunction(() => document.documentElement.lang === 'fr', null, { timeout: 5000 });
  const after = await page.evaluate(() => ({
    lang: document.documentElement.lang,
    search: window.location.search,
    languageLabel: document.getElementById('language-toggle-btn').getAttribute('aria-label'),
    unitsLabel: document.querySelector('label[for="unit-system-select"]').textContent,
    source: document.getElementById('location-source').textContent,
    history: localStorage.getItem('history_v7'),
    verifications: localStorage.getItem('verifications_v7'),
    preference: localStorage.getItem('app_language')
  }));
  assert.equal(after.lang, 'fr');
  assert.equal(new URLSearchParams(after.search).get('lang'), 'fr');
  assert.match(after.languageLabel, /Changer la langue en English/);
  assert.equal(after.unitsLabel, 'Unités de mesure');
  assert.match(after.source, /Lieu partagé/);
  await page.waitForFunction(() => document.getElementById('battle-history-section').textContent.includes('Comparaisons de prévisions vérifiées'), null, { timeout: 5000 });
  assert.equal(await page.textContent('#current-desc'), 'Principalement dégagé');
  assert.match(await page.textContent('#rain-model-a'), /Probabilité horaire max\. 20%/);
  assert.match(await page.getAttribute('#rain-model-a', 'title'), /probabilité horaire maximale de précipitations pour ce jour local/i);
  assert.match(await page.textContent('#val-model-a'), /précipitations/);
  const localizedHelpers = await page.evaluate(() => ({
    uncertainty: Calculations.getUncertaintyLabel('high'),
    unknown: Calculations.getUncertaintyLabel('unknown'),
    disagreement: Calculations.getDisagreementTooltip(6, 35, { modelAName: 'A', modelBName: 'B', horizon: I18n.t('table.today') }),
    probability: Calculations.getProbabilityTooltip(30),
    rain: Calculations.formatRain(30),
    wind: Calculations.formatWind(12, 30),
    extreme: Calculations.getExtremeWeatherBadge(41, 25, 20, 60, 0)
  }));
  assert.equal(localizedHelpers.uncertainty, 'grande dispersion entre modèles');
  assert.equal(localizedHelpers.unknown, 'non comparable');
  assert.match(localizedHelpers.disagreement, /A et B diffèrent de 6\.0°C pour aujourd’hui\. C’est une grande dispersion entre deux sorties de modèles/);
  assert.match(localizedHelpers.probability, /30 % est la probabilité horaire maximale de précipitations pour ce jour local/);
  assert.match(localizedHelpers.rain, /Probabilité horaire max\. 30%/);
  assert.match(localizedHelpers.wind, /rafales 30 km\/h/);
  assert.match(localizedHelpers.extreme, /Indicateur de chaleur illustratif/);
  assert.match(localizedHelpers.extreme, /Indicateur de vent illustratif/);
  assert.equal(after.preference, 'fr');
  assert.equal(requests.length, requestCount, 'language switch must not request weather again');
  assert.equal(after.history, before.history);
  assert.equal(after.verifications, before.verifications);
  assert.deepEqual(missingTranslations, []);

  await page.click('#view-cache-btn');
  await page.waitForFunction(() => document.getElementById('cache-modal').open === true);
  assert.equal(await page.textContent('#cache-modal-title'), '📋 Inspecteur du cache');
  assert.match(await page.getAttribute('#close-cache-btn', 'aria-label'), /Fermer l’inspecteur du cache/);
  const cacheText = await page.textContent('#cache-content');
  assert.match(cacheText, /Emplacement actuel/);
  assert.match(cacheText, /Statut de vérification/);
  assert.match(cacheText, /Taille approximative du texte stocké/);
  assert.match(cacheText, /Dernière provenance des prévisions/);
  assert.match(cacheText, /Toutes les clés d’application stockées/);
  assert.match(cacheText, /JSON brut \(emplacement, historique et vérifications\)/);
  assert.match(cacheText, /Votre emplacement enregistré/);
  assert.deepEqual(missingTranslations, []);
  await page.click('#close-cache-btn');
  await page.waitForFunction(() => document.getElementById('cache-modal').open === false);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('#forecast-list tr').length === 7, null, { timeout: 15000 });
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'fr');
  assert.notEqual(await page.evaluate(() => getComputedStyle(document.getElementById('language-toggle-btn')).display), 'none');
});

test('projection language control translates results in place and shares the preference with the main page', async t => {
  const { server, port } = await startStaticServer();
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); server.close(); });
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  const climateRequests = [];
  const missingTranslations = [];
  page.on('request', request => { if (request.url().includes('climate-api.open-meteo.com')) climateRequests.push(request.url()); });
  page.on('console', message => { if (message.type() === 'warning' && message.text().includes('Translation missing for key:')) missingTranslations.push(message.text()); });
  await installRoutes(page, {
    climateHandler: async (route, requestUrl) => {
      const params = requestUrl.searchParams;
      return route.fulfill({ json: climatePayload(params.get('start_date'), params.get('end_date'), params.get('models'), params.get('daily')) });
    }
  });
  const base = `http://127.0.0.1:${port}${PREFIX}`;
  const locationQuery = 'lat=45.42&lon=-75.69&city=Ottawa&cc=CA';
  await page.goto(`${base}projections.html?${locationQuery}&lang=en`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#projection-load-button');
  await page.click('#projection-load-button');
  await page.waitForFunction(() => /median change/.test(document.getElementById('projection-headline').textContent), null, { timeout: 15000 });
  assert.equal(climateRequests.length, 2);

  await page.click('#projection-language');
  await page.waitForFunction(() => document.documentElement.lang === 'fr', null, { timeout: 5000 });
  const after = await page.evaluate(() => ({
    lang: document.documentElement.lang,
    search: location.search,
    preference: localStorage.getItem('app_language'),
    headline: document.getElementById('projection-headline').textContent,
    caption: document.getElementById('projection-table-caption').textContent,
    changed: document.getElementById('projection-change')
  }));
  assert.equal(after.lang, 'fr');
  assert.equal(new URLSearchParams(after.search).get('lang'), 'fr');
  assert.equal(after.preference, 'fr');
  assert.match(after.headline, /changement médian/i);
  assert.match(after.caption, /Changement modélisé/i);
  assert.equal(climateRequests.length, 2, 'language change must not refetch the climate API');
  assert.deepEqual(missingTranslations, []);

  await page.goto(`${base}index.html?${locationQuery}&blocks=education`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('#forecast-list tr').length === 7, null, { timeout: 15000 });
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'fr');
  assert.notEqual(await page.evaluate(() => getComputedStyle(document.getElementById('language-toggle-btn')).display), 'none');
  assert.equal(await page.textContent('label[for="unit-system-select"]'), 'Unités de mesure');
});

test('reset confirmation cancel preserves data and focus; accepting clears app data but keeps preferences', async t => {
  const { server, port } = await startStaticServer();
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); server.close(); });
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  await installRoutes(page);
  await page.goto(`http://127.0.0.1:${port}${PREFIX}?lat=51.5074&lon=-0.1278&blocks=education`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('#forecast-list tr').length === 7, null, { timeout: 15000 });
  await page.evaluate(() => {
    localStorage.setItem('preferred-theme', 'dark');
    localStorage.setItem('app_language', 'en');
  });
  await page.focus('#reset-btn');
  const before = await page.evaluate(() => ({
    history: localStorage.getItem('history_v7'),
    location: localStorage.getItem('user_loc_v6'),
    search: location.search
  }));
  let dialogType = null;
  page.once('dialog', async dialog => {
    dialogType = dialog.type();
    await dialog.dismiss();
  });
  await page.click('#reset-btn');
  await page.waitForTimeout(150);
  assert.equal(dialogType, 'confirm');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'reset-btn');
  const afterCancel = await page.evaluate(() => ({
    history: localStorage.getItem('history_v7'),
    location: localStorage.getItem('user_loc_v6'),
    search: location.search
  }));
  assert.deepEqual(afterCancel, before);

  page.once('dialog', async dialog => { await dialog.accept(); });
  await page.click('#reset-btn');
  await page.waitForLoadState('domcontentloaded');
  const afterReset = await page.evaluate(() => ({
    history: localStorage.getItem('history_v7'),
    location: localStorage.getItem('user_loc_v6'),
    search: location.search,
    theme: localStorage.getItem('preferred-theme'),
    language: localStorage.getItem('app_language')
  }));
  assert.equal(JSON.parse(afterReset.history || '[]').length, 0);
  assert.equal(afterReset.location, null);
  assert.equal(new URLSearchParams(afterReset.search).has('lat'), false);
  assert.equal(afterReset.theme, 'dark');
  assert.equal(afterReset.language, 'en');
});

test('skip link reaches the forecast and learning-module choices preserve the current URL state', async t => {
  const { server, port } = await startStaticServer();
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); server.close(); });
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  const forecastRequests = [];
  page.on('request', request => {
    try {
      const url = new URL(request.url());
      if (url.hostname === 'api.open-meteo.com' && url.pathname.includes('/v1/forecast') && url.searchParams.has('daily')) forecastRequests.push(url.href);
    } catch (error) {}
  });
  await installRoutes(page);
  const base = `http://127.0.0.1:${port}${PREFIX}`;
  await page.goto(`${base}?lat=51.5074&lon=-0.1278&city=London&cc=GB&lang=fr&blocks=education`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('#forecast-list tr').length === 7, null, { timeout: 15000 });
  await page.waitForFunction(() => document.querySelectorAll('#learning-module-list a').length === 8);

  const links = await page.$$eval('#learning-module-list a', anchors => anchors.map(anchor => ({
    text: anchor.textContent,
    href: anchor.getAttribute('href'),
    current: anchor.getAttribute('aria-current')
  })));
  assert.equal(links.length, 8);
  const expectedIds = ['education', 'stripes', 'carbon', 'carbon-live', 'warming', 'emissions', 'rss', 'cat'];
  const liveParams = new URLSearchParams(await page.evaluate(() => location.search));
  expectedIds.forEach((id, index) => {
    const href = new URL(links[index].href, `${base}/`);
    assert.equal(href.searchParams.get('blocks'), id);
    for (const key of ['lat', 'lon', 'city', 'cc', 'lang']) {
      assert.equal(href.searchParams.get(key), liveParams.get(key), `${key} preserved for ${id}`);
    }
  });
  assert.equal(liveParams.get('lang'), 'fr');
  assert.equal(links.filter(link => link.current === 'true').length, 1);
  assert.equal(links[0].current, 'true');
  assert.match(links[0].text, /probabilité/i);

  await page.waitForSelector('#education-section #lesson-title');
  const forecastRequestsBeforeSwitch = forecastRequests.length;
  const historyLengthBeforeSwitch = await page.evaluate(() => history.length);
  await page.evaluate(() => { window.__inPlaceSwitchMarker = 'preserved'; });
  await page.click('#learning-module-list a[data-learning-block="warming"]');
  await page.waitForFunction(() => new URLSearchParams(location.search).get('blocks') === 'warming' && Boolean(document.querySelector('#warming-section #warming-summary')));
  assert.equal(forecastRequests.length, forecastRequestsBeforeSwitch, 'in-place block switch must not refetch the forecast');
  assert.equal(await page.evaluate(() => window.__inPlaceSwitchMarker), 'preserved');
  assert.equal(await page.evaluate(() => history.length), historyLengthBeforeSwitch);
  assert.equal(await page.locator('#education-section').count(), 0);
  assert.equal(await page.locator('#learning-module-list a[aria-current="true"]').count(), 1);
  assert.equal(await page.locator('#learning-module-list a[data-learning-block="warming"]').getAttribute('aria-current'), 'true');

  await page.goto(`${base}?lat=51.5074&lon=-0.1278&lang=en&blocks=not-a-real-module`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('#forecast-list tr').length === 7, null, { timeout: 15000 });
  await page.waitForFunction(() => document.querySelectorAll('#learning-module-list a').length === 8);
  assert.equal(await page.textContent('#learning-module-status'), 'That learning module is not available. Choose one from the list.');
  assert.equal(await page.locator('#learning-module-list a[aria-current="true"]').count(), 0);
  assert.equal(await page.locator('#education-section, #stripes-section, #carbon-section, #warming-section, #emissions-section, #rss-section, #cat-section').count(), 0);

  await page.goto(`${base}?lat=51.5074&lon=-0.1278&lang=en&blocks=education`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('#forecast-list tr').length === 7, null, { timeout: 15000 });
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.className), 'skip-link');
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Skip to forecast');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.activeElement.id === 'todays-forecast');
  assert.equal(await page.evaluate(() => location.hash), '#todays-forecast');
});

test('forecast-first order: current conditions and forecast precede verification and the relocated settings', async t => {
  const { server, port } = await startStaticServer();
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); server.close(); });
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  await installRoutes(page);
  await page.goto(`http://127.0.0.1:${port}${PREFIX}?lat=51.5074&lon=-0.1278&blocks=education`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('#forecast-list tr').length === 7, null, { timeout: 15000 });

  const order = await page.evaluate(() => {
    const element = id => document.getElementById(id);
    const follows = (first, second) => Boolean(element(first).compareDocumentPosition(element(second)) & Node.DOCUMENT_POSITION_FOLLOWING);
    return {
      currentBeforeToday: follows('current-conditions', 'todays-forecast'),
      todayBeforeSeven: follows('todays-forecast', 'seven-day'),
      sevenBeforeSettings: follows('seven-day', 'forecast-settings'),
      settingsBeforeVerification: follows('forecast-settings', 'scoreboard-section'),
      searchBeforeForecast: follows('city-search-input', 'todays-forecast'),
      heading: element('forecast-settings-title').textContent,
      labelledBy: element('forecast-settings').getAttribute('aria-labelledby'),
      unitVisible: element('unit-system-select').getClientRects().length > 0,
      modelsVisible: element('model-a-select').getClientRects().length > 0 && element('model-b-select').getClientRects().length > 0
    };
  });
  assert.equal(order.currentBeforeToday, true);
  assert.equal(order.todayBeforeSeven, true);
  assert.equal(order.sevenBeforeSettings, true);
  assert.equal(order.settingsBeforeVerification, true);
  assert.equal(order.searchBeforeForecast, true);
  assert.equal(order.heading, 'Forecast settings');
  assert.equal(order.labelledBy, 'forecast-settings-title');
  assert.equal(order.unitVisible, true);
  assert.equal(order.modelsVisible, true);
});

test('320px reflow and text-spacing override stay in the viewport with a labelled table scroll region', async t => {
  const { server, port } = await startStaticServer();
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); server.close(); });
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  await installRoutes(page);
  await page.goto(`http://127.0.0.1:${port}${PREFIX}?lat=51.5074&lon=-0.1278&blocks=education`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('#forecast-list tr').length === 7, null, { timeout: 15000 });
  await page.waitForSelector('#education-section #lesson-title');
  await page.setViewportSize({ width: 320, height: 720 });
  await page.waitForTimeout(200);
  const info = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const offenders = Array.from(document.querySelectorAll('body *')).filter(element => {
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.right > width + 1 && getComputedStyle(element).position !== 'fixed';
    }).slice(0, 20).map(element => ({ tag: element.tagName, id: element.id, className: String(element.className).slice(0, 80), text: (element.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80), right: Math.round(element.getBoundingClientRect().right), width: Math.round(element.getBoundingClientRect().width) }));
    return { width, scrollWidth: document.documentElement.scrollWidth, bodyScrollWidth: document.body.scrollWidth, offenders };
  });
  assert.ok(info.scrollWidth <= info.width, `document overflow at 320px: ${JSON.stringify(info)}`);

  await page.addStyleTag({ content: '*, *::before, *::after { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }' });
  await page.waitForTimeout(100);
  const spacing = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
    offenders: Array.from(document.querySelectorAll('body *')).filter(element => {
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.right > document.documentElement.clientWidth + 1 && getComputedStyle(element).position !== 'fixed';
    }).slice(0, 20).map(element => ({ tag: element.tagName, id: element.id, className: String(element.className).slice(0, 80), text: (element.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80), right: Math.round(element.getBoundingClientRect().right), width: Math.round(element.getBoundingClientRect().width) }))
  }));
  assert.ok(spacing.scrollWidth <= spacing.width, `text-spacing overflow at 320px: ${JSON.stringify(spacing)}`);
  const scrollRegion = await page.locator('.table-scroll').evaluate(element => ({
    role: element.getAttribute('role'),
    tabindex: element.getAttribute('tabindex'),
    labelledby: element.getAttribute('aria-labelledby'),
    clientWidth: element.clientWidth,
    scrollWidth: element.scrollWidth
  }));
  assert.equal(scrollRegion.role, 'region');
  assert.equal(scrollRegion.tabindex, '0');
  assert.equal(scrollRegion.labelledby, 'seven-day-caption');
  assert.ok(scrollRegion.scrollWidth > scrollRegion.clientWidth, 'the table scroll region must contain the wider table at 320px');
});

test('service worker update fails without a prompt when a core asset is missing, then recovers on retry', async t => {
  const releaseRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'risky-weather-sw-failure-'));
  t.after(() => fs.rm(releaseRoot, { recursive: true, force: true }));
  await fs.cp(ROOT, releaseRoot, {
    recursive: true,
    filter: source => !source.includes(`${path.sep}node_modules`) && !source.includes(`${path.sep}.git`)
  });
  const uiFile = path.join(releaseRoot, 'modules', 'ui.js');
  const uiSource = await fs.readFile(uiFile, 'utf8');
  const workerFile = path.join(releaseRoot, 'service-worker.js');
  const { server, port } = await startStaticServer(releaseRoot);
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); server.close(); });
  const context = await browser.newContext();
  const page = await context.newPage();
  await installRoutes(page);
  const url = `http://127.0.0.1:${port}${PREFIX}?lat=51.5074&lon=-0.1278&blocks=education`;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('#forecast-list tr').length === 7, null, { timeout: 15000 });
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    for (let i = 0; i < 100 && !navigator.serviceWorker.controller; i++) await new Promise(resolve => setTimeout(resolve, 100));
  });

  await fs.rm(uiFile);
  const worker = await fs.readFile(workerFile, 'utf8');
  await fs.writeFile(workerFile, worker.replace(/'v5'/, "'v6'"));
  const failedState = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    return new Promise(resolve => {
      let done = false;
      const finish = value => { if (!done) { done = true; resolve(value); } };
      registration.addEventListener('updatefound', () => {
        const installing = registration.installing;
        if (!installing) return finish('no-worker');
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' || installing.state === 'redundant') finish(installing.state);
        });
      });
      registration.update().catch(() => finish('update-error'));
      setTimeout(() => finish('timeout'), 10000);
    });
  });
  assert.equal(failedState, 'redundant');
  assert.equal(await page.locator('#update-notice').isVisible(), false, 'a failed install must not claim a ready update');

  await fs.writeFile(uiFile, uiSource);
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    await registration.update();
  });
  await page.waitForFunction(() => !document.getElementById('update-notice').hidden, null, { timeout: 15000 });
  await page.click('#update-reload-btn');
  await page.waitForFunction(() => document.getElementById('update-notice').hidden && document.querySelectorAll('#forecast-list tr').length === 7, null, { timeout: 15000 });
  const cachesAfterRecovery = await page.evaluate(() => caches.keys());
  assert.ok(cachesAfterRecovery.some(name => name.endsWith('v6')));
  assert.equal(cachesAfterRecovery.some(name => name.endsWith('v5')), false);
});





test('projection selection changes cancel in-flight work, restore controls and never render or cache stale results', async t => {
  const { server, port } = await startStaticServer();
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); server.close(); });
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  let hold = true;
  const held = [];
  const requests = [];
  const waitFor = async (predicate, message) => {
    const start = Date.now();
    while (!(await predicate())) {
      if (Date.now() - start > 8000) throw new Error(`timed out waiting for ${message}`);
      await new Promise(resolve => setTimeout(resolve, 20));
    }
  };
  await installRoutes(page, {
    climateHandler: (route, requestUrl) => {
      requests.push(requestUrl.toString());
      const params = requestUrl.searchParams;
      const payload = climatePayload(params.get('start_date'), params.get('end_date'), params.get('models'), params.get('daily'));
      if (!hold) return route.fulfill({ json: payload });
      return new Promise(resolve => held.push({
        url: requestUrl.toString(),
        async release() { try { await route.fulfill({ json: payload }); } catch (error) {} resolve(); }
      }));
    }
  });
  await page.goto(`http://127.0.0.1:${port}${PREFIX}projections.html?lat=51.5074&lon=-0.1278&city=London&cc=GB`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#projection-load-button');
  assert.equal(requests.length, 0);

  const controlState = () => page.evaluate(() => ({
    disabled: document.getElementById('projection-load-button').disabled,
    busy: document.getElementById('projection-main').getAttribute('aria-busy'),
    resultsHidden: document.getElementById('projection-results').hidden,
    status: document.getElementById('projection-status').textContent,
    cacheKeys: Object.keys(JSON.parse(localStorage.getItem('climate_projection_cache_v1') || '{}')).length
  }));

  await page.click('#projection-load-button');
  await waitFor(() => held.length === 1, 'first held baseline request');
  await page.selectOption('#projection-metric', 'precipitationTotal');
  let controls = await controlState();
  assert.equal(controls.disabled, false, 'metric change restores the load button');
  assert.equal(controls.busy, null, 'metric change clears aria-busy');
  assert.equal(controls.resultsHidden, true);
  const requestsBeforeRelease = requests.length;
  await held[0].release();
  await page.waitForTimeout(250);
  assert.equal(requests.length, requestsBeforeRelease, 'cancelled baseline must not start its future request');
  controls = await controlState();
  assert.equal(controls.resultsHidden, true, 'cancelled result must not render');
  assert.equal(controls.cacheKeys, 0, 'cancelled result must not write cache');
  held.length = 0;

  hold = false;
  await page.click('#projection-load-button');
  await page.waitForFunction(() => /median change/.test(document.getElementById('projection-headline').textContent), null, { timeout: 15000 });
  assert.equal(await page.locator('#projection-table-body tr').count(), 3);

  hold = true;
  await page.selectOption('#projection-metric', 'hotDays');
  await page.click('#projection-load-button');
  await waitFor(() => held.length === 1, 'held request before location change');
  await page.click('#projection-example-button');
  controls = await controlState();
  assert.equal(controls.disabled, false, 'location change restores the load button');
  assert.equal(controls.busy, null, 'location change clears aria-busy');
  assert.equal(controls.resultsHidden, true);
  await held[0].release();
  await page.waitForTimeout(250);
  controls = await controlState();
  assert.equal(controls.resultsHidden, true, 'old-location result must not render');
  held.length = 0;

  await page.selectOption('#projection-metric', 'warmNights');
  const beforeModelRequest = requests.length;
  await page.click('#projection-load-button');
  await waitFor(() => held.length === 1, 'held baseline before model change');
  await held[0].release();
  await waitFor(() => held.length === 2, 'future request before model change');
  await page.locator('input[name="projection-model"]').first().uncheck();
  controls = await controlState();
  assert.equal(controls.disabled, false, 'model change restores the load button');
  assert.equal(controls.busy, null, 'model change clears aria-busy');
  assert.equal(controls.resultsHidden, true);
  await held[1].release();
  await page.waitForTimeout(250);
  controls = await controlState();
  assert.equal(controls.resultsHidden, true, 'old-model result must not render');
  assert.equal(requests.length, beforeModelRequest + 2, 'no extra request after model invalidation');
});

test('performance baseline: cold root/subpath budgets and explicit education-block delta', async t => {
  const servers = [
    { name: 'subpath', prefix: PREFIX, server: await startStaticServer(ROOT, PREFIX) },
    { name: 'root', prefix: '/', server: await startStaticServer(ROOT, '/') }
  ];
  for (const entry of servers) t.after(() => entry.server.server.close());
  const browser = await launchBrowser();
  t.after(() => browser.close());
  const cold = [];
  const warm = [];
  const optionalEducation = [];

  async function measure(page) {
    await page.waitForFunction(() => document.querySelectorAll('#forecast-list tr').length === 7, null, { timeout: 15000 });
    await page.waitForLoadState('load');
    await page.waitForTimeout(100);
    const forecastReadyMs = await page.evaluate(() => performance.now());
    const lcp = await page.evaluate(() => new Promise(resolve => {
      let last = null;
      const started = performance.now();
      const observer = new PerformanceObserver(list => {
        for (const item of list.getEntries()) last = item.startTime;
      });
      observer.observe({ type: 'largest-contentful-paint', buffered: true });
      const timer = setInterval(() => {
        if ((last !== null && performance.now() - started >= 200) || performance.now() - started >= 3000) {
          clearInterval(timer);
          observer.disconnect();
          resolve(last);
        }
      }, 50);
    }));
    const values = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      const resources = performance.getEntriesByType('resource');
      const entries = [nav, ...resources].filter(Boolean);
      const bytes = kind => entries.filter(e => kind === 'all' || new URL(e.name).pathname.endsWith(kind)).reduce((sum, e) => sum + (e.transferSize || 0), 0);
      return {
        requestCount: entries.length,
        transferBytes: bytes('all'),
        jsBytes: bytes('.js'),
        cssBytes: bytes('.css'),
        forecastReadyMs: performance.now(),
        optionalScripts: resources.filter(e => /modules\/(education|stripes|carbon|carbon_live|warming|emissions|rss|cat)\.js$/.test(new URL(e.name).pathname)).length
      };
    });
    return { ...values, forecastReadyMs, lcp };
  }

  for (const entry of servers) {
    const baseUrl = `http://127.0.0.1:${entry.server.port}${entry.prefix}`;
    for (let i = 0; i < 3; i++) {
      const context = await browser.newContext({ serviceWorkers: 'block' });
      const page = await context.newPage();
      await installRoutes(page);
      await page.goto(`${baseUrl}?lat=51.5074&lon=-0.1278&blocks=no-optional-block`, { waitUntil: 'domcontentloaded' });
      cold.push({ path: entry.name, ...(await measure(page)) });
      await context.close();
    }
    const warmContext = await browser.newContext();
    const warmPage = await warmContext.newPage();
    await installRoutes(warmPage);
    await warmPage.goto(`${baseUrl}?lat=51.5074&lon=-0.1278&blocks=no-optional-block`, { waitUntil: 'domcontentloaded' });
    await warmPage.waitForFunction(() => document.querySelectorAll('#forecast-list tr').length === 7, null, { timeout: 15000 });
    await warmPage.evaluate(async () => {
      await navigator.serviceWorker.ready;
      for (let i = 0; i < 100 && !navigator.serviceWorker.controller; i++) await new Promise(resolve => setTimeout(resolve, 100));
    });
    await warmPage.unroute('**/*');
    await warmContext.setOffline(true);
    for (let i = 0; i < 3; i++) {
      await warmPage.reload({ waitUntil: 'domcontentloaded' });
      const warmMetric = await measure(warmPage);
      assert.equal(await warmPage.evaluate(() => !document.getElementById('data-freshness').hidden), true, 'warm reload should show the stale-data notice');
      warm.push({ path: entry.name, ...warmMetric });
    }
    await warmContext.setOffline(false);
    await warmContext.close();

    const optionalContext = await browser.newContext({ serviceWorkers: 'block' });
    const optionalPage = await optionalContext.newPage();
    await installRoutes(optionalPage);
    await optionalPage.goto(`${baseUrl}?lat=51.5074&lon=-0.1278&blocks=education`, { waitUntil: 'domcontentloaded' });
    await measure(optionalPage);
    await optionalPage.waitForSelector('#education-section #lesson-title');
    optionalEducation.push({ path: entry.name, ...(await measure(optionalPage)) });
    await optionalContext.close();
  }

  const median = values => {
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  };
  const summary = {};
  const warmSummary = {};
  const timing = {};
  const warmTiming = {};
  for (const pathName of ['subpath', 'root']) {
    const rows = cold.filter(row => row.path === pathName);
    summary[pathName] = Object.fromEntries(['requestCount', 'transferBytes', 'jsBytes', 'cssBytes'].map(key => [key, median(rows.map(row => row[key]))]));
    const times = rows.map(row => row.forecastReadyMs);
    const lcps = rows.map(row => row.lcp).filter(value => typeof value === 'number');
    assert.equal(lcps.length, 3, `${pathName}: every cold sample should report LCP`);
    timing[pathName] = { median: median(times), min: Math.min(...times), max: Math.max(...times), lcpMedian: median(lcps), lcpMin: Math.min(...lcps), lcpMax: Math.max(...lcps) };
    assert.ok(timing[pathName].lcpMedian <= 5000, `${pathName}: LCP timing budget`);
    assert.ok(summary[pathName].requestCount <= 26, `${pathName}: primary request budget`);
    assert.ok(summary[pathName].transferBytes <= 700000, `${pathName}: cold transfer budget (median ${summary[pathName].transferBytes})`);
    assert.ok(summary[pathName].jsBytes <= 520000, `${pathName}: JS byte budget`);
    assert.ok(summary[pathName].cssBytes <= 26000, `${pathName}: CSS byte budget`);
    assert.ok(median(rows.map(row => row.forecastReadyMs)) <= 5000, `${pathName}: forecast-ready timing budget`);
    assert.equal(rows.every(row => row.optionalScripts === 0), true, `${pathName}: primary baseline must not load optional scripts`);
    const warmRowsForPath = warm.filter(row => row.path === pathName);
    warmSummary[pathName] = Object.fromEntries(['requestCount', 'transferBytes', 'jsBytes', 'cssBytes'].map(key => [key, median(warmRowsForPath.map(row => row[key]))]));
    assert.equal(warmRowsForPath.length, 3, `${pathName}: three warm samples`);
    assert.equal(warmSummary[pathName].jsBytes, 0, `${pathName}: warm reload should not transfer JS bytes`);
    assert.equal(warmSummary[pathName].cssBytes, 0, `${pathName}: warm reload should not transfer CSS bytes`);
    assert.ok(warmSummary[pathName].transferBytes <= 42000, `${pathName}: warm document timing plus cached HTML semantics`);
    const warmLcps = warmRowsForPath.map(row => row.lcp).filter(value => typeof value === 'number');
    assert.equal(warmLcps.length, 3, `${pathName}: every warm sample should report LCP`);
    warmTiming[pathName] = {
      median: median(warmRowsForPath.map(row => row.forecastReadyMs)),
      min: Math.min(...warmRowsForPath.map(row => row.forecastReadyMs)),
      max: Math.max(...warmRowsForPath.map(row => row.forecastReadyMs)),
      lcpMedian: median(warmLcps), lcpMin: Math.min(...warmLcps), lcpMax: Math.max(...warmLcps)
    };
    assert.ok(warmTiming[pathName].median <= 5000, `${pathName}: warm forecast-ready timing budget`);
    assert.ok(warmTiming[pathName].lcpMedian <= 5000, `${pathName}: warm LCP timing budget`);
  }
  assert.deepEqual(summary.root, summary.subpath, 'root and repository-subpath budgets should match');
  for (const row of optionalEducation) {
    assert.equal(row.optionalScripts, 1, `${row.path}: exactly the explicit education script is loaded`);
    assert.ok(row.requestCount <= 28, `${row.path}: optional education request budget`);
    assert.ok(row.transferBytes <= 710000, `${row.path}: optional education transfer budget`);
  }
  t.diagnostic(`performance baseline ${JSON.stringify({ browser: await browser.version(), cold: summary, warm: warmSummary, timing, warmTiming, optionalEducation })}`);
});

