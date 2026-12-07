// 자동 검사 모드: ?autotest=N
// 오류를 모으고, 플레이어를 자동으로 움직이고, N초가 지나면 결과 JSON을 <pre id="autotest">에 쓴다.
// 결과 JSON: ok는 "수집된 오류가 없음", reached는 "목표 시각에 도달했거나 승리", died는 "사망으로 끝남"이다.
// 보조 옵션: &start=초(그 시각부터 시작, N은 그 뒤로 더 돌 시간), &build=all|alt(시작 빌드와 자동 레벨업),
//           &rounds=N(연속 N판, 사망하면 다시 하기), &dieat=초(각 판을 그 시각에 사망시킴),
//           &snapstate=TITLE|RESULT|PAUSED|SETTINGS|SELECT|GROWTH|RANKING|CODEX|LEVELUP(그 화면이 그려진 뒤 스냅샷. LEVELUP은 스냅샷 시각에 레벨업 창을 열고 찍는다),
//           &snapstate=DAILY(오늘의 도전 화면), &dailyfake=변형자 id[,in][,me][,캐릭터 id](서버 없이 오늘 정보를 심음, acct=1과 함께), &rankdiff=today(오늘 순위 스냅샷), &dailyrun=1(서버가 정한 도전 판으로 시작, devlogin과 함께, 종단 검사용),
//           &rankdiff=easy|normal|hard|hell(RANKING 스냅샷의 난이도 줄. 설정 난이도로 들어오는 경로도 함께 확인하며 저장하지 않는다. 가짜 순위 20줄을 넣으므로 &acct=1만 있으면 서버 없이 찍힌다),
//           &growtab=up|tree|relic, &growsel=재주칸id 또는 유물 id, &growch=캐릭터번호(GROWTH 스냅샷의 탭, 고른 칸, 캐릭터 가지), &snapmeta=1(스냅샷용 성장 상태를 심고 결과 화면에 불씨와 빛 획득 줄을 채움, &pure=1을 더하면 맨몸 도전 표시), &char=oren|hanui|sol|miru(시작 캐릭터 강제, 해금 건너뜀),
//           &codex=1(도감 기록을 켬. 결과 JSON에 codex 항목이 생김. 없으면 도감을 읽지도 쓰지도 않아 결과가 같음), &codexall=1(도감 저장소에 모두 열린 값과 등불지기 4명이 열리는 기록을 심음, &codexfresh=1을 더하면 본 항목 없음),
//           &codextab=0~5(CODEX 스냅샷의 구획. 2가 유물, &snaprelics=1을 더하면 가진 유물 7개), &codexsel=항목id(고른 항목), &codexscroll=px(목록 끌기 위치),
//           &mappop=1(snapstate=TITLE와 함께: 길 고르기 팝업을 연 채로 스냅샷, 맵 줄이 없어도 연다),
//           &codexpause=1(snapstate=PAUSED와 snap=T1,T2: 시트를 찍고 도감을 열어 찍고 닫은 뒤 판 시간과 처치 수가 같은지 확인),
//           &crowd=1(적 풀을 가득 채움), &killlast=1(마지막 그림자 HP를 1로),
//           &map=gloom(그 맵으로 판을 엶, 해금 건너뜀, 기본 맵이 아닐 때만 결과 JSON에 map, mapRule이 생김),
//           &nolantern=1(등불 규칙 끄기, 1.2.7과 같은 결과), &brazier=1(8초마다 가까이 꺼진 봉화), &thief=1(5초마다 심지 도둑 1마리), &firepct=0.3(불을 그 비율로 고정, god=1과 함께),
//           &god=1(무적), &elite=1(15초마다 엘리트), &candle=1(6초마다 가까운 촛대), &snap=T1,T2(게임 초에 캔버스를 PNG base64로 <pre id="snap-T">에 기록),
//           &bot=1(밸런스 점검용 휴리스틱 봇: 덜 붐비는 쪽과 보석 쪽으로 이동, 적 탄과 예고를 피하고, 레벨업 카드를 규칙으로 고름),
//           &bot=naive(선택 캐릭터의 시작 무기만 유지하는 무강화 봇: 새 무기와 패시브 카드를 거절), &seed=N(난수 시드, 기본 12345).
//           &noskill=1(특수 스킬 끄기), &skillside=left(스킬 버튼 왼쪽), &skillauto=1(스킬 자동 사용 설정 켜기), &skillforce=1(스킬이 준비되면 조건 없이 바로 사용, 검사용), &shake=0(화면 흔들림 끄기), &reducefx=1(강한 효과 줄이기 켜기). 스킬은 봇이면 LW.skill.shouldAuto() 조건에서 자동으로 쓴다.
//           &snaprelics=1(스냅샷용 유물 상태를 심음: 가진 유물 7개와 장착 2개, 계정 기능이 켜진 것처럼 보임. 서버를 쓰지 않고 저장하지 않음. 성장 화면은 &growtab=relic),
//           &meta=mid|max|max-up|max-tree(성장 프리셋 주입, 저장소를 읽거나 쓰지 않음. 없으면 성장 0), &relics=id,id(유물 주입, 최대 2개, 저장소와 가진 목록을 읽지 않음. 없으면 유물 0).
//           봇은 input.auto(이동 벡터)로만 움직이고 게임 규칙과 수치는 건드리지 않는다. 결과 JSON의 bot 항목에 사망 시각, 레벨, 처치 수, 진화 수, 분당 받은 피해가 들어간다.
(function () {
  const STATE = LW.STATE;
  const N = LW.params.autotest;
  const BENCH = LW.params.bench;
  const FLOW = LW.params.flow === 'acct';
  const flow = { active: false, step: 0, t: 0, log: [] };   // 판이 끝난 뒤 계정, 순위표 화면을 거치는 시나리오(flow=acct)
  let acctSince = 0;                                      // acct=1: 계정 준비를 기다리기 시작한 시각
  let benchPlay = 0, benchLast = 0;   // bench: PLAYING 상태로 흐른 실제 시간(ms)
  const START = LW.params.start;
  const autotest = LW.autotest = { active: LW.AUTOTEST, done: false, errors: [], seconds: N, angle: 0, endTime: START + N, snapsTaken: [] };
  // 게스트 기록과 설정 심기: storage.js 보다 먼저 실행되므로 LW.records 와 LW.settings 가 이 값을 읽는다
  if (LW.params.guestRec && N > 0) {
    try {
      localStorage.setItem('lanternwake.v1.records', JSON.stringify({ bestTime: 120, bestKills: 200, bestLevel: 5, wins: 0, runs: 3, fullDawns: 0, era: 2 }));
      localStorage.setItem('lanternwake.v1.settings', JSON.stringify({ sound: false, vibrate: true, dmgNumbers: true, quality: 'auto', rev: Date.now() }));
    } catch (e) { /* 무시 */ }
  }
  // 도감 심기: codexall=1이면 도감 저장소를 모두 열린 값으로 채우고(retro 완료), 등불지기가 모두 열리도록 기록도 심는다. storage.js와 codex.js보다 먼저 실행된다.
  if (LW.params.codexAll && N > 0) {
    try {
      localStorage.setItem('lanternwake.v1.codex', JSON.stringify({ v: 2, bits: new Array(33).join('f'), seen: LW.params.codexFresh ? new Array(33).join('0') : new Array(33).join('f'), retro: 1 }));
      if (!LW.params.guestRec) localStorage.setItem('lanternwake.v1.records', JSON.stringify({ bestTime: 700, bestKills: 900, bestLevel: 20, wins: 3, runs: 25, fullDawns: 1, era: 2 }));
    } catch (e) { /* 무시 */ }
  }
  // 설정 심기: skillside=left, skillauto=1, shake=0, reducefx=1 이면 저장된 설정에 그 값을 얹는다(스킬 버튼 위치, 자동 사용 경로, 이펙트 설정 검사용)
  // shake, reducefx를 심을 때는 fxInit도 켜서 첫 실행의 시스템 설정 반영이 덮어쓰지 않게 한다.
  if ((LW.params.skillSide || LW.params.skillAuto || LW.params.shakeOff || LW.params.reduceFx) && N > 0) {
    try {
      const stRaw = localStorage.getItem('lanternwake.v1.settings'), stObj = stRaw ? JSON.parse(stRaw) : {};
      if (LW.params.skillSide) stObj.skillSide = LW.params.skillSide;
      if (LW.params.skillAuto) stObj.skillAuto = true;
      if (LW.params.shakeOff) { stObj.shake = false; stObj.fxInit = true; }
      if (LW.params.reduceFx) { stObj.reduceFx = true; stObj.fxInit = true; }
      localStorage.setItem('lanternwake.v1.settings', JSON.stringify(stObj));
    } catch (e) { /* 무시 */ }
  }
  // 맵 심기: map=맵 id와 snapstate=TITLE이면 고른 맵(settings.map)을 저장소에 심는다. 홈의 맵 줄과 미리보기 배경 확인용이다(codexall=1과 함께 쓰면 맵이 열린 상태).
  // 판의 맵은 이 값이 아니라 map= 매개변수가 정한다. 다른 프로필에는 영향이 없다.
  if (LW.params.map && N > 0 && new URLSearchParams(location.search).get('snapstate') === 'TITLE') {
    try {
      const stRaw2 = localStorage.getItem('lanternwake.v1.settings'), stObj2 = stRaw2 ? JSON.parse(stRaw2) : {};
      stObj2.map = LW.params.map;
      localStorage.setItem('lanternwake.v1.settings', JSON.stringify(stObj2));
    } catch (e) { /* 무시 */ }
  }
  // 성장 화면 스냅샷용 매개변수(config.js를 건드리지 않고 주소에서 직접 읽는다)
  const QS = new URLSearchParams(location.search);
  // snaprelics=1: 가진 유물 7개와 장착 2개를 심는다(화면 확인 전용, 서버를 쓰지 않는다). &noacct=1이면 계정 기능을 켜지 않아 구획이 2칸이다.
  const SNAP_RELICS = QS.get('snaprelics') === '1', SEED_RELICS = SNAP_RELICS || (LW.params.codexAll && N > 0);
  let relicsSeeded = false;
  function seedRelics() {
    const account = LW.account;
    let have = ['hearthember', 'flint', 'ashwick', 'oilvial', 'reedsandal', 'waxseal', 'bonedice'];
    // codexall=1만 쓰면 도감의 유물 칸(비트 72~89)이 모두 열리도록 18개 전부를 가진 것으로 심는다(snaprelics=1이면 위의 7개를 쓴다)
    if (LW.params.codexAll && !SNAP_RELICS) have = LW.RELICS.LIST.map(function (r) { return r.id; });
    if (!LW.params.noacct) account.enabled = true;
    account.relicsHave = function () { return have; };
    account.relicsActive = function () { return true; };
    account.relicsDailyLeft = function () { return 2; };
    if (SNAP_RELICS) LW.settings.relicEq = 'hearthember,flint';     // codexall만 쓸 때는 장착하지 않아 판이 달라지지 않는다
    LW.settings.relicSeen = '';
  }
  const SNAP_META = QS.get('snapmeta') === '1';
  let metaSeeded = false, resultSeeded = false, dailySeeded = false, dailyRunState = 0, titleAt0 = 0;
  // dailyfake=변형자 id[,in][,me][,캐릭터 id]: 서버 없이 오늘 정보를 심는다(화면 확인 전용). 오늘 날짜는 가짜 값이다.
  function seedDailyFake() {
    const parts = LW.params.dailyFake.split(','), mod = parts[0];
    let login = false, me = false, ch = '', i;
    for (i = 1; i < parts.length; i++) { if (parts[i] === 'in') login = true; else if (parts[i] === 'me') me = true; else ch = parts[i]; }
    if (LW.DAILY.mods[mod] && LW.DAILY.mods[mod].fixedChar && !ch) ch = 'miru';
    LW.daily.inject({ day: '2026-12-06', mod: mod, char: ch, endsAt: Date.now() / 1000 + 3 * 3600 + 12 * 60 + 45, bonus: 60, total: 128,
      me: me ? { rank: 7, timeMs: 312000, kills: 640, bonusPaid: false } : null }, login);
  }
  // 지금 화면의 메뉴 버튼이 44 CSS px 이상이고 겹치지 않는지 본다(문제는 오류로 모은다)
  function checkBtns(tag) {
    LW.ui.layout();
    const p = LW.ui.btnProblems();
    let i;
    for (i = 0; i < p.length; i++) push(tag + ': ' + p[i]);
  }
  const dir = { x: 0, y: 0 };
  const snaps = LW.params.snap.slice().sort(function (a, b) { return a - b; });
  let snapIdx = 0;
  if (!autotest.active) return;

  function str(v) {
    try { return typeof v === 'string' ? v : (v && v.stack) || JSON.stringify(v); }
    catch (e) { return String(v); }
  }
  function push(msg) { if (autotest.errors.length < 50) autotest.errors.push(msg); }

  const prevOnError = window.onerror;
  window.onerror = function (msg, src, line, col) {
    push('onerror: ' + msg + ' (' + src + ':' + line + ':' + col + ')');
    if (prevOnError) return prevOnError.apply(this, arguments);
    return false;
  };
  window.addEventListener('unhandledrejection', function (e) {
    push('unhandledrejection: ' + str(e.reason));
  });
  const origErr = console.error;
  console.error = function () {
    const parts = [];
    for (let i = 0; i < arguments.length; i++) parts.push(str(arguments[i]));
    push('console.error: ' + parts.join(' '));
    return origErr.apply(console, arguments);
  };

  // ===== 봇(&bot=1, &bot=naive) =====
  const BOT = LW.params.bot, NAIVE = BOT === 'naive';
  const botDmg = new Float64Array(15);      // 1분 단위로 받은 피해 합(방어력 적용 뒤 실제로 깎인 HP)
  const botEvoAt = [];                      // 진화가 일어난 게임 시각
  let botHooked = false, botT = 0, botPrev = 0;
  const GN = 14, GC = 48, GH = GN * GC / 2;  // 밀도 그리드: 칸 48, 14x14, 플레이어 중심 +-336
  const dens = new Float32Array(GN * GN), blur = new Float32Array(GN * GN);
  const NDIR = 16, COS = [], SIN = [], score = new Float64Array(NDIR);
  const RAY_D = [30, 70, 110, 150], RAY_W = [1, 0.9, 0.7, 0.5];
  const nearBuf = [];
  let nearN = 0;
  const BZ_K = 3;      // 봉화와 도둑 점수 배율(DESIGN-130-LANTERN.md 5장의 값은 보석 점수에 묻혀 봇이 봉화에 거의 가지 않아 3배로 둔다)
  for (let bk = 0; bk < NDIR; bk++) { COS.push(Math.cos(bk * Math.PI * 2 / NDIR)); SIN.push(Math.sin(bk * Math.PI * 2 / NDIR)); }

  // 받은 피해를 기록한다. 원래 hurt를 그대로 부르고 HP가 깎인 양만 잰다(규칙은 바뀌지 않는다).
  function botHook() {
    if (botHooked) return;
    botHooked = true;
    const player = LW.player, orig = player.hurt;
    player.hurt = function (dmg) {
      const before = player.hp;
      orig.call(player, dmg);
      const m = Math.min(14, (LW.game.time / 60) | 0);
      botDmg[m] += before - player.hp;
    };
  }

  // 1) 주변 적 밀도 그리드(접촉 피해가 클수록, 엘리트와 보스일수록 가중치가 큼)를 3x3으로 흐려 방향별 광선 위를 읽는다
  function botCrowd(player) {
    let i, k, j, dx, dy, d, dot, enemy;
    dens.fill(0);
    const items = LW.enemies.items, n = LW.enemies.count; nearN = 0;
    for (i = 0; i < n; i++) {
      enemy = items[i];
      if (!enemy.active) continue;
      dx = enemy.x - player.x; dy = enemy.y - player.y;
      if (dx <= -GH || dx >= GH || dy <= -GH || dy >= GH) continue;
      let w = 1 + enemy.dmg * 0.08;
      if (enemy.elite) w *= 2;
      if (enemy.boss) w *= 3;
      dens[(((dy + GH) / GC) | 0) * GN + (((dx + GH) / GC) | 0)] += w;
      if (dx * dx + dy * dy < 100 * 100) nearBuf[nearN++] = enemy;
    }
    for (let gy = 0; gy < GN; gy++) {
      for (let gx = 0; gx < GN; gx++) {
        let sum = 0;
        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            const cx = gx + ox, cy = gy + oy;
            if (cx >= 0 && cy >= 0 && cx < GN && cy < GN) sum += dens[cy * GN + cx];
          }
        }
        blur[gy * GN + gx] = sum;
      }
    }
    for (k = 0; k < NDIR; k++) {
      for (j = 0; j < RAY_D.length; j++) {
        const qx = (COS[k] * RAY_D[j] + GH) / GC, qy = (SIN[k] * RAY_D[j] + GH) / GC;
        score[k] -= RAY_W[j] * 0.45 * blur[(qy | 0) * GN + (qx | 0)];
      }
    }
    // 바로 옆의 적 쪽으로는 가지 않는다
    for (i = 0; i < nearN; i++) {
      enemy = nearBuf[i];
      dx = enemy.x - player.x; dy = enemy.y - player.y; d = Math.sqrt(dx * dx + dy * dy) || 1;
      if (d > enemy.r + player.r + 40) continue;
      for (k = 0; k < NDIR; k++) {
        dot = (dx * COS[k] + dy * SIN[k]) / d;
        if (dot > 0) score[k] -= 5 * dot * (1 + enemy.dmg * 0.05);
      }
    }
  }

  // 2) 보석 쪽으로
  function botGems(player) {
    let i, k, dx, dy, d, dot;
    const items = LW.gems.items, n = LW.gems.count;
    for (i = 0; i < n; i++) {
      const gm = items[i];
      if (!gm.active) continue;
      dx = gm.x - player.x; dy = gm.y - player.y; d = Math.sqrt(dx * dx + dy * dy);
      if (d > 320 || d < 1) continue;
      const f = (1 + Math.min(gm.value, 20) * 0.1) * 1.6 / (1 + d / 120) / d;
      for (k = 0; k < NDIR; k++) {
        dot = dx * COS[k] + dy * SIN[k];
        if (dot > 0) score[k] += dot * f;
      }
    }
  }

  // 상자는 진화에 필요하므로 크게, 기름은 HP가 모자랄 때, 자석종과 정화의 빛은 조금.
  // 촛대는 부서지면 기름(60%)이 나오므로 HP가 모자랄 때 찾아간다(무강화 봇은 불씨 화살로 부수기 어려워 제외).
  function botItems(player) {
    let i, k, dx, dy, d, dot;
    const items = LW.pickups.items, n = LW.pickups.count;
    const PICKUP = LW.PK, low = player.hp < player.maxHp * 0.7;
    for (i = 0; i < n; i++) {
      const pickup = items[i];
      if (!pickup.active) continue;
      const kw = pickup.kind === PICKUP.CHEST || pickup.kind === PICKUP.BOSS_CHEST ? 4 : (pickup.kind === PICKUP.OIL ? (low ? 3 : 0.5) : (pickup.kind === PICKUP.BELL ? 1.5 : (pickup.kind === PICKUP.LIGHT ? 2 : (pickup.kind === PICKUP.FLAME ? (low ? 3 : 1) : (pickup.kind === PICKUP.CANDLE && !NAIVE ? (low ? 2.5 : 0.8) : 0)))));
      if (!kw) continue;
      dx = pickup.x - player.x; dy = pickup.y - player.y; d = Math.sqrt(dx * dx + dy * dy);
      if (d > 700 || d < 1) continue;
      for (k = 0; k < NDIR; k++) {
        dot = (dx * COS[k] + dy * SIN[k]) / d;
        if (dot > 0) score[k] += kw * dot;
      }
    }
  }

  // 2.5) 등불 규칙(DESIGN-130-LANTERN.md 5장): 꺼진 봉화 1.5(불 70% 미만이거나 100 안의 적이 12 이상이면 3, 거리 700 안), 밝히는 중 중심에서 40 밖이면 4,
  // 켜진 봉화 3(불이 모자라고 봉화에 불이 남았을 때), 불을 든 도둑 2(200 안). 불꽃 아이템은 위 아이템 점수에서 센다. 위험 감점이 더 크다.
  function botLantern(player) {
    let i, k, dx, dy, d, dot, enemy;
    const bzs = LW.braziers.items, hurt = player.hp < player.maxHp * 0.7;
    for (i = 0; i < bzs.length; i++) {
      const bz = bzs[i];
      if (!bz.on) continue;
      dx = bz.x - player.x; dy = bz.y - player.y; d = Math.sqrt(dx * dx + dy * dy);
      if (d > 700 || d < 1) continue;
      let bw2;
      if (!bz.lit) bw2 = (bz.prog > 0 && d > 40) ? 4 : ((hurt || nearN >= 12) ? 3 : 1.5);
      else if (player.hp < player.maxHp - 5 && bz.fire > 0) bw2 = d > 40 ? 3 : 0;
      else continue;
      if (!bw2) continue;
      bw2 *= BZ_K;
      for (k = 0; k < NDIR; k++) {
        dot = (dx * COS[k] + dy * SIN[k]) / d;
        if (dot > 0) score[k] += bw2 * dot;
      }
    }
    const items = LW.enemies.items, n = LW.enemies.count;
    for (i = 0; i < n; i++) {
      enemy = items[i];
      if (!enemy.active || enemy.carry <= 0) continue;
      dx = enemy.x - player.x; dy = enemy.y - player.y; d = Math.sqrt(dx * dx + dy * dy);
      if (d > 200 || d < 1) continue;
      for (k = 0; k < NDIR; k++) {
        dot = (dx * COS[k] + dy * SIN[k]) / d;
        if (dot > 0) score[k] += 2 * BZ_K * dot;
      }
    }
  }

  // 3) 적 탄: 방향 k로 가면 탄과 닿는지 0.1~1.2초 앞까지 본다(확실한 피해라 군중 감점보다 크게. 탄은 속도 170이라 플레이어보다 빨라 일찍 옆으로 비켜야 한다)
  function botBullets(player, sp) {
    let i, k, dx, dy;
    const items = LW.ebullets.items, n = LW.ebullets.count;
    for (i = 0; i < n; i++) {
      const b = items[i];
      dx = b.x - player.x; dy = b.y - player.y;
      if (dx * dx + dy * dy > 300 * 300) continue;
      const br = b.r + player.r + 8;
      for (k = 0; k < NDIR; k++) {
        for (let t = 0.1; t <= 1.21; t += 0.1) {
          const ex = b.x + b.vx * t - (player.x + COS[k] * sp * t), ey = b.y + b.vy * t - (player.y + SIN[k] * sp * t);
          if (ex * ex + ey * ey < br * br) { score[k] -= 28 * (1.5 - t); break; }
        }
      }
    }
  }

  // 4) 예고 원: 터지는 시각의 위치가 원 안이면 크게 감점(군중을 뚫고 나가는 접촉 피해보다 확실한 큰 피해이므로 밀도 감점보다 훨씬 크게)
  function botTele(player, sp) {
    let i, k;
    const items = LW.areas.items, n = LW.areas.count;
    let teleBig = false;
    for (i = 0; i < n; i++) {
      const a = items[i];
      if (a.kind !== LW.AREA.TELE || a.life <= 0) continue;
      if (a.r > 100) teleBig = true;
      const life = a.life + 0.05, rr = a.r + player.r * 0.5 + 4;
      for (k = 0; k < NDIR; k++) {
        const tx = player.x + COS[k] * sp * life - a.x, ty = player.y + SIN[k] * sp * life - a.y;
        if (tx * tx + ty * ty < rr * rr) score[k] -= 60;
      }
    }
    return teleBig;
  }

  // 5) 예고선과 돌진: 멧돼지(340/s, 0.6초)와 마지막 그림자(400/s, 0.5초)의 돌진 경로와 겹치는 방향은 감점
  function botCharge(player, sp) {
    let i, k, enemy;
    const items = LW.enemies.items, n = LW.enemies.count;
    for (i = 0; i < n; i++) {
      enemy = items[i];
      if (!enemy.active || enemy.aiState === 0 || (enemy.def.ai !== 'charge' && enemy.def.ai !== 'last')) continue;
      const dsp = enemy.def.ai === 'charge' ? 340 : 400, dT = enemy.def.ai === 'charge' ? 0.6 : 0.5;
      const warn = enemy.aiState === 1 ? enemy.aiT : 0, dashLeft = enemy.aiState === 1 ? dT : enemy.aiT;
      const hr = enemy.r + player.r + 8;
      for (k = 0; k < NDIR; k++) {
        for (let t2 = 0.05; t2 <= 1.3; t2 += 0.1) {
          let run = t2 - warn;
          if (run < 0) run = 0; else if (run > dashLeft) run = dashLeft;
          const hx = enemy.x + enemy.ax * dsp * run - (player.x + COS[k] * sp * t2), hy = enemy.y + enemy.ay * dsp * run - (player.y + SIN[k] * sp * t2);
          if (hx * hx + hy * hy < hr * hr) { score[k] -= 40 * (1.5 - t2 * 0.5); break; }
        }
      }
    }
  }

  // 6) 흔들림을 줄이려고 직전 방향을 조금 선호. 큰 예고 원(잿더미 거인, 반경 110)은 빠져나갈 거리 여유가 4 단위뿐이라
  //    방향을 바꾸면 못 나가므로, 예고 중에는 직전 방향을 강하게 유지한다.
  function botSteer(teleBig) {
    let k;
    const keep = teleBig ? 30 : 0.4;
    score[botPrev] += keep;
    score[(botPrev + 1) % NDIR] += keep / 2; score[(botPrev + NDIR - 1) % NDIR] += keep / 2;
    let best = botPrev;
    for (k = 0; k < NDIR; k++) if (score[k] > score[best]) best = k;
    botPrev = best;
    dir.x = COS[best]; dir.y = SIN[best];
  }

  // 30Hz로 이동 방향을 새로 고른다. 16방향마다 점수를 매겨 가장 높은 방향의 단위 벡터를 input.auto로 넘긴다.
  // 점수는 항목별 함수가 같은 score 배열에 차례로 더하고 뺀다(부동소수 합산 순서가 결과를 정하므로 순서를 바꾸지 않는다).
  function botMove(dt) {
    botT -= dt;
    if (botT > 0) return;
    botT = 1 / 30;
    const player = LW.player, sp = player.speed * player.moveMul;
    for (let k = 0; k < NDIR; k++) score[k] = 0;
    botCrowd(player);
    botGems(player);
    botItems(player);
    if (LW.LANTERN.on) botLantern(player);
    botBullets(player, sp);
    const teleBig = botTele(player, sp);
    botCharge(player, sp);
    botSteer(teleBig);
  }

  // 레벨업 카드 점수. 높은 쪽을 고르고, 0 이하는 거절한다(무강화 봇만 거절이 나온다).
  // 보유 무기 레벨업 > 진화 짝 패시브(새로 얻기) > 새 무기(슬롯 채우기) > 진화 짝 패시브 레벨업 > 빛나는 심장 > 그 밖의 새 패시브 > 그 밖의 패시브 레벨업
  function botCardScore(c) {
    const run = LW.game;
    let i, weapon = null, p = null;
    if (c.type === 'heal') return 1;
    if (c.type === 'weapon') {
      for (i = 0; i < run.weapons.length; i++) if (run.weapons[i].def.id === c.id) weapon = run.weapons[i];
      if (NAIVE) return c.id === LW.curChar().weapon ? 100 : 0;
      if (!weapon) return 60;
      const evo = LW.EVO_BY_WEAPON[c.id];
      let partner = false;
      for (i = 0; evo && i < run.passives.length; i++) if (run.passives[i].def.id === evo.passive) partner = true;
      return 100 + weapon.lv * 2 + (partner ? 6 : 0);
    }
    if (NAIVE) return 0;
    for (i = 0; i < run.passives.length; i++) if (run.passives[i].def.id === c.id) p = run.passives[i];
    let isPartner = false;
    for (i = 0; i < run.weapons.length; i++) {
      const ev = LW.EVO_BY_WEAPON[run.weapons[i].def.id];
      if (ev && ev.passive === c.id && !run.weapons[i].evolved) isPartner = true;
    }
    if (isPartner) return p ? 40 : 90;
    if (c.id === 'P7') return p ? 25 : 45;   // 빛나는 심장(최대 HP와 재생): 회복 수단이 이것뿐이라 사람이 흔히 먼저 고른다
    return p ? 20 : 30;
  }
  function botLevelup(run) {
    const levelup = LW.levelup;
    let best = -1, bs = 0, i;
    for (i = 0; i < levelup.n; i++) {
      const s = botCardScore(levelup.cands[i]);
      if (s > bs) { bs = s; best = i; }
    }
    // 다시 뽑기(재주): 가장 좋은 카드 점수가 60 미만(보유 무기 레벨업도 새 무기도 없음)이면 쓴다. naive 봇은 쓰지 않는다.
    if (!NAIVE && bs < 60 && levelup.rerollsLeft > 0 && levelup.reroll()) return;
    if (best >= 0) { levelup.choose(best); return; }
    // 거절: 카드를 고르지 않고 레벨업 창만 닫는다(choose의 끝부분과 같은 경로)
    run.pending--;
    if (run.pending > 0) levelup.open();
    else run.setState(STATE.PLAYING);
  }

  // 게임 시간 1스텝마다 호출: 플레이어가 원을 그리며 움직인다(봇이면 botMove)
  autotest.tick = function (dt) {
    if (BOT) { botMove(dt); LW.input.auto = dir; return; }
    autotest.angle += dt * 0.5;
    dir.x = Math.cos(autotest.angle); dir.y = Math.sin(autotest.angle);
    // 상자와 아이템이 떨어져 있으면 가장 가까운 것 쪽으로 간다(획득 경로 검사). 촛대는 부서져야 해서 목표로 삼지 않는다.
    const pickups = LW.pickups, player = LW.player;
    let best = 1e12;
    for (let i = 0; i < pickups.count; i++) {
      if (pickups.items[i].kind === LW.PK.CANDLE) continue;
      const dx = pickups.items[i].x - player.x, dy = pickups.items[i].y - player.y, d2 = dx * dx + dy * dy;
      if (d2 < best && d2 < 640000) { best = d2; const d = Math.sqrt(d2) || 1; dir.x = dx / d; dir.y = dy / d; }
    }
    // 봉화: 꺼진 봉화는 곁에 머물러 밝히고, 켜진 봉화는 불이 모자랄 때 곁에 선다(진행 원 안에서는 멈춘다)
    const bl = LW.braziers.items;
    let bb = null, bbd = 640000;
    for (let bi2 = 0; bi2 < bl.length; bi2++) {
      const br = bl[bi2];
      if (!br.on || (br.lit && !(player.hp < player.maxHp * 0.8 && br.fire > 0))) continue;
      const bx = br.x - player.x, by = br.y - player.y, bd2 = bx * bx + by * by;
      if (bd2 < bbd) { bbd = bd2; bb = br; }
    }
    if (bb) {
      const bdd = Math.sqrt(bbd) || 1;
      if (bdd < 30) { dir.x = 0; dir.y = 0; } else { dir.x = (bb.x - player.x) / bdd; dir.y = (bb.y - player.y) / bdd; }
    }
    LW.input.auto = dir;
  };

  // 빌드별 시작 무기와 패시브. 아직 없는 항목(구현 전 단계)은 건너뛴다.
  const BUILDS = {
    all: { w: ['ember', 'orbit', 'halo', 'scythe', 'bell', 'disc'], p: ['P2', 'P4', 'P7', 'P1', 'P3', 'P5'] },
    alt: { w: ['ember', 'flask', 'seed'], p: ['P8', 'P9', 'P6', 'P10', 'P1', 'P7'] }
  };
  const buildCfg = BUILDS[LW.params.build] || null;
  let stepT = 0, stepRR = 0;

  // 연속 판 검사: 판이 시작된 직후의 풀 활성 수와 상태를 기록해 초기화가 됐는지 본다
  const ROUNDS = LW.params.rounds;
  let roundNo = 1, roundT = 0, roundsDone = 0, resultAt = 0, titleAt = 0, mapPopAt = 0, sceneAt = 0, scene = 0, rankFaked = false;
  let toastSeen = 0;
  const cxPause = { stage: 0, time: 0, kills: 0 };      // codexpause=1: 일시정지 시트, 도감 열기, 닫기 뒤 판 시간과 처치 수 비교
  autotest.roundStarts = [];
  autotest.roundEnds = [];
  // 판이 끝난 시점의 상태(재시작 전에 풀에 무엇이 남아 있었는지 보여 준다)
  function endNote(run) {
    const note = { time: r2(run.time), kills: run.kills, died: !run.won, level: run.level, enemies: LW.enemies.count, projectiles: LW.projectiles.count,
      areas: LW.areas.count, gems: LW.gems.count, pickups: LW.pickups.count, particles: LW.particles.count, glowParts: LW.glowParts.count, rings: LW.rings.count,
      skillUses: LW.skill.uses, skillCd: r2(LW.skill.cdLeft), surviveUsed: LW.player.surviveUsed, rerollsUsed: LW.levelup.rerollsUsed };
    if (run.map !== LW.MAPS.def) note.mapRule = { drained: round(run.mapRule.drained, 3), safeT: round(run.mapRule.safeT, 3) };     // 기본 맵이 아닐 때만(기본 맵의 결과 JSON은 그대로)
    return note;
  }
  function noteRoundStart(run) {
    autotest.roundStarts.push({
      enemies: LW.enemies.count, projectiles: LW.projectiles.count, areas: LW.areas.count, ebullets: LW.ebullets.count,
      gems: LW.gems.count, pickups: LW.pickups.count, particles: LW.particles.count, glowParts: LW.glowParts.count, rings: LW.rings.count, dmgNums: LW.dmgNums.count,
      hp: LW.player.hp, maxHp: LW.player.maxHp, time: run.time, level: run.level, kills: run.kills, pending: run.pending,
      skillCd: LW.skill.cdLeft, skillUses: LW.skill.uses, weapons: run.weapons.length, passives: run.passives.length, evolved: run.weapons.some(function (weapon) { return weapon.evolved; }),
      candles: LW.pickups.nCandle, boss: !!LW.enemies.boss, won: run.won, toast: run.toastT, mapItems: run.mapStats.candleSpawned,
      grow: LW.meta.snap.grow, surviveUsed: LW.player.surviveUsed, rerollsLeft: LW.levelup.rerollsLeft, rerollsUsed: LW.levelup.rerollsUsed, skillCdMax: LW.skill.def ? LW.skill.def.cd : 0
    });
    // 기본 맵이 아닐 때만: 맵 id, 맵 규칙 집계(앞 판의 값이 남지 않고 0에서 시작하는지), 덮어쓴 봉화 첫 등장 시각(맵 값이 들어갔는지)
    if (run.map !== LW.MAPS.def) {
      const rs0 = autotest.roundStarts[autotest.roundStarts.length - 1];
      rs0.map = run.map; rs0.mapRule = { drained: run.mapRule.drained, safeT: run.mapRule.safeT }; rs0.brazierFirst = LW.LANTERN.brazier.first;
    }
    roundT = 0;
  }

  // 효과음 호출 경로 검사: 모든 효과음을 한 번씩 불러 예외가 없는지 본다(맨 처음 판에서만)
  let audioChecked = false;
  function audioCheck() {
    if (audioChecked) return;
    audioChecked = true;
    const names = ['hit', 'gem', 'levelup', 'hurt', 'chest', 'bossWarn', 'win', 'lose', 'start', 'pickup', 'candle', 'skill'];
    for (let i = 0; i < names.length; i++) {
      try { LW.audio[names[i]](); } catch (e) { push('audio.' + names[i] + ': ' + str(e)); }
    }
    try { LW.audio.vibrate(10); LW.audio.suspend(); LW.audio.resume(); LW.audio.applySettings(); } catch (e2) { push('audio: ' + str(e2)); }
  }

  // 새 판이 시작된 직후 한 번 호출: 시간 건너뛰기와 시작 빌드
  autotest.setup = function (run) {
    audioCheck();
    if (START > 0) {
      run.time = START;
      if (LW.spawner.skipTo) LW.spawner.skipTo(START);
    }
    stepT = 0; stepRR = 0;
    if (BOT) { botHook(); botDmg.fill(0); botEvoAt.length = 0; botT = 0; botPrev = 0; }
    if (!buildCfg) return;
    const boostW = START > 0 ? Math.min(7, Math.floor(START / (LW.WIN_TIME / 15))) : 0;
    const boostP = START > 0 ? Math.min(4, Math.floor(START / (LW.WIN_TIME / 4.5))) : 0;
    let i, id;
    run.weapons = [];
    for (i = 0; i < buildCfg.w.length; i++) {
      id = buildCfg.w[i];
      if (!LW.WEAPON_BY_ID[id]) continue;
      const weapon = LW.makeWeapon(id, run.weapons.length);
      weapon.lv = Math.min(weapon.def.maxLv, 1 + boostW);
      run.weapons.push(weapon);
    }
    run.passives = [];
    for (i = 0; i < buildCfg.p.length; i++) {
      id = buildCfg.p[i];
      if (!LW.PASSIVE_BY_ID || !LW.PASSIVE_BY_ID[id]) continue;
      const pd = LW.PASSIVE_BY_ID[id];
      run.passives.push({ def: pd, lv: Math.min(pd.maxLv, 1 + boostP) });
    }
    LW.player.recomputeStats();
  };

  let candleT = 0;
  // &candle=1: 6초마다 가까운 곳에 촛대를 만든다(촛대 부수기, 세 아이템 경로 검사용)
  function candleStep(run, dt) {
    if (!LW.params.candle) return;
    candleT += dt;
    if (candleT < 6) return;
    candleT -= 6;
    LW.spawnCandle(true);
  }

  let brazierT = 0;
  // &brazier=1: 8초마다 가까이 꺼진 봉화를 만든다(밝히기, 빛 터짐, 불 받기 경로 검사용)
  function brazierStep(run, dt) {
    if (!LW.params.brazier) return;
    brazierT += dt;
    if (brazierT < 8) return;
    brazierT -= 8;
    LW.braziers.spawn(true);
  }

  let thiefT = 0;
  autotest.carryLog = [];       // &thief=1: 도둑이 불을 들고 있는 게임 시각(초, 스냅샷 시각을 고르는 용도)
  // &thief=1: 5초마다 심지 도둑 1마리를 시야 테두리에 만든다(훔치기, 불꽃, 달아남 경로 검사용)
  function thiefStep(run, dt) {
    if (!LW.params.thief) return;
    thiefT += dt;
    if (thiefT < 5) return;
    thiefT -= 5;
    const te = LW.spawner.spawnThief();
    // snapcarry=1: 도둑을 플레이어 바로 곁에 놓아 곧바로 훔치고 화면 안에서 달아나게 한다(스냅샷용)
    if (te && QS.get('snapcarry') === '1') { te.x = LW.player.x + 14; te.y = LW.player.y + 10; te.targetBrazier = -1; }
  }
  function carryNote(run) {
    if (!LW.params.thief || autotest.carryLog.length >= 40) return;
    const it = LW.enemies.items, n = LW.enemies.count;
    const player = LW.player, view = LW.view;
    for (let i = 0; i < n; i++) {
      if (!it[i].active || it[i].carry <= 0) continue;
      const t = Math.round(run.time);
      if (autotest.carryLog[autotest.carryLog.length - 1] !== t) { autotest.carryLog.push(t); }
      // snapcarry=1: 불을 든 도둑이 화면 안에 있는 장면을 최대 3장(2초 간격, 이름은 901부터) 찍는다
      if (QS.get('snapcarry') === '1' && carrySnaps < 3 && run.time - carryLast > 1 && (it[i].x - player.x) * (it[i].x - player.x) + (it[i].y - player.y) * (it[i].y - player.y) > 12100 && Math.abs(it[i].x - player.x) < view.w / 2 - 10 && Math.abs(it[i].y - player.y) < view.h / 2 - 10) {
        carrySnaps++; carryLast = run.time; takeSnap(900 + carrySnaps);
      }
      return;
    }
  }
  let carrySnaps = 0, carryLast = -9;

  let eliteT = 0, eliteRR = 0;
  // &elite=1: 15초마다 엘리트를 하나 만든다(엘리트, 상자 경로 검사용)
  function eliteStep(run, dt) {
    if (!LW.params.elite) return;
    eliteT += dt;
    if (eliteT < 15) return;
    eliteT -= 15;
    const ids = ['mite', 'moth', 'mudling', 'spore', 'rusthelm', 'eye', 'boar'];
    let tries = 0, id;
    while (tries++ < ids.length) {
      id = ids[eliteRR++ % ids.length];
      if (LW.ENEMIES[id]) { LW.spawner.spawnElite(id); return; }
    }
  }

  // 2초마다 무기 하나의 레벨을 올린다. 진화 조건이 갖춰진 무기가 있으면 상자를 지급한다.
  function buildStep(run, dt) {
    if (!buildCfg) return;
    stepT += dt;
    if (stepT < 2) return;
    stepT -= 2;
    const list = run.weapons, n = list.length;
    let k;
    for (k = 0; k < n; k++) {
      const weapon = list[(stepRR + k) % n];
      if (weapon.lv < weapon.def.maxLv && !weapon.evolved) { weapon.lv++; stepRR = (stepRR + k + 1) % n; break; }
    }
    LW.player.recomputeStats();
    if (LW.chest && LW.chest.hasEvolvable() && run.giveChest) run.giveChest(false);
  }

  function sinkPost(name, body) {
    if (!LW.params.sink) return;
    try { fetch('/__sink/' + name, { method: 'POST', body: body, keepalive: body.length < 60000 }).catch(function () { /* 무시 */ }); } catch (e) { /* 무시 */ }
  }
  function takeSnap(t) {
    let url = '';
    try { url = LW.canvas.toDataURL('image/png'); } catch (e) { push('snap: ' + str(e)); }
    const pre = document.createElement('pre');
    pre.id = 'snap-' + t;
    pre.textContent = url.slice(url.indexOf(',') + 1);
    document.body.appendChild(pre);
    autotest.snapsTaken.push(t);
    sinkPost('snap-' + t + '.b64', pre.textContent);
  }

  // 계정 준비 대기(acct=1): 서버 확인과 가짜 로그인, 시작 표 받기가 끝나거나 10초가 지날 때까지 타이틀에서 기다린다
  function acctReady(now) {
    const account = LW.account;
    if (!acctSince) acctSince = now;
    if (now - acctSince > 10000) return true;
    if (account.status === 'checking') return false;
    if (LW.params.devLogin && account.status === 'online' && !account.verified) return false;
    if (account.loggedIn && account.status === 'online' && account.ticketCount() < 1) return false;
    return true;
  }

  // 판이 끝난 뒤 화면 순례: 결과 줄, 계정(닉네임 폼 포함), 순위표 두 보드, 로그아웃 뒤 게스트 화면. 끝나면 false.
  function ptr(type, x, y) {
    LW.canvas.dispatchEvent(new PointerEvent(type, { pointerId: 7, clientX: x, clientY: y, bubbles: true, isPrimary: true, pointerType: 'touch' }));
  }
  function flowTick(run, now) {
    const account = LW.account, ui = LW.ui;
    if (!flow.t) flow.t = now;
    const age = now - flow.t;
    function next() { flow.step++; flow.t = 0; }
    const boardsReady = !account.boards.time.loading && !account.boards.kills.loading;
    switch (flow.step) {
      case 0:
        if ((account.lastStatus !== 'pending' || age > 10000) && age >= 800) {
          flow.log.push('result: ' + account.resultLine + ' queue=' + account.queueCount() + ' coins=' + LW.meta.cur().coins + ' grow=' + LW.meta.snap.grow);
          takeSnap('result'); next();
        }
        break;
      case 1: ui.act('title'); next(); break;
      case 2: if (age >= 400) { ui.act('account'); next(); } break;
      case 3:
        if (age >= 500) {
          takeSnap('account');
          // 닉네임 폼: 열고, 값을 넣고, 제출한다(DOM 폼 경로)
          ui.openNick();
          flow.log.push('nickOpen: ' + ui.nickOpen());
          const inEl = document.getElementById('nickIn');
          inEl.value = 'AutoOwl';
          document.getElementById('nick').dispatchEvent(new Event('submit', { cancelable: true }));
          next();
        }
        break;
      case 4:
        if (!ui.nickOpen() || age > 5000) { flow.log.push('nickname: ' + account.nickname + ' set=' + account.nicknameSet); next(); }
        break;
      case 5: if (age >= 500) { takeSnap('account-nick'); ui.act('back'); next(); } break;
      case 6: ui.act('ranking'); next(); break;
      case 7:
        if (age >= 1500 && boardsReady) { takeSnap('ranking'); flow.sub = 0; ptr('pointerdown', 220, 520); next(); }
        break;
      case 8:
        // 세로 끌기: 실제 포인터 이벤트로 목록을 위로 민다(입력 모듈의 끌기 경로)
        flow.sub++;
        ptr('pointermove', 220, 520 - flow.sub * 70);
        if (flow.sub >= 5) { ptr('pointerup', 220, 520 - flow.sub * 70); next(); }
        break;
      case 9: if (age >= 300) { takeSnap('ranking-scrolled'); ui.act('tab_kills'); next(); } break;
      case 10: if (age >= 500) { takeSnap('ranking-kills'); ui.act('back'); next(); } break;
      case 11: account.logout(); next(); break;
      case 12: if (!account.loggedIn || age > 5000) { ui.act('account'); next(); } break;
      case 13: if (age >= 500) { takeSnap('account-guest'); ui.act('back'); ui.act('ranking'); next(); } break;
      case 14: if (age >= 1500 && boardsReady) { takeSnap('ranking-guest'); next(); } break;
      default: return false;
    }
    return true;
  }

  // 타이틀: 스냅샷 시나리오 화면 열기, 오늘의 도전 시작, 일반 시작
  function frameTitle(run, now, sst) {
    if (LW.params.acct && !acctReady(now)) return true;
    if (LW.params.dailyFake && !dailySeeded) { dailySeeded = true; seedDailyFake(); }
    // snapstate=TITLE이면 타이틀이 그려진 뒤 첫 스냅샷을 찍고 시작한다
    if (sst === STATE.TITLE && snapIdx < snaps.length) {
      if (!titleAt) titleAt = now;
      if (now - titleAt < 700) return true;
      // mappop=1이면 길 고르기 팝업을 연 채로 찍는다(맵 줄이 없는 잠금 상태도 보이도록 강제로 연다). 열린 뒤 0.4초 기다려 나타나는 움직임이 끝나게 한다.
      if (QS.get('mappop') === '1') {
        if (!mapPopAt) { LW.ui.openMapPop(true); mapPopAt = now; return true; }
        if (now - mapPopAt < 400) return true;
      }
      checkBtns('home');
      takeSnap(snaps[snapIdx++]);
    }
    // snapstate=SELECT이면 선택 화면을 열고 찍은 뒤 되돌아와 시작한다
    if (sst === STATE.SELECT && snapIdx < snaps.length) {
      if (!titleAt) titleAt = now;
      if (now - titleAt < 700) return true;
      sceneAt = 0;
      LW.ui.act('select');
      return true;
    }
    // snapstate=RANKING이면 순위 화면을 열고 가짜 보드를 넣어 찍은 뒤 되돌아와 시작한다(rankdiff: 들어올 때 설정 난이도)
    if (sst === STATE.RANKING && snapIdx < snaps.length) {
      if (!titleAt) titleAt = now;
      if (now - titleAt < 700) return true;
      sceneAt = 0;
      if (QS.get('rankdiff') && QS.get('rankdiff') !== 'today') LW.settings.difficulty = QS.get('rankdiff');
      LW.ui.act('ranking');
      return true;
    }
    // snapstate=DAILY이면 오늘의 도전 화면을 열고 찍은 뒤 되돌아와 시작한다(dailyfake로 서버 없이 정보를 심는다)
    if (sst === STATE.DAILY && snapIdx < snaps.length) {
      if (!titleAt) titleAt = now;
      if (now - titleAt < 700) return true;
      sceneAt = 0;
      LW.ui.act('daily');
      return true;
    }
    // snapstate=GROWTH이면 성장 화면을 열고 찍은 뒤 되돌아와 시작한다
    if (sst === STATE.GROWTH && snapIdx < snaps.length) {
      if (!titleAt) titleAt = now;
      if (now - titleAt < 700) return true;
      sceneAt = 0;
      LW.ui.act('growth');
      return true;
    }
    // snapstate=CODEX이면 도감 화면을 열고 찍은 뒤 되돌아와 시작한다
    if (sst === STATE.CODEX && snapIdx < snaps.length) {
      if (!titleAt) titleAt = now;
      if (now - titleAt < 700) return true;
      sceneAt = 0;
      LW.ui.act('codex');
      return true;
    }
    // dailyrun=1: 서버가 정한 도전으로 시작한다(표 요청이 끝날 때까지 이 프레임들은 건너뛴다). 실패하면 오류로 모은다.
    if (LW.params.dailyRun) {
      if (dailyRunState === 0) {
        if (!LW.daily.state) { if (now - titleAt0 > 15000) { push('dailyrun: 오늘 정보를 받지 못함'); autotest.finish(); } else if (!titleAt0) titleAt0 = now; return true; }
        dailyRunState = 1;
        LW.daily.start().then(function (r) {
          if (!r.ok) { push('dailyrun: 시작 실패 ' + r.why); dailyRunState = 3; return; }
          dailyRunState = 2; autotest.setup(run); noteRoundStart(run);        // LW.daily.start가 판을 이미 열었다
        });
      }
      if (dailyRunState === 3) { autotest.finish(); return true; }
      return true;
    }
    run.start();
    autotest.setup(run);
    noteRoundStart(run);
    return false;
  }

  // 도감 화면 스냅샷
  function frameCodex(now) {
    if (!sceneAt) { sceneAt = now; LW.ui.codexSnap(+QS.get('codextab') || 0, QS.get('codexsel') || '', +QS.get('codexscroll') || 0); }
    if (now - sceneAt >= 500 || snapIdx >= snaps.length) {
      if (snapIdx < snaps.length) {
        const cxOv = LW.ui.codexOverlaps();
        if (cxOv > 0) push('codex: 항목 버튼이 겹침 ' + cxOv + '쌍');
        takeSnap(snaps[snapIdx++]);
      }
      sceneAt = 0;
      if (cxPause.stage === 1) cxPause.stage = 2;
      LW.ui.act('back');
    }
  }

  // 오늘의 도전 화면 스냅샷
  function frameDaily(now) {
    if (!sceneAt) sceneAt = now;
    if (now - sceneAt >= 500 || snapIdx >= snaps.length) {
      if (snapIdx < snaps.length) { checkBtns('daily'); takeSnap(snaps[snapIdx++]); }
      sceneAt = 0;
      LW.ui.act('back');
    }
  }

  // 성장 화면 스냅샷
  function frameGrowth(now) {
    if (!sceneAt) { sceneAt = now; LW.ui.growSnap(QS.get('growtab') === 'tree' ? 'tree' : (QS.get('growtab') === 'relic' ? 'relic' : 'up'), QS.get('growsel') || (SNAP_RELICS && QS.get('growtab') === 'relic' ? 'hearthember' : ''), +QS.get('growch') || 0); }
    if (now - sceneAt >= 500 || snapIdx >= snaps.length) {
      if (snapIdx < snaps.length) takeSnap(snaps[snapIdx++]);
      sceneAt = 0;
      LW.ui.act('back');
    }
  }

  // 순위 화면 스냅샷과 가짜 보드
  function frameRanking(now) {
    // 서버가 없어도 두 줄 배치를 볼 수 있게, 조회가 실패한 뒤(1초) 가짜 보드를 넣고 찍는다
    if (!sceneAt) sceneAt = now;
    if (!rankFaked && now - sceneAt >= 1000) {
      rankFaked = true;
      const fe = [];
      let fi;
      for (fi = 1; fi <= 20; fi++) fe.push({ rank: fi, nickname: '등불지기' + fi, timeMs: 900000 - fi * 30000, kills: 4000 - fi * 100, fullDawn: fi === 1, char: ['oren', 'hanui', 'sol', 'miru'][fi % 4] });
      LW.ui.rankSnap(QS.get('rankdiff') || 'normal', { entries: fe, me: { rank: 7, timeMs: 720000, kills: 3300 }, updatedAt: 1 });
    }
    if (now - sceneAt >= 1500 || snapIdx >= snaps.length) {
      if (snapIdx < snaps.length) { checkBtns('ranking'); takeSnap(snaps[snapIdx++]); }
      sceneAt = 0; rankFaked = false;
      LW.ui.act('back');
    }
  }

  // 선택 화면 스냅샷
  function frameSelect(now) {
    if (!sceneAt) sceneAt = now;
    if (now - sceneAt >= 500 || snapIdx >= snaps.length) {
      if (snapIdx < snaps.length) takeSnap(snaps[snapIdx++]);
      sceneAt = 0;
      LW.ui.act('back');
    }
  }

  // 결과 화면: 스냅샷, 다시 하기, 종료
  function frameResult(run, now, sst) {
    if (!resultAt) resultAt = now;
    // snapmeta=1: 자동 검사 판은 지급하지 않으므로 결과 화면의 획득 줄을 보려고 값을 채워 다시 만든다
    if (SNAP_META && !resultSeeded) {
      resultSeeded = true;
      const mg = run.metaGain;
      mg.coins = 128; mg.lux = 124; mg.lvBefore = 7; mg.lvAfter = 8;
      LW.ui.buildResult(run);
    }
    // snaprelics=1: 서버 없이 결과 화면의 새 유물 줄을 보려고 값을 채워 다시 만든다(판마다 한 번)
    if (SNAP_RELICS && !LW.account.relicNew) { LW.account.relicNew = 'flint'; LW.ui.buildResult(run); }
    const rage = now - resultAt;
    if (sst === STATE.RESULT && snapIdx < snaps.length && rage >= 500) { checkBtns('result'); takeSnap(snaps[snapIdx++]); }
    const more = ROUNDS > 0 && roundNo < ROUNDS;
    if (rage >= 1200 && more) {
      autotest.roundEnds.push(endNote(run));
      roundsDone = roundNo; roundNo++; resultAt = 0;
      LW.ui.act('retry');            // 결과 화면의 "다시 하기" 버튼과 같은 경로
      autotest.setup(run);
      noteRoundStart(run);
    } else if (!more && (sst !== STATE.RESULT || snapIdx >= snaps.length) && rage >= 100) {
      if (ROUNDS > 0) { autotest.roundEnds.push(endNote(run)); roundsDone = roundNo; }
      if (FLOW && !flow.active) { flow.active = true; return; }
      autotest.finish();
    }
  }

  // 일시정지와 설정 화면 스냅샷
  function framePaused(run, now, sst) {
    // codexpause=1: 일시정지 시트를 찍고(snap 첫째), 도감을 열어 찍고(둘째, CODEX 분기), 닫은 뒤 판 시간과 처치 수가 같은지 확인하고 계속한다
    if (QS.get('codexpause') === '1' && run.state === STATE.PAUSED) {
      if (!sceneAt) sceneAt = now;
      if (cxPause.stage === 0 && now - sceneAt >= 500 && snapIdx < snaps.length) {
        takeSnap(snaps[snapIdx++]);
        cxPause.time = run.time; cxPause.kills = run.kills; cxPause.stage = 1; sceneAt = 0;
        LW.ui.act('codex');
      } else if (cxPause.stage === 2 && now - sceneAt >= 300) {
        if (run.time !== cxPause.time || run.kills !== cxPause.kills) push('codex: 도감을 열고 닫자 판이 바뀜 time ' + cxPause.time + ' -> ' + run.time + ', kills ' + cxPause.kills + ' -> ' + run.kills);
        cxPause.stage = 3; sceneAt = 0;
        LW.ui.act('resume');
      }
      return;
    }
    // 화면 스냅샷 시나리오: 일시정지와 설정을 연 뒤 찍고 되돌린다
    if (!sceneAt) sceneAt = now;
    if (now - sceneAt >= 500 && snapIdx < snaps.length) {
      takeSnap(snaps[snapIdx++]);
      if (sst === STATE.PAUSED || scene === 1) { LW.ui.act(run.state === STATE.SETTINGS ? 'back' : 'resume'); }
      else { scene = 1; LW.ui.act('settings'); sceneAt = 0; }
    }
  }

  // 레벨업 창: 스냅샷과 카드 고르기
  function frameLevelup(run, sst) {
    const luAge = performance.now() - LW.levelup.openedAt;
    // 레벨업 창 스냅샷: 스냅샷 시각이 지났다면 카드가 다 커진 뒤(0.3초) 찍는다
    if (sst === STATE.LEVELUP && snapIdx < snaps.length && run.time >= snaps[snapIdx] && luAge >= 300) takeSnap(snaps[snapIdx++]);
    if (luAge >= 500 && !(sst === STATE.LEVELUP && snapIdx < snaps.length && run.time >= snaps[snapIdx])) { if (BOT) botLevelup(run); else LW.levelup.choose(0); }
  }

  // 상자 창: 스냅샷과 닫기
  function frameChest(run) {
    const age = performance.now() - LW.chest.openedAt;
    // 상자 창이 열려 있을 때 스냅샷 시각이 지났다면(&snapchest=1이면 시각과 상관없이 다음 스냅샷을) 창이 그려진 뒤에 찍는다
    if (age >= 150 && snapIdx < snaps.length && (LW.params.snapChest || run.time >= snaps[snapIdx])) takeSnap(snaps[snapIdx++]);
    if (age >= 500) LW.chest.close();
  }

  // 프레임마다 호출: 타이틀 통과, 카드와 상자 자동 처리, 스냅샷, 종료 판정
  autotest.frame = function () {
    if (autotest.done) return;
    const run = LW.game;
    if (!run) return;
    const now = performance.now(), sst = LW.params.snapState;
    if (BENCH) {
      if (run.state === STATE.PLAYING && benchLast) benchPlay += now - benchLast;
      benchLast = now;
      if (benchPlay >= BENCH * 1000) { autotest.finish(); return; }
    }
    if (flow.active) { if (!flowTick(run, now)) autotest.finish(); return; }
    // snapmeta=1: 밝기 11, 불씨 1,240, 강화 몇 단계, 재주 4칸인 상태를 심는다(이 기기 저장소에 쓴다. 자동 검사 판은 성장을 읽지 않는다)
    if (SEED_RELICS && !relicsSeeded) { relicsSeeded = true; seedRelics(); }
    if (SNAP_META && !metaSeeded) {
      metaSeeded = true;
      LW.meta.setGuest({ coins: 1240, xp: 1500, up: { hp: 3, might: 2, cool: 1, magnet: 5 }, tree: ['a1', 'a2', 'b1', 'c1'], treeRev: 1 });
      if (QS.get('pure') === '1') LW.settings.pure = true;     // 홈의 맨몸 도전 표시 확인용(저장하지 않는다)
      if (LW.params.diff) { LW.settings.difficulty = LW.params.diff; LW.ui.refreshBest(); }     // 홈의 난이도 표시와 난이도별 기록 카드 확인용(저장하지 않는다)
    }
    if (run.state === STATE.TITLE) {
      if (frameTitle(run, now, sst)) return;
    } else if (run.state === STATE.CODEX) {
      frameCodex(now);
      return;
    } else if (run.state === STATE.DAILY) {
      frameDaily(now);
      return;
    } else if (run.state === STATE.GROWTH) {
      frameGrowth(now);
      return;
    } else if (run.state === STATE.RANKING) {
      frameRanking(now);
      return;
    } else if (run.state === STATE.SELECT) {
      frameSelect(now);
      return;
    } else if (run.state === STATE.RESULT) {
      frameResult(run, now, sst);
      return;
    } else if (run.state === STATE.PAUSED || run.state === STATE.SETTINGS) {
      framePaused(run, now, sst);
      return;
    } else if (run.state === STATE.LEVELUP) {
      frameLevelup(run, sst);
    } else if (run.state === STATE.CHEST) {
      frameChest(run);
    }
    if (run.state === STATE.PLAYING && !LW.params.snapChest && sst !== STATE.RESULT && sst !== STATE.PAUSED && sst !== STATE.SETTINGS && sst !== STATE.TITLE && sst !== STATE.SELECT && sst !== STATE.GROWTH && sst !== STATE.CODEX && sst !== STATE.LEVELUP) {
      while (snapIdx < snaps.length && run.time >= snaps[snapIdx]) takeSnap(snaps[snapIdx++]);
    }
    // snaptoast=1(&codex=1과 함께): 도감 알림이 처음 그려진 다음 틱에 찍는다(알림은 실제 시간 1.6초만 보여 게임 초로는 맞추기 어렵다)
    if (LW.params.snapToast && LW.ui.codexToastLog.length > toastSeen) { toastSeen = LW.ui.codexToastLog.length; takeSnap('toast' + toastSeen); }
    // 레벨업 스냅샷: 스냅샷 시각이 되면 경험치를 채워 레벨업 창을 연다
    if (run.state === STATE.PLAYING && sst === STATE.LEVELUP && snapIdx < snaps.length && run.time >= snaps[snapIdx] && run.pending === 0) run.addXp(run.xpNeed - run.xp);
    // 일시정지, 설정 화면 스냅샷: 스냅샷 시각이 되면 일시정지를 연다
    if (run.state === STATE.PLAYING && (sst === STATE.PAUSED || sst === STATE.SETTINGS) && snapIdx < snaps.length && run.time >= snaps[snapIdx]) {
      sceneAt = 0; scene = sst === STATE.SETTINGS ? 0 : 1;
      LW.ui.act('pause');
      if (sst === STATE.SETTINGS) LW.ui.act('settings');
    }
    // 연속 판 검사는 마지막 판의 결과 화면에서 끝낸다. 그 밖에는 목표 시각에 끝낸다.
    if (ROUNDS === 0 && !BENCH && run.time >= autotest.endTime) autotest.finish();
  };

  // 프레임이 아니라 게임 시간 1스텝마다 호출(game.update에서)
  autotest.step = function (dt) {
    buildStep(LW.game, dt); eliteStep(LW.game, dt); candleStep(LW.game, dt); brazierStep(LW.game, dt); thiefStep(LW.game, dt); carryNote(LW.game);
    if (LW.params.firePct > 0) LW.player.hp = LW.player.maxHp * LW.params.firePct;
    // skillforce=1: 스킬이 준비됐으면 조건 없이 요청한다(발동은 skill.update 가 같은 스텝에서 처리)
    if (LW.params.skillForce && LW.skill.def && LW.skill.cdLeft <= 0) LW.skill.request = true;
    if (BOT) {
      let evN = 0;
      const wl = LW.game.weapons;
      for (let wi = 0; wi < wl.length; wi++) if (wl[wi].evolved) evN++;
      while (botEvoAt.length < evN) botEvoAt.push(r2(LW.game.time));
    }
    // dieat: 판이 이 시각이 되면 HP를 0으로 만든다. 실제 사망 경로(game.update의 hp 검사)를 그대로 탄다.
    roundT += dt;
    // crowd=1: 적 풀을 매 스텝 가득 채운다(special 표시, 상한 무시). 풀이 찬 상태에서 보스가 나오는지 검사한다.
    if (LW.params.crowd) {
      const cp = LW.enemies, Pl = LW.player;
      let guard = 0;
      while (cp.count < cp.capacity && guard++ < 400) {
        const ce = cp.spawnEnemy('mite', Pl.x + 380 + (guard % 40) * 5, Pl.y + ((guard * 37) % 300) - 150, 0, true);
        if (!ce) break;
        ce.special = true;
      }
    }
    // killlast=1: 마지막 그림자의 HP를 1로 만들어 처치 경로("완전한 새벽")를 검사한다
    const bs = LW.enemies.boss;
    if (LW.params.killLast && bs && bs.active && bs.def.id === 'last' && bs.hp > 1) bs.hp = 1;
    if (LW.params.dieAt > 0 && roundT >= LW.params.dieAt) { LW.game.god = false; LW.player.hp = 0; }
  };

  function r2(v) { return Math.round(v * 100) / 100; }
  function round(v, k) { const m = Math.pow(10, k); return Math.round(v * m) / m; }

  // bench 통계: 프레임 간격(ms)의 평균, p50, p95, p99, 최대와 update, render 평균, 화질 변화
  function benchStats(p) {
    const f = LW.perf.benchFrames(), n = f ? f.length : 0;
    const sorted = f ? Float32Array.from(f).sort() : [];
    function pct(q) { return n ? round(sorted[Math.min(n - 1, Math.floor(n * q))], 2) : 0; }
    let sum = 0;
    for (let i = 0; i < n; i++) sum += f[i];
    const mean = n ? sum / n : 0;
    // render 시간(ms)의 p95
    const rf = LW.perf.benchRender(), rn = rf ? rf.length : 0;
    const rsorted = rf ? Float32Array.from(rf).sort() : [];
    const fxs = LW.effects.stats;
    return {
      seconds: BENCH, frames: n, playedMs: Math.round(benchPlay),
      fps: mean ? round(1000 / mean, 1) : 0,
      frameMeanMs: round(mean, 2), frameP50Ms: pct(0.5), frameP95Ms: pct(0.95), frameP99Ms: pct(0.99), frameMaxMs: n ? round(sorted[n - 1], 2) : 0,
      over20ms: (function () { let c = 0; for (let j = 0; j < n; j++) if (f[j] > 20) c++; return c; })(),
      updateMs: p.updN ? round(p.updSum / p.updN, 4) : 0,
      renderMs: p.rndN ? round(p.rndSum / p.rndN, 4) : 0,
      renderP95Ms: rn ? round(rsorted[Math.min(rn - 1, Math.floor(rn * 0.95))], 3) : 0,
      fx: { partsMax: fxs.partsMax, glowMax: fxs.glowMax, ringsMax: fxs.ringsMax, dropped: fxs.dropped, areaMax: round(fxs.areaMax, 3), areaSkip: fxs.areaSkip },
      fxStart: LW.quality.fxStartName, fxEnd: LW.quality.fxName, fxDrops: LW.quality.fxDrops,
      qualityStart: LW.quality.startName,
      qualityEnd: LW.quality.name, qualityDrops: LW.quality.drops, qualityLog: LW.quality.log, dpr: LW.view.dprUsed,
      maxEnemies: p.maxEnemies || 0, burnMs: LW.params.burn,
      regenLog: LW.render.regenLog, fxRegenMaxMs: round(LW.render.fxMaxAllMs, 2),
      ua: navigator.userAgent
    };
  }

  // 판 상태 요약 해시(tools/determinism.js 비교용, REFACTOR-ESM.md 5.3). 값은 읽기만 한다.
  // 판 시간, 플레이어의 위치와 불과 최대치, 경험치, 활성 적 전부의 위치와 HP(풀 순서), 풀별 개수를 Float64 비트로 FNV-1a에 섞는다.
  const hashF = new Float64Array(1), hashU = new Uint32Array(hashF.buffer);
  function stateHash(run) {
    let h = 0x811C9DC5;
    function mixU(u) { h = Math.imul(h ^ (u >>> 0), 0x01000193) >>> 0; }
    function mixF(v) { hashF[0] = v; mixU(hashU[0]); mixU(hashU[1]); }
    try {
      const player = LW.player, en = LW.enemies, it = en.items, n = en.count;
      let i;
      mixF(run.time || 0); mixF(player.x); mixF(player.y); mixF(player.hp); mixF(player.maxHp); mixF(run.xp || 0);
      mixU(n);
      for (i = 0; i < n; i++) {
        if (!it[i].active) continue;
        mixU(i); mixF(it[i].x); mixF(it[i].y); mixF(it[i].hp);
      }
      mixU(LW.gems.count); mixU(LW.projectiles.count); mixU(LW.areas.count);
    } catch (e) { return 'error'; }
    return ('00000000' + h.toString(16)).slice(-8);
  }

  autotest.finish = function (extraError) {
    if (autotest.done) return;
    autotest.done = true;
    if (extraError) push(extraError);
    const run = LW.game || {};
    const p = LW.perf || {};
    const res = {
      ok: autotest.errors.length === 0,
      reached: BENCH ? benchPlay >= BENCH * 1000 : (ROUNDS > 0 ? roundsDone >= ROUNDS : (!!run.won || (run.time || 0) >= autotest.endTime - 1e-6)),
      died: run.state === STATE.RESULT && !run.won,
      errors: autotest.errors,
      gameTime: round(run.time || 0, 2),
      level: run.level || 0,
      kills: run.kills || 0,
      enemiesActive: LW.enemies ? LW.enemies.count : 0,
      maxEnemies: p.maxEnemies || 0,
      avgUpdateMs: p.updN ? round(p.updSum / p.updN, 4) : 0,
      avgRenderMs: p.rndN ? round(p.rndSum / p.rndN, 4) : 0,
      fx: { partsMax: LW.effects.stats.partsMax, glowMax: LW.effects.stats.glowMax, ringsMax: LW.effects.stats.ringsMax, dropped: LW.effects.stats.dropped, areaMax: round(LW.effects.stats.areaMax, 3), areaSkip: LW.effects.stats.areaSkip },
      state: run.state || '',
      start: START,
      weapons: (run.weapons || []).map(function (weapon) {
        return { id: weapon.def.id, level: weapon.lv, evolved: !!weapon.evolved };
      }),
      skillUses: LW.skill ? LW.skill.uses : 0,
      skill: LW.skill && LW.skill.def ? LW.skill.def.id : '',
      dmgBySlot: run.dmgBySlot ? Array.prototype.map.call(run.dmgBySlot, Math.round) : [],
      passives: (run.passives || []).map(function (p) { return { id: p.def.id, level: p.lv }; }),
      bossesSeen: run.bossesSeen || [],
      eventsFired: LW.spawner && LW.spawner.fired ? LW.spawner.fired : {},
      spawned: LW.spawner && LW.spawner.spawned ? LW.spawner.spawned : {},
      maxNormal: p.maxNormal || 0,
      maxAreas: p.maxAreas || 0,
      chestsOpened: run.chestsOpened || 0,
      mapItems: run.mapStats || {},
      lantern: run.lanternStats || {},
      carryLog: autotest.carryLog,
      bossActive: !!(LW.enemies.boss && LW.enemies.boss.active),
      audioPlayed: LW.audio.played || 0,
      rounds: ROUNDS,
      roundsDone: roundsDone,
      roundStarts: autotest.roundStarts,
      roundEnds: autotest.roundEnds,
      records: LW.records,
      full: !!run.full,
      lastBossKilled: !!run.lastBossKilled,
      snaps: autotest.snapsTaken
    };
    if (BENCH) res.bench = benchStats(p);
    if (BOT) {
      let evoN = 0;
      for (let q = 0; q < (run.weapons || []).length; q++) if (run.weapons[q].evolved) evoN++;
      res.bot = {
        mode: BOT, seed: LW.params.seed, char: LW.curChar().id,
        won: !!run.won,
        deathTime: run.state === STATE.RESULT && !run.won ? r2(run.time) : null,   // 사망으로 끝났을 때만. 시간 초과로 멈췄으면 null
        endTime: r2(run.time || 0),
        level: run.level || 0, kills: run.kills || 0, skillUses: LW.skill.uses, evolutions: evoN, evoAt: botEvoAt.slice(),
        dmgPerMin: Array.prototype.map.call(botDmg, function (v) { return Math.round(v); }),
        dmgTotal: Math.round(Array.prototype.reduce.call(botDmg, function (a, v) { return a + v; }, 0))
      };
      // 성장 주입 결과(DESIGN-META.md 9.1): 프리셋 이름, 적용된 성장 칸 수, 분당 처치 최댓값, 판 끝 불씨와 빛, 제출용 요약(grow 포함)
      const kp = run.runStat ? run.runStat.kpm : [];
      let kpk = 0, sm = null;
      for (let q = 0; q < kp.length; q++) if (kp[q] > kpk) kpk = kp[q];
      try { sm = LW.account.buildSummary(run); sm.grow = LW.meta.snap.grow; } catch (e3) { push('summary: ' + str(e3)); }
      res.bot.meta = LW.params.meta || '0'; res.bot.grow = LW.meta.snap.grow; res.bot.kpmPeak = kpk;
      res.bot.coins = sm ? LW.META.coinsOf(sm, LW.meta.coinMul()) : 0; res.bot.lux = sm ? LW.META.luxOf(sm) : 0;
      res.bot.rerollsUsed = LW.levelup.rerollsUsed; res.bot.surviveUsed = LW.player.surviveUsed;
      res.bot.summary = sm;
    }
    if (LW.params.acct) {
      const Ac = LW.account;
      res.account = {
        status: Ac.status, netUp: LW.net.up, loggedIn: Ac.loggedIn, verified: Ac.verified, uid: Ac.uid, nickname: Ac.nickname, nicknameSet: Ac.nicknameSet,
        queue: Ac.queueCount(), tickets: Ac.ticketCount(), lastStatus: Ac.lastStatus, resultLine: Ac.resultLine, records: Ac.records(),
        boards: { time: { rows: Ac.boards.time.rows.length, me: Ac.boards.time.meStr, stale: Ac.boards.time.stale }, kills: { rows: Ac.boards.kills.rows.length, me: Ac.boards.kills.meStr, stale: Ac.boards.kills.stale } },
        flow: flow.log, msg: Ac.msg, search: location.search, settings: { sound: LW.settings.sound, rev: LW.settings.rev }
      };
    }
    if (LW.params.relics) res.relics = { ids: [LW.relics.snap.id0, LW.relics.snap.id1].filter(Boolean), on: LW.relics.snap.on, heartUsed: LW.relics.snap.heartUsed };      // &relics=가 있을 때만(일반 판의 결과 JSON은 그대로)
    if (run.map && run.map !== LW.MAPS.def) { res.map = run.map; res.mapRule = { drained: round(run.mapRule.drained, 3), safeT: round(run.mapRule.safeT, 3) }; }      // 기본 맵이 아닐 때만(기본 맵의 결과 JSON은 그대로)
    if (run.daily) res.daily = { day: run.daily.day, seed: run.daily.seed, mod: run.daily.mod, char: LW.curChar().id };      // 도전 판일 때만(일반 판의 결과 JSON은 그대로)
    if (LW.params.codex) res.codex = { bits: LW.codex.bitsHex(), runNew: LW.codex.runNew(), toasts: LW.ui.codexToastLog, resultLine: LW.ui.res.codex };      // &codex=1일 때만(기존 프로필의 결과 JSON을 바꾸지 않는다)
    // 마지막에 한 번만: 난수 흐름의 위치를 보이려고 LW.rand 다음 값 3개를 뽑는다. 결과를 다 만든 뒤라 다른 필드에 영향이 없다.
    // finish 뒤에는 at.done으로 frame이 멈추므로 판이 이어지지 않는다(같은 프레임의 남은 스텝은 이미 만든 결과에 닿지 않는다).
    res.stateHash = stateHash(run);
    res.rngProbe = [LW.rand(), LW.rand(), LW.rand()];
    const pre = document.createElement('pre');
    pre.id = 'autotest';
    pre.textContent = JSON.stringify(res);
    document.body.appendChild(pre);
    sinkPost('result.json', pre.textContent);
    if (BENCH) {
      // 헤드리스에서 dump-dom을 기다리지 않도록 제목을 바꾸고, 결과를 개발 서버(tools/bench.sh)로 보낸다
      document.title = 'BENCH_DONE';
      try { fetch('/__bench', { method: 'POST', body: pre.textContent, keepalive: true }).catch(function () { /* 무시 */ }); } catch (e) { /* 무시 */ }
    }
  };

  // 게임이 시작되지 못한 경우에도 JSON이 남도록 하는 감시 타이머
  setTimeout(function () {
    autotest.finish('watchdog: 게임 시간 ' + N + '초에 도달하지 못함');
  }, BENCH ? N * 2000 + 30000 : (LW.params.rt ? N * 2000 + 60000 : N * 1500 + 8000));
})();
