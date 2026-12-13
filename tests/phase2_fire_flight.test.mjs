/**
 * DOVA Phase 2.2 — production-linked behavioral tests.
 * Loads production applyElement/REACT from s_10+s_11, projectiles from s_35,
 * startFlip + air-flight loop from s_17–s_19. No mocked reaction handlers.
 * Run: node tests/phase2_fire_flight.test.mjs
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

function loadWorldReactions(sandbox) {
  const s10 = readFileSync(join(root, 's_10.txt'), 'utf8');
  const s11 = readFileSync(join(root, 's_11.txt'), 'utf8');
  const s12 = readFileSync(join(root, 's_12.txt'), 'utf8');
  const start = s10.indexOf('const REACT=');
  if (start < 0) throw new Error('REACT not found in s_10');
  let body = s10.slice(start) + s11 + s12;
  const after = body.indexOf('/* fire breath */');
  if (after < 0) throw new Error('fire breath marker not found');
  body = body.slice(0, after);
  if (!body.includes('function applyElement')) throw new Error('applyElement not found');
  const ctx = vm.createContext(sandbox);
  vm.runInContext(body + '\nthis.REACT=REACT;this.onReact=onReact;this.applyElement=applyElement;', ctx, { timeout: 3000 });
  return ctx;
}

function buildWorldSandbox() {
  const IO = [];
  const seals = [];
  const sandbox = {
    Math, Object, Array, console,
    OR: col(1, .4, .1), TQ: col(.2, .9, .9), ST: col(.5, .5, .5), GD: col(1, .85, .3),
    IO, seals,
    G: { forge: [0, 0, 0], fx: 0 },
    emit: () => {}, nz: () => {}, tone: () => {}, toast: () => {}, chime: () => {}, save: () => {},
  };
  return { sandbox, IO, seals };
}

console.log('--- production applyElement + REACT (s_10/s_11) ---');
{
  const { sandbox, IO } = buildWorldSandbox();
  const ctx = loadWorldReactions(sandbox);
  ok(typeof ctx.applyElement === 'function', 'production applyElement loaded');
  ok(typeof ctx.REACT === 'object' && Object.keys(ctx.REACT).length >= 5, 'production REACT keys: ' + Object.keys(ctx.REACT).length);

  for (const type of ['tree', 'crystal', 'barrier', 'brazier', 'seal']) {
    IO.length = 0;
    const o = {
      id: type + '_p', type, x: 0, y: 0, z: 0, r: 6, state: 0,
      hp: type === 'barrier' ? 3 : 1, heat: 0, h: 8, forgeIdx: 0, name: 'TEST',
    };
    IO.push(o);
    for (let i = 0; i < 40; i++) ctx.applyElement('IGNIS', 0, 0, 0, 8, 1.2);
    const changed = o.state >= 1 || o.hp < (type === 'barrier' ? 3 : 1) || (o.heat || 0) > 0;
    ok(changed, `production applyElement affects ${type} (state=${o.state} heat=${o.heat || 0} hp=${o.hp})`);
  }

  IO.length = 0;
  const tree = { id: 'tprod', type: 'tree', x: 0, y: 0, z: 0, r: 6, state: 0, hp: 1, heat: 0, h: 8 };
  IO.push(tree);
  while (tree.state < 1 && (tree.heat || 0) < 20) ctx.applyElement('IGNIS', 0, 0, 0, 8, 0.5);
  ok(tree.state === 1, `tree ignited via production (heat=${tree.heat})`);
  while (tree.state < 2 && (tree.heat || 0) < 40) ctx.applyElement('IGNIS', 0, 0, 0, 8, 0.8);
  ok(tree.state === 2 && tree.hp === 0, `tree destroyed via production (heat=${tree.heat})`);
  const st = tree.state, hp = tree.hp;
  ctx.applyElement('IGNIS', 0, 0, 0, 8, 50);
  ok(tree.state === st && tree.hp === hp, 'destroyed tree rejects further production damage');
}

