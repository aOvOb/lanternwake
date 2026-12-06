// 계정 클라이언트 논리 검사(브라우저 없이 vm에서 실행): node tools/test-account.js
// js/config.js, util.js, storage.js, data/meta.js, meta.js, net.js, account.js 를 가짜 fetch, localStorage 와 함께 돌려
// 판 요약 형식, 오프라인 대기열, 시작 표, 재전송 중복, 401, 대기열 상한과
// 성장 동기화(성장 판의 표 건너뛰기, 오프라인 구매 올리기, 일부만 받은 구매 되돌리기, 게스트 판 옮기기, 옛 서버)를 확인한다.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ROOT = path.join(__dirname, '..');

// 가짜 서버: up 이 거짓이면 네트워크 오류, session 이 거짓이면 401. 받은 요청을 log 에 쌓는다.
function makeEnv(seed) {
  const store = Object.assign({}, seed || {});     // seed 는 미리 저장해 둘 localStorage 값
  const timers = [];
  const srv = { up: true, session: true, log: [], ticketSeq: 0, runs: {}, rev: 0,
    dailyDay: '2026-12-01', dailyMod: 'oneblade', dailyEnds: 4102444800, dailyNow: Math.floor(Date.now() / 1000) };
  // 가짜 서버의 성장 상태. metaOn 이 거짓이면 meta 를 모르는 옛 서버처럼 응답한다.
  srv.metaOn = true;
  srv.m = { coins: 0, coinsTotal: 0, xp: 0, up: {}, tree: [], treeRev: 0, guestRuns: 0 };
  const metaJson = () => ({ coins: srv.m.coins, coinsTotal: srv.m.coinsTotal, xp: srv.m.xp, up: srv.m.up, tree: srv.m.tree, treeRev: srv.m.treeRev, guestLeft: 50 - srv.m.guestRuns });
  const sandbox = {
    location: { search: '', pathname: '/', hash: '' },
    history: { replaceState() {} },
    URLSearchParams, AbortController, console, Date, Math, JSON, Uint8Array, Uint16Array, Promise,
    isSecureContext: true,
    navigator: { onLine: true, userAgent: 'node' },
    performance: { now: () => Date.now() },
    crypto: require('crypto').webcrypto,
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); }
    },
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearTimeout: () => {},
    document: { createElement: () => ({}) }
  };
  sandbox.window = sandbox;
  sandbox.addEventListener = () => {};
  sandbox.fetch = (url, init) => {
    const p = String(url).replace('./api/', '');
    const body = init.body ? JSON.parse(init.body) : null;
    srv.log.push({ method: init.method, path: p, body });
    const reply = (status, data) => Promise.resolve({
      ok: status >= 200 && status < 300, status, type: 'basic', text: () => Promise.resolve(JSON.stringify(data))
    });
    if (!srv.up) return Promise.reject(new TypeError('network'));
    if (p === 'health') return reply(200, { ok: true, version: 'x' });
    if (p === 'daily') {
      if (srv.dailyOff) return reply(404, { error: 'not_found' });
      return reply(200, { day: srv.dailyDay, mod: srv.dailyMod, char: '', endsAt: srv.dailyEnds, now: srv.dailyNow, bonus: 60, total: 3,
        me: srv.session ? srv.dailyMe : undefined });
    }
    if (!srv.session) return reply(401, { error: 'no_session' });
    if (p === 'me') {
      return reply(200, { user: { id: srv.uid || 7, nickname: '테스터', nicknameSet: true, createdAt: 1 },
        records: { bestTimeMs: 0, bestKills: 0, bestLevel: 0, wins: 0, runs: 0, fullDawns: 0 },
        settings: { sound: true, vibrate: true, dmgNumbers: true }, settingsRev: 0, imported: srv.imported !== false,
        meta: srv.metaOn ? metaJson() : undefined, relics: srv.relics });
    }
    if (p === 'me/import') return reply(200, { records: { bestTimeMs: 0, bestKills: 0, bestLevel: 0, wins: 0, runs: body.records.runs, fullDawns: 0 } });
    if (p === 'runs/tickets' && body.daily) {
      if (body.daily !== srv.dailyDay) return reply(409, { error: 'daily_changed' });
      if (srv.dailyFail) return reply(srv.dailyFail, { error: 'x' });
      const did = 'D' + (++srv.ticketSeq);
      (srv.dailyTickets = srv.dailyTickets || []).push(did);
      return reply(200, { tickets: [{ id: did, issuedAt: 1, expiresAt: 4102444800 }], daily: { day: srv.dailyDay, seed: 89130176, mod: srv.dailyMod, char: '' } });
    }
    if (p === 'runs/tickets') {
      const out = [];
      for (let i = 0; i < body.count; i++) {
        const id = 'T' + (++srv.ticketSeq);
        if (srv.cap) { while (srv.cap.length >= 6) srv.cap.shift(); srv.cap.push(id); }
        out.push({ id, issuedAt: 1, expiresAt: 4102444800 });
      }
      return reply(200, { tickets: out });
    }
    if (p === 'runs') {
      const M = sandbox.LW.META;
      const results = srv.omitResults ? [] : body.runs.map((r) => {
        if (srv.runs[r.clientRunId]) return { clientRunId: r.clientRunId, status: 'duplicate', first: 'ranked', rank: { time: 1, kills: 1 } };
        srv.runs[r.clientRunId] = r;
        let res;
        if (r.guest) {
          // 게스트 판: 평생 50판까지만 지급하고 순위와 기록에는 안 올린다
          if (srv.m.guestRuns >= 50) return { clientRunId: r.clientRunId, status: 'unranked', reason: 'guest_limit' };
          srv.m.guestRuns++;
          res = { clientRunId: r.clientRunId, status: 'unranked', reason: 'guest' };
        } else if (r.daily) {
          res = r.ticket && srv.dailyTickets && srv.dailyTickets.indexOf(r.ticket) >= 0
            ? { clientRunId: r.clientRunId, status: 'ranked', rank: { time: 3 }, daily: r.daily.day, bonus: 60 }
            : { clientRunId: r.clientRunId, status: 'unranked', reason: 'no_ticket' };
        } else if (r.grow > 0) res = { clientRunId: r.clientRunId, status: 'unranked', reason: 'grown' };
        else if (r.relics && r.relics.length > 0) res = { clientRunId: r.clientRunId, status: 'unranked', reason: 'relic' };
        else res = { clientRunId: r.clientRunId, status: r.ticket ? 'ranked' : 'unranked', reason: r.ticket ? undefined : 'no_ticket', rank: { time: 3, kills: 2 } };
        if (srv.metaOn) {
          res.coins = M.coinsOf(r, r.grow > 0 && srv.m.tree.indexOf('c2') >= 0 ? 1.1 : 1); res.lux = M.luxOf(r);
          srv.m.coins += res.coins; srv.m.coinsTotal += res.coins; srv.m.xp += res.lux;
        }
        if (srv.relicDrop && srv.relicDrop[r.clientRunId]) res.relic = srv.relicDrop[r.clientRunId];     // 서버가 이 판에 유물을 줬다
        return res;
      });
      return reply(200, { results, relics: srv.runRelics, records: { bestTimeMs: 1000, bestKills: 5, bestLevel: 2, wins: 0, runs: body.runs.length, fullDawns: 0 }, meta: srv.metaOn ? (srv.runMeta || metaJson()) : undefined });
    }
    if (p === 'me/meta') {
      if (!srv.metaOn) return reply(404, { error: 'not_found' });
      if (srv.duringMeta) { const f = srv.duringMeta; srv.duringMeta = null; f(); }     // 요청이 나가 있는 동안 일어나는 일
      // 서버 규칙: 강화는 id 순서로 살 수 있는 데까지, 재주는 treeRev 가 더 클 때만 바꾼다
      const M = sandbox.LW.META, m = srv.m;
      for (const u of M.UP) {
        const want = Math.min((body.up || {})[u.id] || 0, M.UP_MAX);
        let lv = m.up[u.id] || 0;
        while (lv < want && m.coins >= u.costs[lv]) { m.coins -= u.costs[lv]; lv++; }
        if (lv > 0) m.up[u.id] = lv;
      }
      if (Array.isArray(body.tree) && body.treeRev > m.treeRev) {
        const c = M.clean({ tree: body.tree });
        if (c.tree.length === body.tree.length && c.tree.length <= M.levelOf(m.xp)) { m.tree = c.tree; m.treeRev = body.treeRev; }
      }
      return reply(200, { meta: metaJson() });
    }
    if (p === 'auth/logout') return reply(srv.logoutStatus || 200, srv.logoutStatus ? { error: 'x' } : { ok: true });
    if (p.indexOf('leaderboard') === 0) {
      return reply(200, { entries: [{ rank: 1, nickname: '테스터', timeMs: 90000, kills: 40, fullDawn: false }, { rank: 2, nickname: '다른사람', timeMs: 80000, kills: 30, fullDawn: false }],
        me: { rank: 1, timeMs: 90000, kills: 40 }, updatedAt: 5 });
    }
    return reply(404, { error: 'not_found' });
  };
  vm.createContext(sandbox);
  for (const f of ['js/config.js', 'js/util.js', 'js/storage.js', 'js/data/meta.js', 'js/data/relics.js', 'js/meta.js', 'js/data/daily.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), sandbox, { filename: f });
  }
  sandbox.LW.game = { state: 'TITLE', daily: null, diff: 'normal' };
  sandbox.LW.game.start = function (d) { this.daily = d || null; sandbox.LW.account.onRunStart(); this.state = 'PLAYING'; };
  sandbox.LW.curChar = () => ({ id: 'oren' });   // 판 요약의 char 필드용(characters.js 는 싣지 않는다)
  sandbox.LW.audio = { applySettings() {} };
  sandbox.LW.quality = { apply() {}, level: 0 };
  for (const f of ['js/net.js', 'js/account.js', 'js/daily.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), sandbox, { filename: f });
  }
  return { LW: sandbox.LW, srv, store, timers };
}

// g.runStat 을 가진 가짜 게임 상태
function fakeGame(opts) {
  const runStat = { kpm: new Uint16Array(15), lvm: new Uint8Array(15), minute: 0, elites: 0, bosses: 0 };
  const g = Object.assign({ time: 100, kills: 0, level: 1, won: false, full: false, runStat }, opts || {});
  return g;
}
const tick = () => new Promise((r) => setImmediate(r));
async function settle() { for (let i = 0; i < 20; i++) await tick(); }

let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log('통과  ' + name); }
  catch (e) { console.log('실패  ' + name + '\n' + (e && e.stack || e)); process.exitCode = 1; }
}

