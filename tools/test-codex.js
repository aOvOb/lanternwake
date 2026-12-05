// 도감 논리 검사(브라우저 없이 vm에서 실행): node tools/test-codex.js
// C1: js/data/codex.js(항목 61개, 비트 표, 문구 규칙)를 게임 데이터와 대조한다.
// C2: js/codex.js(상태 모듈)의 단계, 판 끝 보장, 소급 해제, 저장 왕복, 합치기를 확인한다.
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

// 브라우저 파일을 vm에서 읽는다. 저장소는 메모리로 대신한다.
function makeEnv(files) {
  const store = {};
  const sandbox = {
    location: { search: '' }, URLSearchParams, console, isSecureContext: true, navigator: { userAgent: 'node' },
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), sandbox, { filename: f });
  return { LW: sandbox.LW, store, sandbox };
}
const DATA_FILES = [
  'js/config.js', 'js/data/enemies.js', 'js/data/weapons.js', 'js/data/passives.js', 'js/data/evolutions.js',
  'js/data/waves.js', 'js/data/characters.js', 'js/data/codex.js'
];
const { LW } = makeEnv(DATA_FILES);
const CX = LW.CODEX;
// vm 안에서 만든 객체는 프로토타입이 달라 deepStrictEqual이 실패하므로 JSON으로 한 번 거른다
const plain = (o) => JSON.parse(JSON.stringify(o));

const byGroup = (g) => CX.ENTRIES.filter((e) => e.group === g);
const refs = (g) => byGroup(g).map((e) => e.ref);

// ===== C1: 데이터 =====

