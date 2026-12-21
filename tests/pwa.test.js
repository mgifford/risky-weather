'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

function pngSize(file) {
  const data = fs.readFileSync(file);
  assert.equal(data.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${file} should be a PNG`);
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
}

test('manifest uses subpath-relative start/scope/icons and real PNG sizes', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'site.webmanifest'), 'utf8'));
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.ok(manifest.icons.length >= 2);
  for (const icon of manifest.icons) {
    assert.ok(icon.src.startsWith('./'), `icon must be relative: ${icon.src}`);
    const file = path.join(ROOT, icon.src.replace(/^\.\//, ''));
    const [width, height] = icon.sizes.split('x').map(Number);
    const actual = pngSize(file);
    assert.equal(actual.width, width, `${icon.src} width`);
    assert.equal(actual.height, height, `${icon.src} height`);
  }
});

test('service worker precaches current relative assets and only deletes its own caches', () => {
  const worker = fs.readFileSync(path.join(ROOT, 'service-worker.js'), 'utf8');
  const assets = [...worker.matchAll(/'\.\/([^']*)'/g)].map(match => match[1]);
  assert.ok(assets.includes('modules/location.js'));
  assert.ok(assets.includes('modules/app.js'));
  assert.ok(!assets.includes('script.js'), 'obsolete script.js must not be precached');
  for (const relative of assets) {
    if (!relative) continue;
    assert.ok(fs.existsSync(path.join(ROOT, relative)), `precached asset should exist: ${relative}`);
  }
  assert.match(worker, /CACHE_PREFIX = 'risky-weather-'/);
  assert.match(worker, /key\.startsWith\(CACHE_PREFIX\) && key !== CACHE_NAME/);
  assert.match(worker, /request\.mode === 'navigate'/);
});

test('index.html registers the worker and manifest relatively and has no root-absolute assets', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /serviceWorker\.register\('\.\/service-worker\.js'\)/);
  assert.match(html, /href="\.\/site\.webmanifest"/);
  assert.doesNotMatch(html, /(?:src|href)="\/[^"/]/);
});

test('the connection module no longer makes periodic background probe requests', () => {
  const source = fs.readFileSync(path.join(ROOT, 'modules', 'connection.js'), 'utf8');
  assert.doesNotMatch(source, /setInterval\s*\(/);
  assert.doesNotMatch(source, /api\.open-meteo\.com/);
  assert.match(source, /addEventListener\('offline'/);
});
