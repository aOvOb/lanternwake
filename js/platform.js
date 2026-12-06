// 뷰포트, DPR, safe-area, 제스처 차단, 백그라운드 처리, Wake Lock
(function () {
  const STATE = LW.STATE;
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d', { alpha: false });
  const safeEl = document.getElementById('safe');
  const standalone = window.navigator.standalone === true;

  LW.canvas = canvas;
  LW.ctx = ctx;
  // menu: 메뉴 화면이면 참. 메뉴는 기기 DPR(최대 3)로 그리고, 판 안에서는 화질 단계의 상한을 쓴다.
  // extraB: iOS 홈 화면 앱에서 캔버스를 화면 높이까지 늘린 만큼(CSS px). 아래 안전 영역을 이만큼은 비운다.
  LW.view = { w: 450, h: 800, cssW: 450, cssH: 800, scale: 1, offX: 0, offY: 0, dpr: 1, dprUsed: 1, portrait: true, letterbox: false, menu: true, extraB: 0 };
  LW.safe = { t: 0, r: 0, b: 0, l: 0 };
  LW.platform = {};

  function readSafe() {
    const view = LW.view;
    const cs = getComputedStyle(safeEl);
    const pt = parseFloat(cs.paddingTop) || 0;
    const pr = parseFloat(cs.paddingRight) || 0;
    // 늘린 아래쪽이 fixed 캔버스에서는 잘렸다(1.2.9 아이폰에서 탭 이름이 안 보임). 1.6.1부터 그 경우 캔버스를 절대 위치로 두어
    // 화면 끝까지 그리므로 아래는 홈 표시줄 높이(안전 영역)만 비운다. 안전 영역 값이 0으로 오는 기기는 늘린 만큼을 그대로 비운다.
    const pbSafe = parseFloat(cs.paddingBottom) || 0;
    const pb = view.extraB > 0 && pbSafe > 0 ? pbSafe : Math.max(pbSafe, view.extraB);
    const pl = parseFloat(cs.paddingLeft) || 0;
    // 레터박스로 이미 비워진 폭만큼은 빼고, 논리 단위로 바꾼다
    LW.safe.t = Math.max(0, pt - view.offY) / view.scale;
    LW.safe.b = Math.max(0, pb - view.offY) / view.scale;
    LW.safe.l = Math.max(0, pl - view.offX) / view.scale;
    LW.safe.r = Math.max(0, pr - view.offX) / view.scale;
  }

  // 마지막으로 만든 백버퍼 크기와 DPR. 같으면 스프라이트와 비네트를 다시 만들지 않는다.
  const built = { w: 0, h: 0, dpr: 0 };

  // 크기, DPR, safe-area, 그리드, 스프라이트 캐시를 다시 계산한다.
  // 크기와 DPR이 그대로면 safe-area만 다시 읽는다(새 판 시작이나 중복 이벤트 때 비용을 아낀다).
  LW.platform.resize = function () {
    const view = LW.view;
    // iOS 홈 화면 앱(black-translucent)은 시작 직후 innerHeight에서 상태 표시줄 높이를 빼고 알려 줄 때가 있다.
    // 그러면 캔버스가 화면보다 짧아 한쪽에 빈 띠가 생긴다. 화면 전체를 덮는 #safe(position:fixed, inset:0)의 크기와 비교해 큰 값을 쓴다.
    const sr = safeEl.getBoundingClientRect();
    const cssW = Math.max(1, window.innerWidth, Math.round(sr.width));
    let cssH = Math.max(1, window.innerHeight, Math.round(sr.height));
    // iOS 홈 화면 앱(black-translucent) 세로 화면: 그림은 상태 표시줄 밑(화면 맨 위)부터 그려지는데
    // 높이는 상태 표시줄만큼 빼고 알려 줘서, 화면 아래에 그 높이만큼 빈 띠가 남는다.
    // "모자란 높이 = 위쪽 안전 영역"일 때만 이 증상으로 보고 화면 높이까지 늘린다.
    // 1.1.2처럼 무조건 screen 높이를 쓰면, 이 증상이 없는 기기에서 아래가 잘린다.
    view.extraB = 0;
    if (standalone && cssH >= cssW) {
      const safeTop = parseFloat(getComputedStyle(safeEl).paddingTop) || 0;
      const gap = screen.height - cssH;
      if (safeTop > 0 && screen.width === cssW && Math.abs(gap - safeTop) <= 2) { cssH = screen.height; view.extraB = gap; }
    }
    // 이 증상에서는 position:fixed가 짧게 알려 준 높이에서 잘려 아래에 빈 띠가 남았다(1.5.x 아이폰, WebKit 버그 301994 계열).
    // 문서 안의 절대 위치로 두면 페이지 높이(index.html의 min-height)까지 그려진다. 증상이 없으면 원래대로 fixed다.
    canvas.style.position = view.extraB > 0 ? 'absolute' : '';
    // screen 크기로 높이를 늘리면 안 된다(1.1.2에서 시도): iOS 홈 화면 앱은 화면 아래 일부를 웹 화면에 주지 않아
    // 늘린 만큼 HUD 아래쪽이 잘렸다. innerHeight와 #safe가 실제로 보이는 높이다.
    const short = Math.min(cssW, cssH);
    const scale = short / LW.SHORT;
    const longU = Math.min(LW.MAX_LONG, Math.max(cssW, cssH) / scale);
    view.cssW = cssW;
    view.cssH = cssH;
    view.scale = scale;
    view.portrait = cssH >= cssW;
    view.w = view.portrait ? LW.SHORT : longU;
    view.h = view.portrait ? longU : LW.SHORT;
    view.offX = (cssW - view.w * scale) / 2;
    view.offY = (cssH - view.h * scale) / 2;
    view.letterbox = view.offX > 1 || view.offY > 1;
    view.dpr = window.devicePixelRatio || 1;
    view.dprUsed = Math.min(view.dpr, view.menu ? 3 : LW.quality.dprCap);
    if (built.w === cssW && built.h === cssH && built.dpr === view.dprUsed) { readSafe(); return; }
    built.w = cssW; built.h = cssH; built.dpr = view.dprUsed;
    canvas.width = Math.round(cssW * view.dprUsed);
    canvas.height = Math.round(cssH * view.dprUsed);
    // 표시 크기는 백버퍼와 같은 기준(innerWidth, innerHeight)으로 JS에서 지정한다
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';
    readSafe();
    if (LW.grid) LW.grid.resize();
    if (LW.render) LW.render.onResize();
  };

  // 메뉴와 판 사이를 오갈 때 부른다. DPR이 바뀌면 백버퍼와 그림 캐시를 다시 만든다.
  LW.platform.setMenu = function (on) {
    if (LW.view.menu === on) return;
    LW.view.menu = on;
    LW.platform.resize();
  };

  // 방향 전환 한 번에 resize, orientationchange, visualViewport resize가 연달아 온다.
  // 다음 프레임에 한 번만 다시 계산하고, 300ms 뒤에 한 번 더 확인한다(safe-area가 늦게 바뀌는 기기 대비).
  let rzPending = false, rzTimer = 0;
  function scheduleResize() {
    if (!rzPending) {
      rzPending = true;
      requestAnimationFrame(function () { rzPending = false; LW.platform.resize(); });
    }
    clearTimeout(rzTimer);
    rzTimer = setTimeout(function () { LW.platform.resize(); }, 300);
  }

  // 제스처와 기본 동작 차단
  // 닉네임 입력 폼(#nick)과 설치 안내(#guide) 안은 막지 않는다(막으면 입력란 초점, 스크롤, 버튼이 안 된다)
  function inNick(e) { const t = e.target; return !!(t && t.closest && t.closest('#nick, #guide')); }
  function prevent(e) { if (inNick(e)) return; e.preventDefault(); }
  document.addEventListener('touchstart', prevent, { passive: false });
  document.addEventListener('touchmove', prevent, { passive: false });
  document.addEventListener('gesturestart', prevent, { passive: false });
  document.addEventListener('gesturechange', prevent, { passive: false });
  document.addEventListener('dblclick', prevent, { passive: false });
  document.addEventListener('contextmenu', function (e) { if (!inNick(e)) e.preventDefault(); }, { passive: false });

  window.addEventListener('resize', scheduleResize);
  window.addEventListener('orientationchange', scheduleResize);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', scheduleResize);
  // iOS 홈 화면 앱은 화면 크기와 safe-area를 늦게 고치면서 resize를 보내지 않을 때가 있어, 처음 몇 초 동안 다시 확인한다.
  window.addEventListener('pageshow', scheduleResize);
  setTimeout(scheduleResize, 500);
  setTimeout(scheduleResize, 1500);

  // 백그라운드 전환
  document.addEventListener('visibilitychange', function () {
    if (!LW.game) return;
    if (document.hidden) LW.game.onHidden(); else LW.game.onVisible();
  });
  window.addEventListener('pagehide', function () { if (LW.game) LW.game.onHidden(); });

  // Wake Lock: 원하는 상태(want)를 먼저 기록한다. 요청이 끝났을 때 want가 꺼져 있으면 바로 해제한다.
  let lock = null, want = false, pending = false;
  function releaseLock() {
    if (!lock) return;
    const l = lock;
    lock = null;
    try { l.release().catch(function () { /* 무시 */ }); } catch (e) { /* 무시 */ }
  }
  LW.platform.wakeLock = function (on) {
    want = !!on;
    try {
      if (!want) { releaseLock(); return; }
      if (lock || pending || !navigator.wakeLock) return;
      pending = true;
      navigator.wakeLock.request('screen').then(function (l) {
        pending = false;
        if (!want) { try { l.release().catch(function () { /* 무시 */ }); } catch (e) { /* 무시 */ } return; }
        lock = l;
        l.addEventListener('release', function () { if (lock === l) lock = null; });
      }).catch(function () { pending = false; /* 실패는 무시 */ });
    } catch (e) { pending = false; }
  };
  LW.platform.wakeLockOn = function () { return !!lock; };

  // ===== 서비스 워커와 설치 안내 =====
  // 새 버전이 적용되면(controllerchange) 홈, 등불지기, 순위 탭에서는 바로 새로고침하고, 그 밖의 상태에서는 메뉴 탭으로 옮길 때 새로고침한다.
  const pwa = LW.pwa = { deferred: null, reloadPending: false, reg: null };
  const ua = navigator.userAgent || '';
  pwa.ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  pwa.standalone = navigator.standalone === true || !!(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  // Android Chrome: 설치 이벤트를 저장해 두었다가 타이틀의 "앱 설치" 버튼이 누를 때 prompt()를 부른다
  pwa.canInstall = function () { return !!pwa.deferred; };
  pwa.install = function () {
    const d = pwa.deferred;
    if (!d) return;
    pwa.deferred = null;
    try { d.prompt(); } catch (e) { /* 무시 */ }
  };
  // 카카오톡 같은 앱 안 브라우저는 홈 화면에 추가할 수 없다
  pwa.inapp = /KAKAOTALK|Instagram|NAVER|Line\/|FBAN|FBAV|everytimeApp|DaumApps/i.test(ua);
  // iOS Safari는 설치 이벤트가 없고, 앱 안 브라우저는 설치가 안 된다. 둘 다 "앱 설치 방법" 안내 버튼을 보인다.
  pwa.showIosHint = function () { return (pwa.ios || pwa.inapp) && !pwa.standalone; };
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); pwa.deferred = e; });
  window.addEventListener('appinstalled', function () { pwa.deferred = null; pwa.standalone = true; });
  // 대기 중이던 새로고침을 실행한다(TITLE로 들어올 때 game.js가 부른다). 실행했으면 true.
  pwa.reloadIfPending = function () {
    if (!pwa.reloadPending) return false;
    pwa.reloadPending = false;
    location.reload();
    return true;
  };

  const sw = navigator.serviceWorker;
  if (LW.params.nosw) {
    // 개발용: 등록된 서비스 워커와 이 게임의 캐시를 모두 지운다
    if (sw && sw.getRegistrations) {
      sw.getRegistrations().then(function (regs) {
        for (let i = 0; i < regs.length; i++) regs[i].unregister();
      }).catch(function () { /* 무시 */ });
    }
    if (window.caches && caches.keys) {
      caches.keys().then(function (ks) {
        for (let i = 0; i < ks.length; i++) if (ks[i].indexOf('lanternwake-') === 0) caches.delete(ks[i]);
      }).catch(function () { /* 무시 */ });
    }
  } else if (sw && window.isSecureContext) {
    // 처음 방문의 clients.claim()으로 생기는 controllerchange에는 새로고침하지 않는다(이미 최신이다)
    let hadController = !!sw.controller;
    sw.addEventListener('controllerchange', function () {
      if (!hadController) { hadController = true; return; }
      const st = LW.game && LW.game.state;
      if (st === STATE.TITLE || st === STATE.SELECT || st === STATE.RANKING) location.reload();
      else pwa.reloadPending = true;
    });
    window.addEventListener('load', function () {
      sw.register('./sw.js').then(function (reg) { pwa.reg = reg; }).catch(function () { /* 등록 실패해도 게임은 정상 */ });
    });
    // 앱으로 돌아올 때마다 새 버전이 있는지 확인한다
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && pwa.reg) pwa.reg.update().catch(function () { /* 무시 */ });
    });
  }
})();
