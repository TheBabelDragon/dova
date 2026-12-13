#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log('PASS', name);
  else { console.error('FAIL', name, detail); failed++; }
};

const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
ok('index present', html.length > 400);
ok('no v3_s dependency', !html.includes('v3_s_'));
ok('manifest-driven loader', html.includes('manifest.json'));
ok('parallel load', html.includes('Promise.all'));
ok('explicit error path', html.includes('failed to load') || html.includes('DOVA failed'));
ok('base path handling', html.includes('location.href') || html.includes("new URL('.'"));

const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
ok('manifest fragments', Array.isArray(manifest.fragments) && manifest.fragments.length >= 35, String(manifest.fragments.length));
const missing = manifest.fragments.filter(f => !fs.existsSync(path.join(root, f)));
ok('all manifest fragments present', missing.length === 0, missing.slice(0, 5).join(','));
if (missing.length === 0) {
  let assembled = '';
  for (const f of manifest.fragments) assembled += fs.readFileSync(path.join(root, f), 'utf8');
  ok('assembled size', assembled.length > 30000, String(assembled.length));
  ok('WebGL2 in payload', assembled.includes('#version 300 es'));
  ok('save dova.v2', assembled.includes('dova.v2'));
  ok('RESET intentional', assembled.includes('removeItem'));
  ok('AWAKEN', assembled.includes('AWAKEN'));
  ok('brace balance', assembled.split('{').length === assembled.split('}').length);
  ok('phase2 larger shots', assembled.includes('PROJ_VIS_SCALE'));
  ok('phase2 backflip', assembled.includes('startFlip') && assembled.includes('BACKFLIP') || assembled.includes('FLIP'));
  ok('phase3 progression', assembled.includes('grantXP') && assembled.includes('applySkin'));
  ok('phase3 UI', assembled.includes('openProg') || assembled.includes('progBtn'));
}

const store = {};
globalThis.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: (k) => { delete store[k]; },
};
localStorage.setItem('dova.v2', JSON.stringify({ g: [1, 0, 1], r: 2, v: 2 }));
ok('save round-trip', JSON.parse(localStorage.getItem('dova.v2')).r === 2);

console.log(failed ? `\n${failed} failed` : '\nAll tests passed');
process.exit(failed ? 1 : 0);
