#!/usr/bin/env node
// server/bounds.json의 자동 영역을 게임 데이터에서 다시 만든다. Node 기본 모듈만 쓴다.
//
//   node tools/gen-bounds.js [--out 파일] [--config 파일] [--util 파일] [--waves 파일] [--chars 파일] [--meta 파일] [--daily 파일] [--relics 파일]
//
// 읽는 값
//   js/config.js        LW.WIN_TIME(초), LW.VERSION
//   js/util.js          LW.xpReq(n)(레벨 n에서 n+1로 가는 경험치)
//   js/data/waves.js    LW.EVENTS 중 type이 'elite', 'boss'인 항목(t는 초)
//   js/data/characters.js  LW.CHARACTERS의 id 목록(chars)
//   js/data/meta.js     LW.META의 성장 요소 비용, 앞 칸, 불씨와 빛 공식(meta, DESIGN-META.md 7.5)
//   js/data/daily.js    LW.DAILY의 켜진 변형자 id 목록과 kpmMul(daily.mods, daily.kpmMul, DESIGN-132-BOARDS.md 3.5). 파일이 없으면 기존 daily 영역을 그대로 둔다
//   js/data/relics.js   LW.RELICS의 id 목록과 확률, 상한(relics, DESIGN-160-RELICS.md 3.3). 전부 자동 영역이다. 파일이 없으면 영역을 만들지 않는다(기능 꺼짐)
// 자동 영역: winMs, maxLevel, elites, bosses, lastBossT, xpToReach, chars, meta, relics
// 손으로 정하는 값(kpmMax, minRankedVersion, daily의 minVersion, bonus, bonusMinMs, graceSec, keepDays)은 기존 파일의 값을 그대로 둔다.
// 파일이 없으면 kpmMax는 분당 1200, minRankedVersion은 LW.VERSION으로 시작한다.
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const MAX_LEVEL = 200;       // DESIGN-ACCOUNT.md 6.2 range 검사의 레벨 상한
const MAX_MINUTES = 15;      // 분 단위 칸 수 상한(kpmMax 길이)
const DEFAULT_KPM_MAX = 1200;
const DIFFS = ['easy', 'normal', 'hard', 'hell'];   // 서버 DIFFS와 같다. 유물 확률 키는 이 안에 있어야 한다
// daily 영역의 손으로 정하는 값. 기존 파일에 없을 때만 쓰는 시작값이다.
const DAILY_MANUAL_DEFAULTS = { minVersion: '1.5.0', bonus: 60, bonusMinMs: 60000, graceSec: 21600, keepDays: 7 };

function parseArgs(argv) {
  const opt = {
    out: path.join(ROOT, 'server', 'bounds.json'),
    config: path.join(ROOT, 'js', 'config.js'),
    util: path.join(ROOT, 'js', 'util.js'),
    waves: path.join(ROOT, 'js', 'data', 'waves.js'),
    chars: path.join(ROOT, 'js', 'data', 'characters.js'),
    meta: path.join(ROOT, 'js', 'data', 'meta.js'),
    daily: path.join(ROOT, 'js', 'data', 'daily.js'),
    relics: path.join(ROOT, 'js', 'data', 'relics.js')
  };
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i] && argv[i].replace(/^--/, '');
    if (!(key in opt) || argv[i + 1] === undefined) {
      throw new Error('사용법: node tools/gen-bounds.js [--out 파일] [--config 파일] [--util 파일] [--waves 파일] [--chars 파일] [--meta 파일] [--daily 파일] [--relics 파일]');
    }
    opt[key] = path.resolve(argv[i + 1]);
  }
  return opt;
}

// 브라우저용 스크립트를 vm에서 순서대로 실행해 LW 객체를 얻는다.
function loadLW(files) {
  const sandbox = {
    location: { search: '' },
    URLSearchParams: URLSearchParams,
    isSecureContext: true,
    navigator: { userAgent: 'node' },
    console: console
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const f of files) {
    try {
      vm.runInContext(fs.readFileSync(f, 'utf8'), sandbox, { filename: f });
    } catch (e) {
      throw new Error(path.relative(ROOT, f) + ' 실행 실패: ' + e.message +
        ' (브라우저 전용 API를 더했다면 tools/gen-bounds.js의 sandbox에도 더해야 한다)');
    }
  }
  if (!sandbox.LW) throw new Error('LW 객체가 만들어지지 않았다');
  return sandbox.LW;
}

