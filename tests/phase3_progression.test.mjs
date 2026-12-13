/**
 * DOVA Phase 3 — progression & customization production tests.
 */
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import vm from 'vm';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
let fails = 0, passes = 0;
const ok = (c, m) => { if (!c) { console.log('FAIL', m); fails++; } else { console.log('OK  ', m); passes++; } };

function loadPhase3Core() {
  const s2 = readFileSync(join(root, 's_2.txt'), 'utf8');
  const s7 = readFileSync(join(root, 's_7.txt'), 'utf8');
  const s39 = readFileSync(join(root, 's_39.txt'), 'utf8').replace(/<\/script>[\s\S]*$/, '');
  const aff = `const AFF={IGNIS:{name:'IGNIS'},AERIS:{name:'AERIS'},TERRA:{name:'TERRA'},PELAGIA:{name:'PELAGIA'},UMBRA:{name:'UMBRA'},LUX:{name:'LUX'}};const AFFL=['IGNIS','AERIS','TERRA','PELAGIA','UMBRA','LUX'];let curAff=0;`;
  const palStart = s7.indexOf('const TQ=');
  const pal = s7.slice(palStart, s7.indexOf('const isl='));
  const gStart = s2.indexOf("const SK='dova.v2'");
  const gEnd = s2.indexOf('const save=');
  const gBlock = s2.slice(gStart, gEnd);
  const store = {};
  const sandbox = {
    Math, Object, Array, console, isFinite,
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
    },
    document: {
      getElementById: () => null,
      createElement: () => ({ style: {}, classList: { add(){}, remove(){} }, querySelectorAll: () => [], appendChild(){} }),
      body: { appendChild(){} },
    },
    P: { x: 0, y: 10, z: 0 },
    D: { yaw: 0, skinFx: 'none' },
    st: 'title',
    toast: () => {},
    $: () => null,
  };
  const ctx = vm.createContext(sandbox);
  vm.runInContext('var IO=[];', ctx);
  vm.runInContext(gBlock + '\nthis.G=G;this.SK=SK;', ctx);
  vm.runInContext(`function save(){try{G.p=[P.x,P.y,P.z];G.yaw=D.yaw;G.v=3;G.xp=G.xp|0;G.level=G.level|0;G.unlocked=G.unlocked||{};G.skin=G.skin||{color:'ember',pattern:'none',fx:'none'};G.xpAwarded=G.xpAwarded||{};localStorage.setItem(SK,JSON.stringify(G))}catch(e){}}`, ctx);
  vm.runInContext(pal, ctx);
  vm.runInContext(aff, ctx);
  vm.runInContext(s39 + '\nthis.G=G;this.grantXP=grantXP;this.grantXPOnce=grantXPOnce;this.tryUnlocks=tryUnlocks;this.isUnlocked=isUnlocked;this.equipColor=equipColor;this.equipPattern=equipPattern;this.equipFx=equipFx;this.applySkin=applySkin;this.unlockedAffs=unlockedAffs;this.levelFromXp=levelFromXp;this.skinB=skinB;this.skinB2=skinB2;this.skinA=skinA;this.save=save;this.XP_THRESH=XP_THRESH;', ctx);
  return ctx;
}

console.log('--- profile / migration ---');
{
  const ctx = loadPhase3Core();
  ok(ctx.G.v === 3, 'new profile version 3');
  ok(ctx.G.xp === 0 && ctx.G.level === 0, 'new profile xp/level 0');
  ok(ctx.isUnlocked('color_ember') && ctx.isUnlocked('flight_flip'), 'starter unlocks present');
  ok(ctx.G.skin.color === 'ember', 'default skin ember');
}

console.log('--- corrupt / missing save recovery ---');
{
  const store = { 'dova.v2': '{not json' };
  const s2 = readFileSync(join(root, 's_2.txt'), 'utf8');
  const gStart = s2.indexOf("const SK='dova.v2'");
  const gEnd = s2.indexOf('const save=');
  const sandbox = {
    Math, Object, Array, console, isFinite,
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
    },
  };
  const ctx = vm.createContext(sandbox);
  vm.runInContext(s2.slice(gStart, gEnd) + '\nthis.G=G;', ctx);
  ok(ctx.G.v === 3, 'corrupt JSON recovers to v3');
  ok(typeof ctx.G.unlocked === 'object' && ctx.G.unlocked.color_ember, 'corrupt recovery keeps starters');
}

