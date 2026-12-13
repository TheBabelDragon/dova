#!/usr/bin/env node
/**
 * DOVA build — concatenate fragments from manifest.json → dist/index.html
 * Validates: ordering, existence, naming, document structure, loader markers.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = __dirname;
const fail = (m) => { console.error('ERROR:', m); process.exit(1); };

const manifestPath = join(root, 'manifest.json');
if (!existsSync(manifestPath)) fail('manifest.json not found');
let manifest;
try { manifest = JSON.parse(readFileSync(manifestPath, 'utf8')); }
catch (e) { fail('manifest.json parse: ' + e.message); }
if (!Array.isArray(manifest.fragments) || !manifest.fragments.length)
  fail('manifest.fragments empty or missing');

const nameRe = /^s_\d+\.txt$/;
const seen = new Set();
let prev = -1;
const parts = [];
for (const name of manifest.fragments) {
  if (!nameRe.test(name)) fail('invalid fragment name: ' + name);
  const num = parseInt(name.slice(2), 10);
  if (seen.has(name)) fail('duplicate fragment: ' + name);
  seen.add(name);
  if (num < prev) fail('fragments not in ascending order near ' + name);
  prev = num;
  const p = join(root, name);
  if (!existsSync(p)) fail('missing fragment ' + name);
  const t = readFileSync(p, 'utf8');
  if (t.length < 20) fail('truncated fragment ' + name + ' (' + t.length + ' B)');
  parts.push(t);
}

const html = parts.join('');
if (html.length < 20000) fail('assembled payload too small (' + html.length + ' B)');
if (html.indexOf('<!DOCTYPE') !== 0 && html.indexOf('<!doctype') !== 0)
  fail('assembled payload does not start with DOCTYPE');
if (!html.includes('</html>') && !html.includes('</HTML>'))
  fail('assembled payload missing closing </html>');
for (const m of ['function gH', 'function initGL', 'function frame', 'AWAKEN']) {
  if (!html.includes(m)) fail('payload missing marker: ' + m);
}

const dist = join(root, 'dist');
mkdirSync(dist, { recursive: true });
writeFileSync(join(dist, 'index.html'), html, 'utf8');
console.log('OK  dist/index.html  ' + html.length + ' B  (' + manifest.fragments.length + ' fragments)');
console.log('    version: ' + (manifest.version || 'unknown'));
console.log('    range:   ' + manifest.fragments[0] + ' … ' + manifest.fragments[manifest.fragments.length - 1]);
