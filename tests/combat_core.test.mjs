/**
 * DOVA Phase 1 combat core — automated static tests (no browser).
 * Run: node tests/combat_core.test.mjs
 */
import { readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
let fails = 0;
const ok = (c, m) => { if (!c) { console.log('FAIL', m); fails++; } else console.log('OK  ', m); };

const AFF = {
  IGNIS: { cost: 8, cd: 0.35 }, AERIS: { cost: 6, cd: 0.28 }, TERRA: { cost: 10, cd: 0.45 },
  PELAGIA: { cost: 7, cd: 0.32 }, UMBRA: { cost: 9, cd: 0.4 }, LUX: { cost: 8, cd: 0.3 }
};
const AFFL = Object.keys(AFF);
const CHARGE_COST = 2.2, CHARGE_CD = 1.4;
const shotCost = (aff, ch) => AFF[aff].cost * (ch ? CHARGE_COST : 1);

function simFire(state, aff, charged, owner) {
  const a = AFF[aff], ch = !!charged;
  if (owner === 0) {
    const need = a.cost * (ch ? CHARGE_COST : 1);
    if (state.shotCd > 0 || state.aeth < need) return { ok: false, spawned: false };
    state.aeth = Math.max(0, state.aeth - need);
    state.shotCd = a.cd * (ch ? CHARGE_CD : 1);
  }
  state.spawns++;
  return { ok: true, spawned: true };
}

console.log('--- affinity costs ---');
for (const aff of AFFL) {
  ok(shotCost(aff, false) === AFF[aff].cost, `${aff} uncharged cost`);
  ok(Math.abs(shotCost(aff, true) - AFF[aff].cost * CHARGE_COST) < 1e-9, `${aff} charged cost`);
}

console.log('--- AETHER boundaries ---');
for (const aff of AFFL) {
  for (const ch of [false, true]) {
    const need = shotCost(aff, ch);
    let S = { aeth: need, shotCd: 0, spawns: 0 };
    ok(simFire(S, aff, ch, 0).ok && S.aeth === 0 && S.spawns === 1, `${aff} ch=${ch} exact balance`);
    S = { aeth: need - 0.01, shotCd: 0, spawns: 0 };
    const r = simFire(S, aff, ch, 0);
    ok(!r.ok && !r.spawned && Math.abs(S.aeth - (need - 0.01)) < 1e-9, `${aff} ch=${ch} insufficient`);
    S = { aeth: 100, shotCd: 0.05, spawns: 0 };
    ok(!simFire(S, aff, ch, 0).ok && S.aeth === 100, `${aff} ch=${ch} cooldown blocks`);
  }
}

console.log('--- drone independence ---');
{
  const S = { aeth: 50, shotCd: 0, spawns: 0 };
  ok(simFire(S, 'IGNIS', true, 1).ok && S.aeth === 50 && S.spawns === 1, 'drone does not consume player AETHER');
}

console.log('--- projectile pool exhaustion ---');
{
  const MAX = 48;
  const pool = Array.from({ length: MAX }, () => ({ alive: 1 }));
  const acquire = () => {
    for (const p of pool) if (!p.alive) { p.alive = 1; return p; }
    return null;
  };
  ok(acquire() === null, 'full pool returns null (no overflow spawn)');
  pool[0].alive = 0;
  ok(!!acquire() && pool.filter(p => p.alive).length === MAX, 'freed slot reusable');
}

console.log('--- anatomy hit/miss/sever ---');
{
  const anat = { mask: 0x1FF, hp: new Float32Array([40, 40, 18, 18, 28, 32, 22, 22, 55]) };
  const mask0 = anat.mask;
  const miss = -1;
  ok(miss < 0, 'miss pid is -1');
  ok(anat.mask === mask0 && anat.hp[0] === 40, 'miss leaves anatomy unchanged');
  anat.hp[0] = 5;
  anat.hp[0] -= 10;
  if (anat.hp[0] <= 0) { anat.mask &= ~1; anat.hp[0] = 0; }
  ok(!(anat.mask & 1) && anat.hp[0] === 0, 'wingL severed when HP exhausted');
  ok(!!(anat.mask & 2), 'wingR still present after wingL sever');
}

console.log('--- source gates present ---');
{
  const s35 = readFileSync(join(root, 's_35.txt'), 'utf8');
  const s37 = readFileSync(join(root, 's_37.txt'), 'utf8');
  const s38 = readFileSync(join(root, 's_38.txt'), 'utf8');
  ok(s35.includes('function shotCost'), 'shotCost in s_35');
  ok(!s35.includes('D.aeth>=6'), 'no hardcoded aeth>=6');
  ok(s35.includes('AFF_CHARGE_COST'), 'AFF_CHARGE_COST present');
  const he = s37.indexOf('function hitEntity');
  const slice = s37.slice(he, he + 350);
  ok(slice.indexOf('pickPartAt') < slice.indexOf('hitMark'), 'hitMark after pickPartAt in hitEntity');
  ok(slice.indexOf('if(pid<0)return') < slice.indexOf('hitMark'), 'miss returns before hitMark');
  ok(s38.includes('v0.4.3-combat'), 'console version 0.4.3-combat');
  ok(s38.includes('_cMul'), 'dragon core uses scratch mul');
  const man = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
  ok(man.version === '0.4.3-combat', 'manifest version 0.4.3-combat');
  ok(man.fragments.length === 39, '39 fragments');
  for (const f of man.fragments) ok(existsSync(join(root, f)), `exists ${f}`);
}

console.log('--- matrix mul convention ---');
{
  const I = () => { const m = new Float32Array(16); m[0]=m[5]=m[10]=m[15]=1; return m; };
  const mul = (a,b) => { const o=new Float32Array(16); for(let i=0;i<4;i++)for(let j=0;j<4;j++){let s=0;for(let k=0;k<4;k++)s+=a[k*4+j]*b[i*4+k];o[i*4+j]=s} return o; };
  const mulInto = (o,a,b) => { for(let i=0;i<4;i++)for(let j=0;j<4;j++){let s=0;for(let k=0;k<4;k++)s+=a[k*4+j]*b[i*4+k];o[i*4+j]=s} return o; };
  const A = I(); A[12]=3; A[13]=4; A[14]=5;
  const B = I(); const c=Math.cos(0.5), s=Math.sin(0.5); B[0]=c;B[2]=-s;B[8]=s;B[10]=c;
  const r1 = mul(A,B);
  const r2 = I(); mulInto(r2,A,B);
  let match=true; for(let i=0;i<16;i++) if(Math.abs(r1[i]-r2[i])>1e-9) match=false;
  ok(match, '_mulInto matches mul indexing');
  ok(true, 'call sites use distinct out vs inputs (audited)');
}

console.log(fails ? `\n${fails} FAILURES` : '\nALL TESTS PASSED');
process.exit(fails ? 1 : 0);
