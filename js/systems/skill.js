// 캐릭터별 특수 스킬(DESIGN-ART-CHARS.md B.3). 수치는 js/data/characters.js 의 skill 항목이다.
// 버튼, Space, 자동 사용은 request 만 세우거나 update 안에서 use()를 부르고, 발동은 항상 고정 스텝(game.update 4.5단계) 안에서 한다.
// 피해는 g.dmgBySlot 의 마지막 칸(LW.SKILL_SLOT)에 모인다. 갱신 중에는 객체, 배열, 클로저를 만들지 않는다.
// dealDamage, killEnemy 안에서는 qbuf 질의를 부르지 않는다(여기서는 질의 결과를 도는 중에 dealDamage 만 부른다).
(function () {
  var SN = 24, FN = 10;           // 눈송이 수, 질주 잔상 깃털 수(그리기 전용 상태)
  var S = LW.skill = {
    def: null,                    // 이번 판의 스킬 수치(noskill=1이면 null)
    icon: '',                     // 버튼 아이콘 id
    cdT: 0,                       // 남은 쿨다운(초). 0이면 준비됨
    request: false,               // 버튼이나 Space 가 세운 발동 요청. update 가 한 번 읽고 지운다
    uses: 0,                      // 이번 판 사용 횟수
    hinted: false,                // 안내 글을 보였는지(페이지를 연 동안 한 번만, 저장하지 않는다)
    dashUntil: 0,                 // 이번 질주에서 맞은 적이 다시 맞을 수 있는 게임 시각의 기준
    featherT: 0,
    // 그리기 전용 연출: fxKind 1 새벽 섬광 고리, 2 눈보라(눈송이). fxT 남은 시간, fxMax 전체 시간, fxR 고리 반경
    fxKind: 0, fxT: 0, fxMax: 1, fxX: 0, fxY: 0, fxR: 0,
    snowX: new Float32Array(SN), snowY: new Float32Array(SN), snowV: new Float32Array(SN),
    fN: FN, fX: new Float32Array(FN), fY: new Float32Array(FN), fA: new Float32Array(FN), fL: new Float32Array(FN), fIdx: 0,
    SN: SN
  };

  // 새 판: 스킬을 고르고 준비된 상태로 시작한다
  S.reset = function () {
    S.def = LW.params.noskill ? null : LW.curChar().skill;
    S.icon = 'skill_' + LW.curChar().id;
    S.cdT = 0; S.request = false; S.uses = 0;
    S.dashUntil = 0; S.featherT = 0; S.fxKind = 0; S.fxT = 0; S.fIdx = 0;
    for (var i = 0; i < FN; i++) S.fL[i] = 0;
  };

  function autoOn() { return LW.settings.skillAuto || !!LW.params.bot; }

  // 무적: 실제 무적(P.invuln)과 그리기용 표시(P.skillInv)를 함께 올린다
  function giveInv(t) {
    var P = LW.player;
    if (P.invuln < t) P.invuln = t;
    if (P.skillInv < t) P.skillInv = t;
  }

  // 감속: 더 센 감속(slowMul이 작은 쪽)이 남아 있으면 시간만 늘리고, 아니면 덮어쓴다. mul은 속도 배율이다.
  function slowE(e, mul, t) {
    if (e.slowT > 0 && e.slowMul <= mul) { if (e.slowT < t) e.slowT = t; return; }
    e.slowMul = mul; e.slowT = t;
  }

  function dmgOf(d) { return (d.dmgBase + d.dmgPerLv * LW.game.level) * LW.player.stats.might; }

  // ===== 새벽 섬광(오렌) =====
  function dawn(d) {
    var P = LW.player, bp = LW.ebullets, bi = bp.items, i;
    LW.damageCircle(P.x, P.y, d.radius, dmgOf(d), LW.SKILL_SLOT, d.kb);
    if (d.clearBullets) {
      for (i = bp.n - 1; i >= 0; i--) {
        var b = bi[i], dx = b.x - P.x, dy = b.y - P.y, rr = d.radius + b.r;
        if (dx * dx + dy * dy <= rr * rr) bp.remove(i);
      }
    }
    giveInv(d.invuln);
    S.fxKind = 1; S.fxT = S.fxMax = 0.5; S.fxX = P.x; S.fxY = P.y; S.fxR = d.radius;
    return true;
  }

  // ===== 눈보라 날갯짓(하늬) =====
  // 시야 안의 적 전부에게 피해. 보스가 아닌 적은 빙결(엘리트는 짧게), 보스는 bossSlowDur 초 동안 속도 x bossSlow.
  function snow(d) {
    var P = LW.player, v = LW.view, items = LW.enemies.items, n = LW.enemies.n, i;
    var hw = v.w / 2, hh = v.h / 2, dmg = dmgOf(d);
    for (i = 0; i < n; i++) {
      var e = items[i];
      if (!e.active) continue;
      var dx = e.x - P.x, dy = e.y - P.y;
      if (dx >= hw || dx <= -hw || dy >= hh || dy <= -hh) continue;
      if (e.boss) slowE(e, d.bossSlow, d.bossSlowDur);
      else {
        var ft = e.elite ? d.freezeElite : d.freeze;
        if (e.freezeT < ft) e.freezeT = ft;
      }
      LW.dealDamage(e, dmg, LW.SKILL_SLOT, 0, 0, 0);
    }
    S.fxKind = 2; S.fxT = S.fxMax = 1.2; S.fxX = P.x; S.fxY = P.y;
    for (i = 0; i < SN; i++) {
      S.snowX[i] = (LW.fxRand() - 0.5) * v.w; S.snowY[i] = (LW.fxRand() - 0.5) * v.h; S.snowV[i] = LW.fxRand();
    }
    return true;
  }

  // ===== 깃털 질주(솔) =====
  function dash(d) {
    var P = LW.player, g = LW.game;
    P.dashT = d.dashDur; P.dashDx = P.lastDx; P.dashDy = P.lastDy; P.dashSp = d.dashSpeed;
    giveInv(d.dashDur + d.invulnAfter);
    S.dashUntil = g.time + d.dashDur + 0.2;     // 이 시각 전에는 같은 적이 다시 맞지 않는다(한 질주에 한 번)
    S.featherT = 0;
    return true;
  }

  // 질주로 움직인 스텝마다: 스친 적에게 피해(적별 skillCd 가 지금 시각보다 크면 이미 맞은 적)
  function dashHit(d) {
    var P = LW.player, g = LW.game, buf = LW.qbuf, items = LW.enemies.items;
    var m = LW.grid.queryRadius(P.x, P.y, P.r + 6 + LW.MAX_ENEMY_R, buf), dmg = dmgOf(d);
    for (var k = 0; k < m; k++) {
      var e = items[buf[k]];
      if (!e.active || e.skillCd > g.time) continue;
      var dx = e.x - P.x, dy = e.y - P.y, rr = P.r + 6 + e.r, d2 = dx * dx + dy * dy;
      if (d2 > rr * rr) continue;
      e.skillCd = S.dashUntil;
      var dd = Math.sqrt(d2);
      LW.dealDamage(e, dmg, LW.SKILL_SLOT, dd > 0.01 ? dx / dd : P.dashDx, dd > 0.01 ? dy / dd : P.dashDy, d.kb);
    }
  }

  // ===== 등불 심기(미루) =====
  function plant(d) {
    var P = LW.player;
    var a = LW.areas.add(LW.AREA.BEACON, LW.SKILL_SLOT, P.x, P.y, d.radius, dmgOf(d), d.dur);
    if (!a) return false;
    a.tick = d.tick; a.extra = d.slow;
    return true;
  }

  // 등불 한 번의 틱(areas.update 가 부른다): 반경 안 적에게 피해, 보스가 아닌 적은 감속(slow는 감속 비율이라 속도 배율은 1 - slow)
  S.beaconTick = function (a) {
    var buf = LW.qbuf, items = LW.enemies.items, mul = 1 - a.extra;
    LW.hitCandles(a.x, a.y, a.r);
    var m = LW.grid.queryRadius(a.x, a.y, a.r + LW.MAX_ENEMY_R, buf);
    for (var k = 0; k < m; k++) {
      var e = items[buf[k]];
      if (!e.active) continue;
      var dx = e.x - a.x, dy = e.y - a.y, rr = a.r + e.r, d2 = dx * dx + dy * dy;
      if (d2 > rr * rr) continue;
      if (!e.boss) slowE(e, mul, a.tick + 0.1);
      var d = Math.sqrt(d2);
      LW.dealDamage(e, a.dmg, a.slot, d > 0.01 ? dx / d : 0, d > 0.01 ? dy / d : 0, 0);
    }
  };

  // 지금 쓸 수 있으면 쓰고 true. 쿨다운 중이거나 스킬이 없으면 false.
  S.use = function () {
    var d = S.def;
    if (!d || S.cdT > 0 || LW.game.state !== 'PLAYING') return false;
    var ok = false;
    switch (d.id) {
      case 'dawnflash': ok = dawn(d); break;
      case 'snowwing': ok = snow(d); break;
      case 'featherdash': ok = dash(d); break;
      case 'beaconplant': ok = plant(d); break;
    }
    if (!ok) return false;
    S.cdT = d.cd; S.uses++; S.hinted = true;
    LW.audio.skill();
    return true;
  };

  // 자동 사용 조건(B.3 표). 봇과 "스킬 자동 사용" 설정이 같은 함수를 쓴다.
  // 반경 안(중심 거리) 적이 count마리 이상이고, hpBelow가 있으면 HP 비율이 그 값 미만일 때 참이다.
  S.shouldAuto = function () {
    var d = S.def, P = LW.player;
    if (!d || !d.auto || P.dashT > 0) return false;
    var a = d.auto;
    if (a.hpBelow > 0 && P.hp >= P.maxHp * a.hpBelow) return false;
    return LW.grid.queryRadius(P.x, P.y, a.radius, LW.qbuf) >= a.count;
  };

  // 고정 스텝마다. grid.rebuild 뒤, weapons.update 앞에서 부른다.
  S.update = function (dt) {
    var P = LW.player, d = S.def, i;
    // 연출 타이머
    if (S.fxT > 0) S.fxT -= dt;
    for (i = 0; i < FN; i++) if (S.fL[i] > 0) S.fL[i] -= dt;
    if (!d) return;
    if (S.cdT > 0) { S.cdT -= dt; if (S.cdT < 0) S.cdT = 0; }

    // 질주: 이번 스텝에 질주로 움직였으면 스친 적을 맞히고 잔상 깃털을 남긴다
    if (P.dashStep) {
      P.dashStep = false;
      dashHit(d);
      S.featherT -= dt;
      if (S.featherT <= 0) {
        S.featherT += 0.04;
        var fi = S.fIdx; S.fIdx = (fi + 1) % FN;
        S.fX[fi] = P.x; S.fY[fi] = P.y; S.fA[fi] = Math.atan2(P.dashDy, P.dashDx); S.fL[fi] = 0.35;
      }
    }

    var want = S.request;
    S.request = false;
    if (S.cdT <= 0) {
      if (want || (autoOn() && S.shouldAuto())) S.use();
      else if (!S.hinted && !autoOn() && LW.game.time > 1) {
        LW.game.toast('스킬 버튼을 눌러 보세요');   // 처음 준비됐을 때 한 번만
        S.hinted = true;
      }
    }
  };
})();
