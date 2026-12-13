/**
 * DOVA Phase 1 — production-linked combat tests (no browser).
 * Loads actual s_35 / s_36 / s_37 / s_38 matrix helpers into a VM sandbox.
 * Run: node tests/combat_core.test.mjs
 */
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import vm from 'vm';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
let fails = 0, passes = 0;
const ok = (c, m) => { if (!c) { console.log('FAIL', m); fails++; } else { console.log('OK  ', m); passes++; } };

const col = (r, g, b) => [r, g, b];
const marks = [];
const feeds = [];
const emits = { n: 0 };

function buildSandbox() {
  const I = () => { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; };
  const mul = (a, b) => {
    const o = new Float32Array(16);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k];
      o[i * 4 + j] = s;
    }
    return o;
  };
  const sandbox = {
    Math, Float32Array, Array, Object, console,
    OR: col(1, 0.4, 0.1), TQ: col(0.2, 0.9, 0.9), ST: col(0.5, 0.5, 0.5),
    WB: col(0.2, 0.4, 1), DK2: col(0.15, 0.15, 0.2), GD: col(1, 0.85, 0.3),
    DK: col(0.1, 0.1, 0.12), MB: col(0.3, 0.5, 0.8),
    I, I4: I(), mul,
    T: (x, y, z) => { const m = I(); m[12] = x; m[13] = y; m[14] = z; return m; },
    Sc: (x, y, z) => { const m = I(); m[0] = x; m[5] = y; m[10] = z; return m; },
    RX: (a) => { const m = I(), c = Math.cos(a), s = Math.sin(a); m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m; },
    RY: (a) => { const m = I(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m; },
    RZ: (a) => { const m = I(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[1] = s; m[4] = -s; m[5] = c; return m; },
    xf: null,
    D: { aeth: 100, shotCd: 0, dmgFlash: 0, glideGrace: 0, yaw: 0 },
    P: { x: 0, y: 10, z: 0 },
    K: { KeyC: 0, Mouse0: 0, KeyQ: 0 },
    tb: { Shot: 0, Fire: 0 },
    st: 'play', tm: 0,
    gH: () => -1e9,
    emit: () => { emits.n++; },
    nz: () => {}, tone: () => {}, toast: () => {}, chime: () => {},
    cl: (v, a, b) => Math.max(a, Math.min(b, v)),
    hitMark: (x, y, z) => { marks.push({ x, y, z }); },
    killFeed: (msg) => { feeds.push(msg); },
    mouthPos: () => [0, 1, 0, 0, 0, 1],
    DRONES: [], PROJ: [], DEBRIS: [],
    PARTS: null, playerAnat: null, PEN: null,
    sim: () => {}, render: () => {}, hud: () => {},
    addEventListener: () => {},
    $: () => null,
    document: { createElement: () => ({ style: {}, addEventListener: () => {}, textContent: '' }) },
    innerWidth: 800, innerHeight: 600,
  };
  sandbox.xf = (M, x, y, z, rx, ry, rz) =>
    sandbox.mul(M, sandbox.mul(sandbox.T(x, y, z), sandbox.mul(sandbox.RY(ry), sandbox.mul(sandbox.RX(rx), sandbox.RZ(rz)))));
  return sandbox;
}

/** Extract production matrix helpers from s_38 up to and including _cMul (exclude sim/render redefs). */
function extractS38MatrixHelpers(s38) {
  const start = s38.indexOf('/* combat dragon matrix scratch');
  if (start < 0) throw new Error('s_38 matrix scratch block not found');
  const end = s38.indexOf('const _sim=sim;', start);
  if (end < 0) throw new Error('s_38 _sim boundary not found');
  return s38.slice(start, end);
}

function loadProduction(sandbox) {
  let s35 = readFileSync(join(root, 's_35.txt'), 'utf8');
  let s36 = readFileSync(join(root, 's_36.txt'), 'utf8');
  let s37 = readFileSync(join(root, 's_37.txt'), 'utf8');
  let s38 = readFileSync(join(root, 's_38.txt'), 'utf8');
  s37 = s37.replace(/seedDrones\(\);/, '/* seed disabled in tests */');
  s37 = s37.replace(/function hitMark[\s\S]*?function killFeed[\s\S]*?function combatHud/,
    'function combatHud');
  s37 = s37.replace(/const MAX_MARK=24[\s\S]*?function killFeed\(msg\)\{[\s\S]*?\n  const f=FEEDS\[0\];f\.alive=1;f\.msg=msg;f\.t=3\.2\}\n/, '');
  const s38helpers = extractS38MatrixHelpers(s38);
  if (!s38helpers.includes('function _cMul(o,a,b)')) throw new Error('production _cMul not in extract');
  const ctx = vm.createContext(sandbox);
  const boot = s36 + '\n' + s35 + '\n' + s37 + '\n' + s38helpers + `
this.AFF=AFF;this.AFFL=AFFL;this.AFF_CHARGE_COST=AFF_CHARGE_COST;this.AFF_CHARGE_CD=AFF_CHARGE_CD;this.FULL_MASK=FULL_MASK;
this.shotCost=shotCost;this.fireProj=fireProj;this.poolProj=poolProj;this.impactProj=impactProj;this.shotInput=shotInput;
this.PROJ=PROJ;this.MAX_PROJ=MAX_PROJ;
this.PARTS=PARTS;this.makeAnatomy=makeAnatomy;this.playerAnat=playerAnat;
this.pickPartAt=pickPartAt;this.applyDamage=applyDamage;this.detachPart=detachPart;
this.hitEntity=hitEntity;this.hitPlayer=hitPlayer;
this._mulInto=_mulInto;this._cMul=_cMul;this.DRONES=DRONES;
Object.defineProperty(this,'shotHold',{get(){return shotHold},set(v){shotHold=v}});
Object.defineProperty(this,'shotWas',{get(){return shotWas},set(v){shotWas=v}});
Object.defineProperty(this,'shotCh',{get(){return shotCh},set(v){shotCh=v}});
Object.defineProperty(this,'curAff',{get(){return curAff},set(v){curAff=v}});
`;
  vm.runInContext(boot, ctx, { timeout: 5000 });
  return ctx;
}

marks.length = 0; feeds.length = 0; emits.n = 0;
const sb = buildSandbox();
const ctx = loadProduction(sb);

console.log('--- production shotCost / fireProj AETHER ---');
for (const aff of ctx.AFFL) {
  ok(ctx.shotCost(aff, false) === ctx.AFF[aff].cost, `prod shotCost ${aff} uncharged`);
  ok(Math.abs(ctx.shotCost(aff, true) - ctx.AFF[aff].cost * 2.2) < 1e-9, `prod shotCost ${aff} charged`);
  for (const pr of ctx.PROJ) pr.alive = 0;
  ctx.D.aeth = ctx.shotCost(aff, false); ctx.D.shotCd = 0;
  const p1 = ctx.fireProj(0, 0, 0, 0, 0, 1, aff, false, 0);
  ok(!!p1 && p1.alive === 1 && ctx.D.aeth === 0, `prod fire ${aff} exact uncharged`);
  ctx.D.aeth = ctx.shotCost(aff, true) - 0.01; ctx.D.shotCd = 0;
  const p2 = ctx.fireProj(0, 0, 0, 0, 0, 1, aff, true, 0);
  ok(p2 === null && ctx.D.aeth === ctx.shotCost(aff, true) - 0.01, `prod fire ${aff} insufficient charged rejects`);
  ctx.D.aeth = 100; ctx.D.shotCd = 0.2;
  const p3 = ctx.fireProj(0, 0, 0, 0, 0, 1, aff, false, 0);
  ok(p3 === null && ctx.D.aeth === 100, `prod fire ${aff} cooldown rejects`);
}

console.log('--- charged exact AETHER balance (production) ---');
for (const aff of ctx.AFFL) {
  for (const pr of ctx.PROJ) pr.alive = 0;
  const need = ctx.shotCost(aff, true);
  ctx.D.aeth = need; ctx.D.shotCd = 0;
  const p = ctx.fireProj(0, 0, 0, 0, 0, 1, aff, true, 0);
  ok(!!p && p.charged === true && Math.abs(ctx.D.aeth) < 1e-9, `charged exact ${aff} fires aeth→0`);
  ok(ctx.D.shotCd > 0, `charged exact ${aff} starts cooldown`);
}

console.log('--- rejected shots never consume AETHER or start cooldown ---');
for (const aff of ctx.AFFL) {
  for (const ch of [false, true]) {
    const need = ctx.shotCost(aff, ch);
    ctx.D.aeth = need - 0.001; ctx.D.shotCd = 0;
    const p = ctx.fireProj(0, 0, 0, 0, 0, 1, aff, ch, 0);
    ok(p === null && ctx.D.aeth === need - 0.001 && ctx.D.shotCd === 0,
      `reject ${aff} ch=${ch}: no aeth consume, no cooldown`);
  }
}

console.log('--- player pool exhaustion (owner=0) preserves AETHER and cooldown ---');
{
  for (const pr of ctx.PROJ) pr.alive = 0;
  ctx.D.aeth = 1e9; ctx.D.shotCd = 0;
  for (let i = 0; i < 60; i++) {
    ctx.D.shotCd = 0;
    ctx.fireProj(0, 0, 0, 0, 0, 1, 'AERIS', false, 1);
  }
  ok(ctx.PROJ.length <= 48, `pool size capped (${ctx.PROJ.length})`);
  for (const p of ctx.PROJ) p.alive = 1;

  const aeth0 = 50, cd0 = 0;
  ctx.D.aeth = aeth0; ctx.D.shotCd = cd0;
  ok(ctx.fireProj(0, 0, 0, 0, 0, 1, 'IGNIS', false, 0) === null, 'full pool uncharged player shot returns null');
  ok(ctx.D.aeth === aeth0, 'full pool uncharged: AETHER unchanged');
  ok(ctx.D.shotCd === cd0, 'full pool uncharged: shotCd unchanged');

  ctx.D.aeth = aeth0; ctx.D.shotCd = cd0;
  ok(ctx.fireProj(0, 0, 0, 0, 0, 1, 'TERRA', true, 0) === null, 'full pool charged player shot returns null');
  ok(ctx.D.aeth === aeth0, 'full pool charged: AETHER unchanged');
  ok(ctx.D.shotCd === cd0, 'full pool charged: shotCd unchanged');

  ctx.PROJ[0].alive = 0;
  const needU = ctx.shotCost('LUX', false);
  ctx.D.aeth = needU + 10; ctx.D.shotCd = 0;
  const pu = ctx.fireProj(0, 0, 0, 0, 0, 1, 'LUX', false, 0);
  ok(!!pu && pu.charged === false, 'after free slot uncharged player fires');
  ok(Math.abs(ctx.D.aeth - 10) < 1e-9, 'uncharged consumes exact cost');
  ok(ctx.D.shotCd === ctx.AFF.LUX.cd, 'uncharged starts base cooldown');

  ctx.PROJ[1].alive = 0;
  const needC = ctx.shotCost('LUX', true);
  ctx.D.aeth = needC + 5; ctx.D.shotCd = 0;
  const pc = ctx.fireProj(0, 0, 0, 0, 0, 1, 'LUX', true, 0);
  ok(!!pc && pc.charged === true, 'after free slot charged player fires');
  ok(Math.abs(ctx.D.aeth - 5) < 1e-9, 'charged consumes exact cost');
  ok(Math.abs(ctx.D.shotCd - ctx.AFF.LUX.cd * ctx.AFF_CHARGE_CD) < 1e-9, 'charged starts scaled cooldown');
}

console.log('--- drone independence ---');
{
  for (const pr of ctx.PROJ) pr.alive = 0;
  ctx.D.aeth = 40; ctx.D.shotCd = 0;
  const d = ctx.fireProj(1, 2, 3, 0, 0, 1, 'TERRA', true, 1);
  ok(!!d && ctx.D.aeth === 40 && ctx.D.shotCd === 0, 'drone proj does not consume AETHER or start player cooldown');
}

console.log('--- pickPartAt / hitEntity / impactProj ---');
{
  marks.length = 0; feeds.length = 0;
  const ent = { x: 0, y: 0, z: 0, yaw: 0, anat: ctx.makeAnatomy(), rad: 2.4, alive: 1 };
  ok(ctx.pickPartAt(ent, 100, 100, 100) < 0, 'pickPartAt far point is miss');
  const maskBefore = ent.anat.mask;
  ctx.hitEntity(ent, { x: 100, y: 100, z: 100, dmg: 50, vx: 0, vy: 0, vz: 0 });
  ok(marks.length === 0 && feeds.length === 0 && ent.anat.mask === maskBefore, 'hitEntity miss: no mark/feed/damage');
  const hitP = { x: 0, y: 1.1, z: 1.0, dmg: 30, vx: 1, vy: 0, vz: 0 };
  const pid = ctx.pickPartAt(ent, hitP.x, hitP.y, hitP.z);
  ok(pid >= 0, `pickPartAt core region hits part ${pid}`);
  marks.length = 0;
  ctx.hitEntity(ent, hitP);
  ok(marks.length === 1, 'successful hitEntity creates exactly one mark');
  ok(ent.anat.hp[pid] < ctx.PARTS[pid].hp, 'applyDamage reduced HP via hitEntity');
  ent.anat = ctx.makeAnatomy();
  const wingHit = { x: -1.5, y: 0.7, z: 0.9, dmg: 999, vx: 2, vy: 1, vz: 0 };
  const wpid = ctx.pickPartAt(ent, wingHit.x, wingHit.y, wingHit.z);
  ok(wpid === 0 || (wpid >= 0 && ctx.PARTS[wpid].slot === 'wing'), `wing region maps to wing (pid=${wpid})`);
  marks.length = 0;
  if (wpid >= 0) {
    ctx.hitEntity(ent, wingHit);
    ok(!(ent.anat.mask & ctx.PARTS[wpid].bit), 'part severed after lethal hit');
    ok(marks.length === 1, 'sever hit still single marker');
  }
  marks.length = 0; emits.n = 0;
  const ip = { alive: 1, charged: 0, x: 1, y: 2, z: 3, r: 0.3, col: ctx.OR, owner: 0 };
  ctx.impactProj(ip);
  ok(ip.alive === 0 && marks.length === 0 && emits.n > 0, 'impactProj: dead, no mark, has particles');
}

console.log('--- hitPlayer miss / success ---');
{
  marks.length = 0; ctx.D.dmgFlash = 0;
  ctx.P.x = 0; ctx.P.y = 10; ctx.P.z = 0; ctx.D.yaw = 0;
  ctx.playerAnat.mask = ctx.FULL_MASK || 0x1FF;
  for (let i = 0; i < 9; i++) ctx.playerAnat.hp[i] = ctx.PARTS[i].hp;
  ctx.hitPlayer({ x: 50, y: 50, z: 50, dmg: 10, vx: 0, vy: 0, vz: 0 });
  ok(marks.length === 0 && ctx.D.dmgFlash === 0, 'hitPlayer miss: no mark, no flash');
  ctx.P.x = 0; ctx.P.y = 0; ctx.P.z = 0;
  marks.length = 0; ctx.D.dmgFlash = 0;
  ctx.hitPlayer({ x: 0, y: 1.1, z: 1.0, dmg: 5, vx: 0, vy: 0, vz: 0 });
  ok(marks.length === 1 && ctx.D.dmgFlash > 0, 'hitPlayer success: one mark + flash');
  marks.length = 0;
  ctx.hitPlayer({ x: 0, y: 1.1, z: 1.0, dmg: 5, vx: 0, vy: 0, vz: 0 });
  ok(marks.length === 1, 'each successful hitPlayer yields one marker');
}

console.log('--- production _mulInto and production _cMul from s_38 ---');
{
  ok(typeof ctx._mulInto === 'function', '_mulInto from s_37');
  ok(typeof ctx._cMul === 'function', '_cMul from production s_38 extract');
  const s38 = readFileSync(join(root, 's_38.txt'), 'utf8');
  const body = 'function _cMul(o,a,b){for(let i=0;i<4;i++)for(let j=0;j<4;j++){let s=0;for(let k=0;k<4;k++)s+=a[k*4+j]*b[i*4+k];o[i*4+j]=s}return o}';
  ok(s38.includes(body), 's_38 source contains exact production _cMul body');

  const cases = [
    ['T*RY', ctx.T(2, 3, 4), ctx.RY(0.7)],
    ['RX*Sc', ctx.RX(0.4), ctx.Sc(1.5, 0.5, 2)],
    ['RY*RZ', ctx.RY(Math.PI / 2), ctx.RZ(0.3)],
  ];
  for (const [name, A, B] of cases) {
    const expected = ctx.mul(A, B);
    const o1 = ctx.I(), o2 = ctx.I();
    ctx._mulInto(o1, A, B);
    ctx._cMul(o2, A, B);
    let m1 = true, m2 = true;
    for (let i = 0; i < 16; i++) {
      if (Math.abs(expected[i] - o1[i]) > 1e-9) m1 = false;
      if (Math.abs(expected[i] - o2[i]) > 1e-9) m2 = false;
    }
    ok(m1, `_mulInto matches mul for ${name}`);
    ok(m2, `production _cMul matches mul for ${name}`);
  }
  const A = ctx.T(5, -2, 1), B = ctx.RX(0.4), C = ctx.Sc(1.5, 0.5, 2);
  const expected = ctx.mul(A, ctx.mul(B, C));
  const t1 = ctx.I(), t2 = ctx.I();
  ctx._cMul(t1, B, C); ctx._cMul(t2, A, t1);
  let match = true;
  for (let i = 0; i < 16; i++) if (Math.abs(expected[i] - t2[i]) > 1e-9) match = false;
  ok(match, 'production _cMul composition equals mul(A,mul(B,C))');

  const pt = (M, x, y, z) => [M[0]*x+M[4]*y+M[8]*z+M[12], M[1]*x+M[5]*y+M[9]*z+M[13], M[2]*x+M[6]*y+M[10]*z+M[14]];
  ok(Math.abs(pt(ctx.T(1, 2, 3), 0, 0, 0)[0] - 1) < 1e-9, 'T translates origin');
  const pR = pt(ctx.RY(Math.PI / 2), 1, 0, 0);
  ok(Math.abs(pR[0]) < 1e-9 && Math.abs(pR[2] + 1) < 1e-9, 'RY(pi/2) maps +X toward -Z');
  ok(Math.abs(pt(ctx.Sc(2, 2, 2), 1, 1, 1)[0] - 2) < 1e-9, 'Sc scales point');

  const s37 = readFileSync(join(root, 's_37.txt'), 'utf8');
  const calls = [...s37.matchAll(/_mulInto\(([^)]+)\)/g)].map(m => m[1].split(',').map(s => s.trim()));
  ok(!calls.some(a => a.length >= 3 && (a[0] === a[1] || a[0] === a[2])), 'no _mulInto call site aliases');
  const cCalls = [...s38.matchAll(/_cMul\(([^)]+)\)/g)].map(m => m[1].split(',').map(s => s.trim()));
  ok(!cCalls.some(a => a.length >= 3 && (a[0] === a[1] || a[0] === a[2])), 'no _cMul call site aliases');
}

