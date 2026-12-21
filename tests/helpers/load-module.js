/**
 * Loads a browser-style IIFE module (const X = (() => {...})()) into a Node
 * vm context. No dependencies, no jsdom.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..', '..');

function createFakeLocalStorage() {
  const map = new Map();
  return {
    _map: map,
    getItem(key) { return map.has(key) ? map.get(key) : null; },
    setItem(key, value) { map.set(String(key), String(value)); },
    removeItem(key) { map.delete(String(key)); },
    clear() { map.clear(); },
    key(index) { return Array.from(map.keys())[index] ?? null; },
    get length() { return map.size; }
  };
}

/**
 * @param {object} [options]
 * @param {object} [options.globals] additional context values
 * @param {boolean} [options.withLocalStorage] add a fake localStorage
 * @param {string[]} [options.scripts] module files to load, in order
 */
function createSandbox(options = {}) {
  const context = {
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    AbortController: globalThis.AbortController,
    AbortSignal: globalThis.AbortSignal,
    URLSearchParams,
    URL,
    Intl,
    Date,
    JSON,
    Math,
    Number,
    String,
    Array,
    Object,
    Set,
    Map,
    Promise,
    structuredClone: typeof structuredClone === 'function' ? structuredClone : undefined,
    ...(options.globals || {})
  };
  if (options.withLocalStorage) context.localStorage = createFakeLocalStorage();
  const vmContext = vm.createContext(context);
  return {
    context: vmContext,
    localStorage: context.localStorage,
    load(relativePath) {
      const absolute = path.join(ROOT, relativePath);
      const code = fs.readFileSync(absolute, 'utf8');
      vm.runInContext(code, vmContext, { filename: relativePath });
    },
    get(expression) {
      return vm.runInContext(expression, vmContext);
    }
  };
}

module.exports = { createSandbox, createFakeLocalStorage, ROOT };
