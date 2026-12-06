#!/usr/bin/env node
// 결정론 기준선(REFACTOR-ESM.md 5장): 같은 시드의 봇 결과가 코드를 바꿔도 같은지 비교한다.
//
//   node tools/determinism.js record [--profile 이름]            프로필을 두 번씩 돌려 tools/determinism/baseline.json을 쓴다
//   node tools/determinism.js check [--quick] [--profile 이름]   기준선과 비교한다. 다르면 종료 코드 1
//
// 헤드리스 Chrome은 한 번에 1개만 띄운다(순차 실행). 임시 폴더의 잠금으로 두 실행이 겹치지 않게 한다.
// 정적 서버와 Chrome 실행은 tools/lib/chrome-run.js에 있다. Node 기본 모듈만 쓴다.
'use strict';

const fs = require('fs');
const path = require('path');
const { withServer, runAutotest, acquireLock } = require('./lib/chrome-run');

const BASELINE = path.join(__dirname, 'determinism', 'baseline.json');

// 5.2의 프로필. query는 autotest 주소 매개변수다.
const PROFILES = [
  { name: 'quick', query: 'autotest=90&bot=1&seed=1&start=200' },
  { name: 'early', query: 'autotest=120&bot=1&seed=2' },
  { name: 'naive', query: 'autotest=120&bot=naive&seed=3&char=hanui' },
  { name: 'late-all', query: 'autotest=80&bot=1&seed=4&build=all&god=1&start=520&char=sol' },
  { name: 'alt-meta', query: 'autotest=120&bot=1&seed=5&build=alt&god=1&start=300&char=miru&meta=max&skillforce=1' },
  { name: 'lantern', query: 'autotest=120&bot=1&seed=6&brazier=1&thief=1&start=100' },
  { name: 'nolantern', query: 'autotest=90&bot=1&seed=1&start=200&nolantern=1' },
  { name: 'rounds', query: 'autotest=60&rounds=2&dieat=20&seed=7' },
  { name: 'full', query: 'autotest=600&bot=1&seed=1' },
  // 그믐 숲(DESIGN-170-MAPS.md 9장). gloom은 맵 규칙과 웨이브 표, gloom-rounds는 판마다 맵 규칙 집계가 0에서 다시 시작하는지 본다
  { name: 'gloom', query: 'autotest=120&bot=1&seed=8&map=gloom&start=60' },
  { name: 'gloom-rounds', query: 'autotest=60&rounds=2&dieat=20&seed=9&map=gloom' }
];

// 5.3: 완전히 같아야 하는 필드(bot은 clientRunId, endedAt만 빼고 전체)
const STRICT = ['ok', 'reached', 'died', 'errors', 'gameTime', 'level', 'kills', 'enemiesActive',
  'maxEnemies', 'maxNormal', 'maxAreas', 'state', 'weapons', 'passives', 'skill', 'skillUses',
  'dmgBySlot', 'bossesSeen', 'eventsFired', 'spawned', 'chestsOpened', 'mapItems', 'lantern', 'carryLog',
  'bossActive', 'full', 'lastBossKilled', 'rounds', 'roundsDone', 'roundStarts', 'roundEnds', 'records',
  'bot', 'stateHash', 'rngProbe', 'map', 'mapRule'];
// 5.3: 두 번 실행이 같을 때만 비교하는 필드. 비워 둔다.
// fx(areaSkip 등)와 audioPlayed는 실제 시간과 화질에 기대 같은 코드를 돌려도 실행마다 달랐다. 두 번이 우연히 같아 기준선에 들어간
// 값이 check에서 실패했다(quick의 fx.areaSkip 188 / 196). 그래서 무시 필드로 다룬다.
const CONDITIONAL = [];
// 5.3: 무시하는 필드(avgUpdateMs, avgRenderMs, bench, snaps, account)는 위 목록에 없어 비교하지 않는다.
// bot 안에서 지우는 값(실행마다 다름. ver는 릴리스마다 바뀌는 버전 문자열이라 판 결과와 무관하다)
const BOT_IGNORE = [['summary', 'clientRunId'], ['summary', 'endedAt'], ['summary', 'ver']];
// record가 두 번 실행의 차이를 허용하는 추가 무시 목록: { 'JSON 경로': '이유' }. 이유 없이 넣지 않는다.
const EXTRA_IGNORE = {};

function pick(json) {
  const out = {};
  for (const k of STRICT) if (k in json) out[k] = JSON.parse(JSON.stringify(json[k]));
  if (out.bot && out.bot.summary) {
    for (const p of BOT_IGNORE) {
      let o = out.bot;
      for (let i = 0; i < p.length - 1 && o; i++) o = o[p[i]];
      if (o && typeof o === 'object') delete o[p[p.length - 1]];
    }
  }
  return out;
}

// 두 값의 차이 경로 목록: [{ path, a, b }]
function diff(a, b, p, out) {
  out = out || [];
  p = p || '';
  if (a === b) return out;
  const ta = a === null ? 'null' : Array.isArray(a) ? 'array' : typeof a;
  const tb = b === null ? 'null' : Array.isArray(b) ? 'array' : typeof b;
  if (ta !== tb || (ta !== 'object' && ta !== 'array')) {
    out.push({ path: p || '(root)', a, b });
    return out;
  }
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) diff(a[k], b[k], p ? (ta === 'array' ? p + '[' + k + ']' : p + '.' + k) : k, out);
  return out;
}

function show(v) {
  const s = JSON.stringify(v);
  return s === undefined ? '(없음)' : (s.length > 120 ? s.slice(0, 117) + '...' : s);
}