console.log('--- shotInput charge/release (production) ---');
{
  for (const pr of ctx.PROJ) pr.alive = 0;
  ctx.D.aeth = 100; ctx.D.shotCd = 0;
  ctx.K.KeyC = 0; ctx.K.Mouse0 = 0; ctx.tb.Shot = 0;
  ctx.K.KeyC = 1;
  ctx.shotInput(0.10);
  ctx.shotInput(0.10);
  ctx.K.KeyC = 0;
  const before = ctx.PROJ.filter(p => p.alive).length;
  ctx.shotInput(0.01);
  const after = ctx.PROJ.filter(p => p.alive);
  ok(after.length === before + 1, 'shotInput KeyC release fires projectile');
  ok(after[after.length - 1].charged === false, 'short hold is uncharged');

  for (const pr of ctx.PROJ) pr.alive = 0;
  ctx.D.aeth = 100; ctx.D.shotCd = 0;
  ctx.K.KeyC = 1;
  ctx.shotInput(0.15);
  ctx.shotInput(0.20);
  ctx.K.KeyC = 0;
  ctx.shotInput(0.01);
  const charged = ctx.PROJ.filter(p => p.alive);
  ok(charged.length === 1 && charged[0].charged === true, 'long hold fires charged');

  for (const pr of ctx.PROJ) pr.alive = 0;
  ctx.D.aeth = 100; ctx.D.shotCd = 0;
  ctx.K.Mouse0 = 1;
  ctx.shotInput(0.15);
  ctx.K.Mouse0 = 0;
  ctx.shotInput(0.01);
  ok(ctx.PROJ.some(p => p.alive), 'Mouse0 shotInput fires');

  for (const pr of ctx.PROJ) pr.alive = 0;
  ctx.D.aeth = 100; ctx.D.shotCd = 0;
  ctx.tb.Shot = 1;
  ctx.shotInput(0.15);
  ctx.tb.Shot = 0;
  ctx.shotInput(0.01);
  ok(ctx.PROJ.some(p => p.alive), 'tb.Shot shotInput fires');

  for (const pr of ctx.PROJ) pr.alive = 0;
  ctx.D.aeth = 100; ctx.D.shotCd = 0;
  ctx.K.KeyC = 0; ctx.K.Mouse0 = 0; ctx.tb.Shot = 0;
  ctx.K.KeyQ = 1; ctx.tb.Fire = 1;
  ctx.shotInput(0.2);
  ctx.K.KeyQ = 0; ctx.tb.Fire = 0;
  ctx.shotInput(0.01);
  ok(!ctx.PROJ.some(p => p.alive), 'KeyQ/Fire do not trigger shotInput');
}

console.log('--- control binding independence (source contract) ---');
{
  const s35 = readFileSync(join(root, 's_35.txt'), 'utf8');
  const s38 = readFileSync(join(root, 's_38.txt'), 'utf8');
  ok(s35.includes('K.KeyC||K.Mouse0||tb.Shot'), 'SHOT bound to C/LMB/tb.Shot');
  ok(!s35.includes('KeyQ') && !s35.includes('button===2'), 'SHOT path does not use Q/RMB');
  ok(s38.includes("e.code==='KeyX'"), 'X cycles affinity');
  ok(s38.includes('curAff=(curAff+1)%AFFL.length'), 'affinity cycles full AFFL');
  ok(ctx.AFFL.length === 6, 'six affinities');
}

console.log(`\n${passes} passed, ${fails} failed`);
console.log(fails ? `${fails} FAILURES` : 'ALL PRODUCTION-LINKED TESTS PASSED');
process.exit(fails ? 1 : 0);
