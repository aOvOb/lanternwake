// 오늘의 도전 변형자 데이터 검사(브라우저 없이 vm에서 실행): node tools/test-daily.js
// B1: js/data/daily.js의 id, 이름, 설명, 문자 규칙, 칸 이름과 값 형식을 확인한다.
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
for (const f of ['js/data/daily.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), sandbox, { filename: f });
const D = JSON.parse(JSON.stringify(sandbox.LW.DAILY));

const MULS = ['hp', 'spd', 'dmg', 'maxHp', 'magnet', 'eliteHp', 'xpNeed', 'kpmMul'];
const FLAGS = ['noMagnetBell', 'noOil', 'fixedChar', 'on'];
const ALLOWED = new Set(['name', 'desc', 'slots'].concat(MULS, FLAGS));
const SHIPPED = ['swift', 'tough', 'sharp', 'thinwick', 'oneblade', 'nomagnet', 'nooil', 'elite', 'slowgrow', 'fixedchar'];
const ids = Object.keys(D.mods);

test('출시 변형자 10개가 모두 있다', () => {
  assert.deepStrictEqual(ids.slice().sort(), SHIPPED.slice().sort());
  assert.ok(ids.every((id) => D.mods[id].on === true));
});
test('order가 mods의 id와 같고 겹치지 않는다', () => {
  assert.strictEqual(new Set(D.order).size, D.order.length, 'order에 같은 id가 있다');
  assert.deepStrictEqual(D.order.slice().sort(), ids.slice().sort());
});
test('id는 소문자 영문이다', () => {
  for (const id of ids) assert.ok(/^[a-z]+$/.test(id), id);
});
test('이름과 설명이 비어 있지 않다', () => {
  for (const id of ids) {
    const m = D.mods[id];
    assert.ok(typeof m.name === 'string' && m.name.trim(), id + ' 이름');
    assert.ok(typeof m.desc === 'string' && m.desc.trim(), id + ' 설명');
  }
});
test('이름이 서로 다르다', () => {
  assert.strictEqual(new Set(ids.map((id) => D.mods[id].name)).size, ids.length);
});
test('문구에 가운뎃점과 긴 대시가 없다', () => {
  for (const id of ids) for (const k of ['name', 'desc']) assert.ok(!/[·•・—―]/.test(D.mods[id][k]), id + '.' + k);
});
test('칸 이름이 정해진 목록 안이다', () => {
  for (const id of ids) for (const k of Object.keys(D.mods[id])) assert.ok(ALLOWED.has(k), id + '의 알 수 없는 칸 ' + k);
});
test('배율은 0보다 크고 1이 아닌 유한 수, 깃발은 true, slots는 1 이상 정수다', () => {
  for (const id of ids) {
    const m = D.mods[id];
    for (const k of MULS) if (k in m) assert.ok(typeof m[k] === 'number' && isFinite(m[k]) && m[k] > 0 && m[k] !== 1, id + '.' + k);
    for (const k of FLAGS) if (k in m) assert.strictEqual(typeof m[k], 'boolean', id + '.' + k);
    if ('slots' in m) assert.ok(Number.isInteger(m.slots) && m.slots >= 1, id + '.slots');
  }
});
test('변형자마다 효과 칸이 하나 이상 있다', () => {
  const EFFECT = MULS.filter((k) => k !== 'kpmMul').concat(['slots', 'noMagnetBell', 'noOil', 'fixedChar']);
  for (const id of ids) assert.ok(EFFECT.some((k) => k in D.mods[id]), id);
});

console.log(failed ? '\n실패 ' + failed + '개' : '\n통과');
process.exit(failed ? 1 : 0);
