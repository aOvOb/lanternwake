// 유물 클라이언트 상태 검사(브라우저 없이 vm에서 실행): node tools/test-relics-client.js
// js/relics.js의 begin, applyStats, equipped, toggle을 확인한다(DESIGN-160-RELICS.md 8.2의 4~9).
// 8.2의 10~15(계정 연동)는 tools/test-account.js에 있다.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ROOT = path.join(__dirname, '..');
let failed = 0;
function test(name, fn) {
  try { fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + e.message); }
}

// have: 가짜 계정이 돌려줄 가진 목록. seed: 미리 저장해 둘 localStorage 값.
function makeEnv(have, seed) {
  const store = Object.assign({}, seed || {});
  const sandbox = {
    location: { search: '' }, URLSearchParams, console, isSecureContext: true, navigator: { userAgent: 'node' },
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const f of ['js/config.js', 'js/data/characters.js', 'js/data/meta.js', 'js/data/lantern.js', 'js/data/relics.js', 'js/storage.js', 'js/meta.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), sandbox, { filename: f });
  }
  const LW = sandbox.LW;
  const env = { have: have || [] };
  LW.account = { relicsHave: () => env.have };
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/relics.js'), 'utf8'), sandbox, { filename: 'js/relics.js' });
  env.LW = LW; env.store = store;
  return env;
}
// vm 안에서 만든 객체는 프로토타입이 달라 deepStrictEqual이 실패하므로 JSON으로 한 번 거른다
const plain = (o) => JSON.parse(JSON.stringify(o));
const ALL = ['ashwick', 'warmstone', 'oilvial', 'dawnfeather', 'reedsandal', 'hearthember', 'flint', 'longcoal', 'rattle',
  'flamejar', 'kindling', 'lodestone', 'candlestub', 'waxseal', 'oilkey', 'bonedice', 'guidecandle', 'emberheart'];

// 판 시작 때와 같은 순서: meta.begin이 판 값을 처음으로 돌린 뒤 relics.begin
function start(env, pure, forced, metaState) {
  env.LW.meta.begin(metaState || null, false);
  return env.LW.relics.begin(pure, env.LW.meta.snap, forced);
}
const DEFAULT_SNAP = () => ({ on: false, n: 0, id0: '', id1: '', hp: 0, regen: 0, speed: 0, magnet: 0, brazierFire: 0, brazierLife: 0,
  lightTime: 2, thiefHold: 0, flameLife: 0, flameBonus: 0, itemLife: 0, startCandle: false, heart: 0, heartUsed: false });
const META_DEFAULT = { oilHeal: 30, invuln: 0.4, candleEvery: 40, eliteOil: 0.5, rerolls: 0 };
function metaVals(m) { return { oilHeal: m.oilHeal, invuln: m.invuln, candleEvery: m.candleEvery, eliteOil: m.eliteOil, rerolls: m.rerolls }; }

test('4. 맨몸과 장착 없는 begin은 기본값이고 metaSnap을 바꾸지 않는다', () => {
  const env = makeEnv(ALL);
  env.LW.settings.relicEq = 'flint,oilvial';
  start(env, true);                                  // 맨몸 도전: 장착이 있어도 꺼진다
  assert.deepStrictEqual(plain(env.LW.relics.snap), DEFAULT_SNAP());
  assert.deepStrictEqual(metaVals(env.LW.meta.snap), META_DEFAULT);
  env.LW.settings.relicEq = '';
  start(env, false);                                 // 장착 없음
  assert.deepStrictEqual(plain(env.LW.relics.snap), DEFAULT_SNAP());
  assert.deepStrictEqual(metaVals(env.LW.meta.snap), META_DEFAULT);
  start(env, false, '');                             // 자동 검사에서 &relics= 가 비어 있음
  assert.deepStrictEqual(plain(env.LW.relics.snap), DEFAULT_SNAP());
  assert.strictEqual(env.LW.relics.snap.lightTime, env.LW.LANTERN.brazier.lightTime);
});
test('5. 유물 2개로 begin하면 해당 칸만 바뀌고 metaSnap에는 재주 값 위에 더해진다', () => {
  const env = makeEnv(ALL);
  env.LW.settings.relicEq = 'flint,hearthember';
  const s = start(env, false);
  const want = DEFAULT_SNAP(); want.on = true; want.n = 2; want.id0 = 'flint'; want.id1 = 'hearthember'; want.lightTime = 1.6; want.brazierFire = 5;
  assert.deepStrictEqual(plain(s), want);
  assert.deepStrictEqual(metaVals(env.LW.meta.snap), META_DEFAULT);
  // 더하는 5종: 재주 c4(촛대 간격 36) 위에 몽당 초 -3, 재주의 기름 회복 위에 작은 기름병 +4
  const tree = { coins: 0, xp: 0, up: {}, tree: ['c1', 'c2', 'c3', 'c4'], treeRev: 1 };
  env.LW.settings.relicEq = '';
  env.LW.meta.begin(tree, false);
  const oil0 = env.LW.meta.snap.oilHeal;
  assert.strictEqual(env.LW.meta.snap.candleEvery, 36);
  env.LW.settings.relicEq = 'candlestub,oilvial';
  start(env, false, null, tree);
  const m = env.LW.meta.snap;
  assert.strictEqual(m.candleEvery, 33);
  assert.strictEqual(m.oilHeal, oil0 + 4);
  env.LW.settings.relicEq = 'oilkey,bonedice';
  start(env, false);
  assert.strictEqual(env.LW.meta.snap.eliteOil, 0.6);
  assert.strictEqual(env.LW.meta.snap.rerolls, 1);
  env.LW.settings.relicEq = 'dawnfeather';
  start(env, false);
  assert.strictEqual(env.LW.meta.snap.invuln, 0.45);
  assert.strictEqual(env.LW.relics.snap.on, true);
});
test('6. 가지지 않은 id, 모르는 id, 3번째 id는 걸러진다', () => {
  const env = makeEnv(['flint', 'rattle', 'oilkey']);
  env.LW.settings.relicEq = 'zzz,ashwick,flint,rattle,oilkey';
  assert.deepStrictEqual(plain(env.LW.relics.equipped()), ['flint', 'rattle']);
  const s = start(env, false);
  assert.strictEqual(s.n, 2);
  assert.strictEqual(s.id0, 'flint'); assert.strictEqual(s.id1, 'rattle');
  assert.strictEqual(s.thiefHold, 1);
  // 자동 검사 지정은 가진 목록과 무관하지만 모르는 id와 3번째는 거른다
  const s2 = start(makeEnv([]), false, 'zzz,heart,ashwick,flint,lodestone');
  assert.strictEqual(s2.n, 2); assert.strictEqual(s2.id0, 'ashwick'); assert.strictEqual(s2.id1, 'flint');
  // 같은 id 두 번
  env.LW.settings.relicEq = 'flint,flint';
  assert.deepStrictEqual(plain(env.LW.relics.equipped()), ['flint']);
});
test('7. begin을 두 번 불러도 값이 쌓이지 않는다', () => {
  const env = makeEnv(ALL);
  env.LW.settings.relicEq = 'candlestub,hearthember';
  start(env, false);
  const a = plain(env.LW.relics.snap), am = metaVals(env.LW.meta.snap);
  start(env, false);
  assert.deepStrictEqual(plain(env.LW.relics.snap), a);
  assert.deepStrictEqual(metaVals(env.LW.meta.snap), am);
  assert.strictEqual(am.candleEvery, 37);
  // 품은 불씨를 쓴 표시는 다음 판에서 지워진다
  env.LW.settings.relicEq = 'emberheart';
  start(env, false);
  env.LW.relics.snap.heartUsed = true;
  start(env, false);
  assert.strictEqual(env.LW.relics.snap.heartUsed, false);
  // 유물을 뺀 판은 이전 값이 남지 않는다
  env.LW.settings.relicEq = '';
  start(env, false);
  assert.deepStrictEqual(plain(env.LW.relics.snap), DEFAULT_SNAP());
});
test('8. applyStats: on이 거짓이면 아무것도 바꾸지 않고, 참이면 4종만 더한다', () => {
  const env = makeEnv(ALL);
  const mk = () => ({ maxHp: 100, regen: 0.1, moveMul: 1, magnet: 60, armor: 0, stats: { might: 1, cooldown: 1, area: 1, duration: 1, projSpeed: 1, amount: 0 } });
  start(env, false);
  const P0 = mk(); env.LW.relics.applyStats(P0);
  assert.deepStrictEqual(plain(P0), plain(mk()));
  env.LW.relics.snap.hp = 99;                        // on이 거짓이면 칸 값이 있어도 읽지 않는다
  const P1 = mk(); env.LW.relics.applyStats(P1);
  assert.deepStrictEqual(plain(P1), plain(mk()));
  env.LW.settings.relicEq = 'ashwick,warmstone';
  start(env, false);
  const P2 = mk(); env.LW.relics.applyStats(P2);
  assert.strictEqual(P2.maxHp, 106);
  assert.ok(Math.abs(P2.regen - 0.14) < 1e-9);
  assert.deepStrictEqual(plain(P2.stats), plain(mk().stats));
  env.LW.settings.relicEq = 'reedsandal,lodestone';
  start(env, false);
  const P3 = mk(); env.LW.relics.applyStats(P3);
  assert.ok(Math.abs(P3.moveMul - 1.02) < 1e-9);
  assert.ok(Math.abs(P3.magnet - 64.8) < 1e-9);
  assert.strictEqual(P3.maxHp, 100); assert.strictEqual(P3.armor, 0);
});
test('9. toggle: 끼기, 빼기, 2개가 찼을 때 거부, 저장 왕복, 깨진 저장 값', () => {
  const env = makeEnv(['flint', 'rattle', 'oilkey']);
  const R = env.LW.relics;
  assert.strictEqual(R.toggle('flint'), true);
  assert.strictEqual(R.toggle('rattle'), true);
  assert.strictEqual(R.toggle('oilkey'), false);           // 2개가 찼다
  assert.strictEqual(R.toggle('ashwick'), false);          // 가지지 않았다
  assert.strictEqual(R.toggle('zzz'), false);
  assert.deepStrictEqual(plain(R.equipped()), ['flint', 'rattle']);
  assert.strictEqual(R.toggle('flint'), true);             // 빼기
  assert.deepStrictEqual(plain(R.equipped()), ['rattle']);
  assert.strictEqual(R.toggle('oilkey'), true);
  assert.deepStrictEqual(plain(R.equipped()), ['rattle', 'oilkey']);
  // 저장 왕복: 같은 저장소로 다시 읽는다
  const env2 = makeEnv(['flint', 'rattle', 'oilkey'], env.store);
  assert.strictEqual(env2.LW.settings.relicEq, 'rattle,oilkey');
  assert.deepStrictEqual(plain(env2.LW.relics.equipped()), ['rattle', 'oilkey']);
  // 장착 설정은 동기화 대상이 아니므로 rev가 바뀌지 않는다
  assert.strictEqual(env.LW.settings.rev, 0);
  // 깨진 저장 값
  const key = 'lanternwake.v1.settings';
  for (const bad of [{ relicEq: 7 }, { relicEq: null }, { relicEq: ['flint'] }, { relicEq: ',,x,,' }]) {
    const e = makeEnv(['flint'], { [key]: JSON.stringify(bad) });
    assert.deepStrictEqual(plain(e.LW.relics.equipped()), []);
  }
  const e2 = makeEnv(['flint'], { [key]: '{깨짐' });
  assert.strictEqual(e2.LW.settings.relicEq, '');
  // 로그아웃 상태(가진 목록이 비었다)에서는 꺼지고 설정은 남는다
  env.have = [];
  assert.deepStrictEqual(plain(R.equipped()), []);
  assert.strictEqual(env.LW.settings.relicEq, 'rattle,oilkey');
  assert.strictEqual(R.toggle('rattle'), false);
});

console.log(failed ? '\n실패 ' + failed + '개' : '\n전부 통과');
process.exit(failed ? 1 : 0);
