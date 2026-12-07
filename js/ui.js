// 캔버스 UI: HUD, 버튼, 레벨업 카드, 타이틀, 일시정지, 임시 결과 화면, 탭 판정
(function () {
  const STATE = LW.STATE;
  const ui = LW.ui = { dbgOverlay: LW.params.debug && LW.AUTOTEST };
  const FONT = LW.FONT;
  const TAU = Math.PI * 2;
  const kit = LW.UI, UC = kit.C, UF = kit.F;      // 토큰과 부품(js/ui-kit.js)

  // ===== 버튼 목록(프레임마다 layout으로 다시 만든다) =====
  const btns = [];
  for (let bi = 0; bi < 40; bi++) btns.push({ id: '', x: 0, y: 0, w: 0, h: 0, label: '', kind: 0 });
  let nBtn = 0;
  const pressId = new Int32Array(8), pressBid = ['', '', '', '', '', '', '', ''];
  let nPress = 0;   // 누른 포인터와 누른 버튼 id
  const CARD_IDS = ['c0', 'c1', 'c2'];

  function addBtn(id, x, y, w, h, label, kind) {
    if (nBtn >= btns.length) return null;
    const b = btns[nBtn++];
    b.id = id; b.x = x; b.y = y; b.w = w; b.h = h; b.label = label || ''; b.kind = kind || 0;
    return b;
  }
  function btnAt(x, y) {
    for (let i = nBtn - 1; i >= 0; i--) {
      const b = btns[i];
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return i;
    }
    return -1;
  }
  ui.hit = function (x, y) { return btnAt(x, y) >= 0; };
  ui.clearPress = function () { nPress = 0; };
  ui.onResize = function () { /* 문자 캐시는 ppu가 바뀌면 setSpr가 알아서 다시 그린다 */ };

  // ===== 캐시되는 문자 =====
  function makeSpr() { return { val: null, k: 0, cv: document.createElement('canvas'), w: 0, h: 0 }; }
  // 값이 바뀌었는지 먼저 확인해서, 바뀔 때만 문자열을 만든다
  function spChg(s, val) { return s.val !== val || s.k !== LW.render.ppu; }
  function setSpr(s, val, str, size, color, weight, plain) {
    const k = LW.render.ppu;
    if (s.val === val && s.k === k) return;
    s.val = val; s.k = k;
    const c = s.cv, cx = c.getContext('2d');
    const font = (weight || 'bold') + ' ' + (size * k) + 'px ' + FONT;
    cx.font = font;
    const w = Math.ceil(cx.measureText(str).width) + 6, h = Math.ceil(size * k * 1.4) + 2;
    c.width = w; c.height = h;
    cx.font = font;
    cx.textBaseline = 'top';
    cx.lineJoin = 'round';
    cx.lineWidth = 3 * k * 0.6;
    cx.strokeStyle = 'rgba(0,0,0,0.7)';
    cx.fillStyle = color;
    if (!plain) cx.strokeText(str, 3, size * k * 0.12);
    cx.fillText(str, 3, size * k * 0.12);
    s.w = w / k; s.h = h / k;
  }
  // align: 0 왼쪽, 1 가운데, 2 오른쪽
  function drawSpr(ctx, s, x, y, align) {
    if (align === 1) x -= s.w / 2; else if (align === 2) x -= s.w;
    ctx.drawImage(s.cv, x, y, s.w, s.h);
  }
  const sprTime = makeSpr(), sprKills = makeSpr(), sprBoss = makeSpr(), sprBanner = makeSpr(), sprPure = makeSpr(), sprDiff = makeSpr(), sprRelic = makeSpr();
  const sprG = makeSpr();

  // ===== 글자 도우미(오버레이와 타이틀용) =====
  // 폰트 문자열은 (굵기, 크기)마다 한 번만 만들고, 같은 폰트면 ctx.font를 다시 지정하지 않는다
  // 굵기는 'normal', 'bold'(기본), '400', '600', '800' 중 하나다
  const FONTS = {};
  let curFont = '';
  function fontOf(size, weight) {
    const w = weight || 'bold', t = FONTS[w] || (FONTS[w] = {});
    return t[size] || (t[size] = w + ' ' + size + 'px ' + FONT);
  }
  // '이(가)'를 앞 글자의 받침에 맞춰 '이' 또는 '가'로 바꾼다(보스 경고 문구는 spawner.js가 만든다)
  const josaCache = { src: '', out: '' };
  function josa(s) {
    if (s === josaCache.src) return josaCache.out;
    const i = s.indexOf('이(가)');
    let out = s;
    if (i > 0) {
      const c = s.charCodeAt(i - 1);
      const batchim = c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0;
      out = s.slice(0, i) + (batchim ? '이' : '가') + s.slice(i + 4);
    }
    josaCache.src = s; josaCache.out = out;
    return out;
  }

  // maxW가 있으면 그 폭을 넘는 글자를 줄여 그린다
  function text(ctx, str, x, y, size, color, align, weight, maxW) {
    const f = fontOf(size, weight);
    if (f !== curFont) { ctx.font = f; curFont = f; }
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    if (maxW) ctx.fillText(str, x, y, maxW); else ctx.fillText(str, x, y);
  }
  function rrect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // ===== 레이아웃 =====
  let confirmTitle = false;               // 일시정지에서 "타이틀로"를 한 번 눌렀는지
  ui.settingsFrom = STATE.TITLE;              // 설정 화면을 연 곳(TITLE 또는 PAUSED)
  ui.acctFrom = STATE.TITLE;                  // 계정 화면을 연 곳(TITLE 또는 RANKING)
  ui.rec = { has: false, time: '', kills: '', lvl: '' };   // 홈의 기록 카드 문구
  ui.onState = function (s) {
    confirmTitle = false; confirmDelete = false; mapPop.open = false;
    if (s === STATE.PAUSED) ui.pausedAt = performance.now();
    if (s === STATE.RANKING) rank.scroll = 0;
    // 도감: 나가면 보던 구획의 새 표시를 지운다. 들어오면 조합 구획부터 보인다.
    if (cdx.open && s !== STATE.CODEX) { cdx.open = false; if (cxOn()) LW.codex.clearFresh(cdx.sec); }
    if (s === STATE.CODEX) { cdx.open = true; cdx.sec = 0; cdx.sel = ''; cdx.scroll.fill(0); }
    if (s === STATE.SELECT) sel.focus = charIndex(LW.curChar().id);
    if (s === STATE.GROWTH) { growthLayout.sel = ''; rl.sel = ''; growthLayout.ch = charIndex(LW.curChar().id); }
    // 타이틀로 돌아오면 미리 받은 표를 채우고 못 올린 기록을 다시 올린다(로그인 상태일 때만 일을 한다)
    if (s === STATE.TITLE) { LW.account.refillTickets(); LW.account.flushAll(); LW.render.setMap(LW.maps.chosen()); }     // 홈 배경은 고른 맵(방금 한 판이 다른 맵이었으면 되돌린다)
    // 계정 화면에 들어올 때 서버가 꺼져 있었다면 다시 확인한다
    if (s === STATE.ACCOUNT && LW.account.enabled && LW.account.status !== 'online') LW.account.onOnline();
    // 도전 화면에 들어올 때 오늘 정보를 새로 받는다(내 기록과 참가자 수)
    if (s === STATE.DAILY && LW.daily) LW.daily.fetch(false);
  };
  let cardN = 0;
  let kbMode = false;                     // 마지막 입력이 키보드면 레벨업 카드에 초점 고리를 보인다
  ui.pausedAt = 0;                        // 일시정지 시트가 열린 시각(올라오는 움직임에 쓴다)
  // 다시 뽑기 버튼을 보일 때: 이번 판에 재주가 있고 횟수가 남았으며 카드가 실제 후보일 때
  function canReroll() {
    const levelup = LW.levelup;
    return LW.meta.snap.rerolls > 0 && levelup.rerollsLeft > 0 && levelup.cands[0].type !== 'heal';
  }
  ui.layout = function () {
    const run = LW.game, view = LW.view, s = LW.safe;
    const MIN = 44 / view.scale;
    nBtn = 0;
    const st = run.state;
    if (st === STATE.PLAYING) {
      // 일시정지 버튼: 그림 40(중심은 safe.t + 24), 터치 영역은 max(44 CSS px, 44 단위)로 그림 중심에 맞춘다
      const bs = Math.max(MIN, 44);
      addBtn('pause', view.w - s.r - 28 - bs / 2, s.t + 24 - bs / 2, bs, bs, '', 1);
      // 스킬 버튼(kind 8): 크기 max(44 CSS px, 60 단위). 오른쪽이면 오른쪽 아래.
      // 왼쪽이면 세로 화면은 왼쪽 아래 무기와 패시브 칸 묶음(위쪽 끝이 아래에서 72) 바로 위에서 12 띄운다.
      // 가로 화면은 그 칸들이 왼쪽 위에 세로로 서 있어 왼쪽 아래 구석에 둔다.
      if (LW.skill.def) {
        const ks = Math.max(MIN, 60);
        let kx, ky = view.h - s.b - 12 - ks;
        if (LW.settings.skillSide === 'left') {
          kx = s.l + 12;
          if (view.portrait) ky = view.h - s.b - 72 - 12 - ks;
        } else kx = view.w - s.r - 12 - ks;
        addBtn('skill', kx, ky, ks, ks, '', 8);
      }
      if (LW.params.debug) {
        const ds = Math.max(MIN, 40), dx = view.w - s.r - 28 - ds / 2, dy = s.t + 24 + bs / 2 + 8;
        addBtn('d_time', dx, dy, ds, ds, '+60', 2);
        addBtn('d_lvl', dx, dy + (ds + 6), ds, ds, 'LV', 2);
        addBtn('d_ovl', dx, dy + (ds + 6) * 2, ds, ds, 'F2', 2);
      }
    } else if (st === STATE.TITLE) {
      layoutHome(MIN);
      if (mapPop.open) { nBtn = 0; layoutMapPop(MIN); }      // 팝업이 열려 있으면 홈 버튼은 모두 버리고 팝업 버튼만 둔다
    } else if (st === STATE.SELECT) {
      layoutSelect(MIN);
    } else if (st === STATE.ACCOUNT) {
      layoutAccount(MIN);
    } else if (st === STATE.RANKING) {
      layoutRanking(MIN);
    } else if (st === STATE.DAILY) {
      layoutDaily(MIN);
    } else if (st === STATE.GROWTH) {
      layoutGrowth(MIN);
    } else if (st === STATE.CODEX) {
      layoutCodex(MIN);
    } else if (st === STATE.PAUSED) {
      layoutPause(view, s);
    } else if (st === STATE.SETTINGS) {
      layoutSettings(MIN);
    } else if (st === STATE.RESULT) {
      layoutResult(MIN);
    } else if (st === STATE.CHEST) {
      addBtn('chest_ok', 0, 0, view.w, view.h, '', 5);
    } else if (st === STATE.LEVELUP) {
      const n = LW.levelup.n;
      cardN = n;
      // 다시 뽑기(재주): 횟수가 남았고 카드가 실제 후보일 때만 카드 아래에 버튼을 둔다(높이 48, 카드와 간격 12)
      const rr = canReroll(), rrH = rr ? 60 : 0, rb = Math.max(MIN, 48);
      if (view.portrait) {
        // 카드 묶음의 세로 중심은 화면 높이의 54%(엄지가 닿는 범위). 3장이 안 들어가면 높이를 줄인다.
        const cw = Math.min(view.w - 32, 418), gap = 12;
        const ctop = s.t + 96, cbot = view.h - s.b - 16 - rrH;
        const ch = Math.max(72, Math.min(104, (cbot - ctop - gap * (n - 1)) / n));
        const gh = ch * n + gap * (n - 1);
        let y0 = view.h * 0.54 - gh / 2;
        if (y0 + gh > cbot) y0 = cbot - gh;
        if (y0 < ctop) y0 = ctop;
        for (let i = 0; i < n; i++) addBtn(CARD_IDS[i], (view.w - cw) / 2, y0 + i * (ch + gap), cw, ch, '', 4);
        if (rr) addBtn('reroll', view.w / 2 - 100, y0 + gh + 12, 200, rb, '', 4);
      } else {
        const gap2 = 14;
        const cw2 = Math.min(240, (view.w - s.l - s.r - 32 - gap2 * (n - 1)) / n);
        const ch2 = Math.min(150, view.h - s.t - s.b - 100);
        const x0 = view.w / 2 - (cw2 * n + gap2 * (n - 1)) / 2;
        let cy2 = view.h / 2 - ch2 / 2 + 22;
        const lim = view.h - s.b - 8 - rrH;
        if (cy2 + ch2 > lim) cy2 = lim - ch2;
        for (let j = 0; j < n; j++) addBtn(CARD_IDS[j], x0 + j * (cw2 + gap2), cy2, cw2, ch2, '', 4);
        if (rr) addBtn('reroll', view.w / 2 - 100, cy2 + ch2 + 12, 200, rb, '', 4);
      }
    }
  };

  // ===== 입력 처리 =====
  function actScreens(id, run) {
    switch (id) {
      case 'pause': run.setState(STATE.PAUSED); return true;
      case 'resume': run.setState(STATE.PLAYING); return true;
      case 'retry': retryRun(); return true;
      case 'title':
        if (run.state === STATE.PAUSED) {
          // 한 번 더 눌러야 나간다. 나가기 전에 진행 중인 기록을 저장한다.
          if (!confirmTitle) { confirmTitle = true; return true; }
          LW.commitProgress(run);
          LW.account.onRunAbort();
          ui.refreshBest();
        }
        run.setState(STATE.TITLE);
        return true;
      case 'install': if (LW.pwa.canInstall()) LW.pwa.install(); else LW.installGuide.open(); return true;
      case 'start': if (run.state === STATE.TITLE) run.start(); return true;
      case 'map': if (run.state === STATE.TITLE) ui.openMapPop(false); return true;
      case 'daily': if (run.state === STATE.TITLE && LW.daily.available()) run.setState(STATE.DAILY); return true;
      case 'dstart': if (run.state === STATE.DAILY) dailyStart(); return true;
      case 'drank': if (run.state === STATE.DAILY && LW.daily.available()) openRanking('today'); return true;
      case 'dayrank': if (run.state === STATE.RESULT && LW.daily.available()) openRanking('today'); return true;
      case 'account':
        if (run.state === STATE.TITLE || run.state === STATE.RANKING) { ui.acctFrom = run.state; run.setState(STATE.ACCOUNT); }
        return true;
      case 'settings': ui.settingsFrom = run.state === STATE.PAUSED ? STATE.PAUSED : STATE.TITLE; run.setState(STATE.SETTINGS); return true;
      case 'back':
        if (run.state === STATE.ACCOUNT) run.setState(ui.acctFrom);
        else if (run.state === STATE.CODEX) run.setState(ui.codexFrom);
        else run.setState(run.state === STATE.RANKING || run.state === STATE.SELECT || run.state === STATE.GROWTH || run.state === STATE.DAILY ? STATE.TITLE : ui.settingsFrom);
        return true;
    }
    return false;
  }

  function actTabs(id, run, cfg) {
    switch (id) {
      // 아래 탭 바. 탭 화면(홈, 등불지기, 성장, 순위)끼리 오간다.
      case 'tab_home': if (run.state === STATE.SELECT || run.state === STATE.RANKING || run.state === STATE.GROWTH || (run.state === STATE.CODEX && ui.codexFrom === STATE.TITLE)) run.setState(STATE.TITLE); return true;
      case 'select': case 'pick': if (run.state === STATE.TITLE || run.state === STATE.RANKING || run.state === STATE.GROWTH || (run.state === STATE.CODEX && ui.codexFrom === STATE.TITLE)) run.setState(STATE.SELECT); return true;
      case 'growth': if (run.state === STATE.TITLE || run.state === STATE.SELECT || run.state === STATE.RANKING || (run.state === STATE.CODEX && ui.codexFrom === STATE.TITLE)) run.setState(STATE.GROWTH); return true;
      case 'codex':
        if (run.state === STATE.PAUSED) { ui.codexFrom = STATE.PAUSED; run.setState(STATE.CODEX); }
        else if (run.state === STATE.TITLE || run.state === STATE.SELECT || run.state === STATE.GROWTH || run.state === STATE.RANKING) { ui.codexFrom = STATE.TITLE; run.setState(STATE.CODEX); }
        return true;
      case 'g_up': case 'g_tree': case 'g_relic': growAct(id); return true;
      case 'pure': if (run.state === STATE.GROWTH) { cfg.pure = !cfg.pure; LW.saveSettings(); } return true;
      case 'tree_learn': case 'tree_reset': growAct(id); return true;
      case 'ch0': case 'ch1': case 'ch2': case 'ch3': pickChar(id.charCodeAt(2) - 48); return true;
      case 'ranking':
        if (run.state !== STATE.TITLE && run.state !== STATE.SELECT && run.state !== STATE.GROWTH && !(run.state === STATE.CODEX && ui.codexFrom === STATE.TITLE)) return true;
        openRanking('');
        return true;
    }
    return false;
  }

  function actRanking(id, run) {
    switch (id) {
      case 'tab_time': case 'tab_kills':
        if (rank.diff === 'today') return true;
        rank.board = id === 'tab_time' ? 'time' : 'kills';
        setRankKey();
        rank.scroll = 0;
        return true;
      case 'rk_today': case 'rk_easy': case 'rk_normal': case 'rk_hard': case 'rk_hell':
        if (run.state !== STATE.RANKING) return true;
        if (id === 'rk_today' && !LW.daily.available()) return true;
        rank.diff = id.slice(3);
        setRankKey();
        rank.scroll = 0;
        fetchRank(false);
        return true;
    }
    return false;
  }

  function actAccount(id) {
    switch (id) {
      case 'glogin': LW.account.login(); return true;
      case 'nick_edit': ui.openNick(); return true;
      case 'logout': LW.account.logout().then(function (ok) { if (ok) say('로그아웃했어요'); }); return true;
      case 'delete':
        if (!confirmDelete) {
          confirmDelete = true;
          const un = LW.account.queueCount();
          delLabel = un > 0 ? '올리지 못한 기록 ' + un + '개도 지워져요. 한 번 더' : '정말 삭제할까요? 한 번 더';
          return true;
        }
        confirmDelete = false;
        LW.account.deleteAccount().then(function (ok) { if (ok) say('계정을 삭제했어요'); });
        return true;
    }
    return false;
  }

  function actSettings(id, cfg) {
    switch (id) {
      case 'set_sound': cfg.sound = !cfg.sound; LW.saveSettings(); LW.audio.applySettings(); return true;
      case 'set_vib': cfg.vibrate = !cfg.vibrate; LW.saveSettings(); LW.audio.vibrate(30); return true;
      case 'set_dmg': cfg.dmgNumbers = !cfg.dmgNumbers; LW.saveSettings(); LW.quality.apply(LW.quality.level); return true;
      case 'set_side': cfg.skillSide = cfg.skillSide === 'left' ? 'right' : 'left'; LW.saveSettings(); return true;
      case 'set_side_left': case 'set_side_right': cfg.skillSide = id === 'set_side_left' ? 'left' : 'right'; LW.saveSettings(); return true;
      case 'set_d_easy': case 'set_d_normal': case 'set_d_hard': case 'set_d_hell':
        // 난이도는 설정에 저장만 한다. 진행 중인 판은 run.diff로 고정돼 있어 다음 판부터 바뀐다.
        if (cfg.difficulty !== id.slice(6)) { cfg.difficulty = id.slice(6); LW.saveSettings(); ui.refreshBest(); }
        return true;
      case 'set_auto': cfg.skillAuto = !cfg.skillAuto; LW.saveSettings(); return true;
      case 'set_shake': cfg.shake = !cfg.shake; LW.saveSettings(); return true;
      case 'set_rfx': cfg.reduceFx = !cfg.reduceFx; LW.saveSettings(); LW.quality.fxApply(LW.quality.fxLevel); return true;
      case 'set_q_auto': case 'set_q_high': case 'set_q_low':
        if (cfg.quality !== id.slice(6)) {
          cfg.quality = id.slice(6);
          LW.saveSettings();
          LW.quality.reset();
          LW.platform.resize();
        }
        return true;
      case 'set_q':
        cfg.quality = cfg.quality === 'auto' ? 'high' : (cfg.quality === 'high' ? 'low' : 'auto');
        LW.saveSettings();
        LW.quality.reset();
        LW.platform.resize();
        return true;
    }
    return false;
  }

  function actPlay(id, run) {
    switch (id) {
      case 'reroll': LW.levelup.reroll(); return true;     // 입력 잠금은 levelup.reroll 안에서 다시 건다
      case 'c0': LW.levelup.choose(0); return true;
      case 'c1': LW.levelup.choose(1); return true;
      case 'c2': LW.levelup.choose(2); return true;
      case 'chest_ok': LW.chest.close(); return true;
      case 'd_time': run.time += 60; return true;
      case 'd_lvl': run.addXp(run.xpNeed - run.xp); return true;
      case 'd_ovl': ui.dbgOverlay = !ui.dbgOverlay; return true;
    }
    return false;
  }

  ui.act = function (id) {
    const run = LW.game;
    if (mapPop.open) { actMapPop(id); return; }      // 길 고르기 팝업이 열려 있으면 팝업 버튼만 반응한다
    if (actScreens(id, run) || actTabs(id, run, LW.settings) || actRanking(id, run) || actAccount(id) || actSettings(id, LW.settings) || actPlay(id, run)) return;
    // 강화 구매(up_), 재주 칸(tn_), 캐릭터 가지(gc), 도감의 구획(cx_t)과 항목(cx_e)
    if (run.state === STATE.GROWTH) growAct(id);
    else if (run.state === STATE.CODEX) codexAct(id);
  };

  // 천 단위에 쉼표를 넣는다(기록 카드용, 문구를 만들 때만 부른다)
  function fmtNum(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  // 홈의 기록 카드 문구를 다시 만든다(저장된 기록이 바뀔 때만 부른다)
  ui.refreshBest = function () {
    const r = LW.records.byDiff[LW.settings.difficulty] || LW.records.byDiff.normal, o = ui.rec;     // 고른 난이도의 최고
    o.has = r.bestTime > 0 || r.bestKills > 0 || r.bestLevel > 0;
    o.time = LW.fmtTime(r.bestTime); o.kills = fmtNum(r.bestKills); o.lvl = 'Lv ' + r.bestLevel;
  };

  // 결과 화면에 보일 문자열과 무기별 누적 피해 줄을 판이 끝날 때 한 번 만든다.
  // vals와 best는 기록 카드의 세 칸(생존, 레벨, 처치) 순서다. best가 참인 칸은 금색과 "최고" 칩으로 보인다.
  const RES_NAMES = ['생존', '레벨', '처치'];
  const res = ui.res = { head: '', sub: '', vals: ['', '', ''], best: [false, false, false], unlock: '', codex: '', rows: [], total: 0,
    hasGain: false, coinStr: '', luxStr: '', lvStr: '', coinW: 0, gainW: 0, map: '', daily: false, relic: '', relicId: '', relicW: 0, relicAt: 0 };
  ui.buildResult = function (run) {
    const won = run.won;
    res.head = won ? (run.full ? '완전한 새벽' : '새벽이 밝았다') : '등불이 꺼졌다';
    res.sub = won && run.full ? '마지막 그림자를 쓰러뜨렸다' : '';
    res.vals[0] = LW.fmtTime(run.time); res.vals[1] = 'Lv ' + run.level; res.vals[2] = fmtNum(run.kills);
    const nb = run.newBest;
    res.best[0] = !!nb.time; res.best[1] = !!nb.level; res.best[2] = !!nb.kills;
    // 이번 판으로 새로 열린 캐릭터
    const nm = LW.charUnlockMask() & ~run.unlockMask;
    let names = '';
    for (let ci = 0; ci < LW.CHARACTERS.length; ci++) if (nm & (1 << ci)) names += (names ? ', ' : '') + LW.CHARACTERS[ci].name;
    res.unlock = names ? '새 등불지기: ' + names : '';
    res.codex = cxResultLine();
    // 방금 끝난 판에서 얻은 새 유물(서버 응답이 오면 account가 relicNew를 세우고 이 함수를 다시 부른다). 처음 나타날 때 금빛과 소리가 한 번 난다.
    const rn = LW.account.relicNew, rd = rn ? RLD.BY_ID[rn] : null;
    if (rd) {
      // 도전 판은 중간 난이도라 상자 드롭이 없으므로 run.daily 로 출처를 가른다(설계 5.4)
      res.relic = (run.daily ? '오늘의 도전 보상: ' : '상자 속에서 유물을 찾았다: ') + rd.name;
      res.relicW = meas(res.relic, '600', 15);
      if (res.relicId !== rn) { res.relicId = rn; res.relicAt = performance.now(); LW.audio.chest(); }
    } else { res.relic = ''; res.relicId = ''; }
    res.map = run.map !== LW.MAPS.def ? '길: ' + LW.MAPS[run.map].name : '';      // 기본 맵이 아닐 때만 결과 화면에 맵 이름 한 줄
    res.daily = !!run.daily;       // 도전 판이면 결과 줄 아래에 "오늘 순위 보기" 줄을 보인다
    // 판 끝에 받은 불씨와 빛, 밝기가 올랐으면 깃털(지급하지 않은 판은 줄을 보이지 않는다)
    const mg = run.metaGain;
    res.hasGain = mg.coins > 0 || mg.lux > 0;
    res.coinStr = '불씨 +' + fmtNum(mg.coins); res.luxStr = '빛 +' + fmtNum(mg.lux);
    res.coinW = meas(res.coinStr, '600', 15);
    res.gainW = 20 + res.coinW + 20 + meas(res.luxStr, '600', 15);
    res.lvStr = mg.lvAfter > mg.lvBefore ? '밝기 ' + mg.lvBefore + ' → ' + mg.lvAfter + ', 깃털 +' + (mg.lvAfter - mg.lvBefore) : '';
    res.rows.length = 0;
    let max = 1, i;
    res.total = 0;
    const sk = LW.skill, sd = run.dmgBySlot[LW.SKILL_SLOT], showSk = !!sk.def && sk.uses > 0;
    for (i = 0; i < run.weapons.length; i++) { if (run.dmgBySlot[i] > max) max = run.dmgBySlot[i]; res.total += run.dmgBySlot[i]; }
    if (showSk) { if (sd > max) max = sd; res.total += sd; }
    for (i = 0; i < run.weapons.length; i++) {
      const weapon = run.weapons[i], d = Math.round(run.dmgBySlot[i]);
      res.rows.push({ name: LW.weaponName(weapon) + ' Lv' + weapon.lv, color: LW.weaponColor(weapon), str: fmtNum(d), ratio: run.dmgBySlot[i] / max,
        id: (weapon.evo || weapon.def).id, kind: weapon.evolved ? 'evo' : 'weapon' });
    }
    // 스킬 줄: 이름과 사용 횟수, 누적 피해
    if (showSk) res.rows.push({ name: sk.def.name + ' x' + sk.uses, color: UC.goldSoft, str: fmtNum(Math.round(sd)), ratio: sd / max, id: sk.icon, kind: 'skill' });
  };

  // 디버그 W키: 무기 8종의 Lv1과 Lv8을 하나씩 차례로 단독 장착한다
  let dbgW = -1;
  function dbgCycleWeapon() {
    const run = LW.game;
    dbgW = (dbgW + 1) % (LW.WEAPONS.length * 2);
    const weapon = LW.makeWeapon(LW.WEAPONS[dbgW >> 1].id, 0);
    weapon.lv = (dbgW & 1) ? weapon.def.maxLv : 1;
    run.weapons = [weapon];
    LW.player.recomputeStats();
  }

  // 디버그 E키: 엘리트를 하나 만든다(있는 일반 적 종류를 차례로)
  let dbgE = 0;
  function dbgElite() {
    const ids = ['mite', 'moth', 'mudling', 'spore', 'rusthelm', 'eye', 'boar'], k = 0;
    let id;
    for (let tries = 0; tries < ids.length; tries++) {
      id = ids[dbgE++ % ids.length];
      if (LW.ENEMIES[id]) { LW.spawner.spawnElite(id); return; }
    }
  }

  // 디버그 B키: 보스 3종을 차례로 바로 만든다
  let dbgB = 0;
  function dbgBoss() {
    const ids = ['colossus', 'queen', 'last'];
    LW.spawner.spawnBossAt(ids[dbgB++ % 3]);
  }

  // 화면별 키 처리. 각 함수는 handleKey가 부른다.
  function keySelect(code) {
    const nc = LW.CHARACTERS.length, step = LW.view.portrait ? 2 : 1;
    if (code === 'Escape' || code === 'Backspace') ui.act('back');
    else if (code === 'ArrowLeft') sel.focus = (sel.focus + nc - 1) % nc;
    else if (code === 'ArrowRight') sel.focus = (sel.focus + 1) % nc;
    else if (code === 'ArrowUp') sel.focus = (sel.focus + nc - step) % nc;
    else if (code === 'ArrowDown') sel.focus = (sel.focus + step) % nc;
    else if (code === 'Enter') pickChar(sel.focus);
  }

  function keyRanking(code) {
    if (code === 'Escape' || code === 'Backspace') ui.act('back');
    else if (code === 'ArrowDown') rank.scroll += ROW_H * 3;
    else if (code === 'ArrowUp') rank.scroll -= ROW_H * 3;
    else if (code === 'ArrowLeft') ui.act('tab_time');
    else if (code === 'ArrowRight') ui.act('tab_kills');
    else if (code >= 'Digit1' && code <= 'Digit5' && code.length === 6) {
      // 오늘 칸이 있으면 1이 오늘, 2~5가 난이도 4개. 없으면 1~4가 난이도다.
      const dk = code.charCodeAt(5) - 49 - (rank.hasToday ? 1 : 0);
      if (dk === -1) ui.act('rk_today'); else if (dk >= 0 && dk < LW.DIFFICULTY.order.length) ui.act('rk_' + LW.DIFFICULTY.order[dk]);
    }
  }

  function keyPlaying(code, run) {
    if (code === 'Escape' || code === 'KeyP') run.setState(STATE.PAUSED);
    else if (code === 'Space') LW.skill.request = true;
    else if (LW.params.debug) {
      if (code === 'KeyL') run.addXp(run.xpNeed - run.xp);
      else if (code === 'KeyT') run.time += 60;
      else if (code === 'KeyI') run.god = !run.god;
      else if (code === 'KeyW') dbgCycleWeapon();
      else if (code === 'KeyE') dbgElite();
      else if (code === 'KeyB') dbgBoss();
      else if (code === 'KeyC') run.giveChest(false);
      else if (code === 'KeyK') LW.spawnCandle(true);
    }
  }

  function keyLevelup(code) {
    const levelup = LW.levelup, n = levelup.n;
    if (code === 'Digit1') levelup.choose(0);
    else if (code === 'Digit2') levelup.choose(1);
    else if (code === 'Digit3') levelup.choose(2);
    else if (code === 'KeyR') ui.act('reroll');
    else if (code === 'ArrowUp' || code === 'ArrowLeft') levelup.focus = (levelup.focus + n - 1) % n;
    else if (code === 'ArrowDown' || code === 'ArrowRight') levelup.focus = (levelup.focus + 1) % n;
    else if (code === 'Enter') levelup.choose(levelup.focus);
  }

  function handleKey(code) {
    const run = LW.game, st = run.state;
    kbMode = true;
    if (LW.params.debug && code === 'F2') { ui.dbgOverlay = !ui.dbgOverlay; return; }
    if (code === 'KeyM' && st !== STATE.LEVELUP && st !== STATE.CHEST) {
      LW.settings.sound = !LW.settings.sound; LW.saveSettings(); LW.audio.applySettings();
      return;
    }
    if (st === STATE.TITLE && mapPop.open) {
      keyMapPop(code);
    } else if (st === STATE.TITLE) {
      if (code === 'Enter' || code === 'Space') run.start();
    } else if (st === STATE.SELECT) {
      keySelect(code);
    } else if (st === STATE.DAILY) {
      if (code === 'Escape' || code === 'Backspace') ui.act('back');
      else if (code === 'Enter') ui.act('dstart');
    } else if (st === STATE.SETTINGS || st === STATE.ACCOUNT || st === STATE.GROWTH) {
      if (code === 'Escape' || code === 'Backspace') ui.act('back');
    } else if (st === STATE.CODEX) {
      codexKey(code);
    } else if (st === STATE.RANKING) {
      keyRanking(code);
    } else if (st === STATE.PLAYING) {
      keyPlaying(code, run);
    } else if (st === STATE.PAUSED) {
      if (code === 'Escape' || code === 'KeyP' || code === 'Enter') run.setState(STATE.PLAYING);
    } else if (st === STATE.LEVELUP) {
      keyLevelup(code);
    } else if (st === STATE.CHEST) {
      if (code === 'Enter' || code === 'Space') LW.chest.close();
    } else if (st === STATE.RESULT) {
      if (code === 'Enter') ui.act('retry');
    }
  }

  ui.handleInput = function () {
    const input = LW.input, run = LW.game;
    let i, k;
    if (run.state === STATE.RANKING) { rank.scroll -= input.dragDy / LW.view.scale; }
    else if (run.state === STATE.CODEX) { cdx.scroll[cdx.sec] -= input.dragDy / LW.view.scale; }
    input.dragDy = 0;
    // 로그인 직후 닉네임을 아직 안 정했으면 한 번 입력을 연다(자동 검사 중에는 열지 않는다)
    if (LW.account.promptNick && run.state === STATE.TITLE && !nickOpen && !LW.AUTOTEST) {
      LW.account.promptNick = false;
      ui.acctFrom = STATE.TITLE;
      run.setState(STATE.ACCOUNT);
      ui.openNick();
    }
    if (nickOpen) { input.evN = 0; input.keyN = 0; nPress = 0; return; }
    ui.layout();
    for (i = 0; i < input.evN; i++) {
      const type = input.evType[i], id = input.evId[i], x = input.evX[i], y = input.evY[i];
      if (type === 0) {
        kbMode = false;
        if (nPress < 8) {
          const bi0 = btnAt(x, y);
          let bid0 = bi0 >= 0 ? btns[bi0].id : '';
          // 스킬 버튼은 누르는 순간 발동 요청을 세운다. 뗄 때는 아무 버튼도 아닌 표시('-')로 남겨 다시 발동하지 않게 한다.
          if (bid0 === 'skill' && run.state === STATE.PLAYING) { LW.skill.request = true; bid0 = '-'; }
          pressId[nPress] = id; pressBid[nPress] = bid0; nPress++;
        }
      } else {
        let idx = -1;
        for (k = 0; k < nPress; k++) if (pressId[k] === id) { idx = k; break; }
        if (idx < 0) continue;
        const bid = pressBid[idx];
        pressId[idx] = pressId[nPress - 1]; pressBid[idx] = pressBid[nPress - 1]; nPress--;
        if (type === 2) continue;
        if (bid !== '') {
          // 누른 버튼과 같은 버튼(id) 위에서 뗐을 때만 눌린 것으로 본다. 배열 위치는 레이아웃이 바뀌면 달라질 수 있다.
          const cur = btnAt(x, y);
          if (cur >= 0 && btns[cur].id === bid) { ui.act(bid); ui.layout(); }
        }
      }
    }
    input.evN = 0;
    for (i = 0; i < input.keyN; i++) handleKey(input.keyQ[i]);
    input.keyN = 0;
  };

  // ===== 그리기 =====
  // 판 중 HUD는 매 프레임 drawImage와 fillRect만 쓴다(DESIGN-UI-OWL.md 7절).
  // 그라데이션, 경로, 글자는 build로 시작하는 함수가 캐시를 만들 때만 쓰고, 캐시는 ppu가 바뀌면 다시 만든다.
  const XP_H = 4, SLOT_SZ = 30, SLOT_GAP = 4, SLOT_LONG = SLOT_SZ * 6 + SLOT_GAP * 5, SLOT_SHORT = SLOT_SZ * 2 + SLOT_GAP;
  // 색 문자열은 상수로 둔다(프레임마다 만들지 않는다)
  const K_BOSS_BG = 'rgba(12,8,9,0.7)';
  const K_BANNER = 'rgba(158,31,39,0.86)', K_SECTOR = 'rgba(12,8,9,0.66)', K_SKILL_BG = 'rgba(22,16,18,0.82)';
  const K_JOY_FILL = 'rgba(234,215,191,0.08)', K_JOY_LINE = 'rgba(234,215,191,0.3)', K_OUTLINE = 'rgba(0,0,0,0.7)';
  const K_DIM70 = 'rgba(12,8,9,0.70)';
  function isPressed(id) { for (let i = 0; i < nPress; i++) if (pressBid[i] === id) return true; return false; }
  function fillDim(ctx, style) { const view = LW.view; ctx.fillStyle = style; ctx.fillRect(0, 0, view.w, view.h); }

  // 레벨 알약: 칩과 글자를 한 장으로 그린다. 레벨이 바뀔 때만 다시 만든다.
  const lvChip = { val: -1, k: 0, cv: document.createElement('canvas'), w: 0 };
  function buildLvChip(level, k) {
    const str = 'Lv ' + level, w = Math.ceil(kit.measure(str, kit.WT.m, 13)) + 20, c = lvChip.cv;
    c.width = Math.ceil(w * k); c.height = Math.ceil(24 * k);
    const x = c.getContext('2d');
    x.scale(k, k);
    x.fillStyle = UF.chip; rrect(x, 0, 0, w, 24, 12); x.fill();
    x.font = kit.font(kit.WT.m, 13); x.fillStyle = UC.gold; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(str, w / 2, 12.5);
    lvChip.val = level; lvChip.k = k; lvChip.w = w;
  }

  // 일시정지 버튼: 둥근 칸과 아이콘을 한 장으로 그린다(40x40)
  const pauseBtn = { cv: document.createElement('canvas'), k: 0 };
  function buildPauseBtn(k) {
    const c = pauseBtn.cv;
    kit.markBuild();
    c.width = c.height = Math.ceil(40 * k);
    const x = c.getContext('2d');
    x.scale(k, k);
    kit.drawSurface(x, 'roundFlat', 0, 0, 40, 40, 20, false, false);
    kit.icon(x, 'pause', 20, 20, 22, UC.white);
    pauseBtn.k = k;
  }

  // 무기와 패시브 12칸을 한 장으로 그린다. 무기, 패시브, 레벨, 진화가 바뀌거나 화면 방향이 바뀔 때만 다시 만든다.
  const slotC = { cv: document.createElement('canvas'), k: 0, portrait: null,
    wd: [null, null, null, null, null, null], wl: [0, 0, 0, 0, 0, 0], pd: [null, null, null, null, null, null], pl: [0, 0, 0, 0, 0, 0] };
  function slotsDirty(run, portrait, k) {
    let d = slotC.k !== k || slotC.portrait !== portrait, i, weapon, p, wd, pd, wl, pl;
    for (i = 0; i < 6; i++) {
      weapon = run.weapons[i]; p = run.passives[i];
      wd = weapon ? (weapon.evo || weapon.def) : null; pd = p ? p.def : null;
      wl = weapon ? weapon.lv : 0; pl = p ? p.lv : 0;
      if (slotC.wd[i] !== wd || slotC.wl[i] !== wl || slotC.pd[i] !== pd || slotC.pl[i] !== pl) {
        d = true;
        slotC.wd[i] = wd; slotC.wl[i] = wl; slotC.pd[i] = pd; slotC.pl[i] = pl;
      }
    }
    return d;
  }
  function slotCell(x, px, py, item, lv, evolved) {
    kit.drawSurface(x, item ? (evolved ? 'slotEvo' : 'slotUsed') : 'slotEmpty', px, py, SLOT_SZ, SLOT_SZ, 8, false, false);
    if (!item) return;
    kit.itemIcon(x, item.id, 'bare', px + SLOT_SZ / 2, py + SLOT_SZ / 2 - 1, 22);
    const t = String(lv);
    x.strokeText(t, px + SLOT_SZ - 3, py + SLOT_SZ - 3);
    x.fillText(t, px + SLOT_SZ - 3, py + SLOT_SZ - 3);
  }
  function buildSlots(run, portrait, k) {
    const c = slotC.cv;
    let i;
    const step = SLOT_SZ + SLOT_GAP;
    kit.markBuild();
    c.width = Math.ceil((portrait ? SLOT_LONG : SLOT_SHORT) * k); c.height = Math.ceil((portrait ? SLOT_SHORT : SLOT_LONG) * k);
    const x = c.getContext('2d');
    x.scale(k, k);
    x.font = kit.font(kit.WT.m, 10); x.textAlign = 'right'; x.textBaseline = 'alphabetic';
    x.lineJoin = 'round'; x.lineWidth = 2.4; x.strokeStyle = K_OUTLINE; x.fillStyle = UC.text;
    for (i = 0; i < 6; i++) {
      const wp = run.weapons[i], pp = run.passives[i];
      slotCell(x, portrait ? i * step : 0, portrait ? 0 : i * step, wp ? (wp.evo || wp.def) : null, wp ? wp.lv : 0, !!(wp && wp.evolved));
      slotCell(x, portrait ? i * step : step, portrait ? step : i * step, pp ? pp.def : null, pp ? pp.lv : 0, false);
    }
    slotC.k = k; slotC.portrait = portrait;
  }
  function drawSlots(ctx, run, x, y) {
    const view = LW.view, k = LW.render.ppu;
    if (slotsDirty(run, view.portrait, k)) buildSlots(run, view.portrait, k);
    ctx.drawImage(slotC.cv, x, y, view.portrait ? SLOT_LONG : SLOT_SHORT, view.portrait ? SLOT_SHORT : SLOT_LONG);
  }

  // 보스 HP 바 바탕(둥근 막대)
  const bossBg = { cv: document.createElement('canvas'), w: 0, k: 0 };
  function buildBossBg(bw, k) {
    const c = bossBg.cv;
    c.width = Math.ceil(bw * k); c.height = Math.ceil(6 * k);
    const x = c.getContext('2d');
    x.scale(k, k);
    x.fillStyle = K_BOSS_BG; rrect(x, 0, 0, bw, 6, 3); x.fill();
    bossBg.w = bw; bossBg.k = k;
  }

  function drawHud(ctx, run) {
    const view = LW.view, s = LW.safe, k = LW.render.ppu;
    // 위쪽 어두운 띠는 그리지 않는다. 반투명 띠가 월드 위에 깔려 상단이 뿌옇게 보였다(1.7.1 아이폰). 글자는 테두리가 있어 띠 없이 읽힌다.
    // 경험치 바
    ctx.fillStyle = UF.track;
    ctx.fillRect(0, s.t, view.w, XP_H);
    ctx.fillStyle = UC.gold;
    ctx.fillRect(0, s.t, run.xpNeed > 0 ? view.w * Math.min(1, run.xp / run.xpNeed) : 0, XP_H);

    // 레벨, 시간, 처치 수(글자 가운데가 safe.t + 24에 오게 놓는다)
    if (lvChip.val !== run.level || lvChip.k !== k) buildLvChip(run.level, k);
    ctx.drawImage(lvChip.cv, s.l + 8, s.t + 12, lvChip.w, 24);
    const sec = Math.floor(run.time);
    if (spChg(sprTime, sec)) setSpr(sprTime, sec, LW.fmtTime(sec), 20, UC.white, '600');
    drawSpr(ctx, sprTime, view.w / 2, s.t + 11, 1);
    // 맨몸 도전 판: 시간 오른쪽에 작은 글자(문자 캐시 한 장, 바뀌지 않으므로 처음 한 번만 그린다)
    if (run.pureRun) {
      // 도전 판은 "맨몸" 꼬리표 자리에 "오늘의 도전"(문자열 고정)
      if (spChg(sprPure, run.daily ? 'daily' : 'pure')) setSpr(sprPure, run.daily ? 'daily' : 'pure', run.daily ? '오늘의 도전' : '맨몸', 12, UC.bone, '600');
      drawSpr(ctx, sprPure, view.w / 2 + sprTime.w / 2 + 2, s.t + 18, 0);
    } else if (LW.relics.snap.n > 0) {
      // 유물 판: 같은 자리에 "유물 2"(맨몸 판에는 유물이 없으므로 겹치지 않는다)
      if (spChg(sprRelic, LW.relics.snap.n)) setSpr(sprRelic, LW.relics.snap.n, '유물 ' + LW.relics.snap.n, 12, UC.goldSoft, '600');
      drawSpr(ctx, sprRelic, view.w / 2 + sprTime.w / 2 + 2, s.t + 18, 0);
    }
    // 중간이 아닌 난이도 판: 시간 왼쪽에 작은 글자(맨몸 꼬리표와 겹치지 않게 반대쪽)
    if (run.diff !== 'normal') {
      if (spChg(sprDiff, run.diff)) setSpr(sprDiff, run.diff, LW.DIFFICULTY.names[run.diff], 12, UC.bone, '600');
      drawSpr(ctx, sprDiff, view.w / 2 - sprTime.w / 2 - 2, s.t + 18, 2);
    }
    if (spChg(sprKills, run.kills)) setSpr(sprKills, run.kills, '처치 ' + run.kills, 13, UC.text, '600');
    drawSpr(ctx, sprKills, view.w - s.r - 60, s.t + 15, 2);

    // 무기와 패시브 칸(표시 전용). 일시정지 중에는 시트 위에서 따로 그린다.
    if (run.state !== STATE.PAUSED) drawSlots(ctx, run, s.l + 8, view.portrait ? view.h - s.b - 8 - SLOT_SHORT : s.t + 48);
  }

  // 보스 HP 바(경험치 바 아래)와 경고 배너
  function drawBoss(ctx, run) {
    const view = LW.view, s = LW.safe, b = LW.enemies.boss, k = LW.render.ppu;
    if (b && b.active && b.boss) {
      const bw = Math.min(view.w - 150, 300), bx = (view.w - bw) / 2, by = s.t + 48;
      if (bossBg.w !== bw || bossBg.k !== k) buildBossBg(bw, k);
      ctx.drawImage(bossBg.cv, bx, by, bw, 6);
      ctx.fillStyle = UC.accent;
      ctx.fillRect(bx, by, bw * Math.max(0, b.hp / b.maxHp), 6);
      setSpr(sprBoss, b.def.name, b.def.name, 12, UC.bone, '600');
      drawSpr(ctx, sprBoss, view.w / 2, by + 9, 1);
    }
    if (run.bannerT > 0) {
      const by2 = view.h * 0.22, h = 54;
      // 깜빡임은 강한 효과 줄이기에서 끈다
      const a = Math.min(1, run.bannerT / 0.4) * (LW.settings.reduceFx ? 1 : 0.75 + 0.25 * Math.sin(performance.now() / 90));
      ctx.globalAlpha = a;
      ctx.fillStyle = K_BANNER; ctx.fillRect(0, by2, view.w, h);
      ctx.fillStyle = UC.bone; ctx.fillRect(0, by2, view.w, 1); ctx.fillRect(0, by2 + h - 1, view.w, 1);
      if (spChg(sprBanner, run.bannerText)) setSpr(sprBanner, run.bannerText, josa(run.bannerText), 20, UC.white, '800', true);
      drawSpr(ctx, sprBanner, view.w / 2, by2 + h / 2 - sprBanner.h / 2 + 1, 1);
      ctx.globalAlpha = 1;
    }
  }

  // 맵 아이템 안내 글과 정화의 빛 섬광
  function drawToast(ctx, run) {
    const view = LW.view;
    // 전체 화면 플래시: LW.effects.flash가 제한기를 거쳐 받아들인 한 건만 그린다
    const fa = LW.effects.flashCur;
    if (fa > 0) {
      ctx.globalAlpha = fa;
      ctx.fillStyle = LW.effects.flashCol;
      ctx.fillRect(0, 0, view.w, view.h);
      ctx.globalAlpha = 1;
    }
    // 알림은 게임이 진행될 때만 보인다(레벨업, 상자 창 위에 겹치지 않게). 남은 시간은 진행이 다시 시작되면 이어진다
    if (run.toastT > 0 && run.state === STATE.PLAYING) {
      kit.drawToast(ctx, run.toastText, view.w / 2, LW.safe.t + 92, view.w - 48, run.toastT > 0.5 ? 1 : run.toastT / 0.5, true);
    }
    if (run.state === STATE.PLAYING) drawCodexToast(ctx, run);
  }

  // 도감 알림(DESIGN-140-CODEX.md 4.1): 판 상태를 건드리지 않으려고 run.toast를 쓰지 않고 도감 모듈의 대기열에서 꺼낸다.
  // 게임 안내(run.toastT)가 떠 있는 동안에는 꺼내지도 그리지도 않는다. 시간은 performance.now()로 재서 1.6초 보인다.
  const cxToast = { str: '', until: 0 };
  ui.codexToastLog = [];                       // 자동 검사(&codex=1)에서 보인 도감 알림의 [게임 초, 문구]
  function drawCodexToast(ctx, run) {
    if (run.toastT > 0) return;
    const now = performance.now();
    if (cxToast.str !== '' && now >= cxToast.until) cxToast.str = '';
    if (cxToast.str === '') {
      cxToast.str = LW.codex.toastNext();
      if (cxToast.str === '') return;
      cxToast.until = now + 1600;
      if (LW.params.codex) ui.codexToastLog.push([Math.round(run.time * 10) / 10, cxToast.str]);
    }
    const left = cxToast.until - now;
    kit.drawToast(ctx, cxToast.str, LW.view.w / 2, LW.safe.t + 92, LW.view.w - 48, left > 400 ? 1 : left / 400, false);
    curFont = '';
  }

  // 버튼 라벨은 칸마다 문자 캐시를 쓴다(그릴 때 폰트를 바꾸지 않는다)
  const sprBtn = [];
  for (let sb = 0; sb < 40; sb++) sprBtn.push(makeSpr());
  function drawButton(ctx, b, i) {
    const k = b.kind, google = k === 6;
    rrect(ctx, b.x, b.y, b.w, b.h, 10);
    ctx.fillStyle = google ? '#ffffff' : (k === 9 ? 'rgba(110,92,30,0.95)' : (k === 3 || k === 7 ? 'rgba(40,60,66,0.95)' : 'rgba(0,0,0,0.45)'));
    // 서버에 연결할 수 없으면 구글 로그인 버튼을 흐리게 한다
    if (google && !LW.net.up) ctx.globalAlpha = 0.45;
    ctx.fill();
    ctx.strokeStyle = google ? '#8a8a8a' : 'rgba(255,233,168,0.7)';
    ctx.lineWidth = 2;
    ctx.stroke();
    const sp = sprBtn[i];
    const fs = k === 3 || k === 9 ? 20 : (k === 7 ? 15 : (google ? 17 : 16));
    if (spChg(sp, b.label)) setSpr(sp, b.label, b.label, fs, google ? '#1f1f1f' : '#ffe9a8', google ? 'normal' : 'bold', google);
    if (google) {
      // 구글 로그인 버튼의 "G" 표지(공식 로고 파일이 없어 글자로 그린다)
      if (spChg(sprG, 'G')) setSpr(sprG, 'G', 'G', 22, '#4285f4', 'bold', true);
      drawSpr(ctx, sprG, b.x + 22, b.y + b.h / 2 - sprG.h / 2 + 1, 1);
      drawSpr(ctx, sp, b.x + b.w / 2 + 14, b.y + b.h / 2 - sp.h / 2 + 1, 1);
      ctx.globalAlpha = 1;
    } else drawSpr(ctx, sp, b.x + b.w / 2, b.y + b.h / 2 - sp.h / 2 + 1, 1);
  }

  // 스킬 버튼: 칸, 아이콘, 고리를 한 장으로 캐시한다(준비됨은 금색 고리, 쿨다운은 옅은 고리).
  // 쿨다운 중에는 위에서 시계 방향으로 줄어드는 어두운 부채꼴(경로 1개)과 남은 초를 더한다.
  const sprSkill = makeSpr();
  const skillC = { id: '', size: 0, k: 0, ready: document.createElement('canvas'), cd: document.createElement('canvas'), pulse: document.createElement('canvas') };
  const PULSE_PAD = 5;      // 숨 쉬는 바깥 고리(반지름 r + 4, 선 두께 2)가 들어갈 여백
  function skillFace(c, id, size, k, ring, rw) {
    const r = size / 2;
    c.width = c.height = Math.ceil(size * k);
    const x = c.getContext('2d');
    x.scale(k, k);
    x.beginPath(); x.arc(r, r, r, 0, TAU);
    x.fillStyle = K_SKILL_BG; x.fill();
    kit.itemIcon(x, id, 'bare', r, r, Math.round(size * 0.7));
    x.beginPath(); x.arc(r, r, r - rw / 2, 0, TAU);
    x.lineWidth = rw; x.strokeStyle = ring; x.stroke();
  }
  function buildSkillBtn(id, size, k) {
    skillFace(skillC.ready, id, size, k, UC.gold, 3);
    skillFace(skillC.cd, id, size, k, UC.lineStrong, 2);
    const pc = skillC.pulse;
    const pr = size / 2 + 4, pd = size + PULSE_PAD * 2;
    pc.width = pc.height = Math.ceil(pd * k);
    const px = pc.getContext('2d');
    px.scale(k, k);
    px.beginPath(); px.arc(pd / 2, pd / 2, pr, 0, TAU);
    px.strokeStyle = UC.gold; px.lineWidth = 2; px.stroke();
    kit.markBuild();
    skillC.id = id; skillC.size = size; skillC.k = k;
  }
  function drawSkillBtn(ctx, b) {
    const skill = LW.skill, d = skill.def, size = Math.round(b.w), k = LW.render.ppu;
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, r = b.w / 2, cd = skill.cdLeft;
    if (skillC.id !== skill.icon || skillC.size !== size || skillC.k !== k) buildSkillBtn(skill.icon, size, k);
    if (cd <= 0) {
      ctx.drawImage(skillC.ready, b.x, b.y, b.w, b.h);
      // 준비됐다는 표시: 바깥 고리가 천천히 숨 쉰다(강한 효과 줄이기에서는 그리지 않는다)
      if (!LW.settings.reduceFx) {
        ctx.globalAlpha = 0.25 + 0.25 * Math.sin(performance.now() / 220);
        ctx.drawImage(skillC.pulse, b.x - PULSE_PAD, b.y - PULSE_PAD, b.w + PULSE_PAD * 2, b.h + PULSE_PAD * 2);
        ctx.globalAlpha = 1;
      }
    } else {
      ctx.drawImage(skillC.cd, b.x, b.y, b.w, b.h);
      ctx.beginPath(); ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r - 2, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, cd / d.cd));
      ctx.closePath();
      ctx.fillStyle = K_SECTOR; ctx.fill();
      const sec = Math.ceil(cd);
      if (spChg(sprSkill, sec)) setSpr(sprSkill, sec, sec < 1000 ? LW.numStr[sec] : String(sec), 22, UC.white, '600');
      drawSpr(ctx, sprSkill, cx, cy - sprSkill.h / 2 + 1, 1);
    }
  }

  // 일시정지 버튼(그림 40, 눌리면 0.97배와 투명도 0.85)
  function drawPauseBtn(ctx, b) {
    const k = LW.render.ppu, x = b.x + b.w / 2 - 20, y = b.y + b.h / 2 - 20;
    if (pauseBtn.k !== k) buildPauseBtn(k);
    if (nPress > 0 && isPressed('pause')) {
      ctx.globalAlpha = kit.A.pressed;
      ctx.drawImage(pauseBtn.cv, x + 0.6, y + 0.6, 38.8, 38.8);
      ctx.globalAlpha = 1;
    } else ctx.drawImage(pauseBtn.cv, x, y, 40, 40);
  }

  // 디버그 버튼(+60, LV, F2): 둥근 칸에 글자 12
  function drawDbgBtn(ctx, b, i) {
    kit.drawSurface(ctx, 'roundFlat', b.x + b.w / 2 - 20, b.y + b.h / 2 - 20, 40, 40, 20, nPress > 0 && isPressed(b.id), false);
    const sp = sprBtn[i];
    if (spChg(sp, b.label)) setSpr(sp, b.label, b.label, 12, UC.text, '600');
    drawSpr(ctx, sp, b.x + b.w / 2, b.y + b.h / 2 - sp.h / 2 + 1, 1);
  }

  function drawJoystick(ctx) {
    const j = LW.input.joy, view = LW.view;
    if (!j.active) return;
    const cx = (j.cx - view.offX) / view.scale, cy = (j.cy - view.offY) / view.scale;
    const kx = (j.x - view.offX) / view.scale, ky = (j.y - view.offY) / view.scale;
    ctx.beginPath(); ctx.arc(cx, cy, LW.JOY.R / view.scale, 0, TAU);
    ctx.fillStyle = K_JOY_FILL; ctx.fill();
    ctx.strokeStyle = K_JOY_LINE; ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); ctx.arc(kx, ky, LW.JOY.knob / view.scale, 0, TAU);
    ctx.fillStyle = K_JOY_LINE; ctx.fill();
  }

  function drawDebug(ctx) {
    const P = LW.perf, view = LW.view, s = LW.safe;
    const lines = [
      'FPS ' + P.fps.toFixed(0) + '  update ' + P.updLast.toFixed(2) + 'ms  render ' + P.rndLast.toFixed(2) + 'ms',
      '적 ' + LW.enemies.count + '  탄 ' + LW.projectiles.count + '  보석 ' + LW.gems.count + '  장판 ' + LW.areas.count + '/' + P.maxAreas + '  파티클 ' + LW.particles.count + '/' + LW.glowParts.count + '  고리 ' + LW.rings.count + '  숫자 ' + LW.dmgNums.count,
      '화질 ' + LW.quality.name + '  이펙트 ' + LW.quality.fxName + '  DPR ' + view.dprUsed.toFixed(2) + '/' + view.dpr.toFixed(2) + '  시야 ' + view.w.toFixed(0) + 'x' + view.h.toFixed(0),
      '캐시 재생성 ' + LW.render.regenMs.toFixed(2) + 'ms  그림 생성 한 프레임 ' + LW.render.fxMs.toFixed(2) + 'ms (최대 ' + LW.render.fxMaxMs.toFixed(2) + ')'
    ];
    const run = LW.game;
    let i;
    for (i = 0; i < run.weapons.length; i++) {
      const weapon = run.weapons[i];
      const row = LW.weaponLevel(weapon);
      let txt = '';
      for (const key in row) txt += ' ' + key + ' ' + (Math.round(row[key] * 100) / 100);
      lines.push('슬롯' + i + ' ' + LW.weaponName(weapon) + ' Lv' + weapon.lv + ' 누적 ' + Math.round(run.dmgBySlot[i]));
      lines.push('  ' + txt);
    }
    const passives = run.passives;
    let ps = '';
    for (i = 0; i < passives.length; i++) ps += ' ' + passives[i].def.code + ':' + passives[i].lv;
    lines.push('패시브' + (ps || ' 없음'));
    const st = LW.player.stats;
    lines.push('피해x' + st.might.toFixed(2) + ' 쿨x' + st.cooldown.toFixed(2) + ' 범위x' + st.area.toFixed(2) + ' 지속x' + st.duration.toFixed(2) + ' 속도x' + st.projSpeed.toFixed(2) + ' +' + st.amount);
    const sk = LW.skill;
    lines.push('스킬 ' + (sk.def ? sk.def.id + ' 쿨다운 ' + sk.cdLeft.toFixed(1) + '/' + sk.def.cd + '초  사용 ' + sk.uses + '  누적 ' + Math.round(run.dmgBySlot[LW.SKILL_SLOT]) + (LW.settings.skillAuto || LW.params.bot ? '  자동' : '') : '없음(noskill)'));
    lines.push('이동x' + LW.player.moveMul.toFixed(2) + ' 불 ' + LW.player.maxHp + ' 재생 ' + LW.player.regen.toFixed(1) + ' 자석 ' + LW.player.magnet + ' 방어 ' + LW.player.armor);
    ctx.font = '10px monospace';
    curFont = '';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    let y = s.t + 70;
    for (i = 0; i < lines.length; i++) {
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(s.l + 4, y - 1, ctx.measureText(lines[i]).width + 6, 12);
      ctx.fillStyle = '#9fffb0';
      ctx.fillText(lines[i], s.l + 7, y);
      y += 13;
    }
  }

  // ===== 일시정지 시트 =====
  // 아래에서 올라오는 시트(가로 화면은 가운데 창). 항목 id는 settings, title, resume이다.
  const L_TITLE = '홈으로 나가기', L_TITLE2 = '정말 나갈까요? 한 번 더';
  const pauseSpec = {
    title: '일시정지', sub: '',
    items: [{ label: '도감', tone: 'accent', pressed: false }, { label: '설정', tone: 'accent', pressed: false }, { label: L_TITLE, tone: 'danger', pressed: false }],
    close: { label: '계속', primary: true, pressed: false }
  };
  const pauseLayout = { x: 0, y: 0, w: 0, h: 0 };
  const pauseSub = { sec: -1, lv: -1, kills: -1, str: '' };
  function layoutPause(view, s) {
    const total = kit.sheetHeight(pauseSpec), hi = kit.H.sheetItem, head = kit.SHEET_HEAD;
    if (view.portrait) { pauseLayout.w = Math.min(view.w - 16, 520); pauseLayout.y = view.h - s.b - 8 - total; }
    else { pauseLayout.w = 420; pauseLayout.y = Math.max(s.t + 8, (view.h - total) / 2); }
    pauseLayout.x = (view.w - pauseLayout.w) / 2; pauseLayout.h = total;
    addBtn('codex', pauseLayout.x, pauseLayout.y + head, pauseLayout.w, hi, '도감', 3);
    addBtn('settings', pauseLayout.x, pauseLayout.y + head + hi, pauseLayout.w, hi, '설정', 3);
    addBtn('title', pauseLayout.x, pauseLayout.y + head + hi * 2, pauseLayout.w, hi, confirmTitle ? L_TITLE2 : L_TITLE, 3);
    addBtn('resume', pauseLayout.x, pauseLayout.y + head + hi * 3 + 8, pauseLayout.w, hi, '계속', 3);
  }
  function drawPaused(ctx, run) {
    const view = LW.view;
    let off = 0;
    const sec = Math.floor(run.time);
    fillDim(ctx, UF.dim);
    if (view.portrait) off = kit.sheetSlide((performance.now() - ui.pausedAt) / 1000) * (view.h - pauseLayout.y);
    if (pauseSub.sec !== sec || pauseSub.lv !== run.level || pauseSub.kills !== run.kills) {
      pauseSub.sec = sec; pauseSub.lv = run.level; pauseSub.kills = run.kills;
      pauseSub.str = LW.fmtTime(sec) + '   Lv ' + run.level + '   처치 ' + run.kills;
    }
    pauseSpec.sub = pauseSub.str;
    pauseSpec.items[2].label = confirmTitle ? L_TITLE2 : L_TITLE;
    pauseSpec.items[0].pressed = nPress > 0 && isPressed('codex');
    pauseSpec.items[1].pressed = nPress > 0 && isPressed('settings');
    pauseSpec.items[2].pressed = nPress > 0 && isPressed('title');
    pauseSpec.close.pressed = nPress > 0 && isPressed('resume');
    // 시트가 아래를 덮는 세로 화면에서는 무기 칸을 시트 머리 바로 위로 옮겨 그린다
    drawSlots(ctx, run, LW.safe.l + 8, view.portrait ? pauseLayout.y + off - 8 - SLOT_SHORT : LW.safe.t + 48);
    kit.drawSheet(ctx, pauseLayout.x, pauseLayout.y + off, pauseLayout.w, pauseSpec);
    // 낀 유물 한 줄: 세로 화면은 무기 칸 위(아래는 시트가 덮는다), 가로 화면은 무기 칸 아래, 시트 왼쪽 빈 곳에 그린다
    if (run.relicLine) {
      if (view.portrait) text(ctx, run.relicLine, LW.safe.l + 8, pauseLayout.y + off - 8 - SLOT_SHORT - 12, 13, UC.muted, 'left', 'normal', view.w - LW.safe.l - LW.safe.r - 16);
      else text(ctx, run.relicLine, LW.safe.l + 8, LW.safe.t + 48 + SLOT_LONG + 14, 13, UC.muted, 'left', 'normal', Math.max(120, pauseLayout.x - LW.safe.l - 24));
    }
    // 기본 맵이 아닐 때만 "길: 그믐 숲" 한 줄(유물 줄이 있으면 그 옆 줄을 비켜 세로는 위로, 가로는 아래로 18 띄운다)
    if (run.map !== LW.MAPS.def) {
      const ml = '길: ' + LW.MAPS[run.map].name, rl2 = run.relicLine ? 18 : 0;
      if (view.portrait) text(ctx, ml, LW.safe.l + 8, pauseLayout.y + off - 8 - SLOT_SHORT - 12 - rl2, 13, UC.bone, 'left', '600', view.w - LW.safe.l - LW.safe.r - 16);
      else text(ctx, ml, LW.safe.l + 8, LW.safe.t + 48 + SLOT_LONG + 14 + rl2, 13, UC.bone, 'left', '600', Math.max(120, pauseLayout.x - LW.safe.l - 24));
    }
    curFont = '';
  }

  // ===== 레벨업 =====
  function dim(ctx, a) {
    const view = LW.view;
    ctx.fillStyle = 'rgba(5,10,14,' + a + ')';
    ctx.fillRect(0, 0, view.w, view.h);
  }

  const tagW = {};
  function tagWidth(str) { return tagW[str] || (tagW[str] = Math.ceil(kit.measure(str, kit.WT.m, 11.5)) + 16); }
  // 꼬리표 문구: 새 항목은 무기와 패시브를 가르고, 레벨 올림은 levelup.js의 문구 그대로
  function cardTag(c) { return c.tag === '새로 얻음' ? (c.type === 'weapon' ? '새 무기' : '새 패시브') : c.tag; }
  // x는 칩의 왼쪽(center면 가운데), cy는 세로 가운데. plain이면 칩 없이 muted 글자만 둔다.
  // mate가 참이면 원래 꼬리표 옆에 금색 "진화 짝" 칩을 붙인다(도감에서 알게 된 조합의 짝일 때, 그리기에서만 계산한다)
  function drawTag(ctx, label, plain, x, cy, center, mate) {
    if (mate) {
      const wA = plain ? Math.ceil(meas(label, '600', 12)) : tagWidth(label), wB = tagWidth('진화 짝'), x0 = center ? x - (wA + 6 + wB) / 2 : x;
      drawTag(ctx, label, plain, x0, cy, false, false);
      kit.drawSurface(ctx, 'tagEvo', x0 + wA + 6, cy - 10, wB, 20, 10, false, false);
      text(ctx, '진화 짝', x0 + wA + 6 + 8, cy, 11.5, UC.gold, 'left', '600');
      return;
    }
    if (plain) { text(ctx, label, x, cy, 12, UC.muted, center ? 'center' : 'left', '600'); return; }
    const w = tagWidth(label), x0 = center ? x - w / 2 : x;
    kit.drawSurface(ctx, 'tag', x0, cy - 10, w, 20, 10, false, false);
    text(ctx, label, x0 + 8, cy, 11.5, UC.bone, 'left', '600');
  }

  // 새 무기 카드의 설명줄. 무기 데이터(weapons.js)에 설명 글이 없어서 여기에 둔다(levelup.js는 "레벨 1"만 준다).
  const WEAPON_DESC = {
    ember: '가장 가까운 적에게 불씨를 쏜다', orbit: '등불이 몸 둘레를 돌며 적을 벤다', halo: '몸 둘레의 빛 고리가 적을 지진다',
    scythe: '서리 낫을 좌우로 번갈아 휘둘러 호를 그리며 벤다', bell: '시야 안의 적에게 번개를 내린다', disc: '튕기며 적을 꿰뚫는 원반을 던진다',
    flask: '병을 던져 독 장판을 만든다', seed: '발밑에 씨앗을 심어 터뜨린다'
  };
  function cardDesc(c) { return c.type === 'weapon' && c.tag === '새로 얻음' && WEAPON_DESC[c.id] ? WEAPON_DESC[c.id] : c.desc; }

  function drawCard(ctx, b, c, i, csc) {
    const levelup = LW.levelup, port = LW.view.portrait, label = cardTag(c), plain = c.tag.indexOf('Lv') === 0, desc = cardDesc(c);
    const kind = c.type === 'weapon' ? 'weapon' : 'passive', mate = cardEvoMate(c);
    if (csc < 1) {
      const mx = b.x + b.w / 2, my = b.y + b.h / 2;
      ctx.save();
      ctx.translate(mx, my); ctx.scale(csc, csc); ctx.translate(-mx, -my);
    }
    kit.drawSurface(ctx, 'card', b.x, b.y, b.w, b.h, kit.R.md, nPress > 0 && isPressed(b.id), false);
    if (kbMode && i === levelup.focus) kit.drawFocus(ctx, b.x, b.y, b.w, b.h, kit.R.md);
    if (port) {
      const tx = b.x + 84;
      kit.itemIcon(ctx, c.id, kind, b.x + 42, b.y + b.h / 2, 56);
      text(ctx, c.name, tx, b.y + b.h * 0.25, 17, UC.text, 'left', '600', b.w - 84 - 32);
      drawTag(ctx, label, plain, tx, b.y + b.h * 0.5, false, mate);
      text(ctx, desc, tx, b.y + b.h * 0.77, 13, UC.muted, 'left', 'normal', b.w - 84 - 14);
    } else {
      const cx = b.x + b.w / 2;
      kit.itemIcon(ctx, c.id, kind, cx, b.y + 42, 56);
      text(ctx, c.name, cx, b.y + 96, 17, UC.text, 'center', '600', b.w - 40);
      drawTag(ctx, label, plain, cx, b.y + 118, true, mate);
      text(ctx, desc, cx, b.y + 139, 13, UC.muted, 'center', 'normal', b.w - 20);
    }
    text(ctx, LW.numStr[i + 1], b.x + b.w - 12, b.y + 16, 12, UC.faint, 'right', 'normal');
    if (csc < 1) { ctx.restore(); curFont = ''; }
  }

  function drawCards(ctx) {
    const levelup = LW.levelup, n = levelup.n, view = LW.view, now = performance.now(), rfx = LW.settings.reduceFx;
    fillDim(ctx, K_DIM70);
    let titleY = btns[0] ? btns[0].y - 44 : view.h * 0.2;
    if (titleY < LW.safe.t + 30) titleY = LW.safe.t + 30;
    // 제목 뒤에서 천천히 도는 빛살(강한 효과 줄이기에서는 돌지 않는다)
    const fan = Math.min(view.w + 80, 380);
    ctx.globalCompositeOperation = 'lighter';
    LW.render.drawArt(ctx, 'ray_fan', 0, view.w / 2, titleY, fan, fan, rfx ? 0 : now / 1000 * 0.22, 0.55);
    ctx.globalCompositeOperation = 'source-over';
    text(ctx, '레벨 업!', view.w / 2, titleY, 30, UC.gold, 'center', '800');
    // 카드는 0.12초 동안 0.9배에서 1배로 커진다(강한 효과 줄이기에서는 바로 1배)
    const csc = rfx ? 1 : 0.9 + 0.1 * Math.min(1, (now - levelup.openedAt) / 120);
    for (let i = 0; i < n && i < nBtn; i++) drawCard(ctx, btns[i], levelup.cands[i], i, csc);
    if (nBtn > n && btns[n].id === 'reroll') {
      const rb = btns[n], rh = Math.min(48, rb.h);
      if (levelup.rerollsLeft !== rrN) { rrN = levelup.rerollsLeft; rrLabel = '다시 뽑기 (' + rrN + ')'; }
      kit.button(ctx, 'glass', rb.x, rb.y + (rb.h - rh) / 2, rb.w, rh, rrLabel, { icon: 'restart', pressed: nPress > 0 && isPressed('reroll') });
      curFont = '';
    }
  }
  let rrN = -1, rrLabel = '';

  // ===== 상자 =====
  // 보상 창: 가운데 창에 결과 목록과 확인 버튼. 화면 어디를 눌러도(chest_ok) 닫힌다.
  const EVO_IDS = {};
  for (let ei = 0; ei < LW.EVOLUTIONS.length; ei++) EVO_IDS[LW.EVOLUTIONS[ei].id] = true;
  function chestKind(r) {
    if (r.evo || EVO_IDS[r.id]) return 'evo';
    return LW.PASSIVE_BY_ID[r.id] || r.id === 'oil' ? 'passive' : 'weapon';
  }
  function drawChest(ctx) {
    const ch = LW.chest, view = LW.view, s = LW.safe, res = ch.results, n = ch.n;
    fillDim(ctx, K_DIM70);
    const rowH = 52, head = 56, cw = Math.min(view.w - 32, 400), bh = 48;
    const h = head + n * rowH + 12 + bh + 16, x = (view.w - cw) / 2;
    let y = view.h / 2 - h / 2;
    if (y < s.t + 64) y = s.t + 64;
    const now = performance.now(), et = (now - ch.openedAt) / 1000, renderState = LW.render, ccy = y - 22;
    let i;
    // 창 위쪽 상자 그림 뒤에서 도는 빛살(일반 금색, 보스 보라). 창이 위에 그려져 아래쪽 절반은 가려진다
    ctx.globalCompositeOperation = 'lighter';
    const fan = Math.min(view.w + 60, 340);
    renderState.drawArt(ctx, 'ray_fan', ch.boss ? 1 : 0, view.w / 2, ccy, fan, fan, LW.settings.reduceFx ? 0 : now / 1000 * 0.3, 0.7);
    ctx.globalCompositeOperation = 'source-over';
    kit.drawSurface(ctx, ch.boss ? 'chestBoss' : 'chest', x, y, cw, h, kit.R.lg, false, false);
    // 상자 그림과 반짝임 12개(인덱스와 시간으로 위치를 계산, 풀 없음)
    const csz = Math.min(1, et / 0.2 + 0.4);
    renderState.drawArt(ctx, 'chest', ch.boss ? 1 : 0, view.w / 2, ccy + 6, 28 * 2.3 * csz, 24 * 2.3 * csz, 0, 1);
    ctx.globalCompositeOperation = 'lighter';
    for (i = 0; i < 12; i++) {
      const sa = i * TAU / 12 + et * 0.6, sr = 52 + 26 * Math.sin(et * 2.3 + i * 1.7), ss = 9 + 6 * Math.sin(et * 5 + i * 2.1);
      renderState.drawArt(ctx, 'star', ch.boss ? (i & 1 ? 1 : 2) : (i & 1), view.w / 2 + Math.cos(sa) * sr * 1.5, ccy + 6 + Math.sin(sa) * sr * 0.7, ss, ss, et * 1.5 + i, 0.85);
    }
    ctx.globalCompositeOperation = 'source-over';
    text(ctx, ch.boss ? '보스 상자' : '상자', view.w / 2, y + 30, 22, ch.boss ? '#e6c8ff' : UC.goldSoft, 'center', '800');
    ctx.fillStyle = UC.line;
    ctx.fillRect(x, y + head - 1, cw, 1);
    for (i = 0; i < n; i++) {
      const r = res[i], ry = y + head + i * rowH + rowH / 2;
      if (i > 0) { ctx.fillStyle = UC.line; ctx.fillRect(x + 16, ry - rowH / 2, cw - 32, 1); }
      kit.itemIcon(ctx, r.id, chestKind(r), x + 34, ry, 36);
      text(ctx, r.text, x + 64, ry, 16, r.evo ? UC.gold : UC.text, 'left', r.evo ? '600' : 'normal', cw - 80);
      // 진화 줄: 금빛 띠가 한 번 지나간다
      const bs = (et - 0.25 - i * 0.15) / 0.7;
      if (r.evo && bs > 0 && bs < 1) {
        ctx.save();
        ctx.beginPath(); ctx.rect(x + 4, ry - rowH / 2 + 2, cw - 8, rowH - 4); ctx.clip();
        ctx.globalCompositeOperation = 'lighter';
        renderState.drawArt(ctx, 'streak', 1, x - 90 + bs * (cw + 180), ry, 200, rowH * 0.9, 0, 0.85);
        ctx.restore();
        curFont = '';
      }
    }
    kit.button(ctx, 'glass', view.w / 2 - 70, y + h - 16 - bh, 140, bh, '확인', { pressed: nPress > 0 && isPressed('chest_ok') });
    curFont = '';
  }

  function drawOwlBig(ctx, cx, cy, size, flame, blink, bob) {
    LW.drawOwl(ctx, cx, cy, size / 30, { facing: 0, bob: bob, flame: flame, blink: blink });
  }

  // ===== 메뉴 공통: 배경, 아래 탭 바 =====
  // 탭 목록은 배열 하나다. on이 꺼진 탭은 그리지 않고, acct가 참인 탭은 계정 기능이 켜진 환경에서만 보인다.
  const TABS = [
    { id: 'tab_home', st: STATE.TITLE, icon: 'home', label: '홈', on: true, acct: false },
    { id: 'select', st: STATE.SELECT, icon: 'owl', label: '등불지기', on: true, acct: false },
    { id: 'growth', st: STATE.GROWTH, icon: 'growth', label: '성장', on: true, acct: false },
    { id: 'codex', st: STATE.CODEX, icon: 'book', label: '도감', on: true, acct: false },
    { id: 'ranking', st: STATE.RANKING, icon: 'rank', label: '순위', on: true, acct: true }
  ];
  const tabOn = [null, null, null, null, null];
  let nTab = 0;
  const tabCell = [{ x: 0, y: 0, w: 0, h: 0 }, { x: 0, y: 0, w: 0, h: 0 }, { x: 0, y: 0, w: 0, h: 0 }, { x: 0, y: 0, w: 0, h: 0 }, { x: 0, y: 0, w: 0, h: 0 }];
  // 탭 화면이 쓸 수 있는 영역: x0, x1은 좌우, top, bottom은 위(안전 영역 아래)와 탭 바 위. bar는 탭 바의 두께.
  const menuLayout = { x0: 0, x1: 0, top: 0, bottom: 0, w: 0, cx: 0, bar: 0 };

  // 세로 화면은 아래 탭 바(56 + 안전 영역), 가로 화면은 왼쪽 세로 줄(폭 72 + 안전 영역)이다
  function layoutMenu() {
    const view = LW.view, s = LW.safe;
    let i, t, c, bh, cw, th, y0;
    nTab = 0;
    for (i = 0; i < TABS.length; i++) {
      t = TABS[i];
      if (t.on && (!t.acct || LW.account.enabled)) tabOn[nTab++] = t;
    }
    if (view.portrait) {
      bh = 56 + s.b;
      menuLayout.x0 = s.l; menuLayout.x1 = view.w - s.r; menuLayout.top = s.t; menuLayout.bottom = view.h - bh; menuLayout.bar = bh;
      for (i = 0; i < nTab; i++) { c = tabCell[i]; c.x = view.w * i / nTab; c.w = view.w / nTab; c.y = view.h - bh; c.h = bh; }
    } else {
      cw = 72 + s.l;
      menuLayout.x0 = cw; menuLayout.x1 = view.w - s.r; menuLayout.top = s.t; menuLayout.bottom = view.h - s.b; menuLayout.bar = cw;
      th = Math.min(72, (view.h - s.t - s.b) / nTab);
      y0 = s.t + (view.h - s.t - s.b - th * nTab) / 2;
      for (i = 0; i < nTab; i++) { c = tabCell[i]; c.x = 0; c.w = cw; c.y = y0 + th * i; c.h = th; }
    }
    menuLayout.w = menuLayout.x1 - menuLayout.x0; menuLayout.cx = (menuLayout.x0 + menuLayout.x1) / 2;
    for (i = 0; i < nTab; i++) { c = tabCell[i]; addBtn(tabOn[i].id, c.x, c.y, c.w, c.h, '', 10); }
  }

  function drawTabBar(ctx, run) {
    const view = LW.view, s = LW.safe;
    let i, c, t, col, cx, cy;
    refreshGrow();
    ctx.fillStyle = UF.tabbar;
    if (view.portrait) {
      ctx.fillRect(0, view.h - menuLayout.bar, view.w, menuLayout.bar);
      ctx.fillStyle = UC.line; ctx.fillRect(0, view.h - menuLayout.bar, view.w, 1);
    } else {
      ctx.fillRect(0, 0, menuLayout.bar, view.h);
      ctx.fillStyle = UC.line; ctx.fillRect(menuLayout.bar - 1, 0, 1, view.h);
    }
    for (i = 0; i < nTab; i++) {
      c = tabCell[i]; t = tabOn[i];
      if (nPress > 0 && isPressed(t.id)) { ctx.fillStyle = UF.press; ctx.fillRect(c.x, c.y, c.w, c.h); }
      col = t.st === run.state ? UC.accent : UC.faint;
      cx = view.portrait ? c.x + c.w / 2 : s.l + 36;
      cy = view.portrait ? c.y + 20 : c.y + c.h / 2 - 9;
      kit.icon(ctx, t.icon, cx, cy, 24, col);
      // 성장 탭의 점: 살 수 있는 강화나 남은 깃털이 있을 때(첫 판을 마치기 전에는 켜지 않는다)
      if (t.id === 'growth' && (growthInfo.dot || relicDot()) && t.st !== run.state) { ctx.beginPath(); ctx.arc(cx + 13, cy - 11, 4, 0, TAU); ctx.fillStyle = UC.accent; ctx.fill(); }
      // 도감 탭의 점: 새로 열렸고 아직 안 본 항목이 있을 때(첫 판을 마치기 전에는 켜지 않는다)
      if (t.id === 'codex' && t.st !== run.state && cxDot()) { ctx.beginPath(); ctx.arc(cx + 13, cy - 11, 4, 0, TAU); ctx.fillStyle = UC.accent; ctx.fill(); }
      text(ctx, t.label, cx, cy + 22, 12, col, 'center', '600');
    }
  }

  // 메뉴 배경: 바닥 무늬와 어두운 막
  function drawMenuBg(ctx) {
    const view = LW.view;
    ctx.fillStyle = LW.render.bgPat;
    ctx.fillRect(0, 0, view.w, view.h);
    ctx.fillStyle = UF.dim;
    ctx.fillRect(0, 0, view.w, view.h);
    // 위쪽 진홍 빛과 상태 표시줄 칸의 진한 막은 그리지 않는다. 제목과 탭 뒤가 붉게 번지고 경계가 생겨 뿌옇게 보였다(1.5.1 아이폰).
  }

  // 글자 폭은 한 번만 잰다
  const mwMemo = {};
  function meas(str, wt, size) {
    const k = wt + size + str;
    return mwMemo[k] || (mwMemo[k] = kit.measure(str, wt, size));
  }

  // 기록 카드(홈과 결과가 같이 쓴다): 폭을 3칸으로 나누고 값 20, 이름 12. best[i]가 참이면 값이 금색이고 이름 옆에 "최고" 칩이 붙는다.
  function drawStatCard(ctx, x, y, w, vals, names, best) {
    const cw = w / 3;
    let i, cx, tw, sx;
    kit.drawSurface(ctx, 'surface', x, y, w, 68, kit.R.md, false, false);
    ctx.fillStyle = UC.line;
    ctx.fillRect(x + cw, y + 14, 1, 40);
    ctx.fillRect(x + cw * 2, y + 14, 1, 40);
    for (i = 0; i < 3; i++) {
      cx = x + cw * i + cw / 2;
      text(ctx, vals[i], cx, y + 27, 20, best && best[i] ? UC.gold : UC.text, 'center', '600', cw - 12);
      if (best && best[i]) {
        tw = meas(names[i], '400', 12);
        sx = cx - (tw + 6 + 34) / 2;
        text(ctx, names[i], sx, y + 52, 12, UC.muted, 'left', 'normal');
        kit.drawSurface(ctx, 'tagEvo', sx + tw + 6, y + 43, 34, 18, 9, false, false);
        text(ctx, '최고', sx + tw + 6 + 17, y + 52, 11.5, UC.gold, 'center', '600');
      } else text(ctx, names[i], cx, y + 52, 12, UC.muted, 'center', 'normal');
    }
  }

  // 메뉴 버튼은 kit.button이 글꼴을 직접 바꾸므로 부른 뒤 글꼴 기억을 지운다
  function mbtn(ctx, kind, x, y, w, h, label, id, icon) {
    kit.button(ctx, kind, x, y, w, h, label, { icon: icon, pressed: nPress > 0 && isPressed(id) });
    curFont = '';
  }

  // ===== 홈(TITLE) =====
  // 불꽃 크기는 0.1초마다 목표값(+-6%)을 새로 고르고 보간한다. 눈은 3~5초마다 0.12초 감는다.
  const titleFlame = { flame: 1, target: 1, nextT: 0, lastT: 0, blinkAt: -1 };
  const VERSION_STR = 'v' + LW.VERSION;
  let COARSE = false;                      // 터치 기기면 키보드 안내를 숨긴다(기기 구분이 맞는지는 실기기 확인 필요)
  try { COARSE = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches); } catch (e) { /* 무시 */ }
  const HINT = COARSE ? '화면을 누르고 끌어 이동' : 'WASD 또는 방향키로 이동, Enter로 시작';
  const homeLayout = { startH: 56, cx: 0, ox: 0, oy: 0, size: 0, titleY: 0, subY: 0, cardX: 0, cardY: 0, cardW: 0, hintX: 0, hintY: 0, verX: 0, verY: 0,
    rowY: 0, hasRow: false, canInst: false, inst: false, instY: 0, topY: 0, lbl: '', lblW: 0, rowStr: '', rowFor: '', pure: false, row: false, relEq: null, relStr: '', pureY: 0, diff: '', diffY: 0, chipX: 0,
    daily: false, dailyY: 0, dsFor: null, dsName: '', dsNameW: 0, dsChip: false, dsChipStr: '', map: false, mapY: 0, mapH: 44 };

  // 홈의 맵 줄(DESIGN-170-MAPS.md 5장): 기본 맵 말고 열린 맵이 있을 때만 시작 버튼 아래에 생긴다. 열리기 전에는 줄이 없어 홈 화면은 예전과 같다.
  // 탭하면 길 고르기 팝업이 열린다. 아직 본 적 없는 새 맵이 있으면 점을 보인다. 문구는 값이 바뀔 때만 다시 만든다.
  const mapRow = { wins: -1, cur: '', seen: null, open: 0, dot: false, str: '' };
  function mapState() {
    const wins = LW.maps.wins(), cur = LW.maps.chosen(), seen = LW.settings.mapSeen || '';
    if (mapRow.wins === wins && mapRow.cur === cur && mapRow.seen === seen) return;
    mapRow.wins = wins; mapRow.cur = cur; mapRow.seen = seen;
    const MAPS = LW.MAPS;
    let open = 0, dot = false, i, id;
    for (i = 0; i < MAPS.order.length; i++) {
      id = MAPS.order[i];
      if (!LW.maps.unlocked(id, wins)) continue;
      open++;
      if (id !== MAPS.def && !hasId(seen, id)) dot = true;
    }
    mapRow.open = open; mapRow.dot = dot;
    mapRow.str = '길: ' + MAPS[cur].name;
  }
  // ===== 길 고르기 팝업 =====
  // 홈의 맵 줄을 누르면 홈 위에 뜬다. 맵마다 카드 한 장(위쪽 그림: 그 맵의 바닥 무늬와 문장, 아래: 이름, 설명, 기록)이고, 잠긴 맵도 회색으로 보인다.
  // 열려 있는 동안에는 이 팝업의 버튼만 있어 홈 버튼이 반응하지 않는다. 판 중에는 열 수 없다(홈에서만 act('map')이 부른다).
  // 열: 가로 화면은 맵 수(최대 4), 세로 화면은 2장까지 한 줄, 3장부터 두 줄. 높이가 모자라면 그림 높이를 줄인다(최소 48).
  const MP_IDS = ['mp0', 'mp1', 'mp2', 'mp3', 'mp4', 'mp5'], MP_DESC = ['mpd0', 'mpd1', 'mpd2', 'mpd3', 'mpd4', 'mpd5'], MP_NEED = ['mpn0', 'mpn1', 'mpn2', 'mpn3', 'mpn4', 'mpn5'];
  const mapPop = { open: false, at: 0, focus: 0, n: 0, x: 0, y: 0, w: 0, h: 0, cardW: 0, cardH: 0, illH: 0, lines: 1, closeX: 0, closeY: 0, closeS: 44,
    cx: [0, 0, 0, 0, 0, 0], cy: [0, 0, 0, 0, 0, 0], lock: [false, false, false, false, false, false],
    rec: ['', '', '', '', '', ''], text: ['', '', '', '', '', ''] };
  ui.mapPopOpen = function () { return mapPop.open; };

  function koTime(sec) {
    const m = Math.floor(sec / 60), r = Math.floor(sec % 60);
    return m > 0 ? m + '분' + (r ? ' ' + r + '초' : '') : r + '초';
  }
  // 맵 기록 한 줄. 기본 맵은 기기의 기본 기록(승리 수에서 다른 맵의 승리를 뺀다), 다른 맵은 맵별 기록(LW.mapRecOf)이다.
  function mapRecStr(id) {
    const MAPS = LW.MAPS;
    let t, w, i;
    if (id === MAPS.def) {
      t = LW.records.bestTime; w = LW.records.wins;
      for (i = 0; i < MAPS.order.length; i++) if (MAPS.order[i] !== id) w -= LW.mapRecOf(MAPS.order[i]).wins;
    } else { const m = LW.mapRecOf(id); t = m.bestTime; w = m.wins; }
    if (!(t > 0) && !(w > 0)) return '아직 기록 없음';
    return (t > 0 ? '최고 ' + koTime(t) : '') + (w > 0 ? (t > 0 ? ', ' : '') + '완주 ' + w + '회' : '');
  }

  // force가 참이면 맵 줄이 없어도 연다(자동 검사 스냅샷 전용)
  ui.openMapPop = function (force) {
    const MAPS = LW.MAPS, wins = LW.maps.wins(), P = mapPop;
    let i, id, seen = '';
    if (LW.game.state !== STATE.TITLE || (!force && mapRow.open < 2)) return;
    P.n = Math.min(MAPS.order.length, MP_IDS.length);
    for (i = 0; i < P.n; i++) {
      id = MAPS.order[i];
      P.lock[i] = !LW.maps.unlocked(id, wins);
      P.rec[i] = P.lock[i] ? '' : mapRecStr(id);
      P.text[i] = P.lock[i] ? '새벽을 ' + MAPS[id].unlock.wins + '번 맞이하면 열려요' : MAPS[id].desc;
      if (!P.lock[i]) seen += (seen ? ',' : '') + id;
    }
    P.focus = Math.max(0, MAPS.order.indexOf(LW.maps.chosen()));
    // 열린 맵은 팝업에서 본 것으로 친다(홈 줄의 새 맵 점이 꺼진다)
    if (!force && LW.settings.mapSeen !== seen) { LW.settings.mapSeen = seen; LW.saveSettings(); }
    P.open = true; P.at = performance.now();
    ui.clearPress();
  };
  // 열린 맵을 고른다. 고른 맵은 설정에 저장하고(이 기기에만) 홈 배경을 바로 그 맵으로 바꾸고 팝업을 닫는다. 잠긴 맵은 아무 일도 없다.
  function pickMap(i) {
    const id = LW.MAPS.order[i];
    if (!id || i >= mapPop.n || mapPop.lock[i]) return;
    LW.settings.map = id;
    LW.saveSettings();
    LW.render.setMap(id);
    mapPop.open = false;
  }
  function actMapPop(id) {
    if (id === 'mp_bg' || id === 'mp_close' || id === 'back') { mapPop.open = false; return; }
    pickMap(MP_IDS.indexOf(id));
  }
  function keyMapPop(code) {
    const P = mapPop;
    if (code === 'Escape' || code === 'Backspace') P.open = false;
    else if (code === 'ArrowLeft' || code === 'ArrowUp') P.focus = (P.focus + P.n - 1) % P.n;
    else if (code === 'ArrowRight' || code === 'ArrowDown') P.focus = (P.focus + 1) % P.n;
    else if (code === 'Enter' || code === 'Space') pickMap(P.focus);
  }

  function layoutMapPop(MIN) {
    const view = LW.view, s = LW.safe, P = mapPop, n = P.n, portrait = view.portrait;
    const availW = view.w - s.l - s.r, availH = view.h - s.t - s.b, padX = 16, gap = 12, hdr = 56;
    const cols = portrait ? (n <= 2 ? 1 : 2) : Math.min(n, 4), rows = Math.ceil(n / cols);
    const pw = Math.min(availW - 24, portrait ? 440 : Math.min(860, 32 + cols * 300 + (cols - 1) * gap));
    const cw = (pw - padX * 2 - gap * (cols - 1)) / cols, tw = cw - 32;
    let lines = 1, i, l, illH;
    for (i = 0; i < n; i++) {
      l = wrap(P.lock[i] ? MP_NEED[i] : MP_DESC[i], P.text[i], 13, tw).length;
      if (l > lines) lines = l;
    }
    lines = Math.min(lines, 4);
    const bodyH = 78 + lines * 18;
    illH = Math.round(Math.min(110, cw * 0.42));
    const total = hdr + 12 + rows * (illH + bodyH) + (rows - 1) * gap + 16, maxH = availH - 24;
    if (total > maxH) illH = Math.max(48, illH - Math.ceil((total - maxH) / rows));
    const ch = illH + bodyH;
    const ph = hdr + 12 + rows * ch + (rows - 1) * gap + 16;
    P.w = pw; P.h = ph; P.x = s.l + (availW - pw) / 2; P.y = Math.max(s.t + 4, s.t + (availH - ph) / 2);
    P.cardW = cw; P.cardH = ch; P.illH = illH; P.lines = lines;
    addBtn('mp_bg', 0, 0, view.w, view.h, '', 5);
    addBtn('mp_panel', P.x, P.y, pw, ph, '', 5);
    for (i = 0; i < n; i++) {
      P.cx[i] = P.x + padX + (i % cols) * (cw + gap);
      P.cy[i] = P.y + hdr + 12 + ((i / cols) | 0) * (ch + gap);
      addBtn(MP_IDS[i], P.cx[i], P.cy[i], cw, ch, '', 4);
    }
    P.closeS = Math.max(MIN, 44);
    P.closeX = P.x + pw - 8 - P.closeS; P.closeY = P.y + (hdr - P.closeS) / 2;
    addBtn('mp_close', P.closeX, P.closeY, P.closeS, P.closeS, '', 11);
  }

  // 카드 위쪽 그림: 맵 바닥 무늬(render.js paintBgTile) 위에 가운데 옅은 빛을 깔고 가장자리를 어둡게 한다. 맵과 크기마다 한 번만 만든다.
  let mpPrev = {}, mpPrevK = 0;
  function mapPreview(id, w, h) {
    const k = LW.render.ppu, key = id + '|' + Math.round(w) + '|' + Math.round(h);
    if (mpPrevK !== k) { mpPrev = {}; mpPrevK = k; }
    let c = mpPrev[key];
    if (c) return c;
    kit.markBuild();
    const Z = 1.25, tp = Math.round(128 * Z * k);
    const tile = document.createElement('canvas');
    tile.width = tile.height = tp;
    const tx = tile.getContext('2d');
    tx.scale(tp / 128, tp / 128);
    LW.render.paintBgTile(tx, 128, LW.MAPS[id].bg);
    c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w * k)); c.height = Math.max(1, Math.ceil(h * k));
    const cx = c.getContext('2d');
    let ix, iy, g;
    for (iy = 0; iy < c.height; iy += tp) for (ix = 0; ix < c.width; ix += tp) cx.drawImage(tile, ix, iy);
    g = cx.createRadialGradient(c.width / 2, c.height / 2, 0, c.width / 2, c.height / 2, c.width * 0.3);
    g.addColorStop(0, 'rgba(255,233,168,0.12)'); g.addColorStop(1, 'rgba(255,233,168,0)');
    cx.fillStyle = g; cx.fillRect(0, 0, c.width, c.height);
    g = cx.createRadialGradient(c.width / 2, c.height / 2, c.height * 0.5, c.width / 2, c.height / 2, c.width * 0.62);
    g.addColorStop(0, 'rgba(12,8,9,0)'); g.addColorStop(1, 'rgba(12,8,9,0.55)');
    cx.fillStyle = g; cx.fillRect(0, 0, c.width, c.height);
    mpPrev[key] = c;
    return c;
  }

  function drawMapPop(ctx) {
    const P = mapPop, MAPS = LW.MAPS, cur = LW.maps.chosen(), n = P.n;
    const t = (performance.now() - P.at) / 1000, a = kit.reduceFx() || t >= kit.M.pop ? 1 : Math.max(0, t / kit.M.pop);
    const cw = P.cardW, ch = P.cardH, ih = P.illH, es = Math.min(64, ih - 14), R = kit.R;
    let i, j, x, y, id, lock, sel, li;
    curFont = '';
    if (a < 1) ctx.globalAlpha = a;
    fillDim(ctx, UF.dim);
    kit.drawSurface(ctx, 'sheet', P.x, P.y, P.w, P.h, R.lg, false, false);
    text(ctx, '길 고르기', P.x + 20, P.y + 28, 17, UC.text, 'left', '800');
    kit.drawSurface(ctx, 'roundFlat', P.closeX + (P.closeS - 40) / 2, P.closeY + (P.closeS - 40) / 2, 40, 40, 20, nPress > 0 && isPressed('mp_close'), false);
    kit.icon(ctx, 'close', P.closeX + P.closeS / 2, P.closeY + P.closeS / 2, 20, UC.text);
    ctx.fillStyle = UC.line; ctx.fillRect(P.x, P.y + 55, P.w, 1);
    for (i = 0; i < n; i++) {
      id = MAPS.order[i]; x = P.cx[i]; y = P.cy[i]; lock = P.lock[i]; sel = !lock && id === cur;
      kit.drawSurface(ctx, sel ? 'cardSel' : 'card', x, y, cw, ch, R.md, !lock && nPress > 0 && isPressed(MP_IDS[i]), false);
      // 그림 칸: 카드 모서리로 자른다
      ctx.save();
      rrect(ctx, x + 1, y + 1, cw - 2, ch - 2, R.md - 1);
      ctx.clip();
      ctx.drawImage(mapPreview(id, cw, ih), x, y, cw, ih);
      if (lock) { ctx.fillStyle = 'rgba(12,8,9,0.62)'; ctx.fillRect(x, y, cw, ih); }
      ctx.restore();
      if (lock) ctx.globalAlpha = 0.4 * a;      // 잠긴 맵의 문장은 어둡게 흐려 보인다
      kit.entryIcon(ctx, 'fx', id, x + cw / 2, y + ih / 2, es, false);
      if (lock) ctx.globalAlpha = a;
      ctx.fillStyle = UC.line; ctx.fillRect(x + 1, y + ih, cw - 2, 1);
      // 오른쪽 위 칩: 고른 맵은 체크, 잠긴 맵은 자물쇠
      if (sel || lock) {
        ctx.fillStyle = sel ? UC.accent : 'rgba(12,8,9,0.72)';
        ctx.beginPath(); ctx.arc(x + cw - 20, y + 20, 13, 0, TAU); ctx.fill();
        kit.icon(ctx, sel ? 'check' : 'lock', x + cw - 20, y + 20, 16, sel ? UC.white : UC.muted);
      }
      // 이름, 설명(잠긴 맵은 여는 조건), 기록
      text(ctx, MAPS[id].name, x + 16, y + ih + 25, 17, lock ? UC.muted : UC.text, 'left', '800', cw - 32);
      li = wrap(lock ? MP_NEED[i] : MP_DESC[i], P.text[i], 13, cw - 32);
      for (j = 0; j < li.length && j < P.lines; j++) text(ctx, li[j], x + 16, y + ih + 51 + j * 18, 13, lock ? UC.goldSoft : UC.muted, 'left', 'normal');
      if (!lock) text(ctx, P.rec[i], x + 16, y + ch - 22, 12, UC.bone, 'left', '600', cw - 32);
      if (kbMode && P.focus === i) kit.drawFocus(ctx, x, y, cw, ch, R.md);
    }
    if (a < 1) ctx.globalAlpha = 1;
    curFont = '';
  }

  // 홈 대표 그림(img/hero.jpg, tools/render-appicons.js 가 만든다). 한 번만 불러오고, 불러오기 전이나 실패하면 만화 올빼미를 그린다.
  // 그림은 검정 바탕에 가장자리가 지워져 있어 screen 으로 얹으면 배경에 녹는다. 보이는 부분은 그림 정사각형의 위 12%에서 아래 87.5%까지다.
  const HERO_TOP = 0.12, HERO_BOT = 0.875, HERO_SPAN = HERO_BOT - HERO_TOP;
  const hero = { img: null, ok: false, cv: null, px: 0 };
  try {
    hero.img = new Image();
    hero.img.onload = function () { hero.ok = true; };
    hero.img.src = 'img/hero.jpg';
  } catch (e) { hero.img = null; }
  // 화면 크기가 바뀔 때만 목표 픽셀 크기로 한 번 줄여 둔다(큰 그림을 매 프레임 줄이면 판화 선이 깨진다).
  function heroFit(D) {
    const px = Math.max(1, Math.round(D * LW.view.scale * LW.view.dprUsed));
    if (hero.px === px) return;
    hero.px = px;
    if (!hero.cv) hero.cv = document.createElement('canvas');
    hero.cv.width = px; hero.cv.height = px;
    const hx = hero.cv.getContext('2d');
    hx.imageSmoothingEnabled = true; hx.imageSmoothingQuality = 'high';
    const step = hero.img.width;
    if (step > px * 2) {
      // 한 번에 3배 넘게 줄이면 거칠어지므로 절반씩 줄여 간다
      let a = document.createElement('canvas'), cur = step;
      a.width = a.height = cur; const ax = a.getContext('2d'); ax.drawImage(hero.img, 0, 0);
      while (cur / 2 > px) {
        const half = Math.ceil(cur / 2), b = document.createElement('canvas');
        b.width = b.height = half; const bx = b.getContext('2d');
        bx.imageSmoothingEnabled = true; bx.imageSmoothingQuality = 'high';
        bx.drawImage(a, 0, 0, half, half);
        a = b; cur = half;
      }
      hx.drawImage(a, 0, 0, px, px);
    } else hx.drawImage(hero.img, 0, 0, px, px);
  }

  function layoutHome(MIN) {
    const view = LW.view, s = LW.safe, account = LW.account, portrait = view.portrait, h44 = Math.max(MIN, 44);
    let yb, startY;
    layoutMenu();
    // 위 줄: 왼쪽 계정(서버 기능이 켜진 환경에서만), 오른쪽 설정. 그림은 40, 터치 영역은 44 이상.
    // 다이나믹 아일랜드, 상태 표시줄과 붙어 보이지 않게 안전 영역 아래로 20 띄운다
    homeLayout.topY = s.t + 20;
    if (account.enabled) {
      const nk = account.nickname;
      if (nk !== lastNick) { lastNick = nk; acctLabel = nk.length > 7 ? nk.slice(0, 7) + '…' : nk; }
      const lbl = account.loggedIn && acctLabel ? acctLabel : '로그인';
      if (homeLayout.lbl !== lbl) { homeLayout.lbl = lbl; homeLayout.lblW = Math.ceil(kit.measure(lbl, '600', 13)); }
      addBtn('account', menuLayout.x0 + 14, homeLayout.topY + 22 - h44 / 2, 40 + 8 + homeLayout.lblW + 12, h44, lbl, 11);
    }
    addBtn('settings', menuLayout.x1 - 16 - 20 - h44 / 2, homeLayout.topY + 22 - h44 / 2, h44, h44, '', 11);
    // 재화 칩(폭 96)은 설정 버튼 왼쪽, 두 터치 영역 사이는 8 이상 띄운다. 누르면 성장 화면으로 간다.
    homeLayout.chipX = menuLayout.x1 - 16 - 20 - h44 / 2 - 8 - 96;
    addBtn('growth', homeLayout.chipX, homeLayout.topY + 22 - h44 / 2, 96, h44, '', 11);

    const canInst = LW.pwa.canInstall(), inst = canInst || LW.pwa.showIosHint();
    const colW = Math.min(portrait ? menuLayout.w - 40 : menuLayout.w * 0.46, 400);
    homeLayout.cx = portrait ? menuLayout.cx : menuLayout.x0 + menuLayout.w * 0.7;
    homeLayout.cardW = colW; homeLayout.cardX = homeLayout.cx - colW / 2;
    homeLayout.pure = !!LW.settings.pure;
    // 맨몸 줄 자리를 같이 쓴다: 맨몸이면 맨몸 문구, 아니고 낀 유물이 있으면 유물 문구(둘은 함께 나오지 않아 높이가 늘지 않는다)
    relicState();
    if (homeLayout.relEq !== rl.eq) { homeLayout.relEq = rl.eq; homeLayout.relStr = rl.eq.length ? '유물: ' + RLD.BY_ID[rl.eq[0]].name + (rl.eq.length > 1 ? ', ' + RLD.BY_ID[rl.eq[1]].name : '') : ''; }
    homeLayout.row = homeLayout.pure || homeLayout.relStr !== '';
    homeLayout.diff = LW.settings.difficulty !== 'normal' && LW.DIFFICULTY.names[LW.settings.difficulty] ? LW.settings.difficulty : '';
    homeLayout.hasRow = false; homeLayout.canInst = canInst; homeLayout.inst = inst; homeLayout.size = Math.min(view.w, view.h) * 0.32;
    // 오늘의 도전 카드: 계정 기능이 켜져 있고 서버가 살아 있어 오늘 정보를 받았을 때만 보인다(오프라인, noacct는 없음)
    homeLayout.daily = !!(LW.daily && LW.daily.available());
    homeLayout.startH = Math.max(56, MIN);      // 시작 버튼 높이: 화면이 작아 56이 44 CSS px 미만이면 키운다
    mapState();
    homeLayout.map = mapRow.open > 1; homeLayout.mapH = Math.max(MIN, 44);
    if (portrait) {
      homeLayout.hintX = menuLayout.x0 + 20; homeLayout.hintY = menuLayout.bottom - 20; homeLayout.verX = menuLayout.x1 - 20; homeLayout.verY = homeLayout.hintY;
      yb = homeLayout.hintY - 18;
      if (inst) { homeLayout.instY = yb - 36; yb = homeLayout.instY - 12; }
      if (view.h >= 800) { homeLayout.hasRow = true; homeLayout.rowY = yb - 52; yb = homeLayout.rowY - 12; }
      // 오늘의 도전 카드(높이 52): 맨몸, 난이도 줄 아래에 둔다. 대표 그림이 줄어 자리를 낸다(최소 120).
      if (homeLayout.daily) { homeLayout.dailyY = yb - 52; yb = homeLayout.dailyY - 12; }
      // 난이도가 중간이 아니면 시작 버튼 바로 아래에 한 줄, 맨몸 도전이 켜져 있으면 그 아래에 한 줄을 둔다
      if (homeLayout.row) { homeLayout.pureY = yb - 10; yb -= 24; }
      if (homeLayout.diff) { homeLayout.diffY = yb - 10; yb -= 24; }
      if (homeLayout.map) { yb -= homeLayout.mapH + 6; homeLayout.mapY = yb + 6; }      // 맵 줄은 시작 버튼 바로 아래(터치 높이 44 이상)
      startY = yb - homeLayout.startH;
      homeLayout.cardY = startY - 16 - 68;
      // 올빼미는 화면 높이의 24%에 두되, 올빼미와 글자 두 줄이 위쪽과 기록 카드 사이에 들어가게 크기와 자리를 맞춘다.
      // 그림은 중심에서 위로 0.85, 아래로 0.73(크기 배)까지 나온다.
      homeLayout.ox = menuLayout.cx;
      if (hero.ok) {
        // 대표 그림: 짧은 변의 75%를 쓰되 위쪽 줄과 기록 카드 사이(글자 두 줄 자리 제외)에 들어가게 줄인다. 남는 높이는 위아래로 나눈다.
        const avail = homeLayout.cardY - 10 - 12 - 30 - 28 - homeLayout.topY;
        // 맵 줄이 있으면 세로 자리가 줄어 작은 화면(360x640)에서 글자 두 줄이 기록 카드와 겹치므로, 그때만 그림의 최소 크기를 88로 낮춘다(맵 줄이 없으면 예전 그대로 120)
        homeLayout.size = Math.max(homeLayout.map ? 88 : 120, Math.min(Math.min(view.w, view.h) * 0.75, avail / HERO_SPAN));
        const spare = Math.max(0, avail - homeLayout.size * HERO_SPAN);
        homeLayout.oy = homeLayout.topY + spare * 0.6 + homeLayout.size * HERO_SPAN / 2;   // oy 는 보이는 부분의 세로 중심
        homeLayout.titleY = homeLayout.oy + homeLayout.size * HERO_SPAN / 2 + 28; homeLayout.subY = homeLayout.titleY + 30;
      } else {
        const fit = (homeLayout.cardY - 10 - 12 - 30 - 28 - (s.t + 12)) / 1.58;
        if (homeLayout.size > fit) homeLayout.size = Math.max(60, fit);
        const oyMin = s.t + 12 + homeLayout.size * 0.85, oyMax = homeLayout.cardY - 10 - 12 - 30 - 28 - homeLayout.size * 0.73;
        homeLayout.oy = Math.max(oyMin, Math.min(view.h * 0.24, oyMax));
        homeLayout.titleY = homeLayout.oy + homeLayout.size * 0.73 + 28; homeLayout.subY = homeLayout.titleY + 30;
      }
    } else {
      // 가로 화면: 오른쪽 줄에 글자, 기록 카드, 시작 버튼을 세로로 쌓고 올빼미는 왼쪽에 둔다
      const blockH = homeLayout.startH + 68 + 16 + homeLayout.startH + (inst ? 12 + 36 : 0) + 28 + (homeLayout.row ? 22 : 0) + (homeLayout.diff ? 22 : 0) + (homeLayout.daily ? 64 : 0) + (homeLayout.map ? homeLayout.mapH + 6 : 0);
      const ty0 = Math.max(s.t + 66, menuLayout.top + (menuLayout.bottom - menuLayout.top - blockH) / 2);
      homeLayout.titleY = ty0 + 15; homeLayout.subY = ty0 + 45; homeLayout.cardY = ty0 + 66;
      startY = homeLayout.cardY + 68 + 16;
      yb = startY + homeLayout.startH + 12;
      let ly = startY + homeLayout.startH + 16;
      if (homeLayout.map) { homeLayout.mapY = startY + homeLayout.startH + 6; ly += homeLayout.mapH + 6; yb += homeLayout.mapH + 6; }
      if (homeLayout.diff) { homeLayout.diffY = ly; ly += 22; yb += 22; }
      if (homeLayout.row) { homeLayout.pureY = ly; yb += 22; }
      if (homeLayout.daily) { homeLayout.dailyY = yb; yb += Math.max(52, MIN) + 12; }     // 터치 영역(최소 44 CSS px)이 아래 버튼과 겹치지 않게 간격을 둔다
      if (inst) { homeLayout.instY = yb; yb += 36 + 12; }
      homeLayout.hintX = homeLayout.cx; homeLayout.hintY = yb + 8; homeLayout.verX = menuLayout.x1 - 12; homeLayout.verY = menuLayout.bottom - 12;
      homeLayout.ox = menuLayout.x0 + menuLayout.w * 0.25; homeLayout.oy = (menuLayout.top + menuLayout.bottom) / 2 - 8;
      if (hero.ok) {
        // 대표 그림: 짧은 변의 72%, 왼쪽 칸 폭과 위아래 여백 안에 들어가게 줄인다
        const colL = homeLayout.cx - colW / 2 - 16 - menuLayout.x0;
        homeLayout.size = Math.max(120, Math.min(Math.min(view.w, view.h) * 0.72, colL / 0.97, (menuLayout.bottom - menuLayout.top - 24) / HERO_SPAN));
        homeLayout.ox = menuLayout.x0 + colL / 2;
      }
    }
    addBtn('start', homeLayout.cx - 120, startY, 240, homeLayout.startH, '시작', 11);
    if (homeLayout.map) addBtn('map', homeLayout.cx - 120, homeLayout.mapY, 240, homeLayout.mapH, mapRow.str, 11);
    if (homeLayout.hasRow) addBtn('pick', homeLayout.cardX, homeLayout.rowY, colW, 52, '', 11);
    if (homeLayout.daily) { const dh = Math.max(MIN, 52); addBtn('daily', homeLayout.cardX, homeLayout.dailyY + 26 - dh / 2, colW, dh, '', 11); }
    if (inst) addBtn('install', homeLayout.cx - 70, homeLayout.instY - Math.max(0, MIN - 36) / 2, 140, Math.max(MIN, 36), homeLayout.canInst ? '앱 설치' : '앱 설치 방법', 11);
    homeLayout.startY = startY;
  }

  // 오늘의 도전 카드: 왼쪽에 제목과 변형자 이름(오늘 보상을 아직 안 받았으면 "불씨 +60" 칩), 오른쪽에 남은 시간과 화살표
  function drawDailyCard(ctx) {
    const D = LW.daily, ds = D.state, x = homeLayout.cardX, y = homeLayout.dailyY, w = homeLayout.cardW, cy = y + 26;
    if (homeLayout.dsFor !== ds) {
      const md = D.modOf();
      homeLayout.dsFor = ds; homeLayout.dsName = md ? md.name : ''; homeLayout.dsChip = D.bonusOpen();
      homeLayout.dsNameW = homeLayout.dsChip ? Math.ceil(meas('오늘의 도전', '600', 15)) : 0;
      homeLayout.dsChipStr = homeLayout.dsChip ? '불씨 +' + ds.bonus : '';
    }
    D.checkExpired();
    kit.drawSurface(ctx, 'surface', x, y, w, 52, kit.R.md, nPress > 0 && isPressed('daily'), false);
    text(ctx, '오늘의 도전', x + 18, cy - 10, 15, UC.text, 'left', '600');
    if (homeLayout.dsChip) {
      kit.drawSurface(ctx, 'tagEvo', x + 18 + homeLayout.dsNameW + 8, cy - 19, 58, 18, 9, false, false);
      text(ctx, homeLayout.dsChipStr, x + 18 + homeLayout.dsNameW + 8 + 29, cy - 10, 11.5, UC.gold, 'center', '600');
    }
    text(ctx, homeLayout.dsName, x + 18, cy + 10, 13, UC.muted, 'left', 'normal', w - 18 - 130);
    text(ctx, D.leftStr(), x + w - 40, cy, 13, UC.muted, 'right', 'normal');
    kit.icon(ctx, 'chevron', x + w - 24, cy, 20, UC.muted);
  }

  function titleScene(ctx, run) {
    const view = LW.view, s = LW.safe, renderState = LW.render, account = LW.account;
    let i;
    const t = performance.now() / 1000;
    refreshGrow();
    let dt = t - titleFlame.lastT; titleFlame.lastT = t;
    if (dt > 0.2) dt = 0.2;
    if (t >= titleFlame.nextT) { titleFlame.target = 1 + (LW.fxRand() * 2 - 1) * 0.06; titleFlame.nextT = t + 0.1; }
    titleFlame.flame += (titleFlame.target - titleFlame.flame) * Math.min(1, dt * 20);
    if (titleFlame.blinkAt < 0) titleFlame.blinkAt = t + 3;
    else if (t >= titleFlame.blinkAt + 0.12) titleFlame.blinkAt = t + 3 + LW.fxRand() * 2;
    const blink = t >= titleFlame.blinkAt && t < titleFlame.blinkAt + 0.12 ? 1 : 0;
    const bob = LW.settings.reduceFx ? 0 : Math.sin(t * Math.PI) * 2;        // 2초 주기, 2 단위

    drawMenuBg(ctx);
    // 올빼미와 등불 빛(금색은 빛에만 쓴다)
    const size = homeLayout.size;
    if (hero.ok) {
      heroFit(size);
      ctx.globalCompositeOperation = 'screen';
      ctx.drawImage(hero.cv, homeLayout.ox - size / 2, homeLayout.oy - size * (HERO_TOP + HERO_BOT) / 2, size, size);
      ctx.globalCompositeOperation = 'source-over';
    } else {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.7;
      ctx.drawImage(renderState.glow, homeLayout.ox - size * 1.3, homeLayout.oy + size * 0.2 - size * 1.3, size * 2.6, size * 2.6);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      drawOwlBig(ctx, homeLayout.ox, homeLayout.oy, size, titleFlame.flame, blink, bob);
    }
    text(ctx, 'Lanternwake', homeLayout.cx, homeLayout.titleY, 30, UC.bone, 'center', '800');
    text(ctx, '등불지기', homeLayout.cx, homeLayout.subY, 17, UC.muted, 'center', '600');

    // 기록 카드(기록이 없으면 한 줄 안내)
    const rec = ui.rec;
    if (rec.has) drawStatCard(ctx, homeLayout.cardX, homeLayout.cardY, homeLayout.cardW, [rec.time, rec.kills, rec.lvl], ['최고 시간', '처치', '레벨'], null);
    else text(ctx, '첫 판을 시작해 보세요', homeLayout.cx, homeLayout.cardY + 34, 13, UC.muted, 'center', 'normal');

    mbtn(ctx, 'primary', homeLayout.cx - 120, homeLayout.startY, 240, homeLayout.startH, '시작', 'start', 'play');
    if (homeLayout.map) {
      mbtn(ctx, 'ghost', homeLayout.cx - 120, homeLayout.mapY, 240, homeLayout.mapH, mapRow.str, 'map', null);
      kit.icon(ctx, 'chevron', homeLayout.cx + 120 - 24, homeLayout.mapY + homeLayout.mapH / 2, 18, UC.muted);
      if (mapRow.dot) { ctx.fillStyle = UC.gold; ctx.beginPath(); ctx.arc(homeLayout.cx + 120 - 10, homeLayout.mapY + 10, 4, 0, TAU); ctx.fill(); }
    }
    if (homeLayout.hasRow) {
      const c = LW.curChar(), w = LW.WEAPON_BY_ID[c.weapon], rcy = homeLayout.rowY + 26;
      kit.drawSurface(ctx, 'surface', homeLayout.cardX, homeLayout.rowY, homeLayout.cardW, 52, kit.R.md, nPress > 0 && isPressed('pick'), false);
      kit.itemIcon(ctx, c.weapon, 'weapon', homeLayout.cardX + 34, rcy, 34);
      text(ctx, c.name + ', ' + (w ? w.name : c.weapon), homeLayout.cardX + 62, rcy, 16, UC.text, 'left', 'normal', homeLayout.cardW - 62 - 44);
      kit.icon(ctx, 'chevron', homeLayout.cardX + homeLayout.cardW - 24, rcy, 20, UC.muted);
    }
    if (homeLayout.daily) drawDailyCard(ctx);
    // 앱 설치(Android Chrome은 바로 설치, iOS Safari와 앱 안 브라우저는 설치 방법 안내를 연다)
    if (homeLayout.inst) mbtn(ctx, 'ghost', homeLayout.cx - 70, homeLayout.instY, 140, 36, homeLayout.canInst ? '앱 설치' : '앱 설치 방법', 'install', 'install');

    // 위 줄 버튼
    const ty = homeLayout.topY + 2;
    if (account.enabled) {
      mbtn(ctx, 'glass', menuLayout.x0 + 16, ty, 40, 40, '', 'account', 'account');
      const offline = account.status === 'offline', ly = homeLayout.topY + 22;
      text(ctx, homeLayout.lbl, menuLayout.x0 + 64, offline ? ly - 7 : ly, 13, UC.text, 'left', '600');
      if (offline) text(ctx, '오프라인', menuLayout.x0 + 64, ly + 9, 12, UC.danger, 'left', 'normal');
    }
    mbtn(ctx, 'glass', menuLayout.x1 - 16 - 40, ty, 40, 40, '', 'settings', 'settings');
    drawCoinChip(ctx, homeLayout.chipX, homeLayout.topY + 4, nPress > 0 && isPressed('growth'));
    curFont = '';
    if (homeLayout.diff) text(ctx, '난이도: ' + LW.DIFFICULTY.names[homeLayout.diff], homeLayout.cx, homeLayout.diffY, 13, UC.bone, 'center', '600');
    if (homeLayout.pure) text(ctx, '맨몸 도전: 순위 반영', homeLayout.cx, homeLayout.pureY, 13, UC.bone, 'center', '600');
    else if (homeLayout.relStr) text(ctx, homeLayout.relStr, homeLayout.cx, homeLayout.pureY, 13, UC.goldSoft, 'center', '600', homeLayout.cardW);

    if (homeLayout.hintY <= menuLayout.bottom - 6) text(ctx, HINT, homeLayout.hintX, homeLayout.hintY, 12, UC.faint, view.portrait ? 'left' : 'center', 'normal');     // 가로 화면에서 줄이 많아 아래로 넘치면 키 안내는 뺀다
    text(ctx, VERSION_STR, homeLayout.verX, homeLayout.verY, 12, UC.faint, 'right', 'normal');
    drawTabBar(ctx, run);
  }

  // 탭 화면과 설정, 계정이 메뉴 배경 위에 그려질 때 부른다(홈에서 연 설정도 포함)
  ui.drawTitleScene = function (ctx, run) {
    curFont = '';
    ui.layout();
    const st = run.state;
    if (st === STATE.TITLE) { titleScene(ctx, run); if (mapPop.open) drawMapPop(ctx); return; }
    if (st === STATE.SELECT) return drawSelect(ctx, run);
    if (st === STATE.RANKING) return drawRanking(ctx, run);
    if (st === STATE.GROWTH) return drawGrowth(ctx, run);
    if (st === STATE.CODEX) return drawCodex(ctx, run);
    // 설정과 계정은 탭 바 없이 새 메뉴 배경 위에 그린다(홈에서 연 설정은 올빼미 장면 없이 같은 배경)
    drawMenuBg(ctx);
    if (st === STATE.DAILY) return drawDaily(ctx);
    if (st === STATE.ACCOUNT) return drawAccount(ctx);
    drawSettings(ctx);
  };

  // ===== 설정 =====
  // 구획 제목, 행(스위치), 구획 선택(화질, 스킬 버튼 위치, 난이도). t는 0 구획 제목, 1 스위치 행, 2 구획 선택.
  // lc는 가로 화면의 열(0 왼쪽, 1 오른쪽). 스위치 행은 행 전체가 버튼이고, 구획 선택은 칸마다 버튼이다.
  // 구획 선택의 폭은 SEG_W이고, 4칸짜리(난이도)는 칸 폭을 3칸짜리와 같게 두려고 segW로 더 넓힌다.
  const SEG_W = 190;
  const SET_ITEMS = [
    { t: 0, label: '소리와 진동', lc: 0 },
    { t: 1, id: 'set_sound', label: '소리', key: 'sound', lc: 0 },
    { t: 1, id: 'set_vib', label: '진동', key: 'vibrate', lc: 0 },
    { t: 0, label: '화면', lc: 1 },
    { t: 2, label: '화질', key: 'quality', ids: ['set_q_auto', 'set_q_high', 'set_q_low'], opts: ['자동', '높음', '낮음'], vals: ['auto', 'high', 'low'], lc: 1 },
    { t: 1, id: 'set_dmg', label: '데미지 숫자', key: 'dmgNumbers', lc: 1 },
    { t: 1, id: 'set_shake', label: '화면 흔들림', key: 'shake', lc: 1 },
    { t: 1, id: 'set_rfx', label: '강한 효과 줄이기', key: 'reduceFx', lc: 1 },
    { t: 0, label: '게임', lc: 1 },
    { t: 2, label: '난이도', key: 'difficulty', ids: ['set_d_easy', 'set_d_normal', 'set_d_hard', 'set_d_hell'], opts: ['쉬움', '중간', '어려움', '지옥'], vals: ['easy', 'normal', 'hard', 'hell'], segW: 252, lc: 1 },
    { t: 0, label: '조작', lc: 0 },
    { t: 2, label: '스킬 버튼 위치', key: 'skillSide', ids: ['set_side_left', 'set_side_right'], opts: ['왼쪽', '오른쪽'], vals: ['left', 'right'], lc: 0 },
    { t: 1, id: 'set_auto', label: '스킬 자동 사용', key: 'skillAuto', lc: 0 }
  ];
  for (let si = 0; si < SET_ITEMS.length; si++) { SET_ITEMS[si].x = SET_ITEMS[si].y = SET_ITEMS[si].w = SET_ITEMS[si].h = 0; }
  function layoutSettings(MIN) {
    const view = LW.view, s = LW.safe, avail = view.w - s.l - s.r, top = s.t + 48;
    let i, it, c, n, j, cw;
    const bs = Math.max(MIN, 44);
    const compact = view.h < 620;
    let rowH = compact ? 44 : 52;
    const secH = compact ? 28 : 36, rh = Math.max(MIN, rowH);
    rowH = rh;      // 폭 360px 기기(scale 0.8)에서도 터치 영역이 이웃 행을 넘지 않게 행 높이를 최소 터치 높이 이상으로 둔다
    let colW;
    const colX = [0, 0], colY = [top, top];
    addBtn('back', s.l + 36 - bs / 2, s.t + 24 - bs / 2, bs, bs, '', 3);
    if (view.portrait) { colW = Math.min(avail, 520); colX[0] = s.l + (avail - colW) / 2; }
    else {
      colW = Math.min(440, (avail - 64) / 2);
      colX[0] = s.l + avail / 2 - colW - 12; colX[1] = s.l + avail / 2 + 12;
    }
    for (i = 0; i < SET_ITEMS.length; i++) {
      it = SET_ITEMS[i]; c = view.portrait ? 0 : it.lc;
      it.x = colX[c]; it.w = colW; it.y = colY[c]; it.h = it.t === 0 ? secH : rowH;
      colY[c] += it.h;
      if (it.t === 1) addBtn(it.id, it.x, it.y + rowH / 2 - rh / 2, colW, rh, it.label, 3);
      else if (it.t === 2) {
        n = it.ids.length; cw = Math.floor(((it.segW || SEG_W) - 4) / n);
        for (j = 0; j < n; j++) addBtn(it.ids[j], it.x + colW - 20 - cw * n - 2 + j * cw, it.y + rowH / 2 - rh / 2, cw, rh, it.opts[j], 3);
      }
    }
  }
  function drawSettings(ctx) {
    const view = LW.view, s = LW.safe, cfg = LW.settings;
    let i, it, nx, mid, val, sel, j, sw;
    mbtn(ctx, 'glass', s.l + 16, s.t + 4, 40, 40, '', 'back', 'back');
    text(ctx, '설정', view.w / 2, s.t + 25, 17, UC.text, 'center', '600');
    for (i = 0; i < SET_ITEMS.length; i++) {
      it = SET_ITEMS[i];
      if (it.t === 0) { text(ctx, it.label, it.x + 20, it.y + it.h - 11, 13, UC.muted, 'left', '600'); continue; }
      nx = SET_ITEMS[i + 1];
      mid = it.y + it.h / 2;
      rowBase(ctx, it.x, it.y, it.w, it.h, it.t === 1 ? it.id : '', !!nx && nx.t !== 0);
      sw = it.segW || SEG_W;
      if (it.key === 'difficulty' && ui.settingsFrom === STATE.PAUSED) {
        // 판 중에 연 설정: 바꿔도 이번 판은 그대로이고 다음 판부터 적용된다
        text(ctx, it.label, it.x + 20, mid - 7, 16, UC.text, 'left', 'normal', it.w - 40 - sw - 12);
        text(ctx, '다음 판부터 적용', it.x + 20, mid + 12, 11, UC.muted, 'left', 'normal', it.w - 40 - sw - 12);
      } else text(ctx, it.label, it.x + 20, mid + 1, 16, UC.text, 'left', 'normal', it.w - 40 - (it.t === 2 ? sw : 46) - 12);
      val = cfg[it.key];
      if (it.t === 1) kit.drawSwitch(ctx, it.x + it.w - 20 - 46, mid - 14, !!val, false);
      else {
        sel = 0;
        for (j = 0; j < it.vals.length; j++) if (it.vals[j] === val) sel = j;
        if (it.key === 'skillSide' && val !== 'left') sel = 1;
        kit.drawSegmented(ctx, it.x + it.w - 20 - sw, mid - kit.H.seg / 2, sw, it.opts, sel, false);
        curFont = '';
      }
    }
  }

  // ===== 결과 =====
  // 자리: 세로 화면은 위에서 아래로 쌓고, 가로 화면은 왼쪽에 올빼미와 기록과 버튼, 오른쪽에 피해 목록을 둔다.
  const resultLayout = { cx: 0, owlY: 0, size: 0, headY: 0, subY: 0, cardX: 0, cardY: 0, cardW: 0, unlockY: 0, relicY: 0, codexY: 0, gainY: 0, lvY: 0, lineY: 0, noCodex: false, noDiff: false, diffY: 0, mapY: 0, hdrY: 0, listX: 0, listY: 0, listW: 0, rowH: 34, nShow: 0, dayY: 0, dayH: 44 };
  const RES_SCALE = [1, 0.8, 0.65, 0.5];
  // 0.5배로도 넘치는 가로 화면(유물 줄이 더해진 지옥 완전한 새벽 승리 등)을 위한 마지막 단계들: 올빼미를 더 줄이고 줄 간격을 좁히고(tight),
  // 덜 중요한 줄을 뺀다(도감 줄, 그다음 난이도 줄). 915x412 에서 위 줄이 모두 있어도 마지막 단계에서 버튼 위에 끝난다.
  const RES_TAIL = [
    { sc: 0.35, tight: true, noCodex: false, noDiff: false },
    { sc: 0.35, tight: true, noCodex: true, noDiff: false },
    { sc: 0.25, tight: true, noCodex: true, noDiff: true }
  ];
  function layoutResult(MIN) {
    const view = LW.view, s = LW.safe, n = res.rows.length;
    let y, bottom, retryY;
    const hb = Math.max(MIN, 56), hg = Math.max(MIN, 48);
    const line = LW.account.resultLine;
    let L = 0, R = 0, leftW = 0, si, over, st, sc, tight, noCodex, noDiff, k1, k2;
    resultLayout.dayH = Math.max(MIN, 44);
    if (view.portrait) {
      resultLayout.cx = view.w / 2;
      resultLayout.cardW = Math.min(view.w - 40, 400);
      const titleY = view.h - s.b - 20 - hg;
      retryY = titleY - 12 - hb;
      addBtn('retry', resultLayout.cx - 120, retryY, 240, hb, '다시 하기', 11);
      addBtn('title', resultLayout.cx - 120, titleY, 240, hg, '홈으로', 11);
      bottom = retryY - 16;
    } else {
      L = s.l + 24; R = view.w - s.r - 24; leftW = (R - L) * 0.5;
      resultLayout.cx = L + leftW / 2;
      resultLayout.cardW = Math.min(380, leftW - 24);
      retryY = view.h - s.b - 16 - hb;
      addBtn('retry', resultLayout.cx - 195, retryY, 190, hb, '다시 하기', 11);
      addBtn('title', resultLayout.cx + 5, retryY + (hb - hg) / 2, 190, hg, '홈으로', 11);
      bottom = view.h - s.b - 16;
    }
    resultLayout.cardX = resultLayout.cx - resultLayout.cardW / 2;
    // 줄이 늘어도 겹치지 않게 올빼미를 줄여 가며 맞춘다(세로는 피해 목록이 28 줄 높이로 들어가는지, 가로는 왼쪽 줄이 버튼 위에 끝나는지)
    for (si = 0; si < RES_SCALE.length + RES_TAIL.length; si++) {
      st = si < RES_SCALE.length ? null : RES_TAIL[si - RES_SCALE.length];
      sc = st ? st.sc : RES_SCALE[si]; tight = !!st && st.tight; noCodex = !!st && st.noCodex; noDiff = !!st && st.noDiff;
      k1 = tight ? 30 : 36; k2 = tight ? 20 : 24;      // 유물과 새 등불지기 줄, 한 줄 문구의 높이
      resultLayout.size = Math.min(view.w, view.h) * 0.2 * sc;
      // 올빼미 그림은 중심에서 위로 0.85, 아래로 0.73(크기 배)까지 나온다
      resultLayout.owlY = s.t + 10 + resultLayout.size * 0.85;
      resultLayout.headY = resultLayout.owlY + resultLayout.size * 0.73 + 24;
      resultLayout.subY = resultLayout.headY + 26;
      resultLayout.cardY = (res.sub ? resultLayout.subY : resultLayout.headY) + 24;
      y = resultLayout.cardY + 68 + 12;
      if (res.unlock) { resultLayout.unlockY = y + (tight ? 15 : 14); y += k1; }
      if (res.relic) { resultLayout.relicY = y + (tight ? 15 : 14); y += k1; }
      if (res.codex && !noCodex) { resultLayout.codexY = y + (tight ? 10 : 8); y += k2; }
      if (res.hasGain) { resultLayout.gainY = y + (tight ? 8 : 10); resultLayout.lvY = y + (tight ? 28 : 32); y += res.lvStr ? (tight ? 44 : 50) : (tight ? 24 : 28); }
      if (res.map && !noDiff) { resultLayout.mapY = y + (tight ? 10 : 8); y += k2; }      // 맵 이름 줄(기본 맵에서는 없다). 가장 좁은 단계에서는 난이도 줄과 함께 뺀다
      if (LW.game.diff !== 'normal' && !noDiff) { resultLayout.diffY = y + (tight ? 10 : 8); y += k2; }
      if (line) { resultLayout.lineY = y + (tight ? 10 : 8); y += k2; }
      if (res.daily) { resultLayout.dayY = y + 2; y += resultLayout.dayH + 10; }
      if (view.portrait) {
        resultLayout.listX = resultLayout.cardX; resultLayout.listW = resultLayout.cardW;
        resultLayout.hdrY = y + 22;
      } else {
        resultLayout.listX = L + leftW + 24; resultLayout.listW = Math.min(340, R - resultLayout.listX);
        resultLayout.hdrY = s.t + 40;
      }
      resultLayout.listY = resultLayout.hdrY + 18;
      over = view.portrait ? resultLayout.listY + n * 28 - bottom : y - (retryY - 8);
      if (over <= 0) break;
    }
    resultLayout.noCodex = noCodex; resultLayout.noDiff = noDiff;
    resultLayout.rowH = n > 0 ? Math.max(28, Math.min(34, (bottom - resultLayout.listY) / n)) : 34;
    // 세로 화면에서 올빼미를 가장 줄여도 피해 목록이 버튼 위 공간에 다 안 들어가면 들어가는 줄만 그린다(넘는 줄은 생략)
    resultLayout.nShow = view.portrait ? Math.max(0, Math.min(n, Math.floor((bottom - resultLayout.listY) / resultLayout.rowH))) : n;
    if (res.daily && LW.daily.available()) addBtn('dayrank', resultLayout.cardX, resultLayout.dayY, resultLayout.cardW, resultLayout.dayH, '', 11);
  }

  // 승리 플래시: 따뜻한 빛이 1초 동안 천천히 사라진다(한 번). 플래시 제한기를 거치고, 강한 효과 줄이기에서는 옅다.
  let winAt = 0, winAl = 0;
  ui.winFlash = function () {
    if (!LW.effects.flashGate()) return;
    winAt = performance.now(); winAl = LW.settings.reduceFx ? 0.12 : 0.5;
  };
  function drawResult(ctx, run) {
    const view = LW.view;
    let i;
    const n = res.rows.length, won = run.won, rowH = resultLayout.rowH;
    let r, ry, by;
    fillDim(ctx, UF.dimHeavy);
    // 승리하면 올빼미 뒤에서 빛살이 천천히 돈다
    if (won) {
      const rfan = Math.min(view.w + 80, 380);           // 화면 폭 정도(매 프레임 가산하는 면적을 줄인다)
      ctx.globalCompositeOperation = 'lighter';
      LW.render.drawArt(ctx, 'ray_fan', 0, resultLayout.cx, resultLayout.owlY, rfan, rfan, LW.settings.reduceFx ? 0 : performance.now() / 1000 * 0.18, 0.5);
      ctx.globalCompositeOperation = 'source-over';
    }
    // 승리면 불꽃이 밝고, 패배면 꺼진 등불
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = won ? 0.6 : 0.12;
    ctx.drawImage(LW.render.glow, resultLayout.cx - resultLayout.size * 1.2, resultLayout.owlY + resultLayout.size * 0.2 - resultLayout.size * 1.2, resultLayout.size * 2.4, resultLayout.size * 2.4);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    drawOwlBig(ctx, resultLayout.cx, resultLayout.owlY, resultLayout.size, won ? 1 : 0, 0, 0);
    text(ctx, res.head, resultLayout.cx, resultLayout.headY, 30, won ? (run.full ? UC.gold : UC.goldSoft) : UC.muted, 'center', '800');
    if (res.sub) text(ctx, res.sub, resultLayout.cx, resultLayout.subY, 13, UC.muted, 'center', 'normal');
    drawStatCard(ctx, resultLayout.cardX, resultLayout.cardY, resultLayout.cardW, res.vals, RES_NAMES, res.best);
    if (res.unlock) text(ctx, res.unlock, resultLayout.cx, resultLayout.unlockY, 17, UC.accent, 'center', '600', resultLayout.cardW);
    if (res.relic) {
      // 새 유물 줄: 왼쪽에 아이콘 28, 오른쪽에 문구. 처음 0.6초는 금빛이 밝았다가 가라앉는다(강한 효과 줄이기는 옅게).
      const rw = Math.min(28 + 8 + res.relicW, resultLayout.cardW), rx0 = resultLayout.cx - rw / 2, ra = 1 - (performance.now() - res.relicAt) / 600;
      if (ra > 0) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = ra * (LW.settings.reduceFx ? 0.25 : 0.7);
        ctx.drawImage(LW.render.glow, resultLayout.cx - resultLayout.cardW / 2, resultLayout.relicY - 42, resultLayout.cardW, 84);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
      }
      kit.itemIcon(ctx, res.relicId, 'relic', rx0 + 14, resultLayout.relicY, 28);
      text(ctx, res.relic, rx0 + 36, resultLayout.relicY, 15, UC.gold, 'left', '600', rw - 36);
    }
    if (res.codex && !resultLayout.noCodex) text(ctx, res.codex, resultLayout.cx, resultLayout.codexY, 13, UC.goldSoft, 'center', '600', resultLayout.cardW);
    if (res.hasGain) {
      const gx = resultLayout.cx - res.gainW / 2;
      kit.icon(ctx, 'ember', gx + 8, resultLayout.gainY, 16, UC.gold);
      text(ctx, res.coinStr, gx + 20, resultLayout.gainY, 15, UC.gold, 'left', '600');
      text(ctx, res.luxStr, gx + 20 + res.coinW + 20, resultLayout.gainY, 15, UC.goldSoft, 'left', '600');
      if (res.lvStr) text(ctx, res.lvStr, resultLayout.cx, resultLayout.lvY, 13, UC.goldSoft, 'center', '600', resultLayout.cardW);
    }
    if (res.map && !resultLayout.noDiff) text(ctx, res.map, resultLayout.cx, resultLayout.mapY, 13, UC.bone, 'center', '600', resultLayout.cardW);
    if (run.diff !== 'normal' && !resultLayout.noDiff) text(ctx, '난이도: ' + LW.DIFFICULTY.names[run.diff], resultLayout.cx, resultLayout.diffY, 13, UC.bone, 'center', '600', resultLayout.cardW);
    if (LW.account.resultLine) text(ctx, LW.account.resultLine, resultLayout.cx, resultLayout.lineY, 13, UC.muted, 'center', 'normal', resultLayout.cardW);
    // 무기와 스킬 누적 피해: 줄마다 원판 24, 이름, 값, 아래에 높이 3의 막대
    text(ctx, '무기와 스킬 누적 피해', resultLayout.listX, resultLayout.hdrY, 13, UC.muted, 'left', '600');
    for (i = 0; i < resultLayout.nShow; i++) {
      r = res.rows[i]; ry = resultLayout.listY + i * rowH; by = ry + rowH - 8;
      kit.itemIcon(ctx, r.id, r.kind, resultLayout.listX + 12, ry + 10, 24);
      text(ctx, r.name, resultLayout.listX + 32, ry + 10, 13, UC.text, 'left', 'normal', resultLayout.listW - 32 - 80);
      text(ctx, r.str, resultLayout.listX + resultLayout.listW, ry + 10, 13, UC.text, 'right', '600');
      ctx.fillStyle = UF.track; ctx.fillRect(resultLayout.listX, by, resultLayout.listW, 3);
      ctx.fillStyle = r.color; ctx.fillRect(resultLayout.listX, by, resultLayout.listW * r.ratio, 3);
    }
    mbtn(ctx, 'primary', btns[0].x, btns[0].y, btns[0].w, btns[0].h, LW.daily.starting() ? '준비 중' : '다시 하기', 'retry', 'restart');
    mbtn(ctx, 'glass', btns[1].x, btns[1].y, btns[1].w, btns[1].h, '홈으로', 'title', null);
    if (res.daily && LW.daily.available()) mbtn(ctx, 'glass', resultLayout.cardX, resultLayout.dayY, resultLayout.cardW, resultLayout.dayH, '오늘 순위 보기', 'dayrank', 'rank');
    drawDailyMsg(ctx, btns[0].y - kit.H.toast - 10);
    const wf = 1 - (performance.now() - winAt) / 1000;
    if (won && wf > 0 && winAl > 0) {
      ctx.globalAlpha = winAl * wf;
      ctx.fillStyle = '#fff1d6';
      ctx.fillRect(0, 0, view.w, view.h);
      ctx.globalAlpha = 1;
    }
  }

  ui.draw = function (ctx, run) {
    curFont = '';
    ui.layout();
    const view = LW.view;
    let i;
    const st = run.state;
    if (st !== STATE.RESULT && st !== STATE.SETTINGS && st !== STATE.CODEX) { drawHud(ctx, run); drawBoss(ctx, run); drawToast(ctx, run); }   // 설정과 도감은 HUD 글자가 비치지 않게 월드만 깐다
    if (st === STATE.PLAYING) {
      drawJoystick(ctx);
      for (i = 0; i < nBtn; i++) {
        const bk = btns[i].kind;
        if (bk === 8) drawSkillBtn(ctx, btns[i]);
        else if (bk === 1) drawPauseBtn(ctx, btns[i]);
        else if (bk === 2) drawDbgBtn(ctx, btns[i], i);
        else drawButton(ctx, btns[i], i);
      }
    } else if (st === STATE.LEVELUP) drawCards(ctx);
    else if (st === STATE.CHEST) drawChest(ctx);
    else if (st === STATE.PAUSED) drawPaused(ctx, run);
    else if (st === STATE.SETTINGS) { fillDim(ctx, UF.dimHeavy); drawSettings(ctx); }       // 판 중에 연 설정은 월드 위에 dimHeavy
    else if (st === STATE.CODEX) drawCodex(ctx, run);                                       // 일시정지에서 연 도감(월드 위 dimHeavy, 탭 바 없음)
    else if (st === STATE.RESULT) drawResult(ctx, run);
    if (ui.dbgOverlay && LW.params.debug) drawDebug(ctx);
  };

  // ===== 캐릭터 선택 화면 =====
  // 카드 4장(세로 화면 2x2, 가로 화면 1x4). 버튼 id는 ch0~ch3. 나가는 길은 아래 탭 바다.
  const sel = { focus: 0, cy: 0, tx: 0, b0: 0 };
  const CH_IDS = ['ch0', 'ch1', 'ch2', 'ch3'];
  const selStat = [], selWeapon = [], selSig = [], selIcon = [];     // 카드 문구는 처음 한 번만 만든다
  (function () {
    for (let i = 0; i < LW.CHARACTERS.length; i++) {
      const c = LW.CHARACTERS[i], b = c.base, w = LW.WEAPON_BY_ID[c.weapon];
      selStat.push('불 ' + b.maxHp + '  속도 ' + b.speed + (b.magnet !== 60 ? '  흡수 ' + b.magnet : '') + (b.might !== 1 ? '  피해 +' + Math.round((b.might - 1) * 100) + '%' : ''));
      selWeapon.push(w ? w.name : c.weapon);
      selSig.push(c.sig ? c.sig.label : '');
      selIcon.push('skill_' + c.id);
    }
  })();
  function charIndex(id) {
    for (let i = 0; i < LW.CHARACTERS.length; i++) if (LW.CHARACTERS[i].id === id) return i;
    return 0;
  }
  // 열린 카드를 고르면 바로 저장한다. 잠긴 카드는 아무 일도 없다.
  function pickChar(i) {
    const c = LW.CHARACTERS[i];
    if (!c || !LW.charUnlocked(c.id)) return;
    sel.focus = i;
    LW.settings.char = c.id;
    LW.saveSettings();
    LW.render.rebuildOwl();
  }
  function layoutSelect(MIN) {
    const view = LW.view, n = LW.CHARACTERS.length;
    const gap = 12;
    let i, cw, ch, x0;
    layoutMenu();
    sel.b0 = nBtn;
    const top = menuLayout.top + 62; const bottom = menuLayout.bottom - 12;
    sel.tx = menuLayout.x0 + 20; sel.cy = menuLayout.top + 36;
    if (view.portrait) {
      cw = Math.min(210, (menuLayout.w - 40 - gap) / 2);
      ch = Math.min(340, (bottom - top - gap) / 2);
      x0 = menuLayout.cx - cw - gap / 2;
      for (i = 0; i < n; i++) addBtn(CH_IDS[i], x0 + (i & 1) * (cw + gap), top + (i >> 1) * (ch + gap), cw, ch, '', 4);
    } else {
      cw = Math.min(230, (menuLayout.w - 40 - gap * (n - 1)) / n);
      ch = Math.min(340, bottom - top);
      x0 = menuLayout.cx - (cw * n + gap * (n - 1)) / 2;
      for (i = 0; i < n; i++) addBtn(CH_IDS[i], x0 + i * (cw + gap), top, cw, ch, '', 4);
    }
  }
  // 카드 안 줄 위치는 카드 높이에 따라 네 단계다. 300 미만이면 종 줄, 280 미만이면 능력치 줄을 빼고,
  // 250 미만(낮은 화면)이면 올빼미를 작게 그려 이름과 무기, 스킬 줄만 남긴다.
  const SEL_OWL = [80, 74, 66, 44], SEL_SC = [2.6, 2.4, 2.2, 1.5], SEL_NAME = [158, 148, 134, 96], SEL_ROW = [212, 186, 162, 124], SEL_GAP = [36, 36, 34, 30];
  function drawSelect(ctx, run) {
    let i;
    const cur = LW.curChar().id, t = performance.now() / 1000, lock = kit.A.locked;
    drawMenuBg(ctx);
    text(ctx, '등불지기', sel.tx, sel.cy, 30, UC.bone, 'left', '800');
    for (i = 0; i < LW.CHARACTERS.length; i++) {
      const c = LW.CHARACTERS[i], b = btns[sel.b0 + i], ok = LW.charUnlocked(c.id), on = ok && c.id === cur;
      const x = b.x, y = b.y, cw = b.w, ch = b.h, cx = x + cw / 2, lx = x + 16, tw = cw - 32;
      const tier = ch >= 300 ? 0 : (ch >= 280 ? 1 : (ch >= 250 ? 2 : 3));
      const owlY = y + SEL_OWL[tier], sc = SEL_SC[tier], nameY = y + SEL_NAME[tier], wY = y + SEL_ROW[tier], sY = wY + SEL_GAP[tier];
      kit.drawSurface(ctx, on ? 'cardSel' : 'card', x, y, cw, ch, kit.R.md, nPress > 0 && isPressed(b.id), false);
      if (kbMode && i === sel.focus) kit.drawFocus(ctx, x, y, cw, ch, kit.R.md);
      if (!ok) ctx.globalAlpha = lock;
      // 정면 그림(눈은 3초마다 한 번 감는다)
      LW.drawOwl(ctx, cx, owlY, sc, { facing: 0, flame: ok ? 1 : 0, blink: ((t + i * 0.7) % 3) < 0.12 ? 1 : 0, char: c.id });
      text(ctx, c.name, cx, nameY, 20, UC.text, 'center', '600', tw);
      if (tier === 0) text(ctx, c.species, cx, y + 180, 13, UC.muted, 'center', 'normal', tw);
      if (!ok) {
        ctx.globalAlpha = 1;
        kit.icon(ctx, 'lock', cx, owlY, 28, UC.bone);
        text(ctx, '해금 조건', cx, wY - 4, 12, UC.muted, 'center', 'normal');
        text(ctx, c.cond, cx, wY + 18, 15, UC.bone, 'center', '600', tw);
        continue;
      }
      kit.itemIcon(ctx, c.weapon, 'weapon', lx + 15, wY, 30);
      // 주무기 보너스가 있으면 무기 이름 아래 작은 줄로 붙인다(두 줄 합쳐 아이콘 높이 30 안)
      if (selSig[i]) {
        text(ctx, selWeapon[i], lx + 38, wY - 7, 13, UC.text, 'left', 'normal', tw - 38);
        text(ctx, selSig[i], lx + 38, wY + 8, 11, UC.gold, 'left', 'normal', tw - 38);
      } else text(ctx, selWeapon[i], lx + 38, wY, 13, UC.text, 'left', 'normal', tw - 38);
      kit.itemIcon(ctx, selIcon[i], 'skill', lx + 15, sY, 30);
      text(ctx, c.skill.name, lx + 38, sY, 13, UC.text, 'left', 'normal', tw - 38);
      // 성장 요소가 들어오면 능력치 줄 위(높이 18)에 강화 단계 표시를 둔다
      if (tier <= 1) text(ctx, selStat[i], cx, y + ch - 24, 12, UC.muted, 'center', 'normal', tw);
      if (on) {
        ctx.beginPath(); ctx.arc(x + cw - 20, y + 20, 11, 0, TAU);
        ctx.fillStyle = UC.accent; ctx.fill();
        kit.icon(ctx, 'check', x + cw - 20, y + 20, 14, UC.white);
      }
    }
    drawTabBar(ctx, run);
  }

  // ===== 계정과 순위표 화면 =====
  // 배경은 메뉴 배경(drawMenuBg)이고, 글자는 fillText 로 그린다(고정 문구는 줄바꿈을 한 번만 계산한다).
  let nickOpen = false, delLabel = '';
  const rank = { board: 'time', diff: 'normal', key: 'time', day: '', hasToday: false, scroll: 0, maxScroll: 0, top: 0, bottom: 0, left: 0, w: 0, titleY: 0, segY: 0, dx: 0, dw: 0, bx: 0, bw: 0, by: 0, stripX: 0, stripY: 0, stripW: 0 };
  let ROW_H = 48;                      // 순위표 줄 높이(화면 높이가 620보다 낮으면 44)
  const accountLayout = { cx: 0, cs: 64, circY: 0, nameY: 0, statusY: 0, hw: 0, gx: 0, gy: 0, gw: 0, rx: 0, rw: 0, rowH: 52, ry: [0, 0, 0, 0, 0], textX: 0, textY: 0, textW: 0, toastY: 0 };
  let confirmDelete = false;
  let acctLabel = '', lastNick = null;
  const mctx = document.createElement('canvas').getContext('2d');
  const wraps = {};
  function say(m) { LW.account.msg = m; LW.account.msgAt = performance.now(); }

  // 공백 기준 줄바꿈(한 단어가 폭보다 길면 글자 단위로 자른다). 폭이 같으면 이전 결과를 재사용한다.
  function wrap(id, str, size, maxW) {
    const c = wraps[id];
    if (c && c.w === maxW) return c.lines;
    mctx.font = fontOf(size, 'normal');
    const words = str.split(' '), lines = [];
    let cur = '', i, j;
    for (i = 0; i < words.length; i++) {
      let t = cur ? cur + ' ' + words[i] : words[i];
      if (mctx.measureText(t).width <= maxW) { cur = t; continue; }
      if (cur) { lines.push(cur); cur = ''; }
      t = words[i];
      while (mctx.measureText(t).width > maxW && t.length > 1) {
        for (j = t.length - 1; j > 1 && mctx.measureText(t.slice(0, j)).width > maxW; j--) { /* 자를 위치 찾기 */ }
        lines.push(t.slice(0, j)); t = t.slice(j);
      }
      cur = t;
    }
    if (cur) lines.push(cur);
    wraps[id] = { w: maxW, lines: lines };
    return lines;
  }

  const HELP_GUEST = '로그인하면 기록과 설정이 다른 기기와 이어지고 순위표에 오를 수 있어요. 구글에서는 계정 번호만 받고, 이메일과 이름은 받지 않아요.';
  const HELP_PRIVACY = '저장하는 것은 계정 번호의 해시, 닉네임, 판 기록, 설정 3가지예요. 순위표에는 닉네임과 기록, 달성일만 나와요. 구글 쪽 연결은 구글 계정 설정의 "서드 파티 연결"에서 끊을 수 있어요.';

  // 세로 화면은 머리(원, 닉네임)와 목록을 위아래로, 가로 화면은 왼쪽에 머리, 오른쪽에 목록과 안내문을 둔다
  function layoutAccount(MIN) {
    const view = LW.view, s = LW.safe, account = LW.account, avail = view.w - s.l - s.r, top = s.t + 48;
    const low = view.h < 620;
    let rowH = low ? 44 : 52;
    const rh = Math.max(MIN, rowH), bs = Math.max(MIN, 44);
    let hy, hEnd, hcx, y, x, w;
    const gh = Math.max(MIN, 50);
    rowH = rh;      // 행 높이를 최소 터치 높이 이상으로 둬 이웃 행과 터치 영역이 겹치지 않게 한다
    const cs = low ? 48 : 64, gap = low ? 16 : 20;      // 낮은 화면은 머리 원을 줄이고 간격을 좁힌다
    accountLayout.rowH = rowH; accountLayout.cs = cs;
    addBtn('back', s.l + 36 - bs / 2, s.t + 24 - bs / 2, bs, bs, '', 3);
    if (view.portrait) {
      w = Math.min(avail, 520); x = s.l + (avail - w) / 2;
      hcx = x + w / 2; accountLayout.hw = w - 40; hy = top + (low ? 8 : 12);
    } else {
      hcx = s.l + avail * 0.27; accountLayout.hw = Math.min(380, avail * 0.42); hy = top + 24;
      x = s.l + avail * 0.5; w = Math.min(440, view.w - s.r - 20 - x);
    }
    accountLayout.cx = hcx; accountLayout.circY = hy + cs / 2;
    if (account.loggedIn) {
      accountLayout.nameY = hy + cs + gap + 2; accountLayout.statusY = accountLayout.nameY + 24; hEnd = accountLayout.statusY + 10;
    } else {
      accountLayout.statusY = hy + cs + gap; accountLayout.gy = accountLayout.statusY + gap; hEnd = accountLayout.gy + 50;
      accountLayout.gw = Math.min(300, accountLayout.hw); accountLayout.gx = hcx - accountLayout.gw / 2;
      addBtn('glogin', accountLayout.gx, accountLayout.gy + 25 - gh / 2, accountLayout.gw, gh, 'Google 계정으로 로그인', 6);
    }
    accountLayout.rx = x; accountLayout.rw = w;
    y = view.portrait ? hEnd + gap - 4 : top + 8;
    if (account.loggedIn) {
      accountLayout.ry[0] = y; accountLayout.ry[1] = y + rowH; accountLayout.ry[2] = y + rowH * 2;
      accountLayout.ry[3] = y + rowH * 3 + 16; accountLayout.ry[4] = accountLayout.ry[3] + rowH;
      addBtn('nick_edit', x, accountLayout.ry[0] + rowH / 2 - rh / 2, w, rh, '닉네임 바꾸기', 3);
      addBtn('logout', x, accountLayout.ry[3] + rowH / 2 - rh / 2, w, rh, '로그아웃', 3);
      addBtn('delete', x, accountLayout.ry[4] + rowH / 2 - rh / 2, w, rh, confirmDelete ? delLabel : '계정 삭제', 3);
      y = accountLayout.ry[4] + rowH + gap - 4;
    } else y = view.portrait ? hEnd + gap + 4 : top + 24;
    accountLayout.textX = x + 20; accountLayout.textW = w - 40; accountLayout.textY = y;
    accountLayout.toastY = view.h - s.b - 22 - kit.H.toast;
  }

  const statusStrs = {
    off: '이 환경에서는 계정 기능을 쓸 수 없어요', checking: '서버에 연결하는 중',
    offlineGuest: '오프라인: 지금은 로그인할 수 없어요 (인터넷 연결이 필요해요)',
    offlineIn: '오프라인: 기록은 연결되면 올라가요', onlineIn: '온라인'
  };
  const accInfo = { t: -1, k: -1, l: -1, q: -1, rec: '', up: '' };

  // 목록 행 바탕: 누르고 있으면 press 한 겹, line이 참이면 아래에 구분선(왼쪽 20에서 시작해 오른쪽 끝까지)
  function rowBase(ctx, x, y, w, h, id, line) {
    if (id && nPress > 0 && isPressed(id)) { ctx.fillStyle = UF.press; ctx.fillRect(x, y, w, h); }
    if (line) { ctx.fillStyle = UC.line; ctx.fillRect(x + 20, y + h - 1, w - 20, 1); }
  }
  // 오른쪽 값의 폭을 뺀 만큼만 제목을 그린다
  function rowLabel(ctx, x, y, w, h, label, color, wt, valW) {
    text(ctx, label, x + 20, y + h / 2 + 1, 16, color, 'left', wt, w - 40 - valW - 12);
  }

  function drawAccount(ctx) {
    const view = LW.view, s = LW.safe, account = LW.account, rh = accountLayout.rowH, x = accountLayout.rx, w = accountLayout.rw;
    mbtn(ctx, 'glass', s.l + 16, s.t + 4, 40, 40, '', 'back', 'back');
    text(ctx, '계정', view.w / 2, s.t + 25, 17, UC.text, 'center', '600');
    // 머리: 원 64에 사람 아이콘, 닉네임, 연결 상태
    kit.drawSurface(ctx, 'card', accountLayout.cx - accountLayout.cs / 2, accountLayout.circY - accountLayout.cs / 2, accountLayout.cs, accountLayout.cs, accountLayout.cs / 2, false, false);
    kit.icon(ctx, 'account', accountLayout.cx, accountLayout.circY, accountLayout.cs / 2, UC.bone);
    const st = account.status, str = st === 'off' ? statusStrs.off : (st === 'checking' ? statusStrs.checking
      : (st === 'offline' ? (account.loggedIn ? statusStrs.offlineIn : statusStrs.offlineGuest) : (account.loggedIn ? statusStrs.onlineIn : '')));
    if (account.loggedIn) text(ctx, account.nickname, accountLayout.cx, accountLayout.nameY, 22, UC.text, 'center', '800', accountLayout.hw);
    if (str) text(ctx, str, accountLayout.cx, accountLayout.statusY, 12, st === 'offline' ? UC.danger : UC.muted, 'center', 'normal', accountLayout.hw);
    let y, k, lines;
    const maxY = view.h - s.b - 12;
    if (account.loggedIn) {
      const r = account.records(), q = account.queueCount();
      if (accInfo.t !== r.bestTimeMs || accInfo.k !== r.bestKills || accInfo.l !== r.bestLevel || accInfo.q !== q) {
        accInfo.t = r.bestTimeMs; accInfo.k = r.bestKills; accInfo.l = r.bestLevel; accInfo.q = q;
        accInfo.rec = LW.fmtTime(r.bestTimeMs / 1000) + ', 처치 ' + r.bestKills + ', Lv ' + r.bestLevel;
        accInfo.up = q > 0 ? q + '개' : '없음';
      }
      const rv = accInfo.rec, uv = accInfo.up, rW = meas(rv, '400', 13), uW = meas(uv, '400', 13);
      y = accountLayout.ry[0]; rowBase(ctx, x, y, w, rh, 'nick_edit', true);
      rowLabel(ctx, x, y, w, rh, '닉네임 바꾸기', UC.text, 'normal', 24);
      kit.icon(ctx, 'chevron', x + w - 30, y + rh / 2, 20, UC.muted);
      y = accountLayout.ry[1]; rowBase(ctx, x, y, w, rh, '', true);
      rowLabel(ctx, x, y, w, rh, '서버 기록', UC.text, 'normal', rW);
      text(ctx, rv, x + w - 20, y + rh / 2 + 1, 13, UC.muted, 'right', 'normal');
      y = accountLayout.ry[2]; rowBase(ctx, x, y, w, rh, '', false);
      rowLabel(ctx, x, y, w, rh, '올리지 못한 기록', UC.text, 'normal', uW);
      text(ctx, uv, x + w - 20, y + rh / 2 + 1, 13, q > 0 ? UC.gold : UC.muted, 'right', 'normal');
      y = accountLayout.ry[3]; rowBase(ctx, x, y, w, rh, 'logout', true);
      rowLabel(ctx, x, y, w, rh, '로그아웃', UC.accent, '600', 0);
      y = accountLayout.ry[4]; rowBase(ctx, x, y, w, rh, 'delete', false);
      rowLabel(ctx, x, y, w, rh, confirmDelete ? delLabel : '계정 삭제', UC.danger, confirmDelete ? '600' : 'normal', 0);
    } else {
      // 구글 로그인 버튼은 구글 표기 관례대로 흰 바탕이다. 서버에 연결할 수 없으면 흐리게 한다.
      const gx = accountLayout.gx, gy = accountLayout.gy, gw = accountLayout.gw, pr = nPress > 0 && isPressed('glogin');
      ctx.globalAlpha = !LW.net.up ? kit.A.disabled : (pr ? kit.A.pressed : 1);
      rrect(ctx, gx, gy, gw, 50, 25);
      ctx.fillStyle = UC.white; ctx.fill();
      text(ctx, 'G', gx + 26, gy + 26, 22, '#4285f4', 'center', '800');
      text(ctx, 'Google 계정으로 로그인', gx + gw / 2 + 12, gy + 26, 17, '#1f1f1f', 'center', '600', gw - 90);
      ctx.globalAlpha = 1;
    }
    // 안내문: 게스트면 로그인 안내와 개인정보, 로그인 상태면 개인정보만
    y = accountLayout.textY;
    if (!account.loggedIn) {
      lines = wrap('guest', HELP_GUEST, 13, accountLayout.textW);
      for (k = 0; k < lines.length && y < maxY; k++) { text(ctx, lines[k], accountLayout.textX, y, 13, UC.muted, 'left', 'normal'); y += 18; }
      y += 8;
    }
    lines = wrap('priv', HELP_PRIVACY, 12, accountLayout.textW);
    for (k = 0; k < lines.length && y < maxY; k++) { text(ctx, lines[k], accountLayout.textX, y, 12, UC.faint, 'left', 'normal'); y += 17; }
    // 알림(닉네임 저장, 로그아웃 등)은 토스트로 4초 보이고 마지막 0.5초에 투명도만 줄인다
    if (account.msg) {
      const left = 4000 - (performance.now() - account.msgAt);
      if (left > 0) { kit.drawToast(ctx, account.msg, view.w / 2, accountLayout.toastY, view.w - 48, left > 500 ? 1 : left / 500, false); curFont = ''; }
    }
  }

  // ===== 오늘의 도전 화면(DAILY) =====
  // 규칙 카드(변형자 이름과 설명, 고정 줄), 남은 시간과 참가자와 내 기록, 버튼 둘(도전 시작, 오늘 순위). 세로는 위에서 아래로, 가로는 왼쪽에 카드, 오른쪽에 나머지.
  const dl = { cx: 0, x: 0, w: 0, y: 0, h: 0, nameY: 0, descY: 0, charY: 0, fixY: 0, rx: 0, rw: 0, infoY: 0, startY: 0, startW: 0, startH: 0, rankY: 0, rankW: 0, rankH: 0,
    msgY: 0, ok: false, lines: null, fix: false, guest: false,
    st: null, total: '', mine: '', mineOn: false, charName: '', charId: '', modName: '', modDesc: '' };
  const DD_ID = Object.create(null);
  (function () { for (let i = 0; i < LW.DAILY.order.length; i++) DD_ID[LW.DAILY.order[i]] = 'dd_' + LW.DAILY.order[i]; })();
  const DAILY_RULE = '맨몸, 중간 난이도, 시도 무제한';
  const DAILY_FAIL = '오늘의 도전을 불러올 수 없어요';

  function layoutDaily(MIN) {
    const view = LW.view, s = LW.safe, D = LW.daily, account = LW.account, avail = view.w - s.l - s.r, bs = Math.max(MIN, 44), ds = D.state;
    addBtn('back', s.l + 36 - bs / 2, s.t + 24 - bs / 2, bs, bs, '', 3);
    dl.ok = !!ds;
    if (!ds) return;
    // 문구는 오늘 정보가 바뀔 때만 다시 만든다
    if (dl.st !== ds) {
      const md = D.modOf(), me = ds.me;
      dl.st = ds;
      dl.modName = md ? md.name : ''; dl.modDesc = md ? md.desc : '';
      dl.fix = !!(md && md.fixedChar && ds.char);
      dl.charId = dl.fix ? ds.char : '';
      dl.charName = dl.fix ? LW.CHARACTERS[charIndex(ds.char)].name : '';
      dl.total = ds.total + '명';
      dl.mineOn = !!me;
      dl.mine = me ? LW.fmtTime(me.timeMs / 1000) + ', ' + me.rank + '위' : '아직 기록이 없어요';
    }
    dl.guest = !account.loggedIn;
    const portrait = view.portrait, top = s.t + 56;
    if (portrait) {
      dl.w = Math.min(avail - 40, 440); dl.x = s.l + (avail - dl.w) / 2; dl.cx = dl.x + dl.w / 2;
      dl.rx = dl.x; dl.rw = dl.w;
    } else {
      dl.w = Math.min(440, avail * 0.46); dl.x = s.l + 24; dl.cx = dl.x + dl.w / 2;
      dl.rx = dl.x + dl.w + 28; dl.rw = Math.min(380, view.w - s.r - 24 - dl.rx);
    }
    // 규칙 카드: 이름 22, 설명 13(줄 18), 고정 캐릭터 줄(있는 날), 규칙 한 줄 12
    dl.lines = wrap(DD_ID[ds.mod] || 'dd_', dl.modDesc, 13, dl.w - 40);
    dl.y = top; dl.nameY = dl.y + 30; dl.descY = dl.nameY + 30;
    let cy = dl.descY + dl.lines.length * 18 - 4;
    if (dl.fix) { dl.charY = cy + 24; cy = dl.charY + 24; }
    dl.fixY = cy + 14; dl.h = dl.fixY + 16 - dl.y;
    // 오른쪽(세로는 카드 아래): 정보 세 줄, 버튼 둘
    dl.infoY = portrait ? dl.y + dl.h + 24 : top + 8;
    const by = dl.infoY + 3 * 30 + 20;
    dl.startH = Math.max(MIN, 56); dl.rankH = Math.max(MIN, 48);
    dl.startW = Math.min(dl.rw, 300); dl.rankW = dl.startW;
    dl.startY = by; dl.rankY = by + dl.startH + 12;
    addBtn('dstart', dl.rx + dl.rw / 2 - dl.startW / 2, dl.startY, dl.startW, dl.startH, '', 6);
    addBtn('drank', dl.rx + dl.rw / 2 - dl.rankW / 2, dl.rankY, dl.rankW, dl.rankH, '', 6);
    dl.msgY = view.h - s.b - 22 - kit.H.toast;
  }

  function drawDaily(ctx) {
    const view = LW.view, s = LW.safe, D = LW.daily;
    let i;
    mbtn(ctx, 'glass', s.l + 16, s.t + 4, 40, 40, '', 'back', 'back');
    text(ctx, '오늘의 도전', view.w / 2, s.t + 25, 17, UC.text, 'center', '600');
    if (!dl.ok) {
      text(ctx, DAILY_FAIL, view.w / 2, view.h / 2, 15, UC.muted, 'center', 'normal', view.w - 48);
      return;
    }
    D.checkExpired();
    kit.drawSurface(ctx, 'surface', dl.x, dl.y, dl.w, dl.h, kit.R.md, false, false);
    text(ctx, dl.modName, dl.x + 20, dl.nameY, 22, UC.text, 'left', '800', dl.w - 40);
    for (i = 0; i < dl.lines.length; i++) text(ctx, dl.lines[i], dl.x + 20, dl.descY + i * 18, 13, UC.muted, 'left', 'normal');
    if (dl.fix) {
      const ico = LW.account.charIcon(dl.charId), isz = LW.account.charIconSize;
      if (ico) ctx.drawImage(ico, dl.x + 20, dl.charY - isz / 2, isz, isz);
      text(ctx, dl.charName, dl.x + 20 + isz + 8, dl.charY, 15, UC.accent, 'left', '600', dl.w - 40 - isz - 8);
    }
    text(ctx, DAILY_RULE, dl.x + 20, dl.fixY, 12, UC.faint, 'left', 'normal', dl.w - 40);
    // 남은 시간, 참가자, 오늘 내 최고
    const rows = 3;
    let y;
    for (i = 0; i < rows; i++) {
      y = dl.infoY + i * 30 + 14;
      text(ctx, i === 0 ? '남은 시간' : (i === 1 ? '참가자' : '오늘 내 최고'), dl.rx + 4, y, 13, UC.muted, 'left', 'normal');
      text(ctx, i === 0 ? D.leftStr() : (i === 1 ? dl.total : dl.mine), dl.rx + dl.rw - 4, y, 15, i === 2 && !dl.mineOn ? UC.muted : UC.text, 'right', '600', dl.rw - 100);
      if (i < rows - 1) { ctx.fillStyle = UC.line; ctx.fillRect(dl.rx, y + 15, dl.rw, 1); }
    }
    // 버튼: 게스트는 로그인으로 보낸다. 표를 기다리는 동안(최대 5초)은 "준비 중"
    mbtn(ctx, 'primary', dl.rx + dl.rw / 2 - dl.startW / 2, dl.startY, dl.startW, dl.startH, dl.guest ? '로그인하고 도전' : (D.starting() ? '준비 중' : '도전 시작'), 'dstart', dl.guest ? 'account' : 'play');
    mbtn(ctx, 'glass', dl.rx + dl.rw / 2 - dl.rankW / 2, dl.rankY, dl.rankW, dl.rankH, '오늘 순위', 'drank', 'rank');
    drawDailyMsg(ctx, dl.msgY);
  }

  // 도전 안내 글(연결 실패, 새 도전 등)은 토스트로 4초 보이고 마지막 0.5초에 투명도만 줄인다
  function drawDailyMsg(ctx, y) {
    const D = LW.daily;
    if (!D.msg) return;
    const left = 4000 - (performance.now() - D.msgAt), view = LW.view;
    if (left > 0) { kit.drawToast(ctx, D.msg, view.w / 2, y, view.w - 48, left > 500 ? 1 : left / 500, false); curFont = ''; }
  }

  // 도전 시작(DAILY 화면의 버튼): 게스트는 계정 화면으로, 아니면 표를 받고 판을 연다. 실패하면 안내 글을 보인다.
  function dailyStart() {
    const D = LW.daily, run = LW.game;
    if (!LW.account.loggedIn) { ui.acctFrom = STATE.DAILY; run.setState(STATE.ACCOUNT); return; }
    if (D.starting()) return;
    D.start().then(function (r) { if (!r.ok) dailyFail(r.why); });
  }
  function dailyFail(why) {
    const D = LW.daily, run = LW.game;
    if (why === 'busy') return;
    if (why === 'changed') {
      D.say('새 도전이 열렸어요');
      if (run.state === STATE.RESULT) run.setState(STATE.DAILY);       // 결과 화면의 다시 하기가 어제 도전이었다면 오늘 도전 화면으로 보낸다
    } else if (why === 'update') D.say('업데이트가 필요해요');
    else if (why === 'guest') D.say('다시 로그인해 주세요');
    else D.say('연결할 수 없어요');
  }
  // 결과 화면의 다시 하기: 도전 판이었으면 새 표를 받고 다시 연다(시도는 무제한), 아니면 그냥 새 판
  function retryRun() {
    const run = LW.game;
    if (run.daily && run.daily.day !== 'test') {
      if (LW.daily.starting()) return;
      LW.daily.start().then(function (r) { if (!r.ok) dailyFail(r.why); });
      return;
    }
    run.start();
  }

  // 닉네임 입력: 캔버스 UI 에서 유일한 DOM 폼. 열려 있는 동안 캔버스 입력은 무시한다.
  const nickForm = document.getElementById('nick'), nickIn = document.getElementById('nickIn');
  const nickErr = document.getElementById('nickErr');
  let nickBusy = false;
  ui.nickOpen = function () { return nickOpen; };
  ui.openNick = function () {
    if (!nickForm || nickOpen || !LW.account.loggedIn) return;
    nickOpen = true;
    nickIn.value = LW.account.nicknameSet ? LW.account.nickname : '';
    nickErr.textContent = '';
    nickForm.style.display = 'flex';
    LW.input.resetPointers();
    try { nickIn.focus(); } catch (e) { /* 무시 */ }
  };
  ui.closeNick = function () {
    if (!nickForm) return;
    nickOpen = false;
    nickForm.style.display = 'none';
    try { nickIn.blur(); } catch (e) { /* 무시 */ }
    // iOS 는 키보드가 닫힌 뒤에도 화면이 밀린 채 남을 수 있어 위치와 캔버스 크기를 다시 맞춘다(실기기 확인 필요)
    try { window.scrollTo(0, 0); LW.platform.resize(); } catch (e) { /* 무시 */ }
    LW.input.onOverlayOpen();
  };
  if (nickForm) {
    nickForm.addEventListener('submit', function (e) {
      e.preventDefault();
      if (nickBusy) return;
      nickBusy = true;
      LW.account.setNickname(nickIn.value).then(function (r) {
        nickBusy = false;
        if (r.ok) { ui.closeNick(); say('닉네임을 저장했어요'); }
        else nickErr.textContent = r.error;
      });
    });
    document.getElementById('nickCancel').addEventListener('click', function () { ui.closeNick(); });
    nickForm.addEventListener('click', function (e) { if (e.target === nickForm) ui.closeNick(); });
    nickIn.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.preventDefault(); ui.closeNick(); } });
  }

  function layoutRanking(MIN) {
    const view = LW.view, account = LW.account, h44 = Math.max(MIN, 44);
    layoutMenu();
    const cw = Math.min(menuLayout.w - 40, 520);
    rank.left = menuLayout.cx - cw / 2; rank.w = cw;
    rank.titleY = menuLayout.top + 34;
    rank.segY = menuLayout.top + 62;
    ROW_H = view.h < 620 ? 44 : 48;
    // 난이도 4칸과 생존 시간, 처치 수 2칸: 그림 높이는 36, 터치 영역은 44 이상.
    // 폭이 500 이상이면 한 줄에 나란히(난이도 62%, 사이 8), 아니면 두 줄로 쌓고 둘째 줄을 h44 + 4 내려 터치 영역이 겹치지 않게 한다.
    const wide = cw >= 500, dn = LW.DIFFICULTY.order;
    let i;
    const hasToday = !!(LW.daily && LW.daily.available()), off = hasToday ? 1 : 0, nSeg = dn.length + off;
    rank.hasToday = hasToday;
    // 오늘 칸이 사라졌으면(오프라인 등) 중간 난이도로 돌아가고, 날짜가 바뀌었으면 새 날짜의 보드를 받는다
    if (rank.diff === 'today') {
      if (!hasToday) { rank.diff = 'normal'; setRankKey(); }
      else if (rank.day !== LW.daily.state.day) { setRankKey(); fetchRank(true); }
    }
    rank.dw = wide ? Math.floor((cw - 8) * 0.62) : cw;
    rank.bw = wide ? cw - 8 - rank.dw : cw;
    rank.dx = rank.left; rank.bx = wide ? rank.left + rank.dw + 8 : rank.left;
    rank.by = wide ? rank.segY : rank.segY + h44 + 4;
    const sy = rank.segY + 18 - h44 / 2, by = rank.by + 18 - h44 / 2;
    if (hasToday) addBtn('rk_today', rank.dx, sy, rank.dw / nSeg, h44, '오늘', 12);
    for (i = 0; i < dn.length; i++) addBtn('rk_' + dn[i], rank.dx + rank.dw * (i + off) / nSeg, sy, rank.dw / nSeg, h44, LW.DIFFICULTY.names[dn[i]], 12);
    if (rank.diff !== 'today') {
      addBtn('tab_time', rank.bx, by, rank.bw / 2, h44, '생존 시간', 12);
      addBtn('tab_kills', rank.bx + rank.bw / 2, by, rank.bw / 2, h44, '처치 수', 12);
    }
    rank.stripW = Math.min(menuLayout.w - 16, cw + 24); rank.stripX = menuLayout.cx - rank.stripW / 2;
    rank.stripY = menuLayout.bottom - 8 - 56;
    if (!account.loggedIn) addBtn('account', rank.stripX, rank.stripY, rank.stripW, 56, '', 12);
    rank.top = rank.by + 36 + 8;
    rank.bottom = rank.stripY - 8;
    const n = account.boards[rank.key].rows.length;
    rank.maxScroll = Math.max(0, n * ROW_H - (rank.bottom - rank.top));
    if (rank.scroll > rank.maxScroll) rank.scroll = rank.maxScroll;
    if (rank.scroll < 0) rank.scroll = 0;
  }

  // 보드 키는 고를 때 한 번만 만든다(그리는 중에는 문자열을 만들지 않는다). 오늘이면 그날의 보드(생존 시간 하나)다.
  function setRankKey() {
    const D = LW.daily;
    if (rank.diff === 'today') {
      if (D && D.state) {
        rank.board = 'time'; rank.day = D.state.day;
        LW.account.dayBoard(rank.day);
        rank.key = LW.account.dayKey(rank.day);
        return;
      }
      rank.diff = 'normal';
    }
    rank.key = LW.account.boardKey(rank.board, rank.diff);
  }
  // 순위 화면을 연다. diff가 'today'면 오늘 보드, 빈 문자열이면 설정 난이도(들어올 때는 설정 난이도로 맞춘다).
  function openRanking(diff) {
    rank.board = 'time';
    rank.diff = diff === 'today' ? 'today' : (LW.DIFFICULTY[LW.settings.difficulty] ? LW.settings.difficulty : 'normal');
    setRankKey();
    LW.game.setState(STATE.RANKING);
    fetchRank(true);
  }
  const rkFetchAt = Object.create(null);     // 보드 키별로 마지막 조회를 시작한 시각(ms)
  // 고른 난이도의 두 보드만 받는다. force 가 아니면 30초 안에 받은 보드는 건너뛴다.
  function fetchRank(force) {
    const account = LW.account, now = Date.now(), bs = ['time', 'kills'];
    let i, k;
    if (rank.diff === 'today') {
      k = account.dayKey(rank.day);
      if (force || now - (rkFetchAt[k] || 0) >= 30000) { rkFetchAt[k] = now; account.fetchDayBoard(rank.day); }
      return;
    }
    for (i = 0; i < 2; i++) {
      k = account.boardKey(bs[i], rank.diff);
      if (!force && now - (rkFetchAt[k] || 0) < 30000) continue;
      rkFetchAt[k] = now;
      account.fetchBoard(bs[i], rank.diff);
    }
  }
  ui.rankSnap = function (diff, fake) {      // 자동 검사: 난이도를 맞추고 가짜 보드를 넣는다(저장하지 않는다)
    rank.diff = diff === 'today' || LW.DIFFICULTY[diff] ? diff : 'normal'; setRankKey();
    if (fake && rank.diff === 'today') { LW.account.injectDayBoard(rank.day, fake); return; }
    if (fake) { LW.account.injectBoard('time', rank.diff, fake); LW.account.injectBoard('kills', rank.diff, fake); }
  };

  const rkStat = { f: -1, st: false, board: '', str: '' };
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function rankStatus(b) {
    if (b.loading) return '불러오는 중';
    if (rkStat.f !== b.fetchedAt || rkStat.st !== b.stale || rkStat.board !== rank.key) {
      rkStat.f = b.fetchedAt; rkStat.st = b.stale; rkStat.board = rank.key;
      let at = '';
      if (b.fetchedAt) { const d = new Date(b.fetchedAt); at = pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
      if (b.stale) rkStat.str = at ? '오프라인: 저장된 순위표 (갱신 ' + at + ')' : '오프라인: 저장된 순위표가 없어요';
      else rkStat.str = '갱신 ' + at;
    }
    return rkStat.str;
  }

  const RK_DIFF_LABELS = LW.DIFFICULTY.order.map(function (d) { return LW.DIFFICULTY.names[d]; });
  const RK_DIFF_LABELS_T = ['오늘'].concat(RK_DIFF_LABELS);
  const rkToday = { mod: '', left: '', str: '' };
  const RK_BOARD_LABELS = ['생존 시간', '처치 수'];
  const K_ROWHI = 'rgba(224,65,74,0.10)';
  const rkMe = { raw: null, board: '', rank: '', val: '', rankW: 0 };
  function drawRanking(ctx, run) {
    const account = LW.account;
    let i;
    const b = account.boards[rank.key], rows = b.rows, n = rows.length;
    const cx = rank.left, cw = rank.w, top = rank.top, h = rank.bottom - rank.top;
    drawMenuBg(ctx);
    text(ctx, '순위', cx, rank.titleY, 30, UC.bone, 'left', '800');
    text(ctx, rankStatus(b), cx + cw, rank.titleY + 6, 12, b.stale ? UC.danger : UC.muted, 'right', 'normal', cw - 90);
    if (rank.hasToday) kit.drawSegmented(ctx, rank.dx, rank.segY, rank.dw, RK_DIFF_LABELS_T, rank.diff === 'today' ? 0 : LW.DIFFICULTY.order.indexOf(rank.diff) + 1, false);
    else kit.drawSegmented(ctx, rank.dx, rank.segY, rank.dw, RK_DIFF_LABELS, LW.DIFFICULTY.order.indexOf(rank.diff), false);
    if (rank.diff === 'today') {
      // 둘째 줄 자리에 오늘의 규칙 한 줄(남은 시간은 초가 바뀔 때만 문자열을 다시 만든다)
      const D = LW.daily, md = D.modOf(), lf = D.leftStr();
      D.checkExpired();
      if (rkToday.mod !== (md ? md.name : '') || rkToday.left !== lf) { rkToday.mod = md ? md.name : ''; rkToday.left = lf; rkToday.str = '오늘의 규칙: ' + rkToday.mod + ', 남은 ' + lf; }
      text(ctx, rkToday.str, rank.bx + rank.bw / 2, rank.by + 19, 13, UC.muted, 'center', 'normal', rank.bw);
    } else kit.drawSegmented(ctx, rank.bx, rank.by, rank.bw, RK_BOARD_LABELS, rank.board === 'time' ? 0 : 1, false);
    curFont = '';

    if (n === 0) {
      text(ctx, b.loading ? '불러오는 중' : (b.stale ? '오프라인이에요' : '아직 기록이 없어요'), menuLayout.cx, top + h / 2, 15, UC.muted, 'center', 'normal');
    } else {
      ctx.save();
      ctx.beginPath(); ctx.rect(cx, top, cw, h); ctx.clip();
      const first = Math.max(0, Math.floor(rank.scroll / ROW_H)), last = Math.min(n - 1, Math.ceil((rank.scroll + h) / ROW_H));
      let ry, mid;
      for (i = first; i <= last; i++) {
        ry = top + i * ROW_H - rank.scroll;
        if (rows[i].mine) { ctx.fillStyle = K_ROWHI; ctx.fillRect(cx, ry, cw, ROW_H); }
        ctx.fillStyle = UC.line; ctx.fillRect(cx, ry + ROW_H - 1, cw, 1);
      }
      // 칸(열)마다 모아서 그려 글꼴 전환을 줄인다
      for (i = first; i <= last; i++) text(ctx, rows[i].rank, cx + 28, top + i * ROW_H - rank.scroll + ROW_H / 2, 15, UC.text, 'right', '800');
      let ico;
      const isz = account.charIconSize;
      for (i = first; i <= last; i++) {
        ico = account.charIcon(rows[i].char);
        if (ico) ctx.drawImage(ico, cx + 38, top + i * ROW_H - rank.scroll + (ROW_H - isz) / 2, isz, isz);
      }
      for (i = first; i <= last; i++) {
        mid = top + i * ROW_H - rank.scroll + ROW_H / 2;
        text(ctx, rows[i].name, cx + (rows[i].char ? 76 : 40), mid - 8, 15, rows[i].mine ? UC.accent : UC.text, 'left', rows[i].mine ? '600' : 'normal', cw - (rows[i].char ? 76 : 40) - 90);
      }
      for (i = first; i <= last; i++) {
        mid = top + i * ROW_H - rank.scroll + ROW_H / 2;
        text(ctx, rows[i].sub, cx + (rows[i].char ? 76 : 40), mid + 10, 12, rows[i].dawn ? UC.gold : UC.muted, 'left', 'normal', cw - (rows[i].char ? 76 : 40) - 90);
      }
      for (i = first; i <= last; i++) text(ctx, rows[i].val, cx + cw, top + i * ROW_H - rank.scroll + ROW_H / 2, 15, UC.text, 'right', '600');
      ctx.restore();
      curFont = '';             // restore 가 ctx.font 를 되돌렸으니 text() 의 글꼴 기억도 지운다
    }
    drawMeStrip(ctx, b);
    drawTabBar(ctx, run);
  }

  // 내 순위 띠: 게스트는 로그인 안내(누르면 계정 화면), 기록이 있으면 순위, 캐릭터 그림, 이름, 값
  function drawMeStrip(ctx, b) {
    const account = LW.account, x = rank.stripX, y = rank.stripY, w = rank.stripW, cy = y + 28, me = b.raw && b.raw.me;
    kit.drawSurface(ctx, 'mini', x, y, w, 56, kit.R.md, !account.loggedIn && nPress > 0 && isPressed('account'), false);
    if (!account.loggedIn) {
      text(ctx, '로그인하면 순위에 오를 수 있어요', x + 16, cy, 15, UC.text, 'left', 'normal', w - 60);
      kit.icon(ctx, 'chevron', x + w - 24, cy, 20, UC.muted);
      return;
    }
    if (!b.hasMe || !me) { text(ctx, '아직 순위에 오른 기록이 없어요', x + 16, cy, 15, UC.muted, 'left', 'normal', w - 32); return; }
    if (rkMe.raw !== b.raw || rkMe.board !== rank.key) {
      rkMe.raw = b.raw; rkMe.board = rank.key;
      rkMe.rank = me.rank + '위';
      rkMe.val = rank.board === 'time' ? LW.fmtTime(me.timeMs / 1000) : String(me.kills);
      rkMe.rankW = Math.ceil(kit.measure(rkMe.rank, '800', 17));
    }
    text(ctx, rkMe.rank, x + 16, cy, 17, UC.text, 'left', '800');
    let ix = x + 16 + rkMe.rankW + 10;
    const ico = account.charIcon(LW.curChar().id);
    if (ico) { ctx.drawImage(ico, ix, cy - account.charIconSize / 2, account.charIconSize, account.charIconSize); ix += account.charIconSize + 8; }
    text(ctx, account.nickname, ix, cy, 15, UC.accent, 'left', '600', x + w - 16 - 80 - ix);
    text(ctx, rkMe.val, x + w - 16, cy, 17, UC.text, 'right', '600');
  }

  // ===== 성장(GROWTH) =====
  // 위쪽 머리(제목, 재화 칩, 밝기 줄, 강화와 재주 구획 선택) 아래에 강화 탭 또는 재주 탭이 놓인다. 나가는 길은 아래 탭 바다.
  // 구매와 배우기는 LW.meta.set 으로 쓴다(로그인 상태면 못 올린 구매로 적어 서버에 올리고, 아니면 이 기기의 게스트 성장에 쓴다).
  const MT = LW.META, UPK = MT.UP, TREEK = MT.TREE;
  ui.growTab = 'up';                       // 'up' 강화, 'tree' 재주, 'relic' 유물
  const growthLayout = {
    sel: '', ch: 0,                        // 고른 재주 칸 id, 캐릭터 가지 탭(캐릭터 번호)
    x: 0, w: 0, titleY: 0, chipX: 0, chipY: 0, statY: 0, statW: 0, segX: 0, segY: 0, segW: 0, top: 0,
    cols: 1, colW: 0, rowH: 64, ux: [], uy: [], pureY: 0,
    nx: Object.create(null), ny: Object.create(null), ns: 56, colPitch: 0, labelY: 0, P: 0, gridTop: 0,
    cx: 0, cnx: [0, 0, 0], cny: 0, cns: 56, dx: 0, dy: 0, dw: 0, dh: 0, bty: 0, bth: 44, lblX: 0, lblY: 0, cSegX: 0, cSegY: 0, cSegW: 0, nSeg: 2
  };
  let confirmTree = false;                 // "모두 되돌리기"를 한 번 눌렀는지
  const UP_BTN = [], TN_BTN = Object.create(null), TR_KEY = Object.create(null), GC_BTN = ['gc0', 'gc1', 'gc2', 'gc3'];
  const UP_COLOR = ['#e08a7a', '#e6b35a', '#7ec8e3', '#9bd68f', '#f2d36b', '#d98fc4', '#8fa8e6', '#ffb14d'];   // 그림이 생기기 전까지 쓰는 색 판
  const BR_NAMES = { a: '불꽃', b: '깃', c: '살림' }, BR_COL = { a: 0, b: 1, c: 2 };
  const GC_NAMES = [], GR_TABS = ['강화', '재주'], GR_TABS3 = ['강화', '재주', '유물'], GR_TAB_IDS = ['g_up', 'g_tree', 'g_relic'];
  const K_NODE_ON = 'rgba(255,211,77,0.18)', K_LINK_ON = 'rgba(255,211,77,0.55)';
  (function () {
    let i;
    for (i = 0; i < UPK.length; i++) { UP_BTN.push('up_' + UPK[i].id); growthLayout.ux.push(0); growthLayout.uy.push(0); }
    for (i = 0; i < TREEK.length; i++) { TN_BTN[TREEK[i].id] = 'tn_' + TREEK[i].id; TR_KEY[TREEK[i].id] = 'tr_' + TREEK[i].id; growthLayout.nx[TREEK[i].id] = 0; growthLayout.ny[TREEK[i].id] = 0; }
    for (i = 0; i < LW.CHARACTERS.length; i++) GC_NAMES.push(LW.CHARACTERS[i].name);
  })();

  // 화면에 보이는 값은 성장 상태가 바뀔 때만 다시 만든다(LW.meta.set 과 cur 는 바뀐 때만 새 객체를 돌려주므로 객체가 바뀌면 바뀐 것이다)
  const growthInfo = { st: null, runs: -1, coins: '', lvStr: '', luxStr: '', frac: 0, feLeft: 0, feStr: '', dot: false, learned: Object.create(null),
    nLearned: 0, up: [], br: { a: '', b: '', c: '' } };
  for (let gu = 0; gu < UPK.length; gu++) growthInfo.up.push({ lv: 0, cost: 0, costStr: '', eff: '', can: false });

  // n단계 합의 문구(부호와 단위 포함)
  function upVal(u, n) {
    const v = u.per * n;
    if (u.id === 'hp' || u.id === 'oil') return '+' + Math.round(v);
    if (u.id === 'cool') return '-' + Math.round(v * 100) + '%';
    if (u.id === 'regen') return '+' + v.toFixed(2) + '/초';
    return '+' + Math.round(v * 100) + '%';
  }
  // 배울 수 있는 칸인가(깃털 수는 보지 않는다)
  function learnable(t) {
    return !growthInfo.learned[t.id] && (!t.char || LW.charUnlocked(t.char)) && (t.prev === '' || growthInfo.learned[t.prev] === true);
  }
  function refreshGrow() {
    const st = LW.meta.cur(), runs = LW.records.runs;
    let i, u, inf, lv, any = false, k, t;
    if (growthInfo.st === st && growthInfo.runs === runs) return;
    growthInfo.st = st; growthInfo.runs = runs;
    growthInfo.coins = fmtNum(st.coins);
    const L = MT.levelOf(st.xp), base = MT.xpToLevel(L), next = MT.xpToLevel(L + 1);
    growthInfo.lvStr = '밝기 ' + L + (L >= MT.lvMax ? ' (최대)' : '');
    growthInfo.luxStr = L >= MT.lvMax ? '빛 ' + fmtNum(st.xp) : '빛 ' + (st.xp - base) + '/' + (next - base);
    growthInfo.frac = L >= MT.lvMax ? 1 : (st.xp - base) / (next - base);
    for (k in growthInfo.learned) delete growthInfo.learned[k];
    for (i = 0; i < st.tree.length; i++) growthInfo.learned[st.tree[i]] = true;
    growthInfo.nLearned = st.tree.length;
    growthInfo.feLeft = Math.max(0, MT.feathersOf(st.xp) - st.tree.length);
    growthInfo.feStr = '깃털 ' + growthInfo.feLeft;
    for (i = 0; i < UPK.length; i++) {
      u = UPK[i]; inf = growthInfo.up[i]; lv = st.up[u.id] || 0;
      inf.lv = lv; inf.cost = MT.upCost(u.id, lv);
      inf.costStr = String(inf.cost);
      inf.can = inf.cost > 0 && st.coins >= inf.cost;
      inf.eff = u.unit + ' ' + (lv > 0 ? upVal(u, lv) : '아직 없음') + (lv < MT.UP_MAX ? ', 다음 ' + upVal(u, 1) : ', 최대');
      if (inf.can) any = true;
    }
    const cnt = { a: 0, b: 0, c: 0 };
    for (i = 0; i < TREEK.length; i++) {
      t = TREEK[i];
      if (growthInfo.learned[t.id] && cnt[t.br] !== undefined) cnt[t.br]++;
      if (growthInfo.feLeft > 0 && learnable(t)) any = true;
    }
    growthInfo.br.a = BR_NAMES.a + ' ' + cnt.a + '/6'; growthInfo.br.b = BR_NAMES.b + ' ' + cnt.b + '/6'; growthInfo.br.c = BR_NAMES.c + ' ' + cnt.c + '/6';
    // 첫 판을 마치기 전에는 점을 켜지 않는다(첫 실행에서 시작 버튼보다 눈에 띄지 않게)
    growthInfo.dot = runs > 0 && any;
  }

  // 구매, 배우기, 되돌리기, 탭과 칸 고르기. 성장 상태는 새 객체로 만들어 LW.meta.set 에 넘긴다.
  function setMeta(coins, up, tree, treeRev) {
    const st = LW.meta.cur();
    LW.meta.set({ coins: coins, xp: st.xp, up: up, tree: tree, treeRev: treeRev });
    refreshGrow();
  }
  function buyUp(id) {
    const st = LW.meta.cur(), lv = st.up[id] || 0, cost = MT.upCost(id, lv), up = {};
    let k;
    if (cost <= 0 || st.coins < cost) return;
    for (k in st.up) up[k] = st.up[k];
    up[id] = lv + 1;
    setMeta(st.coins - cost, up, st.tree, st.treeRev);
  }
  // 0 배울 수 있음, 1 이미 배움, 2 앞 칸이 없음, 3 깃털이 없음, 4 잠긴 등불지기, 5 고른 칸 없음
  function learnWhy(t) {
    if (!t) return 5;
    if (growthInfo.learned[t.id]) return 1;
    if (t.char && !LW.charUnlocked(t.char)) return 4;
    if (t.prev !== '' && !growthInfo.learned[t.prev]) return 2;
    if (growthInfo.feLeft <= 0) return 3;
    return 0;
  }
  const LEARN_LABEL = ['배우기 (깃털 1)', '배웠어요', '앞 칸 먼저', '깃털이 없어요', '잠긴 등불지기', '칸을 골라요'];
  const LEARN_NOTE = ['', '이미 배운 칸이에요', '앞 칸을 먼저 배워야 해요', '남은 깃털이 없어요', '', ''];
  function growAct(id) {
    const st = LW.meta.cur();
    let t, tree;
    refreshGrow();
    if (id === 'g_up' || id === 'g_tree' || id === 'g_relic') { ui.growTab = id === 'g_up' ? 'up' : (id === 'g_tree' ? 'tree' : 'relic'); confirmTree = false; return; }
    if (id.indexOf('rl_') === 0) { relicAct(id); return; }
    if (id.indexOf('up_') === 0) { buyUp(id.slice(3)); return; }
    if (id.indexOf('tn_') === 0) { growthLayout.sel = id.slice(3); confirmTree = false; return; }
    if (id.indexOf('gc') === 0) {
      growthLayout.ch = id.charCodeAt(2) - 48; confirmTree = false;
      t = MT.TREE_BY_ID[growthLayout.sel];
      if (t && t.char) growthLayout.sel = '';
      return;
    }
    if (id === 'tree_learn') {
      t = MT.TREE_BY_ID[growthLayout.sel];
      if (learnWhy(t) !== 0) return;
      tree = st.tree.slice(); tree.push(t.id);
      setMeta(st.coins, st.up, tree, Date.now());
      return;
    }
    if (id === 'tree_reset') {
      if (st.tree.length === 0) return;
      if (!confirmTree) { confirmTree = true; return; }
      confirmTree = false;
      setMeta(st.coins, st.up, [], Date.now());
    }
  }
  // 자동 검사용: 탭, 고른 칸, 캐릭터 가지를 정해 화면을 찍을 수 있게 한다
  ui.growSnap = function (tab, sel, ch) { ui.growTab = tab; growthLayout.sel = sel || ''; growthLayout.ch = ch || 0; confirmTree = false; if (tab === 'relic') rl.sel = RLD.BY_ID[sel] ? sel : ''; };

  // 자리 잡기. 세로 화면은 공통 갈래 3열 아래에 캐릭터 가지와 설명 칸을 두고,
  // 가로 화면은 왼쪽에 공통 3열, 오른쪽에 캐릭터 가지와 설명 칸을 둔다. 강화는 세로 1열, 가로 2열이다.
  function layoutGrowth(MIN) {
    const view = LW.view, h44 = Math.max(MIN, 44);
    let i, j, t;
    layoutMenu();
    refreshGrow();
    growthLayout.w = view.portrait ? Math.min(menuLayout.w - 40, 520) : menuLayout.w - 40;
    growthLayout.x = menuLayout.cx - growthLayout.w / 2;
    growthLayout.chipX = growthLayout.x + growthLayout.w - 96;
    // 제목 줄: 왼쪽 제목, 가운데 강화와 재주 구획 선택, 오른쪽 재화 칩. 그 아래에 밝기 줄.
    growthLayout.titleY = menuLayout.top + (view.portrait ? 36 : 30); growthLayout.statY = menuLayout.top + (view.portrait ? 62 : 56); growthLayout.statW = view.portrait ? growthLayout.w : Math.min(growthLayout.w, 460);
    // 구획 선택: 유물이 있으면 3칸이다. 세로 화면은 제목과 재화 칩 사이(칸 폭 78 단위)에, 가로 화면은 가운데에 둔다.
    growthLayout.nSeg = relicShown() ? 3 : 2;
    if (growthLayout.nSeg === 2 && ui.growTab === 'relic') ui.growTab = 'up';
    if (growthLayout.nSeg === 3) { growthLayout.segW = view.portrait ? 240 : 270; growthLayout.segX = view.portrait ? growthLayout.chipX - 8 - growthLayout.segW : menuLayout.cx - growthLayout.segW / 2; }
    else { growthLayout.segW = 200; growthLayout.segX = menuLayout.cx - 100; }
    growthLayout.segY = growthLayout.titleY - 18;
    const ct = growthLayout.statY + 40 + 8;
    growthLayout.chipY = growthLayout.titleY - 18;
    growthLayout.top = ct;
    const half = Math.floor((growthLayout.segW - 4) / growthLayout.nSeg);
    for (i = 0; i < growthLayout.nSeg; i++) addBtn(GR_TAB_IDS[i], growthLayout.segX + 2 + i * half, growthLayout.segY + 18 - h44 / 2, half, h44, GR_TABS3[i], 12);
    if (ui.growTab === 'up') {
      const pureH = 56, per = view.portrait ? 8 : 4, avail = menuLayout.bottom - 8 - ct - pureH - 8;
      growthLayout.cols = view.portrait ? 1 : 2;
      growthLayout.rowH = Math.max(52, h44, Math.min(64, Math.floor(avail / per)));      // 강화 줄 터치 영역(h44)이 이웃 줄과 겹치지 않게 한다
      growthLayout.colW = growthLayout.cols === 1 ? growthLayout.w : (growthLayout.w - 24) / 2;
      for (i = 0; i < 8; i++) {
        j = (i / per) | 0;
        growthLayout.ux[i] = growthLayout.x + j * (growthLayout.colW + 24); growthLayout.uy[i] = ct + (i - j * per) * growthLayout.rowH;
        addBtn(UP_BTN[i], growthLayout.ux[i] + growthLayout.colW - 20 - 96, growthLayout.uy[i] + growthLayout.rowH / 2 - h44 / 2, 96, h44, '', 3);
      }
      growthLayout.pureY = ct + per * growthLayout.rowH + 8;
      addBtn('pure', growthLayout.x, growthLayout.pureY, growthLayout.w, Math.max(MIN, pureH), '', 3);
      return;
    }
    if (ui.growTab === 'relic') { layoutRelics(MIN, ct, h44); return; }
    // 재주 탭
    const gridTop = ct + 20;
    let P, charTop, ci;
    const c = LW.CHARACTERS[growthLayout.ch] || LW.CHARACTERS[0];
    let rx, rw;
    if (view.portrait) {
      growthLayout.colPitch = Math.min(140, growthLayout.w / 3); growthLayout.cx = menuLayout.cx;
      P = Math.max(48, Math.min(72, Math.floor((menuLayout.bottom - gridTop - (8 + 44 + 4 + 60 + 4 + 140 + 8)) / 6)));
      growthLayout.ns = Math.max(44, Math.min(56, P - 8));
      charTop = gridTop + 6 * P + 8;
      growthLayout.cSegX = growthLayout.x; growthLayout.cSegW = growthLayout.w; growthLayout.cSegY = charTop + 4;
      growthLayout.cny = charTop + 44 + 4 + 30;
      growthLayout.dx = growthLayout.x; growthLayout.dw = growthLayout.w; growthLayout.dy = charTop + 44 + 4 + 60 + 4; growthLayout.dh = Math.max(112, Math.min(150, menuLayout.bottom - 8 - growthLayout.dy));
      growthLayout.lblX = growthLayout.x + 50; growthLayout.lblY = growthLayout.cny;
      for (i = 0; i < 3; i++) growthLayout.cnx[i] = growthLayout.x + 128 + i * 76;
      growthLayout.cns = 56;
    } else {
      growthLayout.colPitch = 104; growthLayout.cx = growthLayout.x + 156;
      P = Math.max(48, Math.min(64, Math.floor((menuLayout.bottom - 8 - gridTop) / 6)));
      growthLayout.ns = Math.max(44, Math.min(56, P - 6));
      rx = growthLayout.x + 312 + 24; rw = growthLayout.x + growthLayout.w - rx;
      growthLayout.cSegX = rx; growthLayout.cSegW = Math.min(rw, 380); growthLayout.cSegY = ct + 4;
      growthLayout.cny = ct + 44 + 8 + 30;
      growthLayout.dx = rx; growthLayout.dw = rw; growthLayout.dy = ct + 44 + 8 + 60 + 8; growthLayout.dh = Math.max(120, menuLayout.bottom - 8 - growthLayout.dy);
      growthLayout.lblX = rx + 50; growthLayout.lblY = growthLayout.cny;
      for (i = 0; i < 3; i++) growthLayout.cnx[i] = rx + 128 + i * 76;
      growthLayout.cns = 52;
    }
    growthLayout.P = P; growthLayout.gridTop = gridTop; growthLayout.labelY = ct + 10;
    const ts = Math.max(MIN, growthLayout.ns);
    // 공통 18칸: 열은 갈래, 줄은 칸 번호
    for (i = 0; i < TREEK.length; i++) {
      t = TREEK[i];
      if (t.char) continue;
      growthLayout.nx[t.id] = growthLayout.cx + (BR_COL[t.br] - 1) * growthLayout.colPitch;
      growthLayout.ny[t.id] = gridTop + P * (t.id.charCodeAt(1) - 49) + P / 2;
      addBtn(TN_BTN[t.id], growthLayout.nx[t.id] - ts / 2, growthLayout.ny[t.id] - Math.min(ts, P) / 2, ts, Math.min(ts, P), '', 4);      // 세로는 줄 간격 안으로 자른다
    }
    // 캐릭터 가지 탭 4개
    const n2 = LW.CHARACTERS.length; const cwSeg = Math.floor((growthLayout.cSegW - 4) / n2);
    for (i = 0; i < n2; i++) addBtn(GC_BTN[i], growthLayout.cSegX + 2 + i * cwSeg, growthLayout.cSegY + 18 - h44 / 2, cwSeg, h44, '', 12);
    // 캐릭터 가지 칸 3개
    ci = 0; const cs = Math.max(MIN, growthLayout.cns);
    for (i = 0; i < TREEK.length; i++) {
      t = TREEK[i];
      if (t.char !== c.id) continue;
      growthLayout.nx[t.id] = growthLayout.cnx[ci++]; growthLayout.ny[t.id] = growthLayout.cny;
      addBtn(TN_BTN[t.id], growthLayout.nx[t.id] - cs / 2, growthLayout.cny - cs / 2, cs, cs, '', 4);
    }
    // 설명 칸의 버튼 둘(그림은 높이 44, 터치 영역은 44 CSS px 이상)
    growthLayout.bth = h44; growthLayout.bty = growthLayout.dy + growthLayout.dh - 10 - h44;
    addBtn('tree_learn', growthLayout.dx + 16, growthLayout.bty, 176, h44, '', 3);
    addBtn('tree_reset', growthLayout.dx + growthLayout.dw - 16 - 150, growthLayout.bty, 150, h44, '', 3);
  }

  // 재화 칩: 불씨 아이콘과 숫자. 폭 96, 높이 36.
  function drawCoinChip(ctx, x, y, pressed) {
    kit.drawSurface(ctx, 'roundFlat', x, y, 96, 36, 18, !!pressed, false);
    kit.icon(ctx, 'ember', x + 22, y + 18, 18, UC.gold);
    text(ctx, growthInfo.coins, x + 38, y + 19, 15, UC.text, 'left', '600', 96 - 38 - 12);
  }

  function drawGrowStats(ctx) {
    const x = growthLayout.x, w = growthLayout.statW, y = growthLayout.statY, bw = w - 100;
    text(ctx, growthInfo.lvStr, x, y + 10, 16, UC.text, 'left', '600');
    text(ctx, growthInfo.feStr, x + w, y + 10, 15, UC.gold, 'right', '600');
    ctx.fillStyle = UF.track; ctx.fillRect(x, y + 27, bw, 6);
    ctx.fillStyle = UC.gold; ctx.fillRect(x, y + 27, Math.round(bw * growthInfo.frac), 6);
    text(ctx, growthInfo.luxStr, x + w, y + 30, 12, UC.muted, 'right', 'normal');
  }

  function drawGrowUp(ctx) {
    let i, u, inf, x, y;
    const w = growthLayout.colW, h = growthLayout.rowH;
    let mid, cx, tr, j;
    const last = growthLayout.cols === 1 ? 7 : 3;
    let ico, bx;
    for (i = 0; i < UPK.length; i++) {
      u = UPK[i]; inf = growthInfo.up[i]; x = growthLayout.ux[i]; y = growthLayout.uy[i]; mid = y + h / 2;
      if (i !== last && i !== 7) { ctx.fillStyle = UC.line; ctx.fillRect(x + 20, y + h - 1, w - 20, 1); }
      // 그림이 아직 없어 색 판에 불씨 선 아이콘을 얹는다(js/art/icons.js에 up_<id> 그림이 생기면 그것을 쓴다)
      cx = x + 38;
      ico = 'up_' + u.id;
      if (LW.ART && LW.ART.icons && LW.ART.icons[ico]) kit.itemIcon(ctx, ico, 'passive', cx, mid, 36);
      else {
        kit.drawSurface(ctx, 'slotUsed', cx - 18, mid - 18, 36, 36, 10, false, false);
        kit.icon(ctx, 'ember', cx, mid, 20, UP_COLOR[i]);
      }
      tr = x + w - 20 - 96 - 12;
      text(ctx, u.name, x + 68, mid - 11, 16, UC.text, 'left', '600', tr - 68 - x - 64);
      for (j = 0; j < MT.UP_MAX; j++) {
        ctx.fillStyle = j < inf.lv ? UC.gold : UF.track;
        ctx.beginPath(); ctx.arc(tr - 4 - (MT.UP_MAX - 1 - j) * 12, mid - 11, 4, 0, TAU); ctx.fill();
      }
      text(ctx, inf.eff, x + 68, mid + 11, 13, UC.muted, 'left', 'normal', tr - x - 68);
      bx = x + w - 20 - 96;
      if (inf.cost <= 0) kit.button(ctx, 'ghost', bx, mid - 20, 96, 40, '끝', { disabled: true });
      else kit.button(ctx, 'glass', bx, mid - 20, 96, 40, inf.costStr, { icon: 'ember', pressed: nPress > 0 && isPressed(UP_BTN[i]), disabled: !inf.can });
      curFont = '';
    }
    // 맨몸 도전: 켜면 성장 없이 하고 순위에 오른다
    kit.drawSurface(ctx, 'surface', growthLayout.x, growthLayout.pureY, growthLayout.w, 56, kit.R.md, nPress > 0 && isPressed('pure'), false);
    text(ctx, '맨몸 도전', growthLayout.x + 20, growthLayout.pureY + 21, 16, UC.text, 'left', '600');
    text(ctx, '켜면 성장 없이 하고 순위에 올라요', growthLayout.x + 20, growthLayout.pureY + 40, 12, UC.muted, 'left', 'normal', growthLayout.w - 20 - 46 - 32);
    kit.drawSwitch(ctx, growthLayout.x + growthLayout.w - 20 - 46, growthLayout.pureY + 14, !!LW.settings.pure, false);
  }

  // 칸 하나: 배운 칸은 금색, 배울 수 있는 칸은 진홍 테두리, 잠긴 칸은 어둡게. 고른 칸은 흰 고리.
  function drawNode(ctx, t, label, lock) {
    const x = growthLayout.nx[t.id], y = growthLayout.ny[t.id], ns = t.char ? growthLayout.cns : growthLayout.ns, on = growthInfo.learned[t.id] === true;
    const open = !on && !lock && (t.prev === '' || growthInfo.learned[t.prev] === true);
    if (!on && !open) ctx.globalAlpha = kit.A.locked;
    ctx.beginPath(); ctx.arc(x, y, ns / 2, 0, TAU);
    ctx.fillStyle = on ? K_NODE_ON : UC.elev2; ctx.fill();
    ctx.lineWidth = on || open ? 2 : 1;
    ctx.strokeStyle = on ? UC.gold : (open ? UC.accent : UC.lineStrong);
    ctx.stroke();
    text(ctx, label, x, y + 1, 17, on ? UC.gold : UC.text, 'center', '600');
    ctx.globalAlpha = 1;
    if (growthLayout.sel === t.id) kit.drawFocus(ctx, x - ns / 2, y - ns / 2, ns, ns, ns / 2);
  }
  // 이음선은 두 칸의 가장자리 사이에만 긋는다(반투명한 칸 뒤로 비치지 않게)
  function link(ctx, a, b) {
    const ax = growthLayout.nx[a.id], ay = growthLayout.ny[a.id], dx = growthLayout.nx[b.id] - ax, dy = growthLayout.ny[b.id] - ay, d = Math.sqrt(dx * dx + dy * dy);
    const r = (a.char ? growthLayout.cns : growthLayout.ns) / 2 + 1;
    if (d <= r * 2) return;
    ctx.strokeStyle = growthInfo.learned[a.id] === true && growthInfo.learned[b.id] === true ? K_LINK_ON : UC.lineStrong;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(ax + dx / d * r, ay + dy / d * r); ctx.lineTo(ax + dx - dx / d * r, ay + dy - dy / d * r); ctx.stroke();
  }

  function drawGrowTree(ctx) {
    let i, t;
    const c = LW.CHARACTERS[growthLayout.ch] || LW.CHARACTERS[0], cok = LW.charUnlocked(c.id);
    let nc = 0;
    text(ctx, growthInfo.br.a, growthLayout.cx - growthLayout.colPitch, growthLayout.labelY, 13, UC.muted, 'center', '600');
    text(ctx, growthInfo.br.b, growthLayout.cx, growthLayout.labelY, 13, UC.muted, 'center', '600');
    text(ctx, growthInfo.br.c, growthLayout.cx + growthLayout.colPitch, growthLayout.labelY, 13, UC.muted, 'center', '600');
    // 이음선을 먼저 그린 뒤 칸을 그린다
    for (i = 0; i < TREEK.length; i++) {
      t = TREEK[i];
      if (!t.char && t.prev !== '') link(ctx, MT.TREE_BY_ID[t.prev], t);
    }
    for (i = 0; i < TREEK.length; i++) { t = TREEK[i]; if (!t.char) drawNode(ctx, t, String(t.id.charCodeAt(1) - 48), false); }
    // 캐릭터 가지
    kit.drawSegmented(ctx, growthLayout.cSegX, growthLayout.cSegY, growthLayout.cSegW, GC_NAMES, growthLayout.ch, false);
    curFont = '';
    for (i = 0; i < TREEK.length; i++) {
      t = TREEK[i];
      if (t.char !== c.id) continue;
      if (t.prev !== '') link(ctx, MT.TREE_BY_ID[t.prev], t);
      drawNode(ctx, t, String(++nc), !cok);
    }
    if (!cok) ctx.globalAlpha = kit.A.locked;
    kit.itemIcon(ctx, 'skill_' + c.id, 'skill', growthLayout.lblX, growthLayout.lblY - 9, 30);
    text(ctx, c.skill.name, growthLayout.lblX, growthLayout.lblY + 20, 12, UC.muted, 'center', 'normal', 88);
    ctx.globalAlpha = 1;
    drawGrowDesc(ctx, c);
  }

  // 설명 칸: 이름, 효과(줄바꿈), 상태, 배우기와 모두 되돌리기
  function drawGrowDesc(ctx, c) {
    const t = MT.TREE_BY_ID[growthLayout.sel], x = growthLayout.dx, y = growthLayout.dy, w = growthLayout.dw, why = learnWhy(t);
    let lines, k, ly;
    const by = growthLayout.bty + (growthLayout.bth - 44) / 2;
    kit.drawSurface(ctx, 'surface', x, y, w, growthLayout.dh, kit.R.md, false, false);
    ly = y + 48;
    if (!t) text(ctx, '칸을 눌러 효과를 확인해요', x + 16, y + 24, 15, UC.muted, 'left', 'normal', w - 32);
    else {
      text(ctx, t.name, x + 16, y + 24, 17, UC.text, 'left', '600', w - 32);
      lines = wrap(TR_KEY[t.id], t.desc, 13, w - 32);
      for (k = 0; k < lines.length && ly < by - 22; k++, ly += 18) text(ctx, lines[k], x + 16, ly, 13, UC.muted, 'left', 'normal');
      if (why === 4) text(ctx, '해금 조건: ' + c.cond, x + 16, ly + 2, 12, UC.bone, 'left', '600', w - 32);
      else if (LEARN_NOTE[why]) text(ctx, LEARN_NOTE[why], x + 16, ly + 2, 12, UC.faint, 'left', 'normal', w - 32);
    }
    kit.button(ctx, why === 0 ? 'primary' : 'glass', x + 16, by, 176, 44, LEARN_LABEL[why], { pressed: nPress > 0 && isPressed('tree_learn'), disabled: why !== 0 });
    kit.button(ctx, confirmTree ? 'dangerOn' : 'ghost', x + w - 16 - 150, by, 150, 44, confirmTree ? '한 번 더' : '모두 되돌리기',
      { pressed: nPress > 0 && isPressed('tree_reset'), disabled: growthInfo.nLearned === 0, danger: confirmTree });
    curFont = '';
  }

  // ===== 유물 =====
  // 성장 화면의 세 번째 구획(DESIGN-160-RELICS.md 5.2). 가진 목록은 LW.relics.have(서버 장부 사본), 장착은 LW.relics.toggle이 쓴다.
  // 화면에 보이는 값은 가진 목록과 장착 설정이 바뀔 때만 다시 만든다(relicState).
  const RLD = LW.RELICS, RL_N = RLD.LIST.length, RL_BTN = [], RL_SLOT = ['rl_s0', 'rl_s1'];
  const rl = {
    sel: '', have: null, haveN: -1, eqSrc: null, seenSrc: null, eq: [], dot: false, cntStr: '', eqStr: '',
    cw: 68, ch: 76, names: true, gx: 0, gy: 0, ss: 56, sx: [0, 0], sy: 0, dx: 0, dy: 0, dw: 0, dh: 0, by: 0, bw: 120, bh: 44, noteY: 0
  };
  (function () { for (let i = 0; i < RL_N; i++) RL_BTN.push('rl_' + i); })();

  // 유물 구획을 보이는가: 계정 기능이 켜져 있고, 로그아웃 상태(잠긴 격자)이거나 서버가 유물 장부를 줄 때. 옛 서버나 기능이 꺼진 서버면 숨긴다.
  function relicShown() {
    const account = LW.account;
    return !!(account.enabled && (!account.loggedIn || account.relicsActive()));
  }
  function relicState() {
    const have = LW.relics.have();
    let i;
    const seen = LW.settings.relicSeen || '';
    let nw = false;
    if (rl.have === have && rl.haveN === have.length && rl.eqSrc === LW.settings.relicEq && rl.seenSrc === seen) return;
    rl.have = have; rl.haveN = have.length; rl.eqSrc = LW.settings.relicEq; rl.seenSrc = seen;
    rl.eq = LW.relics.equipped();
    if (cxOn()) { for (i = 0; i < have.length; i++) LW.codex.unlock(CXD.BY_ID['relic_' + have[i]].bit); LW.codex.flush(); }
    rl.cntStr = '유물 ' + have.length + ' / ' + RL_N;
    rl.eqStr = '장착 ' + rl.eq.length + ' / ' + RLD.equipMax;
    for (i = 0; i < have.length && !nw; i++) if (!hasId(seen, have[i])) nw = true;
    rl.dot = nw;
  }
  // 쉼표로 이은 문자열에 id가 있는가(문자열을 새로 만들지 않는다)
  function hasId(list, id) {
    let at = list.indexOf(id), end;
    while (at >= 0) {
      end = at + id.length;
      if ((at === 0 || list.charAt(at - 1) === ',') && (end === list.length || list.charAt(end) === ',')) return true;
      at = list.indexOf(id, at + 1);
    }
    return false;
  }
  function relicDot() { relicState(); return rl.dot && relicShown(); }
  function markRelicsSeen() {
    relicState();
    if (!rl.dot) return;
    LW.settings.relicSeen = rl.have.join(',');
    LW.saveSettings();
  }
  function relicAct(id) {
    const k = id.slice(3);
    let t;
    relicState();
    if (id === 'rl_eq') { if (rl.sel) LW.relics.toggle(rl.sel); return; }
    if (id === 'rl_login') { ui.acctFrom = STATE.TITLE; LW.game.setState(STATE.ACCOUNT); return; }
    if (k.charAt(0) === 's') { t = rl.eq[k.charCodeAt(1) - 48]; if (t) rl.sel = t; return; }
    const n = +k;
    if (n >= 0 && n < RL_N) rl.sel = RLD.LIST[n].id;
  }

  // 자리 잡기. 세로: 장착 칸 줄, 6열 3줄 격자, 설명 칸을 위에서 아래로. 가로: 왼쪽에 장착 칸 줄과 격자, 오른쪽에 설명 칸.
  // 터치 영역은 칸 그대로이고(칸 68x76 단위, 폭 360px 기기에서 54x61 CSS px) 서로 겹치지 않는다.
  function layoutRelics(MIN, ct, h44) {
    const view = LW.view;
    let i;
    const ss = Math.max(MIN, 56), noteH = LW.settings.pure ? 22 : 0;
    let y0, avail, rx;
    relicState();
    rl.ss = ss; rl.sy = ct + 4 + ss / 2; rl.bh = h44;
    for (i = 0; i < 2; i++) {
      rl.sx[i] = growthLayout.x + ss / 2 + i * (ss + 12);
      addBtn(RL_SLOT[i], rl.sx[i] - ss / 2, rl.sy - ss / 2, ss, ss, '', 4);
    }
    rl.gy = ct + ss + 14;
    if (view.portrait) {
      rl.cw = Math.floor(growthLayout.w / 6); rl.gx = growthLayout.x + (growthLayout.w - rl.cw * 6) / 2;
      avail = menuLayout.bottom - 8 - rl.gy - 8 - noteH - 140;
      rl.ch = Math.max(MIN, Math.min(76, Math.floor(avail / 3)));
      y0 = rl.gy + rl.ch * 3 + 8;
      rl.dx = growthLayout.x; rl.dw = growthLayout.w;
    } else {
      rl.cw = Math.max(48, Math.min(68, Math.floor((growthLayout.w - 24 - 240) / 6))); rl.gx = growthLayout.x;
      rl.ch = Math.max(MIN, Math.min(76, Math.floor((menuLayout.bottom - 8 - rl.gy) / 3)));
      rx = rl.gx + rl.cw * 6 + 24;
      rl.dx = rx; rl.dw = growthLayout.x + growthLayout.w - rx;
      y0 = ct;
    }
    rl.noteY = y0 + 10;
    rl.dy = y0 + noteH;
    rl.dh = view.portrait ? Math.max(140, Math.min(190, menuLayout.bottom - 8 - rl.dy)) : menuLayout.bottom - 8 - rl.dy;
    // 칸이 낮아 아이콘 아래에 이름이 들어갈 자리가 없으면 격자에는 아이콘만 그린다(이름은 설명 칸에 나온다)
    rl.names = rl.ch >= 66;
    for (i = 0; i < RL_N; i++) addBtn(RL_BTN[i], rl.gx + (i % 6) * rl.cw, rl.gy + ((i / 6) | 0) * rl.ch, rl.cw, rl.ch, '', 4);
    rl.by = rl.dy + rl.dh - 10 - h44;
    addBtn(LW.account.relicsActive() ? 'rl_eq' : 'rl_login', rl.dx + 16, rl.by, rl.bw, h44, '', 3);
  }

  function drawRelics(ctx) {
    const out = !LW.account.relicsActive();
    let i, s, id, d, x, y, has, on, lines, ly, k, label, pid;
    relicState();
    if (rl.dot) markRelicsSeen();
    // 장착 칸 2개와 개수
    for (s = 0; s < 2; s++) {
      id = rl.eq[s];
      kit.drawSurface(ctx, id ? 'cardSel' : 'slotUsed', rl.sx[s] - rl.ss / 2, rl.sy - rl.ss / 2, rl.ss, rl.ss, rl.ss / 2, false, false);
      if (id) kit.itemIcon(ctx, id, 'relic', rl.sx[s], rl.sy, rl.ss - 14);
      else text(ctx, '빈 칸', rl.sx[s], rl.sy, 11, UC.faint, 'center', 'normal');
      if (id && id === rl.sel) kit.drawFocus(ctx, rl.sx[s] - rl.ss / 2, rl.sy - rl.ss / 2, rl.ss, rl.ss, rl.ss / 2);
    }
    text(ctx, rl.eqStr, rl.sx[1] + rl.ss / 2 + 16, rl.sy, 16, UC.text, 'left', '600');
    text(ctx, rl.cntStr, rl.gx + rl.cw * 6 - 4, rl.sy, 15, UC.gold, 'right', '600');
    // 격자 18칸: 가진 유물은 원색, 없는 유물은 실루엣과 ???
    for (i = 0; i < RL_N; i++) {
      d = RLD.LIST[i]; x = rl.gx + (i % 6) * rl.cw; y = rl.gy + ((i / 6) | 0) * rl.ch;
      has = rl.have.indexOf(d.id) >= 0; on = rl.eq.indexOf(d.id) >= 0;
      kit.drawSurface(ctx, on ? 'cardSel' : 'slotUsed', x + 3, y + 3, rl.cw - 6, rl.ch - 6, 12, false, false);
      kit.itemIcon(ctx, d.id, 'relic', x + rl.cw / 2, rl.names ? y + 3 + (rl.ch - 6) * 0.42 : y + rl.ch / 2, Math.min(40, rl.cw - 20, rl.ch - 14), !has);
      if (rl.names) text(ctx, has ? d.name : '???', x + rl.cw / 2, y + rl.ch - 15, 11, has ? UC.text : UC.faint, 'center', 'normal', rl.cw - 10);
      if (d.id === rl.sel) kit.drawFocus(ctx, x + 3, y + 3, rl.cw - 6, rl.ch - 6, 12);
    }
    // 맨몸 도전이 켜져 있으면 유물은 꺼진다
    if (LW.settings.pure) text(ctx, '맨몸 도전이 켜져 있어 유물이 꺼져요', rl.dx + 4, rl.noteY, 12, UC.bone, 'left', '600', rl.dw - 8);
    // 설명 칸
    x = rl.dx; y = rl.dy;
    kit.drawSurface(ctx, 'surface', x, y, rl.dw, rl.dh, kit.R.md, false, false);
    const sel = RLD.BY_ID[rl.sel];
    has = !!sel && rl.have.indexOf(sel.id) >= 0;
    const eqAt = sel ? rl.eq.indexOf(sel.id) : -1;
    const full = rl.eq.length >= RLD.equipMax;
    ly = y + 48;
    if (out) {
      text(ctx, '로그인하면 유물을 모을 수 있어요', x + 16, y + 24, 15, UC.text, 'left', '600', rl.dw - 32);
      lines = wrap('rl_lock', RLD.LOCKED_HINT, 13, rl.dw - 32);
      for (k = 0; k < lines.length && ly < rl.by - 8; k++, ly += 18) text(ctx, lines[k], x + 16, ly, 13, UC.muted, 'left', 'normal');
    } else if (!sel) {
      text(ctx, '유물을 눌러 효과를 확인해요', x + 16, y + 24, 15, UC.muted, 'left', 'normal', rl.dw - 32);
    } else if (has) {
      text(ctx, sel.name, x + 16, y + 24, 17, UC.text, 'left', '600', rl.dw - 32);
      lines = wrap('rl_d' + sel.id, sel.desc, 13, rl.dw - 32);
      for (k = 0; k < lines.length && ly < rl.by - 8; k++, ly += 18) text(ctx, lines[k], x + 16, ly, 13, UC.gold, 'left', 'normal');
    } else {
      text(ctx, '???', x + 16, y + 24, 17, UC.faint, 'left', '600', rl.dw - 32);
      lines = wrap('rl_lock', RLD.LOCKED_HINT, 13, rl.dw - 32);
      for (k = 0; k < lines.length && ly < rl.by - 8; k++, ly += 18) text(ctx, lines[k], x + 16, ly, 13, UC.muted, 'left', 'normal');
    }
    if (out) { label = '로그인'; pid = 'rl_login'; }
    else { label = eqAt >= 0 ? '빼기' : (has ? '끼기' : '아직 없어요'); pid = 'rl_eq'; }
    kit.button(ctx, out || (has && eqAt < 0 && !full) ? 'primary' : 'glass', x + 16, rl.by + (rl.bh - 44) / 2, rl.bw, 44, label,
      { pressed: nPress > 0 && isPressed(pid), disabled: !out && (!has || (eqAt < 0 && full)) });
    if (!out && has && eqAt < 0 && full) text(ctx, '먼저 하나를 빼요', x + 16 + rl.bw + 12, rl.by + rl.bh / 2, 12, UC.faint, 'left', 'normal', rl.dw - 16 - rl.bw - 12 - 16);
    curFont = '';
  }

  function drawGrowth(ctx, run) {
    drawMenuBg(ctx);
    refreshGrow();
    text(ctx, '성장', growthLayout.x, growthLayout.titleY, 30, UC.bone, 'left', '800');
    drawCoinChip(ctx, growthLayout.chipX, growthLayout.chipY, false);
    drawGrowStats(ctx);
    kit.drawSegmented(ctx, growthLayout.segX, growthLayout.segY, growthLayout.segW, growthLayout.nSeg === 3 ? GR_TABS3 : GR_TABS, ui.growTab === 'up' ? 0 : (ui.growTab === 'tree' ? 1 : 2), false);
    if (growthLayout.nSeg === 3 && ui.growTab !== 'relic' && relicDot()) {
      ctx.beginPath(); ctx.arc(growthLayout.segX + 2 + 3 * Math.floor((growthLayout.segW - 4) / 3) - 9, growthLayout.segY + 9, 3.5, 0, TAU); ctx.fillStyle = UC.accent; ctx.fill();
    }
    curFont = '';
    if (ui.growTab === 'up') drawGrowUp(ctx);
    else if (ui.growTab === 'relic') drawRelics(ctx);
    else drawGrowTree(ctx);

    drawTabBar(ctx, run);
  }

  // ===== 도감 =====
  // 구획 6개(조합, 장비, 유물, 그림자, 등불, 수첩)의 목록과 설명 칸(DESIGN-140-CODEX.md 5장). 해제 상태는 LW.codex(js/codex.js)가 들고 있고 여기서는 읽기만 한다.
  // 자동 검사에서는 &codex=1 등(LW.params.codexUi)일 때만 도감을 읽는다. 그 밖의 자동 검사는 도감 저장소를 건드리지 않는다.
  const CXD = LW.CODEX;
  ui.codexFrom = STATE.TITLE;                  // 도감을 연 곳(TITLE은 탭, PAUSED는 일시정지 시트)
  const CX_SEC_IDS = ['cx_t0', 'cx_t1', 'cx_t2', 'cx_t3', 'cx_t4', 'cx_t5'], CX_SEC_NAMES = [], CX_EID = [], CX_NOTE = CXD.SECTIONS.length - 1;     // CX_NOTE: 수첩 구획 번호(마지막)
  const CX_EVO_IDX = Object.create(null), CX_BOSS_IDX = Object.create(null);
  const CX_NAME = [], CX_ITEMS = [[], [], [], [], [], []], CX_PAIR = [];     // 항목 이름, 구획별 목록(음수는 묶음 제목), 패시브의 짝 진화 번호
  const CX_EVO_Q = [], CX_EVO_FORM = [];                                  // 진화 단계 1의 "무기 Lv6 + ???", 단계 2 이후의 "무기 Lv6 + 패시브"
  const cdx = {
    open: false, sec: 0, sel: '', scroll: [0, 0, 0, 0, 0, 0],
    left: 0, listW: 0, titleY: 0, segX: 0, segY: 0, segW: 0, ruleY: 0, listTop: 0, listBot: 0, dx: 0, dy: 0, dw: 0, dh: 0,
    cnt: -1, countStr: ''
  };
  // 목록 칸 자리(내용 좌표 기준, 끌기 값을 빼서 화면에 그린다). ei가 음수면 묶음 제목 줄이다.
  const cl = { n: 0, ei: [], x: [], y: [], w: [], h: [], contentH: 0, maxScroll: 0, rowH: 60, cellW: 76, cellH: 88, worldH: 0, pitch: 76 };
  (function () {
    let i, e, nb = 0, g, k;
    for (i = 0; i < CXD.SECTIONS.length; i++) CX_SEC_NAMES.push(CXD.SECTIONS[i].name);
    for (i = 0; i < 48; i++) { cl.ei.push(0); cl.x.push(0); cl.y.push(0); cl.w.push(0); cl.h.push(0); }
    for (i = 0; i < LW.EVOLUTIONS.length; i++) {
      const ev = LW.EVOLUTIONS[i], wn = LW.WEAPON_BY_ID[ev.weapon].name;
      CX_EVO_IDX[ev.id] = i;
      CX_EVO_Q.push(wn + ' Lv6 + ???');
      CX_EVO_FORM.push(wn + ' Lv6 + ' + LW.PASSIVE_BY_ID[ev.passive].name);
    }
    for (i = 0; i < CXD.ENTRIES.length; i++) {
      e = CXD.ENTRIES[i];
      CX_EID.push('cx_e' + i);
      if (e.group === 'boss') CX_BOSS_IDX[e.ref] = nb++;
      switch (e.group) {
        case 'weapon': CX_NAME.push(LW.WEAPON_BY_ID[e.ref].name); break;
        case 'passive': CX_NAME.push(LW.PASSIVE_BY_ID[e.ref].name); break;
        case 'evo': CX_NAME.push(LW.EVOLUTIONS[CX_EVO_IDX[e.ref]].name); break;
        case 'enemy': case 'boss': CX_NAME.push(LW.ENEMIES[e.ref].name); break;
        case 'char': CX_NAME.push(LW.CHAR_BY_ID[e.ref].name); break;
        case 'note': CX_NAME.push(e.title); break;
        default: CX_NAME.push(e.name);
      }
      CX_PAIR.push(-1);
      if (e.group === 'passive') for (k = 0; k < LW.EVOLUTIONS.length; k++) if (LW.EVOLUTIONS[k].passive === e.ref) CX_PAIR[i] = k;
    }
    // 구획별 목록: 조합과 수첩은 줄, 나머지는 묶음 제목 뒤에 칸이 이어진다
    for (g = 0; g < CXD.GROUPS.length; g++) {
      const grp = CXD.GROUPS[g];
      if (grp.sec !== 0 && grp.sec !== CX_NOTE) CX_ITEMS[grp.sec].push(-(g + 1));
      for (i = 0; i < CXD.ENTRIES.length; i++) if (CXD.ENTRIES[i].group === grp.id) CX_ITEMS[grp.sec].push(i);
    }
  })();
  function cxOn() { return !LW.AUTOTEST || LW.params.codexUi; }
  // 항목의 열린 정도: 진화 0~3, 보스 0~2, 등불지기 0 잠김, 1 열림, 2 새벽을 맞음, 나머지 0 또는 1
  function cxStage(e) {
    if (!cxOn()) return 0;
    const cx = LW.codex;
    switch (e.group) {
      case 'evo': return cx.evoStage(CX_EVO_IDX[e.ref]);
      case 'boss': return cx.bossStage(CX_BOSS_IDX[e.ref]);
      case 'char': return LW.charUnlocked(e.ref) ? (cx.has(e.bit) ? 2 : 1) : 0;
      case 'relic': return LW.relics.have().indexOf(e.ref) >= 0 ? 1 : 0;       // 열림은 서버 장부 사본이 정한다(비트는 새 표시용)
      default: return cx.has(e.bit) ? 1 : 0;
    }
  }
  // 열린 항목 수(조금이라도 보이면 센다)
  function cxCount() {
    let n = 0, i;
    for (i = 0; i < CXD.ENTRIES.length; i++) if (cxStage(CXD.ENTRIES[i]) > 0) n++;
    return n;
  }
  function cxDot() { return cxOn() && LW.records.runs >= 1 && LW.codex.freshCount() > 0; }
  function cxFresh(e) { return cxOn() && LW.codex.isFresh(e.id); }
  // 일시정지에서 연 도감이면 지금 가진 무기(진화 전)의 조합 줄에 "보유" 칩을 붙인다
  function cxHeld(weaponId) {
    if (ui.codexFrom !== STATE.PAUSED) return false;
    const ws = LW.game.weapons;
    let i;
    for (i = 0; i < ws.length; i++) if (ws[i].def.id === weaponId && !ws[i].evolved) return true;
    return false;
  }

  // 레벨업 카드가 "진화 짝"인가(C7): 패시브 카드가 가진 무기(진화 전)의 짝이거나, 새 무기 카드의 짝 패시브를 이미 가졌고,
  // 그 조합이 도감에서 단계 2 이상일 때. 그리기에서만 부르고 판 상태는 읽기만 한다(levelup.js를 고치지 않는다).
  function cardEvoMate(c) {
    if (!cxOn()) return false;
    const run = LW.game;
    let i, k, evo;
    if (c.type === 'passive') {
      for (k = 0; k < LW.EVOLUTIONS.length; k++) {
        evo = LW.EVOLUTIONS[k];
        if (evo.passive !== c.id) continue;
        for (i = 0; i < run.weapons.length; i++) if (run.weapons[i].def.id === evo.weapon && !run.weapons[i].evolved) return LW.codex.evoStage(k) >= 2;
      }
    } else if (c.type === 'weapon' && c.tag === '새로 얻음') {
      evo = LW.EVO_BY_WEAPON[c.id];
      if (evo) for (i = 0; i < run.passives.length; i++) if (run.passives[i].def.id === evo.passive) return LW.codex.evoStage(CX_EVO_IDX[evo.id]) >= 2;
    }
    return false;
  }

  // 결과 화면의 "새 도감" 줄(4.2): 이번 판에 처음 열린 항목을 조합, 수첩, 보스, 나머지 순으로 이름 2개까지 적고 나머지는 "외 n"이다.
  // 등불지기는 열림을 저장하지 않으므로 세지 않는다. 판이 끝날 때 한 번만 만든다.
  const CX_ORDER = [];
  (function () {
    const pri = ['evo', 'note', 'boss'];
    let i, p;
    for (p = 0; p < pri.length; p++) for (i = 0; i < CXD.ENTRIES.length; i++) if (CXD.ENTRIES[i].group === pri[p]) CX_ORDER.push(i);
    for (i = 0; i < CXD.ENTRIES.length; i++) if (pri.indexOf(CXD.ENTRIES[i].group) < 0) CX_ORDER.push(i);
  })();
  function cxResultName(e, i, a, b) {
    if (e.group === 'evo') return CX_NAME[i] + (b ? ' 기록' : ' 조합');
    if (e.group === 'note') return '수첩 "' + CX_NAME[i] + '"';
    if (e.group === 'boss' && b && !a) return CX_NAME[i] + ' 이야기';
    return CX_NAME[i];
  }
  function cxResultLine() {
    if (!cxOn()) return '';
    const rb = LW.codex.runBits();
    let k, i, e, a, b, n = 0;
    const names = [];
    for (k = 0; k < CX_ORDER.length; k++) {
      i = CX_ORDER[k]; e = CXD.ENTRIES[i];
      if (e.group === 'char') continue;
      a = rb[e.bit] === 1; b = e.bit2 >= 0 && rb[e.bit2] === 1;
      if (!a && !b) continue;
      n++;
      if (names.length < 2) names.push(cxResultName(e, i, a, b));
    }
    if (n === 0) return '';
    return '새 도감 ' + n + '개: ' + names.join(', ') + (n > 2 ? ' 외 ' + (n - 2) : '');
  }

  // 자동 검사용: 구획, 고른 항목, 끌기 위치를 정해 화면을 찍을 수 있게 한다
  ui.codexSnap = function (sec, sel, scroll) {
    cdx.sec = sec >= 0 && sec < CXD.SECTIONS.length ? sec : 0;
    cdx.sel = sel || '';
    cdx.scroll[cdx.sec] = scroll || 0;
  };

  // 자동 검사용: 지금 화면의 메뉴 버튼 중 높이가 44 CSS px 미만이거나 서로 겹치는 것의 설명 목록(탭 바 칸과 큰 터치 영역은 제외)
  ui.btnProblems = function () {
    const out = [];
    let i, j, a, b;
    const sc = LW.view.scale;
    for (i = 0; i < nBtn; i++) {
      a = btns[i];
      if (a.kind === 4 || a.kind === 5 || a.kind === 1 || a.kind === 2 || a.kind === 8) continue;     // 카드, 판 안 버튼, 전체 화면 영역
      if (a.h * sc < 43.5) out.push(a.id + ' 높이 ' + Math.round(a.h * sc * 10) / 10 + ' CSS px');
      for (j = i + 1; j < nBtn; j++) {
        b = btns[j];
        if (b.kind === 4 || b.kind === 5 || b.kind === 1 || b.kind === 2 || b.kind === 8) continue;
        if (a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01) out.push(a.id + '와 ' + b.id + ' 겹침');
      }
    }
    return out;
  };

  // 자동 검사용: 도감 버튼(구획 선택과 항목 칸)끼리 터치 영역이 겹치는 쌍의 수
  ui.codexOverlaps = function () {
    let n = 0, i, j, a, b;
    for (i = 0; i < nBtn; i++) {
      a = btns[i];
      if (a.id.indexOf('cx_') !== 0) continue;
      for (j = i + 1; j < nBtn; j++) {
        b = btns[j];
        if (b.id.indexOf('cx_') !== 0) continue;
        if (a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01) n++;
      }
    }
    return n;
  };

  function codexAct(id) {
    let i;
    if (id.charCodeAt(3) === 116) {          // cx_t0~cx_t5: 구획. 보던 구획의 새 표시는 지운다.
      i = id.charCodeAt(4) - 48;
      if (i >= 0 && i < CXD.SECTIONS.length && i !== cdx.sec) {
        if (cxOn()) LW.codex.clearFresh(cdx.sec);
        cdx.sec = i; cdx.sel = '';
      }
    } else if (id.charCodeAt(3) === 101) {   // cx_e0~cx_e60: 항목
      i = parseInt(id.slice(4), 10);
      if (i >= 0 && i < CXD.ENTRIES.length) cdx.sel = CXD.ENTRIES[i].id;
    }
  }
  function codexKey(code) {
    const n = CXD.SECTIONS.length;
    if (code === 'Escape' || code === 'Backspace') ui.act('back');
    else if (code === 'ArrowLeft') codexAct(CX_SEC_IDS[(cdx.sec + n - 1) % n]);
    else if (code === 'ArrowRight') codexAct(CX_SEC_IDS[(cdx.sec + 1) % n]);
    else if (code === 'ArrowDown') cdx.scroll[cdx.sec] += 60;
    else if (code === 'ArrowUp') cdx.scroll[cdx.sec] -= 60;
  }

  // 자리 잡기. 세로 화면은 구획 선택, 목록, 설명 칸을 위에서 아래로 쌓고, 가로 화면은 왼쪽 56%에 구획 선택과 목록, 오른쪽에 설명 칸을 둔다.
  // 탭으로 열면 아래 탭 바(가로는 왼쪽 세로 줄), 일시정지에서 열면 탭 바 없이 왼쪽 위 뒤로 버튼이다.
  function layoutCodex(MIN) {
    const view = LW.view, s = LW.safe, h44 = Math.max(MIN, 44), paused = ui.codexFrom === STATE.PAUSED, port = view.portrait;
    let i, cw, lw;
    if (paused) {
      menuLayout.x0 = s.l; menuLayout.x1 = view.w - s.r; menuLayout.top = s.t + 48; menuLayout.bottom = view.h - s.b; menuLayout.bar = 0;
      menuLayout.w = menuLayout.x1 - menuLayout.x0; menuLayout.cx = (menuLayout.x0 + menuLayout.x1) / 2;
      addBtn('back', s.l + 36 - h44 / 2, s.t + 24 - h44 / 2, h44, h44, '', 3);
    } else layoutMenu();
    if (port) {
      cw = Math.min(menuLayout.w - 40, 520);
      cdx.left = menuLayout.cx - cw / 2; cdx.listW = cw;
      cdx.titleY = paused ? s.t + 25 : menuLayout.top + 34;
      cdx.segY = paused ? menuLayout.top + 8 : menuLayout.top + 62;
    } else {
      lw = Math.floor((menuLayout.w - 40 - 12) * 0.56);
      cdx.left = menuLayout.x0 + 20; cdx.listW = lw;
      cdx.titleY = paused ? s.t + 25 : menuLayout.top + 30;
      cdx.segY = paused ? menuLayout.top + 8 : menuLayout.top + 56;
    }
    cdx.segX = cdx.left; cdx.segW = cdx.listW;
    for (i = 0; i < CXD.SECTIONS.length; i++) addBtn(CX_SEC_IDS[i], cdx.segX + cdx.segW * i / CXD.SECTIONS.length, cdx.segY + 18 - h44 / 2, cdx.segW / CXD.SECTIONS.length, h44, CX_SEC_NAMES[i], 12);
    const ruleH = cdx.sec === 0 ? 28 : 0;
    cdx.ruleY = cdx.segY + 36 + 8 + 14;
    cdx.listTop = cdx.segY + 36 + 8 + ruleH;
    if (port) {
      cdx.dh = Math.max(150, Math.min(190, (menuLayout.bottom - cdx.listTop) * 0.34));
      cdx.dx = cdx.left; cdx.dw = cdx.listW; cdx.dy = menuLayout.bottom - 8 - cdx.dh;
      cdx.listBot = cdx.dy - 8;
    } else {
      cdx.dx = cdx.left + cdx.listW + 12; cdx.dw = menuLayout.x1 - 20 - cdx.dx; cdx.dy = menuLayout.top + 12;
      cdx.dh = menuLayout.bottom - 8 - cdx.dy;
      cdx.listBot = menuLayout.bottom - 8;
    }
    layoutCodexList(MIN, port);
  }

  // 목록 칸의 내용 좌표와 끌기 범위, 보이는 칸의 버튼. 터치 높이는 44 CSS px 이상이 되게 칸 높이를 MIN까지 올린다(이웃과 겹치지 않는다).
  function layoutCodexList(MIN, port) {
    const sec = cdx.sec, items = CX_ITEMS[sec];
    let n = 0, y = 0, c = 0, k, it, rowH, cols;
    const listH = cdx.listBot - cdx.listTop;
    let lines, sy, y0, y1, b;
    if (sec === 0 || sec === CX_NOTE) {
      rowH = Math.max(sec === 0 ? (port ? 60 : 52) : 52, MIN);
      cl.rowH = rowH;
      if (sec === CX_NOTE) {
        // 맨 위에 세계관 개요 카드(항목 수에 넣지 않는다)
        lines = wrap('cxw0', CXD.WORLD[0], 13, cdx.listW - 32).length + wrap('cxw1', CXD.WORLD[1], 13, cdx.listW - 32).length;
        cl.worldH = 28 + lines * 18 + 10;
        y = cl.worldH + 10;
      }
      for (k = 0; k < items.length; k++) {
        cl.ei[n] = items[k]; cl.x[n] = cdx.left; cl.y[n] = y; cl.w[n] = cdx.listW; cl.h[n] = rowH; n++;
        y += rowH;
      }
    } else {
      cl.cellW = port ? 76 : 72;
      cl.cellH = Math.max(port ? 88 : 80, MIN) + 6;
      cols = Math.max(1, Math.floor(cdx.listW / cl.cellW));
      cl.pitch = cdx.listW / cols;
      for (k = 0; k < items.length; k++) {
        it = items[k];
        if (it < 0) {
          if (c !== 0) { y += cl.cellH; c = 0; }
          cl.ei[n] = it; cl.x[n] = cdx.left; cl.y[n] = y; cl.w[n] = cdx.listW; cl.h[n] = 28; n++;
          y += 28;
        } else {
          cl.ei[n] = it; cl.x[n] = cdx.left + cl.pitch * c; cl.y[n] = y; cl.w[n] = cl.pitch; cl.h[n] = cl.cellH; n++;
          if (++c === cols) { c = 0; y += cl.cellH; }
        }
      }
      if (c !== 0) y += cl.cellH;
    }
    cl.n = n; cl.contentH = y;
    cl.maxScroll = Math.max(0, y - listH);
    if (cdx.scroll[sec] > cl.maxScroll) cdx.scroll[sec] = cl.maxScroll;
    if (cdx.scroll[sec] < 0) cdx.scroll[sec] = 0;
    for (k = 0; k < n; k++) {
      if (cl.ei[k] < 0) continue;
      sy = cdx.listTop + cl.y[k] - cdx.scroll[sec];
      y0 = Math.max(sy, cdx.listTop); y1 = Math.min(sy + cl.h[k], cdx.listBot);
      if (y1 - y0 < 8) continue;
      b = addBtn(CX_EID[cl.ei[k]], cl.x[k], y0, cl.w[k], y1 - y0, '', 4);
      if (!b) break;
    }
  }

  // ----- 그림 -----
  // 진화 그림: 단계 0은 ?, 1은 실루엣, 2는 어둡게, 3은 원색
  function cxQuest(ctx, kind, x, y, size) {
    kit.itemIcon(ctx, '_q', kind, x, y, size);
    text(ctx, '?', x, y, Math.round(size * 0.46), UC.muted, 'center', '600');
  }
  function cxEvoIcon(ctx, e, st, x, y, size) {
    if (st === 0) { cxQuest(ctx, 'evo', x, y, size); return; }
    if (st === 2) ctx.globalAlpha = 0.55;
    kit.entryIcon(ctx, 'evo', e.ref, x, y, size, st === 1);
    if (st === 2) ctx.globalAlpha = 1;
  }
  // 칸 그림 하나(진화는 cxEvoIcon). 등불지기는 정면 올빼미, 잠기면 흐리게 하고 자물쇠를 얹는다.
  function cxIcon(ctx, e, st, x, y, size) {
    const g = e.group;
    if (g === 'evo') cxEvoIcon(ctx, e, st, x, y, size);
    else if (g === 'weapon' || g === 'passive') kit.entryIcon(ctx, g, e.ref, x, y, size, st === 0);
    else if (g === 'enemy' || g === 'boss') kit.entryIcon(ctx, 'enemy', e.ref, x, y, size, st === 0);
    else if (g === 'road') kit.entryIcon(ctx, 'fx', e.art || e.ref, x, y, size, st === 0);
    else if (g === 'relic') kit.itemIcon(ctx, e.ref, 'relic', x, y, size, st === 0);
    else if (g === 'char') {
      if (st === 0) ctx.globalAlpha = kit.A.locked;
      LW.drawOwl(ctx, x, y - 3, size / 38, { facing: 0, bob: 0, flame: st === 0 ? 0 : 1, blink: 0, char: e.ref });
      if (st === 0) { ctx.globalAlpha = 1; kit.icon(ctx, 'lock', x, y, 22, UC.bone); }
    }
  }
  function cxChip(ctx, x, y) {
    kit.drawSurface(ctx, 'tagEvo', x, y, 26, 18, 9, false, false);
    text(ctx, '새', x + 13, y + 9, 11.5, UC.gold, 'center', '600');
  }

  // ----- 목록 -----
  function drawCxEvoRow(ctx, e, ei, st, b, sel) {
    const idx = CX_EVO_IDX[e.ref], evo = LW.EVOLUTIONS[idx], h = b.h - 6, isz = cl.rowH >= 60 ? 34 : 30, cy = b.y + h / 2, x0 = b.x + 12 + isz / 2;
    const px = x0 + isz + 18, ex = px + isz + 18, tx = ex + isz / 2 + 12, fresh = cxFresh(e), held = cxHeld(evo.weapon), tw = b.w - (tx - b.x) - (fresh ? 44 : 14) - (held ? 44 : 0);
    kit.drawSurface(ctx, sel ? 'cardSel' : 'card', b.x, b.y, b.w, h, kit.R.md, nPress > 0 && isPressed(CX_EID[ei]), false);
    kit.entryIcon(ctx, 'weapon', evo.weapon, x0, cy, isz, st === 0);
    text(ctx, '+', x0 + isz / 2 + 9, cy, 15, UC.muted, 'center', '600');
    if (st >= 2) kit.entryIcon(ctx, 'passive', evo.passive, px, cy, isz, false); else cxQuest(ctx, 'passive', px, cy, isz);
    text(ctx, '→', px + isz / 2 + 9, cy, 15, UC.muted, 'center', '600');
    cxEvoIcon(ctx, e, st, ex, cy, isz);
    if (st >= 2) {
      text(ctx, CX_NAME[ei], tx, cy - 9, 15, st === 3 ? UC.gold : UC.text, 'left', '600', tw);
      text(ctx, CX_EVO_FORM[idx], tx, cy + 10, 12, UC.muted, 'left', 'normal', tw);
    } else if (st === 1) text(ctx, CX_EVO_Q[idx], tx, cy, 14, UC.bone, 'left', '600', tw);
    else text(ctx, '???', tx, cy, 15, UC.faint, 'left', '600', tw);
    if (fresh) cxChip(ctx, b.x + b.w - 12 - 26, cy - 9);
    if (held) {
      kit.drawSurface(ctx, 'tag', b.x + b.w - 12 - (fresh ? 32 : 0) - 36, cy - 9, 36, 18, 9, false, false);
      text(ctx, '보유', b.x + b.w - 12 - (fresh ? 32 : 0) - 18, cy, 11.5, UC.bone, 'center', '600');
    }
  }
  function drawCxCell(ctx, e, ei, st, b, sel) {
    const cw = b.w - 6, ch = b.h - 6, x = b.x + 3, cx = b.x + b.w / 2, locked = st === 0, fresh = cxFresh(e);
    kit.drawSurface(ctx, sel ? 'cardSel' : 'card', x, b.y, cw, ch, kit.R.sm, nPress > 0 && isPressed(CX_EID[ei]), false);
    cxIcon(ctx, e, st, cx, b.y + ch * 0.42, 48);
    text(ctx, locked && e.group !== 'char' ? '???' : CX_NAME[ei], cx, b.y + ch - 14, 12, locked ? UC.faint : UC.text, 'center', 'normal', cw - 8);
    if (fresh) cxChip(ctx, x + cw - 26 - 3, b.y + 3);
  }
  function drawCxNoteRow(ctx, e, ei, st, b, sel) {
    const h = b.h - 6, cy = b.y + h / 2, fresh = cxFresh(e);
    kit.drawSurface(ctx, sel ? 'cardSel' : 'card', b.x, b.y, b.w, h, kit.R.md, nPress > 0 && isPressed(CX_EID[ei]), false);
    text(ctx, e.ref, b.x + 30, cy, 16, st ? UC.gold : UC.faint, 'center', '800');
    text(ctx, st ? CX_NAME[ei] : '???', b.x + 56, cy, 15, st ? UC.text : UC.faint, 'left', st ? '600' : 'normal', b.w - 56 - (fresh ? 52 : 16));
    if (fresh) cxChip(ctx, b.x + b.w - 14 - 26, cy - 9);
  }
  const cxBox = { x: 0, y: 0, w: 0, h: 0 };      // 칸 하나의 자리를 그리기 함수에 넘기는 재사용 객체
  function drawCxList(ctx) {
    const sec = cdx.sec, sc = cdx.scroll[sec], top = cdx.listTop, h = cdx.listBot - top;
    let k, ei, e, st, sy;
    const bx = cxBox;
    let sel;
    ctx.save();
    ctx.beginPath(); ctx.rect(cdx.left - 4, top, cdx.listW + 8, h); ctx.clip();
    if (sec === CX_NOTE) {
      sy = top - sc;
      if (sy + cl.worldH > top) {
        kit.drawSurface(ctx, 'surface', cdx.left, sy, cdx.listW, cl.worldH, kit.R.md, false, false);
        const l0 = wrap('cxw0', CXD.WORLD[0], 13, cdx.listW - 32), l1 = wrap('cxw1', CXD.WORLD[1], 13, cdx.listW - 32);
        let ty = sy + 24;
        for (k = 0; k < l0.length; k++, ty += 18) text(ctx, l0[k], cdx.left + 16, ty, 13, UC.bone, 'left', 'normal');
        ty += 8;
        for (k = 0; k < l1.length; k++, ty += 18) text(ctx, l1[k], cdx.left + 16, ty, 13, UC.muted, 'left', 'normal');
      }
    }
    for (k = 0; k < cl.n; k++) {
      sy = top + cl.y[k] - sc;
      if (sy + cl.h[k] < top || sy > top + h) continue;
      ei = cl.ei[k];
      if (ei < 0) { text(ctx, CXD.GROUPS[-ei - 1].name, cl.x[k] + 4, sy + 16, 13, UC.muted, 'left', '600'); continue; }
      e = CXD.ENTRIES[ei]; st = cxStage(e); sel = cdx.sel === e.id;
      bx.x = cl.x[k]; bx.y = sy; bx.w = cl.w[k]; bx.h = cl.h[k];
      if (sec === 0) drawCxEvoRow(ctx, e, ei, st, bx, sel);
      else if (sec === CX_NOTE) drawCxNoteRow(ctx, e, ei, st, bx, sel);
      else drawCxCell(ctx, e, ei, st, bx, sel);
    }
    ctx.restore();
    curFont = '';
  }

  // ----- 설명 칸 -----
  // 항목, 단계, 짝 줄 여부마다 문구를 한 번만 만든다(그리는 중에 문자열을 만들지 않는다).
  const cxMemo = Object.create(null);
  function cxDesc(ei, st, pair) {
    const key = ei * 16 + st * 2 + (pair ? 1 : 0);
    let d = cxMemo[key];
    if (d) return d;
    const e = CXD.ENTRIES[ei], g = e.group;
    let idx;
    d = { id: 'cd' + key, title: CX_NAME[ei], sub: '', body: '', body2: '', faint2: false, note: '', gold: '' };
    if (g === 'evo') {
      idx = CX_EVO_IDX[e.ref];
      if (st === 0) { d.title = '???'; d.body = '무기를 얻으면 이 조합의 실마리가 보여요'; }
      else if (st === 1) { d.title = CX_EVO_Q[idx]; d.body = e.hint; }
      else if (st === 2) { d.sub = CX_EVO_FORM[idx] + ' + 상자'; d.body = '상자를 열면 진화한다'; }
      else { d.sub = CX_EVO_FORM[idx] + ' + 상자'; d.body = e.text; d.gold = e.effect; }
    } else if (st === 0 && g === 'relic') {
      d.title = '???'; d.body = e.cond;
      if (pair) { d.body2 = '로그인하면 모을 수 있어요'; d.faint2 = true; }
    } else if (st === 0 && g !== 'char') {
      d.title = '???'; d.note = '해금 조건: ' + e.cond;
      if (g === 'note') d.sub = '이야기 조각 ' + e.ref;
    } else if (g === 'char') {
      if (st === 0) d.note = '해금 조건: ' + LW.CHAR_BY_ID[e.ref].cond;
      else { d.body = e.text; if (st === 2) d.body2 = e.text2; else { d.body2 = '이 등불지기로 새벽을 맞으면 이야기가 이어진다'; d.faint2 = true; } }
    } else {
      d.body = e.text;
      if (g === 'boss') { if (st === 2) d.body2 = e.text2; else { d.body2 = e.text2Lock; d.faint2 = true; } }
      if (g === 'note') d.sub = '이야기 조각 ' + e.ref;
      if (g === 'relic') d.gold = e.effect;
      if (g === 'passive' && pair) d.gold = '짝: ' + LW.WEAPON_BY_ID[LW.EVOLUTIONS[CX_PAIR[ei]].weapon].name + ' → ' + LW.EVOLUTIONS[CX_PAIR[ei]].name;
    }
    cxMemo[key] = d;
    return d;
  }
  function drawCxDesc(ctx) {
    const x = cdx.dx, y = cdx.dy, w = cdx.dw, h = cdx.dh, e = cdx.sel ? CXD.BY_ID[cdx.sel] : null;
    let ly, k, lines, pair;
    const isz = 56;
    const bottom = y + h - 12;
    kit.drawSurface(ctx, 'surface', x, y, w, h, kit.R.md, false, false);
    if (!e) { text(ctx, '항목을 눌러 이야기를 읽어요', x + 16, y + 24, 15, UC.muted, 'left', 'normal', w - 32); return; }
    const ei = CXD.ENTRIES.indexOf(e); const st = cxStage(e);
    pair = e.group === 'passive' && CX_PAIR[ei] >= 0 && cxOn() && LW.codex.evoStage(CX_PAIR[ei]) >= 2;
    if (e.group === 'relic') pair = !LW.account.relicsActive();       // 유물은 이 칸을 로그아웃 상태 표시로 쓴다
    const d = cxDesc(ei, st, pair);
    const hasIcon = e.group !== 'note';
    if (hasIcon) cxIcon(ctx, e, st, x + 16 + isz / 2, y + 16 + isz / 2, isz);
    const tx = hasIcon ? x + 16 + isz + 12 : x + 16;
    if (d.sub) {
      text(ctx, d.title, tx, y + (hasIcon ? 30 : 26), 17, UC.text, 'left', '600', w - (tx - x) - 16);
      text(ctx, d.sub, tx, y + (hasIcon ? 54 : 48), 12, UC.bone, 'left', 'normal', w - (tx - x) - 16);
    } else text(ctx, d.title, tx, y + 16 + isz / 2, 17, st === 0 && e.group !== 'char' ? UC.faint : UC.text, 'left', '600', w - (tx - x) - 16);
    ly = y + 16 + (hasIcon ? isz : (d.sub ? 40 : 24)) + 16;
    const lim = bottom - (d.gold ? 18 : 0) - (d.note ? 18 : 0);
    if (d.body) {
      lines = wrap(d.id + 'a', d.body, 13, w - 32);
      for (k = 0; k < lines.length && ly < lim; k++, ly += 17) text(ctx, lines[k], x + 16, ly, 13, UC.muted, 'left', 'normal');
    }
    if (d.body2) {
      ly += 4;
      lines = wrap(d.id + 'b', d.body2, 13, w - 32);
      for (k = 0; k < lines.length && ly < lim; k++, ly += 17) text(ctx, lines[k], x + 16, ly, 13, d.faint2 ? UC.faint : UC.muted, 'left', 'normal');
    }
    if (d.note) text(ctx, d.note, x + 16, ly + 2, 12, UC.bone, 'left', '600', w - 32);
    if (d.gold) text(ctx, d.gold, x + 16, bottom - 2, 12, UC.gold, 'left', 'normal', w - 32);
  }

  function drawCodex(ctx, run) {
    const view = LW.view, s = LW.safe, paused = ui.codexFrom === STATE.PAUSED;
    let i, x, y, cw;
    const on = cxOn();
    if (paused) fillDim(ctx, UF.dimHeavy); else drawMenuBg(ctx);
    const n = on ? cxCount() : 0;
    if (cdx.cnt !== n) { cdx.cnt = n; cdx.countStr = n + ' / ' + CXD.ENTRIES.length; }
    if (paused) {
      mbtn(ctx, 'glass', s.l + 16, s.t + 4, 40, 40, '', 'back', 'back');
      text(ctx, '도감', view.w / 2, cdx.titleY, 17, UC.text, 'center', '600');
      text(ctx, cdx.countStr, cdx.left + cdx.listW, cdx.titleY, 13, UC.muted, 'right', 'normal');
    } else {
      text(ctx, '도감', cdx.left, cdx.titleY, 30, UC.bone, 'left', '800');
      text(ctx, cdx.countStr, cdx.left + cdx.listW, cdx.titleY + 6, 13, UC.muted, 'right', 'normal');
    }
    kit.drawSegmented(ctx, cdx.segX, cdx.segY, cdx.segW, CX_SEC_NAMES, cdx.sec, false);
    // 다른 구획에 새 항목이 있으면 그 칸 위에 점
    if (on) {
      cw = Math.floor((cdx.segW - 4) / CXD.SECTIONS.length);
      for (i = 0; i < CXD.SECTIONS.length; i++) {
        if (i === cdx.sec || LW.codex.freshCount(i) === 0) continue;
        x = cdx.segX + 2 + i * cw + cw / 2 + 20; y = cdx.segY + 9;
        ctx.beginPath(); ctx.arc(x, y, 3.5, 0, TAU); ctx.fillStyle = UC.accent; ctx.fill();
      }
    }
    curFont = '';
    if (cdx.sec === 0) text(ctx, CXD.RULE, cdx.left + 4, cdx.ruleY, 13, UC.bone, 'left', 'normal', cdx.listW - 8);
    drawCxList(ctx);
    drawCxDesc(ctx);
    if (!paused) drawTabBar(ctx, run);
  }

  ui.refreshBest();
})();
