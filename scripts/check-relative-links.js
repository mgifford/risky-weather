#!/usr/bin/env node
'use strict';

/**
 * Deterministic local link checker for Risky Weather.
 *
 * Checks Markdown links and HTML href/src targets without network access.
 * External URLs are intentionally not fetched here. Local paths are resolved
 * relative to their source file under the repository root, with default
 * index.html directory resolution, exact-case matching, percent-decoding,
 * query/fragment splitting and HTML id / Markdown heading anchor checks.
 */

const fs = require('node:fs');
const path = require('node:path');

function walkFiles(directory, extension) {
  if (!fs.existsSync(directory)) return [];
  const found = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isFile() && entry.name.endsWith(extension)) found.push(absolute);
    else if (entry.isDirectory() && !['node_modules', '.git'].includes(entry.name)) {
      found.push(...walkFiles(absolute, extension));
    }
  }
  return found;
}

function listFiles(root) {
  const markdown = walkFiles(root, '.md');
  const html = walkFiles(root, '.html');
  return { markdown, html };
}

function isExternal(target) {
  return /^(https?:|mailto:|tel:|data:|javascript:|blob:)/i.test(target) || target.startsWith('//');
}

function exactExists(root, absolute) {
  const relative = path.relative(root, absolute);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) return false;
  let current = root;
  for (const part of relative.split(path.sep)) {
    let entries;
    try { entries = fs.readdirSync(current); } catch (error) { return false; }
    if (!entries.includes(part)) return false;
    current = path.join(current, part);
  }
  return fs.existsSync(absolute);
}

function markdownSlug(heading) {
  return heading.trim().toLowerCase()
    .replace(/<[^>]*>/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-');
}

function anchorsFor(absolute) {
  const text = fs.readFileSync(absolute, 'utf8');
  const anchors = new Set();
  for (const match of text.matchAll(/\bid\s*=\s*["']([^"']+)["']/gi)) anchors.add(match[1]);
  if (absolute.toLowerCase().endsWith('.md')) {
    for (const match of text.matchAll(/^#{1,6}\s+(.+?)\s*#*\s*$/gm)) anchors.add(markdownSlug(match[1]));
  }
  return anchors;
}

function checkProject(root) {
  const files = listFiles(root);
  const errors = [];
  const anchors = new Map();
  let linksChecked = 0;

  function report(source, line, target, reason) {
    errors.push(`${path.relative(root, source)}:${line}: ${target} (${reason})`);
  }

  function checkTarget(source, line, rawTarget) {
    let target = rawTarget.trim();
    if (target.startsWith('<') && target.endsWith('>')) target = target.slice(1, -1);
    if (!target || target === '#' || isExternal(target)) return;
    linksChecked += 1;

    if (target.startsWith('/')) {
      report(source, line, target, 'root-relative path is not safe under the GitHub Pages subpath');
      return;
    }

    const hashIndex = target.indexOf('#');
    const fragment = hashIndex >= 0 ? target.slice(hashIndex + 1) : '';
    let pathAndQuery = hashIndex >= 0 ? target.slice(0, hashIndex) : target;
    const queryIndex = pathAndQuery.indexOf('?');
    const rawPath = queryIndex >= 0 ? pathAndQuery.slice(0, queryIndex) : pathAndQuery;

    let decodedPath;
    let decodedFragment = fragment;
    try { decodedPath = decodeURIComponent(rawPath); } catch (error) {
      report(source, line, target, 'malformed percent-encoding in path');
      return;
    }
    try { decodedFragment = decodeURIComponent(fragment); } catch (error) {
      report(source, line, target, 'malformed percent-encoding in fragment');
      return;
    }

    const sourceDirectory = path.dirname(source);
    let resolved = decodedPath ? path.resolve(sourceDirectory, decodedPath) : source;
    if (path.relative(root, resolved).startsWith('..') || path.isAbsolute(path.relative(root, resolved))) {
      report(source, line, target, 'target escapes the repository root');
      return;
    }

    if (!exactExists(root, resolved)) {
      report(source, line, target, 'local path missing or has different letter case');
      return;
    }
    if (fs.statSync(resolved).isDirectory()) {
      resolved = path.join(resolved, 'index.html');
      if (!exactExists(root, resolved)) {
        report(source, line, target, 'directory has no index.html');
        return;
      }
    }

    if (decodedFragment) {
      const key = resolved;
      if (!anchors.has(key)) anchors.set(key, anchorsFor(resolved));
      if (!anchors.get(key).has(decodedFragment)) {
        report(source, line, target, `missing anchor #${decodedFragment}`);
      }
    }
  }

  for (const source of files.markdown) {
    const text = fs.readFileSync(source, 'utf8');
    for (const match of text.matchAll(/\]\(([^)\n]+)\)/g)) {
      let target = match[1].trim();
      target = target.replace(/\s+["'(].*$/, '');
      checkTarget(source, text.slice(0, match.index).split('\n').length, target);
    }
  }

  for (const source of files.html) {
    const text = fs.readFileSync(source, 'utf8');
    for (const match of text.matchAll(/\b(?:href|src)\s*=\s*(["'])(.*?)\1/gi)) {
      checkTarget(source, text.slice(0, match.index).split('\n').length, match[2]);
    }
  }

  return { errors, linksChecked, filesChecked: files.markdown.length + files.html.length };
}

if (require.main === module) {
  const ROOT = path.resolve(__dirname, '..');
  const result = checkProject(ROOT);
  if (result.errors.length) {
    console.error(`Broken local links/anchors (${result.errors.length}):`);
    result.errors.forEach(item => console.error('  ' + item));
    process.exit(1);
  }
  console.log(`Checked ${result.filesChecked} HTML/Markdown files and ${result.linksChecked} local links: paths and anchors resolve.`);
}

module.exports = { checkProject, listFiles, markdownSlug };