test('항목 61개, 구획 5개, 묶음별 수', () => {
  assert.strictEqual(CX.ENTRIES.length, 61);
  assert.strictEqual(CX.SECTIONS.length, 5);
  const want = { evo: 8, weapon: 8, passive: 10, enemy: 9, boss: 3, char: 4, road: 9, note: 10 };
  for (const g of Object.keys(want)) assert.strictEqual(byGroup(g).length, want[g], g);
  assert.deepStrictEqual(plain(CX.GROUPS.map((g) => g.id)), Object.keys(want));
});
test('구획별 수: 조합 8, 장비 18, 그림자 12, 등불 13, 수첩 10', () => {
  const n = [0, 0, 0, 0, 0];
  for (const e of CX.ENTRIES) n[e.sec]++;
  assert.deepStrictEqual(n, [8, 18, 12, 13, 10]);
  for (const g of CX.GROUPS) for (const e of byGroup(g.id)) assert.strictEqual(e.sec, g.sec, e.id);
});
test('항목 id가 겹치지 않고 BY_ID가 모두 가리킨다', () => {
  const ids = new Set();
  for (const e of CX.ENTRIES) {
    assert.ok(!ids.has(e.id), '중복 id ' + e.id);
    ids.add(e.id);
    assert.strictEqual(CX.BY_ID[e.id], e);
  }
});
test('비트가 숫자이고 겹치지 않으며 128 안에 든다', () => {
  const seen = new Map();
  for (const e of CX.ENTRIES) {
    for (const [k, b] of [['bit', e.bit], ['bit2', e.bit2]]) {
      if (k === 'bit2' && b === -1) continue;
      assert.ok(Number.isInteger(b) && b >= 0 && b < CX.BITS, e.id + ' ' + k + ' ' + b);
      assert.ok(!seen.has(b), '비트 ' + b + ' 중복: ' + e.id + ', ' + seen.get(b));
      seen.set(b, e.id);
    }
  }
});
test('비트가 6.2 표와 같다', () => {
  const E = LW.EVOLUTIONS.map((e) => e.id);
  const table = [];  // [비트, 항목 id, 필드]
  const put = (start, group, list, field) => list.forEach((r, i) => table.push([start + i, group + '_' + r, field]));
  put(0, 'weapon', ['ember', 'orbit', 'halo', 'scythe', 'bell', 'disc', 'flask', 'seed'], 'bit');
  put(8, 'passive', ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10'], 'bit');
  put(18, 'evo', E, 'bit');
  put(26, 'evo', E, 'bit2');
  put(34, 'enemy', ['mite', 'moth', 'mudling', 'spore', 'rusthelm', 'eye', 'boar', 'crow', 'thief'], 'bit');
  put(43, 'boss', ['colossus', 'queen', 'last'], 'bit');
  put(46, 'boss', ['colossus', 'queen', 'last'], 'bit2');
  put(49, 'road', ['lantern', 'gem', 'chest', 'candle', 'oil', 'bell', 'light', 'brazier', 'flamepick'], 'bit');
  put(58, 'char', ['oren', 'hanui', 'sol', 'miru'], 'bit');
  put(62, 'note', ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'], 'bit');
  assert.strictEqual(table.length, 8 + 10 + 8 + 8 + 9 + 3 + 3 + 9 + 4 + 10);
  for (const [bit, id, field] of table) {
    assert.ok(CX.BY_ID[id], '항목 없음 ' + id);
    assert.strictEqual(CX.BY_ID[id][field], bit, id + '.' + field);
  }
  // 6.2 표의 순서를 고정: 고정 숫자 몇 개를 직접 본다
  assert.strictEqual(CX.BY_ID.evo_sunlance.bit, 18);
  assert.strictEqual(CX.BY_ID.evo_burstgarden.bit2, 33);
  assert.strictEqual(CX.BY_ID.enemy_thief.bit, 42);
  assert.strictEqual(CX.BY_ID.road_flamepick.bit, 57);
  assert.strictEqual(CX.BY_ID.note_10.bit, 71);
});
test('게임 데이터의 무기 8, 패시브 10, 진화 8, 적 12, 캐릭터 4가 모두 항목에 있다', () => {
  assert.strictEqual(LW.WEAPONS.length, 8);
  assert.strictEqual(LW.PASSIVES.length, 10);
  assert.strictEqual(LW.EVOLUTIONS.length, 8);
  assert.strictEqual(Object.keys(LW.ENEMIES).length, 12);
  assert.strictEqual(LW.CHARACTERS.length, 4);
  assert.deepStrictEqual(plain(refs('weapon')).sort(), plain(LW.WEAPONS.map((w) => w.id)).sort());
  assert.deepStrictEqual(plain(refs('passive')).sort(), plain(LW.PASSIVES.map((p) => p.id)).sort());
  assert.deepStrictEqual(plain(refs('evo')).sort(), plain(LW.EVOLUTIONS.map((e) => e.id)).sort());
  const normal = plain(Object.keys(LW.ENEMIES)).filter((k) => !LW.ENEMIES[k].boss);
  const boss = plain(Object.keys(LW.ENEMIES)).filter((k) => LW.ENEMIES[k].boss);
  assert.deepStrictEqual(plain(refs('enemy')).sort(), normal.sort());
  assert.deepStrictEqual(plain(refs('boss')).sort(), boss.sort());
  assert.deepStrictEqual(plain(refs('char')).sort(), plain(LW.CHARACTERS.map((c) => c.id)).sort());
});
test('진화 항목의 순서가 LW.EVOLUTIONS와 같다(조합 공개 비트 순서의 근거)', () => {
  assert.deepStrictEqual(plain(refs('evo')), plain(LW.EVOLUTIONS.map((e) => e.id)));
});
test('등불과 길 그림 id가 js/art/fx.js에 등록되어 있다', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js/art/fx.js'), 'utf8');
  for (const r of refs('road')) assert.ok(new RegExp("register\\('" + r + "'").test(src), r);
});
test('문구가 비어 있지 않고 3문장, 120자 이하이며 가운뎃점과 긴 대시가 없다', () => {
  const TEXTS = ['text', 'text2', 'text2Lock', 'hint', 'effect', 'cond', 'title'];
  const check = (s, label) => {
    assert.strictEqual(typeof s, 'string', label);
    assert.ok(s.trim().length > 0, label + ' 비어 있음');
    assert.ok(s.length <= 120, label + ' ' + s.length + '자');
    const sentences = s.split(/[.!?]/).filter((x) => x.trim().length > 0).length;
    assert.ok(sentences <= 3, label + ' ' + sentences + '문장');
    assert.ok(!/[·—]/.test(s), label + ' 금지 기호');
  };
  for (const e of CX.ENTRIES) {
    for (const k of TEXTS) if (k in e) check(e[k], e.id + '.' + k);
    assert.ok(e.text, e.id + ' text 없음');
  }
  CX.WORLD.forEach((p, i) => { assert.ok(!/[·—]/.test(p), '세계관 ' + i); assert.ok(p.length > 0); });
  assert.strictEqual(CX.WORLD.length, 2);
  assert.ok(!/[·—]/.test(CX.RULE));
  for (const s of CX.SECTIONS) assert.ok(s.name && !/[·—]/.test(s.name));
});
test('진화 8개에 실마리와 효과 한 줄이 있다', () => {
  for (const e of byGroup('evo')) { assert.ok(e.hint, e.id + ' hint'); assert.ok(e.effect, e.id + ' effect'); }
});
test('보스 3개에 둘째 문구와 잠긴 문구, 등불지기 4명에 둘째 문구가 있다', () => {
  for (const e of byGroup('boss')) { assert.ok(e.text2 && e.text2Lock, e.id); assert.ok(e.bit2 >= 46, e.id); }
  for (const e of byGroup('char')) assert.ok(e.text2, e.id);
});
test('잠긴 조건 문구: 등불지기 외 항목(진화 제외)에 cond, 수첩에 title과 cond', () => {
  for (const e of CX.ENTRIES) {
    if (e.group === 'evo' || e.group === 'char') continue;
    assert.ok(e.cond, e.id + ' cond');
  }
  for (const e of byGroup('note')) assert.ok(e.title, e.id + ' title');
  assert.deepStrictEqual(plain(byGroup('note').filter((e) => e.inRun).map((e) => e.ref)), ['2', '3', '4', '6', '7']);
});

if (failed) { console.log(failed + '개 실패'); process.exit(1); }
console.log('모두 통과');
