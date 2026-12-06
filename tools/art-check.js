#!/usr/bin/env node
// 그림 모듈 검사(DESIGN-ART-CHARS.md A.2): js/art/*.js 를 vm 에서 실행하고, 기록용 가짜 ctx로
// 모든 그리기 함수를 모든 매개변수 조합으로 불러 계약 위반을 찾는다. Node 기본 모듈만 쓴다.
//
//   node tools/art-check.js [--only icons|chars|enemies|fx]
//
// 검사 항목: REQUIRED id 누락, 예외, save/restore 짝, 금지 API, 호출 수 상한, Math.random/Date/performance 사용.
// 실패(문제가 하나라도 있음)하면 종료 코드 1.
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const KINDS = ['icons', 'chars', 'enemies', 'fx'];
const FILES = ['kit', 'icons', 'chars', 'enemies', 'fx'];
const FORBID_CALL = ['drawImage', 'getImageData', 'createPattern', 'fillText', 'strokeText', 'measureText', 'putImageData'];
const FORBID_SET = ['shadowBlur', 'shadowColor', 'filter'];
// 유물 아이콘(r_<유물 id>, DESIGN-160-RELICS.md 1.4)이 모두 있어야 하는가. 없는 것은 색 원판과 첫 글자로 대신 그리므로 그림이 다 들어올 때까지 꺼 둔다.
const RELIC_ICONS_REQUIRED = false;
const ENEMY_R = { mite: 8, moth: 9, mudling: 14, spore: 12, rusthelm: 15, eye: 12, boar: 15, crow: 9, colossus: 36, queen: 32, last: 40, thief: 10 };
const BOSS = { colossus: 1, queen: 1, last: 1 };

function parseArgs(argv) {
  let only = '';
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--only') only = argv[++i] || '';
    else throw new Error('사용법: node tools/art-check.js [--only icons|chars|enemies|fx]');
  }
  if (only && KINDS.indexOf(only) < 0) throw new Error('--only 값은 ' + KINDS.join(', ') + ' 중 하나여야 한다');
  return { only };
}

// 기록용 가짜 ctx. 메서드 호출은 모두 세고, 금지 호출과 금지 속성 지정, save/restore 깊이를 기록한다.
function makeCtx() {
  const st = { calls: 0, depth: 0, minDepth: 0, forbidden: {}, names: {} };
  const props = {};
  const grad = { addColorStop() { st.calls++; } };
  const ctx = new Proxy({}, {
    get(_, p) {
      if (typeof p === 'symbol') return undefined;
      if (Object.prototype.hasOwnProperty.call(props, p)) return props[p];
      return (...args) => {
        st.calls++;
        if (FORBID_CALL.indexOf(p) >= 0) st.forbidden[p] = true;
        if (p === 'save') st.depth++;
        else if (p === 'restore') { st.depth--; if (st.depth < st.minDepth) st.minDepth = st.depth; }
        if (p === 'createLinearGradient' || p === 'createRadialGradient') return grad;
        return undefined;
      };
    },
    set(_, p, v) {
      if (FORBID_SET.indexOf(p) >= 0) st.forbidden[p] = true;
      props[p] = v;
      return true;
    }
  });
  return { ctx, st };
}

function loadArt(use) {
  const sb = { LW: {}, console };
  const m = Object.create(Math);
  m.random = () => { use.random++; return 0.5; };
  sb.Math = m;
  const RealDate = Date;
  sb.Date = new Proxy(RealDate, {
    get(t, p) { use.date++; return t[p]; },
    construct(t, a) { use.date++; return new t(...a); },
    apply(t, th, a) { use.date++; return t(...a); }
  });
  sb.performance = new Proxy({}, { get() { use.perf++; return () => 0; } });
  vm.createContext(sb);
  const rp = path.join(ROOT, 'js', 'data', 'relics.js');
  vm.runInContext(fs.readFileSync(rp, 'utf8'), sb, { filename: rp });      // 유물 id 목록(LW.RELICS)
  for (const f of FILES) {
    const p = path.join(ROOT, 'js', 'art', f + '.js');
    vm.runInContext(fs.readFileSync(p, 'utf8'), sb, { filename: p });
  }
  sb.LW.ART.RELIC_IDS = sb.LW.RELICS.LIST.map((r) => 'r_' + r.id);
  return sb.LW.ART;
}

// 상한: 아이콘 120, 일반 적 200, 보스 300, 캐릭터 400, 이펙트 80
function limitOf(kind, id) {
  if (kind === 'icons') return 120;
  if (kind === 'chars') return 400;
  if (kind === 'enemies') return BOSS[id] ? 300 : 200;
  return 80;
}