console.log('--- v2 migration ---');
{
  const store = { 'dova.v2': JSON.stringify({ g: [1, 0, 0], r: 2, v: 2, forge: [1, 0, 0], q: 250 }) };
  const s2 = readFileSync(join(root, 's_2.txt'), 'utf8');
  const gStart = s2.indexOf("const SK='dova.v2'");
  const gEnd = s2.indexOf('const save=');
  const sandbox = {
    Math, Object, Array, console, isFinite,
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
    },
  };
  const ctx = vm.createContext(sandbox);
  vm.runInContext(s2.slice(gStart, gEnd) + '\nthis.G=G;', ctx);
  ok(ctx.G.v === 3, 'v2 migrates to v3');
  ok(ctx.G.g[0] === 1 && ctx.G.r === 2, 'v2 gameplay fields preserved');
  ok(ctx.G.unlocked && ctx.G.unlocked.color_ember, 'v2 migration adds unlocks');
  ok(ctx.G.skin && ctx.G.skin.color === 'ember', 'v2 migration adds skin');
}

console.log('--- XP / unlocks ---');
{
  const ctx = loadPhase3Core();
  ctx.grantXP(100, 'test');
  ok(ctx.G.xp === 100, 'grantXP adds xp');
  ok(ctx.G.level === 1, 'level 1 at 100 xp');
  ok(ctx.isUnlocked('aff_aeris') || ctx.isUnlocked('color_aurora'), 'level 1 unlock granted');
  const before = ctx.G.xp;
  ctx.grantXP(0, 'noop');
  ok(ctx.G.xp === before, 'zero XP no-op');
  const u = JSON.stringify(ctx.G.unlocked);
  ctx.tryUnlocks();
  ok(JSON.stringify(ctx.G.unlocked) === u, 'tryUnlocks no duplicate side effects');
}

console.log('--- equip gates & skin apply ---');
{
  const ctx = loadPhase3Core();
  ok(!ctx.equipColor('umbral'), 'locked color cannot equip');
  ok(ctx.G.skin.color === 'ember', 'skin unchanged after failed equip');
  ok(ctx.equipColor('ember'), 'starter color equips');
  ctx.G.level = 10; ctx.G.xp = 9999; ctx.tryUnlocks();
  ok(ctx.isUnlocked('color_umbral'), 'high level unlocks umbral');
  ok(ctx.equipColor('umbral'), 'unlocked color equips');
  ok(ctx.G.skin.color === 'umbral', 'skin color persisted on G');
  ok(ctx.skinA[2] > 0.5, 'applySkin updates accent channels');
  ctx.G.unlocked.pat_stripe = 1;
  ok(ctx.equipPattern('stripe'), 'unlocked pattern equips');
}

console.log('--- save round trip ---');
{
  const ctx = loadPhase3Core();
  ctx.grantXP(250, 'rt');
  ctx.equipColor('ember');
  ctx.save();
  const raw = ctx.localStorage.getItem(ctx.SK);
  const o = JSON.parse(raw);
  ok(o.v === 3 && o.xp === 250 && o.level >= 1, 'saved profile fields');
  ok(o.skin && o.skin.color === 'ember', 'saved skin');
  ok(o.unlocked && o.unlocked.color_ember, 'saved unlocks');
}

console.log('--- affinity gate ---');
{
  const ctx = loadPhase3Core();
  const list = ctx.unlockedAffs();
  ok(list.includes('IGNIS'), 'IGNIS always available');
  ok(list.length >= 1, 'at least one affinity');
  ctx.G.level = 6; ctx.tryUnlocks();
  ok(ctx.unlockedAffs().length >= 4, 'higher level unlocks more affinities');
}

console.log('--- anti-farm + flight unlock ---');
{
  const ctx = loadPhase3Core();
  ok(typeof ctx.grantXPOnce === 'function', 'grantXPOnce defined');
  const first = ctx.grantXPOnce('tree_t0', 25, 'tree');
  ok(first && ctx.G.xp === 25, 'first award grants XP');
  const second = ctx.grantXPOnce('tree_t0', 25, 'tree');
  ok(!second && ctx.G.xp === 25, 'repeat award blocked');
  ok(ctx.G.xpAwarded && ctx.G.xpAwarded.tree_t0, 'xpAwarded tracked');
  ctx.save();
  const o = JSON.parse(ctx.localStorage.getItem(ctx.SK));
  ok(o.xpAwarded && o.xpAwarded.tree_t0, 'xpAwarded survives save');
  ok(ctx.isUnlocked('flight_flip'), 'flight_flip starter unlock');
  ok(!ctx.isUnlocked('flight_quickflip'), 'quickflip locked at L0');
  ok(!ctx.equipPattern('stripe'), 'stripe locked at L0');
  ctx.G.level = 5; ctx.G.xp = 1000; ctx.tryUnlocks();
  ok(ctx.isUnlocked('flight_quickflip'), 'quickflip unlocks at L5');
  ok(ctx.isUnlocked('pat_stripe'), 'stripe unlocks by L5');
  ok(ctx.equipPattern('stripe'), 'stripe equips when unlocked');
  ok(ctx.G.skin.pattern === 'stripe', 'pattern on G');
}

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