function buildAuto(LW) {
  if (!(LW.WIN_TIME > 0)) throw new Error('LW.WIN_TIME이 없다');
  if (typeof LW.xpReq !== 'function') throw new Error('LW.xpReq가 없다');
  const events = Array.isArray(LW.EVENTS) ? LW.EVENTS : [];
  const elites = [];
  const bosses = [];
  for (const ev of events) {
    if (!(ev.t >= 0)) throw new Error('이벤트 t가 숫자가 아니다: ' + JSON.stringify(ev));
    if (ev.type === 'elite') elites.push([ev.t, ev.n === undefined ? 1 : ev.n]);
    else if (ev.type === 'boss') bosses.push(ev.t);
  }
  elites.sort((a, b) => a[0] - b[0]);
  bosses.sort((a, b) => a - b);
  for (const e of elites) {
    if (!Number.isInteger(e[1]) || e[1] < 1) throw new Error('엘리트 마릿수가 정수가 아니다: ' + e);
  }
  const list = Array.isArray(LW.CHARACTERS) ? LW.CHARACTERS : [];
  const chars = list.map((c) => c && c.id);
  if (!chars.length || chars.some((id) => typeof id !== 'string' || !/^[a-z0-9_-]{1,16}$/.test(id)) ||
      new Set(chars).size !== chars.length) {
    throw new Error('LW.CHARACTERS의 id가 비었거나 형식이 틀렸거나 겹친다: ' + JSON.stringify(chars));
  }
  // xpToReach[L]: 레벨 1에서 레벨 L까지 올라가는 데 필요한 경험치 합(인덱스 0은 자리 채움)
  const xpToReach = [0, 0];
  for (let L = 2; L <= MAX_LEVEL; L++) xpToReach.push(xpToReach[L - 1] + LW.xpReq(L - 1));
  return {
    winMs: Math.round(LW.WIN_TIME * 1000),
    maxLevel: MAX_LEVEL,
    elites: elites,
    bosses: bosses,
    lastBossT: bosses.length ? bosses[bosses.length - 1] : 0,
    xpToReach: xpToReach,
    chars: chars,
    meta: buildMeta(LW.META)
  };
}

// 서버가 아는 성장 값: 비용, 앞 칸, 불씨 배율, 지급 공식. 효과 수치는 서버에 필요 없어 싣지 않는다.
function buildMeta(M) {
  if (!M || !Array.isArray(M.UP) || !Array.isArray(M.TREE)) throw new Error('LW.META가 없다(js/data/meta.js)');
  const up = {};
  for (const u of M.UP) {
    if (!/^[a-z0-9_]{1,16}$/.test(u.id) || up[u.id] || u.costs.length !== M.UP_MAX ||
        u.costs.some((c) => !Number.isInteger(c) || c <= 0)) throw new Error('강화 표가 틀렸다: ' + u.id);
    up[u.id] = u.costs.slice();
  }
  const tree = {};
  for (const t of M.TREE) {
    // 앞 칸은 표에서 먼저 나와야 한다(서버가 순서대로 검사한다)
    if (!/^[a-z0-9_]{1,16}$/.test(t.id) || t.id in tree || (t.prev !== '' && !(t.prev in tree))) {
      throw new Error('재주 표가 틀렸다: ' + t.id);
    }
    tree[t.id] = t.prev;
  }
  return {
    minVersion: M.minVersion,
    earn: M.earn,
    lux: M.lux,
    lvMax: M.lvMax, lvBase: M.lvBase, lvStep: M.lvStep,
    up: up,
    tree: tree,
    coinMul: M.coinMul,
    dailyCoinCap: M.dailyCoinCap, guestRunCap: M.guestRunCap
  };
}

// 오늘의 도전: 켜진 변형자 id(order 순서)와 kpmMul(1이 아닌 것만)을 게임 데이터에서 만든다.
function buildDaily(D) {
  if (!D || !D.mods || !Array.isArray(D.order)) throw new Error('LW.DAILY가 없다(js/data/daily.js)');
  const mods = [];
  const kpmMul = {};
  for (const id of D.order) {
    const m = D.mods[id];
    if (!/^[a-z0-9_]{1,16}$/.test(id) || mods.includes(id) || !m) throw new Error('변형자 id가 틀렸거나 겹친다: ' + id);
    if (m.on === false) continue;
    mods.push(id);
    if (m.kpmMul !== undefined && m.kpmMul !== 1) {
      if (!(m.kpmMul > 0)) throw new Error('kpmMul이 양수가 아니다: ' + id);
      kpmMul[id] = m.kpmMul;
    }
  }
  if (!mods.length) throw new Error('켜진 변형자가 없다');
  return { mods: mods, kpmMul: kpmMul };
}

// daily 영역 전체. 게임 데이터 파일이 있으면 자동 값과 손으로 정한 값을 합치고, 없으면 기존 영역을 그대로 둔다.
// 둘 다 없으면 null(기능 꺼짐).
function buildDailyArea(file, LW, old) {
  const prev = old.daily && typeof old.daily === 'object' ? old.daily : null;
  if (!fs.existsSync(file)) return prev;
  const out = buildDaily(LW.DAILY);
  for (const k of Object.keys(DAILY_MANUAL_DEFAULTS)) {
    out[k] = prev && prev[k] !== undefined ? prev[k] : DAILY_MANUAL_DEFAULTS[k];
  }
  return out;
}