function main() {
  const opt = parseArgs(process.argv.slice(2));
  const use = { random: 0, date: 0, perf: 0 };
  const ART = loadArt(use);
  const kinds = opt.only ? [opt.only] : KINDS;
  const problems = [];
  const summary = [];

  function runOne(kind, id, label, fn) {
    const { ctx, st } = makeCtx();
    try { fn(ctx); } catch (e) { problems.push(`${kind} ${label}: 예외 ${e && e.message}`); return; }
    if (st.minDepth < 0) problems.push(`${kind} ${label}: restore가 save보다 많다`);
    if (st.depth !== 0) problems.push(`${kind} ${label}: save/restore 짝이 맞지 않는다(남은 깊이 ${st.depth})`);
    const bad = Object.keys(st.forbidden);
    if (bad.length) problems.push(`${kind} ${label}: 금지 API 사용 ${bad.join(', ')}`);
    const lim = limitOf(kind, id);
    if (st.calls > lim) problems.push(`${kind} ${label}: 호출 ${st.calls}회로 상한 ${lim}회를 넘었다`);
  }

  for (const kind of kinds) {
    const reg = ART[kind] || {};
    const req = ART.REQUIRED[kind];
    const ids = req.map((x) => (typeof x === 'string' ? x : x.id));
    const have = ids.filter((id) => reg[id]);
    const missing = ids.filter((id) => !reg[id]);
    summary.push(`${kind}: 등록 ${have.length}/${ids.length}` + (have.length === 0 ? ' (등록된 항목 없음)' : ''));
    if (missing.length) problems.push(`${kind} 필수 id 누락 ${missing.length}개: ${missing.join(', ')}`);

    if (kind === 'icons') {
      // 유물 아이콘: 등록된 것은 다른 아이콘과 같은 규칙으로 검사한다
      const rids = ART.RELIC_IDS, rhave = rids.filter((id) => reg[id]), rmiss = rids.filter((id) => !reg[id]);
      summary.push(`icons(유물): 등록 ${rhave.length}/${rids.length}` + (rmiss.length && !RELIC_ICONS_REQUIRED ? ' (없는 것은 대체 그림)' : ''));
      if (RELIC_ICONS_REQUIRED && rmiss.length) problems.push(`icons 유물 아이콘 누락 ${rmiss.length}개: ${rmiss.join(', ')}`);
      for (const id of rhave) runOne(kind, id, id, (ctx) => reg[id](ctx));
    }

    for (const id of have) {
      if (kind === 'icons') {
        runOne(kind, id, id, (ctx) => reg[id](ctx));
      } else if (kind === 'chars') {
        for (let view = 0; view < 2; view++) for (let step = 0; step < 2; step++) for (let blink = 0; blink < 2; blink++) {
          runOne(kind, id, `${id}(view ${view}, step ${step}, blink ${blink})`, (ctx) => reg[id](ctx, { view, step, blink }));
        }
      } else if (kind === 'enemies') {
        const r = ENEMY_R[id];
        for (const rr of [r, r * 1.5]) for (let frame = 0; frame < 2; frame++) {
          runOne(kind, id, `${id}(r ${rr}, frame ${frame})`, (ctx) => reg[id](ctx, rr, frame));
        }
      } else {
        const spec = req.find((x) => x.id === id), f = reg[id];
        if (!f || typeof f.draw !== 'function') { problems.push(`fx ${id}: draw 함수가 없다`); continue; }
        if (f.w !== spec.w || f.h !== spec.h || f.n !== spec.n) {
          problems.push(`fx ${id}: w,h,n 이 ${f.w},${f.h},${f.n} 이다(필요 ${spec.w},${spec.h},${spec.n})`);
        }
        for (let v = 0; v < spec.n; v++) runOne(kind, id, `${id}(v ${v})`, (ctx) => f.draw(ctx, v));
      }
    }
  }

  if (use.random) problems.push(`Math.random 호출 ${use.random}회`);
  if (use.date) problems.push(`Date 사용 ${use.date}회`);
  if (use.perf) problems.push(`performance 사용 ${use.perf}회`);

  for (const s of summary) console.log(s);
  for (const p of problems) console.log('문제: ' + p);
  console.log(problems.length ? `실패: 문제 ${problems.length}건` : '통과');
  process.exit(problems.length ? 1 : 0);
}

try { main(); } catch (e) { console.error(e.message); process.exit(1); }