function ignored(pathStr) {
  return Object.keys(EXTRA_IGNORE).some((k) => pathStr === k || pathStr.startsWith(k + '.') || pathStr.startsWith(k + '['));
}

function parseArgs(argv) {
  const o = { cmd: argv[0], quick: false, profile: '' };
  for (let i = 1; i < argv.length; i++) {
    if (argv[i] === '--quick') o.quick = true;
    else if (argv[i] === '--profile') o.profile = argv[++i] || '';
    else throw new Error('알 수 없는 인자: ' + argv[i]);
  }
  if (o.cmd !== 'record' && o.cmd !== 'check') throw new Error('사용법: node tools/determinism.js record|check [--quick] [--profile 이름]');
  return o;
}

function selectProfiles(o) {
  let list = PROFILES;
  if (o.profile) list = PROFILES.filter((p) => p.name === o.profile);
  else if (o.quick) list = PROFILES.filter((p) => p.name === 'quick');
  if (!list.length) throw new Error('프로필 없음: ' + o.profile + ' (있는 것: ' + PROFILES.map((p) => p.name).join(', ') + ')');
  return list;
}

function printRunFailure(r) {
  console.log('  실행 실패: ' + r.error);
  for (const l of r.consoleLog) console.log('  [chrome] ' + l);
}

async function record(o, port) {
  const list = selectProfiles(o);
  const prev = fs.existsSync(BASELINE) ? JSON.parse(fs.readFileSync(BASELINE, 'utf8')) : { profiles: {} };
  let failed = 0;
  const results = {};
  for (const p of list) {
    console.log('[' + p.name + '] 기록 ' + p.query);
    const runs = [];
    for (let i = 0; i < 2; i++) {
      const r = await runAutotest(port, p.query);
      if (!r.json) { printRunFailure(r); break; }
      runs.push(r);
    }
    if (runs.length < 2) { failed++; continue; }
    const a = runs[0].json, b = runs[1].json;
    const problems = [];
    if (!a.ok) problems.push('ok가 false: ' + show(a.errors));
    if (!a.reached && !a.died) problems.push('목표에 도달하지도 사망하지도 않음');
    const pa = pick(a), pb = pick(b);
    const ds = diff(pa, pb).filter((d) => !ignored(d.path));
    const conditional = {};
    for (const k of CONDITIONAL) {
      if (diff(a[k], b[k]).length === 0) conditional[k] = a[k];
      else console.log('  ' + k + ': 두 번 실행이 달라 비교하지 않는다');
    }
    if (ds.length) {
      problems.push('두 번 실행이 다른 필드 ' + ds.length + '개');
      for (const d of ds.slice(0, 20)) console.log('  다름 ' + d.path + ': ' + show(d.a) + ' / ' + show(d.b));
    }
    if (problems.length) {
      failed++;
      console.log('[' + p.name + '] 실패: ' + problems.join('; '));
      continue;
    }
    results[p.name] = { query: p.query, strict: pa, conditional };
    console.log('[' + p.name + '] 두 번 일치 gameTime=' + a.gameTime + ' kills=' + a.kills + ' level=' + a.level + ' state=' + a.state +
      ' stateHash=' + a.stateHash + ' (' + runs[0].wallSec + '초, ' + runs[1].wallSec + '초)');
  }
  if (failed) { console.log('실패 ' + failed + '개: 기준선을 쓰지 않았다'); return 1; }
  const merged = Object.assign({}, prev.profiles, results);
  const out = {
    note: 'tools/determinism.js record가 만든 파일이다. 직접 고치지 않는다. 기능 변경으로 결과가 바뀌는 커밋은 같은 커밋에서 다시 기록한다.',
    ignored: EXTRA_IGNORE,
    profiles: {}
  };
  for (const p of PROFILES) if (merged[p.name]) out.profiles[p.name] = merged[p.name];
  fs.mkdirSync(path.dirname(BASELINE), { recursive: true });
  fs.writeFileSync(BASELINE, JSON.stringify(out, null, 1) + '\n');
  console.log('저장: ' + path.relative(process.cwd(), BASELINE));
  return 0;
}

async function check(o, port) {
  if (!fs.existsSync(BASELINE)) throw new Error('기준선이 없다: node tools/determinism.js record');
  const base = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
  const list = selectProfiles(o);
  let failed = 0;
  for (const p of list) {
    const exp = base.profiles[p.name];
    if (!exp) { console.log('[' + p.name + '] 실패: 기준선에 없다'); failed++; continue; }
    const r = await runAutotest(port, exp.query);
    if (!r.json) { console.log('[' + p.name + '] 실패'); printRunFailure(r); failed++; continue; }
    const ds = diff(pick(exp.strict), pick(r.json));
    for (const k of Object.keys(exp.conditional || {})) ds.push(...diff(exp.conditional[k], r.json[k], k));
    if (!ds.length) { console.log('[' + p.name + '] 통과 (' + r.wallSec + '초)'); continue; }
    failed++;
    console.log('[' + p.name + '] 실패: 다른 필드 ' + ds.length + '개');
    for (const d of ds.slice(0, 5)) console.log('  ' + d.path + ': 기대 ' + show(d.a) + ' / 실제 ' + show(d.b));
  }
  console.log(failed ? '결정론 검사 실패 ' + failed + '개' : '결정론 검사 통과 ' + list.length + '개');
  return failed ? 1 : 0;
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  const unlock = acquireLock('lw-determinism');
  const srv = await withServer();
  try {
    return o.cmd === 'record' ? await record(o, srv.port) : await check(o, srv.port);
  } finally {
    srv.close();
    unlock();
  }
}

main().then((code) => process.exit(code), (e) => { console.error('determinism: ' + e.message); process.exit(1); });
