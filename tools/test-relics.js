// 유물 논리 검사(브라우저 없이 vm에서 실행): node tools/test-relics.js
// U1: js/data/relics.js의 목록, 문구, 확률 상수를 확인한다(DESIGN-160-RELICS.md 8.2의 1~3).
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

const sandbox = { LW: {}, console };
sandbox.window = sandbox;
vm.createContext(sandbox);
for (const f of ['js/data/relics.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), sandbox, { filename: f });
// vm 안에서 만든 객체는 프로토타입이 달라 deepStrictEqual이 실패하므로 JSON으로 한 번 거른다
const R = JSON.parse(JSON.stringify(sandbox.LW.RELICS));
const DIFFS = ['easy', 'normal', 'hard', 'hell'];
// 판 적용 스냅 칸 중 효과 수치를 받는 것(DESIGN-160-RELICS.md 6.1)
const FX_KEYS = ['hp', 'regen', 'oil', 'invuln', 'speed', 'brazierFire', 'lightTime', 'brazierLife', 'thiefHold',
  'flameLife', 'flameBonus', 'magnet', 'candleEvery', 'itemLife', 'eliteOil', 'rerolls', 'startCandle', 'heart'];

test('유물 18개, id 형식과 겹침 없음, fx 키 하나씩이고 목록 안', () => {
  assert.strictEqual(R.LIST.length, 18);
  const ids = R.LIST.map((r) => r.id);
  assert.ok(ids.every((id) => /^[a-z0-9_]{1,16}$/.test(id)), 'id 형식');
  assert.strictEqual(new Set(ids).size, ids.length, 'id 겹침');
  const keys = [];
  for (const r of R.LIST) {
    const k = Object.keys(r.fx);
    assert.strictEqual(k.length, 1, r.id + ' fx 키 수');
    assert.ok(FX_KEYS.includes(k[0]), r.id + ' fx 키 ' + k[0]);
    assert.ok(typeof r.fx[k[0]] === 'number' && r.fx[k[0]] !== 0, r.id + ' fx 값');
    keys.push(k[0]);
  }
  assert.strictEqual(new Set(keys).size, keys.length, 'fx 키가 유물마다 다르다');
  assert.deepStrictEqual(keys.slice().sort(), FX_KEYS.slice().sort(), '6.1의 18칸과 같다');
});

test('BY_ID가 목록과 같다', () => {
  assert.deepStrictEqual(Object.keys(R.BY_ID), R.LIST.map((r) => r.id));
  for (const r of R.LIST) assert.strictEqual(R.BY_ID[r.id].name, r.name);
});

test('이름, 효과 문구, 이야기, 그림 설명이 있고 이야기는 한 문장 60자 이하, 금지 문자 없음', () => {
  for (const r of R.LIST) {
    for (const k of ['name', 'desc', 'lore', 'art']) {
      assert.ok(typeof r[k] === 'string' && r[k].trim() !== '', r.id + ' ' + k);
      assert.ok(!/[·—]/.test(r[k]), r.id + ' ' + k + ' 가운뎃점, 긴 대시');
    }
    assert.ok(r.lore.length <= 60, r.id + ' 이야기 ' + r.lore.length + '자');
    assert.strictEqual((r.lore.match(/[.!?]/g) || []).length, 1, r.id + ' 이야기는 한 문장');
    assert.ok(/[.!?]$/.test(r.lore), r.id + ' 이야기 끝 문장부호');
  }
  assert.ok(!/[·—]/.test(R.LOCKED_HINT));
});

test('획득 상수: 확률 키가 난이도 표 안, equipMax 2', () => {
  assert.strictEqual(R.equipMax, 2);
  assert.strictEqual(R.minVersion, '1.6.0');
  assert.deepStrictEqual(R.dropPermille, { hard: 30, hell: 50 });
  for (const k of Object.keys(R.dropPermille)) {
    assert.ok(DIFFS.includes(k), k);
    assert.ok(Number.isInteger(R.dropPermille[k]) && R.dropPermille[k] >= 0 && R.dropPermille[k] <= 1000, k + ' 범위');
  }
  assert.strictEqual(R.dailyDropCap, 2);
  assert.strictEqual(R.dailyEvery, 3);
});

console.log(failed ? '\n실패 ' + failed + '개' : '\n전부 통과');
process.exit(failed ? 1 : 0);
