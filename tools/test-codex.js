// 도감 논리 검사(브라우저 없이 vm에서 실행): node tools/test-codex.js
// C1: js/data/codex.js(항목 79개, 비트 표, 문구 규칙)를 게임 데이터와 대조한다.
// C2: js/codex.js(상태 모듈)의 단계, 판 끝 보장, 소급 해제, 저장 왕복, 합치기를 확인한다.
// C3: js/systems/codex-watch.js(관찰)를 가짜 판 상태로 확인한다.
// C4, C5: 도감 화면에 쓰는 데이터와 상태 목록을 정적으로 확인한다(화면 자체는 스냅샷으로 본다).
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
  'js/data/waves.js', 'js/data/characters.js', 'js/data/relics.js', 'js/data/codex.js'
];
const { LW } = makeEnv(DATA_FILES);
const CX = LW.CODEX;
// vm 안에서 만든 객체는 프로토타입이 달라 deepStrictEqual이 실패하므로 JSON으로 한 번 거른다
const plain = (o) => JSON.parse(JSON.stringify(o));

const byGroup = (g) => CX.ENTRIES.filter((e) => e.group === g);
const refs = (g) => byGroup(g).map((e) => e.ref);

// ===== C1: 데이터 =====

test('항목 79개, 구획 6개, 묶음별 수', () => {
  assert.strictEqual(CX.ENTRIES.length, 81);
  assert.strictEqual(CX.SECTIONS.length, 6);
  assert.deepStrictEqual(plain(CX.SECTIONS.map((x) => x.name)), ['조합', '장비', '유물', '그림자', '등불', '수첩']);
  const want = { evo: 8, weapon: 8, passive: 10, relic: 18, enemy: 9, boss: 3, char: 4, road: 10, note: 11 };
  for (const g of Object.keys(want)) assert.strictEqual(byGroup(g).length, want[g], g);
  assert.deepStrictEqual(plain(CX.GROUPS.map((g) => g.id)), Object.keys(want));
});
test('구획별 수: 조합 8, 장비 18, 유물 18, 그림자 12, 등불 14, 수첩 11', () => {
  const n = [0, 0, 0, 0, 0, 0];
  for (const e of CX.ENTRIES) n[e.sec]++;
  assert.deepStrictEqual(n, [8, 18, 18, 12, 14, 11]);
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
  put(90, 'road', ['gloom'], 'bit');
  put(91, 'note', ['11'], 'bit');
  put(58, 'char', ['oren', 'hanui', 'sol', 'miru'], 'bit');
  put(62, 'note', ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'], 'bit');
  put(72, 'relic', LW.RELICS.LIST.map((r) => r.id), 'bit');
  assert.strictEqual(table.length, 8 + 10 + 8 + 8 + 9 + 3 + 3 + 9 + 4 + 10 + 18 + 2);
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
  assert.strictEqual(CX.BY_ID.relic_ashwick.bit, 72);
  assert.strictEqual(CX.BY_ID.relic_emberheart.bit, 89);
  assert.strictEqual(CX.BY_ID.road_gloom.bit, 90);
  assert.strictEqual(CX.BY_ID.note_11.bit, 91);
});
test('유물 18개가 LW.RELICS와 같고 이름, 효과 줄, 이야기, 잠긴 조건을 데이터에서 읽는다', () => {
  assert.strictEqual(LW.RELICS.LIST.length, 18);
  assert.deepStrictEqual(plain(refs('relic')), plain(LW.RELICS.LIST.map((r) => r.id)));
  for (const r of LW.RELICS.LIST) {
    const e = CX.BY_ID['relic_' + r.id];
    assert.strictEqual(e.sec, 2, r.id);
    assert.strictEqual(e.name, r.name, r.id);
    assert.strictEqual(e.effect, r.desc, r.id);
    assert.strictEqual(e.text, r.lore, r.id);
    assert.strictEqual(e.cond, LW.RELICS.LOCKED_HINT, r.id);
  }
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
  for (const e of byGroup('road')) assert.ok(new RegExp("register\\('" + (e.art || e.ref) + "'").test(src), e.id);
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
  assert.deepStrictEqual(plain(byGroup('note').filter((e) => e.inRun).map((e) => e.ref)), ['2', '3', '4', '6', '7', '11']);
});

// ===== C2: 상태 모듈 =====

const env2 = makeEnv([...DATA_FILES, 'js/storage.js', 'js/codex.js']);
const LW2 = env2.LW;
const BIT = (g, r, second) => LW2.CODEX.BY_ID[g + '_' + r][second ? 'bit2' : 'bit'];
const ALL_CHARS = ['oren', 'hanui', 'sol', 'miru'];

// 메모리 저장소와 가짜 기록으로 격리된 인스턴스를 만든다
function mk(rec, opts) {
  const o = opts || {};
  const mem = { v: o.initial, saves: 0 };
  const records = { bestTime: 0, wins: 0, runs: 0, fullDawns: 0, ...(rec || {}) };
  const open = new Set(o.chars || ['oren']);
  const storage = o.storage || {
    load: () => mem.v,
    save: (x) => { mem.v = JSON.parse(JSON.stringify(x)); mem.saves++; }
  };
  const cx = LW2.createCodex({
    data: LW2.CODEX, evolutions: LW2.EVOLUTIONS, characters: LW2.CHARACTERS, waves: LW2.WAVES, events: LW2.EVENTS,
    storage, records: () => records, charUnlocked: (id) => open.has(id)
  });
  return { cx, mem, records, open };
}
const EVO_N = LW2.EVOLUTIONS.length;
const stages = (cx) => Array.from({ length: EVO_N }, (_, i) => cx.evoStage(i));
const Z32 = '0'.repeat(32);

test('저장 형식: 비트 n은 n >> 2번째 글자의 1 << (n & 3)', () => {
  const t = mk();
  t.cx.init();
  t.cx.merge('8');                                   // 비트 3
  t.cx.merge('01');                                  // 비트 4(둘째 글자의 1)
  t.cx.flush();
  assert.strictEqual(t.mem.v.bits, '81' + '0'.repeat(30));
  assert.ok(t.cx.has(3) && t.cx.has(4) && !t.cx.has(0) && !t.cx.has(5));
  const u = mk();
  u.cx.init();
  u.cx.merge('0'.repeat(31) + '8');                  // 비트 127(마지막 글자의 8)
  assert.ok(u.cx.has(127));
  assert.strictEqual(u.cx.bitsHex().length, 32);
  assert.strictEqual(u.cx.bitsHex().slice(-1), '8');
});
test('진화 단계 0, 1, 2, 3으로 오르고 되돌아가지 않는다', () => {
  const t = mk();
  const cx = t.cx;
  cx.beginRun('oren', true);
  assert.strictEqual(cx.evoStage(0), 0);
  cx.mark(BIT('weapon', 'ember'));
  assert.strictEqual(cx.evoStage(0), 1);
  assert.strictEqual(cx.evoStage(1), 0);
  cx.mark(BIT('evo', 'sunlance'));
  assert.strictEqual(cx.evoStage(0), 2);
  cx.mark(BIT('evo', 'sunlance', true));
  assert.strictEqual(cx.evoStage(0), 3);
  cx.mark(BIT('evo', 'sunlance'));
  cx.mark(BIT('weapon', 'ember'));
  assert.strictEqual(cx.evoStage(0), 3);
  cx.flush();
  const again = mk({}, { initial: t.mem.v });         // 다시 읽어도 같다
  assert.strictEqual(again.cx.evoStage(0), 3);
  assert.strictEqual(again.cx.evoStage(1), 0);
});
test('보스 단계: 만남 1, 처치 2', () => {
  const t = mk();
  t.cx.beginRun('oren', true);
  assert.deepStrictEqual([0, 1, 2].map((i) => t.cx.bossStage(i)), [0, 0, 0]);
  t.cx.markKill('queen', true);
  assert.deepStrictEqual([0, 1, 2].map((i) => t.cx.bossStage(i)), [0, 2, 0]);
  t.cx.mark(BIT('boss', 'colossus'));
  assert.strictEqual(t.cx.bossStage(0), 1);
});
test('markKill: 일반 적은 처치 비트, 모르는 id는 무시', () => {
  const t = mk();
  t.cx.beginRun('oren', true);
  t.cx.markKill('thief', false);
  t.cx.markKill('nobody', false);
  assert.ok(t.cx.has(BIT('enemy', 'thief')));
  assert.ok(!t.cx.has(BIT('enemy', 'mite')));
});
test('판 끝: 조합을 공짜로 열지 않는다(1.4.1). 8판을 해도 조합 공개는 0개', () => {
  const t = mk({}, { chars: ALL_CHARS });
  for (let n = 1; n <= 8; n++) { t.cx.beginRun(n % 2 ? 'oren' : 'hanui', true); t.cx.endRun(n % 2 ? 'oren' : 'hanui', false); }
  assert.deepStrictEqual(stages(t.cx), [0, 0, 0, 0, 0, 0, 0, 0]);
  assert.strictEqual(t.cx.recording(), false);
});
test('판 중: 무기와 짝 패시브 공개 비트를 mark하면 그 조합만 단계 2', () => {
  const t = mk();
  t.cx.beginRun('oren', true);
  t.cx.mark(BIT('weapon', 'ember'));
  t.cx.mark(BIT('evo', 'sunlance'));
  t.cx.endRun('oren', false);
  assert.deepStrictEqual(stages(t.cx), [2, 0, 0, 0, 0, 0, 0, 0]);
});
test('v1 저장값: 진화하지 않은 조합 공개는 한 번 닫고 v2로 저장한다(1.4.1)', () => {
  const bits = '0000cf70000000000000000000000000';                              // 조합 공개 8개(비트 18~25)와 햇살 화살비 달성(26)
  const t = mk({ runs: 30 }, { initial: { v: 1, bits: bits, seen: bits, retro: 1 } });
  t.cx.init();
  assert.deepStrictEqual(stages(t.cx), [3, 0, 0, 0, 0, 0, 0, 0]);
  assert.strictEqual(t.mem.v.v, 2);
  const w = mk({}, { initial: { v: 2, bits: bits, seen: bits, retro: 1 } });   // v2는 그대로 읽는다
  w.cx.init();
  assert.deepStrictEqual(stages(w.cx), [3, 2, 2, 2, 2, 2, 2, 2]);
});
test('판 끝: 완주한 등불지기의 새벽 비트, 지고 나가면 없음', () => {
  const t = mk({}, { chars: ALL_CHARS });
  t.cx.beginRun('sol', true); t.cx.endRun('sol', false);
  assert.ok(!t.cx.has(BIT('char', 'sol')));
  t.cx.beginRun('sol', true); t.cx.endRun('sol', true);
  assert.ok(t.cx.has(BIT('char', 'sol')));
  assert.ok(!t.cx.has(BIT('char', 'oren')));
});
test('beginRun: 등불의 불과 보석이 열리고 새 항목으로 센다', () => {
  const t = mk();
  t.cx.beginRun('oren', true);
  assert.ok(t.cx.has(BIT('road', 'lantern')) && t.cx.has(BIT('road', 'gem')));
  assert.strictEqual(t.cx.runNew(), 2);
  assert.ok(t.cx.isFresh('road_lantern'));
});
test('기록을 끈 판은 아무것도 바뀌지 않는다', () => {
  const t = mk();
  t.cx.init();
  const before = JSON.stringify(t.mem.v), savesBefore = t.mem.saves, hex = t.cx.bitsHex();
  t.cx.beginRun('oren', false);
  t.cx.mark(BIT('weapon', 'ember'));
  t.cx.markKill('mite', false);
  t.cx.markKill('colossus', true);
  t.cx.endRun('oren', true);
  t.cx.flush();
  assert.strictEqual(t.cx.bitsHex(), hex);
  assert.strictEqual(t.cx.runNew(), 0);
  assert.strictEqual(t.cx.toastNext(), '');
  assert.strictEqual(JSON.stringify(t.mem.v), before);
  assert.strictEqual(t.mem.saves, savesBefore);
  assert.deepStrictEqual(stages(t.cx), [0, 0, 0, 0, 0, 0, 0, 0]);
});

// 소급 해제. 시각은 WIN_TIME 600 기준(K = 2/3): 나방 40, 진흙 덩이 80, 포자 120, 투구병 160, 눈과 멧돼지 240, 까마귀 떼 100, 거인 200, 여왕 400, 마지막 560
const openSet = (cx, group) => plain(LW2.CODEX.ENTRIES.filter((e) => e.group === group && cx.has(e.bit)).map((e) => e.ref));
test('소급: 기록이 없으면 아무것도 열지 않고 한 번 했다고 적는다', () => {
  const t = mk();
  t.cx.init();
  assert.strictEqual(t.cx.bitsHex(), Z32);
  assert.strictEqual(t.mem.v.retro, 1);
  assert.strictEqual(t.cx.freshCount(), 0);
});
test('소급: 1판, 최고 60초', () => {
  const t = mk({ runs: 1, bestTime: 60 });
  t.cx.init();
  assert.deepStrictEqual(openSet(t.cx, 'road'), ['lantern', 'gem']);
  assert.deepStrictEqual(openSet(t.cx, 'weapon'), ['ember']);
  assert.deepStrictEqual(openSet(t.cx, 'enemy'), ['mite']);
  assert.deepStrictEqual(openSet(t.cx, 'passive'), []);
  assert.deepStrictEqual(stages(t.cx), [1, 0, 0, 0, 0, 0, 0, 0]);     // 조합 공개는 소급하지 않는다(1.4.1). 무기를 얻었으니 실마리
  assert.deepStrictEqual(openSet(t.cx, 'note'), ['1']);
  assert.strictEqual(t.cx.freshCount(), 0);
  assert.ok(!t.cx.isFresh('weapon_ember') && !t.cx.isFresh('note_1'));
});
test('소급: 5판, 최고 250초', () => {
  const t = mk({ runs: 5, bestTime: 250 });
  t.cx.init();
  assert.strictEqual(openSet(t.cx, 'weapon').length, 8);
  assert.strictEqual(openSet(t.cx, 'passive').length, 10);
  assert.deepStrictEqual(openSet(t.cx, 'road'), ['lantern', 'gem', 'chest', 'candle', 'oil', 'bell', 'light']);
  assert.deepStrictEqual(stages(t.cx), [1, 1, 1, 1, 1, 1, 1, 1]);     // 무기를 모두 얻었으니 실마리, 조합 공개는 소급하지 않는다
  assert.deepStrictEqual(openSet(t.cx, 'enemy').sort(), ['crow', 'mite', 'moth', 'mudling', 'rusthelm', 'spore']);
  assert.deepStrictEqual([0, 1, 2].map((i) => t.cx.bossStage(i)), [1, 0, 0]);
});
test('소급: 30판, 완주 2회, 완전한 새벽 1회, 등불지기 모두 열림', () => {
  const t = mk({ runs: 30, wins: 2, fullDawns: 1, bestTime: 600 }, { chars: ALL_CHARS });
  t.cx.init();
  assert.strictEqual(openSet(t.cx, 'enemy').length, 8);                // 심지 도둑은 열 수 없다
  assert.ok(!t.cx.has(BIT('enemy', 'thief')));
  assert.deepStrictEqual([0, 1, 2].map((i) => t.cx.bossStage(i)), [1, 1, 2]);
  assert.deepStrictEqual(stages(t.cx), [1, 1, 1, 1, 1, 1, 1, 1]);      // 조합 공개와 달성은 추정하지 않는다
  assert.deepStrictEqual(openSet(t.cx, 'note'), ['1', '5', '8', '9', '10']);
  assert.ok(!t.cx.has(BIT('road', 'brazier')) && !t.cx.has(BIT('road', 'flamepick')));
  assert.ok(!t.cx.has(BIT('char', 'oren')));                           // 등불지기별 새벽은 열 수 없다
  assert.strictEqual(t.cx.freshCount(0), 0);
  assert.strictEqual(t.cx.freshCount(1), 0);
});
test('소급: 두 번 불러도 같고, 다시 읽어도 다시 하지 않는다', () => {
  const t = mk({ runs: 5, bestTime: 250 });
  t.cx.init();
  const hex = t.cx.bitsHex(), saved = JSON.stringify(t.mem.v);
  assert.strictEqual(t.cx.retro(), false);
  assert.strictEqual(t.cx.bitsHex(), hex);
  t.records.runs = 99; t.records.bestTime = 600;                       // 기록이 늘어도 소급은 한 번뿐
  const again = mk(t.records, { initial: t.mem.v });
  again.cx.init();
  assert.strictEqual(again.cx.bitsHex(), hex);
  assert.strictEqual(JSON.stringify(again.mem.v), saved);
});
test('수첩: 기록에서 계산하고 파생 수첩은 다른 비트를 따른다', () => {
  const t = mk({ runs: 1 });
  t.cx.init();
  t.records.wins = 1;
  assert.strictEqual(t.cx.evalNotes(false), 1);                        // 8번 첫 새벽
  assert.ok(t.cx.isFresh('note_8'));
  t.cx.beginRun('oren', true);
  t.cx.markKill('thief', false);
  t.cx.markKill('colossus', true);
  t.cx.markKill('queen', true);
  t.cx.mark(BIT('road', 'brazier'));
  t.cx.mark(BIT('evo', 'halfmoon', true));
  t.cx.evalNotes(false);
  assert.deepStrictEqual(openSet(t.cx, 'note'), ['1', '2', '3', '4', '6', '7', '8']);
  t.open.add('hanui');
  t.cx.evalNotes(false);
  assert.ok(t.cx.has(BIT('note', '5')) && !t.cx.has(BIT('note', '9')));
  ALL_CHARS.forEach((c) => t.open.add(c));
  t.cx.evalNotes(false);
  assert.ok(t.cx.has(BIT('note', '9')));
});
test('수첩 1번: 이번 판을 끝내면 기록이 아직 안 올랐어도 열린다', () => {
  const t = mk();
  t.cx.beginRun('oren', true); t.cx.endRun('oren', false);
  assert.ok(t.cx.has(BIT('note', '1')));
});

test('저장 왕복: 다시 읽어도 열린 비트와 새 표시가 같다', () => {
  const t = mk();
  t.cx.beginRun('oren', true);
  t.cx.mark(BIT('weapon', 'ember'));
  t.cx.mark(BIT('passive', 'P2'));
  t.cx.flush();
  const u = mk({}, { initial: t.mem.v });
  u.cx.init();
  assert.strictEqual(u.cx.bitsHex(), t.cx.bitsHex());
  assert.strictEqual(u.cx.freshCount(), t.cx.freshCount());
  assert.ok(u.cx.isFresh('weapon_ember'));
  assert.ok(u.cx.clearFresh(1));
  assert.ok(!u.cx.isFresh('weapon_ember') && u.cx.isFresh('road_lantern'));
  const w = mk({}, { initial: u.mem.v });                              // 지운 뒤 저장되어 있다
  assert.ok(!w.cx.isFresh('weapon_ember') && w.cx.has(BIT('weapon', 'ember')));
  assert.strictEqual(w.cx.freshCount(4), 2);
});
test('저장 왕복: 실제 storage.js를 거쳐 lanternwake.v1.codex에 { v, bits, seen, retro }로 쓴다', () => {
  const cx = LW2.createCodex({
    data: LW2.CODEX, evolutions: LW2.EVOLUTIONS, characters: LW2.CHARACTERS, waves: LW2.WAVES, events: LW2.EVENTS,
    storage: { load: () => LW2.storage.loadCodex(), save: (o) => LW2.storage.saveCodex(o) },
    records: () => ({ bestTime: 0, wins: 0, runs: 0, fullDawns: 0 }), charUnlocked: () => false
  });
  cx.beginRun('oren', true);
  cx.mark(BIT('weapon', 'ember'));
  cx.flush();
  const o = JSON.parse(env2.store['lanternwake.v1.codex']);
  assert.deepStrictEqual(Object.keys(o).sort(), ['bits', 'retro', 'seen', 'v']);
  assert.strictEqual(o.v, 2);
  assert.strictEqual(o.retro, 1);
  assert.ok(/^[0-9a-f]{32}$/.test(o.bits) && /^[0-9a-f]{32}$/.test(o.seen));
  assert.deepStrictEqual(plain(LW2.storage.loadCodex()), o);
  assert.strictEqual(o.bits, cx.bitsHex());
  assert.notStrictEqual(o.bits, o.seen);                               // 새 항목은 seen에 없다
});
test('깨진 저장 값: 예외 없이 빈 상태로 읽는다', () => {
  env2.store['lanternwake.v1.codex'] = '깨진 값';
  assert.deepStrictEqual(plain(LW2.storage.loadCodex()), {});
  env2.store['lanternwake.v1.codex'] = '[1,2]';
  assert.deepStrictEqual(plain(LW2.storage.loadCodex()), {});
  delete env2.store['lanternwake.v1.codex'];
  assert.deepStrictEqual(plain(LW2.storage.loadCodex()), {});
  for (const bad of [null, undefined, 5, 'x', [], {}, { bits: 7 }, { bits: 'zz' }, { bits: null, seen: 'ff' }]) {
    const t = mk({}, { initial: bad });
    t.cx.init();
    assert.strictEqual(t.cx.bitsHex(), Z32, JSON.stringify(bad));
  }
  const t = mk({}, { initial: { bits: 'f', seen: 'xx', retro: 1 } });  // seen만 깨지면 본 것으로 읽는다
  t.cx.init();
  assert.ok(t.cx.has(0) && t.cx.has(3) && !t.cx.has(4));
  assert.strictEqual(t.cx.freshCount(), 0);
});
test('길이가 다른 16진수: 짧으면 0으로 채우고 길면 뒤를 그대로 보존한다', () => {
  const s = mk({}, { initial: { bits: '3', seen: '', retro: 1 } });
  s.cx.init();
  assert.ok(s.cx.has(0) && s.cx.has(1) && !s.cx.has(2));
  assert.strictEqual(s.cx.bitsHex(), '3' + '0'.repeat(31));
  s.cx.merge('0'.repeat(32) + 'abcdef');                                // 128비트 뒤(모르는 비트)가 있어도 받는다
  assert.strictEqual(s.cx.bitsHex(), '3' + '0'.repeat(31) + 'abcdef');
  const longBits = 'f' + '0'.repeat(30) + '8' + 'abcdef0123', longSeen = Z32 + 'ff';
  const t = mk({}, { initial: { bits: longBits, seen: longSeen, retro: 1 } });
  t.cx.init();
  assert.ok(t.cx.has(127));                                             // 예비 비트도 읽는다
  t.cx.beginRun('oren', true);
  t.cx.mark(BIT('weapon', 'ember'));
  t.cx.flush();
  assert.strictEqual(t.mem.v.bits.length, 42);
  assert.strictEqual(t.mem.v.bits.slice(32), 'abcdef0123');           // 모르는 비트 보존
  assert.strictEqual(t.mem.v.seen.slice(32), 'ff');
  assert.strictEqual(t.mem.v.bits.charAt(31), '8');
  const u = mk({}, { initial: t.mem.v });
  u.cx.init();
  assert.strictEqual(u.cx.bitsHex(), t.cx.bitsHex());
});
test('merge는 OR이고 새로 열린 것만 센다', () => {
  const t = mk({}, { initial: { bits: '5' + '0'.repeat(31), seen: '5' + '0'.repeat(31), retro: 1 } });
  t.cx.init();
  assert.strictEqual(t.cx.merge('3'), 1);                               // 5(비트 0, 2) | 3(비트 0, 1) = 7
  assert.strictEqual(t.cx.bitsHex(), '7' + '0'.repeat(31));
  assert.strictEqual(t.cx.merge('3'), 0);                               // 두 번 합쳐도 같다
  assert.strictEqual(t.cx.merge('zz'), 0);
  assert.strictEqual(t.cx.merge(5), 0);
  assert.strictEqual(t.cx.bitsHex(), '7' + '0'.repeat(31));
  t.cx.flush();
  assert.strictEqual(t.mem.v.bits, '7' + '0'.repeat(31));
  assert.strictEqual(t.mem.v.seen, '5' + '0'.repeat(31));               // 합쳐 들어온 비트는 이 기기에서 아직 안 본 것
  const m = mk(), n = mk();
  m.cx.init(); n.cx.init();
  m.cx.merge('a5'); n.cx.merge('5a'); m.cx.merge('5a'); n.cx.merge('a5');
  assert.strictEqual(m.cx.bitsHex(), n.cx.bitsHex());                    // 순서와 상관없다
});
test('알림 대기열: 조합 공개, 달성, 수첩만 문구가 있고 판당 4개까지', () => {
  const t = mk({}, { chars: ALL_CHARS });
  const cx = t.cx;
  cx.beginRun('oren', true);
  assert.strictEqual(cx.toastNext(), '');
  cx.mark(BIT('weapon', 'ember'));
  cx.mark(BIT('road', 'chest'));
  assert.strictEqual(cx.toastNext(), '');
  cx.mark(BIT('evo', 'sunlance'));
  cx.mark(BIT('evo', 'sunlance', true));
  cx.mark(BIT('evo', 'lanternring', true));
  cx.mark(BIT('evo', 'halfmoon', true));
  assert.strictEqual(cx.toastNext(), '도감: 햇살 화살비 조합을 알아냈다');
  assert.strictEqual(cx.toastNext(), '도감: 햇살 화살비를 기록했다');
  assert.strictEqual(cx.toastNext(), '도감: 꺼지지 않는 등불을 기록했다');
  assert.strictEqual(cx.toastNext(), '도감: 얼음 반달을 기록했다');
  assert.strictEqual(cx.toastNext(), '');
  cx.mark(BIT('evo', 'sanctuary'));                                      // 5번째는 버린다
  assert.strictEqual(cx.toastNext(), '');
  assert.ok(cx.has(BIT('evo', 'sanctuary')));
  cx.beginRun('oren', true);                                             // 다음 판에는 다시 4개
  cx.mark(BIT('road', 'brazier'));
  cx.evalNotes(false);
  assert.strictEqual(cx.toastNext(), '도감: 수첩 "화로 곁에서"');
  assert.strictEqual(cx.toastNext(), '도감: 수첩 "새 빛"');           // 앞 판의 달성이 이제 수첩 6번으로 평가된다
  assert.strictEqual(cx.toastNext(), '');
});
test('알림 문구: 받침에 따라 을, 를을 고른다', () => {
  const t = mk();
  t.cx.beginRun('oren', true);
  const names = plain(LW2.EVOLUTIONS.map((e) => e.name));
  LW2.EVOLUTIONS.forEach((e) => t.cx.mark(BIT('evo', e.id, true)));
  const out = [];
  let s;
  while ((s = t.cx.toastNext()) !== '') out.push(s);
  assert.strictEqual(out.length, 4);                                     // 판당 4개
  assert.ok(out[0].startsWith('도감: ' + names[0] + '를 '));
  assert.ok(out[1].startsWith('도감: ' + names[1] + '을 '));
  assert.ok(out[2].startsWith('도감: ' + names[2] + '를 '));
});
test('새 표시: 구획별로 세고 지운다', () => {
  const t = mk();
  t.cx.beginRun('oren', true);
  t.cx.mark(BIT('weapon', 'ember'));
  t.cx.mark(BIT('evo', 'sunlance'));
  t.cx.mark(BIT('evo', 'sunlance', true));                               // 같은 항목의 두 비트는 한 번만 센다
  t.cx.mark(BIT('boss', 'last'));
  assert.strictEqual(t.cx.freshCount(0), 1);
  assert.strictEqual(t.cx.freshCount(1), 1);
  assert.strictEqual(t.cx.freshCount(2), 0);                             // 유물 구획
  assert.strictEqual(t.cx.freshCount(3), 1);
  assert.strictEqual(t.cx.freshCount(4), 2);
  assert.strictEqual(t.cx.freshCount(), 5);
  t.cx.clearFresh(0);
  assert.strictEqual(t.cx.freshCount(0), 0);
  assert.strictEqual(t.cx.freshCount(), 4);
  t.cx.clearFresh();
  assert.strictEqual(t.cx.freshCount(), 0);
  assert.strictEqual(t.cx.clearFresh(), false);
});
test('unlock: 판 밖에서 유물 비트를 새 표시로 열고, 판 기록에는 세지 않는다', () => {
  const t = mk();
  t.cx.init();
  const b = BIT('relic', 'flint');
  assert.strictEqual(t.cx.has(b), false);
  assert.strictEqual(t.cx.unlock(b), true);
  assert.strictEqual(t.cx.unlock(b), false);                             // 두 번째는 아무것도 하지 않는다
  assert.strictEqual(t.cx.unlock(-1), false);
  assert.strictEqual(t.cx.unlock(999), false);
  assert.ok(t.cx.has(b) && t.cx.isFresh('relic_flint'));
  assert.strictEqual(t.cx.freshCount(2), 1);
  assert.strictEqual(t.cx.runNew(), 0);
  assert.strictEqual(t.cx.flush(), true);
  const u = mk({}, { initial: t.mem.v });
  assert.ok(u.cx.has(b) && u.cx.isFresh('relic_flint'));
  u.cx.clearFresh(2);
  assert.strictEqual(u.cx.freshCount(2), 0);
});
test('flush는 바뀐 것이 있을 때만 쓴다', () => {
  const t = mk();
  t.cx.init();
  const n = t.mem.saves;
  assert.strictEqual(t.cx.flush(), false);
  t.cx.beginRun('oren', true);
  assert.strictEqual(t.cx.flush(), true);
  assert.strictEqual(t.mem.saves, n + 1);
  assert.strictEqual(t.cx.flush(), false);
});
test('저장소가 예외를 던져도 판을 막지 않는다', () => {
  const bad = { load: () => { throw new Error('x'); }, save: () => { throw new Error('y'); } };
  const t = mk({ runs: 1 }, { storage: bad });
  t.cx.beginRun('oren', true);
  t.cx.mark(BIT('weapon', 'ember'));
  assert.strictEqual(t.cx.flush(), false);
  assert.ok(t.cx.has(BIT('weapon', 'ember')));
});
test('도감 모듈은 난수와 시계를 쓰지 않고 금지 기호가 없다', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js/codex.js'), 'utf8');
  for (const w of ['LW.rand', 'LW.fxRand', 'Math.random', 'Date.now', 'performance.now']) assert.ok(!src.includes(w), w);
  assert.ok(!/[·—]/.test(src));
});
test('LW.codex 전역은 로딩만으로 저장소를 쓰지 않는다', () => {
  const e = makeEnv([...DATA_FILES, 'js/storage.js', 'js/codex.js']);
  assert.strictEqual(typeof e.LW.codex.init, 'function');
  assert.ok(!('lanternwake.v1.codex' in e.store));
});

