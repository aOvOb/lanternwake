// 앱 설치 방법 안내: DOM 오버레이. 처음 열 때 만든다.
// 주소 뒤에 #install 이 붙으면 열리고, 뒤로 가기로 닫힌다. 게임 루프와 LW.rand는 건드리지 않는다.
(function () {
  const HASH = '#install';
  const HOST = 'game.aovob7.duckdns.org';
  const ICON = './icons/icon-192.png';
  const W = 300;
  const RED = '#e0414a';
  let el = null, bodyEl = null, tab = 'ios', copied = false;
  const guide = LW.installGuide = {};

  // ---------- 그림(브라우저 화면을 단순하게 그린 것, 누를 곳은 빨간 동그라미) ----------
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }
  function phone(h, inner) {
    return '<svg viewBox="0 0 ' + W + ' ' + h + '" width="100%" aria-hidden="true" class="lwg-svg">' +
      '<rect x="0.5" y="0.5" width="' + (W - 1) + '" height="' + (h - 1) + '" rx="18" fill="#1c1c1e" stroke="#3a3a3c"/>' + inner + '</svg>';
  }
  function ring(x, y, w, h, r) {
    return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + (r === undefined ? 10 : r) + '" fill="none" stroke="' + RED + '" stroke-width="3"/>';
  }
  function tap(x, y) {
    return '<circle cx="' + x + '" cy="' + y + '" r="14" fill="' + RED + '" opacity="0.25"/><circle cx="' + x + '" cy="' + y + '" r="6" fill="' + RED + '"/>';
  }
  // o: { s 글자 크기, c 색, w 굵기, a 정렬(start, middle, end), tl 글자 폭 고정 }
  function t(x, y, str, o) {
    o = o || {};
    return '<text x="' + x + '" y="' + y + '" font-size="' + (o.s || 13) + '" fill="' + (o.c || '#f2f2f7') + '" font-weight="' + (o.w || 400) +
      '" text-anchor="' + (o.a || 'start') + '"' + (o.tl ? ' textLength="' + o.tl + '" lengthAdjust="spacingAndGlyphs"' : '') +
      ' font-family="-apple-system, system-ui, sans-serif">' + esc(str) + '</text>';
  }
  function shareGlyph(x, y, c) {
    return '<path transform="translate(' + (x - 12) + ' ' + (y - 12) + ')" d="M12 3v12M8 7l4-4 4 4M8 10H6a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1h-2" fill="none" stroke="' + (c || '#0a84ff') + '" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>';
  }
  function plusBox(x, y) {
    return '<g transform="translate(' + (x - 10) + ' ' + (y - 10) + ')" fill="none" stroke="#f2f2f7" stroke-width="1.6"><rect x="1" y="1" width="18" height="18" rx="4"/><path d="M10 5.5v9M5.5 10h9" stroke-linecap="round"/></g>';
  }
  function pageLines(y) {
    return '<g fill="#2c2c2e"><rect x="20" y="' + y + '" width="180" height="10" rx="5"/><rect x="20" y="' + (y + 20) + '" width="240" height="10" rx="5"/><rect x="20" y="' + (y + 40) + '" width="210" height="10" rx="5"/></g>';
  }
  // 메뉴 한 줄: 왼쪽은 한국어, 오른쪽 회색은 영어 이름(휴대폰이 영어일 때)
  function row(y, ko, en, x, right, bold) {
    return t(x, y, ko, { w: bold ? 600 : 400 }) + t(right, y, en, { s: 10.5, c: '#8e8e93', a: 'end' });
  }
  function homeScreen() {
    let s = '';
    for (let i = 0; i < 7; i++) s += '<rect x="' + (30 + (i % 4) * 64) + '" y="' + (22 + Math.floor(i / 4) * 66) + '" width="44" height="44" rx="11" fill="#2c2c2e"/>';
    return phone(162, s +
      '<image href="' + ICON + '" x="' + (30 + 3 * 64) + '" y="88" width="44" height="44" style="clip-path:inset(0 round 11px)"/>' +
      t(30 + 3 * 64 + 22, 152, '등불지기', { s: 11, a: 'middle' }) +
      ring(30 + 3 * 64 - 6, 82, 56, 56, 14));
  }

  const IOS = [
    { text: 'Safari 맨 아래 주소창 왼쪽 끝의 <b>≡</b>(줄 세 개) 버튼을 누르세요. 화면 배치에 따라 <b>⋯</b>(점 세 개) 버튼일 수도 있어요.',
      art: function () {
        return phone(140, pageLines(24) +
          '<rect x="12" y="88" width="66" height="40" rx="20" fill="#2c2c2e"/>' +
          '<g fill="none" stroke="#f2f2f7" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M34 100l-7 8 7 8" opacity="0.4"/><path d="M56 100l7 8-7 8"/></g>' +
          '<rect x="86" y="88" width="' + (W - 148) + '" height="40" rx="20" fill="#2c2c2e"/>' +
          '<g stroke="#f2f2f7" stroke-width="2" stroke-linecap="round"><path d="M101 101h14M101 108h14M101 115h10"/></g>' +
          t(122, 112, HOST, { c: '#d1d1d6', s: 10, tl: 92 }) +
          '<path d="M' + (W - 76) + ' 103a6 6 0 1 0 2 5" fill="none" stroke="#f2f2f7" stroke-width="1.8" stroke-linecap="round"/>' +
          '<circle cx="' + (W - 30) + '" cy="108" r="20" fill="#2c2c2e"/>' +
          '<g fill="none" stroke="#f2f2f7" stroke-width="1.8"><rect x="' + (W - 36) + '" y="102" width="12" height="12" rx="3"/><path d="M' + (W - 32) + ' 99h7a3 3 0 0 1 3 3v7"/></g>' +
          ring(88, 88, 40, 40, 20) + tap(118, 124));
      } },
    { text: '열린 메뉴에서 <b>공유</b>(Share)를 누르세요.',
      art: function () {
        return phone(196, '<rect x="16" y="12" width="' + (W - 32) + '" height="172" rx="22" fill="#2c2c2e"/>' +
          row(42, '웹사이트 번역', 'Translate Website', 64, W - 34) +
          '<line x1="34" y1="58" x2="' + (W - 34) + '" y2="58" stroke="#3a3a3c"/>' +
          shareGlyph(44, 80, '#f2f2f7') + row(86, '공유', 'Share', 64, W - 34, true) +
          row(122, '책갈피에 추가', 'Add to Bookmarks', 64, W - 34) +
          row(158, '페이지에서 찾기', 'Find on Page', 64, W - 34) +
          ring(22, 62, W - 44, 38) + tap(140, 88));
      } },
    { text: '공유 화면을 위로 끌어올리거나 아래로 내려서 <b>홈 화면에 추가</b>(Add to Home Screen)를 누르세요.',
      art: function () {
        return phone(210, '<rect x="14" y="14" width="' + (W - 28) + '" height="44" rx="12" fill="#2c2c2e"/>' +
          '<image href="' + ICON + '" x="24" y="22" width="28" height="28" style="clip-path:inset(0 round 7px)"/>' +
          t(62, 34, '등불지기', { w: 600 }) + t(62, 50, HOST, { s: 11, c: '#8e8e93' }) +
          '<rect x="14" y="68" width="' + (W - 28) + '" height="128" rx="12" fill="#2c2c2e"/>' +
          row(95, '복사', 'Copy', 28, W - 58) +
          '<line x1="28" y1="110" x2="' + (W - 14) + '" y2="110" stroke="#3a3a3c"/>' +
          row(137, '읽기 목록에 추가', 'Add to Reading List', 28, W - 58) +
          '<line x1="28" y1="152" x2="' + (W - 14) + '" y2="152" stroke="#3a3a3c"/>' +
          row(179, '홈 화면에 추가', 'Add to Home Screen', 28, W - 62, true) +
          plusBox(W - 38, 174) + ring(16, 155, W - 32, 38) + tap(W - 38, 186));
      } },
    { text: '오른쪽 위의 <b>추가</b>(Add)를 누르세요.',
      art: function () {
        return phone(150, t(22, 36, '취소', { c: '#0a84ff' }) + t(W / 2, 36, '홈 화면에 추가', { a: 'middle', w: 600 }) +
          t(W - 22, 36, '추가', { a: 'end', c: '#0a84ff', w: 600 }) +
          ring(W - 64, 16, 52, 30) + tap(W - 38, 44) +
          '<rect x="14" y="62" width="' + (W - 28) + '" height="72" rx="12" fill="#2c2c2e"/>' +
          '<image href="' + ICON + '" x="26" y="72" width="52" height="52" style="clip-path:inset(0 round 12px)"/>' +
          t(92, 94, '등불지기', { w: 600 }) + t(92, 114, 'https://' + HOST + '/', { s: 11, c: '#8e8e93' }));
      } },
    { text: '홈 화면에 생긴 <b>등불지기</b> 아이콘으로 여세요.', art: homeScreen }
  ];

  const ANDROID = [
    { text: '크롬 오른쪽 위의 <b>⋮</b>(점 세 개) 메뉴를 누르세요.',
      art: function () {
        return phone(140, '<rect x="14" y="16" width="' + (W - 64) + '" height="34" rx="17" fill="#2c2c2e"/>' +
          t(34, 38, HOST, { c: '#d1d1d6' }) +
          '<g fill="#f2f2f7"><circle cx="' + (W - 28) + '" cy="25" r="2.4"/><circle cx="' + (W - 28) + '" cy="33" r="2.4"/><circle cx="' + (W - 28) + '" cy="41" r="2.4"/></g>' +
          ring(W - 46, 13, 36, 40) + tap(W - 20, 50) + pageLines(74));
      } },
    { text: '<b>홈 화면에 추가</b> 또는 <b>앱 설치</b>를 누르세요.',
      art: function () {
        return phone(200, '<rect x="110" y="12" width="' + (W - 122) + '" height="176" rx="10" fill="#2c2c2e"/>' +
          t(126, 42, '새 탭') + t(126, 76, '기록') + t(126, 110, '다운로드') + t(126, 144, '홈 화면에 추가', { w: 600 }) + t(126, 176, '설정') +
          ring(114, 122, W - 130, 34) + tap(W - 40, 148));
      } },
    { text: '<b>설치</b>(또는 <b>추가</b>)를 누르세요.',
      art: function () {
        return phone(170, '<rect x="24" y="16" width="' + (W - 48) + '" height="138" rx="18" fill="#2c2c2e"/>' +
          t(44, 46, '앱 설치', { s: 15, w: 600 }) +
          '<image href="' + ICON + '" x="44" y="62" width="40" height="40" style="clip-path:inset(0 round 9px)"/>' +
          t(96, 80, '등불지기', { w: 600 }) + t(96, 96, HOST, { s: 11, c: '#8e8e93' }) +
          t(W - 120, 136, '취소', { c: '#8ab4f8' }) + t(W - 64, 136, '설치', { c: '#8ab4f8', w: 600 }) +
          ring(W - 76, 116, 46, 30) + tap(W - 44, 146));
      } },
    { text: '홈 화면(또는 앱 목록)에 생긴 <b>등불지기</b> 아이콘으로 여세요.', art: homeScreen }
  ];

  const FOOT = {
    ios: 'iOS 18 이하에서는 Safari 아래쪽 도구 막대에 공유 버튼(네모에 위쪽 화살표)이 바로 있어요. 그 버튼을 누르고 3번부터 따라 하세요. 공유 화면에 홈 화면에 추가가 없으면 맨 아래 작업 편집(Edit Actions)에서 켜세요. 휴대폰이 영어로 설정돼 있으면 괄호 안의 영어 이름을 찾으면 돼요.',
    android: '삼성 인터넷은 아래쪽 메뉴(≡)에서 현재 페이지 추가, 홈 화면 순서로 누르세요.'
  };

  // ---------- 오버레이 ----------
  function isOpen() { return !!el && el.style.display === 'block'; }
  guide.isOpen = isOpen;

  function render() {
    const pwa = LW.pwa;
    const steps = tab === 'ios' ? IOS : ANDROID;
    let h = '<div class="lwg-top"><button type="button" class="lwg-back" data-a="close" aria-label="뒤로">' +
      '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button></div>' +
      '<div class="lwg-hero"><img src="' + ICON + '" alt=""><h1>등불지기 설치하기</h1>' +
      '<p>홈 화면에 추가하면 앱처럼 화면을 꽉 채워 열리고, 기록이 이 기기에 남아요.</p></div>';
    if (pwa.standalone) h += '<div class="lwg-callout ok">이미 앱으로 열려 있어요. 설치가 끝난 상태예요.</div>';
    if (pwa.canInstall() && !pwa.standalone) h += '<button type="button" class="lwg-install" data-a="install">바로 설치</button>';
    if (pwa.inapp) {
      h += '<div class="lwg-callout"><b>카카오톡 같은 앱 안에서 열었어요.</b> 여기서는 설치할 수 없어요. 오른쪽 위(또는 아래)의 메뉴에서 <b>' +
        (pwa.ios ? 'Safari로 열기' : '다른 브라우저로 열기') + '</b>를 누른 뒤 아래 순서를 따라 하세요.' +
        '<button type="button" class="lwg-copy" data-a="copy">' + (copied ? '주소를 복사했어요' : '주소 복사') + '</button></div>';
    }
    h += '<div class="lwg-tabs" role="tablist">' +
      '<button type="button" role="tab" aria-selected="' + (tab === 'ios') + '" data-a="tab-ios">아이폰</button>' +
      '<button type="button" role="tab" aria-selected="' + (tab === 'android') + '" data-a="tab-android">안드로이드</button></div><ol class="lwg-steps">';
    for (let i = 0; i < steps.length; i++) {
      h += '<li><div class="lwg-num">' + (i + 1) + '</div><div class="lwg-body"><p>' + steps[i].text + '</p><div>' + steps[i].art() + '</div></div></li>';
    }
    h += '</ol><p class="lwg-foot">' + FOOT[tab] + '</p>';
    bodyEl.innerHTML = h;
  }

  function rerender() { const y = el.scrollTop; render(); el.scrollTop = y; }

  function copyText(s, done) {
    function fallback() {
      try {
        const ta = document.createElement('textarea');
        ta.value = s; ta.style.cssText = 'position:fixed;left:-999px;top:0';
        document.body.appendChild(ta); ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        done(ok);
      } catch (e) { done(false); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(s).then(function () { done(true); }, fallback);
    } else fallback();
  }

  function onClick(e) {
    const b = e.target && e.target.closest ? e.target.closest('[data-a]') : null;
    if (!b) return;
    const a = b.getAttribute('data-a');
    if (a === 'close') guide.close();
    else if (a === 'tab-ios' || a === 'tab-android') { tab = a === 'tab-ios' ? 'ios' : 'android'; rerender(); }
    else if (a === 'install') { LW.pwa.install(); guide.close(); }
    else if (a === 'copy') copyText(location.origin, function (ok) { copied = ok; rerender(); });
  }

  function build() {
    if (el) return;
    el = document.createElement('div');
    el.id = 'guide';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', '등불지기 설치 방법');
    bodyEl = document.createElement('div');
    bodyEl.className = 'lwg-wrap';
    el.appendChild(bodyEl);
    el.addEventListener('click', onClick);
    document.body.appendChild(el);
  }

  function show() {
    if (isOpen()) return;
    build();
    tab = !LW.pwa.ios && /Android/.test(navigator.userAgent || '') ? 'android' : 'ios';
    copied = false;
    render();
    el.style.display = 'block';
    el.scrollTop = 0;
    if (LW.input && LW.input.resetPointers) LW.input.resetPointers();
  }
  function hide() {
    if (isOpen()) el.style.display = 'none';
  }

  // 버튼으로 열면 주소에 #install 을 더하고 기록을 하나 쌓는다. 뒤로 가기가 그 기록을 지우면서 닫는다.
  guide.open = function () {
    if (location.hash !== HASH) {
      let st = {};
      try { st = Object.assign({}, history.state, { lwInstall: true }); } catch (e) { /* 무시 */ }
      history.pushState(st, '', location.pathname + location.search + HASH);
    }
    show();
  };
  guide.close = function () {
    if (history.state && history.state.lwInstall) history.back();
    else {
      if (location.hash === HASH) history.replaceState(history.state, '', location.pathname + location.search);
      hide();
    }
  };
  function sync() { if (location.hash === HASH) show(); else hide(); }
  window.addEventListener('popstate', sync);
  window.addEventListener('hashchange', sync);
  window.addEventListener('keydown', function (e) { if (isOpen() && e.key === 'Escape') guide.close(); });
  // 주소에 #install 이 있으면 문서가 만들어진 뒤 바로 연다
  if (location.hash === HASH) {
    if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
  }
})();
