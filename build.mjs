#!/usr/bin/env node
/**
 * DOVA build — concatenate fragments listed in manifest.json into dist/index.html
 * Usage: node build.mjs
 * Self-contained release: no runtime fetch of fragments required.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = __dirname;

const manifestPath = join(root, 'manifest.json');
if (!existsSync(manifestPath)) {
  console.error('ERROR: manifest.json not found');
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
if (!Array.isArray(manifest.fragments) || !manifest.fragments.length) {
  console.error('ERROR: manifest.fragments empty or missing');
  process.exit(1);
}

const parts = [];
for (const name of manifest.fragments) {
  const p = join(root, name);
  if (!existsSync(p)) {
    console.error('ERROR: missing fragment', name);
    process.exit(1);
  }
  const t = readFileSync(p, 'utf8');
  if (t.length < 20) {
    console.error('ERROR: truncated fragment', name, t.length, 'B');
    process.exit(1);
  }
  parts.push(t);
}

const html = parts.join('');
if (html.length < 20000) {
  console.error('ERROR: assembled payload too small', html.length, 'B');
  process.exit(1);
}
if (!html.includes('function gH') || !html.includes('function initGL') ||
    !html.includes('function frame') || !html.includes('AWAKEN')) {
  console.error('ERROR: assembled payload failed sanity checks');
  process.exit(1);
}

const dist = join(root, 'dist');
mkdirSync(dist, { recursive: true });
const out = join(dist, 'index.html');
writeFileSync(out, html, 'utf8');
console.log('OK  dist/index.html  ' + html.length + ' B  (' + manifest.fragments.length + ' fragments)');
console.log('    version: ' + (manifest.version || 'unknown'));