// ===== C3: 관찰(js/systems/codex-watch.js) =====

const env3 = makeEnv([...DATA_FILES, 'js/storage.js', 'js/codex.js', 'js/systems/codex-watch.js']);
const LW3 = env3.LW;
const B3 = (g, r, second) => LW3.CODEX.BY_ID[g + '_' + r][second ? 'bit2' : 'bit'];
// 가짜 판 상태와 격리된 도감, 관찰 인스턴스
function mkWatch(opt) {
  const o = opt || {};
  const mem = { v: undefined };
  const cx = LW3.createCodex({
    data: LW3.CODEX, evolutions: LW3.EVOLUTIONS, characters: LW3.CHARACTERS, waves: LW3.WAVES, events: LW3.EVENTS,
    storage: { load: () => mem.v, save: (x) => { mem.v = JSON.parse(JSON.stringify(x)); } },
    records: () => ({ bestTime: 0, wins: 0, runs: 0, fullDawns: 0 }), charUnlocked: (id) => id === 'oren'
  });
  const w = LW3.createCodexWatch({
    codex: cx, data: LW3.CODEX, evolutions: LW3.EVOLUTIONS,
    enabled: () => o.enabled !== false, on: () => o.on !== false, charId: () => o.char || 'oren'
  });
  cx.init();
  return { cx, w, mem };
}
function fakeG(over) {
  return Object.assign({
    weapons: [], passives: [], bossesSeen: [], chestsOpened: 0, won: false,
    mapStats: { candleBroken: 0, oil: 0, bell: 0, light: 0 },
    lanternStats: { brazierLit: 0, fireRecovered: 0 }
  }, over || {});
}
const wp = (id, lv, evolved) => ({ def: LW3.WEAPON_BY_ID[id], lv, evolved: !!evolved });
const ps = (id, lv) => ({ def: LW3.PASSIVE_BY_ID[id], lv });
const ROAD7 = ['chest', 'candle', 'oil', 'bell', 'light', 'brazier', 'flamepick'];

