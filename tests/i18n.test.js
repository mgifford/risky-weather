'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createSandbox } = require('./helpers/load-module');

function setup() {
  const sandbox = createSandbox({ withLocalStorage: true });
  sandbox.load('modules/i18n.js');
  return { I18n: sandbox.get('I18n'), sandbox };
}

test('en and fr dictionaries have identical keys and every static data-i18n key exists', () => {
  const { I18n } = setup();
  I18n.setLanguage('en');
  const en = Object.keys(I18n.getAll()).sort();
  I18n.setLanguage('fr');
  const fr = Object.keys(I18n.getAll()).sort();
  assert.deepEqual(fr, en);
  const html = ['index.html', 'projections.html'].map(file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8')).join('\n');
  const used = new Set([...html.matchAll(/data-i18n(?:-placeholder|-aria-label|-title)?="([^"]+)"/g)].map(match => match[1]));
  const missing = [...used].filter(key => !en.includes(key));
  assert.deepEqual(missing, []);
  I18n.setLanguage('en');
  assert.notEqual(I18n.t('ui.moreDetails'), 'ui.moreDetails');
});

test('setLanguage still changes language for this visit when local storage throws', () => {
  const { I18n, sandbox } = setup();
  sandbox.localStorage.setItem = () => { throw new Error('storage blocked'); };
  sandbox.localStorage.getItem = () => { throw new Error('storage blocked'); };
  assert.doesNotThrow(() => I18n.setLanguage('fr'));
  assert.equal(I18n.getCurrentLanguage(), 'fr');
});