(async function main() {
  await test('로컬 기록: 옛 형식(era 없음)은 시간과 처치를 2/3로 바꾸고 원본 키를 남기며 한 번만 바꾼다', async () => {
    const { LW, store } = makeEnv();
    const old = JSON.stringify({ bestTime: 300, bestKills: 100, bestLevel: 20, wins: 1, runs: 7, fullDawns: 0 });
    store['lanternwake.v1.records'] = old;
    const r = LW.storage.loadRecords();
    assert.strictEqual(r.bestTime, 200);
    assert.strictEqual(r.bestKills, 66);
    assert.strictEqual(r.bestLevel, 20);
    assert.strictEqual(r.runs, 7);
    assert.strictEqual(r.era, 2);
    assert.strictEqual(store['lanternwake.v1.records.era1'], old);
    const r2 = LW.storage.loadRecords();
    assert.strictEqual(r2.bestTime, 200, '두 번 읽어도 다시 줄지 않는다');
    assert.strictEqual(store['lanternwake.v1.records.era1'], old);
  });

  await test('로컬 기록: 롤백 뒤 재배포로 era가 사라져도 이미 변환된 값은 2/3를 다시 적용하지 않는다', async () => {
    const { LW, store } = makeEnv();
    const old = JSON.stringify({ bestTime: 300, bestKills: 100, bestLevel: 20, wins: 1, runs: 7, fullDawns: 0 });
    store['lanternwake.v1.records'] = old;
    LW.storage.loadRecords();                       // 첫 변환: 200, 66
    // 롤백한 옛 판이 era 없이 변환된 값을 그대로 다시 저장한 상태
    store['lanternwake.v1.records'] = JSON.stringify({ bestTime: 200, bestKills: 66, bestLevel: 20, wins: 1, runs: 8, fullDawns: 0 });
    const r = LW.storage.loadRecords();
    assert.strictEqual(r.bestTime, 200, '시간은 다시 줄지 않는다');
    assert.strictEqual(r.bestKills, 66, '처치도 다시 줄지 않는다');
    assert.strictEqual(r.runs, 8);
    assert.strictEqual(r.era, 2);
    assert.strictEqual(store['lanternwake.v1.records.era1'], old, '원본은 덮어쓰지 않는다');
    // 롤백한 옛 판에서 원본보다 더 오래 버텨 기록을 넘겼으면 그 값은 15분 판 기준이므로 변환한다
    store['lanternwake.v1.records'] = JSON.stringify({ bestTime: 600, bestKills: 40, bestLevel: 25, wins: 1, runs: 9, fullDawns: 0 });
    const r3 = LW.storage.loadRecords();
    assert.strictEqual(r3.bestTime, 400);
    assert.strictEqual(r3.bestKills, 40, '처치는 원본의 2/3 이하라 그대로');
  });

  await test('판 요약: 패배 판 형식(kpm 합 == kills, lvm 비감소, 마지막 == level)', async () => {
    const { LW } = makeEnv();
    const g = fakeGame({ time: 125.4, kills: 7, level: 4 });
    g.runStat.kpm[0] = 3; g.runStat.kpm[1] = 2; g.runStat.kpm[2] = 2;
    g.runStat.minute = 2; g.runStat.lvm[0] = 2; g.runStat.lvm[1] = 3;
    const s = LW.account.buildSummary(g);
    assert.strictEqual(s.timeMs, 125400);
    assert.strictEqual(s.kpm.length, 3);
    assert.strictEqual(s.kpm.reduce((a, b) => a + b, 0), 7);
    assert.deepStrictEqual(Array.from(s.lvm), [2, 3, 4]);   // vm 안의 배열은 프로토타입이 달라 복사해서 비교한다
    assert.strictEqual(s.won, false);
    assert.ok(/^[A-Za-z0-9-]{8,64}$/.test(s.clientRunId));
    assert.ok(Array.isArray(s.kpm) && Array.isArray(s.lvm));
  });

  await test('판 요약: 승리 판의 timeMs 는 g.time 과 상관없이 정확히 LW.WIN_TIME * 1000(리뷰 B6)', async () => {
    const { LW } = makeEnv();
    const g = fakeGame({ time: LW.WIN_TIME + 0.0167, kills: 9, level: 30, won: true, full: true });
    g.runStat.kpm[9] = 9; g.runStat.minute = 9;
    for (let i = 0; i < 9; i++) g.runStat.lvm[i] = Math.min(30, i + 5);
    const s = LW.account.buildSummary(g);
    assert.strictEqual(s.timeMs, LW.WIN_TIME * 1000);
    assert.strictEqual(s.kpm.length, Math.ceil(LW.WIN_TIME / 60));
    assert.strictEqual(s.lvm.length, Math.ceil(LW.WIN_TIME / 60));
    assert.strictEqual(s.lvm[s.lvm.length - 1], 30);
    assert.strictEqual(s.fullDawn, true);
  });

  await test('판 요약: 분 경계에 딱 걸린 판(60.000초)은 길이 1이고 처치가 합쳐진다', async () => {
    const { LW } = makeEnv();
    const g = fakeGame({ time: 60, kills: 5, level: 2 });
    g.runStat.kpm[0] = 3; g.runStat.kpm[1] = 2; g.runStat.minute = 1; g.runStat.lvm[0] = 2;
    const s = LW.account.buildSummary(g);
    assert.strictEqual(s.timeMs, 60000);
    assert.strictEqual(s.kpm.length, 1);
    assert.strictEqual(s.kpm[0], 5);
    assert.strictEqual(s.lvm[0], 2);
  });

  // 로그인 상태까지 만든다(me 확인과 표 채우기)
  async function loggedIn(seed) {
    const env = makeEnv(seed);
    await env.LW.account.init();
    await env.LW.net.health();
    await env.LW.account.onOnline();
    await settle();
    assert.strictEqual(env.LW.account.loggedIn, true);
    return env;
  }

  await test('로그인 뒤 미리 받은 표가 5장 채워진다', async () => {
    const { LW, srv } = await loggedIn();
    assert.strictEqual(LW.account.ticketCount(), 5);
    assert.strictEqual(srv.log.filter((l) => l.path === 'runs/tickets')[0].body.count, 5);
  });

  await test('온라인 판: 새 표가 있으면 새 표를 쓰고 미리 받은 표는 돌려놓는다', async () => {
    const { LW, srv } = await loggedIn();
    const A = LW.account;
    A.onRunStart();
    await settle();                                  // 새 표 응답 도착
    const before = A.ticketCount();                  // 하나는 예약으로 빠져 있다
    assert.strictEqual(before, 4);
    A.onRunEnd(fakeGame({ time: 40, kills: 3, level: 2 }));
    await settle();
    const posted = srv.log.filter((l) => l.path === 'runs').pop().body.runs[0];
    assert.ok(/^T\d+$/.test(posted.ticket), '표가 붙어야 한다');
    assert.strictEqual(A.ticketCount(), 5, '쓰지 않은 표는 풀로 돌아와 5장');
    assert.strictEqual(A.queueCount(), 0);
    assert.ok(A.resultLine.indexOf('순위 반영') === 0, A.resultLine);
  });

  await test('오프라인으로 3판: 대기열이 3개, 온라인이 되면 한 번에 올라가고 모두 표가 붙어 ranked', async () => {
    const { LW, srv } = await loggedIn();
    const A = LW.account;
    srv.up = false; LW.net.up = false;
    for (let i = 0; i < 3; i++) {
      A.onRunStart();
      A.onRunEnd(fakeGame({ time: 40 + i, kills: 3 + i, level: 2 }));
      await settle();
    }
    assert.strictEqual(A.queueCount(), 3);
    assert.ok(A.resultLine.indexOf('오프라인') === 0, A.resultLine);
    srv.log.length = 0; srv.up = true;
    await A.onOnline();
    await settle();
    assert.strictEqual(A.queueCount(), 0);
    const posts = srv.log.filter((l) => l.path === 'runs');
    assert.strictEqual(posts.length, 1, '한 요청에 모두 올라간다');
    assert.strictEqual(posts[0].body.runs.length, 3);
    for (const r of posts[0].body.runs) assert.ok(r.ticket, '미리 받은 표가 붙어 있어야 한다');
    assert.strictEqual(new Set(posts[0].body.runs.map((r) => r.ticket)).size, 3, '표는 판마다 다르다');
  });

  await test('표를 다 쓴 뒤 오프라인 판은 ticket null 로 올라간다(서버가 unranked 로 처리)', async () => {
    const { LW, srv } = await loggedIn();
    const A = LW.account;
    srv.up = false; LW.net.up = false;
    for (let i = 0; i < 6; i++) { A.onRunStart(); A.onRunEnd(fakeGame({ time: 40, kills: 3, level: 2 })); }
    await settle();
    srv.up = true; srv.log.length = 0;
    await A.onOnline(); await settle();
    const tickets = srv.log.filter((l) => l.path === 'runs')[0].body.runs.map((r) => r.ticket);
    assert.strictEqual(tickets.filter((t) => t).length, 5);
    assert.strictEqual(tickets.filter((t) => !t).length, 1);
  });

  await test('같은 판을 다시 보내 duplicate 가 와도 대기열에서 지운다(멱등)', async () => {
    const { LW, srv } = await loggedIn();
    const A = LW.account;
    A.onRunStart(); A.onRunEnd(fakeGame({ time: 40, kills: 3, level: 2 })); await settle();
    const sent = srv.log.filter((l) => l.path === 'runs')[0].body.runs[0];
    assert.strictEqual(A.queueCount(), 0);
    // 서버가 이미 받은 id 를 가진 항목이 대기열에 다시 들어온 상황
    srv.up = false; LW.net.up = false;
    A.onRunStart(); A.onRunEnd(fakeGame({ time: 41, kills: 3, level: 2 })); await settle();
    const second = A.queueCount();
    assert.strictEqual(second, 1);
    srv.runs[Object.keys(srv.runs).pop()] = true;      // 받은 것으로 표시
    srv.up = true;
    await A.onOnline(); await settle();
    assert.strictEqual(A.queueCount(), 0);
    assert.ok(sent.clientRunId);
  });

  await test('401 이면 게스트로 돌아가되 대기열은 uid 별로 남는다', async () => {
    const { LW, srv, store } = await loggedIn();
    const A = LW.account;
    srv.up = false; LW.net.up = false;
    A.onRunStart(); A.onRunEnd(fakeGame({ time: 40, kills: 3, level: 2 })); await settle();
    srv.up = true; srv.session = false;
    await A.onOnline(); await settle();
    assert.strictEqual(A.loggedIn, false);
    const queue = JSON.parse(store['lanternwake.v1.queue']);
    assert.strictEqual(queue.length, 1);
    assert.strictEqual(queue[0].uid, 7);
  });

  await test('대기열은 50개를 넘으면 가장 오래된 것부터 버린다', async () => {
    const { LW, srv, store } = await loggedIn();
    const A = LW.account;
    srv.up = false; LW.net.up = false;
    for (let i = 0; i < 55; i++) A.onRunEnd(fakeGame({ time: 31 + i, kills: i, level: 2 }));
    await settle();
    const queue = JSON.parse(store['lanternwake.v1.queue']);
    assert.strictEqual(queue.length, 50);
    assert.strictEqual(queue[0].run.timeMs, 36000, '가장 오래된 5개가 버려진다');
  });

  await test('타이틀로 3번 나간 뒤에도 표가 남고 다음 판이 표를 단다', async () => {
    const { LW, srv } = await loggedIn();
    const A = LW.account;
    const before = A.ticketCount();
    for (let i = 0; i < 3; i++) {
      A.onRunStart(); await settle();                // 표 예약과 새 표 도착
      A.onRunAbort();                                // 일시정지에서 타이틀로
    }
    assert.ok(A.ticketCount() >= before, '표가 줄지 않는다: ' + A.ticketCount());
    srv.up = false; LW.net.up = false;
    A.onRunStart(); A.onRunEnd(fakeGame({ time: 40, kills: 3, level: 2 }));
    srv.up = true; srv.log.length = 0;
    await A.onOnline(); await settle();
    assert.ok(srv.log.filter((l) => l.path === 'runs')[0].body.runs[0].ticket, '다음 판에 표가 붙어야 한다');
  });

  await test('새 판을 시작할 때 이전 판이 끝나지 않았으면 그 판의 표를 풀로 돌려놓는다', async () => {
    const { LW } = await loggedIn();
    const A = LW.account;
    for (let i = 0; i < 4; i++) { A.onRunStart(); await settle(); }   // onRunEnd 도 onRunAbort 도 없이 새 판
    assert.ok(A.ticketCount() >= 5, '표가 줄지 않는다: ' + A.ticketCount());
  });

  await test('타이틀로 나가기를 반복해도 서버 상한(6장, 오래된 표 삭제)에서 들고 있는 표가 지워지지 않는다', async () => {
    const env = makeEnv();
    env.srv.cap = [];                                  // 켜면 가짜 서버가 미사용 표를 6장까지만 두고 오래된 것부터 지운다
    await env.LW.account.init(); await env.LW.net.health(); await env.LW.account.onOnline(); await settle();
    const { LW, srv } = env, A = LW.account;
    for (let i = 0; i < 10; i++) { A.onRunStart(); await settle(); A.onRunAbort(); }
    const held = LW.storage.loadTickets().map((t) => t.id);
    assert.ok(held.length >= 5, '표 ' + held.length + '장');
    for (const id of held) assert.ok(srv.cap.indexOf(id) >= 0, id + ' 가 서버에서 지워졌다');
  });

  await test('30초 미만 판은 표를 붙이지 않고 풀로 돌려놓는다', async () => {
    const { LW, srv } = await loggedIn();
    const A = LW.account;
    A.onRunStart(); await settle();
    A.onRunEnd(fakeGame({ time: 12, kills: 1, level: 1 })); await settle();
    const posted = srv.log.filter((l) => l.path === 'runs').pop().body.runs[0];
    assert.strictEqual(posted.ticket, null);
    assert.strictEqual(A.ticketCount(), 6, '예약한 표와 새 표가 모두 풀로 돌아온다');
  });

  await test('시험 매개변수(cheat)가 켜진 판은 제출하지 않고 표를 돌려놓는다, devlogin 이면 제출한다', async () => {
    const { LW, srv } = await loggedIn();
    const A = LW.account;
    LW.params.cheat = true;
    A.onRunStart(); await settle();
    srv.log.length = 0;
    A.onRunEnd(fakeGame({ time: LW.WIN_TIME, kills: 9, level: 9, won: true })); await settle();
    assert.strictEqual(A.resultLine, '시험 모드: 순위 제외');
    assert.strictEqual(A.queueCount(), 0);
    assert.ok(srv.log.every((l) => l.path !== 'runs'), '제출하지 않는다');
    assert.ok(A.ticketCount() >= 5, '표가 풀로 돌아온다');
    LW.params.devLogin = 'tester';
    A.onRunStart(); A.onRunEnd(fakeGame({ time: 40, kills: 3, level: 2 })); await settle();
    assert.ok(srv.log.some((l) => l.path === 'runs'), 'devlogin 이면 제출한다');
  });

  await test('로그아웃: 서버가 실패(5xx, 429, 403)하면 로그인 상태를 유지하고, 성공이나 401 이면 게스트로 돌아간다', async () => {
    for (const code of [500, 429, 403]) {
      const { LW, srv } = await loggedIn();
      srv.logoutStatus = code;
      const ok = await LW.account.logout();
      assert.strictEqual(ok, false, String(code));
      assert.strictEqual(LW.account.loggedIn, true, String(code));
      assert.ok(LW.account.msg.indexOf('로그아웃하지 못했어요') === 0);
    }
    for (const code of [0, 401]) {
      const { LW, srv } = await loggedIn();
      srv.logoutStatus = code;
      assert.strictEqual(await LW.account.logout(), true, String(code));
      assert.strictEqual(LW.account.loggedIn, false, String(code));
    }
  });

  await test('로그아웃 뒤 순위표 저장본에 이전 계정의 강조 줄과 내 순위가 남지 않는다', async () => {
    const { LW, store } = await loggedIn();
    const A = LW.account;
    await A.fetchBoard('time');
    assert.strictEqual(A.boards.time.rows[0].mine, true);
    assert.ok(A.boards.time.meStr.indexOf('내 순위 1위') === 0);
    await A.logout();
    assert.strictEqual(A.boards.time.rows[0].mine, false);
    assert.strictEqual(A.boards.time.meStr, '');
    assert.strictEqual(A.boards.time.hasMe, false);
    assert.strictEqual(JSON.parse(store['lanternwake.v1.board']).time.me, null);
  });

  await test('닉네임을 바꾸면 순위표 강조 줄을 새 닉네임으로 다시 계산한다', async () => {
    const { LW, srv } = await loggedIn();
    const A = LW.account;
    await A.fetchBoard('time');
    assert.strictEqual(A.boards.time.rows[1].mine, false);
    const orig = LW.net.put;
    LW.net.put = () => Promise.resolve({ ok: true, status: 200, data: { nickname: '다른사람' } });
    const r = await A.setNickname('다른사람');
    LW.net.put = orig;
    assert.strictEqual(r.ok, true);
    assert.strictEqual(A.boards.time.rows[0].mine, false);
    assert.strictEqual(A.boards.time.rows[1].mine, true);
  });

  await test('보드 키: 중간은 time, kills 그대로, 나머지는 난이도를 붙인다', async () => {
    const { LW } = makeEnv();
    const A = LW.account;
    assert.strictEqual(A.boardKey('time'), 'time');
    assert.strictEqual(A.boardKey('kills', 'normal'), 'kills');
    assert.strictEqual(A.boardKey('time', 'easy'), 'time.easy');
    assert.strictEqual(A.boardKey('kills', 'hell'), 'kills.hell');
    assert.strictEqual(A.boardKey('time', 'bogus'), 'time', '모르는 난이도는 중간');
    assert.strictEqual(Object.keys(A.boards).length, 8);
    for (const k of A.boardKeys) assert.ok(A.boards[k] && Array.isArray(A.boards[k].rows), k);
  });

  await test('순위표 조회: 난이도별 주소, 중간은 diff 없는 옛 주소, 보드마다 따로 저장', async () => {
    const { LW, srv, store } = await loggedIn();
    const A = LW.account;
    srv.log.length = 0;
    await A.fetchBoard('time');
    await A.fetchBoard('kills', 'normal');
    await A.fetchBoard('time', 'easy');
    await A.fetchBoard('kills', 'hell');
    const urls = srv.log.filter((l) => l.path.indexOf('leaderboard') === 0).map((l) => l.path);
    assert.deepStrictEqual(urls, ['leaderboard?board=time&limit=50', 'leaderboard?board=kills&limit=50',
      'leaderboard?board=time&diff=easy&limit=50', 'leaderboard?board=kills&diff=hell&limit=50']);
    assert.strictEqual(A.boards['time.easy'].rows.length, 2);
    assert.strictEqual(A.boards['time.easy'].rows[0].val, '01:30');
    assert.strictEqual(A.boards['kills.hell'].rows[0].val, '40');
    assert.strictEqual(A.boards['time.hard'].rows.length, 0, '받지 않은 보드는 비어 있다');
    const sv = JSON.parse(store['lanternwake.v1.board']);
    assert.deepStrictEqual(Object.keys(sv).sort(), ['kills', 'kills.hell', 'time', 'time.easy']);
    await A.logout();
    assert.strictEqual(A.boards['time.easy'].rows[0].mine, false);
    assert.strictEqual(JSON.parse(store['lanternwake.v1.board'])['kills.hell'].me, null, '로그아웃은 모든 보드의 내 순위를 지운다');
  });

  await test('옛 저장본(time, kills만)은 중간 보드로 읽히고 다른 난이도는 비어 있다', async () => {
    const entries = [{ rank: 1, nickname: '옛', timeMs: 61000, kills: 9, fullDawn: false }];
    const { LW } = makeEnv({ 'lanternwake.v1.board': JSON.stringify({ time: { entries, me: null, updatedAt: 1, fetchedAt: 5 }, kills: { entries, me: null, updatedAt: 1, fetchedAt: 5 } }) });
    const A = LW.account;
    assert.strictEqual(A.boards.time.rows[0].name, '옛');
    assert.strictEqual(A.boards.kills.rows[0].val, '9');
    assert.strictEqual(A.boards['time.easy'].rows.length, 0);
    assert.strictEqual(A.boards['time.easy'].stale, true);
  });

  await test('난이도 판도 표를 쓴다(예약, 요청, 붙임), 결과 줄에 난이도 이름', async () => {
    const { LW, srv } = await loggedIn();
    const A = LW.account;
    for (const d of ['easy', 'hard', 'hell']) {
      const before = A.ticketCount();
      srv.log.length = 0;
      LW.game.diff = d;
      A.onRunStart(); await settle();
      assert.ok(srv.log.some((l) => l.path === 'runs/tickets'), d + ': 새 표를 요청한다');
      A.onRunEnd(fakeGame({ time: 40, kills: 3, level: 2, diff: d })); await settle();
      const posted = srv.log.filter((l) => l.path === 'runs').pop().body.runs[0];
      assert.strictEqual(posted.diff, d);
      assert.ok(posted.ticket, d + ': 표가 붙는다');
      assert.ok(A.ticketCount() >= before - 1, d + ': 표가 풀에서 새지 않는다');
    }
    LW.game.diff = 'normal';
    const rl = (diff, status) => A.lineOf({ status: status || 'ranked', diff, rank: { time: 3, kills: 5 } });
    assert.strictEqual(rl('easy'), '순위 반영(쉬움): 생존 3위, 처치 5위');
    assert.strictEqual(rl('hell'), '순위 반영(지옥): 생존 3위, 처치 5위');
    assert.strictEqual(rl('normal'), '순위 반영: 생존 3위, 처치 5위');
    assert.strictEqual(rl(undefined), '순위 반영: 생존 3위, 처치 5위');
  });

  // ===== 난이도별 로컬 최고(records.byDiff) =====
  const RECK = 'lanternwake.v1.records';
  await test('byDiff: 옛 저장본(byDiff 없음)은 최상위 값이 normal 칸으로 옮겨지고 나머지는 0', async () => {
    const { LW } = makeEnv({ [RECK]: JSON.stringify({ bestTime: 300, bestKills: 90, bestLevel: 12, wins: 1, runs: 5, fullDawns: 0, era: 2 }) });
    const r = LW.records;
    assert.deepStrictEqual(JSON.parse(JSON.stringify(r.byDiff.normal)), { bestTime: 300, bestKills: 90, bestLevel: 12 });
    for (const d of ['easy', 'hard', 'hell']) assert.deepStrictEqual(JSON.parse(JSON.stringify(r.byDiff[d])), { bestTime: 0, bestKills: 0, bestLevel: 0 }, d);
    assert.strictEqual(r.bestTime, 300, '최상위 값은 그대로');
  });

  await test('byDiff: 쉬움 판은 easy 와 통합 최고만 올리고 normal 칸은 그대로', async () => {
    const { LW, store } = makeEnv({ [RECK]: JSON.stringify({ bestTime: 300, bestKills: 90, bestLevel: 12, wins: 0, runs: 5, fullDawns: 0, era: 2 }) });
    const r = LW.records;
    LW.finishRun({ time: 450, kills: 200, level: 15, diff: 'easy' }, false, false);
    assert.strictEqual(r.byDiff.easy.bestTime, 450);
    assert.strictEqual(r.byDiff.easy.bestKills, 200);
    assert.strictEqual(r.byDiff.normal.bestTime, 300, 'normal 은 그대로');
    assert.strictEqual(r.byDiff.normal.bestKills, 90);
    assert.strictEqual(r.bestTime, 450, '통합 최고는 오른다');
    assert.strictEqual(r.runs, 6);
    LW.finishRun({ time: 100, kills: 10, level: 3, diff: 'hell' }, false, false);
    assert.strictEqual(r.byDiff.hell.bestTime, 100, '낮은 기록도 그 난이도에서는 처음이라 들어간다');
    assert.strictEqual(r.bestTime, 450, '통합 최고는 내려가지 않는다');
    // 저장되고 다시 읽혀도 같다
    const again = JSON.parse(store[RECK]);
    assert.strictEqual(again.byDiff.easy.bestKills, 200);
    assert.strictEqual(LW.storage.loadRecords().byDiff.hell.bestLevel, 3);
  });

  await test('byDiff: commitProgress 는 g.diff 가 없으면 normal 로 본다', async () => {
    const { LW } = makeEnv();
    LW.commitProgress({ time: 70, kills: 4, level: 2 });
    assert.strictEqual(LW.records.byDiff.normal.bestTime, 70);
    assert.strictEqual(LW.records.byDiff.easy.bestTime, 0);
  });

  await test('byDiff: 깨진 값은 숫자 칸만 걸러 복구하고, 있는 byDiff 는 최상위로 덮지 않는다', async () => {
    const bad = { bestTime: 500, bestKills: 50, bestLevel: 9, wins: 0, runs: 3, fullDawns: 0, era: 2,
      byDiff: { easy: { bestTime: '9', bestKills: -4, bestLevel: 7.8 }, normal: 'x', hard: null, hell: { bestTime: 1e999 }, extra: 1 } };
    const { LW } = makeEnv({ [RECK]: JSON.stringify(bad) });
    const b = JSON.parse(JSON.stringify(LW.records.byDiff));
    assert.deepStrictEqual(b.easy, { bestTime: 0, bestKills: 0, bestLevel: 7 });
    assert.deepStrictEqual(b.normal, { bestTime: 0, bestKills: 0, bestLevel: 0 });
    assert.deepStrictEqual(b.hard, { bestTime: 0, bestKills: 0, bestLevel: 0 });
    assert.deepStrictEqual(b.hell, { bestTime: 0, bestKills: 0, bestLevel: 0 });
    assert.strictEqual(b.extra, undefined);
    // byDiff 자체가 배열이나 문자열이면 없는 것으로 보고 normal 을 최상위로 채운다
    for (const v of [[], 'x', 5, null]) {
      const e = makeEnv({ [RECK]: JSON.stringify(Object.assign({}, bad, { byDiff: v })) });
      assert.strictEqual(e.LW.records.byDiff.normal.bestTime, 500, JSON.stringify(v));
    }
    // JSON 이 아예 깨져도 기본값으로 뜬다
    const e2 = makeEnv({ [RECK]: '{not json' });
    assert.strictEqual(e2.LW.records.byDiff.normal.bestTime, 0);
  });

  await test('게스트: 서버를 부르지 않고 안내 줄만 남긴다', async () => {
    const env = makeEnv();
    env.srv.up = false;
    await env.LW.account.init();
    env.LW.account.onRunStart();
    env.LW.account.onRunEnd(fakeGame({ time: 40, kills: 3, level: 2 }));
    assert.strictEqual(env.LW.account.resultLine, '로그인하면 순위에 오를 수 있어요');
    assert.strictEqual(env.LW.account.status, 'offline');
    assert.ok(env.srv.log.every((l) => l.path === 'health'));
  });

  await test('판 요약: char 는 판 시작 때 값으로 고정된다(판 중간에 바뀌어도 그대로)', async () => {
    const { LW } = makeEnv();
    let id = 'oren';
    LW.curChar = () => ({ id });
    LW.account.onRunStart();
    id = 'mira';                                      // 판 중간 로그아웃 등으로 현재 캐릭터가 바뀐 상황
    const s = LW.account.buildSummary(fakeGame({ time: 40, kills: 3, level: 2 }));
    assert.strictEqual(s.char, 'oren');
    LW.account.onRunStart();
    assert.strictEqual(LW.account.buildSummary(fakeGame({ time: 40, kills: 3, level: 2 })).char, 'mira', '다음 판은 새 값');
  });

  await test('기록 가져오기: 요청에 ver(LW.VERSION)를 싣는다', async () => {
    const env = makeEnv();
    env.srv.imported = false;
    env.LW.records.runs = 3; env.LW.records.bestKills = 90;
    await env.LW.account.init();
    await env.LW.net.health();
    await env.LW.account.onOnline();
    await settle();
    const req = env.srv.log.filter((l) => l.path === 'me/import')[0];
    assert.ok(req, 'me/import 요청이 있어야 한다');
    assert.strictEqual(req.body.ver, env.LW.VERSION);
    assert.strictEqual(req.body.records.runs, 3);
  });


  // ===== 성장 동기화(DESIGN-META.md 7.3, 7.4, G3) =====
  await test('성장 판: 표를 예약하거나 요청하지 않고, 표 없이 올라가며, 결과 줄은 성장 판 순위 제외', async () => {
    const { LW, srv } = await loggedIn();
    const A = LW.account;
    const before = A.ticketCount();
    srv.log.length = 0;
    LW.meta.snap.grow = 3;                           // 판 시작 때 LW.meta.begin 이 정하는 값
    A.onRunStart(); await settle();
    assert.ok(srv.log.every((l) => l.path !== 'runs/tickets'), '새 표를 요청하지 않는다');
    assert.strictEqual(A.ticketCount(), before, '미리 받은 표를 쓰지 않는다');
    A.onRunEnd(fakeGame({ time: 40, kills: 3, level: 2 })); await settle();
    const posted = srv.log.filter((l) => l.path === 'runs').pop().body.runs[0];
    assert.strictEqual(posted.ticket, null);
    assert.strictEqual(posted.grow, 3);
    assert.strictEqual(A.ticketCount(), before);
    assert.strictEqual(A.resultLine, '성장 판: 순위 제외');
    // 맨몸 판(grow 0)은 전과 같이 표를 붙인다
    LW.meta.snap.grow = 0;
    A.onRunStart(); await settle();
    A.onRunEnd(fakeGame({ time: 40, kills: 3, level: 2 })); await settle();
    const bare = srv.log.filter((l) => l.path === 'runs').pop().body.runs[0];
    assert.ok(bare.ticket, '맨몸 판은 표가 붙는다');
    assert.strictEqual(bare.grow, 0);
  });

  await test('예상 불씨: 서버 불씨 + 대기열 판의 예상 - 못 올린 구매', async () => {
    const env = makeEnv();
    env.srv.m.coins = 100; env.srv.m.coinsTotal = 100;
    await env.LW.account.init(); await env.LW.net.health(); await env.LW.account.onOnline(); await settle();
    const { LW, srv } = env, A = LW.account;
    assert.strictEqual(LW.meta.accountActive(), true);
    assert.strictEqual(LW.meta.cur().coins, 100);
    assert.strictEqual(LW.meta.cur(), LW.meta.cur(), '바뀌지 않으면 같은 객체');
    srv.up = false; LW.net.up = false;
    A.onRunStart(); A.onRunEnd(fakeGame({ time: 400, kills: 80, level: 5 }));     // 불씨 40 + 2 = 42
    assert.strictEqual(LW.meta.cur().coins, 142);
    assert.strictEqual(LW.meta.cur().xp, 133);                                      // floor(400 / 3)
    const st = LW.meta.cur();
    LW.meta.set({ coins: 0, xp: 0, up: { hp: 1 }, tree: [], treeRev: 0 });          // 굳센 몸 1단계(50)
    assert.strictEqual(LW.meta.cur().coins, 92);
    assert.notStrictEqual(LW.meta.cur(), st);
  });

  await test('오프라인 구매: 연결되면 판 대기열이 먼저 올라가고 그 다음에 구매가 올라간다', async () => {
    const env = makeEnv();
    env.srv.m.coins = 30; env.srv.m.coinsTotal = 30;
    await env.LW.account.init(); await env.LW.net.health(); await env.LW.account.onOnline(); await settle();
    const { LW, srv, store } = env, A = LW.account;
    srv.up = false; LW.net.up = false;
    A.onRunStart(); A.onRunEnd(fakeGame({ time: 400, kills: 80, level: 5 }));     // 불씨 42, 서버에는 아직 없다
    assert.strictEqual(LW.meta.cur().coins, 72);
    LW.meta.set({ coins: 0, xp: 0, up: { hp: 1 }, tree: [], treeRev: 0 });          // 서버 불씨 30으로는 못 사지만 판 몫이 더해진 화면 값으로 산다
    assert.strictEqual(LW.meta.cur().coins, 22);
    assert.ok(JSON.parse(store['lanternwake.v1.account']).metaWant, '못 올린 구매가 저장된다');
    srv.log.length = 0; srv.up = true;
    await A.onOnline(); await settle();
    const order = srv.log.map((l) => l.path).filter((p) => p === 'runs' || p === 'me/meta');
    assert.deepStrictEqual(order, ['runs', 'me/meta'], '판 다음에 구매');
    const put = srv.log.filter((l) => l.path === 'me/meta')[0];
    assert.strictEqual(put.method, 'PUT');
    assert.deepStrictEqual(JSON.parse(JSON.stringify(put.body.up)), { hp: 1 });
    assert.strictEqual(srv.m.up.hp, 1);
    assert.strictEqual(srv.m.coins, 22);
    assert.strictEqual(LW.meta.cur().coins, 22, '화면 값이 서버 값과 같다');
    assert.strictEqual(JSON.parse(store['lanternwake.v1.account']).metaWant, null);
    assert.ok(!store['lanternwake.v1.meta'], '게스트 저장소는 건드리지 않는다');
  });

  await test('구매 올리기: 변경 1.5초 뒤 타이머가 걸리고, 성장 화면을 나가면 바로 올라간다', async () => {
    const { LW, srv, timers } = await loggedIn();
    srv.m.coins = 500; srv.m.coinsTotal = 500;
    await LW.account.onOnline(); await settle();
    const n0 = timers.length;
    LW.meta.set({ coins: 0, xp: 0, up: { hp: 1 }, tree: [], treeRev: 0 });
    assert.ok(timers.slice(n0).some((t) => t.ms === 1500), '1.5초 타이머');
    srv.log.length = 0;
    LW.account.onGrowthExit(); await settle();
    assert.strictEqual(srv.log.filter((l) => l.path === 'me/meta').length, 1);
    assert.strictEqual(srv.m.up.hp, 1);
  });

  await test('서버가 일부만 받으면 서버 상태로 되돌리고 안내한다', async () => {
    const env = makeEnv();
    env.srv.m.coins = 100; env.srv.m.coinsTotal = 100;
    await env.LW.account.init(); await env.LW.net.health(); await env.LW.account.onOnline(); await settle();
    const { LW, srv } = env, A = LW.account;
    // 화면은 3단계(360)를 원하지만 서버는 불씨 100으로 1단계(50)까지만 산다(다른 기기에서 먼저 썼거나 판이 거부된 경우)
    LW.meta.set({ coins: 0, xp: 0, up: { hp: 3 }, tree: [], treeRev: 0 });
    await A.flushAll(); await settle();
    assert.strictEqual(srv.m.up.hp, 1);
    assert.strictEqual(LW.meta.cur().up.hp, 1, '서버 상태로 되돌아간다');
    assert.strictEqual(LW.meta.cur().coins, 50);
    assert.strictEqual(A.msg, '일부 강화가 되돌려졌어요');
  });

  await test('게스트 50판 옮기기: 55판 중 최근 50판이 20개씩 guest 로 올라가고, 강화와 재주가 합쳐지고, 게스트 성장이 비워진다', async () => {
    const env = makeEnv();
    env.srv.session = false;                          // 처음에는 게스트
    await env.LW.account.init(); await env.LW.net.health(); await settle();
    const { LW, srv, store } = env, A = LW.account;
    assert.strictEqual(A.loggedIn, false);
    for (let i = 0; i < 55; i++) A.onRunEnd(fakeGame({ time: 300 + i, kills: i, level: 3 }));      // 판마다 불씨 약 30
    const stored = JSON.parse(store['lanternwake.v1.guestruns']);
    assert.strictEqual(stored.length, 50, '최근 50판만 남긴다');
    assert.strictEqual(stored[0].timeMs, 305000, '오래된 5판이 버려진다');
    assert.ok(stored.every((r) => r.guest === true && r.ticket === null && r.grow === 0));
    LW.meta.setGuest({ coins: 5, xp: 40, up: { hp: 2 }, tree: ['a1'], treeRev: 5 });
    // 로그인
    srv.session = true; srv.log.length = 0;
    await A.onOnline(); await settle();
    assert.strictEqual(A.loggedIn, true);
    const posts = srv.log.filter((l) => l.path === 'runs' && l.body.runs[0].guest);
    assert.deepStrictEqual(posts.map((l) => l.body.runs.length), [20, 20, 10]);
    const order = srv.log.map((l) => l.path).filter((p) => p === 'runs' || p === 'me/meta');
    assert.strictEqual(order[order.length - 1], 'me/meta', '구매는 판 다음');
    assert.strictEqual(order.filter((p) => p === 'me/meta').length, 1);
    assert.strictEqual(srv.m.guestRuns, 50);
    assert.strictEqual(srv.m.up.hp, 2, '게스트 강화가 합쳐진다(판 불씨로 산다)');
    assert.deepStrictEqual(Array.from(srv.m.tree), ['a1']);
    assert.strictEqual(srv.m.coins, srv.m.coinsTotal - 160, '불씨는 서버가 판으로 계산한 값에서 강화 비용(50+110)만 빠진다');
    assert.strictEqual(JSON.parse(store['lanternwake.v1.guestruns']).length, 0);
    const g = JSON.parse(store['lanternwake.v1.meta']);
    assert.strictEqual(g.coins, 0); assert.strictEqual(g.xp, 0); assert.deepStrictEqual(g.up, {}); assert.deepStrictEqual(g.tree, []);
    assert.strictEqual(A.msg, '게스트 성장을 계정에 합쳤어요');
    assert.strictEqual(LW.meta.cur().coins, srv.m.coins);
  });

  await test('게스트 판 올리기가 오프라인이면 게스트 판을 남겨 두고, 연결되면 올리고 게스트 성장을 비운다', async () => {
    const env = makeEnv();
    env.srv.session = false;
    await env.LW.account.init(); await env.LW.net.health(); await settle();
    const { LW, srv, store } = env, A = LW.account;
    for (let i = 0; i < 2; i++) A.onRunEnd(fakeGame({ time: 300, kills: 4, level: 3 }));
    LW.meta.setGuest({ coins: 60, xp: 200, up: {}, tree: [], treeRev: 0 });
    srv.session = true; srv.up = false; LW.net.up = false; srv.log.length = 0;
    await A.onOnline(); await settle();
    assert.strictEqual(JSON.parse(store['lanternwake.v1.guestruns']).length, 2, '못 올린 게스트 판은 남는다');
    assert.strictEqual(JSON.parse(store['lanternwake.v1.meta']).coins, 60, '게스트 성장도 남는다');
    srv.up = true;
    await A.onOnline(); await settle();
    assert.strictEqual(JSON.parse(store['lanternwake.v1.guestruns']).length, 0);
    assert.strictEqual(JSON.parse(store['lanternwake.v1.meta']).coins, 0, '강화가 없으면 게스트 성장만 비운다');
  });

  await test('옛 서버 응답(meta 없음)에서는 계정 성장을 쓰지 않고 게스트 방식으로 동작한다', async () => {
    const env = makeEnv();
    env.srv.metaOn = false;
    await env.LW.account.init(); await env.LW.net.health(); await env.LW.account.onOnline(); await settle();
    const { LW, srv, store } = env, A = LW.account;
    assert.strictEqual(A.loggedIn, true);
    assert.strictEqual(LW.meta.accountActive(), false);
    LW.meta.setGuest({ coins: 70, xp: 10, up: {}, tree: [], treeRev: 0 });
    assert.strictEqual(LW.meta.cur().coins, 70, '게스트 성장을 쓴다');
    srv.log.length = 0;
    LW.meta.set({ coins: 20, xp: 10, up: { hp: 1 }, tree: [], treeRev: 0 });
    assert.strictEqual(JSON.parse(store['lanternwake.v1.meta']).up.hp, 1, '게스트 저장소에 쓴다');
    A.onGrowthExit(); A.onRunStart(); A.onRunEnd(fakeGame({ time: 40, kills: 3, level: 2 })); await settle();
    assert.ok(srv.log.every((l) => l.path !== 'me/meta'), '구매를 올리지 않는다');
    assert.ok(!store['lanternwake.v1.guestruns'] || JSON.parse(store['lanternwake.v1.guestruns']).length === 0, '로그인 상태의 판은 게스트 판으로 남기지 않는다');
  });

  await test('로그아웃하면 계정 성장 사본과 못 올린 구매를 지우고 게스트 성장으로 돌아간다', async () => {
    const { LW, store } = await loggedIn();
    LW.meta.set({ coins: 0, xp: 0, up: { hp: 1 }, tree: [], treeRev: 0 });
    assert.strictEqual(LW.meta.accountActive(), true);
    await LW.account.logout();
    assert.strictEqual(LW.meta.accountActive(), false);
    const a = JSON.parse(store['lanternwake.v1.account']);
    assert.strictEqual(a.meta, null); assert.strictEqual(a.metaWant, null);
  });

  const GOOD_ID = 'abcdef12-0000-4000-8000-000000000001';
  const seedRun = (id) => ({ uid: 7, run: { clientRunId: id, ticket: null, ver: '1.2.0', timeMs: 400000, kills: 80, level: 5, won: false, fullDawn: false, elites: 0, bosses: 0,
    kpm: [8, 8, 8, 8, 8, 8, 8, 8, 8, 8], lvm: [1, 1, 1, 2, 2, 3, 3, 4, 4, 5], endedAt: 1, char: 'oren', grow: 0 } });

  await test('구매 요청이 나가 있는 동안 더 사면 응답 뒤에 남은 구매를 다시 올린다', async () => {
    const { LW, srv } = await loggedIn();
    srv.m.coins = 500; srv.m.coinsTotal = 500;
    await LW.account.onOnline(); await settle();
    LW.meta.set({ coins: 0, xp: 0, up: { hp: 1 }, tree: [], treeRev: 0 });
    srv.duringMeta = () => LW.meta.set({ coins: 0, xp: 0, up: { hp: 1, might: 1 }, tree: [], treeRev: 0 });
    srv.log.length = 0;
    LW.account.onGrowthExit(); await settle();
    assert.strictEqual(srv.log.filter((l) => l.path === 'me/meta').length, 2, '구매 요청이 두 번');
    assert.strictEqual(srv.m.up.hp, 1); assert.strictEqual(srv.m.up.might, 1);
    assert.strictEqual(LW.meta.cur().coins, srv.m.coins);
  });

  await test('형식 밖 판 번호는 보내지 않고 지우며, 서버가 결과를 주지 않은 판도 지우고 다시 보내지 않는다', async () => {
    const q = JSON.stringify([seedRun('x'), seedRun(GOOD_ID)]);
    const { LW, srv, store } = await loggedIn({ 'lanternwake.v1.queue': q });
    const posts = srv.log.filter((l) => l.path === 'runs');
    assert.ok(posts.every((l) => l.body.runs.every((r) => /^[A-Za-z0-9-]{8,64}$/.test(r.clientRunId))), '형식 밖 번호는 나가지 않는다');
    assert.strictEqual(JSON.parse(store['lanternwake.v1.queue']).length, 0);
    // 서버가 형식 오류로 무시해 결과가 비어 와도 한 번만 보낸다
    const env = makeEnv({ 'lanternwake.v1.queue': JSON.stringify([seedRun(GOOD_ID)]) });
    env.srv.omitResults = true;
    await env.LW.account.init(); await env.LW.net.health(); await env.LW.account.onOnline(); await settle();
    assert.strictEqual(env.srv.log.filter((l) => l.path === 'runs').length, 1, '끝없이 다시 보내지 않는다');
    assert.strictEqual(JSON.parse(env.store['lanternwake.v1.queue']).length, 0, '결과에 없는 판도 지운다');
  });

  await test('구매 요청 중에 판 응답이 오면 그 meta 로 덮지 않고 구매 응답 뒤 서버에서 다시 받는다', async () => {
    const { LW, srv } = await loggedIn();
    srv.m.coins = 500; srv.m.coinsTotal = 500;
    await LW.account.onOnline(); await settle();
    LW.meta.set({ coins: 0, xp: 0, up: { hp: 1 }, tree: [], treeRev: 0 });
    srv.runMeta = { coins: 1, coinsTotal: 1, xp: 0, up: {}, tree: [], treeRev: 0, guestLeft: 50 };    // 더 오래된 상태
    srv.duringMeta = () => { LW.account.onRunStart(); LW.account.onRunEnd(fakeGame({ time: 400, kills: 80, level: 5 })); };
    srv.log.length = 0;
    LW.account.onGrowthExit(); await settle();
    srv.runMeta = null;
    assert.ok(srv.log.some((l) => l.path === 'runs'), '판이 올라갔다');
    assert.ok(srv.log.some((l) => l.method === 'GET' && l.path === 'me'), '구매 응답 뒤 서버 상태를 다시 받는다');
    assert.strictEqual(LW.meta.cur().coins, srv.m.coins, '오래된 상태로 덮이지 않는다');
  });

  await test('401 로 게스트가 돼도 못 올린 구매를 남기고, 같은 계정이 다시 오면 올리고 다른 계정이면 버린다', async () => {
    for (const other of [false, true]) {
      const { LW, srv, store } = await loggedIn();
      srv.m.coins = 500; srv.m.coinsTotal = 500;
      await LW.account.onOnline(); await settle();
      LW.meta.set({ coins: 0, xp: 0, up: { hp: 1 }, tree: [], treeRev: 0 });
      srv.session = false;
      await LW.account.flushMeta(); await settle();
      assert.strictEqual(LW.account.loggedIn, false);
      const w = JSON.parse(store['lanternwake.v1.account']).metaWant;
      assert.ok(w && w.uid === 7 && w.up.hp === 1, '구매가 uid 와 함께 남는다');
      srv.session = true; if (other) srv.uid = 9;
      srv.log.length = 0;
      await LW.account.onOnline(); await settle();
      const puts = srv.log.filter((l) => l.path === 'me/meta');
      if (other) { assert.strictEqual(puts.length, 0, '다른 계정이면 올리지 않는다'); assert.strictEqual(JSON.parse(store['lanternwake.v1.account']).metaWant, null); }
      else { assert.strictEqual(puts.length, 1); assert.strictEqual(srv.m.up.hp, 1); }
    }
  });

  await test('재주 treeRev 는 서버 treeRev + 1 이상이다(기기 시계가 느려도 서버가 받는다)', async () => {
    const { LW, srv, store } = await loggedIn();
    srv.m.xp = 1500; srv.m.coinsTotal = 0; srv.m.treeRev = Date.now() + 1e9;
    await LW.account.onOnline(); await settle();
    LW.meta.set({ coins: 0, xp: 1500, up: {}, tree: ['a1'], treeRev: Date.now() });
    assert.strictEqual(JSON.parse(store['lanternwake.v1.account']).metaWant.treeRev, srv.m.treeRev + 1);
    LW.account.onGrowthExit(); await settle();
    assert.deepStrictEqual(Array.from(srv.m.tree), ['a1'], '서버가 재주를 받았다');
  });

  // ===== 오늘의 도전(B6) =====
  const dailyEnv = async () => {
    const env = await loggedIn();
    await env.LW.daily.fetch(true); await settle();
    return env;
  };

  await test('오늘의 도전: GET /api/daily 응답을 받아 두고 서버 시계로 남은 시간을 센다', async () => {
    const { LW, srv } = makeEnv();
    srv.dailyNow = Math.floor(Date.now() / 1000) - 3600;       // 서버 시계가 이 기기보다 1시간 느리다
    srv.dailyEnds = srv.dailyNow + 2 * 3600 + 5 * 60 + 30;
    await LW.account.init(); await LW.net.health(); await settle();
    await LW.daily.fetch(true);
    assert.strictEqual(LW.daily.state.day, '2026-12-01');
    assert.strictEqual(LW.daily.state.mod, 'oneblade');
    assert.strictEqual(LW.daily.available(), true);
    const left = LW.daily.leftSec();
    assert.ok(left >= 7528 && left <= 7530, '기기 시계가 아니라 서버 시각으로 센다: ' + left);
    assert.strictEqual(LW.daily.leftStr(), '2시간 5분');
    assert.strictEqual(LW.daily.leftStr(), '2시간 5분', '같은 초에는 같은 문자열');
    assert.strictEqual(LW.daily.bonusOpen(), true);
  });

  await test('오늘의 도전: 로그아웃하면 오늘 내 기록을 지우고, 카드와 보상 칩은 남는다', async () => {
    const { LW, srv } = makeEnv();
    srv.dailyMe = { rank: 2, timeMs: 90000, kills: 10, bonusPaid: true };
    await LW.account.init(); await LW.net.health(); await LW.account.onOnline(); await settle();
    await LW.daily.fetch(true);
    assert.strictEqual(LW.daily.state.me.rank, 2);
    assert.strictEqual(LW.daily.bonusOpen(), false, '이미 받았으면 칩이 없다');
    const before = LW.daily.state;
    await LW.account.logout();
    assert.strictEqual(LW.daily.state.me, null);
    assert.notStrictEqual(LW.daily.state, before, '문구를 다시 만들도록 새 객체로 바꾼다');
    assert.strictEqual(LW.daily.available(), true);
    assert.strictEqual(LW.daily.bonusOpen(), true);
  });

  await test('오늘의 도전: 서버가 404를 주면(기능 꺼짐) 카드를 보이지 않는다', async () => {
    const { LW, srv } = makeEnv();
    srv.dailyOff = true;
    await LW.account.init(); await LW.net.health(); await settle();
    await LW.daily.fetch(true);
    assert.strictEqual(LW.daily.state, null);
    assert.strictEqual(LW.daily.available(), false);
  });

  await test('오늘의 도전: 계정 기능이 꺼진 환경(noacct)과 오프라인에서는 카드가 없고 서버도 부르지 않는다', async () => {
    const off = makeEnv();
    off.LW.account.enabled = false; off.LW.account.status = 'off';
    await off.LW.daily.fetch(true);
    assert.strictEqual(off.srv.log.filter((l) => l.path === 'daily').length, 0);
    assert.strictEqual(off.LW.daily.available(), false);
    const env = await dailyEnv();
    assert.strictEqual(env.LW.daily.available(), true);
    env.LW.net.up = false; env.LW.account.status = 'offline';
    assert.strictEqual(env.LW.daily.available(), false, '오프라인이면 홈 카드를 숨긴다');
    env.srv.log.length = 0;
    const r = await env.LW.daily.start();
    assert.deepStrictEqual({ ok: r.ok, why: r.why }, { ok: false, why: 'offline' });
    assert.strictEqual(env.srv.log.length, 0, '오프라인 시작은 요청을 보내지 않는다');
  });

  await test('오늘의 도전: 게스트는 시작할 수 없고(로그인 필요) 표도 요청하지 않는다', async () => {
    const env = makeEnv();
    env.srv.session = false;
    await env.LW.account.init(); await env.LW.net.health(); await settle();
    await env.LW.daily.fetch(true);
    assert.strictEqual(env.LW.daily.available(), true, '게스트도 카드와 화면은 본다');
    env.srv.log.length = 0;
    const r = await env.LW.daily.start();
    assert.strictEqual(r.why, 'guest');
    assert.strictEqual(env.srv.log.filter((l) => l.path === 'runs/tickets').length, 0);
  });

  await test('오늘의 도전: 시작하면 도전 표 1장을 받고 서버가 준 시드, 변형자로 판을 연다. 일반 표는 건드리지 않는다', async () => {
    const { LW, srv } = await dailyEnv();
    const A = LW.account;
    assert.strictEqual(A.ticketCount(), 5);
    srv.log.length = 0;
    const r = await LW.daily.start(); await settle();
    assert.strictEqual(r.ok, true);
    const tk = srv.log.filter((l) => l.path === 'runs/tickets');
    assert.strictEqual(tk.length, 1, '도전 표 한 번만 요청한다(일반 표는 요청하지 않는다)');
    assert.deepStrictEqual(JSON.parse(JSON.stringify(tk[0].body)), { count: 1, daily: '2026-12-01' });
    assert.deepStrictEqual(JSON.parse(JSON.stringify(LW.game.daily)), { day: '2026-12-01', seed: 89130176, mod: 'oneblade', char: '' });
    assert.strictEqual(A.ticketCount(), 5, '미리 받은 일반 표는 그대로');
    // 판이 끝나면 요약에 daily 와 도전 표가 붙고 diff 는 normal 이다
    A.onRunEnd(fakeGame({ time: 100, kills: 5, level: 2, daily: LW.game.daily })); await settle();
    const post = srv.log.filter((l) => l.path === 'runs').pop().body.runs[0];
    assert.deepStrictEqual(JSON.parse(JSON.stringify(post.daily)), { day: '2026-12-01', seed: 89130176, mod: 'oneblade' });
    assert.strictEqual(post.diff, 'normal');
    assert.ok(post.ticket && post.ticket.charAt(0) === 'D', '도전 표를 쓴다: ' + post.ticket);
    assert.strictEqual(A.ticketCount(), 5, '판이 끝나도 일반 표 수는 그대로');
    assert.strictEqual(A.resultLine, '오늘의 도전 3위, 불씨 +60');
  });

  await test('오늘의 도전: 판을 버리거나 30초 미만이면 도전 표를 일반 표 풀에 넣지 않는다', async () => {
    const { LW } = await dailyEnv();
    const A = LW.account;
    await LW.daily.start(); await settle();
    A.onRunAbort();                                 // 일시정지에서 홈으로
    assert.strictEqual(A.ticketCount(), 5, '버린 도전 표가 풀에 섞이지 않는다');
    await LW.daily.start(); await settle();
    A.onRunEnd(fakeGame({ time: 20, kills: 1, level: 1, daily: LW.game.daily })); await settle();
    assert.strictEqual(A.ticketCount(), 5, '30초 미만 도전 판도 풀에 섞이지 않는다');
  });

  await test('오늘의 도전: 서버가 409(날짜가 바뀜)를 주면 시작하지 않고 오늘 정보를 다시 받는다', async () => {
    const { LW, srv } = await dailyEnv();
    srv.dailyDay = '2026-12-02'; srv.dailyMod = 'swift';      // 자정이 지났다
    srv.log.length = 0;
    const r = await LW.daily.start(); await settle();
    assert.deepStrictEqual({ ok: r.ok, why: r.why }, { ok: false, why: 'changed' });
    assert.strictEqual(LW.game.daily, null, '판이 열리지 않는다');
    assert.ok(srv.log.some((l) => l.path === 'daily'), '오늘 정보를 다시 받는다');
    assert.strictEqual(LW.daily.state.day, '2026-12-02');
    assert.strictEqual(LW.daily.state.mod, 'swift');
  });

  await test('오늘의 도전: 모르는 변형자(옛 클라이언트)는 시작을 막고 표도 요청하지 않는다', async () => {
    const { LW, srv } = makeEnv();
    srv.dailyMod = 'future_mod';
    await LW.account.init(); await LW.net.health(); await LW.account.onOnline(); await settle();
    await LW.daily.fetch(true);
    srv.log.length = 0;
    const r = await LW.daily.start();
    assert.strictEqual(r.why, 'update');
    assert.strictEqual(srv.log.filter((l) => l.path === 'runs/tickets').length, 0);
  });

  await test('오늘의 도전: 표 요청이 실패하면 판을 열지 않는다(5xx와 네트워크 오류)', async () => {
    const { LW, srv } = await dailyEnv();
    srv.dailyFail = 500;
    let r = await LW.daily.start();
    assert.deepStrictEqual({ ok: r.ok, why: r.why }, { ok: false, why: 'fail' });
    assert.strictEqual(LW.game.daily, null);
    srv.dailyFail = 0; srv.up = false;
    r = await LW.daily.start();
    assert.deepStrictEqual({ ok: r.ok, why: r.why }, { ok: false, why: 'offline' });
    assert.strictEqual(LW.game.daily, null);
  });

  await test('오늘의 도전: 마감 시각이 지나면 오늘 정보를 다시 받고, 5초 안에는 다시 받지 않는다', async () => {
    const { LW, srv } = await dailyEnv();
    srv.dailyNow = Math.floor(Date.now() / 1000);
    srv.dailyEnds = srv.dailyNow + 1000;
    await LW.daily.fetch(true);
    srv.log.length = 0;
    LW.daily.checkExpired();
    assert.strictEqual(srv.log.length, 0, '아직 남았으면 받지 않는다');
    LW.daily.state.endsAt = Math.floor(Date.now() / 1000) - 1;      // 마감이 지났다
    srv.dailyDay = '2026-12-02'; srv.dailyEnds = srv.dailyNow + 86400;
    LW.daily.checkExpired(); LW.daily.checkExpired(); await settle();
    assert.strictEqual(srv.log.filter((l) => l.path === 'daily').length, 0, '방금 받았으면 5초 안에는 건너뛴다');
    assert.strictEqual(LW.daily.leftSec(), 0);
    await LW.daily.fetch(true); await settle();
    assert.strictEqual(LW.daily.state.day, '2026-12-02', '날짜가 바뀐 새 정보');
    assert.ok(LW.daily.leftSec() > 80000);
  });

  await test('오늘의 도전: 오늘 순위는 day 주소로 받고 키는 time.dYYYYMMDD이며 난이도 보드와 섞이지 않는다', async () => {
    const { LW, srv, store } = await dailyEnv();
    const A = LW.account;
    assert.strictEqual(A.dayKey('2026-12-01'), 'time.d20261201');
    srv.log.length = 0;
    const b = await A.fetchDayBoard('2026-12-01');
    const get = srv.log.find((l) => l.path.indexOf('leaderboard') === 0);
    assert.strictEqual(get.path, 'leaderboard?day=2026-12-01&limit=50');
    assert.strictEqual(b.rows.length, 2);
    assert.strictEqual(A.boards['time.d20261201'].rows.length, 2);
    assert.strictEqual(A.boards.time.rows.length, 0, '중간 난이도 보드는 그대로');
    assert.ok(JSON.parse(store['lanternwake.v1.board'])['time.d20261201'], '저장본에 둔다');
    // 다음 날 보드를 받으면 저장본에는 새 날짜만 남는다
    await A.fetchDayBoard('2026-12-02');
    const sv = JSON.parse(store['lanternwake.v1.board']);
    assert.ok(sv['time.d20261202'] && !sv['time.d20261201'], '오늘 것만 둔다');
  });

  await test('오늘의 도전: 결과 줄 문구(순위, 불씨 보상, 순위 밖)', async () => {
    const { LW } = makeEnv();
    const L = LW.account.lineOf;
    assert.strictEqual(L({ status: 'ranked', rank: { time: 1 }, daily: '2026-12-01', coins: 95, lux: 100, bonus: 60 }), '오늘의 도전 1위, 불씨 +60');
    assert.strictEqual(L({ status: 'ranked', rank: { time: 4 }, daily: '2026-12-01' }), '오늘의 도전 4위');
    assert.strictEqual(L({ status: 'duplicate', first: 'ranked', rank: { time: 2 }, daily: '2026-12-01' }), '오늘의 도전 2위');
    assert.strictEqual(L({ status: 'unranked', reason: 'no_ticket', daily: '2026-12-01' }), '순위 제외: 시작 표가 없었어요');
    assert.strictEqual(L({ status: 'ranked', rank: { time: 3, kills: 2 } }), '순위 반영: 생존 3위, 처치 2위', '일반 판 문구는 그대로');
  });

  await test('오늘의 도전: 시험 도전 판(&daily=, day test)은 요약에 daily 를 넣지 않고 표도 쓰지 않는다', async () => {
    const { LW, srv } = await dailyEnv();
    srv.log.length = 0;
    LW.game.start({ day: 'test', seed: 7, mod: 'swift', char: 'oren' });
    await settle();
    assert.strictEqual(srv.log.filter((l) => l.path === 'runs/tickets').length, 0, '시험 판은 표를 요청하지 않는다');
    const s = LW.account.buildSummary(fakeGame({ time: 100, kills: 1, level: 1, daily: LW.game.daily }));
    assert.strictEqual('daily' in s, false);
  });

  // ===== 유물(DESIGN-160-RELICS.md 5.7, 8.2의 10~15) =====
  const arr = (a) => JSON.parse(JSON.stringify(a));

  await test('유물 10: /api/me의 relics 가 저장되고 relicsHave()가 돌려준다. 키가 없으면 빈 목록이다', async () => {
    const env = makeEnv();
    env.srv.relics = { have: ['flint', 'zzz', 'ashwick', 'flint', 7], dailyLeft: 2 };
    await env.LW.account.init(); await env.LW.net.health(); await env.LW.account.onOnline(); await settle();
    const A = env.LW.account;
    assert.deepStrictEqual(arr(A.relicsHave()), ['flint', 'ashwick'], '모르는 id, 겹침, 문자열이 아닌 값은 걸러진다');
    assert.strictEqual(A.relicsHave(), A.relicsHave(), '바뀌지 않으면 같은 배열');
    assert.strictEqual(A.relicsActive(), true);
    assert.strictEqual(A.relicsDailyLeft(), 2);
    assert.deepStrictEqual(JSON.parse(env.store['lanternwake.v1.account']).relics, { have: ['flint', 'ashwick'], dailyLeft: 2 });
    // 키가 없는 서버(옛 서버, 기능 꺼짐)
    const env2 = makeEnv();
    await env2.LW.account.init(); await env2.LW.net.health(); await env2.LW.account.onOnline(); await settle();
    assert.deepStrictEqual(arr(env2.LW.account.relicsHave()), []);
    assert.strictEqual(env2.LW.account.relicsActive(), false);
  });

  await test('유물 11: 유물 판의 요약에 relics 가 있고 표가 붙지 않으며 미리 받은 표가 풀에 남는다', async () => {
    const { LW, srv } = await loggedIn();
    const A = LW.account;
    const before = A.ticketCount();
    srv.log.length = 0;
    LW.relics = { snap: { n: 2, id0: 'flint', id1: 'hearthember' } };     // 판 시작 때 LW.relics.begin 이 정하는 값
    A.onRunStart(); await settle();
    assert.ok(srv.log.every((l) => l.path !== 'runs/tickets'), '새 표를 요청하지 않는다');
    assert.strictEqual(A.ticketCount(), before, '미리 받은 표를 쓰지 않는다');
    A.onRunEnd(fakeGame({ time: 100, kills: 3, level: 2 })); await settle();
    const posted = srv.log.filter((l) => l.path === 'runs').pop().body.runs[0];
    assert.deepStrictEqual(arr(posted.relics), ['flint', 'hearthember']);
    assert.strictEqual(posted.ticket, null);
    assert.strictEqual(A.ticketCount(), before);
    assert.strictEqual(A.resultLine, '유물 판: 순위 제외');
    // 유물 없는 판은 전과 같이 표를 붙이고 relics 는 빈 목록이다
    LW.relics.snap.n = 0; LW.relics.snap.id0 = ''; LW.relics.snap.id1 = '';
    A.onRunStart(); await settle();
    A.onRunEnd(fakeGame({ time: 100, kills: 3, level: 2 })); await settle();
    const bare = srv.log.filter((l) => l.path === 'runs').pop().body.runs[0];
    assert.ok(bare.ticket, '유물 없는 판은 표가 붙는다');
    assert.deepStrictEqual(arr(bare.relics), []);
  });

  await test('유물 16: 판 도중 401 로 게스트가 되면 유물 판은 guestRuns 가 아니라 그 계정의 대기열에 들어가 재로그인 때 올라간다', async () => {
    const { LW, srv, store } = await loggedIn();
    const A = LW.account;
    LW.relics = { snap: { n: 1, id0: 'flint', id1: '' } };
    A.onRunStart(); await settle();
    srv.session = false;
    await A.onOnline(); await settle();         // 판 도중 401
    A.onRunEnd(fakeGame({ time: 100, kills: 3, level: 2 })); await settle();
    assert.strictEqual(A.loggedIn, false);
    const queue = JSON.parse(store['lanternwake.v1.queue']);
    assert.strictEqual(queue.length, 1);
    assert.strictEqual(queue[0].uid, 7);
    assert.ok(!queue[0].run.guest, 'guest 표시가 없다');
    assert.deepStrictEqual(arr(queue[0].run.relics), ['flint']);
    assert.ok(!store['lanternwake.v1.guestruns'] || JSON.parse(store['lanternwake.v1.guestruns']).length === 0, 'guestRuns 에 들어가지 않는다');
    // 유물 없는 판은 전처럼 게스트 판이다
    LW.relics.snap.n = 0; LW.relics.snap.id0 = '';
    A.onRunStart(); A.onRunEnd(fakeGame({ time: 100, kills: 3, level: 2 })); await settle();
    assert.strictEqual(JSON.parse(store['lanternwake.v1.queue']).length, 1);
    assert.strictEqual(JSON.parse(store['lanternwake.v1.guestruns']).length, 1);
  });

  await test('유물 12: 결과의 relic 이 방금 끝난 판이면 relicNew 가 서고, 아니면 안내 글이 선다', async () => {
    const { LW, srv } = await loggedIn();
    const A = LW.account;
    let rebuilt = 0;
    LW.ui = { buildResult() { rebuilt++; } };
    // 결과 화면이 열려 있고 방금 끝난 판: relicNew
    A.onRunStart(); await settle();
    srv.up = false;                                          // 올리기 전에 결과를 받지 않도록 오프라인으로 끝낸다
    A.onRunEnd(fakeGame({ time: 100, kills: 3, level: 2 })); await settle();
    srv.relicDrop = { [A.lastRunId]: 'longcoal' }; srv.runRelics = { have: ['longcoal'], dailyLeft: 3 };
    LW.game.state = 'RESULT';
    srv.up = true; await LW.net.health(); await A.flushQueue(); await settle();
    assert.strictEqual(A.relicNew, 'longcoal');
    assert.strictEqual(rebuilt, 1, '결과 화면을 다시 만든다');
    assert.deepStrictEqual(arr(A.relicsHave()), ['longcoal'], '최상위 relics 가 사본에 들어온다');
    // 새 판을 시작하면 relicNew 를 비운다
    A.onRunStart(); await settle();
    assert.strictEqual(A.relicNew, '');
    // 결과 화면을 떠난 뒤에 오면 안내 글
    LW.game.state = 'PLAYING';
    srv.up = false;
    A.onRunEnd(fakeGame({ time: 100, kills: 3, level: 2 })); await settle();
    srv.relicDrop = { [A.lastRunId]: 'rattle' }; srv.runRelics = { have: ['longcoal', 'rattle'], dailyLeft: 2 };
    A.msg = '';
    srv.up = true; await LW.net.health(); await A.flushQueue(); await settle();
    assert.strictEqual(A.relicNew, '');
    assert.strictEqual(A.msg, '새 유물: 도둑 방울');
    // 여러 판이 한꺼번에 올라가 2개 이상이면 개수로 알린다
    LW.game.state = 'TITLE';
    srv.up = false;
    A.onRunStart(); A.onRunEnd(fakeGame({ time: 100, kills: 1, level: 1 })); const ida = A.lastRunId;
    A.onRunStart(); A.onRunEnd(fakeGame({ time: 100, kills: 1, level: 1 })); const idb = A.lastRunId;
    await settle();
    srv.relicDrop = { [ida]: 'flint', [idb]: 'oilkey' }; srv.runRelics = { have: ['longcoal', 'rattle', 'flint', 'oilkey'], dailyLeft: 1 };
    A.msg = '';
    srv.up = true; await LW.net.health(); await A.flushQueue(); await settle();
    assert.strictEqual(A.msg, '새 유물 2개');
    assert.strictEqual(A.relicsHave().length, 4);
  });

  await test('유물 13: 로그아웃과 401 뒤 relicsHave()가 빈 목록이고, 계정을 바꾸면 새 계정의 목록이다', async () => {
    const env = makeEnv();
    env.srv.relics = { have: ['flint'], dailyLeft: 3 };
    await env.LW.account.init(); await env.LW.net.health(); await env.LW.account.onOnline(); await settle();
    const { LW, srv } = env, A = LW.account;
    assert.strictEqual(A.relicsHave().length, 1);
    // 401: 판 올리기에서 세션 만료를 받는다
    srv.session = false;
    A.onRunStart(); A.onRunEnd(fakeGame({ time: 100, kills: 1, level: 1 })); await settle();
    assert.strictEqual(A.loggedIn, false);
    assert.deepStrictEqual(arr(A.relicsHave()), []);
    assert.strictEqual(JSON.parse(env.store['lanternwake.v1.account']).relics, null);
    // 다시 로그인하면 서버 목록, 계정이 바뀌면 새 계정의 목록
    srv.session = true; srv.relics = { have: ['rattle', 'ashwick'], dailyLeft: 1 }; srv.uid = 9;
    await A.onOnline(); await settle();
    assert.strictEqual(A.uid, 9);
    assert.deepStrictEqual(arr(A.relicsHave()), ['rattle', 'ashwick']);
    srv.relics = { have: ['oilvial'], dailyLeft: 2 }; srv.uid = 11;
    await A.onOnline(); await settle();
    assert.strictEqual(A.uid, 11);
    assert.deepStrictEqual(arr(A.relicsHave()), ['oilvial']);
  });

  await test('유물 14: 옛 저장본(relics 칸 없음)이 그대로 읽히고, 깨진 relics 는 모양을 맞춘다', async () => {
    const old = { uid: 7, nickname: '테스터', nicknameSet: true, imported: true, importDone: true };
    const env = makeEnv({ 'lanternwake.v1.account': JSON.stringify(old) });
    assert.strictEqual(env.LW.account.loggedIn, true);
    assert.deepStrictEqual(arr(env.LW.account.relicsHave()), []);
    assert.strictEqual(env.LW.account.relicsActive(), false);
    const env2 = makeEnv({ 'lanternwake.v1.account': JSON.stringify(Object.assign({}, old, { relics: { have: ['flint', 'zzz', 3], dailyLeft: 'x' } })) });
    assert.deepStrictEqual(arr(env2.LW.account.relicsHave()), ['flint']);
    assert.strictEqual(env2.LW.account.relicsDailyLeft(), 0);
    const env3 = makeEnv({ 'lanternwake.v1.account': JSON.stringify(Object.assign({}, old, { relics: [1, 2] })) });
    assert.deepStrictEqual(arr(env3.LW.account.relicsHave()), []);
  });

  await test('유물 15: 사유 relic 의 결과 문구', async () => {
    const { LW } = makeEnv();
    assert.strictEqual(LW.account.lineOf({ status: 'unranked', reason: 'relic' }), '유물 판: 순위 제외');
    assert.strictEqual(LW.account.lineOf({ status: 'duplicate', first: 'unranked', reason: 'relic' }), '유물 판: 순위 제외');
  });

  console.log(passed + '개 통과');
})();
