#!/usr/bin/env node
/**
 * DOVA browser acceptance — Chrome CDP + WebGL gameplay checks.
 * Manifest-driven fragment assembly. Requires: google-chrome (or chromium), ws.
 * Run: node tests/browser-acceptance.mjs
 */
import fs from 'fs';
import path from 'path';
import http from 'http';
import os from 'os';
import { spawn, spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
let failed = 0;
function record(name, pass, detail = '') {
  if (pass) console.log('PASS', name, detail || '');
  else { console.error('FAIL', name, detail); failed++; }
}
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function assemble() {
  const man = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  const parts = [];
  for (const name of man.fragments) {
    const p = path.join(root, name);
    if (!fs.existsSync(p)) throw new Error('missing ' + p);
    const t = fs.readFileSync(p, 'utf8');
    if (t.length < 20) throw new Error('short ' + p);
    parts.push(t);
  }
  return parts.join('');
}

function resolveWs() {
  const require = createRequire(path.join(root, 'package.json'));
  try { return require('ws'); } catch {}
  throw new Error('ws package not found — run: npm install ws');
}

function findChrome() {
  for (const bin of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) {
    const r = spawnSync('which', [bin], { encoding: 'utf8' });
    if (r.status === 0 && r.stdout.trim()) return r.stdout.trim();
  }
  return null;
}
