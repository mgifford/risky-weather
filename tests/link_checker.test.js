'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { checkProject, markdownSlug } = require('../scripts/check-relative-links');

function write(root, relative, content = '') {
  const target = path.join(root, relative);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content, 'utf8');
}

function makeFixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'risky-weather-links-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

test('link checker accepts relative HTML and Markdown links, anchors, directories, queries and encoded names', t => {
  const root = makeFixture(t);
  write(root, 'index.html', [
    '<a id="local" href="docs/guide.md#section-one">Guide</a>',
    '<a href="projections.html?lang=fr#projection-main">Projection</a>',
    '<a href="sub/?from=home#start">Directory index</a>',
    '<a href="assets/My%20File.txt">Space</a>',
    '<a href="#local">Same page</a>',
    '<script src="app.js"></script>'
  ].join('\n'));
  write(root, 'projections.html', '<main id="projection-main"><a href="index.html#local">Home</a></main>');
  write(root, 'docs/guide.md', '# Section one\n\n[Back](../index.html#local).\n');
  write(root, 'sub/index.html', '<h1 id="start">Start</h1>');
  write(root, 'assets/My File.txt', 'fixture');
  write(root, 'app.js', '// fixture');
  const result = checkProject(root);
  assert.deepEqual(result.errors, []);
  assert.ok(result.linksChecked >= 6);
});

test('link checker reports missing paths, anchors, wrong case, root-relative targets and missing directory indexes', t => {
  const root = makeFixture(t);
  write(root, 'index.html', [
    '<a id="present" href="missing.html">Missing file</a>',
    '<a href="#absent">Missing anchor</a>',
    '<a href="/style.css">Root-relative</a>',
    '<a href="Docs/guide.md">Wrong case</a>',
    '<a href="docs/guide.md#gone">Missing Markdown heading</a>',
    '<a href="empty/">No index</a>',
    '<a href="../outside.txt">Escapes root</a>'
  ].join('\n'));
  write(root, 'docs/guide.md', '# Section one\n');
  fs.mkdirSync(path.join(root, 'empty'));
  const result = checkProject(root);
  const errors = result.errors.join('\n');
  assert.match(errors, /missing\.html \(local path missing/);
  assert.match(errors, /#absent/);
  assert.match(errors, /root-relative/);
  assert.match(errors, /Docs\/guide\.md/);
  assert.match(errors, /missing anchor #gone/);
  assert.match(errors, /directory has no index\.html/);
  assert.match(errors, /escapes the repository root/);
});

test('Markdown heading slugs ignore leading decorative characters and the repository has no broken local links', () => {
  assert.equal(markdownSlug('🎯 What Each Module Does'), 'what-each-module-does');
  const result = checkProject(path.resolve(__dirname, '..'));
  assert.deepEqual(result.errors, []);
});
