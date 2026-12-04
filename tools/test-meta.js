// 성장 요소 논리 검사(브라우저 없이 vm에서 실행): node tools/test-meta.js
// js/data/meta.js 의 공식과 표를 고정 사례(server/tests/fixtures/meta-cases.json)와 대조하고,
// js/meta.js 의 판 적용(snap, applyStats)이 성장 0에서 아무것도 바꾸지 않는지, 최대에서 DESIGN-META.md 4.4 표와 같은지 확인한다.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const os = require('os');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
let failed = 0;
function test(name, fn) {
  try { fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + e.message); }
}

function makeLW() {
  const store = {};
  const sandbox = {
    location: { search: '' }, URLSearchParams, console, isSecureContext: true, navigator: { userAgent: 'node' },
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const f of ['js/config.js', 'js/data/characters.js', 'js/data/meta.js', 'js/storage.js', 'js/meta.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), sandbox, { filename: f });
  }
  return { LW: sandbox.LW, store };
}
const { LW, store } = makeLW();
const M = LW.META;
// vm 안에서 만든 객체는 프로토타입이 달라 deepStrictEqual이 실패하므로 JSON으로 한 번 거른다
const plain = (o) => JSON.parse(JSON.stringify(o));
const cases = JSON.parse(fs.readFileSync(path.join(ROOT, 'server', 'tests', 'fixtures', 'meta-cases.json'), 'utf8'));

test('고정 사례: 불씨와 빛', () => {
  for (const c of cases.earn) {
    assert.strictEqual(M.coinsOf(c.summary, c.mul), c.coins, c.name + ' 불씨');
    assert.strictEqual(M.luxOf(c.summary), c.lux, c.name + ' 빛');
  }
});
test('고정 사례: 밝기', () => {
  for (const c of cases.levels) assert.strictEqual(M.levelOf(c.xp), c.level, 'xp ' + c.xp);
});
test('밝기 30의 누적 빛 9,280, 밝기 2는 40', () => {
  assert.strictEqual(M.xpToLevel(30), 9280);
  assert.strictEqual(M.xpToLevel(2), 40);
  assert.strictEqual(M.levelOf(9280), 30);
  assert.strictEqual(M.levelOf(9279), 29);
});
test('강화 8종 5단계, 비용 합 10,000', () => {
  assert.strictEqual(M.UP.length, 8);
  let sum = 0;
  for (const u of M.UP) { assert.strictEqual(u.costs.length, 5, u.id); sum += u.costs.reduce((a, b) => a + b, 0); }
  assert.strictEqual(sum, 10000);
  const all = {};
  for (const u of M.UP) all[u.id] = 5;
  assert.strictEqual(M.upTotalCost(all), 10000);
  assert.strictEqual(M.upCost('hp', 0), 50);
  assert.strictEqual(M.upCost('hp', 5), 0);
});
test('재주 30칸(공통 18, 캐릭터 12), 앞 칸이 먼저 나오고 id가 겹치지 않는다', () => {
  assert.strictEqual(M.TREE.length, 30);
  assert.strictEqual(M.TREE.filter((t) => !t.char).length, 18);
  assert.strictEqual(M.TREE.filter((t) => t.char).length, 12);
  const seen = new Set();
  for (const t of M.TREE) {
    assert.ok(!seen.has(t.id), '중복 ' + t.id);
    assert.ok(t.prev === '' || seen.has(t.prev), '앞 칸 순서 ' + t.id);
    seen.add(t.id);
  }
  for (const t of M.TREE) if (t.char) assert.ok(LW.CHAR_BY_ID[t.char], '캐릭터 ' + t.char);
});
test('clean: 모르는 id, 범위 밖 단계, 앞 칸 없는 재주를 거른다', () => {
  const c = M.clean({ coins: -5, xp: 12.9, treeRev: 'x', up: { hp: 9, might: -1, zzz: 3, cool: 2 }, tree: ['a2', 'a1', 'b2', 'zz', 'a1', 7, 'c1'] });
  assert.deepStrictEqual(plain(c), { coins: 0, xp: 12, up: { hp: 5, cool: 2 }, tree: ['a1', 'a2', 'c1'], treeRev: 0 });
  assert.deepStrictEqual(plain(M.clean(null)), { coins: 0, xp: 0, up: {}, tree: [], treeRev: 0 });
  const input = { up: { hp: 9 }, tree: ['a1'] };
  M.clean(input);
  assert.deepStrictEqual(input, { up: { hp: 9 }, tree: ['a1'] });
});
test('growOf와 프리셋', () => {
  assert.strictEqual(M.growOf({}), 0);
  assert.strictEqual(M.growOf(M.preset('max', 'oren')), 40 + 30);
  assert.strictEqual(M.growOf(M.preset('max-up', 'oren')), 40);
  assert.strictEqual(M.growOf(M.preset('max-tree', 'oren')), 30);
  const mid = M.preset('mid', 'hanui');
  assert.strictEqual(mid.tree.length, 15);
  assert.ok(mid.tree.includes('h3') && !mid.tree.includes('o1'));
  assert.strictEqual(M.upTotalCost(mid.up), 1810);
  assert.strictEqual(M.preset('nope', 'oren'), null);
});

function freshP() {
  return { maxHp: 100, moveMul: 1, magnet: 60, regen: 0, stats: { might: 1, cooldown: 1, area: 1, duration: 1, projSpeed: 1, amount: 0 } };
}
test('성장 0: snap은 꺼져 있고 applyStats는 아무것도 바꾸지 않는다', () => {
  const s = LW.meta.begin({});
  assert.strictEqual(s.on, false);
  assert.strictEqual(s.grow, 0);
  assert.strictEqual(s.oilHeal, 30);
  assert.strictEqual(s.invuln, LW.INVULN);
  assert.strictEqual(s.candleEvery, 40);
  assert.strictEqual(s.eliteOil, 0.5);
  assert.strictEqual(s.rerolls, 0);
  const P = freshP(), ref = JSON.stringify(P);
  LW.meta.applyStats(P);
  assert.strictEqual(JSON.stringify(P), ref);
  assert.strictEqual(LW.meta.coinMul(), 1);
});
test('맨몸 도전(pure)이면 성장이 있어도 꺼진다', () => {
  const s = LW.meta.begin(M.preset('max', 'oren'), true);
  assert.strictEqual(s.on, false);
  assert.strictEqual(s.grow, 0);
  const P = freshP(), ref = JSON.stringify(P);
  LW.meta.applyStats(P);
  assert.strictEqual(JSON.stringify(P), ref);
});
test('성장 최대: 능력치가 4.4 표의 합과 같다', () => {
  const s = LW.meta.begin(M.preset('max', 'oren'), false);
  assert.strictEqual(s.on, true);
  assert.strictEqual(s.grow, 70);
  const P = freshP();
  LW.meta.applyStats(P);
  const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, m + ' ' + a + ' != ' + b);
  assert.strictEqual(P.maxHp, 130);
  near(P.stats.might, 1.15, 'might');
  near(P.stats.cooldown, 0.92, 'cooldown');
  near(P.stats.area, 1.13, 'area');
  near(P.stats.duration, 1.04, 'duration');
  near(P.moveMul, 1.07, 'moveMul');
  near(P.regen, 0.08, 'regen');
  near(P.magnet, 78, 'magnet');
  near(s.oilHeal, 38, 'oilHeal');
  near(s.invuln, 0.45, 'invuln');
  assert.strictEqual(s.candleEvery, 36);
  assert.strictEqual(s.eliteOil, 0.65);
  assert.strictEqual(s.rerolls, 2);
  assert.strictEqual(s.has('b6'), true);
  assert.strictEqual(LW.meta.coinMul(), 1.1);
});
test('판마다 snap이 초기화된다', () => {
  LW.meta.begin(M.preset('max', 'oren'), false);
  const s = LW.meta.begin({ up: { oil: 2 } }, false);
  assert.strictEqual(s.oilHeal, 32);
  assert.strictEqual(s.rerolls, 0);
  assert.strictEqual(s.has('b6'), false);
  assert.strictEqual(s.invuln, LW.INVULN);
});
test('게스트 저장: setGuest는 정리해 저장하고 loadMeta가 같은 값을 읽는다', () => {
  LW.meta.setGuest({ coins: 70, xp: 100, up: { hp: 1, bad: 3 }, tree: ['a1'] });
  assert.deepStrictEqual(JSON.parse(store['lanternwake.v1.meta']), { coins: 70, xp: 100, up: { hp: 1 }, tree: ['a1'], treeRev: 0 });
  assert.deepStrictEqual(plain(LW.storage.loadMeta()), plain(LW.meta.cur()));
  store['lanternwake.v1.meta'] = '깨진 값';
  assert.deepStrictEqual(plain(LW.storage.loadMeta()), { coins: 0, xp: 0, up: {}, tree: [], treeRev: 0 });
  assert.strictEqual(LW.settings.pure, false);
});
test('server/bounds.json의 meta 영역이 게임 데이터와 같다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lwmeta-'));
  const tmp = path.join(dir, 'bounds.json');
  try {
    execFileSync(process.execPath, [path.join(__dirname, 'gen-bounds.js'), '--out', tmp], { stdio: 'pipe' });
    const want = JSON.parse(fs.readFileSync(tmp, 'utf8')).meta;
    const got = JSON.parse(fs.readFileSync(path.join(ROOT, 'server', 'bounds.json'), 'utf8')).meta;
    assert.deepStrictEqual(got, want);
    assert.strictEqual(Object.keys(got.tree).length, 30);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

if (failed) { console.log(failed + '개 실패'); process.exit(1); }
console.log('모두 통과');
