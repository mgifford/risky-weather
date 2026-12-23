'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.resolve(__dirname, '..', 'style.css'), 'utf8');

function hexLuminance(hex) {
  const channels = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255)
    .map(value => value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4));
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(a, b) {
  const x = hexLuminance(a);
  const y = hexLuminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

function tokenBlock(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(escaped + '\\s*\\{([^}]*)\\}'));
  assert.ok(match, `missing token block: ${selector}`);
  const tokens = {};
  for (const line of match[1].split('\n')) {
    const declaration = line.match(/^\s*--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/);
    if (declaration) tokens[declaration[1]] = declaration[2];
  }
  return tokens;
}

test('light and dark text tokens meet AA contrast on both surfaces', () => {
  for (const [name, selector] of [['light', ':root'], ['dark', 'html[data-theme="dark"], body.dark-theme']]) {
    const tokens = tokenBlock(selector);
    for (const foreground of ['text', 'subtext', 'highlight', 'accent', 'warning']) {
      for (const background of ['bg', 'card']) {
        const value = contrast(tokens[foreground], tokens[background]);
        assert.ok(value >= 4.5, `${name}: --${foreground} on --${background} is ${value.toFixed(2)}`);
      }
    }
    for (const background of ['bg', 'card']) {
      const value = contrast(tokens['focus-ring'], tokens[background]);
      assert.ok(value >= 3, `${name}: focus ring on --${background} is ${value.toFixed(2)}`);
    }
  }
});

test('control surfaces and borders have usable contrast in both themes', () => {
  for (const [name, selector] of [['light', ':root'], ['dark', 'html[data-theme="dark"], body.dark-theme']]) {
    const tokens = tokenBlock(selector);
    assert.ok(contrast(tokens.text, tokens['control-bg']) >= 4.5, `${name}: control text`);
    for (const background of ['bg', 'card']) {
      assert.ok(contrast(tokens['control-border'], tokens[background]) >= 3, `${name}: control border on ${background}`);
    }
  }
});

test('contrast, reduced motion and forced-colors preference rules are present', () => {
  assert.match(css, /@media\s*\(prefers-contrast:\s*more\)/);
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  assert.match(css, /@media\s*\(forced-colors:\s*active\)/);
  assert.match(css, /--focus-ring:/);
  assert.match(css, /color-scheme:\s*dark/);
});

test('primary action buttons use tested token pairs in both themes and hover', () => {
  for (const [name, selector] of [['light', ':root'], ['dark', 'html[data-theme="dark"], body.dark-theme']]) {
    const tokens = tokenBlock(selector);
    assert.ok(contrast(tokens['action-text'], tokens['action-bg']) >= 4.5, `${name}: action text on action background`);
    assert.ok(contrast(tokens['action-text'], tokens['action-bg-hover']) >= 4.5, `${name}: action text on hover background`);
  }
  assert.match(css, /\.action-btn\s*\{[^}]*background:\s*var\(--action-bg\)/s);
  assert.match(css, /\.btn-history-share\s*\{[^}]*background:\s*var\(--action-bg\)/s);
  assert.match(css, /\.btn-history-share:focus\s*\{[^}]*outline:\s*3px solid var\(--focus-ring\)/s);
});

test('retired dark-mode text and button literals do not return outside token definitions', () => {
  for (const literal of ['#6f86a6', '#6e7f9c', '#808080', '#6680ae', '#d7e6fa', '#b9c9e0', '#3474ff', '#ed3838', '#0c7bb3']) {
    assert.equal(css.toLowerCase().includes(literal), false, `${literal} should use a semantic token`);
  }
});

test('shared border and optional-error tokens replace light-only fallbacks', () => {
  for (const selector of [':root', 'html[data-theme="dark"], body.dark-theme']) {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = css.match(new RegExp(escaped + '\\s*\\{([^}]*)\\}'));
    assert.ok(match, `missing token block: ${selector}`);
    assert.match(match[1], /--border-color:\s*var\(--control-border\);/);
  }
  const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
  const ui = fs.readFileSync(path.resolve(__dirname, '..', 'modules/ui.js'), 'utf8');
  const rss = fs.readFileSync(path.resolve(__dirname, '..', 'modules/rss.js'), 'utf8');
  const app = fs.readFileSync(path.resolve(__dirname, '..', 'modules/app.js'), 'utf8');
  for (const source of [html, ui, rss]) assert.equal(source.includes('#e0e0e0'), false, 'fallback border literal should be gone');
  assert.equal(ui.includes('#eee'), false);
  assert.equal(rss.includes('#edf2f7'), false);
  assert.equal(app.includes('#cc6666'), false);
  assert.ok(ui.includes('1px solid var(--border-color)'));
  assert.ok(rss.includes('1px solid var(--border-color)'));
  assert.ok(app.includes('color: var(--danger)'));
});

test('warning role uses a contrast-tested token instead of literal orange', () => {
  for (const selector of [':root', 'html[data-theme="dark"], body.dark-theme']) {
    const tokens = tokenBlock(selector);
    assert.match(tokens.warning, /^#[0-9a-f]{6}$/i);
    assert.ok(contrast(tokens.warning, tokens.card) >= 4.5, `${selector}: warning on card`);
    assert.ok(contrast(tokens.warning, tokens.bg) >= 4.5, `${selector}: warning on page`);
  }
  assert.equal(css.toLowerCase().includes('#ff9800'), false);
  const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
  const ui = fs.readFileSync(path.resolve(__dirname, '..', 'modules/ui.js'), 'utf8');
  for (const source of [html, ui]) assert.equal(source.toLowerCase().includes('#ff9800'), false);
  assert.equal(html.includes('#b26b00'), false);
  assert.match(css, /border-left-color:\s*var\(--warning\)/);
  assert.match(html, /var\(--warning\)/);
  assert.match(ui, /color: 'var\(--warning\)'/);
});
