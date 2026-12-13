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

function httpGetJson(url, timeoutMs = 1500) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      let b = '';
      res.on('data', (d) => { b += d; });
      res.on('end', () => {
        if (res.statusCode !== 200) {
          reject(new Error('HTTP ' + res.statusCode));
          return;
        }
        try { resolve(JSON.parse(b)); }
        catch (e) { reject(e); }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('timeout')); });
  });
}

async function withChrome(html, fn) {
  const WebSocket = resolveWs();
  const chromeBin = findChrome();
  if (!chromeBin) throw new Error('Chrome/Chromium not found on PATH');
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dova-chrome-'));
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(html);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const httpPort = server.address().port;
  const chromeArgs = ['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking','--disable-default-apps','--disable-extensions','--disable-sync','--no-first-run','--enable-unsafe-swiftshader','--use-gl=angle','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--user-data-dir='+profileDir,'about:blank'];
  let chromeStderr = '';
  const chrome = spawn(chromeBin, chromeArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
  chrome.stderr.on('data', (d) => { chromeStderr += d.toString(); });
  chrome.stdout.on('data', () => {});
  let chromeExit = null;
  chrome.on('exit', (code, signal) => { chromeExit = { code, signal }; });
  const cleanup = () => {
    try { if (!chrome.killed) chrome.kill('SIGKILL'); } catch {}
    try { server.close(); } catch {}
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch {}
  };
  let wsUrl = null;
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (chromeExit) { cleanup(); throw new Error('Chrome exited'); }
    try {
      const portFile = path.join(profileDir, 'DevToolsActivePort');
      if (fs.existsSync(portFile)) {
        const lines = fs.readFileSync(portFile, 'utf8').trim().split('\n');
        const dbgPort = Number(lines[0]);
        if (Number.isFinite(dbgPort) && dbgPort > 0) {
          const ver = await httpGetJson('http://127.0.0.1:' + dbgPort + '/json/version');
          wsUrl = ver.webSocketDebuggerUrl;
          if (wsUrl) break;
        }
      }
    } catch (e) {}
    await sleep(200);
  }
  if (!wsUrl) { cleanup(); throw new Error('CDP unavailable'); }
  let ws;
  try {
    ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('WS timeout')), 5000);
      ws.on('open', () => { clearTimeout(t); resolve(); });
      ws.on('error', (e) => { clearTimeout(t); reject(e); });
    });
  } catch (e) { cleanup(); throw e; }
  let id = 0;
  const pending = new Map();
  const exceptions = [];
  ws.on('message', (raw) => {
    const msg = JSON.parse(raw.toString());
    if (msg.id && pending.has(msg.id)) {
      const { res, rej } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) rej(new Error(JSON.stringify(msg.error)));
      else res(msg.result);
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      exceptions.push(msg.params?.exceptionDetails?.exception?.description || msg.params?.exceptionDetails?.text || 'unknown');
    }
  });
  const send = (method, params = {}) => new Promise((res, rej) => {
    const i = ++id;
    pending.set(i, { res, rej });
    ws.send(JSON.stringify({ id: i, method, params }));
  });
  try {
    const { targetId } = await send('Target.createTarget', { url: 'http://127.0.0.1:' + httpPort + '/' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const session = (method, params = {}) => new Promise((res, rej) => {
      const i = ++id;
      pending.set(i, { res, rej });
      ws.send(JSON.stringify({ id: i, method, sessionId, params }));
    });
    await session('Runtime.enable');
    await session('Page.enable');
    await sleep(3500);
    const evalV = async (expression) =>
      (await session('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
    await fn({ session, evalV, exceptions });
  } finally {
    try { ws.close(); } catch {}
    cleanup();
  }
}

console.log('\n=== Fragment integrity ===');
let html;
try {
  html = assemble();
  record('manifest fragments assemble', html.length > 30000, String(html.length));
  record('starts with DOCTYPE', /^<!DOCTYPE/i.test(html));
  record('has gH', html.includes('function gH'));
  record('has initGL', html.includes('function initGL'));
  record('has frame', html.includes('function frame'));
  record('has AWAKEN', html.includes('AWAKEN'));
  record('has dragon', html.includes('function dragon') || html.includes('dragon='));
  record('has world', html.includes('function world'));
  record('has pause', html.includes('function pause') || html.includes("st='pause'"));
  record('has save', html.includes('dova.v2'));
  record('shader compile checks', html.includes('COMPILE_STATUS') && html.includes('LINK_STATUS'));
  record('context loss handlers', html.includes('webglcontextlost') && html.includes('webglcontextrestored'));
  record('mobile viewport lock', html.includes('user-scalable=no'));
  record('phase2 startFlip', html.includes('function startFlip'));
  record('phase2 projWorldHit', html.includes('projWorldHit'));
  record('phase2 PROJ_VIS_SCALE', html.includes('PROJ_VIS_SCALE'));
} catch (e) {
  record('assemble', false, String(e));
  process.exit(1);
}

console.log('\n=== JavaScript syntax ===');
const script = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));
record('brace balance', script.split('{').length === script.split('}').length);
const tmp = path.join(os.tmpdir(), 'dova-accept-check.js');
fs.writeFileSync(tmp, script);
const chk = spawnSync('node', ['--check', tmp], { encoding: 'utf8' });
record('node --check', chk.status === 0, chk.stderr || '');

console.log('\n=== Browser integration (Chrome + WebGL) ===');
try {
  await withChrome(html, async ({ session, evalV, exceptions }) => {
    const boot = await evalV("({hasGo:!!document.getElementById('go'),go:document.getElementById('go')&&document.getElementById('go').textContent,st:typeof st!=='undefined'?st:null,gl:typeof gl!=='undefined'&&!!gl,gH:typeof gH,err:(document.getElementById('err')||{}).textContent||'',canvas:(()=>{const c=document.querySelector('canvas');return c?[c.width,c.height]:null})(),zoom:document.querySelector('meta[name=viewport]')&&document.querySelector('meta[name=viewport]').content.includes('user-scalable=no'),touch:getComputedStyle(document.documentElement).touchAction})");
    record('title screen AWAKEN', boot.hasGo && boot.go === 'AWAKEN');
    record('state title', boot.st === 'title', String(boot.st));
    record('WebGL context', boot.gl === true);
    record('gH defined', boot.gH === 'function');
    record('canvas sized', !!(boot.canvas && boot.canvas[0] > 0));
    record('no boot err', !boot.err, boot.err);
    record('viewport no-zoom', boot.zoom === true);
    record('touch-action', boot.touch === 'none' || boot.touch === 'manipulation', String(boot.touch));
    await evalV("document.getElementById('go').click()");
    await sleep(5500);
    const play = await evalV("({st:typeof st!=='undefined'?st:null,aw:typeof aw!=='undefined'?aw:null,err:(document.getElementById('err')||{}).textContent||'',frameErr:window.__dovaFrameErr||null,P:typeof P!=='undefined'?{x:P.x,y:P.y,z:P.z}:null,tm:typeof tm!=='undefined'?tm:null})");
    record('AWAKEN → play', play.st === 'play', String(play.st));
    record('awaken duration', play.aw == null || play.aw >= 4.0, String(play.aw));
    record('player position', !!(play.P && Number.isFinite(play.P.y)));
    record('no runtime err', !play.err, play.err);
    record('no frameErr', !play.frameErr);
    record('sim time advanced', play.tm > 1, String(play.tm));
    await evalV('K.Space=1;K.KeyW=1;');
    await sleep(800);
    const moved = await evalV('({y:P.y,sp:D.sp,flap:D.flap})');
    record('keyboard affects state', moved.flap === 1 || moved.sp > 0 || moved.y !== play.P.y, JSON.stringify(moved));
    await evalV('K.Space=0;K.KeyW=0;');
    await evalV('pause()');
    const paused = await evalV("({st,go:document.getElementById('go').textContent})");
    record('pause', paused.st === 'pause' && paused.go === 'RESUME', JSON.stringify(paused));
    await evalV("document.getElementById('go').click()");
    await sleep(400);
    const resumed = await evalV('st');
    record('resume', resumed === 'play', String(resumed));
    const touch = await evalV("({tc:!!document.getElementById('tc'),flip:!!document.getElementById('bFlip'),fire:!!document.getElementById('bFire')})");
    record('touch UI exists', touch.tc === true);
    record('touch FLIP button', touch.flip === true);
    record('touch FIRE button', touch.fire === true);
    const flipProbe = await evalV("(()=>{if(typeof startFlip!=='function')return{ok:false};const wasAir=D.air,wasMode=D.mode,wasFlip=D.flip,wasCd=D.flipCd,wasSp=D.sp,wasPitch=D.pitch;D.air=1;D.mode='GLIDE';D.flip=0;D.flipCd=0;D.sp=22;st='play';startFlip();const started=D.flip===1;const t0=D.flipT;if(typeof sim==='function'){for(let i=0;i<20;i++)sim(0.05)}const advanced=D.flipT>t0||D.flip===0;D.air=wasAir;D.mode=wasMode;D.flip=wasFlip;D.flipCd=wasCd;D.sp=wasSp;D.pitch=wasPitch;return{ok:started,advanced};})()");
    record('startFlip callable in play', flipProbe && flipProbe.ok, JSON.stringify(flipProbe));

    // ===== Phase 3 progression e2e (production path) =====
    const p3apis = await evalV(`({
      grant: typeof grantXP === 'function',
      once: typeof grantXPOnce === 'function',
      open: typeof openProg === 'function',
      close: typeof closeProg === 'function',
      apply: typeof applySkin === 'function',
      equipC: typeof equipColor === 'function',
      equipP: typeof equipPattern === 'function',
      equipF: typeof equipFx === 'function',
      progBtn: !!document.getElementById('progBtn')
    })`);
    record('phase3 APIs present', p3apis.grant && p3apis.once && p3apis.open && p3apis.apply && p3apis.equipC && p3apis.progBtn, JSON.stringify(p3apis));

    await evalV(`st='title';const ui=document.getElementById('ui');if(ui)ui.classList.remove('hide');`);
    const opened = await evalV(`(() => {
      const btn = document.getElementById('progBtn');
      if (!btn) return { ok: false, reason: 'no progBtn' };
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
      const p = document.getElementById('prog');
      const body = document.getElementById('progBody');
      return {
        ok: !!(p && p.style.display === 'block'),
        hasLevel: !!(body && /Level/.test(body.innerHTML)),
        hasXP: !!(body && /XP/.test(body.innerHTML)),
        locked: !!(body && body.querySelector('button[disabled]')),
        touchAction: p ? getComputedStyle(p).touchAction : ''
      };
    })()`);
    record('open PROGRESS via click', opened.ok && opened.hasLevel && opened.hasXP, JSON.stringify(opened));
    record('PROGRESS lists locked items', opened.locked === true, JSON.stringify(opened));
    record('PROGRESS touch-action pan', !opened.touchAction || opened.touchAction.includes('pan') || opened.touchAction === 'auto', String(opened.touchAction));

    const lockedEq = await evalV(`(() => {
      const before = JSON.stringify(G.skin || {});
      return {
        color: equipColor('umbral'),
        pattern: equipPattern('stripe'),
        fx: equipFx('trail'),
        skin: G.skin,
        before
      };
    })()`);
    record('locked items unequippable', lockedEq.color === false && lockedEq.pattern === false && lockedEq.fx === false, JSON.stringify(lockedEq));

    const equipped = await evalV(`(() => {
      grantXP(5000, 'e2e');
      tryUnlocks();
      renderProgUI();
      const body = document.getElementById('progBody');
      const clickData = (sel) => {
        const b = body && body.querySelector(sel);
        if (!b || b.disabled) return false;
        b.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
        return true;
      };
      const c = clickData('button[data-eq-color="umbral"]');
      const p = clickData('button[data-eq-pat="stripe"]');
      const f = clickData('button[data-eq-fx="trail"]');
      return {
        c, p, f,
        skin: Object.assign({}, G.skin || {}),
        dPat: D.skinPat,
        dFx: D.skinFx,
        xp: G.xp | 0,
        level: G.level | 0,
        marks: ((body && body.innerHTML.match(/✓/g)) || []).length
      };
    })()`);
    record('equip color/pattern/fx via UI click', !!(equipped.c && equipped.p && equipped.f && equipped.skin.color === 'umbral' && equipped.skin.pattern === 'stripe' && equipped.skin.fx === 'trail'), JSON.stringify(equipped));
    record('skin applied to D', equipped.dPat === 'stripe' && equipped.dFx === 'trail', JSON.stringify({ dPat: equipped.dPat, dFx: equipped.dFx }));
    record('panel marks equipped', equipped.marks >= 3, String(equipped.marks));

    const reopen = await evalV(`(() => {
      const closeBtn = document.getElementById('progClose');
      if (closeBtn) closeBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
      const p1 = document.getElementById('prog');
      const closed = !p1 || p1.style.display === 'none' || p1.classList.contains('hide');
      const ui = document.getElementById('ui');
      const uiVisible = !!(ui && !ui.classList.contains('hide'));
      const btn = document.getElementById('progBtn');
      if (btn) btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
      const body = document.getElementById('progBody');
      const html = body ? body.innerHTML : '';
      if (closeBtn) closeBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
      return {
        closed, uiVisible,
        color: G.skin && G.skin.color,
        pattern: G.skin && G.skin.pattern,
        fx: G.skin && G.skin.fx,
        marks: (html.match(/✓/g) || []).length
      };
    })()`);
    record('close/reopen keeps selection', reopen.closed && reopen.uiVisible && reopen.color === 'umbral' && reopen.pattern === 'stripe' && reopen.fx === 'trail' && reopen.marks >= 3, JSON.stringify(reopen));

    // One-time XP event before save — must persist across real page reload
    const preFarm = await evalV(`(() => {
      const before = G.xp | 0;
      const ok = typeof grantXPOnce === 'function' ? grantXPOnce('browser_e2e_farm', 25, 'farm') : false;
      const after = G.xp | 0;
      const again = typeof grantXPOnce === 'function' ? grantXPOnce('browser_e2e_farm', 25, 'farm') : true;
      return {
        ok: !!ok,
        again: !!again,
        before,
        after,
        awarded: !!(G.xpAwarded && G.xpAwarded.browser_e2e_farm)
      };
    })()`);
    record('one-time XP awards once', preFarm.ok === true && preFarm.again === false && preFarm.after === preFarm.before + 25 && preFarm.awarded === true, JSON.stringify(preFarm));

    const saved = await evalV(`(() => {
      if (typeof save === 'function') save();
      const raw = localStorage.getItem(typeof SK !== 'undefined' ? SK : 'dova.v2');
      let o = null;
      try { o = JSON.parse(raw); } catch (e) {}
      return {
        has: !!raw,
        v: o && o.v,
        xp: o && o.xp,
        color: o && o.skin && o.skin.color,
        pattern: o && o.skin && o.skin.pattern,
        fx: o && o.skin && o.skin.fx,
        awardedFarm: !!(o && o.xpAwarded && o.xpAwarded.browser_e2e_farm),
        awardedKeys: o && o.xpAwarded ? Object.keys(o.xpAwarded).length : 0
      };
    })()`);
    record('production save written', !!(saved.has && saved.v === 3 && saved.color === 'umbral' && saved.xp >= 5025 && saved.awardedFarm), JSON.stringify(saved));

    // True page reload — same origin keeps localStorage (production path)
    await session('Page.reload', { ignoreCache: false });
    await sleep(4000);
    const afterReload = await evalV(`(() => {
      const xpBefore = G.xp | 0;
      // Same event id must be rejected after reload (anti-farm persistence)
      const dup = typeof grantXPOnce === 'function' ? grantXPOnce('browser_e2e_farm', 25, 'farm') : true;
      const xpAfterDup = G.xp | 0;
      // Distinct eligible event must still award
      const fresh = typeof grantXPOnce === 'function' ? grantXPOnce('browser_e2e_fresh', 17, 'fresh') : false;
      const xpAfterFresh = G.xp | 0;
      return {
        st: typeof st !== 'undefined' ? st : null,
        xp: xpBefore,
        level: G.level | 0,
        color: G.skin && G.skin.color,
        pattern: G.skin && G.skin.pattern,
        fx: G.skin && G.skin.fx,
        dPat: D.skinPat,
        dFx: D.skinFx,
        unlockedUmbral: !!(G.unlocked && G.unlocked.color_umbral),
        awardedFarm: !!(G.xpAwarded && G.xpAwarded.browser_e2e_farm),
        dup: !!dup,
        xpAfterDup,
        fresh: !!fresh,
        xpAfterFresh
      };
    })()`);
    record('reload restores XP/level', afterReload.xp >= 5025 && afterReload.level >= 1, JSON.stringify({ xp: afterReload.xp, level: afterReload.level }));
    record('reload restores equipped skin', afterReload.color === 'umbral' && afterReload.pattern === 'stripe' && afterReload.fx === 'trail', JSON.stringify(afterReload));
    record('reload applySkin to D', afterReload.dPat === 'stripe' && afterReload.dFx === 'trail', JSON.stringify({ dPat: afterReload.dPat, dFx: afterReload.dFx }));
    record('anti-farm persists after reload', afterReload.awardedFarm === true && afterReload.dup === false && afterReload.xpAfterDup === afterReload.xp, JSON.stringify({ awardedFarm: afterReload.awardedFarm, dup: afterReload.dup, xp: afterReload.xp, xpAfterDup: afterReload.xpAfterDup }));
    record('distinct event still awards after reload', afterReload.fresh === true && afterReload.xpAfterFresh === afterReload.xp + 17, JSON.stringify({ fresh: afterReload.fresh, xp: afterReload.xp, xpAfterFresh: afterReload.xpAfterFresh }));

    await evalV(`st='title';const ui=document.getElementById('ui');if(ui)ui.classList.remove('hide');`);
    const touchOpen = await evalV(`(() => {
      const ui = document.getElementById('ui');
      if (ui) ui.classList.remove('hide');
      st = 'title';
      const btn = document.getElementById('progBtn');
      if (!btn) return { ok: false, reason: 'no btn' };
      const hasTouchHandler = typeof btn.ontouchend === 'function';
      if (hasTouchHandler) {
        btn.ontouchend({ preventDefault() {}, type: 'touchend' });
      } else {
        btn.dispatchEvent(new Event('touchend', { bubbles: true, cancelable: true }));
      }
      const p = document.getElementById('prog');
      return {
        ok: !!(p && p.style.display === 'block'),
        hasTouchHandler,
        display: p && p.style.display
      };
    })()`);
    record('PROGRESS opens via touchend', touchOpen.ok === true, JSON.stringify(touchOpen));

    record('no uncaught exceptions', exceptions.length === 0, JSON.stringify(exceptions));
  });
} catch (e) {
  record('browser suite ran', false, String(e));
}
console.log(failed ? '\n' + failed + ' FAILED' : '\nAll acceptance checks PASSED');
process.exit(failed ? 1 : 0);
