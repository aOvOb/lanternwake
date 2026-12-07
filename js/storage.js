// localStorage 읽기와 쓰기. 모든 접근을 try/catch로 감싼다.
(function () {
  const KEY_REC = 'lanternwake.v1.records';
  const KEY_SET = 'lanternwake.v1.settings';
  const KEY_REC_ERA1 = 'lanternwake.v1.records.era1';
  // era: 기록 시대. 2는 10분 판 기준이다(DESIGN-110-TIME-FX.md T.4). 없으면 0으로 읽어 한 번 변환한다.
  const DEF_REC = { bestTime: 0, bestKills: 0, bestLevel: 0, wins: 0, runs: 0, fullDawns: 0, era: 0 };
  // rev는 동기화 대상(소리, 진동, 데미지 숫자)을 마지막으로 바꾼 시각(ms)이다. char, skillAuto, skillSide, shake, reduceFx, fxInit는 이 기기에만 저장한다(syncSig에 넣지 않는다).
  // shake는 화면 흔들림, reduceFx는 강한 효과 줄이기, fxInit는 첫 실행 때 시스템의 "동작 줄이기" 설정을 한 번 반영했는지다.
  // pure는 맨몸 도전(성장을 끄고 하는 판, 순위에 오른다)이다. 이 기기에만 저장하고 syncSig에 넣지 않는다.
  // difficulty는 난이도('easy', 'normal', 'hard', 'hell')이다. 이 기기에만 저장하고(서버 설정 동기화 제외) 모르는 값은 normal로 읽는다.
  // relicEq는 장착한 유물 id(쉼표로 이음, 최대 2개)이다. 이 기기에만 저장하고 syncSig에 넣지 않는다(DESIGN-160-RELICS.md 3.5).
  // relicSeen은 성장 화면에서 이미 본 유물 id(쉼표로 이음)이다. 새 유물 점을 끄는 데 쓰고 이 기기에만 저장한다.
  // map은 고른 맵 id('marsh', 'gloom')이고 mapSeen은 홈에서 이미 본 열린 맵 id(쉼표로 이음, 새 맵 점을 끄는 데 쓴다)이다. 둘 다 이 기기에만 저장하고 syncSig에 넣지 않는다.
  // 모르는 map 값은 읽을 때 기본 맵으로 본다(LW.maps.valid, DESIGN-170-MAPS.md 6장).
  const DEF_SET = { sound: true, vibrate: true, dmgNumbers: true, quality: 'auto', rev: 0, char: 'oren', skillAuto: false, skillSide: 'right', shake: true, reduceFx: false, fxInit: false, pure: false, difficulty: 'normal', relicEq: '', relicSeen: '', map: 'marsh', mapSeen: '' };
  const KEY_META = 'lanternwake.v1.meta';
  const KEY_GUESTRUNS = 'lanternwake.v1.guestruns';
  const KEY_ACC = 'lanternwake.v1.account';
  const KEY_QUEUE = 'lanternwake.v1.queue';
  const KEY_TICKETS = 'lanternwake.v1.tickets';
  const KEY_BOARD = 'lanternwake.v1.board';
  // 도감 해제 상태(DESIGN-140-CODEX.md 6.1). 이 기기에만 저장한다.
  const KEY_CODEX = 'lanternwake.v1.codex';
  // 맵별 개인 기록(DESIGN-170-MAPS.md 6장). records 안에 넣지 않는다(결정론 비교 대상 필드라서). 이 기기에만 저장한다.
  const KEY_MAPREC = 'lanternwake.v1.maprec';
  // 계정 정보: uid 0이면 게스트. records는 서버 기록(ms 단위)의 사본이다.
  const DEF_ACC = {
    uid: 0, nickname: '', nicknameSet: false, imported: false, importDone: false,
    records: { bestTimeMs: 0, bestKills: 0, bestLevel: 0, wins: 0, runs: 0, fullDawns: 0 },
    // meta는 서버 성장 상태의 사본(coins, coinsTotal, xp, up, tree, treeRev, guestLeft), metaWant는 아직 못 올린 구매 상태(up, tree, treeRev, guest. 없으면 null).
    meta: null, metaWant: null,
    // relics는 서버 유물 장부의 사본 { have, dailyLeft }(없으면 null, 옛 서버나 기능 꺼짐)
    relics: null
  };

  function load(key, def) {
    const out = {};
    let k;
    for (k in def) out[k] = def[k];
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const o = JSON.parse(raw);
        for (k in def) if (typeof o[k] === typeof def[k]) out[k] = o[k];
      }
    } catch (e) { /* 저장소를 못 쓰면 기본값으로 진행 */ }
    return out;
  }
  // 15분 판 기록을 10분 판 기준으로 바꾼다. 시간표를 고르게 2/3로 줄였으므로 시간과 처치를 2/3로 환산한다.
  // 원본은 새 키에 한 번만 복사해 두고, 판 수와 레벨, 승리 수, 완전한 새벽 수는 그대로 둔다.
  // 롤백 뒤 다시 배포하면 era가 사라진 기록이 다시 들어온다. 이때 .era1 원본이 있고 지금 값이 원본의 2/3 이하이면
  // 이미 변환된 값이므로 그 항목은 건너뛴다(2/3를 두 번 적용하지 않는다).
  function convEra1(cur, orig) {
    if (typeof orig === 'number' && cur <= Math.floor(orig * 2 / 3)) return cur;
    return Math.floor(cur * 2 / 3);
  }
  function migrateRecords(r) {
    if (r.era >= 2) return r;
    let orig = null;
    try {
      const raw = localStorage.getItem(KEY_REC);
      const old = localStorage.getItem(KEY_REC_ERA1);
      if (raw && old === null) localStorage.setItem(KEY_REC_ERA1, raw);
      else if (old !== null) orig = JSON.parse(old);
    } catch (e) { /* 무시 */ }
    r.bestTime = convEra1(r.bestTime, orig && orig.bestTime);
    r.bestKills = convEra1(r.bestKills, orig && orig.bestKills);
    r.era = 2;
    save(KEY_REC, r);
    return r;
  }
  // 배열이나 객체를 그대로 읽는다(형식이 다르면 기본값)
  function loadRaw(key, def) {
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const o = JSON.parse(raw);
        if (o && typeof o === 'object' && Array.isArray(o) === Array.isArray(def)) return o;
      }
    } catch (e) { /* 무시 */ }
    return def;
  }
  function save(key, obj) {
    try { localStorage.setItem(key, JSON.stringify(obj)); } catch (e) { /* 무시 */ }
  }

  // 난이도별 개인 최고(이 기기에만 저장한다). 모양은 { easy: {bestTime, bestKills, bestLevel}, normal: {...}, hard: {...}, hell: {...} }.
  // 최상위 bestTime 등은 모든 난이도를 합친 최고로 남는다(캐릭터 해금, 계정 가져오기가 쓴다).
  // 저장본에 byDiff 가 없거나 객체가 아니면(1.3.2 이전 기록) 최상위 값을 normal 로 옮긴다. 있으면 숫자 칸만 걸러 담고 나머지는 0이다.
  const DIFFS = ['easy', 'normal', 'hard', 'hell'];
  function num(v) { return typeof v === 'number' && isFinite(v) && v > 0 ? Math.floor(v) : 0; }
  function cleanByDiff(raw, top) {
    const out = {};
    let i, d, e;
    const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
    for (i = 0; i < DIFFS.length; i++) {
      d = DIFFS[i];
      e = src && src[d] && typeof src[d] === 'object' ? src[d] : null;
      out[d] = { bestTime: num(e && e.bestTime), bestKills: num(e && e.bestKills), bestLevel: num(e && e.bestLevel) };
    }
    if (!src) out.normal = { bestTime: top.bestTime, bestKills: top.bestKills, bestLevel: top.bestLevel };
    return out;
  }
  function loadRecords() {
    const r = migrateRecords(load(KEY_REC, DEF_REC));
    let raw = null;
    try { const t = localStorage.getItem(KEY_REC); if (t) raw = JSON.parse(t).byDiff; } catch (e) { /* 무시 */ }
    r.byDiff = cleanByDiff(raw, r);
    return r;
  }

  LW.storage = {
    loadRecords: loadRecords,
    saveRecords: function (r) { save(KEY_REC, r); },
    loadSettings: function () {
      const s = load(KEY_SET, DEF_SET);
      if (s.difficulty !== 'easy' && s.difficulty !== 'hard' && s.difficulty !== 'hell') s.difficulty = 'normal';
      return s;
    },
    saveSettings: function (s) { save(KEY_SET, s); },
    loadAccount: function () {
      const a = load(KEY_ACC, DEF_ACC);
      a.records = load2(a.records, DEF_ACC.records);
      return a;
    },
    saveAccount: function (a) { save(KEY_ACC, a); },
    loadQueue: function () { return loadRaw(KEY_QUEUE, []); },
    saveQueue: function (q) { save(KEY_QUEUE, q); },
    loadTickets: function () { return loadRaw(KEY_TICKETS, []); },
    saveTickets: function (t) { save(KEY_TICKETS, t); },
    // 게스트 성장(DESIGN-META.md 7.2). 읽을 때 LW.META.clean으로 모르는 id와 범위 밖 값을 걸러 낸다.
    loadMeta: function () { const m = loadRaw(KEY_META, {}); return LW.META ? LW.META.clean(m) : m; },
    saveMeta: function (m) { save(KEY_META, m); },
    // 게스트로 한 최근 판의 요약 배열(G3에서 로그인 때 제출한다)
    loadGuestRuns: function () { return loadRaw(KEY_GUESTRUNS, []); },
    saveGuestRuns: function (r) { save(KEY_GUESTRUNS, r); },
    loadBoard: function () { return loadRaw(KEY_BOARD, {}); },
    saveBoard: function (b) { save(KEY_BOARD, b); },
    // 도감: { v, bits, seen, retro } 객체. 없거나 깨졌으면 빈 객체(해석은 js/codex.js가 한다)
    loadCodex: function () { return loadRaw(KEY_CODEX, {}); },
    saveCodex: function (c) { save(KEY_CODEX, c); },
    // 맵별 기록: { gloom: { bestTime, bestKills, bestLevel, wins, runs } }. 객체가 아니면 빈 객체
    loadMapRec: function () { return loadRaw(KEY_MAPREC, {}); },
    saveMapRec: function (m) { save(KEY_MAPREC, m); }
  };
  // 저장된 객체의 숫자 필드만 기본값 위에 얹는다
  function load2(o, def) {
    const out = {};
    let k;
    for (k in def) out[k] = o && typeof o[k] === typeof def[k] ? o[k] : def[k];
    return out;
  }
  LW.settings = LW.storage.loadSettings();
  LW.records = LW.storage.loadRecords();

  // 맵별 기록의 한 칸(없으면 0으로 만든다). 숫자 칸만 걸러 담는다. 칸 이름은 난이도별 기록(byDiff)과 같은 bestTime, bestKills, bestLevel에 wins, runs를 더했다.
  // 이 파일은 data/maps.js보다 먼저 실행되므로 맵 표를 읽지 않고, 처음 부를 때 저장소를 읽는다.
  let mapRec = null;
  LW.mapRecOf = function (id) {
    if (!mapRec) mapRec = LW.storage.loadMapRec();
    const e = mapRec[id] && typeof mapRec[id] === 'object' && !Array.isArray(mapRec[id]) ? mapRec[id] : (mapRec[id] = {});
    e.bestTime = num(e.bestTime); e.bestKills = num(e.bestKills); e.bestLevel = num(e.bestLevel); e.wins = num(e.wins); e.runs = num(e.runs);
    return e;
  };
  LW.saveMapRec = function () { if (mapRec) LW.storage.saveMapRec(mapRec); };

  // 첫 실행: 시스템이 동작 줄이기를 켜 두었으면 강한 효과 줄이기를 켜고 화면 흔들림을 끈다. 한 번만 정한다.
  if (!LW.settings.fxInit) {
    try {
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        LW.settings.reduceFx = true;
        LW.settings.shake = false;
      }
    } catch (e) { /* 무시 */ }
    LW.settings.fxInit = true;
    LW.storage.saveSettings(LW.settings);
  }

  // 설정을 바꾼 뒤 저장한다. 동기화 대상 값이 바뀌었으면 rev를 지금 시각으로 올리고 계정 모듈에 알린다(화질은 기기마다 달라 제외).
  function syncSig(s) { return (s.sound ? 1 : 0) + '' + (s.vibrate ? 1 : 0) + (s.dmgNumbers ? 1 : 0); }
  let lastSig = syncSig(LW.settings);
  LW.saveSettings = function () {
    const sig = syncSig(LW.settings), changed = sig !== lastSig;
    if (changed) { lastSig = sig; LW.settings.rev = Date.now(); }
    LW.storage.saveSettings(LW.settings);
    if (changed && LW.account) LW.account.onSettingsChanged();
  };
  // 서버 설정을 받아 적용한다(저장은 하고 rev는 서버 값으로 맞춘다)
  LW.applySyncedSettings = function (st, rev) {
    const s = LW.settings;
    s.sound = !!st.sound; s.vibrate = !!st.vibrate; s.dmgNumbers = !!st.dmgNumbers; s.rev = rev;
    lastSig = syncSig(s);
    LW.storage.saveSettings(s);
  };

  // 진행 중인 판의 최고 기록(시간, 처치, 레벨)만 갱신해 저장한다. 백그라운드 전환 때 부른다(강제 종료 대비).
  // 판 수, 승리 수는 올리지 않는다. 바뀐 것이 있으면 true.
  LW.commitProgress = function (run) {
    const r = LW.records, t = Math.floor(run.time);
    let ch = false;
    const gm = !!run.map && run.map !== LW.MAPS.def;      // 그믐 숲 같은 새 맵 판: 최상위 기록만 올리고 난이도별 최고는 건너뛴다(도전 판과 같다). 맵별 기록은 lw_maprec 칸에 쌓는다
    const bd = r.byDiff && !run.daily && !gm && r.byDiff[run.diff || 'normal'];     // 도전 판은 난이도별 최고를 올리지 않는다
    // 새 맵 판은 최상위 최고 시간과 처치를 올리지 않는다. 이 값은 /api/me/import로 서버 기본 맵 기록에 합쳐지기 때문이다(서버의 map 판 처리와 같다)
    if (!gm && t > r.bestTime) { r.bestTime = t; ch = true; }
    if (!gm && run.kills > r.bestKills) { r.bestKills = run.kills; ch = true; }
    if (run.level > r.bestLevel) { r.bestLevel = run.level; ch = true; }
    if (bd) {     // 이번 판 난이도의 최고
      if (t > bd.bestTime) { bd.bestTime = t; ch = true; }
      if (run.kills > bd.bestKills) { bd.bestKills = run.kills; ch = true; }
      if (run.level > bd.bestLevel) { bd.bestLevel = run.level; ch = true; }
    }
    if (gm) {
      const mr = LW.mapRecOf(run.map);
      let mc = false;
      if (t > mr.bestTime) { mr.bestTime = t; mc = true; }
      if (run.kills > mr.bestKills) { mr.bestKills = run.kills; mc = true; }
      if (run.level > mr.bestLevel) { mr.bestLevel = run.level; mc = true; }
      if (mc) { LW.saveMapRec(); ch = true; }
    }
    if (ch) LW.storage.saveRecords(r);
    return ch;
  };

  // 판이 끝났을 때: 최고 기록과 판 수, 승리 수, 완전한 새벽 수를 저장한다
  LW.finishRun = function (run, won, full) {
    const r = LW.records;
    LW.commitProgress(run);
    r.runs++;
    if (won) r.wins++;
    if (full) r.fullDawns++;
    LW.storage.saveRecords(r);
    if (run.map && run.map !== LW.MAPS.def) {
      const mr = LW.mapRecOf(run.map);
      mr.runs++;
      if (won) mr.wins++;
      LW.saveMapRec();
    }
  };
})();
