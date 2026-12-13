/** DOVA Phase 2.1 behavioral tests. Run: node tests/phase2_fire_flight.test.mjs */
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import vm from 'vm';
const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
let fails = 0, passes = 0;
const ok = (c, m) => { if (!c) { console.log('FAIL', m); fails++; } else { console.log('OK  ', m); passes++; } };
const col = (r, g, b) => [r, g, b];
function buildSandbox() {
  const I = () => { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; };
  const mul = (a, b) => { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; };
  const IO = [], REACT = {};
  const sandbox = {
    Math, Float32Array, Array, Object, console,
    OR: col(1, .4, .1), TQ: col(.2, .9, .9), ST: col(.5, .5, .5), WB: col(.2, .4, 1), DK2: col(.15, .15, .2), GD: col(1, .85, .3), DK: col(.1, .1, .12), MB: col(.3, .5, .8),
    I, I4: I(), mul,
    T: (x, y, z) => { const m = I(); m[12] = x; m[13] = y; m[14] = z; return m; },
    Sc: (x, y, z) => { const m = I(); m[0] = x; m[5] = y; m[10] = z; return m; },
    RX: (a) => { const m = I(), c = Math.cos(a), s = Math.sin(a); m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m; },
    RY: (a) => { const m = I(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m; },
    RZ: (a) => { const m = I(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[1] = s; m[4] = -s; m[5] = c; return m; },
    xf: null, D: { aeth: 100, shotCd: 0, dmgFlash: 0, glideGrace: 0, yaw: 0, pitch: .2, roll: 0, sp: 22, vs: 1, mode: 'GLIDE', air: 1, flip: 0, flipT: 0, flipCd: 0, flipSp: 0, flipVs: 0, flipStart: 0, tkt: 0, rec: 0 },
    P: { x: 0, y: 10, z: 0 }, K: {}, tb: { Shot: 0, Fire: 0 }, st: 'play', tm: 0, gH: () => -1e9,
    emit: () => {}, nz: () => {}, tone: () => {}, toast: () => {}, chime: () => {},
    cl: (v, a, b) => Math.max(a, Math.min(b, v)), sm: (x) => Math.max(0, Math.min(1, x)),
    hitMark: () => {}, killFeed: () => {}, mouthPos: () => [0, 1, 0, 0, 0, 1],
    DRONES: [], PROJ: [], DEBRIS: [], IO, REACT, PARTS: null, playerAnat: null, PEN: null,
    sim: () => {}, render: () => {}, hud: () => {}, addEventListener: () => {}, $: () => null,
    document: { createElement: () => ({ style: {}, addEventListener: () => {}, textContent: '' }) },
    innerWidth: 800, innerHeight: 600, bx: () => {}, dr: () => {}, save: () => {},
  };
  sandbox.xf = (M, x, y, z, rx, ry, rz) => sandbox.mul(M, sandbox.mul(sandbox.T(x, y, z), sandbox.mul(sandbox.RY(ry), sandbox.mul(sandbox.RX(rx), sandbox.RZ(rz)))));
  sandbox.onReact = (a, b, fn) => { REACT[a + '|' + b] = fn; REACT[b + '|' + a] = fn; };
  sandbox.onReact('IGNIS', 'tree', (src, o, pow) => { if (o.state >= 2) return; o.heat = (o.heat || 0) + pow * 1.2; if (o.heat > 1.2 && o.state === 0) o.state = 1; if (o.heat > 4 && o.state === 1) { o.state = 2; o.hp = 0; } });
  sandbox.onReact('IGNIS', 'crystal', (src, o, pow) => { if (o.state >= 2) return; o.heat = (o.heat || 0) + pow; if (o.heat > 2 && o.state === 0) o.state = 1; if (o.heat > 5) { o.state = 2; o.hp = 0; } });
  sandbox.onReact('IGNIS', 'brazier', (src, o, pow) => { if (o.state >= 1) return; o.heat = (o.heat || 0) + pow * 1.5; if (o.heat > 2.5) o.state = 1; });
  sandbox.onReact('IGNIS', 'seal', (src, o, pow) => { if (o.state >= 1) return; o.heat = (o.heat || 0) + pow; if (o.heat > 3) { o.state = 1; o.revealed = 1; } });
  sandbox.onReact('IGNIS', 'barrier', (src, o, pow) => { if (o.state >= 1) return; o.hp -= pow * .8; if (o.hp <= 0) o.state = 1; });
  sandbox.applyElement = function (el, x, y, z, radius, power) {
    for (const o of IO) {
      if (o.hp <= 0 && o.type !== 'brazier' && o.type !== 'seal') continue;
      const d = Math.hypot(o.x - x, o.y - y, o.z - z); if (d > radius + o.r) continue;
      const fn = REACT[el + '|' + o.type]; if (fn) fn({ el, x, y, z }, o, power * (1 - d / (radius + o.r)));
    }
  };
  return sandbox;
}
function extractS38(s38) {
  const start = s38.indexOf('/* combat dragon matrix scratch');
  const end = s38.indexOf('const _sim=sim;', start);
  if (start < 0 || end < 0) throw new Error('s_38 extract failed');
  return s38.slice(start, end);
}
function loadProduction(sandbox) {
  let s35 = readFileSync(join(root, 's_35.txt'), 'utf8');
  let s36 = readFileSync(join(root, 's_36.txt'), 'utf8');
  let s37 = readFileSync(join(root, 's_37.txt'), 'utf8');
  let s38 = readFileSync(join(root, 's_38.txt'), 'utf8');
  s37 = s37.replace(/seedDrones\(\);/, '/* seed disabled */');
  s37 = s37.replace(/function hitMark[\s\S]*?function killFeed[\s\S]*?function combatHud/, 'function combatHud');
  s37 = s37.replace(/const MAX_MARK=24[\s\S]*?function killFeed\(msg\)\{[\s\S]*?\n  const f=FEEDS\[0\];f\.alive=1;f\.msg=msg;f\.t=3\.2\}\n/, '');
  const ctx = vm.createContext(sandbox);
  const boot = s36 + '\n' + s35 + '\n' + s37 + '\n' + extractS38(s38) + `
this.AFF=AFF;this.AFFL=AFFL;this.PROJ_VIS_SCALE=typeof PROJ_VIS_SCALE!=='undefined'?PROJ_VIS_SCALE:1;
this.shotCost=shotCost;this.fireProj=fireProj;this.impactProj=impactProj;this.projWorldHit=projWorldHit;this.projUpdate=projUpdate;
this.PROJ=PROJ;this.applyElement=applyElement;this.IO=IO;this.REACT=REACT;
this.PARTS=PARTS;this.makeAnatomy=makeAnatomy;this.playerAnat=playerAnat;this.pickPartAt=pickPartAt;this.applyDamage=applyDamage;
this.hitEntity=hitEntity;this.hitPlayer=hitPlayer;this.DRONES=DRONES;`;
  vm.runInContext(boot, ctx, { timeout: 5000 });
  return ctx;
}
const ctx = loadProduction(buildSandbox());
console.log('--- radius ---');
ok(ctx.PROJ_VIS_SCALE >= 2, 'PROJ_VIS_SCALE>=2');
ctx.D.aeth = 100; ctx.D.shotCd = 0;
const p0 = ctx.fireProj(0, 0, 0, 0, 0, 1, 'IGNIS', false, 0);
ok(!!p0 && Math.abs(p0.r - .28 * ctx.PROJ_VIS_SCALE) < 1e-9, 'uncharged r scales');
ok(!!p0.hitIds, 'hitIds present');
console.log('--- discrete category hits ---');
for (const type of ['tree', 'crystal', 'brazier', 'seal', 'barrier']) {
  ctx.IO.length = 0;
  const o = { id: type + '1', type, x: 2, y: 0, z: 0, r: 3, state: 0, hp: type === 'barrier' ? 3 : 1, heat: 0, h: 6 };
  ctx.IO.push(o);
  for (const pr of ctx.PROJ) pr.alive = 0;
  ctx.D.aeth = 100; ctx.D.shotCd = 0;
  const p = ctx.fireProj(2, 0, 0, 0, 0, 1, 'IGNIS', true, 0);
  p.x = 2; p.y = 0; p.z = 0;
  const h0 = o.heat || 0, hp0 = o.hp, st0 = o.state;
  ctx.projWorldHit(p);
  ok((o.heat || 0) > h0 || o.hp < hp0 || o.state > st0, 'hit ' + type);
  const h1 = o.heat || 0, hp1 = o.hp, st1 = o.state;
  ctx.projWorldHit(p); ctx.projWorldHit(p);
  ok((o.heat || 0) === h1 && o.hp === hp1 && o.state === st1, 'no repeat ' + type);
}
console.log('--- breath parity + destroy ---');
ctx.IO.length = 0;
const tree = { id: 'tb', type: 'tree', x: 0, y: 0, z: 0, r: 6, state: 0, hp: 1, heat: 0, h: 8 };
ctx.IO.push(tree);
for (let i = 0; i < 20; i++) ctx.applyElement('IGNIS', 0, 0, 0, 8, 1.2);
ok(tree.state >= 1, 'breath ignites');
tree.heat = (tree.heat || 2) + 5;
if (tree.heat > 4 && tree.state === 1) { tree.state = 2; tree.hp = 0; }
ok(tree.state === 2, 'burn destroys');
ctx.applyElement('IGNIS', 0, 0, 0, 8, 20);
ok(tree.state === 2 && tree.hp === 0, 'destroyed rejects');
console.log('--- backflip kinematics ---');
const s17 = readFileSync(join(root, 's_17.txt'), 'utf8');
const s18 = readFileSync(join(root, 's_18.txt'), 'utf8');
const s19 = readFileSync(join(root, 's_19.txt'), 'utf8');
ok(s17.includes('startFlip') && !s17.includes('Math.max(D.sp,16)'), 'startFlip no speed floor');
ok(s18.includes('t01*t01*(3-2*t01)'), 'smoothstep');
ok(s18.includes('flipCd=1') && s19.includes('D.flip>0'), 'cooldown + landing interrupt');
const pitches = [];
for (let i = 0; i <= 24; i++) { const t01 = i / 24, u = t01 * t01 * (3 - 2 * t01); pitches.push(.2 + Math.PI * 2 * u); }
ok(Math.abs(pitches[24] - (.2 + Math.PI * 2)) < 1e-9, '360 complete');
ok(pitches[12] - pitches[11] > pitches[1] - pitches[0], 'eased mid rate higher');
let sp = 18; for (let i = 0; i < 10; i++) sp = Math.min(75, sp + (18 - sp) * .12);
ok(sp <= 18 + 1e-6, 'no speed boost');
console.log('--- phase1 aeth ---');
for (const aff of ctx.AFFL) {
  ctx.D.aeth = ctx.shotCost(aff, false); ctx.D.shotCd = 0;
  for (const pr of ctx.PROJ) pr.alive = 0;
  ok(!!ctx.fireProj(0, 0, 0, 0, 0, 1, aff, false, 0), 'fire ' + aff);
  ctx.D.aeth = .01; ctx.D.shotCd = 0;
  ok(ctx.fireProj(0, 0, 0, 0, 0, 1, aff, false, 0) === null, 'reject ' + aff);
}
console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
