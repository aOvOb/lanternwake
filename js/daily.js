// 오늘의 도전 서비스(DESIGN-132-BOARDS.md 3.6): 오늘 정보 받기, 남은 시간, 도전 판 시작(표 받고 시작).
// 서버가 날짜, 시드, 변형자를 정한다. 이 모듈은 통신과 시계만 맡고 화면은 ui.js가 그린다.
// 계정 기능이 꺼졌거나 오프라인이면 available()이 거짓이라 홈 카드가 보이지 않는다.
(function () {
  const net = LW.net, account = LW.account;
  let skew = 0;                        // 서버 시계 - 이 기기 시계(초). 기기 시계를 믿지 않고 서버 시각으로 남은 시간을 센다
  let fetching = false, fetchedAt = 0, starting = false;
  let leftSecNow = -1, leftStrNow = '';

  const D = LW.daily = {
    state: null,                       // { day, mod, char, endsAt, bonus, total, me } 서버 응답. 없으면 null
    msg: '', msgAt: 0                  // DAILY 화면과 결과 화면에 잠깐 보이는 안내 글
  };

  function nowSrv() { return Date.now() / 1000 + skew; }
  function say(m) { D.msg = m; D.msgAt = performance.now(); }
  D.say = say;

  // 이 클라이언트가 아는 변형자인가(모르면 업데이트가 필요하다)
  D.knownMod = function (id) { return !!(LW.DAILY && LW.DAILY.mods[id]); };
  D.modOf = function () { return D.state && LW.DAILY.mods[D.state.mod] || null; };

  // 홈 카드와 DAILY 화면을 보일 수 있는가: 계정 기능이 켜졌고, 서버가 살아 있고, 오늘 정보를 받았다
  D.available = function () {
    return !!(account.enabled && (D.fake || account.status === 'online') && D.state);
  };

  // 자동 검사 전용: 서버 없이 오늘 정보를 심는다(D.fake가 참이면 오프라인이어도 카드가 보인다). login이 참이면 로그인한 것처럼 보인다.
  D.fake = false;
  D.inject = function (st, login) {
    D.fake = true; D.state = st; skew = 0; leftSecNow = -1;
    if (login) account.loggedIn = true;
  };

  // 오늘 정보를 서버에서 받는다. 실패하거나 기능이 꺼져 있으면(404) 정보를 지워 카드가 사라진다.
  // 5초 안에 다시 부르면 건너뛴다(날짜가 바뀌는 순간과 앱 복귀가 겹쳐도 한 번만 나간다).
  D.fetch = function (force) {
    if (!account.enabled || !net.up || fetching || D.fake) return Promise.resolve(D.state);
    if (!force && Date.now() - fetchedAt < 5000) return Promise.resolve(D.state);
    fetching = true; fetchedAt = Date.now();
    return net.get('daily', 6000).then(function (r) {
      fetching = false;
      if (r.ok && r.data && typeof r.data.day === 'string' && typeof r.data.endsAt === 'number') {
        const d = r.data;
        if (typeof d.now === 'number') skew = d.now - Date.now() / 1000;
        D.state = { day: d.day, mod: String(d.mod || ''), char: String(d.char || ''), endsAt: d.endsAt, bonus: d.bonus | 0,
          total: d.total | 0, me: d.me || null };
        leftSecNow = -1;
      } else if (!r.netError) D.state = null;        // 404(기능 꺼짐)나 서버 오류면 카드를 지운다. 연결이 끊긴 것만이면 그대로 둔다(오프라인이면 available()이 거짓)
      return D.state;
    });
  };

  // 로그아웃이나 세션 만료로 게스트가 되면 오늘 내 기록을 지운다(화면 문구는 상태 객체가 바뀔 때 다시 만들므로 새 객체로 바꾼다)
  D.clearMe = function () {
    const s = D.state;
    if (s && s.me) D.state = { day: s.day, mod: s.mod, char: s.char, endsAt: s.endsAt, bonus: s.bonus, total: s.total, me: null };
  };

  // 남은 시간(초). 정보가 없으면 -1
  D.leftSec = function () {
    return D.state ? Math.max(0, Math.floor(D.state.endsAt - nowSrv())) : -1;
  };
  // 남은 시간 문자열. 초가 바뀔 때만 다시 만든다(그리는 중에 문자열을 만들지 않는다)
  D.leftStr = function () {
    const s = D.leftSec();
    if (s === leftSecNow) return leftStrNow;
    leftSecNow = s;
    if (s < 0) leftStrNow = '';
    else if (s >= 3600) leftStrNow = Math.floor(s / 3600) + '시간 ' + Math.floor(s % 3600 / 60) + '분';
    else leftStrNow = Math.floor(s / 60) + '분 ' + (s % 60) + '초';
    return leftStrNow;
  };
  // 마감 시각이 지났으면 새 정보를 받는다(화면이 그릴 때마다 불러도 된다. 5초에 한 번만 나간다)
  D.checkExpired = function () {
    if (D.state && D.leftSec() <= 0) D.fetch(false);
  };
  // 오늘 보상을 아직 못 받았는가(홈 카드의 "불씨 +60" 칩)
  D.bonusOpen = function () {
    const s = D.state;
    return !!(s && s.bonus > 0 && !(s.me && s.me.bonusPaid));
  };

  // 도전 판 시작: 표를 받고 판을 연다. 결과는 { ok: true } 또는 { ok: false, why: ... }.
  // why: busy, guest(로그인 필요), offline, update(모르는 변형자), changed(날짜가 바뀜), fail
  D.start = function () {
    if (starting) return Promise.resolve({ ok: false, why: 'busy' });
    const s = D.state;
    if (!account.enabled || !s) return Promise.resolve({ ok: false, why: 'offline' });
    if (!account.loggedIn) return Promise.resolve({ ok: false, why: 'guest' });
    if (!net.up) return Promise.resolve({ ok: false, why: 'offline' });
    if (!D.knownMod(s.mod)) return Promise.resolve({ ok: false, why: 'update' });
    starting = true;
    return account.requestDailyTicket(s.day).then(function (r) {
      starting = false;
      if (r.ok) {
        if (!D.knownMod(r.daily.mod)) return { ok: false, why: 'update' };
        LW.game.start({ day: r.daily.day, seed: r.daily.seed, mod: r.daily.mod, char: r.daily.char || '' });
        return { ok: true };
      }
      if (r.why === 'changed') D.fetch(true);
      return { ok: false, why: r.why };
    });
  };
  D.starting = function () { return starting; };

  // 판이 끝나 서버가 순위와 보상을 알려 주면 오늘 정보의 내 기록을 다시 받는다
  D.refreshSoon = function () { D.fetch(true); };
})();
