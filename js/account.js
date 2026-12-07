// 계정: 로그인 상태, 닉네임, 설정 동기화, 판 제출 대기열, 시작 표, 순위표 저장본.
// 서버가 없거나 /api/health 가 실패하면 status 가 'offline' 이 되고, 게임은 그대로 돈다.
// 구글 클라이언트 ID 는 이 코드에 없다(서버가 /api/auth/start 에서 처리한다).
(function () {
  const STATE = LW.STATE;
  const net = LW.net;
  const account = LW.account = {
    enabled: LW.ACCOUNT,
    status: LW.ACCOUNT ? 'checking' : 'off',   // off(계정 기능 없음), checking, offline, online
    loggedIn: false,       // 저장된 계정 정보나 서버 확인으로 로그인 상태인가
    verified: false,       // 이번 실행에서 서버가 세션을 확인했는가
    uid: 0, nickname: '', nicknameSet: false,
    msg: '', msgAt: 0,     // 화면에 잠깐 보이는 안내 글
    resultLine: '',        // 결과 화면의 한 줄(기록 올리는 중, 순위 반영 등)
    promptNick: false,     // 로그인 직후 닉네임을 아직 안 정했으면 true(화면이 한 번 닉네임 입력을 연다)
    loginResult: '',       // 주소의 login 매개변수(ok 또는 fail)
    boards: {},            // 보드 키(time, kills, time.easy ...)로 찾는다. account.boardKey 참고
    lastRunId: '', lastStatus: '',
    relicNew: ''           // 방금 끝난 판으로 새로 얻은 유물 id(결과 화면의 "새 유물" 줄, 새 판을 시작하면 비운다)
  };

  const acc = LW.storage.loadAccount();
  let queue = LW.storage.loadQueue();
  let tickets = LW.storage.loadTickets();
  const saved = LW.storage.loadBoard();
  let guestRuns = LW.storage.loadGuestRuns();
  acc.relics = acc.relics ? relicsOf(acc.relics) : null;     // 저장본이 깨졌어도 모양을 맞춘다(없는 옛 저장본은 null)
  let flushing = false, refilling = false, runSeq = 0, settingsTimer = 0;
  let reserved = null, fresh = null, dailyTicket = null;     // dailyTicket: account.requestDailyTicket가 받아 둔 도전 표(다음 onRunStart가 가져간다)
  let metaTimer = 0, metaFlushing = false, metaSkipped = false, guestFlushing = false, view = null, viewDirty = true;

  function nowSec() { return Math.floor(Date.now() / 1000); }
  function say(m) { account.msg = m; account.msgAt = performance.now(); }

  // 저장된 계정 정보가 있으면 먼저 로그인 상태로 보여 준다(서버 확인은 뒤에)
  if (acc.uid > 0) { account.loggedIn = true; account.uid = acc.uid; account.nickname = acc.nickname; account.nicknameSet = acc.nicknameSet; }

  // ===== 표시용 =====
  account.records = function () { return acc.records; };
  account.queueCount = function () {
    let n = 0;
    for (let i = 0; i < queue.length; i++) if (queue[i].uid === account.uid) n++;
    return n;
  };
  account.ticketCount = function () { return validTickets().length; };

  // ===== 로그인 상태 =====
  function applyMe(d) {
    const u = d.user;
    const switched = acc.uid !== u.id;
    if (switched) acc.importDone = false;               // 다른 계정이면 이 기기의 가져오기 기록은 새로 시작
    account.loggedIn = true; account.verified = true;
    account.uid = acc.uid = u.id;
    account.nickname = acc.nickname = u.nickname;
    account.nicknameSet = acc.nicknameSet = !!u.nicknameSet;
    acc.imported = !!d.imported;
    acc.records = recordsOf(d.records);
    // 못 올린 구매는 같은 계정으로 다시 로그인했을 때만 이어서 올린다(uid 가 없는 옛 저장본은 지금 계정 것으로 본다)
    if (acc.metaWant && (acc.metaWant.uid || (switched ? 0 : u.id)) !== u.id) acc.metaWant = null;
    acc.meta = d.meta ? metaOf(d.meta) : null;          // meta 가 없는 옛 서버에서는 계정 성장을 쓰지 않는다
    acc.relics = d.relics ? relicsOf(d.relics) : null;  // relics 가 없는 옛 서버(기능 꺼짐)에서는 유물을 쓰지 않는다
    viewDirty = true;
    LW.storage.saveAccount(acc);
    if (LW.codex) LW.codex.retroAgain();                              // 계정 기록이 들어왔으니 도감 소급 해제를 다시 돌린다
    if (switched) rebuildBoards(true);                  // 이전 계정의 "내 순위"와 강조 줄을 지운다
  }
  // 서버의 유물 장부 사본 { have, dailyLeft }. 문자열 id 가운데 LW.RELICS 에 있는 것만, 겹침 없이 받는다(서버 순서 그대로).
  function relicsOf(r) {
    const have = [], src = r && Array.isArray(r.have) ? r.have : [];
    let i, id;
    for (i = 0; i < src.length; i++) {
      id = src[i];
      if (typeof id === 'string' && LW.RELICS.BY_ID[id] && have.indexOf(id) < 0) have.push(id);
    }
    return { have: have, dailyLeft: r && r.dailyLeft > 0 ? Math.min(LW.RELICS.dailyEvery, Math.floor(r.dailyLeft)) : 0 };
  }
  const NO_RELICS = [];
  // 가진 유물 id 목록. 로그인 상태이고 이 계정의 사본일 때만 있고, 아니면 빈 목록이다. 바뀌지 않으면 같은 배열이다.
  account.relicsHave = function () {
    return account.loggedIn && account.uid > 0 && acc.uid === account.uid && acc.relics ? acc.relics.have : NO_RELICS;
  };
  // 서버가 유물 장부를 주는가(옛 서버나 기능이 꺼졌으면 거짓. 장착 화면이 구획을 숨길 때 쓴다)
  account.relicsActive = function () { return account.loggedIn && account.uid > 0 && acc.uid === account.uid && !!acc.relics; };
  account.relicsDailyLeft = function () { return account.relicsActive() ? acc.relics.dailyLeft : 0; };
  function recordsOf(r) {
    return { bestTimeMs: r.bestTimeMs | 0, bestKills: r.bestKills | 0, bestLevel: r.bestLevel | 0, wins: r.wins | 0, runs: r.runs | 0, fullDawns: r.fullDawns | 0 };
  }
  // 게스트로 돌아간다. 대기열은 uid 별로 남겨 두고(다시 로그인하면 올린다), 계정 정보와 그 계정의 표는 지운다.
  // keepWant 가 참이면(세션 만료) 못 올린 구매를 uid 를 붙여 남긴다. 로그아웃과 탈퇴는 버린다.
  function toGuest(keepWant) {
    const uid = account.uid, want = keepWant && acc.metaWant && uid > 0 ? acc.metaWant : null;
    if (want) want.uid = uid;
    account.loggedIn = false; account.verified = false; account.uid = 0; account.nickname = ''; account.nicknameSet = false;
    acc.uid = 0; acc.nickname = ''; acc.nicknameSet = false; acc.imported = false; acc.importDone = false;
    acc.records = recordsOf({});
    acc.meta = null; acc.metaWant = want; viewDirty = true;     // 이 기기는 게스트 성장으로 돌아간다
    acc.relics = null;                                           // 유물은 서버 장부가 원본이다(장착 설정 relicEq 는 남긴다)
    clearTimeout(metaTimer);
    LW.storage.saveAccount(acc);
    tickets = tickets.filter(function (t) { return t.uid !== uid; });
    LW.storage.saveTickets(tickets);
    reserved = null; fresh = null; dailyTicket = null;
    if (LW.daily) LW.daily.clearMe();
    account.promptNick = false;
    rebuildBoards(true);
  }

  // 서버에서 내 정보를 받아 적용하고, 설정 동기화, 기록 가져오기, 표 채우기, 대기열 올리기를 이어서 한다.
  function refreshMe() {
    return net.get('me', 6000).then(function (r) {
      if (r.ok && r.data && r.data.user) {
        applyMe(r.data);
        syncSettings(r.data.settings, r.data.settingsRev | 0);
        if (account.loginResult === 'ok' && !account.nicknameSet) account.promptNick = true;
        account.loginResult = '';
        return importOnce(r.data).then(function () {
          refillTickets();
          flushAll();
        });
      }
      if (r.status === 401) { if (account.loggedIn) toGuest(true); return; }
      if (r.status === 403 && r.data && r.data.error === 'banned') { say('이 계정은 이용할 수 없어요'); return; }
      if (r.netError || r.status >= 500) { net.up = false; account.status = 'offline'; }
    });
  }

  account.init = function () {
    // 구글에서 돌아온 주소(/?login=ok 또는 ?login=fail&r=사유)를 읽고 주소창에서 지운다
    try {
      const qs = new URLSearchParams(location.search), lr = qs.get('login');
      if (lr === 'ok' || lr === 'fail') {
        account.loginResult = lr;
        qs.delete('login'); qs.delete('r');
        const rest = qs.toString();
        history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
        if (lr === 'fail') say('로그인하지 못했어요. 다시 시도해 주세요.');
      }
    } catch (e) { /* 무시 */ }
    if (!account.enabled) return Promise.resolve();
    return net.health().then(function (up) {
      account.status = up ? 'online' : 'offline';
      if (!up) { net.schedule('health', recheck); return; }
      if (LW.daily) LW.daily.fetch(true);        // 오늘의 도전 정보(로그인과 상관없이 받는다)
      const p = LW.params.devLogin && !account.verified ? account.devLogin(LW.params.devLogin) : refreshMe();
      return p;
    });
  };

  function recheck() {
    return net.health().then(function (up) {
      account.status = up ? 'online' : 'offline';
      if (!up) { net.schedule('health', recheck); return; }
      net.resetBackoff('health');
      if (LW.daily) LW.daily.fetch(false);
      return refreshMe();
    });
  }
  account.onOnline = function () { if (account.enabled) recheck(); };
  account.onOffline = function () { if (account.enabled) account.status = 'offline'; };

  // 개발용 가짜 로그인(자동 검사 전용, ?devlogin=이름). 개발 서버가 아니면 404 라서 아무 일도 일어나지 않는다.
  account.devLogin = function (name) {
    return net.request('GET', 'dev/login?name=' + encodeURIComponent(name), null, 5000, { manualRedirect: true }).then(function () {
      account.loginResult = 'ok';
      return refreshMe();
    });
  };

  // 구글 로그인: 같은 출처의 /api/auth/start 로 이동한다(서버가 구글로 보낸다). TITLE 에서만, 서버가 살아 있을 때만.
  account.login = function () {
    if (!account.enabled || !net.up || LW.game.state !== STATE.ACCOUNT && LW.game.state !== STATE.TITLE) return false;
    location.href = LW.API + 'auth/start';
    return true;
  };

  account.logout = function () {
    return net.post('auth/logout', {}, 6000).then(function (r) {
      if (r.netError) { say('오프라인이라 로그아웃할 수 없어요'); return false; }
      // 서버 세션이 살아 있는데 로컬만 게스트로 바꾸면 다음 실행 때 다시 로그인되므로, 성공(또는 이미 세션 없음)일 때만 바꾼다
      if (!r.ok && r.status !== 401) { say('로그아웃하지 못했어요. 다시 시도해 주세요'); return false; }
      toGuest();
      return true;
    });
  };

  account.deleteAccount = function () {
    return net.del('me', { confirm: 'DELETE' }, 8000).then(function (r) {
      if (r.netError) { say('오프라인이라 삭제할 수 없어요'); return false; }
      if (!r.ok && r.status !== 401) { say('삭제하지 못했어요. 다시 시도해 주세요.'); return false; }
      const uid = account.uid;
      queue = queue.filter(function (q) { return q.uid !== uid; });
      LW.storage.saveQueue(queue);
      toGuest();
      return true;
    });
  };

  const NICK_RULE = '2~12자, 한글, 영문, 숫자, _만 쓸 수 있어요';
  account.NICK_RULE = NICK_RULE;
  // 결과: { ok: true } 또는 { ok: false, error: '화면에 보일 문구' }
  account.setNickname = function (name) {
    name = String(name || '').trim();
    if (name.normalize) name = name.normalize('NFC');
    if (!/^[가-힣A-Za-z0-9_]{2,12}$/.test(name)) return Promise.resolve({ ok: false, error: NICK_RULE });
    return net.put('me/nickname', { nickname: name }, 8000).then(function (r) {
      if (r.ok && r.data && r.data.nickname) {
        account.nickname = acc.nickname = r.data.nickname; account.nicknameSet = acc.nicknameSet = true;
        LW.storage.saveAccount(acc);
        rebuildBoards(false);                             // 강조 줄만 새 닉네임으로 다시 계산한다
        return { ok: true };
      }
      const e = r.data && r.data.error;
      if (e === 'nickname_taken') return { ok: false, error: '이미 쓰는 이름이에요' };
      if (e === 'too_soon') return { ok: false, error: '닉네임은 하루에 한 번 바꿀 수 있어요' };
      if (e === 'invalid_nickname') return { ok: false, error: '쓸 수 없는 이름이에요. ' + NICK_RULE };
      if (r.status === 401) { toGuest(true); return { ok: false, error: '다시 로그인해 주세요' }; }
      return { ok: false, error: r.netError ? '서버에 연결할 수 없어요' : '저장하지 못했어요. 다시 시도해 주세요.' };
    });
  };

  // ===== 설정 동기화(소리, 진동, 데미지 숫자. 화질은 제외) =====
  function syncBody() {
    const s = LW.settings;
    return { settings: { sound: !!s.sound, vibrate: !!s.vibrate, dmgNumbers: !!s.dmgNumbers }, rev: s.rev };
  }
  function syncSettings(st, rev) {
    if (!st) return;
    const local = LW.settings.rev | 0;
    if (rev > local) {
      LW.applySyncedSettings(st, rev);
      if (LW.audio) LW.audio.applySettings();
      if (LW.quality) LW.quality.apply(LW.quality.level);   // 데미지 숫자 설정이 화질 단계의 숫자 상한에 들어간다
    } else if (local > rev) {
      net.put('me/settings', syncBody(), 6000);
    }
  }
  account.onSettingsChanged = function () {
    if (!account.enabled || !account.loggedIn) return;
    clearTimeout(settingsTimer);
    settingsTimer = setTimeout(function () {
      if (account.loggedIn && net.up) net.put('me/settings', syncBody(), 6000);
    }, 1500);
  };

  // ===== 게스트 기록 한 번 합치기 =====
  function importOnce(me) {
    const r = LW.records;
    if (me.imported || acc.importDone || !(r.runs > 0)) return Promise.resolve();
    const body = { ver: LW.VERSION, records: { bestTime: r.bestTime, bestKills: r.bestKills, bestLevel: r.bestLevel, wins: r.wins, runs: r.runs, fullDawns: r.fullDawns } };
    return net.post('me/import', body, 8000).then(function (res) {
      if (res.ok && res.data && res.data.records) {
        acc.records = recordsOf(res.data.records); acc.importDone = true; acc.imported = true;
        LW.storage.saveAccount(acc);
        if (LW.codex) LW.codex.retroAgain();
      } else if (res.status === 409) {
        acc.importDone = true; LW.storage.saveAccount(acc);
      }
    });
  }

  // ===== 시작 표(ticket) =====
  function validTickets() {
    const t = nowSec() + 60, out = [];
    for (let i = 0; i < tickets.length; i++) if (tickets[i].uid === account.uid && tickets[i].expiresAt > t) out.push(tickets[i]);
    return out;
  }
  // 도전 표(daily 칸이 있는 표)는 그 도전 판에만 쓰이므로 풀에 넣지 않고 버린다. 일반 판이 쓰면 서버가 no_ticket으로 본다.
  function pool(t) { if (t && !t.daily) { tickets.push(t); LW.storage.saveTickets(tickets); } }
  // 이 판이 들고 있던 표(예약, 새로 받은 것)를 풀로 돌려놓는다. 끝나지 않은 판을 버릴 때 쓴다.
  function releaseRun() {
    const a = reserved, b = fresh;
    reserved = null; fresh = null;
    pool(a); pool(b);
  }
  function toTicket(uid, o) { return { uid: uid, id: o.id, issuedAt: o.issuedAt, expiresAt: o.expiresAt }; }

  // 미리 받은 표를 LW.TICKET_POOL 장까지 채운다(로그인, 온라인, TITLE 일 때). 만료된 표는 버린다.
  function refillTickets() {
    if (refilling || !account.loggedIn || !net.up || LW.game.state !== STATE.TITLE) return Promise.resolve();
    const n = nowSec();
    tickets = tickets.filter(function (t) { return t.expiresAt > n; });
    const need = LW.TICKET_POOL - validTickets().length;
    if (need <= 0) { LW.storage.saveTickets(tickets); return Promise.resolve(); }
    refilling = true;
    const uid = account.uid;
    return net.post('runs/tickets', { count: Math.min(5, need) }, 5000).then(function (r) {
      refilling = false;
      if (r.ok && r.data && r.data.tickets && account.uid === uid) {
        for (let i = 0; i < r.data.tickets.length; i++) tickets.push(toTicket(uid, r.data.tickets[i]));
      }
      LW.storage.saveTickets(tickets);
    });
  }
  account.refillTickets = refillTickets;

  // 판 시작: 미리 받은 표 하나를 예약하고, 새 표를 요청한다(3초 제한, 기다리지 않는다)
  let runChar = '';                // 판 시작 때 고른 캐릭터. 판 중간에 로그아웃하거나 바뀌어도 요약에는 이 값을 쓴다
  let runUid = 0;                  // 판 시작 때의 uid. 판 도중 세션이 끝나도 유물 판은 이 계정의 대기열로 간다
  account.onRunStart = function () {
    const seq = ++runSeq, uid = account.uid;
    runChar = LW.curChar().id; runUid = uid;
    releaseRun();                    // 이전 판이 끝나지 않았다면(타이틀로 나감, 앱 재개) 그 판의 표를 돌려놓는다
    account.resultLine = ''; account.lastRunId = ''; account.lastStatus = ''; account.relicNew = '';
    // 도전 판은 LW.daily.start가 받아 둔 도전 표를 쓰고, 일반 표는 예약하지도 요청하지도 않는다.
    // 자동 검사의 시험 도전 판(day가 test)은 서버를 쓰지 않는다.
    const dg = LW.game.daily;
    if (dg) {
      if (dg.day !== 'test' && dailyTicket && dailyTicket.daily === dg.day && dailyTicket.uid === uid) reserved = dailyTicket;
      dailyTicket = null;
      return;
    }
    dailyTicket = null;
    // 성장 판과 유물 판은 서버가 순위에 올리지 않고 표도 쓰지 않으므로 표를 예약하거나 요청하지 않는다(미리 받은 표는 풀에 그대로 남는다)
    if (!account.enabled || !account.loggedIn || growNow() > 0 || relicNow() > 0) return;
    const list = validTickets();
    // 끝나지 않은 판의 표가 돌아와 풀이 넘치면 가장 최근 표를 쓰고 새 표는 요청하지 않는다.
    // 서버는 미사용 표가 6장을 넘으면 가장 오래된 표를 지우므로, 풀을 넘겨 요청하면 들고 있는 표가 지워진다.
    const over = list.length > LW.TICKET_POOL;
    if (list.length) {
      reserved = over ? list[list.length - 1] : list[0];
      tickets.splice(tickets.indexOf(reserved), 1);
      LW.storage.saveTickets(tickets);
    }
    if (!net.up || over) return;
    net.post('runs/tickets', { count: 1 }, 3000).then(function (r) {
      if (!(r.ok && r.data && r.data.tickets && r.data.tickets[0])) return;
      const t = toTicket(uid, r.data.tickets[0]);
      if (seq === runSeq && account.uid === uid) fresh = t;     // 판이 아직 진행 중이면 이 판이 쓴다
      else if (account.uid === uid) pool(t);                    // 늦게 도착했으면 다음 판을 위해 넣어 둔다
    });
  };

  // 오늘의 도전 표 한 장을 요청한다(LW.daily.start가 부른다). 결과: { ok: true, daily } 또는 { ok: false, why }.
  // why: changed(날짜가 바뀜), guest(세션이 끝남), offline, fail. 받은 표는 다음 onRunStart가 가져간다.
  account.requestDailyTicket = function (day) {
    const uid = account.uid;
    return net.post('runs/tickets', { count: 1, daily: day }, 5000).then(function (r) {
      const t = r.ok && r.data && r.data.tickets && r.data.tickets[0], d = r.data && r.data.daily;
      if (t && d && typeof d.day === 'string' && typeof d.seed === 'number' && typeof d.mod === 'string' && account.uid === uid) {
        dailyTicket = toTicket(uid, t);
        dailyTicket.daily = d.day;
        return { ok: true, daily: d };
      }
      if (r.status === 409) return { ok: false, why: 'changed' };
      if (r.status === 401) { toGuest(true); return { ok: false, why: 'guest' }; }
      if (r.netError) { net.up = false; account.status = 'offline'; net.schedule('health', recheck); return { ok: false, why: 'offline' }; }
      return { ok: false, why: 'fail' };
    });
  };

  // 끝나지 않은 판을 버린다(일시정지에서 타이틀로). 표는 풀로 돌아가고 늦게 오는 새 표도 풀로 간다.
  account.onRunAbort = function () {
    runSeq++;
    releaseRun();
  };

  // ===== 판 요약과 제출 =====
  function uuid() {
    const b = new Uint8Array(16);
    let i;
    try { crypto.getRandomValues(b); } catch (e) { for (i = 0; i < 16; i++) b[i] = Math.random() * 256; }
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    let h = '';
    for (i = 0; i < 16; i++) { h += (b[i] + 256).toString(16).slice(1); if (i === 3 || i === 5 || i === 7 || i === 9) h += '-'; }
    return h;
  }
  // run.runStat 의 버퍼(Uint16Array, Uint8Array)를 서버 형식의 일반 배열로 바꾼다. 판이 끝난 뒤라 할당해도 된다.
  // 이번 판에 적용된 성장 칸 수(강화 단계 수와 재주 칸 수의 합). 맨몸 판과 맨몸 도전 판은 0이다.
  function growNow() { return LW.meta && LW.meta.snap ? LW.meta.snap.grow | 0 : 0; }
  // 이번 판에 낀 유물 수(맨몸 판과 맨몸 도전 판은 0)
  // 이번 판에 낀 유물 id 배열(판이 끝난 뒤에 한 번만 만든다)
  function relicIds() {
    const rs = LW.relics && LW.relics.snap, out = [];
    if (rs && rs.n > 0) { out.push(rs.id0); if (rs.n > 1) out.push(rs.id1); }
    return out;
  }
  function relicNow() { return LW.relics && LW.relics.snap ? LW.relics.snap.n | 0 : 0; }
  function buildSummary(g) {
    const run = g.runStat, won = !!g.won;
    // 승리 판의 timeMs 는 정확히 승리 시각(LW.WIN_TIME * 1000)이어야 한다(승리 프레임의 run.time 은 승리 시각을 조금 넘을 수 있다, 리뷰 B6)
    const timeMs = won ? LW.WIN_TIME * 1000 : Math.max(1, Math.min(LW.WIN_TIME * 1000 - 1, Math.round(g.time * 1000)));
    const len = Math.max(1, Math.min(15, Math.ceil(timeMs / 60000)));
    const kpm = [], lvm = [];
    let i;
    for (i = 0; i < len; i++) { kpm.push(run.kpm[i]); lvm.push(i < run.minute ? run.lvm[i] : g.level); }
    for (i = len; i < 15; i++) kpm[len - 1] += run.kpm[i];      // 분 경계에 딱 걸린 처치는 마지막 칸에 합친다
    lvm[len - 1] = g.level;
    const out = {
      clientRunId: uuid(), ticket: null, ver: LW.VERSION, timeMs: timeMs, kills: g.kills, level: g.level,
      won: won, fullDawn: !!g.full, elites: run.elites, bosses: run.bosses, kpm: kpm, lvm: lvm,
      endedAt: nowSec(), char: runChar || LW.curChar().id, grow: growNow(), diff: g.diff || 'normal', relics: relicIds()
    };
    // 오늘의 도전 판(서버가 정한 날짜, 시드, 변형자). 자동 검사의 시험 도전 판(day가 test)은 넣지 않는다.
    if (g.daily && g.daily.day !== 'test') out.daily = { day: g.daily.day, seed: g.daily.seed, mod: g.daily.mod };
    // 기본 맵이 아닌 판만 map을 넣는다(기본 맵 요약은 예전과 같다). 서버는 이 판을 순위에서 뺀다.
    if (g.map && g.map !== LW.MAPS.def) out.map = g.map;
    return out;
  }
  account.buildSummary = buildSummary;

  // 판 종료: 로그인 상태면 대기열에 넣고 올린다. 네트워크를 기다리지 않는다.
  account.onRunEnd = function (run) {
    runSeq++;                       // 이 판의 늦은 표 응답은 pool 로 간다
    if (!account.enabled) return;
    if (LW.params.cheat && !LW.params.devLogin) { account.resultLine = '시험 모드: 순위 제외'; releaseRun(); return; }
    const s = buildSummary(run);
    if (!account.loggedIn) {
      reserved = null; fresh = null;
      // 판 도중 세션이 끝난 유물 판은 guest 로 올리면 서버가 버린다. 시작 때의 계정 대기열에 넣어 같은 계정이 다시 로그인하면 올린다.
      if (s.relics.length > 0 && runUid > 0) {
        queue.push({ uid: runUid, run: s });
        while (queue.length > LW.QUEUE_MAX) queue.shift();
        LW.storage.saveQueue(queue);
        account.lastRunId = s.clientRunId; account.lastStatus = 'pending';
        account.resultLine = '다시 로그인하면 기록이 올라가요';
        return;
      }
      account.resultLine = '로그인하면 순위에 오를 수 있어요';
      // 게스트 판은 요약을 남겨 두었다가 로그인 뒤 계정에 올린다(DESIGN-META.md 7.4). 자동 검사 판은 남기지 않는다.
      if (!LW.AUTOTEST) {
        s.guest = true;
        guestRuns.push(s);
        while (guestRuns.length > guestCap()) guestRuns.shift();     // 오래된 판부터 버린다
        LW.storage.saveGuestRuns(guestRuns);
      }
      return;
    }
    let t = fresh || reserved;
    if (fresh && reserved) pool(reserved);       // 새 표가 도착했으면 그것을 쓰고 미리 받은 표는 돌려놓는다
    // 30초 미만 판은 서버가 표를 쓰지 않고, 성장 판과 유물 판은 순위에 오르지 않으므로 표를 붙이지 않고 돌려놓는다
    if (s.timeMs < 30000 || s.grow > 0 || s.relics.length > 0 || s.map) { pool(t); t = null; }
    s.ticket = t ? t.id : null;
    reserved = null; fresh = null;
    queue.push({ uid: account.uid, run: s });
    while (queue.length > LW.QUEUE_MAX) queue.shift();     // 가장 오래된 항목부터 버린다
    LW.storage.saveQueue(queue);
    viewDirty = true;                                      // 화면의 예상 불씨에 이 판이 더해진다
    account.lastRunId = s.clientRunId;
    account.lastStatus = 'pending';
    account.resultLine = net.up ? '기록 올리는 중' : '오프라인: 연결되면 올라가요';
    flushAll();
  };

  const REASON = {
    old_version: '순위 제외: 이전 버전',
    no_ticket: '순위 제외: 시작 표가 없었어요',
    ticket_expired: '순위 제외: 시작 표가 만료됐어요',
    too_short: '순위 제외: 30초 미만',
    grown: '성장 판: 순위 제외',
    relic: '유물 판: 순위 제외',
    map: '그믐 숲: 순위 제외'
  };
  function lineOf(res) {
    const st = res.status === 'duplicate' ? res.first : res.status;
    if (st === 'ranked' && res.daily) {
      const dr = res.rank;
      return '오늘의 도전' + (dr && typeof dr === 'object' && dr.time ? ' ' + dr.time + '위' : ' 순위 반영') + (res.bonus > 0 ? ', 불씨 +' + res.bonus : '');
    }
    if (st === 'ranked') {
      const rk = res.rank;
      const dn = res.diff && res.diff !== 'normal' && LW.DIFFICULTY.names[res.diff] ? '(' + LW.DIFFICULTY.names[res.diff] + ')' : '';
      return rk && typeof rk === 'object' ? '순위 반영' + dn + ': 생존 ' + rk.time + '위, 처치 ' + rk.kills + '위' : '순위 반영' + dn;
    }
    if (st === 'unranked') return REASON[res.reason] || '순위 제외';
    return '기록이 받아들여지지 않았어요';
  }
  account.lineOf = lineOf;

  // 서버가 받는 판 번호 형식(server/game_api.py CLIENT_RUN_ID_RE). 밖이면 서버가 무시하므로 보내지 않고 지운다.
  const RUN_ID_RE = /^[A-Za-z0-9-]{8,64}$/;
  function okRunId(s) { return typeof s === 'string' && RUN_ID_RE.test(s); }
  function dropBadRuns() {
    const q = queue.filter(function (x) { return x && x.run && okRunId(x.run.clientRunId); });
    if (q.length !== queue.length) { queue = q; LW.storage.saveQueue(queue); viewDirty = true; }
    const g = guestRuns.filter(function (x) { return x && okRunId(x.clientRunId); });
    if (g.length !== guestRuns.length) { guestRuns = g; LW.storage.saveGuestRuns(guestRuns); }
  }
  // 서버 결과의 불씨와 빛이 오면 결과 화면의 값을 그 값으로 바꾸고 화면 문자열을 다시 만든다(DESIGN-META.md 8.4).
  function applyGain(res) {
    const run = LW.game, mg = run && run.metaGain, RULES = LW.META;
    if (!mg || !RULES || typeof res.coins !== 'number' || typeof res.lux !== 'number') return;
    if (mg.coins === res.coins && mg.lux === res.lux) return;
    mg.coins = res.coins; mg.lux = res.lux;
    mg.lvAfter = RULES.levelOf((mg.xpBefore | 0) + res.lux);
    if (run.state === STATE.RESULT && LW.ui && LW.ui.buildResult) LW.ui.buildResult(run);
  }

  // 서버 결과의 relic(그 판으로 얻은 유물)을 처리한다(DESIGN-160-RELICS.md 5.4). 방금 끝난 판이고 결과 화면이 열려 있으면 relicNew 를 세우고
  // 화면을 다시 만든다. 그 밖에는 안내 글로 알린다(여러 판이 한꺼번에 오르면 개수로). 이미 가진 유물은 다시 알리지 않는다.
  // 최상위 relics(가진 목록)가 먼저 들어와 있어도 되도록, 알릴지는 호출한 쪽이 넘긴 이전 목록(before)으로 정한다.
  function takeRelicResults(results, before) {
    const run = LW.game, late = [];
    let k, res;
    for (k = 0; k < results.length; k++) {
      res = results[k];
      if (typeof res.relic !== 'string' || !LW.RELICS.BY_ID[res.relic]) continue;
      if (res.clientRunId === account.lastRunId && run && run.state === STATE.RESULT) {
        account.relicNew = res.relic;
        if (LW.ui && LW.ui.buildResult) LW.ui.buildResult(run);
      } else if (before.indexOf(res.relic) < 0 && late.indexOf(res.relic) < 0) late.push(res.relic);
    }
    if (late.length === 1) say('새 유물: ' + LW.RELICS.BY_ID[late[0]].name);
    else if (late.length > 1) say('새 유물 ' + late.length + '개');
  }
  // 응답의 최상위 relics 를 사본에 넣는다(계정이 바뀌지 않았을 때만)
  function takeRelics(d, uid) {
    if (!d.relics || account.uid !== uid) return;
    acc.relics = relicsOf(d.relics);
    LW.storage.saveAccount(acc);
  }

  // 같은 uid 의 항목을 20개씩 올린다. 결과를 받은 항목은 지운다. 네트워크 오류와 5xx 는 남기고 다시 시도를 예약한다.
  function flushQueue() {
    if (flushing || !account.enabled || !account.loggedIn || !net.up) return Promise.resolve();
    dropBadRuns();
    const items = [], uid = account.uid;
    let dailyRan = false;
    for (let i = 0; i < queue.length && items.length < 20; i++) if (queue[i].uid === uid) items.push(queue[i]);
    if (!items.length) return Promise.resolve();
    flushing = true;
    return net.post('runs', { runs: items.map(function (q) { return q.run; }) }, 10000).then(function (r) {
      flushing = false;
      let k;
      if (r.ok && r.data && r.data.results) {
        const done = {};
        const relicsBefore = account.relicsHave();
        for (k = 0; k < r.data.results.length; k++) {
          const res = r.data.results[k];
          done[res.clientRunId] = true;
          if (res.clientRunId === account.lastRunId) { account.lastStatus = res.status; account.resultLine = lineOf(res); applyGain(res); }
          if (res.daily && LW.daily) dailyRan = true;
        }
        // 서버는 보낸 판마다 결과를 주고, 형식 오류로 무시한 판은 결과에 없다. 결과에 없는 판도 다시 보내도 같으므로 지운다.
        for (k = 0; k < items.length; k++) done[items[k].run.clientRunId] = true;
        const before = queue.length;
        queue = queue.filter(function (q) { return !(q.uid === uid && done[q.run.clientRunId]); });
        LW.storage.saveQueue(queue);
        if (r.data.records) { acc.records = recordsOf(r.data.records); LW.storage.saveAccount(acc); }
        takeRelics(r.data, uid);
        if (account.uid === uid) takeRelicResults(r.data.results, relicsBefore);
        if (r.data.meta && account.uid === uid) {
          // 구매 요청이 나가 있는 동안 온 응답은 더 오래된 상태일 수 있어 건너뛴다(구매 응답 뒤에 서버에서 다시 받는다)
          if (metaFlushing) metaSkipped = true; else takeMeta(r.data.meta);      // 서버가 계산한 불씨와 빛이 들어온다
        }
        viewDirty = true;
        invalidateBoards();
        if (dailyRan) { dailyRan = false; LW.daily.refreshSoon(); }      // 오늘의 내 순위와 보상 표시를 새로 받는다
        net.resetBackoff('flush');
        return queue.length < before ? flushQueue() : undefined;     // 이번에 지운 판이 없으면 다시 부르지 않는다
      }
      if (r.status === 401) { toGuest(true); say('다시 로그인해 주세요'); account.resultLine = '다시 로그인하면 기록이 올라가요'; return; }
      if (r.netError || r.status >= 500 || r.status === 429) {
        if (r.netError) { net.up = false; account.status = 'offline'; }
        if (account.lastStatus === 'pending') account.resultLine = '오프라인: 연결되면 올라가요';
        net.schedule('flush', function () { recheck().then(flushAll); });
        return;
      }
      if (r.status === 403) return;                       // 차단된 계정: 남겨 두고 멈춘다
      // 그 밖의 4xx 는 다시 보내도 같다: 이 묶음을 버린다
      const drop = {};
      for (k = 0; k < items.length; k++) drop[items[k].run.clientRunId] = true;
      queue = queue.filter(function (q) { return !(q.uid === uid && drop[q.run.clientRunId]); });
      LW.storage.saveQueue(queue);
      viewDirty = true;
      if (account.lastStatus === 'pending') account.resultLine = '기록이 받아들여지지 않았어요';
    });
  }
  account.flushQueue = flushQueue;

  // ===== 성장 동기화(DESIGN-META.md 7.3, 7.4) =====
  // 서버가 성장 상태를 갖는다(acc.meta). 화면에 보이는 값(metaView)은 서버 사본에 아직 못 올린 내 판의 예상 불씨와 빛을 더하고,
  // 아직 못 올린 구매(acc.metaWant)의 비용을 뺀 것이다. 올리는 순서는 항상 판 대기열, 게스트 판, 구매 순서다.
  function int0(v) { v = Math.floor(Number(v)); return v > 0 && isFinite(v) ? v : 0; }
  function metaOf(m) {
    const c = LW.META.clean(m);
    c.coinsTotal = int0(m.coinsTotal); c.guestLeft = int0(m.guestLeft);
    return c;
  }
  function guestCap() { return LW.META ? LW.META.guestRunCap : 50; }
  function takeMeta(m) {
    acc.meta = metaOf(m); viewDirty = true;
    LW.storage.saveAccount(acc);
  }

  // 계정 성장을 쓰는 상태인가: 로그인했고, 서버가 meta 를 준 적이 있다. 오프라인이어도 저장된 사본으로 쓴다.
  account.metaActive = function () { return account.loggedIn && account.uid > 0 && acc.uid === account.uid && !!acc.meta; };

  // 대기열에 남은 내 판의 예상 불씨와 빛(서버와 같은 식). 맨몸 판(grow 0)은 배율 1, 성장 판은 서버 재주에 알뜰한 손(c2)이 있을 때만 배율이 붙는다.
  function pendingGain() {
    const RULES = LW.META, out = { coins: 0, xp: 0 }, c2 = acc.meta.tree.indexOf('c2') >= 0;
    let i, s;
    for (i = 0; i < queue.length; i++) {
      if (queue[i].uid !== account.uid) continue;
      s = queue[i].run;
      out.coins += RULES.coinsOf(s, s.grow > 0 && c2 ? RULES.coinMul.c2 : 1);
      out.xp += RULES.luxOf(s);
    }
    return out;
  }
  // 서버 단계보다 올린 단계의 비용 합
  function wantCost(wantUp, srvUp) {
    const RULES = LW.META;
    let sum = 0, k, lv;
    for (k = 0; k < RULES.UP.length; k++)
      for (lv = srvUp[RULES.UP[k].id] || 0; lv < (wantUp[RULES.UP[k].id] || 0); lv++) sum += RULES.upCost(RULES.UP[k].id, lv);
    return sum;
  }
  // 화면과 판 시작이 쓰는 성장 상태. 바뀐 것이 없으면 같은 객체를 돌려준다(화면이 객체가 바뀐 때만 문구를 다시 만든다).
  account.metaView = function () {
    if (view && !viewDirty) return view;
    const RULES = LW.META, m = acc.meta, w = acc.metaWant, g = pendingGain(), up = {};
    let k;
    for (k in m.up) up[k] = m.up[k];
    if (w) for (k in w.up) if (w.up[k] > (up[k] || 0)) up[k] = w.up[k];
    view = RULES.clean({
      coins: Math.max(0, m.coins + g.coins - (w ? wantCost(w.up, m.up) : 0)), xp: m.xp + g.xp,
      up: up, tree: w ? w.tree : m.tree, treeRev: w ? w.treeRev : m.treeRev
    });
    viewDirty = false;
    return view;
  };
  // 구매와 배우기를 적는다(st 는 화면이 만든 새 상태, 재화 값은 무시한다). 오프라인에서도 된다.
  // 마지막 변경 1.5초 뒤, 또는 성장 화면을 나갈 때 서버에 올린다.
  account.setMetaWant = function (st) {
    const c = LW.META.clean(st), old = acc.metaWant;
    // 재주를 바꿨으면 treeRev 는 서버 값보다 반드시 커야 서버가 받는다(기기 시계가 느려도 된다)
    let rev = c.treeRev;
    const was = old ? old.treeRev : acc.meta ? acc.meta.treeRev : 0;
    if (rev !== was && acc.meta) rev = Math.max(rev, acc.meta.treeRev + 1);
    acc.metaWant = { up: c.up, tree: c.tree, treeRev: rev, guest: !!(old && old.guest), uid: account.uid };
    viewDirty = true;
    LW.storage.saveAccount(acc);
    clearTimeout(metaTimer);
    metaTimer = setTimeout(function () { flushAll(); }, 1500);
    return account.metaView();
  };
  account.onGrowthExit = function () {
    clearTimeout(metaTimer);
    if (acc.metaWant) flushAll();
  };

  // 서버가 일부만 받아들였는가: 요청한 단계보다 낮거나, 요청한 재주 칸이 빠졌다
  function shortfall(w, m) {
    const RULES = LW.META;
    let k, i;
    for (k = 0; k < RULES.UP.length; k++) if ((w.up[RULES.UP[k].id] || 0) > (m.up[RULES.UP[k].id] || 0)) return true;
    for (i = 0; i < w.tree.length; i++) if (m.tree.indexOf(w.tree[i]) < 0) return true;
    return false;
  }

  // 못 올린 구매를 올린다. 판 대기열과 게스트 판이 다 올라간 뒤에만 올리고(불씨가 먼저 들어와야 산다), 응답은 서버의 최종 상태다.
  function flushMeta() {
    const w = acc.metaWant;
    if (!w || !account.metaActive() || !net.up || metaFlushing || flushing || guestFlushing || account.queueCount() > 0 || guestRuns.length > 0) return Promise.resolve();
    metaFlushing = true;
    const uid = account.uid;
    return net.put('me/meta', { up: w.up, tree: w.tree, treeRev: w.treeRev }, 8000).then(function (r) {
      metaFlushing = false;
      if (account.uid !== uid) return;
      if (r.ok && r.data && r.data.meta) {
        const m = metaOf(r.data.meta), partial = shortfall(w, m);
        acc.meta = m;
        if (acc.metaWant === w) acc.metaWant = null;      // 그 사이 더 바꿨으면 새 요청이 남는다
        viewDirty = true;
        net.resetBackoff('meta');
        if (w.guest && !acc.metaWant) LW.meta.clearGuest();
        LW.storage.saveAccount(acc);
        if (partial) say('일부 강화가 되돌려졌어요');
        else if (w.guest) say('게스트 성장을 계정에 합쳤어요');
        if (metaSkipped) { metaSkipped = false; return refreshMe(); }     // 건너뛴 판 응답의 불씨와 빛을 서버에서 다시 받는다
        if (acc.metaWant) return flushMeta();             // 요청이 나가 있는 동안 더 산 것이 남았다(성공일 때만 다시 보내므로 끝없이 돌지 않는다)
        return;
      }
      if (r.status === 401) { toGuest(true); say('다시 로그인해 주세요'); return; }
      if (r.netError || r.status >= 500 || r.status === 429) {
        if (r.netError) { net.up = false; account.status = 'offline'; }
        net.schedule('meta', function () { recheck().then(flushAll); });
        return;
      }
      if (r.status === 403) return;                       // 차단된 계정: 남겨 두고 멈춘다
      if (r.status === 404) { acc.meta = null; viewDirty = true; LW.storage.saveAccount(acc); return; }   // 서버가 성장 기능을 껐다
      // 그 밖의 4xx 는 다시 보내도 같다: 이 구매 요청을 버리고 서버 상태를 따른다
      if (acc.metaWant === w) acc.metaWant = null;
      if (w.guest) LW.meta.clearGuest();
      viewDirty = true;
      LW.storage.saveAccount(acc);
      say('성장 상태를 저장하지 못했어요');
    });
  }
  account.flushMeta = flushMeta;

  // 게스트로 한 판의 요약을 20개씩 올린다. 결과를 받은 판은 어떤 상태든 지운다(서버가 검사하고 지급한다).
  function flushGuestRuns() {
    if (guestFlushing || flushing || !account.metaActive() || !net.up) return Promise.resolve();
    dropBadRuns();
    if (!guestRuns.length) return Promise.resolve();
    guestFlushing = true;
    const uid = account.uid, items = guestRuns.slice(0, 20);
    return net.post('runs', { runs: items }, 10000).then(function (r) {
      guestFlushing = false;
      if (account.uid !== uid) return;
      let k;
      const drop = {};
      if (r.ok && r.data && r.data.results) {
        const relicsBefore = account.relicsHave();
        for (k = 0; k < r.data.results.length; k++) drop[r.data.results[k].clientRunId] = true;
        for (k = 0; k < items.length; k++) drop[items[k].clientRunId] = true;     // 결과에 없는 판(형식 오류로 무시됨)도 지운다
        takeRelics(r.data, uid);
        if (account.uid === uid) takeRelicResults(r.data.results, relicsBefore);
        if (r.data.meta) takeMeta(r.data.meta);
        net.resetBackoff('guest');
      } else if (r.status === 401) { toGuest(true); say('다시 로그인해 주세요'); return; }
      else if (r.netError || r.status >= 500 || r.status === 429) {
        if (r.netError) { net.up = false; account.status = 'offline'; }
        net.schedule('guest', function () { recheck().then(flushAll); });
        return;
      } else if (r.status === 403) return;
      else for (k = 0; k < items.length; k++) drop[items[k].clientRunId] = true;     // 그 밖의 4xx 는 다시 보내도 같다
      const before = guestRuns.length;
      guestRuns = guestRuns.filter(function (q) { return !drop[q.clientRunId]; });
      LW.storage.saveGuestRuns(guestRuns);
      return guestRuns.length < before ? flushGuestRuns() : undefined;     // 이번에 지운 판이 없으면 다시 부르지 않는다
    });
  }

  // 게스트 판이 다 올라갔으면 게스트의 강화와 재주를 계정 상태와 합쳐 구매 요청으로 적는다(서버가 큰 쪽을 남기고 살 수 있는 만큼만 산다).
  // 합칠 것이 없으면 게스트 성장만 비운다. 구매 요청이 서버에 받아들여지면 게스트 성장을 비운다(flushMeta).
  function prepareTransfer() {
    if (!account.metaActive() || guestRuns.length || guestFlushing || metaFlushing || (acc.metaWant && acc.metaWant.guest)) return;
    const RULES = LW.META, g = LW.meta.guestState();
    const up = {};
    let k;
    if (!(g.coins > 0 || g.xp > 0 || RULES.growOf(g) > 0)) return;
    if (RULES.growOf(g) === 0) { LW.meta.clearGuest(); say('게스트 성장을 계정에 합쳤어요'); return; }
    const v = account.metaView();
    for (k in v.up) up[k] = v.up[k];
    for (k in g.up) if (g.up[k] > (up[k] || 0)) up[k] = g.up[k];
    const useG = g.tree.length > 0 && g.treeRev > v.treeRev;
    acc.metaWant = { up: up, tree: useG ? g.tree : v.tree, treeRev: useG ? g.treeRev : v.treeRev, guest: true, uid: account.uid };
    viewDirty = true;
    LW.storage.saveAccount(acc);
  }

  // 올릴 것을 순서대로 올린다: 판 대기열, 게스트 판, 구매
  function flushAll() {
    return flushQueue().then(flushGuestRuns).then(function () {
      prepareTransfer();
      return flushMeta();
    });
  }
  account.flushAll = flushAll;

  // ===== 순위표 =====
  function fmtVal(board, e) {
    return board === 'time' ? LW.fmtTime(e.timeMs / 1000) : String(e.kills);
  }
  // 순위표 줄에 쓰는 캐릭터 정면 그림(축소). 캐릭터마다 한 번만 캔버스에 그려 두고 이후 drawImage 로 쓴다.
  // 없는 id 나 빈 문자열이면 null.
  // 논리 크기 28. 선명하게 보이도록 2배 크기로 한 번 그려 두고 화면에는 줄여 그린다(ui.js가 charIconSize로 줄인다).
  const CHAR_ICON = 28, CHAR_RES = 2, charIcons = {};
  account.charIcon = function (id) {
    if (!id) return null;
    let c = charIcons[id];
    if (c) return c;
    if (!LW.ART || !LW.ART.chars || !LW.ART.chars[id]) return null;   // 그림이 아직 없으면 캐시하지 않는다
    c = document.createElement('canvas');
    c.width = c.height = CHAR_ICON * CHAR_RES;
    LW.drawOwl(c.getContext('2d'), CHAR_ICON * CHAR_RES / 2, CHAR_ICON * CHAR_RES / 2, CHAR_ICON * CHAR_RES / 30, { facing: 0, flame: -1, char: id });
    charIcons[id] = c;
    return c;
  };
  account.charIconSize = CHAR_ICON;

  // 화면에 그릴 문자열을 받을 때 한 번 만든다(그리는 중에는 문자열을 만들지 않는다)
  function prepare(board, data, fetchedAt) {
    const rows = [];
    let i, e;
    const entries = data.entries || [];
    for (i = 0; i < entries.length; i++) {
      e = entries[i];
      rows.push({
        rank: String(e.rank), name: e.nickname, val: fmtVal(board, e),
        sub: (e.fullDawn ? '완전한 새벽  ' : '') + (board === 'time' ? '처치 ' + e.kills : '생존 ' + LW.fmtTime(e.timeMs / 1000)),
        char: typeof e.char === 'string' ? e.char : '', dawn: !!e.fullDawn, mine: account.loggedIn && e.nickname === account.nickname
      });
    }
    const me = data.me;
    let meStr = '';
    if (me) meStr = '내 순위 ' + me.rank + '위   ' + (board === 'time' ? '생존 ' + LW.fmtTime(me.timeMs / 1000) : '처치 ' + me.kills);
    return { rows: rows, meStr: meStr, hasMe: !!me, updatedAt: data.updatedAt | 0, fetchedAt: fetchedAt, stale: false, loading: false, error: false, raw: data };
  }
  // 보드 키: 중간은 time, kills(옛 저장본과 같다). 나머지는 time.easy 처럼 난이도를 붙인다. 서버 board_key 와 같은 규칙이다.
  account.boardKey = function (board, diff) {
    return diff && diff !== 'normal' && LW.DIFFICULTY.names[diff] ? board + '.' + diff : board;
  };
  const BOARD_KEYS = [];
  LW.DIFFICULTY.order.forEach(function (d) { BOARD_KEYS.push(account.boardKey('time', d), account.boardKey('kills', d)); });
  account.boardKeys = BOARD_KEYS;
  function baseOf(key) { return key.slice(0, key.indexOf('.') < 0 ? key.length : key.indexOf('.')); }
  function emptyBoard() { return { rows: [], meStr: '', hasMe: false, updatedAt: 0, fetchedAt: 0, stale: true, loading: false, error: false, raw: null }; }
  BOARD_KEYS.forEach(function (k) {
    const s = saved[k];
    if (s && s.entries) { account.boards[k] = prepare(baseOf(k), s, s.fetchedAt | 0); account.boards[k].stale = true; }
    else account.boards[k] = emptyBoard();
  });
  // 오늘의 도전 순위: 키는 time.dYYYYMMDD(서버 daily_board와 같다). 저장본에는 가장 최근에 받은 날짜 하나만 둔다.
  const DAY_KEY = /^time\.d\d{8}$/;
  account.dayKey = function (day) { return 'time.d' + String(day).replace(/-/g, ''); };
  Object.keys(saved).forEach(function (k) {
    if (DAY_KEY.test(k) && saved[k] && saved[k].entries) { account.boards[k] = prepare('time', saved[k], saved[k].fetchedAt | 0); account.boards[k].stale = true; }
  });
  // 그 날짜의 보드 상자를 만들어 돌려준다(화면이 고를 때 한 번 부른다)
  account.dayBoard = function (day) {
    const k = account.dayKey(day);
    return account.boards[k] || (account.boards[k] = emptyBoard());
  };
  function invalidateBoards() { account.boardDirty = true; }

  // 저장본으로 모든 보드를 다시 만들어 mine(내 줄 강조)을 지금 계정 기준으로 다시 계산한다.
  // clearMe 이면 저장본의 내 순위(me)도 지운다(로그아웃, 계정 전환).
  function rebuildBoards(clearMe) {
    Object.keys(account.boards).forEach(function (b) {
      const s = saved[b], old = account.boards[b];
      if (!s || !s.entries) return;
      if (clearMe) s.me = null;
      const nb = prepare(baseOf(b), s, s.fetchedAt | 0);
      nb.stale = old ? old.stale : true; nb.loading = old ? old.loading : false; nb.error = old ? old.error : false;
      account.boards[b] = nb;
    });
    LW.storage.saveBoard(saved);
  }

  // 자동 검사용: 서버 응답 모양의 data 로 보드를 채운다(저장하지 않는다)
  account.injectBoard = function (board, diff, data) { account.boards[account.boardKey(board, diff)] = prepare(board, data, Date.now()); };
  account.injectDayBoard = function (day, data) { account.boards[account.dayKey(day)] = prepare('time', data, Date.now()); };

  // 오늘의 도전 순위(생존 시간 하나). day 는 YYYY-MM-DD. 성공하면 그 날짜 것만 저장본에 남긴다.
  account.fetchDayBoard = function (day) {
    const key = account.dayKey(day), b = account.dayBoard(day);
    if (b.loading) return Promise.resolve(b);
    b.loading = true;
    return net.get('leaderboard?day=' + day + '&limit=50', 8000).then(function (r) {
      if (r.ok && r.data && r.data.entries) {
        const nb = prepare('time', r.data, Date.now());
        account.boards[key] = nb;
        Object.keys(saved).forEach(function (k) { if (DAY_KEY.test(k) && k !== key) delete saved[k]; });
        Object.keys(account.boards).forEach(function (k) { if (DAY_KEY.test(k) && k !== key) delete account.boards[k]; });
        saved[key] = { entries: r.data.entries, me: r.data.me || null, updatedAt: r.data.updatedAt, fetchedAt: nb.fetchedAt };
        LW.storage.saveBoard(saved);
        return nb;
      }
      b.loading = false; b.stale = true; b.error = true;
      if (r.netError) { net.up = false; account.status = 'offline'; net.schedule('health', recheck); }
      return b;
    });
  };

  // 성공하면 저장하고, 실패하면 저장본을 그대로 둔 채 stale(저장본) 표시를 켠다
  // diff 가 없거나 normal 이면 옛 클라이언트와 같은 주소(diff 매개변수 없음)로 중간 보드를 받는다.
  account.fetchBoard = function (board, diff) {
    const key = account.boardKey(board, diff), b = account.boards[key];
    if (b.loading) return Promise.resolve(b);
    b.loading = true;
    return net.get('leaderboard?board=' + board + (key === board ? '' : '&diff=' + diff) + '&limit=50', 8000).then(function (r) {
      if (r.ok && r.data && r.data.entries) {
        const nb = prepare(board, r.data, Date.now());
        account.boards[key] = nb;
        saved[key] = { entries: r.data.entries, me: r.data.me || null, updatedAt: r.data.updatedAt, fetchedAt: nb.fetchedAt };
        LW.storage.saveBoard(saved);
        account.boardDirty = false;
        return nb;
      }
      b.loading = false; b.stale = true; b.error = true;
      if (r.netError) { net.up = false; account.status = 'offline'; net.schedule('health', recheck); }
      return b;
    });
  };
})();