// 유물: 서버가 아는 id 순서, 확률, 상한. 효과 수치와 문구는 서버에 필요 없어 싣지 않는다.
function buildRelics(R) {
  if (!R || !Array.isArray(R.LIST)) throw new Error('LW.RELICS가 없다(js/data/relics.js)');
  const ids = [];
  for (const r of R.LIST) {
    if (!r || typeof r.id !== 'string' || !/^[a-z0-9_]{1,16}$/.test(r.id) || ids.includes(r.id)) {
      throw new Error('유물 id가 틀렸거나 겹친다: ' + (r && r.id));
    }
    ids.push(r.id);
  }
  if (!ids.length) throw new Error('유물이 없다');
  if (!/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(String(R.minVersion))) throw new Error('유물 minVersion이 틀렸다: ' + R.minVersion);
  if (!Number.isInteger(R.equipMax) || R.equipMax < 1) throw new Error('유물 equipMax가 틀렸다: ' + R.equipMax);
  const permille = {};
  for (const k of Object.keys(R.dropPermille || {})) {
    const v = R.dropPermille[k];
    if (!DIFFS.includes(k) || !Number.isInteger(v) || v < 0 || v > 1000) throw new Error('유물 확률이 틀렸다: ' + k + '=' + v);
    permille[k] = v;
  }
  if (!Number.isInteger(R.dailyDropCap) || R.dailyDropCap < 0) throw new Error('유물 dailyDropCap이 틀렸다: ' + R.dailyDropCap);
  if (!Number.isInteger(R.dailyEvery) || R.dailyEvery < 1) throw new Error('유물 dailyEvery가 틀렸다: ' + R.dailyEvery);
  return {
    minVersion: R.minVersion, ids: ids, equipMax: R.equipMax, dropPermille: permille,
    dailyDropCap: R.dailyDropCap, dailyEvery: R.dailyEvery
  };
}

function readOld(file) {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
}

function readManual(file, LW) {
  let old = {};
  if (fs.existsSync(file)) old = JSON.parse(fs.readFileSync(file, 'utf8'));
  const kpmMax = Array.isArray(old.kpmMax) && old.kpmMax.length === MAX_MINUTES
    ? old.kpmMax : new Array(MAX_MINUTES).fill(DEFAULT_KPM_MAX);
  const minRankedVersion = typeof old.minRankedVersion === 'string' ? old.minRankedVersion : String(LW.VERSION);
  const out = { kpmMax: kpmMax, minRankedVersion: minRankedVersion };
  // 난이도별 분당 처치 상한(손으로 정한다, DESIGN-132-BOARDS.md 2.5). 있으면 그대로 보존한다.
  if (old.kpmMaxByDiff && typeof old.kpmMaxByDiff === 'object') out.kpmMaxByDiff = old.kpmMaxByDiff;
  return out;
}

// 키마다 한 줄. 배열은 한 줄에 붙여 쓴다.
function format(obj) {
  const lines = Object.keys(obj).map((k) => '  ' + JSON.stringify(k) + ': ' + JSON.stringify(obj[k]));
  return '{\n' + lines.join(',\n') + '\n}\n';
}

function main() {
  const opt = parseArgs(process.argv.slice(2));
  const hasDaily = fs.existsSync(opt.daily);
  const hasRelics = fs.existsSync(opt.relics);
  const LW = loadLW([opt.config, opt.util, opt.waves, opt.chars, opt.meta].concat(hasDaily ? [opt.daily] : [], hasRelics ? [opt.relics] : []));
  const auto = buildAuto(LW);
  const manual = readManual(opt.out, LW);
  const daily = buildDailyArea(opt.daily, LW, readOld(opt.out));
  const relics = hasRelics ? buildRelics(LW.RELICS) : null;
  const out = Object.assign(
    { _comment: '자동 영역(winMs부터 meta까지)은 tools/gen-bounds.js가 다시 쓴다. kpmMax, kpmMaxByDiff, minRankedVersion은 손으로 정한다. elites는 [t초, 마릿수]. meta는 DESIGN-META.md 7.5. daily는 mods, kpmMul이 자동이고 minVersion, bonus, bonusMinMs, graceSec, keepDays는 손으로 정한다(DESIGN-132-BOARDS.md 3.5). relics는 전부 자동이다(DESIGN-160-RELICS.md 3.3).' },
    auto, daily ? { daily: daily } : {}, relics ? { relics: relics } : {}, manual);
  const text = format(out);
  const same = fs.existsSync(opt.out) && fs.readFileSync(opt.out, 'utf8') === text;
  if (!same) {
    fs.mkdirSync(path.dirname(opt.out), { recursive: true });
    fs.writeFileSync(opt.out, text);
  }
  console.log((same ? 'unchanged ' : 'wrote ') + path.relative(process.cwd(), opt.out) +
    ': winMs=' + auto.winMs + ' elites=' + auto.elites.length + ' bosses=' + auto.bosses.length + ' chars=' + auto.chars.length);
}

try {
  main();
} catch (e) {
  console.error('gen-bounds: ' + e.message);
  process.exit(1);
}