test('poll: 무기와 패시브를 얻으면 비트가 켜지고 진화는 단계 1이 된다', () => {
  const t = mkWatch();
  t.w.begin();
  t.w.poll(fakeG({ weapons: [wp('ember', 1)], passives: [ps('P5', 1)] }));
  assert.ok(t.cx.has(B3('weapon', 'ember')));
  assert.ok(t.cx.has(B3('passive', 'P5')));
  assert.ok(!t.cx.has(B3('weapon', 'orbit')));
  assert.strictEqual(t.cx.evoStage(0), 1);           // sunlance: 기반 무기 ember를 얻음
  assert.strictEqual(t.cx.evoStage(1), 0);
});
test('poll: 기반 무기와 짝 패시브를 함께 가지면 조합이 공개된다(단계 2)', () => {
  const t = mkWatch();
  t.w.begin();
  t.w.poll(fakeG({ weapons: [wp('ember', 3)], passives: [ps('P2', 1)] }));    // sunlance의 짝은 P2
  assert.strictEqual(t.cx.evoStage(0), 2);
  const u = mkWatch();
  u.w.begin();
  u.w.poll(fakeG({ weapons: [wp('ember', 3)], passives: [ps('P2', 0)] }));    // 레벨 0은 가진 것이 아니다
  assert.strictEqual(u.cx.evoStage(0), 1);
});
test('poll: 기반 무기가 Lv4가 되면 짝이 없어도 조합이 공개된다(1.4.1)', () => {
  const t = mkWatch();
  t.w.begin();
  t.w.poll(fakeG({ weapons: [wp('orbit', 3)] }));
  assert.strictEqual(t.cx.evoStage(1), 1);
  t.w.poll(fakeG({ weapons: [wp('orbit', 4)] }));
  assert.strictEqual(t.cx.evoStage(1), 2);
});
test('poll: 진화한 무기는 단계 3이고 되돌아가지 않는다', () => {
  const t = mkWatch();
  t.w.begin();
  t.w.poll(fakeG({ weapons: [wp('scythe', 8, true)], passives: [ps('P1', 1)] }));
  assert.strictEqual(t.cx.evoStage(3), 3);
  t.w.poll(fakeG());                                 // 무기를 잃은 상태를 봐도 유지
  assert.strictEqual(t.cx.evoStage(3), 3);
});
test('poll: 보스 만남은 새로 생긴 칸만 한 번씩 연다', () => {
  const t = mkWatch();
  t.w.begin();
  const g = fakeG();
  t.w.poll(g);
  assert.strictEqual(t.cx.bossStage(0), 0);
  g.bossesSeen = ['colossus'];
  t.w.poll(g);
  assert.strictEqual(t.cx.bossStage(0), 1);
  assert.strictEqual(t.cx.bossStage(1), 0);
  g.bossesSeen = ['colossus', 'queen'];
  t.w.poll(g);
  assert.strictEqual(t.cx.bossStage(1), 1);
  assert.strictEqual(t.cx.bossStage(2), 0);
});
test('poll: 상자, 촛대, 기름, 자석종, 정화의 빛, 봉화, 불꽃 집계가 등불과 길 항목을 연다', () => {
  const t = mkWatch();
  t.w.begin();
  assert.ok(t.cx.has(B3('road', 'lantern')) && t.cx.has(B3('road', 'gem')));    // 판 시작에 열림
  const g = fakeG();
  t.w.poll(g);
  for (const r of ROAD7) assert.ok(!t.cx.has(B3('road', r)), r);
  g.chestsOpened = 1; g.mapStats.candleBroken = 2; g.mapStats.oil = 1; g.mapStats.bell = 1; g.mapStats.light = 1;
  g.lanternStats.brazierLit = 1; g.lanternStats.fireRecovered = 3;
  t.w.poll(g);
  for (const r of ROAD7) assert.ok(t.cx.has(B3('road', r)), r);
});
test('그믐 숲: 그 맵에서 판을 시작하면 road_gloom, 새벽을 맞으면 note_11이 열리고 기본 맵과 패배는 열지 않는다', () => {
  const t = mkWatch();
  t.w.begin();
  t.w.poll(fakeG({ map: 'marsh' }));
  t.w.finish(fakeG({ map: 'marsh', won: true }));
  assert.ok(!t.cx.has(B3('road', 'gloom')) && !t.cx.has(B3('note', '11')));
  const u = mkWatch();
  u.w.begin();
  u.w.poll(fakeG({ map: 'gloom' }));
  assert.ok(u.cx.has(B3('road', 'gloom')));
  u.w.finish(fakeG({ map: 'gloom', won: false }));
  assert.ok(!u.cx.has(B3('note', '11')));
  const v = mkWatch();
  v.w.begin();
  v.w.finish(fakeG({ map: 'gloom', won: true }));
  assert.ok(v.cx.has(B3('road', 'gloom')) && v.cx.has(B3('note', '11')));
});
test('finish: 마지막으로 훑고 저장한다. 짝 패시브 없이 끝난 조합은 공개하지 않는다', () => {
  const t = mkWatch({ char: 'oren' });
  t.w.begin();
  t.w.finish(fakeG({ weapons: [wp('ember', 2)] }));
  assert.strictEqual(t.cx.evoStage(0), 1);           // 무기만 얻은 실마리 단계(1.4.1부터 판 끝 보장 없음)
  assert.strictEqual(t.cx.recording(), false);
  assert.ok(t.mem.v && t.mem.v.bits.length >= 32);   // flush됨
  const bits = t.mem.v.bits;
  t.w.finish(fakeG());                                // 기록이 끝난 뒤 다시 불러도 바뀌지 않는다
  assert.strictEqual(t.cx.bitsHex(), bits);
});
test('기록하지 않는 판과 도감을 쓰지 않는 실행은 아무것도 읽거나 쓰지 않는다', () => {
  const off = mkWatch({ on: false });
  off.w.begin();
  off.w.poll(fakeG({ weapons: [wp('ember', 8)], passives: [ps('P2', 1)], chestsOpened: 3 }));
  off.w.finish(fakeG({ weapons: [wp('ember', 8)] }));
  assert.strictEqual(off.cx.bitsHex(), Z32);
  const dis = mkWatch({ enabled: false });
  dis.w.begin();
  dis.w.poll(fakeG({ weapons: [wp('ember', 8)] }));
  assert.strictEqual(dis.cx.bitsHex(), Z32);
  assert.strictEqual(dis.cx.recording(), false);
});
test('판 상태를 바꾸지 않는다(poll, finish 전후 같음)', () => {
  const t = mkWatch();
  t.w.begin();
  const g = fakeG({ weapons: [wp('ember', 8), wp('orbit', 2)], passives: [ps('P2', 1), ps('P4', 3)], bossesSeen: ['colossus'], chestsOpened: 1 });
  const snap = () => JSON.stringify(g, (k, v) => (k === 'def' ? v.id : v));
  const before = snap();
  t.w.poll(g); t.w.finish(g);
  assert.strictEqual(snap(), before);
});
test('종류별 처치(markKill)는 기록하는 판에서만 비트를 켠다', () => {
  const t = mkWatch();
  t.cx.markKill('moth', false);                       // 판 시작 전(기록 꺼짐)
  assert.ok(!t.cx.has(B3('enemy', 'moth')));
  t.w.begin();
  t.cx.markKill('moth', false);
  t.cx.markKill('queen', true);
  assert.ok(t.cx.has(B3('enemy', 'moth')));
  assert.strictEqual(t.cx.bossStage(1), 2);
});
test('retroAgain: 로그인으로 기록이 늘면 더 열고, 늘지 않으면 저장하지 않는다', () => {
  const rec = { bestTime: 0, wins: 0, runs: 0, fullDawns: 0 };
  const mem = { v: undefined, saves: 0 };
  const cx = LW3.createCodex({
    data: LW3.CODEX, evolutions: LW3.EVOLUTIONS, characters: LW3.CHARACTERS, waves: LW3.WAVES, events: LW3.EVENTS,
    storage: { load: () => mem.v, save: (x) => { mem.v = JSON.parse(JSON.stringify(x)); mem.saves++; } },
    records: () => rec, charUnlocked: (id) => id === 'oren'
  });
  assert.strictEqual(cx.retroAgain(), false);          // init 전에는 아무것도 하지 않는다
  assert.strictEqual(mem.saves, 0);
  cx.init();
  assert.ok(!cx.has(B3('weapon', 'ember')));
  const s0 = mem.saves;
  assert.strictEqual(cx.retroAgain(), false);          // 기록이 그대로면 바뀌지 않는다
  assert.strictEqual(mem.saves, s0);
  rec.runs = 6; rec.bestTime = 200;                    // 로그인으로 계정 기록이 들어옴
  assert.strictEqual(cx.retroAgain(), true);
  assert.ok(cx.has(B3('weapon', 'ember')) && cx.has(B3('weapon', 'seed')) && cx.has(B3('road', 'chest')));
  assert.strictEqual(cx.evoStage(0), 1);               // 조합 공개는 소급하지 않는다(1.4.1). 무기만 얻은 단계
  const s1 = mem.saves;
  assert.strictEqual(cx.retroAgain(), false);
  assert.strictEqual(mem.saves, s1);
  assert.strictEqual(mem.v.retro, 1);
});
test('runBits: 이번 판에 처음 열린 비트만 담고 다음 판 시작에 비운다', () => {
  const t = mkWatch();
  assert.strictEqual(t.cx.runBits().length, 128);
  t.w.begin();
  const rb = t.cx.runBits();
  assert.strictEqual(rb[B3('road', 'lantern')], 1);          // 판 시작에 열린 것
  t.cx.markKill('moth', false);
  assert.strictEqual(rb[B3('enemy', 'moth')], 1);
  assert.strictEqual(rb[B3('enemy', 'mite')], 0);
  t.w.finish(fakeG({ weapons: [wp('ember', 2)], passives: [ps('P2', 1)] }));   // 마지막 훑기에서 무기와 짝 패시브로 조합 공개
  assert.strictEqual(rb[B3('evo', 'sunlance')], 1);
  t.w.begin();                                               // 다음 판 시작: 이미 열린 것은 다시 담지 않는다
  assert.strictEqual(rb[B3('enemy', 'moth')], 0);
  assert.strictEqual(rb[B3('road', 'lantern')], 0);
});
test('관찰 모듈은 난수와 시계를 쓰지 않고 금지 기호가 없다', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js/systems/codex-watch.js'), 'utf8');
  for (const w of ['LW.rand', 'LW.fxRand', 'Math.random', 'Date.now', 'performance.now']) assert.ok(!src.includes(w), w);
  assert.ok(!/[·—]/.test(src));
});
test('훅이 index.html과 게임 코드에 연결되어 있다', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const order = ['js/data/relics.js', 'js/data/lantern.js', 'js/data/codex.js', 'js/meta.js', 'js/codex.js', 'js/systems/skill.js', 'js/systems/codex-watch.js'];
  let at = -1;
  for (const f of order) { const i = html.indexOf('./' + f); assert.ok(i > at, f + ' 순서'); at = i; }
  assert.ok(fs.readFileSync(path.join(ROOT, 'js/weapons/behaviors.js'), 'utf8').includes('LW.codex.markKill('));
  const game = fs.readFileSync(path.join(ROOT, 'js/game.js'), 'utf8');
  for (const w of ['LW.codexWatch.begin()', 'LW.codexWatch.poll(run)', 'LW.codexWatch.finish(run)', 'LW.codex.flush()']) assert.ok(game.includes(w), w);
});

