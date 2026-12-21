#!/usr/bin/env node
'use strict';

/**
 * Check relative Markdown links in the current docs. No network access and
 * no external dependency. External URLs are intentionally not fetched here.
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const files = [
  'README.md', 'AGENTS.md', 'ACCESSIBILITY.md', 'ARCHITECTURE.md',
  'VERIFICATION_METHODOLOGY.md',
  ...fs.readdirSync(path.join(ROOT, 'docs'))
    .filter(name => name.endsWith('.md'))
    .map(name => path.join('docs', name))
];

const broken = [];
for (const relativeFile of files) {
  const absolute = path.join(ROOT, relativeFile);
  const text = fs.readFileSync(absolute, 'utf8');
  const pattern = /\[[^\]]*\]\(([^)]+)\)/g;
  let match;
  while ((match = pattern.exec(text)) !== null) {
    let target = match[1].trim();
    if (target.startsWith('<') && target.endsWith('>')) target = target.slice(1, -1);
    if (/^(https?:|mailto:|tel:|data:|#)/i.test(target)) continue;
    target = target.split('#')[0];
    if (!target) continue;
    const resolved = path.resolve(path.dirname(absolute), decodeURIComponent(target));
    if (!fs.existsSync(resolved)) {
      broken.push(`${relativeFile} -> ${match[1]}`);
    }
  }
}

if (broken.length) {
  console.error(`Broken relative Markdown links (${broken.length}):`);
  broken.forEach(item => console.error('  ' + item));
  process.exit(1);
}
console.log(`Checked ${files.length} Markdown files: relative links resolve.`);