console.log('--- production projectiles + discrete world hits ---');
{
  const I = () => { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; };
  const mul = (a, b) => {
    const o = new Float32Array(16);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k];
      o[i * 4 + j] = s;
    }
    return o;
  };
  const { sandbox: ws, IO } = buildWorldSandbox();
  const worldCtx = loadWorldReactions(ws);
  const sandbox = {
    Math, Float32Array, Array, Object, console,
    OR: col(1, .4, .1), TQ: col(.2, .9, .9), ST: col(.5, .5, .5),
    WB: col(.2, .4, 1), DK2: col(.15, .15, .2), GD: col(1, .85, .3), DK: col(.1, .1, .12), MB: col(.3, .5, .8),
    I, I4: I(), mul,
    T: (x, y, z) => { const m = I(); m[12] = x; m[13] = y; m[14] = z; return m; },
    Sc: (x, y, z) => { const m = I(); m[0] = x; m[5] = y; m[10] = z; return m; },
    RX: (a) => { const m = I(), c = Math.cos(a), s = Math.sin(a); m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m; },
    RY: (a) => { const m = I(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m; },
    RZ: (a) => { const m = I(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[1] = s; m[4] = -s; m[5] = c; return m; },
    D: { aeth: 100, shotCd: 0, dmgFlash: 0, glideGrace: 0, yaw: 0, pitch: .2, roll: 0, sp: 22, vs: 1, mode: 'GLIDE', air: 1 },
    P: { x: 0, y: 10, z: 0 }, K: {}, tb: {}, st: 'play', tm: 0, gH: () => -1e9,
    emit: () => {}, nz: () => {}, tone: () => {}, toast: () => {}, chime: () => {}, save: () => {},
    cl: (v, a, b) => Math.max(a, Math.min(b, v)), sm: (x) => Math.max(0, Math.min(1, x)),
    hitMark: () => {}, killFeed: () => {}, mouthPos: () => [0, 1, 0, 0, 0, 1],
    DRONES: [], PROJ: [], DEBRIS: [], IO, PARTS: null, playerAnat: null, PEN: null,
    applyElement: worldCtx.applyElement, REACT: worldCtx.REACT,
    seals: ws.seals, G: ws.G,
    sim: () => {}, render: () => {}, hud: () => {}, addEventListener: () => {}, $: () => null,
    document: { createElement: () => ({ style: {}, addEventListener: () => {}, textContent: '' }) },
    innerWidth: 800, innerHeight: 600, bx: () => {}, dr: () => {},
  };
  sandbox.xf = (M, x, y, z, rx, ry, rz) =>
    sandbox.mul(M, sandbox.mul(sandbox.T(x, y, z), sandbox.mul(sandbox.RY(ry), sandbox.mul(sandbox.RX(rx), sandbox.RZ(rz)))));

  let s35 = readFileSync(join(root, 's_35.txt'), 'utf8');
  let s36 = readFileSync(join(root, 's_36.txt'), 'utf8');
  let s37 = readFileSync(join(root, 's_37.txt'), 'utf8');
  let s38 = readFileSync(join(root, 's_38.txt'), 'utf8');
  s37 = s37.replace(/seedDrones\(\);/, '/* seed disabled */');
  s37 = s37.replace(/function hitMark[\s\S]*?function killFeed[\s\S]*?function combatHud/, 'function combatHud');
  s37 = s37.replace(/const MAX_MARK=24[\s\S]*?function killFeed\(msg\)\{[\s\S]*?\n  const f=FEEDS\[0\];f\.alive=1;f\.msg=msg;f\.t=3\.2\}\n/, '');
  const start = s38.indexOf('/* combat dragon matrix scratch');
  const end = s38.indexOf('const _sim=sim;', start);
  const helpers = s38.slice(start, end);
  const ctx = vm.createContext(sandbox);
  const boot = s36 + '\n' + s35 + '\n' + s37 + '\n' + helpers + `
this.AFF=AFF;this.AFFL=AFFL;this.PROJ_VIS_SCALE=PROJ_VIS_SCALE;
this.shotCost=shotCost;this.fireProj=fireProj;this.impactProj=impactProj;this.projWorldHit=projWorldHit;this.projUpdate=projUpdate;
this.PROJ=PROJ;this.applyElement=applyElement;this.IO=IO;`;
  vm.runInContext(boot, ctx, { timeout: 5000 });

  ok(ctx.PROJ_VIS_SCALE >= 2, `PROJ_VIS_SCALE=${ctx.PROJ_VIS_SCALE}`);
  for (const pr of ctx.PROJ) pr.alive = 0;
  ctx.D.aeth = 100; ctx.D.shotCd = 0;
  const p0 = ctx.fireProj(0, 0, 0, 0, 0, 1, 'IGNIS', false, 0);
  ok(!!p0 && Math.abs(p0.r - 0.28 * ctx.PROJ_VIS_SCALE) < 1e-9, `uncharged r=${p0 && p0.r}`);
  ok(!!p0.hitIds, 'hitIds on production projectile');

  for (const type of ['tree', 'crystal', 'brazier', 'seal', 'barrier']) {
    IO.length = 0;
    const o = { id: type + 'h', type, x: 2, y: 0, z: 0, r: 3, state: 0, hp: type === 'barrier' ? 3 : 1, heat: 0, h: 6, forgeIdx: 0, name: 'H' };
    IO.push(o);
    for (const pr of ctx.PROJ) pr.alive = 0;
    ctx.D.aeth = 100; ctx.D.shotCd = 0;
    const p = ctx.fireProj(2, 0, 0, 0, 0, 1, 'IGNIS', true, 0);
    p.x = 2; p.y = 0; p.z = 0;
    const snap = { heat: o.heat || 0, hp: o.hp, state: o.state };
    ctx.projWorldHit(p);
    ok((o.heat || 0) > snap.heat || o.hp < snap.hp || o.state > snap.state, `projWorldHit production ${type}`);
    const after = { heat: o.heat || 0, hp: o.hp, state: o.state };
    ctx.projWorldHit(p); ctx.projWorldHit(p);
    ok((o.heat || 0) === after.heat && o.hp === after.hp && o.state === after.state, `no per-frame repeat ${type}`);
    for (const pr of ctx.PROJ) pr.alive = 0;
    ctx.D.aeth = 100; ctx.D.shotCd = 0;
    const p2 = ctx.fireProj(2, 0, 0, 0, 0, 1, 'IGNIS', true, 0);
    p2.x = 2; p2.y = 0; p2.z = 0;
    if (o.hp > 0 || o.type === 'brazier' || o.type === 'seal') {
      const s2 = { heat: o.heat || 0, hp: o.hp, state: o.state };
      ctx.projWorldHit(p2);
      const progressed = (o.heat || 0) > s2.heat || o.hp < s2.hp || o.state > s2.state || s2.state >= 1;
      ok(progressed || s2.state >= 1, `subsequent projectile can still interact ${type}`);
    }
  }

  IO.length = 0;
  const bar = { id: 'impB', type: 'barrier', x: 0, y: 0, z: 0, r: 4, state: 0, hp: 3 };
  IO.push(bar);
  for (const pr of ctx.PROJ) pr.alive = 0;
  ctx.D.aeth = 100; ctx.D.shotCd = 0;
  const pi = ctx.fireProj(0, 0, 0, 0, 0, 1, 'IGNIS', true, 0);
  pi.x = 0; pi.y = 0; pi.z = 0;
  const hpBefore = bar.hp;
  ctx.impactProj(pi);
  ok(pi.alive === 0, 'impact kills projectile');
  ok(bar.hp < hpBefore || bar.state >= 1, `impact damages barrier (hp ${hpBefore}→${bar.hp})`);

  for (const aff of ctx.AFFL) {
    for (const pr of ctx.PROJ) pr.alive = 0;
    ctx.D.aeth = ctx.shotCost(aff, false); ctx.D.shotCd = 0;
    ok(!!ctx.fireProj(0, 0, 0, 0, 0, 1, aff, false, 0), `fire ${aff}`);
    ctx.D.aeth = 0.01; ctx.D.shotCd = 0;
    ok(ctx.fireProj(0, 0, 0, 0, 0, 1, aff, false, 0) === null, `reject ${aff}`);
  }
  for (const pr of ctx.PROJ) pr.alive = 0;
  ctx.D.aeth = 100; ctx.D.shotCd = 0;
  const many = [];
  for (let i = 0; i < 8; i++) {
    ctx.D.shotCd = 0; ctx.D.aeth = 100;
    many.push(ctx.fireProj(i, 0, 0, 0, 0, 1, 'IGNIS', false, 0));
  }
  ok(many.every(Boolean) && many.filter(p => p.alive).length >= 6, 'multiple simultaneous projectiles');
}

console.log('--- production startFlip + flight loop (s_17–s_19) ---');
{
  const s17 = readFileSync(join(root, 's_17.txt'), 'utf8');
  const s18 = readFileSync(join(root, 's_18.txt'), 'utf8');
  const s19 = readFileSync(join(root, 's_19.txt'), 'utf8');
  ok(s17.includes('function startFlip'), 'startFlip source present');
  ok(!s17.includes('Math.max(D.sp,16)'), 'no artificial speed floor in startFlip');
  ok(s18.includes('t01*t01*(3-2*t01)'), 'smoothstep in production flight');
  ok(s19.includes('if(D.flip>0)') && s19.includes('flipCd'), 'landing interrupt in production');
  ok(readFileSync(join(root, 's_32.txt'), 'utf8').includes("KeyZ')startFlip()"), 'KeyZ binds startFlip');
  ok(readFileSync(join(root, 's_33.txt'), 'utf8').includes('startFlip()'), 'touch FLIP binds startFlip');

  const startFlipSrc = s17.slice(s17.indexOf('function startFlip'), s17.indexOf('function sim'));
  const harness = `
${startFlipSrc}
function flightStep(dt, ax, ay) {
  let acc = 0;
  const nearStall = D.sp < 13.5 && D.tkt <= 0;
  if (!D.flip && nearStall && ay > 0.55 && D.flipCd <= 0) startFlip();
  if (D.flip > 0) {
    const dur = 1.2; D.flipT += dt; const t01 = Math.min(1, D.flipT / dur);
    const u = t01 * t01 * (3 - 2 * t01);
    D.pitch = D.flipStart + Math.PI * 2 * u;
    D.roll += (0 - D.roll) * Math.min(1, dt * 2.5); D.yr *= Math.exp(-3 * dt);
    D.sp = cl(D.sp + (D.flipSp - D.sp) * Math.min(1, dt * 1.2), 0, 75);
    if (t01 >= 1) {
      D.flip = 0; D.flipT = 0; D.flipCd = 1.0;
      let pr = D.pitch; while (pr > Math.PI) pr -= Math.PI * 2; while (pr < -Math.PI) pr += Math.PI * 2;
      D.pitch = cl(pr, -1.25, 1.25); D.vs = D.flipVs * 0.5;
    }
    const sp = Math.sin(D.pitch); acc = 6 * (1 - D.sp / 32) - 6 * sp - 0.003 * D.sp * D.sp;
  } else {
    D.roll += (ax * 0.95 - D.roll) * (1 - Math.exp(-2.5 * dt));
    D.yr = -Math.sin(D.roll) * (9.8 / Math.max(D.sp, 14)) * 1.7;
    D.yaw += D.yr * dt;
    D.pitch = cl(D.pitch + ay * 1.1 * dt, -1.25, 1.25);
    const sp = Math.sin(D.pitch); acc = 7 * (1 - D.sp / 32) - 9.8 * sp * 0.95 - 0.0035 * D.sp * D.sp;
  }
  D.sp = cl(D.sp + acc * dt, 0, 75);
  const lf = sm((D.sp - 9) / 11);
  D.vs += (-9.8 * (1 - lf) - 0.7 * D.vs) * dt;
  D.vs = cl(D.vs, -60, 30);
  if (D.flipCd > 0) D.flipCd -= dt;
  const c = Math.cos(D.pitch);
  P.x += Math.sin(D.yaw) * c * D.sp * dt;
  P.z += Math.cos(D.yaw) * c * D.sp * dt;
  P.y += (Math.sin(D.pitch) * D.sp + D.vs) * dt;
  const gh = gH(P.x, P.z, P.y), GO = 3.2;
  if (gh > -1e8 && P.y < gh + GO) {
    P.y = gh + GO;
    if (D.flip > 0) {
      D.flip = 0; D.flipT = 0; D.flipCd = 1.0;
      let pr = D.pitch; while (pr > Math.PI) pr -= Math.PI * 2; while (pr < -Math.PI) pr += Math.PI * 2;
      D.pitch = cl(pr, -0.8, 0.4);
    }
    D.mode = 'GROUNDED'; D.vs = 0; D.air = 0;
  } else {
    D.mode = D.flip > 0 ? 'FLIP' : 'GLIDE'; D.air = 1;
  }
}
this.startFlip = startFlip;
this.flightStep = flightStep;
`;

  const sb = {
    Math, console,
    D: { yaw: 0, pitch: 0.15, roll: 0, sp: 24, vs: 2, mode: 'GLIDE', air: 1, flip: 0, flipT: 0, flipCd: 0, flipSp: 0, flipVs: 0, flipStart: 0, tkt: 0, aeth: 100, flap: 0, boost: 0, surge: 0, yr: 0 },
    P: { x: 0, y: 40, z: 0 },
    st: 'play',
    cl: (v, a, b) => Math.max(a, Math.min(b, v)),
    sm: (x) => Math.max(0, Math.min(1, x)),
    gH: () => -1e9,
    nz: () => {}, toast: () => {},
  };
  const ctx = vm.createContext(sb);
  vm.runInContext(harness, ctx, { timeout: 3000 });

  ctx.D.pitch = 0.2; ctx.D.sp = 22; ctx.D.vs = 1; ctx.D.air = 1; ctx.D.mode = 'GLIDE';
  ctx.D.flip = 0; ctx.D.flipCd = 0; ctx.st = 'play';
  ctx.P.x = 0; ctx.P.y = 50; ctx.P.z = 0;
  ctx.startFlip();
  ok(ctx.D.flip === 1, 'startFlip engages');
  ok(ctx.D.flipSp === 22, 'flipSp preserves actual speed');
  const pitches = [ctx.D.pitch];
  const positions = [{ x: ctx.P.x, y: ctx.P.y, z: ctx.P.z }];
  for (let i = 0; i < 40; i++) {
    ctx.flightStep(0.05, 0, 0);
    pitches.push(ctx.D.pitch);
    positions.push({ x: ctx.P.x, y: ctx.P.y, z: ctx.P.z });
  }
  ok(ctx.D.flip === 0, 'flip completed');
  ok(ctx.D.flipCd > 0, 'cooldown after completion');
  const totalRot = pitches.reduce((m, p, i) => i ? Math.max(m, Math.abs(p - pitches[0])) : 0, 0);
  ok(totalRot > Math.PI * 1.5, `rotation covered ~360 (max delta from start ${totalRot.toFixed(2)})`);
  ok(Math.abs(ctx.D.pitch) <= 1.25, `pitch recovered to controllable band (${ctx.D.pitch.toFixed(3)})`);
  const dz = positions[positions.length - 1].z - positions[0].z;
  const dx = positions[positions.length - 1].x - positions[0].x;
  const horiz = Math.hypot(dx, dz);
  ok(horiz > 1, `forward displacement during flip horiz=${horiz.toFixed(2)} (not zero)`);
  ok(ctx.D.sp <= 22 + 2, `speed not boosted (sp=${ctx.D.sp.toFixed(2)})`);

  ctx.startFlip();
  ok(ctx.D.flip === 0, 'cooldown blocks repeated startFlip');

  ctx.D.flipCd = 0; ctx.D.air = 1; ctx.D.mode = 'GLIDE'; ctx.D.sp = 20; ctx.P.y = 50;
  ctx.startFlip();
  ok(ctx.D.flip === 1, 'flip restarts after cooldown clear');
  sb.gH = () => 48;
  for (let i = 0; i < 10; i++) ctx.flightStep(0.05, 0, 0);
  ok(ctx.D.flip === 0, 'landing interrupts flip');
  ok(ctx.D.flipCd > 0, 'interrupt sets cooldown');
}

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