// ===== C4, C5: 화면(js/ui.js)의 정적 확인 =====

test('등불과 길 항목에는 이름이 있고 설계의 이름과 같다', () => {
  const want = { lantern: '등불의 불', gem: '보석', chest: '보물 상자', candle: '촛대', oil: '등잔 기름', bell: '자석종', light: '정화의 빛', brazier: '봉화', flamepick: '불꽃' };
  want.gloom = '그믐 숲';
  for (const e of byGroup('road')) assert.strictEqual(e.name, want[e.ref], e.ref);
  assert.strictEqual(byGroup('road').length, Object.keys(want).length);
});
test('도감 그림이 모두 있다: 무기, 패시브, 진화(아이콘), 적과 보스(적 그림), 등불과 길(이펙트 그림)', () => {
  const env = makeEnv(['js/config.js', 'js/art/kit.js', 'js/art/icons.js', 'js/art/enemies.js', 'js/art/fx.js']);
  const art = env.LW.ART;
  for (const g of ['weapon', 'passive', 'evo']) for (const e of byGroup(g)) assert.strictEqual(typeof art.icons[e.ref], 'function', e.id);
  for (const g of ['enemy', 'boss']) for (const e of byGroup(g)) assert.strictEqual(typeof art.enemies[e.ref], 'function', e.id);
  for (const e of byGroup('road')) assert.ok(art.fx[e.art || e.ref] && art.fx[e.art || e.ref].w > 0, e.id);
});
test('book 아이콘이 있고 도감 탭이 순위 탭 앞에 있다', () => {
  const env = makeEnv(['js/config.js', 'js/ui-icons.js']);
  assert.ok(env.LW.UI_ICONS.book && env.LW.UI_ICONS.book.d.length > 20);
  const ui = fs.readFileSync(path.join(ROOT, 'js/ui.js'), 'utf8');
  const a = ui.indexOf("id: 'codex', st: STATE.CODEX, icon: 'book'"), b = ui.indexOf("id: 'ranking', st: STATE.RANKING");
  assert.ok(a > 0 && b > a);
  assert.ok(/(var|let|const) tabOn = \[null, null, null, null, null\]/.test(ui));
});
test('CODEX 상태가 상태 목록(오버레이 열림, 메뉴 배경, 세로 끌기)에 들어 있다', () => {
  const game = fs.readFileSync(path.join(ROOT, 'js/game.js'), 'utf8');
  assert.ok(game.includes('LW.OVERLAY_STATES[s] === true) LW.input.onOverlayOpen'));
  assert.ok(/OVERLAY_STATES = Object\.freeze\(\{[^}]*GROWTH: true, CODEX: true/.test(fs.readFileSync(path.join(ROOT, 'js/config.js'), 'utf8')));
  assert.ok(fs.readFileSync(path.join(ROOT, 'js/render.js'), 'utf8').includes("run.state === STATE.CODEX && LW.ui.codexFrom !== STATE.PAUSED"));
  assert.ok(fs.readFileSync(path.join(ROOT, 'js/input.js'), 'utf8').includes("LW.game.state === STATE.CODEX"));
});
test('도감 화면 코드는 난수를 쓰지 않는다', () => {
  const ui = fs.readFileSync(path.join(ROOT, 'js/ui.js'), 'utf8');
  const a = ui.indexOf('// ===== 도감 ====='), b = ui.indexOf('ui.refreshBest();', a);
  assert.ok(a > 0 && b > a);
  const body = ui.slice(a, b);
  for (const w of ['LW.rand', 'LW.fxRand', 'Math.random']) assert.ok(!body.includes(w), w);
  assert.ok(!/[·—]/.test(body));
});

if (failed) { console.log(failed + '개 실패'); process.exit(1); }
console.log('모두 통과');
