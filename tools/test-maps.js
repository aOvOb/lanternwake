// 맵 표와 런타임 검사(브라우저 없이 vm에서 실행): node tools/test-maps.js
// DESIGN-170-MAPS.md 10장 2단계: begin gloom 뒤 begin marsh가 원래 값과 깊은 비교로 같음, events 없음, waves 15줄.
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

function makeEnv() {
  const sandbox = { location: { search: '' }, URLSearchParams, console, isSecureContext: true, navigator: { userAgent: 'node' } };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const f of ['js/config.js', 'js/data/waves.js', 'js/data/lantern.js', 'js/data/maps.js', 'js/maps.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), sandbox, { filename: f });
  }
  return sandbox.LW;
}
// vm 안에서 만든 객체는 프로토타입이 달라 deepStrictEqual이 실패하므로 JSON으로 한 번 거른다
const plain = (o) => JSON.parse(JSON.stringify(o));

test('begin gloom 뒤 begin marsh가 LANTERN 표를 원래 값과 깊은 비교로 같게 돌린다', () => {
  const LW = makeEnv();
  const before = plain(LW.LANTERN);
  const brazierRef = LW.LANTERN.brazier, thiefRef = LW.LANTERN.thief;
  LW.maps.begin('gloom');
  assert.strictEqual(LW.LANTERN.brazier.first, 20);
  assert.strictEqual(LW.LANTERN.thief.every1, 11);
  LW.maps.begin('marsh');
  assert.deepStrictEqual(plain(LW.LANTERN), before);
  assert.strictEqual(LW.LANTERN.brazier, brazierRef, 'brazier 객체를 바꿔 끼우면 참조를 쥔 파일이 옛 표를 본다');
  assert.strictEqual(LW.LANTERN.thief, thiefRef, 'thief 객체를 바꿔 끼우면 참조를 쥔 파일이 옛 표를 본다');
});

test('gloom 값이 정확히 덮어쓰이고 덮어쓰지 않은 키는 원래 값이다', () => {
  const LW = makeEnv();
  const before = plain(LW.LANTERN);
  LW.maps.begin('gloom');
  const b = LW.LANTERN.brazier, t = LW.LANTERN.thief, o = LW.MAPS.gloom.lantern;
  for (const k in before.brazier) assert.strictEqual(b[k], k in o.brazier ? o.brazier[k] : before.brazier[k], 'brazier.' + k);
  for (const k in before.thief) assert.deepStrictEqual(plain(t[k]), plain(k in o.thief ? o.thief[k] : before.thief[k]), 'thief.' + k);
  assert.strictEqual(LW.LANTERN.on, before.on);
  assert.deepStrictEqual(plain(LW.LANTERN.flame), before.flame);
});

test('맵이 덮어쓰는 키는 모두 원래 LANTERN 표에 있는 키다(오타 방지)', () => {
  const LW = makeEnv();
  const o = LW.MAPS.gloom.lantern;
  for (const k in o.brazier) assert.ok(k in LW.LANTERN.brazier, 'brazier.' + k);
  for (const k in o.thief) assert.ok(k in LW.LANTERN.thief, 'thief.' + k);
  for (const g in o) assert.ok(g === 'brazier' || g === 'thief', 'lantern.' + g);
});

test('여러 번 오가도 기본 맵 값은 변하지 않는다', () => {
  const LW = makeEnv();
  const before = plain(LW.LANTERN);
  for (let i = 0; i < 5; i++) { LW.maps.begin('gloom'); LW.maps.begin('marsh'); }
  assert.deepStrictEqual(plain(LW.LANTERN), before);
  LW.maps.begin('gloom'); LW.maps.begin('모르는 맵');
  assert.strictEqual(LW.maps.id, 'marsh');
  assert.deepStrictEqual(plain(LW.LANTERN), before);
});

test('맵 표에 events 키가 없다(서버 check_run이 LW.EVENTS 시각으로 검사한다)', () => {
  const LW = makeEnv();
  for (const id of LW.MAPS.order) assert.ok(!('events' in LW.MAPS[id]), id);
});

test('gloom waves는 15줄이고 기본 표와 구간, 비율, 최소 수가 같고 mudling이 없다', () => {
  const LW = makeEnv();
  const gw = LW.MAPS.gloom.waves, dw = LW.WAVES;
  assert.strictEqual(gw.length, 15);
  assert.strictEqual(gw.length, dw.length);
  for (let i = 0; i < gw.length; i++) {
    assert.strictEqual(gw[i].from, dw[i].from, 'from ' + i);
    assert.strictEqual(gw[i].to, dw[i].to, 'to ' + i);
    assert.strictEqual(gw[i].rate, dw[i].rate, 'rate ' + i);
    assert.strictEqual(gw[i].minAlive, dw[i].minAlive, 'minAlive ' + i);
    assert.ok(!('mudling' in gw[i].weights), 'mudling ' + i);
    const sum = (w) => Object.keys(w).reduce((s, k) => s + w[k], 0);
    assert.ok(Math.abs(sum(gw[i].weights) - sum(dw[i].weights)) < 1e-9, '가중치 합 ' + i);
  }
});

test('maps.waves()는 기본 맵에서 LW.WAVES 자체, gloom에서 맵 표를 돌려준다', () => {
  const LW = makeEnv();
  assert.strictEqual(LW.maps.waves(), LW.WAVES);
  LW.maps.begin('gloom');
  assert.strictEqual(LW.maps.waves(), LW.MAPS.gloom.waves);
  LW.maps.begin('marsh');
  assert.strictEqual(LW.maps.waves(), LW.WAVES);
});

test('해금: 기본 맵은 항상 열려 있고 gloom은 승리 1회부터다', () => {
  const LW = makeEnv();
  assert.strictEqual(LW.maps.unlocked('marsh', 0), true);
  assert.strictEqual(LW.maps.unlocked('gloom', 0), false);
  assert.strictEqual(LW.maps.unlocked('gloom', 1), true);
  assert.strictEqual(LW.maps.unlocked('없는 맵', 0), true);
});

test('기본 맵의 바닥 그림 값은 예전 buildBg 상수와 같다', () => {
  const LW = makeEnv();
  const bg = LW.MAPS.marsh.bg;
  assert.strictEqual(bg.seed, 777);
  assert.strictEqual(bg.base, '#0b1418');
  assert.strictEqual(bg.blob.n, 6);
  assert.strictEqual(bg.grass.n, 16);
  assert.strictEqual(LW.MAPS.marsh.darkBase, 0.15);
});

console.log(failed ? '\n실패 ' + failed + '개' : '\n전부 통과');
process.exit(failed ? 1 : 0);
