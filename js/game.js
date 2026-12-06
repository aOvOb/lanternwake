// 상태 기계와 루프
// 상태: TITLE, PLAYING, LEVELUP, CHEST, PAUSED, SETTINGS, RESULT, ACCOUNT, RANKING, DAILY, SELECT, GROWTH, CODEX(탭 화면과 계정은 TITLE 에서 들어가고 "뒤로"나 탭으로 TITLE 에 돌아온다)
(function () {
  const STATE = LW.STATE;
  const DT = LW.DT;
  const run = LW.game = {
    state: STATE.TITLE,
    time: 0, kills: 0, level: 1, xp: 0, xpNeed: LW.xpReq(1), pending: 0,
    weapons: [], passives: [], chestsNormal: 0, chestsBoss: 0, chestsOpened: 0, bossesSeen: [], bannerText: '', bannerT: 0, dmgBySlot: new Float64Array(LW.WEAPON_SLOTS + 1),
    god: false, won: false, unlockMask: 0,
    mapStats: { candleSpawned: 0, candleBroken: 0, candleMax: 0, oil: 0, bell: 0, light: 0, purified: 0 },
    // 등불 규칙 집계(DESIGN-130-LANTERN.md 5장). 자동 검사 결과 JSON의 lantern 항목이 된다. 판 요약과 서버 기록에는 넣지 않는다.
    lanternStats: { brazierSpawned: 0, brazierLit: 0, brazierExpired: 0, lightBroken: 0, burstKills: 0, burstKillsMax: 0, burstStuns: 0, fireDrawn: 0, brazierFireStolen: 0, thiefSpawned: 0, thiefKilled: 0, thiefEscaped: 0, fireStolen: 0, fireRecovered: 0 },
    toastText: '', toastT: 0,
    full: false, lastBossKilled: false,
    // 판 요약 버퍼(계정 제출용). 분마다 처치 수와 레벨, 엘리트와 보스 처치 수. 갱신 중에는 새 객체를 만들지 않는다.
    runStat: { kpm: new Uint16Array(15), lvm: new Uint8Array(15), minute: 0, elites: 0, bosses: 0 },
    prevBest: { time: 0, kills: 0, level: 0, runs: 0 },
    newBest: { time: false, kills: false, level: false },
    metaGain: { coins: 0, lux: 0, xpBefore: 0, lvBefore: 1, lvAfter: 1 },     // 판 끝에 로컬로 받은 불씨와 빛(결과 화면용, 지급하지 않은 판은 0)
    pureRun: false,    // 이번 판이 맨몸 도전 판인가(판 시작 때 정함, HUD에 "맨몸"을 보인다)
    relicLine: '',     // 이번 판에 낀 유물 문구("유물: 화로 불씨, 부싯돌", 없으면 빈 문자열). 판 시작 때 한 번 만들고 일시정지 시트가 그린다
    // 이번 판의 난이도(판 시작 때 정함. 판 중에 설정을 바꿔도 다음 판부터 적용). 배율은 LW.DIFFICULTY 표에서 가져온다.
    diff: 'normal', hpMul: 1, dmgMul: 1, spdMul: 1,
    // 오늘의 도전(없으면 null, 있으면 { day, seed, mod, char }). 변형자 값은 run.mod의 고정 칸에 판 시작 때 채운다(DESIGN-132-BOARDS.md 3.4).
    // 배율 칸이 1이면 각 적용 지점이 계산을 건너뛰므로 일반 판은 예전과 같다.
    daily: null,
    // 이번 판의 맵 id(판 시작 때 LW.maps.begin이 정한다, DESIGN-170-MAPS.md 2장)
    map: 'marsh',
    // 맵 규칙 집계(그믐 숲: drained 갉아먹힌 불의 합, safeT 켜진 봉화 곁에 있던 초). 자동 검사 결과 JSON에는 기본 맵이 아닐 때만 싣는다.
    mapRule: { drained: 0, safeT: 0 },
    mod: { hp: 1, spd: 1, dmg: 1, maxHp: 1, magnet: 1, eliteHp: 1, xpNeed: 1, slots: LW.WEAPON_SLOTS, noMagnetBell: false, noOil: false, fixedChar: false }
  };
  const perf = LW.perf = {
    updSum: 0, updN: 0, rndSum: 0, rndN: 0, updLast: 0, rndLast: 0, fps: 60, maxEnemies: 0, maxNormal: 0, maxAreas: 0
  };

  // 지연 충격파 고리(그리기 전용): 고정 6칸. LW.effects.later는 분출만 미루므로 고리는 여기서 미룬다. 가득 차면 버린다.
  const RQ = 6, rqT = new Float32Array(RQ), rqOn = new Uint8Array(RQ), rqV = new Float32Array(RQ * 6);
  LW.ringLater = function (delay, x, y, r0, r1, life, v) {
    for (let i = 0; i < RQ; i++) {
      if (rqOn[i]) continue;
      rqOn[i] = 1; rqT[i] = delay;
      const k = i * 6;
      rqV[k] = x; rqV[k + 1] = y; rqV[k + 2] = r0; rqV[k + 3] = r1; rqV[k + 4] = life; rqV[k + 5] = v;
      return;
    }
  };
  function stepRingQ(dt) {
    for (let i = 0; i < RQ; i++) {
      if (!rqOn[i]) continue;
      rqT[i] -= dt;
      if (rqT[i] > 0) continue;
      rqOn[i] = 0;
      const k = i * 6;
      LW.effects.ring(rqV[k], rqV[k + 1], rqV[k + 2], rqV[k + 3], rqV[k + 4], rqV[k + 5]);
    }
  }

  let last = 0, acc = 0, pollN = 0;     // pollN: 도감 관찰(codexWatch.poll)까지 센 프레임
  const BURN = LW.params.burn;
  // bench: 프레임 간격(ms)을 미리 잡아 둔 배열에 기록한다(측정 중 할당 없음). 최대 240fps로 계산.
  // render 시간(ms)도 같은 방식으로 기록해 p95를 낸다
  const benchDt = LW.params.bench > 0 ? new Float32Array(LW.params.bench * 240 + 600) : null;
  let benchN = 0;
  const benchRn = LW.params.bench > 0 ? new Float32Array(LW.params.bench * 240 + 600) : null;
  perf.benchFrames = function () { return benchDt ? benchDt.subarray(0, benchN) : null; };
  perf.benchRender = function () { return benchRn ? benchRn.subarray(0, benchN) : null; };

  run.setState = function (s) {
    const prev = run.state;
    if (prev === s) return;
    run.state = s;
    if (prev === STATE.GROWTH) LW.account.onGrowthExit();      // 성장 화면을 나가면 못 올린 구매를 바로 올린다
    if (prev === STATE.PLAYING) { LW.input.releaseJoy(); LW.effects.flashOff(); LW.codex.flush(); }
    // 도전 판이 끝나고 홈, 순위 같은 화면으로 나가면 도전 상태를 지운다(정해진 등불지기 날의 고정 캐릭터가 홈에 남지 않게)
    if (run.daily && (s === STATE.TITLE || (prev === STATE.RESULT && s !== STATE.PLAYING))) run.clearDaily();
    // 새 버전이 대기 중이었다면 판 밖의 메뉴 탭(홈, 등불지기, 순위, 도감)으로 옮길 때 새로고침한다.
    // 홈에만 걸면 다른 탭만 오가는 동안 옛 버전이 계속 떠 있었다(1.6.1 아이폰). 성장 화면을 막 나갈 때는 구매를 올리는 중이라 건너뛴다.
    if (prev !== STATE.GROWTH && (s === STATE.TITLE || s === STATE.SELECT || s === STATE.RANKING || (s === STATE.CODEX && LW.ui.codexFrom === STATE.TITLE)) && LW.pwa.reloadIfPending()) return;
    if (s === STATE.TITLE) LW.platform.setMenu(true);
    // 화면 꺼짐 방지는 진행 중인 상태(레벨업, 상자 포함)에서 유지한다
    LW.platform.wakeLock(s === STATE.PLAYING || s === STATE.LEVELUP || s === STATE.CHEST);
    if (LW.OVERLAY_STATES[s] === true) LW.input.onOverlayOpen();
    LW.ui.onState(s);
    if (s === STATE.PLAYING) LW.audio.resume();       // 일시정지를 풀면 오디오도 다시 연다
  };

  // 새 판 시작: 모든 풀과 상태를 처음으로 돌린다
  // 오늘의 도전 변형자 값을 run.mod의 고정 칸에 채운다. 정의에 없는 칸은 기본값(배율 1, 무기 칸 최대, 꺼짐)이다. 새 객체를 만들지 않는다.
  function fillMod(id) {
    const m = run.mod, d = (LW.DAILY.mods[id]) || {};
    m.hp = d.hp || 1; m.spd = d.spd || 1; m.dmg = d.dmg || 1; m.maxHp = d.maxHp || 1; m.magnet = d.magnet || 1;
    m.eliteHp = d.eliteHp || 1; m.xpNeed = d.xpNeed || 1; m.slots = d.slots || LW.WEAPON_SLOTS;
    m.noMagnetBell = !!d.noMagnetBell; m.noOil = !!d.noOil; m.fixedChar = !!d.fixedChar;
  }

  // 레벨 n의 경험치 요구량(변형자 배율을 곱한다. 배율이 1이면 건너뛴다)
  function xpReqOf(n) {
    const v = LW.xpReq(n);
    return run.mod.xpNeed !== 1 ? Math.round(v * run.mod.xpNeed) : v;
  }

  // 도전 상태만 지운다. 난수 흐름은 다음 일반 판이 시작할 때 원래대로 돌린다(seeded). 일반 판의 난수 호출 순서는 그대로다.
  let seeded = false;
  run.clearDaily = function () { run.daily = null; fillMod(''); };

  run.newRun = function (daily) {
    // 자동 검사에서 &daily=변형자 id가 있으면 서버 없이 그 변형자와 seed로 도전 판을 연다. 캐릭터는 char 매개변수나 오렌이다.
    if (!daily && LW.AUTOTEST && LW.params.daily && LW.DAILY.mods[LW.params.daily]) {
      daily = { day: 'test', seed: LW.params.seed, mod: LW.params.daily, char: LW.params.char || 'oren' };
    }
    // 도전 판의 난수와 변형자는 가장 먼저 정한다. 일반 판은 직전 판이 도전 판이었을 때만 난수를 원래대로 돌린다(일반 판의 난수 호출 순서는 그대로).
    if (daily) {
      LW.seedRun(daily.seed >>> 0 || 1);
      seeded = true;
      run.daily = daily; fillMod(daily.mod);
    } else if (seeded) {
      LW.seedRun(null);
      seeded = false;
      run.daily = null; fillMod('');
    }
    // 맵은 도전 판 처리 바로 뒤, meta.begin과 relics.begin보다 앞에서 정한다(relics.js가 판 시작 때 lightTime을 읽는다).
    // 오늘의 도전은 항상 기본 맵이다. 자동 검사는 &map=만 듣고(해금을 건너뛴다), 평소에는 설정 값이 해금된 맵일 때만 쓴다.
    run.map = LW.maps.begin(daily ? LW.MAPS.def : (LW.AUTOTEST ? LW.params.map : LW.maps.chosen()));
    LW.render.setMap(run.map);      // 바닥 그림과 어둠 바탕. 같은 맵이면 아무것도 다시 만들지 않는다(기본 맵의 그림과 비용은 그대로)
    // 성장 적용 값을 판 시작에 한 번 정한다. 자동 검사는 meta=프리셋만 듣고 저장소를 읽지 않는다(없으면 성장 0).
    // 아래의 풀 초기화와 플레이어 초기화가 이 값을 읽으므로 가장 먼저 부른다. 도전 판은 맨몸이다.
    if (daily) LW.meta.begin(null, true);
    else if (LW.AUTOTEST) LW.meta.begin(LW.META.preset(LW.params.meta, LW.curChar().id) || LW.META.clean(null), false);
    else LW.meta.begin(null, !!LW.settings.pure);
    run.pureRun = daily ? true : !!LW.settings.pure;
    // 유물 값도 판 시작에 한 번 정한다. meta.begin이 metaSnap을 처음으로 돌린 뒤에 더하므로 두 줄을 붙여 둔다. 자동 검사는 &relics=만 듣는다.
    LW.relics.begin(run.pureRun, LW.meta.snap, LW.AUTOTEST ? LW.params.relics : null);
    const rsn = LW.relics.snap;
    run.relicLine = rsn.n > 0 ? '유물: ' + LW.RELICS.BY_ID[rsn.id0].name + (rsn.n > 1 ? ', ' + LW.RELICS.BY_ID[rsn.id1].name : '') : '';
    const dn = daily ? 'normal' : (LW.AUTOTEST && LW.params.diff ? LW.params.diff : LW.settings.difficulty), dm = LW.DIFFICULTY[dn] || LW.DIFFICULTY.normal;
    run.diff = LW.DIFFICULTY[dn] ? dn : 'normal';
    run.hpMul = dm.hp; run.dmgMul = dm.dmg; run.spdMul = dm.spd;
    if (daily) { run.hpMul *= run.mod.hp; run.dmgMul *= run.mod.dmg; run.spdMul *= run.mod.spd; }
    run.time = 0; run.kills = 0; run.level = 1; run.xp = 0; run.xpNeed = xpReqOf(1); run.pending = 0;
    run.won = false;
    run.god = LW.params.stress || LW.params.god;
    run.dmgBySlot.fill(0);
    run.unlockMask = LW.charUnlockMask();
    run.passives = [];
    run.chestsNormal = 0; run.chestsBoss = 0; run.chestsOpened = 0;
    run.bossesSeen = []; run.bannerT = 0; run.bossKilled = 0;
    const rn = run.runStat;
    rn.kpm.fill(0); rn.lvm.fill(0); rn.minute = 0; rn.elites = 0; rn.bosses = 0;
    run.toastT = 0; run.full = false; run.lastBossKilled = false;
    // 신기록 비교는 이번 판 난이도의 최고와 한다. 그 난이도에서 처음 하는 판이면 runs 를 0으로 두어 갱신 표시를 하지 않는다.
    // 새 맵 판(그믐 숲)은 맵별 기록(lw_maprec)과 비교한다. 칸 이름이 같아 아래 식을 그대로 쓴다.
    const rc = LW.records, pb = run.prevBest, gm = run.map !== LW.MAPS.def, bd = gm ? LW.mapRecOf(run.map) : rc.byDiff[run.diff];
    pb.time = bd.bestTime; pb.kills = bd.bestKills; pb.level = bd.bestLevel;
    pb.runs = !daily && (bd.bestTime > 0 || bd.bestKills > 0 || bd.bestLevel > 0) ? (gm ? bd.runs : rc.runs) : 0;     // 도전 판은 난이도 기록과 비교하지 않는다(최고 표시 없음)
    const ms = run.mapStats;
    ms.candleSpawned = 0; ms.candleBroken = 0; ms.candleMax = 0; ms.oil = 0; ms.bell = 0; ms.light = 0; ms.purified = 0;
    const ls = run.lanternStats;
    for (const lk in ls) ls[lk] = 0;
    run.mapRule.drained = 0; run.mapRule.safeT = 0;
    LW.enemies.reset(); LW.projectiles.reset(); LW.areas.reset(); LW.ebullets.reset();
    LW.gems.reset(); LW.pickups.reset(); LW.braziers.reset(); LW.effects.reset();
    rqOn.fill(0);
    LW.player.reset();
    LW.skill.reset();
    LW.quality.reset();
    LW.view.menu = false;
    LW.platform.resize();
    LW.spawner.reset();
    if (LW.relics.snap.startCandle) LW.spawnCandle(true);     // 유물 길잡이 초: 시작하면 가까이에 촛대 하나
    run.weapons = [LW.makeWeapon(LW.curChar().weapon, 0)];
    if (LW.meta.snap.has('a6')) run.weapons[0].lv = LW.META.TREE_BY_ID.a6.fx.startLv;     // 재주 "첫 불길": 시작 무기를 Lv2로
    LW.levelup.rerollsLeft = LW.meta.snap.rerolls; LW.levelup.rerollsUsed = 0;
    perf.maxEnemies = 0; perf.maxNormal = 0; perf.maxAreas = 0;
    LW.account.onRunStart();
    LW.codexWatch.begin();
    last = performance.now(); acc = 0;
  };

  run.start = function (daily) {
    run.newRun(daily);
    run.setState(STATE.PLAYING);
    LW.audio.start();
  };

  run.addXp = function (v) {
    run.xp += v;
    while (run.xp >= run.xpNeed) {
      run.xp -= run.xpNeed;
      run.level++;
      run.xpNeed = xpReqOf(run.level);
      run.pending++;
    }
  };

  // 화면 위쪽에 잠깐 보이는 안내 글(맵 아이템을 받았을 때)
  run.toast = function (t) { run.toastText = t; run.toastT = 2; };

  // 상자를 받는다. 실제로 여는 것은 갱신 11단계다.
  run.giveChest = function (boss) { if (boss) run.chestsBoss++; else run.chestsNormal++; };

  // 승리 시각 연출: 시야 안 적이 흩어지며 사라지고, 남은 적과 탄은 지운다
  function vanishAll() {
    const view = LW.view, player = LW.player, items = LW.enemies.items, n = LW.enemies.count;
    for (let i = 0; i < n; i++) {
      const enemy = items[i];
      if (!enemy.active || Math.abs(enemy.x - player.x) > view.w / 2 || Math.abs(enemy.y - player.y) > view.h / 2) continue;
      LW.effects.burst(enemy.x, enemy.y, 2, 0);
    }
    LW.enemies.reset(); LW.ebullets.reset(); LW.areas.reset(); LW.projectiles.reset();
  }

  // 판 종료. 승리는 승리 시각까지 생존이고, 마지막 보스를 처치했으면 "완전한 새벽"이다.
  // 판 끝 지급(로컬, DESIGN-META.md 1.2, 3장). 시험 매개변수 판과 자동 검사 판은 주지 않는다.
  // 판이 끝날 때 한 번만 부르므로 객체를 만들어도 된다. 로그인 계정은 서버가 지급한다(js/account.js).
  function payout(won) {
    const mg = run.metaGain, RULES = LW.META;
    mg.coins = 0; mg.lux = 0; mg.xpBefore = 0; mg.lvBefore = mg.lvAfter = 1;
    if (LW.params.cheat || LW.AUTOTEST) return;
    const st = LW.meta.cur();
    const s = LW.account.buildSummary(run);      // 서버에 올리는 값과 같은 timeMs(승리 시각 밖으로 자름)를 쓴다
    mg.coins = RULES.coinsOf(s, LW.meta.coinMul()); mg.lux = RULES.luxOf(s);
    mg.xpBefore = st.xp; mg.lvBefore = RULES.levelOf(st.xp);
    // 계정 성장을 쓰는 상태는 서버가 지급한다(판 대기열에 올라가고, 화면의 예상 불씨는 대기열에서 계산한다). 게스트 저장소에는 더하지 않는다.
    if (!LW.meta.accountActive()) LW.meta.setGuest({ coins: st.coins + mg.coins, xp: st.xp + mg.lux, up: st.up, tree: st.tree, treeRev: st.treeRev });
    mg.lvAfter = RULES.levelOf(st.xp + mg.lux);
  }

  run.end = function (won) {
    run.won = !!won;
    run.full = run.won && run.lastBossKilled;
    const pb = run.prevBest, nb = run.newBest, t = Math.floor(run.time);
    // 첫 판은 비교할 이전 기록이 없어 갱신 표시를 하지 않는다
    nb.time = pb.runs > 0 && t > pb.time;
    nb.kills = pb.runs > 0 && run.kills > pb.kills;
    nb.level = pb.runs > 0 && run.level > pb.level;
    LW.finishRun(run, run.won, run.full);
    LW.codexWatch.finish(run);
    payout(run.won);
    LW.account.onRunEnd(run);
    LW.ui.refreshBest();
    if (run.won) vanishAll();
    LW.ui.buildResult(run);
    if (run.won) LW.ui.winFlash();
    LW.audio[won ? 'win' : 'lose']();
    run.setState(STATE.RESULT);
  };

  run.onHidden = function () {
    if (run.state === STATE.PLAYING) run.setState(STATE.PAUSED);
    LW.audio.suspend();
    LW.commitProgress(run);
    LW.codex.flush();
    LW.platform.wakeLock(false);
    LW.input.resetPointers();
  };
  run.onVisible = function () {
    if (LW.account.enabled) LW.account.onOnline();      // 앱으로 돌아오면 서버 상태와 못 올린 기록을 다시 확인한다
    last = performance.now();
    acc = 0;
  };

  function update(dt) {
    const player = LW.player;
    if (LW.AUTOTEST) { LW.autotest.tick(dt); LW.autotest.step(dt); }
    // 1. 시간
    run.time += dt;
    // 분 경계를 넘을 때마다 그 분이 끝났을 때의 레벨을 기록한다(시간을 건너뛰면 한꺼번에 채운다)
    const mi = (run.time / 60) | 0, rn = run.runStat;
    while (rn.minute < mi && rn.minute < 15) rn.lvm[rn.minute++] = run.level;
    if (run.bannerT > 0) run.bannerT -= dt;
    if (run.toastT > 0) run.toastT -= dt;
    if (run.time >= LW.WIN_TIME) { run.end(true); return; }
    LW.spawner.update(dt);                 // 2
    player.update(dt);                          // 3
    LW.render.cam.x = player.x; LW.render.cam.y = player.y;
    LW.grid.rebuild(LW.enemies);           // 4
    LW.skill.update(dt);                   // 4.5 스킬(그리드가 최신 위치를 보게 4 뒤, 무기 앞)
    LW.weapons.update(dt);                 // 5
    LW.projectiles.update(dt);             // 6
    LW.areas.update(dt);
    LW.enemies.update(dt);                 // 7
    LW.collision.update(dt);               // 8
    LW.enemies.compact();
    LW.pickups.update(dt);                 // 9
    if (LW.braziers.update(dt)) LW.enemies.compact();      // 9.5 봉화(빛 터짐으로 처치가 있었으면 풀을 한 번 더 정리)
    LW.effects.update(dt);                 // 10
    stepRingQ(dt);
    if (LW.enemies.count > perf.maxEnemies) perf.maxEnemies = LW.enemies.count;
    if (LW.areas.count > perf.maxAreas) perf.maxAreas = LW.areas.count;
    if (player.hp <= 0) { run.end(false); return; }
    if (run.pending > 0) LW.levelup.open();  // 11
    else if (run.chestsBoss > 0) { run.chestsBoss--; LW.chest.open(true); }
    else if (run.chestsNormal > 0) { run.chestsNormal--; LW.chest.open(false); }
  }

  // 헤드리스의 가상 시간에서는 rAF가 거의 돌지 않으므로, 자동 검사 때만 타이머로 돌린다
  function schedule() {
    // bench는 실제 시간으로 재야 하므로 rAF를 쓴다
    if (LW.AUTOTEST && !LW.params.bench && !LW.params.rt) setTimeout(function () { frame(performance.now()); }, 16);
    else requestAnimationFrame(frame);
  }

  function frame(now) {
    if (LW.autotest.done) return;
    schedule();
    let frameDt = Math.min((now - last) / 1000, 0.25);
    if (frameDt < 0) frameDt = 0;
    last = now;
    if (frameDt > 0) perf.fps += (1 / frameDt - perf.fps) * 0.05;

    LW.ui.handleInput();
    if (LW.AUTOTEST) LW.autotest.frame();

    acc += frameDt;
    let steps = 0;
    const maxSteps = LW.MAX_STEPS;
    const t0 = performance.now();
    LW.effects.beginFrame();
    while (acc >= DT && steps < maxSteps) {
      if (run.state === STATE.PLAYING) update(DT);
      acc -= DT; steps++;
    }
    if (steps === maxSteps) acc = 0;
    if (run.state === STATE.PLAYING && ++pollN >= 30) { pollN = 0; LW.codexWatch.poll(run); }
    const t1 = performance.now();
    LW.quality.sample(frameDt, perf.rndLast);
    LW.render.frame(run);
    const t2 = performance.now();
    LW.input.endFrame();

    if (BURN > 0) { const tb = performance.now(); while (performance.now() - tb < BURN) { /* 측정용 부하 */ } }
    if (run.state === STATE.PLAYING) {
      if (benchDt && benchN < benchDt.length && run.time > LW.params.start + 2) { benchRn[benchN] = t2 - t1; benchDt[benchN++] = frameDt * 1000; }   // 시작 직후 2초는 예열이라 뺀다
      perf.updLast = t1 - t0; perf.rndLast = t2 - t1;
      perf.updSum += perf.updLast; perf.updN++;
      perf.rndSum += perf.rndLast; perf.rndN++;
    }
  }

  run.run = function () {
    last = performance.now();
    schedule();
  };
})();
