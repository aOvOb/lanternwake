// 캐릭터별 특수 스킬(DESIGN-ART-CHARS.md B.3). 수치는 js/data/characters.js 의 skill 항목이다.
// 버튼, Space, 자동 사용은 request 만 세우거나 update 안에서 use()를 부르고, 발동은 항상 고정 스텝(game.update 4.5단계) 안에서 한다.
// 피해는 run.dmgBySlot 의 마지막 칸(LW.SKILL_SLOT)에 모인다. 갱신 중에는 객체, 배열, 클로저를 만들지 않는다.
// dealDamage, killEnemy 안에서는 qbuf 질의를 부르지 않는다(여기서는 질의 결과를 도는 중에 dealDamage 만 부른다).
(function () {
  const STATE = LW.STATE;
  const SN = 24, FN = 10;           // 눈송이 수, 질주 잔상 깃털 수(그리기 전용 상태)
  const skill = LW.skill = {
    def: null,                    // 이번 판의 스킬 수치(noskill=1이면 null)
    icon: '',                     // 버튼 아이콘 id
    cdLeft: 0,                       // 남은 쿨다운(초). 0이면 준비됨
    request: false,               // 버튼이나 Space 가 세운 발동 요청. update 가 한 번 읽고 지운다
    uses: 0,                      // 이번 판 사용 횟수
    hinted: false,                // 안내 글을 보였는지(페이지를 연 동안 한 번만, 저장하지 않는다)
    dashUntil: 0,                 // 이번 질주에서 맞은 적이 다시 맞을 수 있는 게임 시각의 기준
    featherT: 0,
    // 그리기 전용 연출: fxKind 1 새벽 섬광 고리, 2 눈보라(눈송이). fxT 남은 시간, fxMax 전체 시간, fxR 고리 반경
    fxKind: 0, fxT: 0, fxMax: 1, fxX: 0, fxY: 0, fxR: 0,
    snowX: new Float32Array(SN), snowY: new Float32Array(SN), snowV: new Float32Array(SN),
    fN: FN, fX: new Float32Array(FN), fY: new Float32Array(FN), fA: new Float32Array(FN), fL: new Float32Array(FN), fIdx: 0,
    SN: SN,
    // 그리기 전용: 질주 중인지, 올빼미 잔상 위치 버퍼(Float32Array(8)), 줄기 간격 타이머
    dashOn: false, oX: new Float32Array(8), oY: new Float32Array(8), oL: new Float32Array(8), oF: new Int8Array(8), oI: 0, oT: 0, trT: 0
  };
  const effects = LW.effects, FX_ID = LW.FX.ID;
  const copy = {};                  // 스킬 수치 사본. 판 시작 때만 채운다(characters.js 원본은 바꾸지 않는다)

  // 원본 수치를 사본에 복사하고 캐릭터 가지 재주(DESIGN-META.md 4.3)를 반영한다. 성장 0이면 값은 원본과 같다(dmgMul 1).
  function makeDef(ch) {
    const src = ch.skill;
    let k;
    const sn = LW.meta.snap;
    let id, fx;
    for (k in copy) delete copy[k];
    for (k in src) copy[k] = src[k];
    copy.dmgMul = 1;
    if (sn.on) {
      for (id in sn.tree) {
        const t = LW.META.TREE_BY_ID[id];
        if (t.char !== ch.id) continue;
        fx = t.fx;
        if (fx.radius) copy.radius = fx.radius;
        if (fx.invuln) copy.invuln = fx.invuln;
        if (fx.cd) copy.cd = fx.cd;
        if (fx.freeze) copy.freeze = fx.freeze;
        if (fx.freezeElite) copy.freezeElite = fx.freezeElite;
        if (fx.dmgMul) copy.dmgMul = fx.dmgMul;
        if (fx.dashDur) copy.dashDur = fx.dashDur;
        if (fx.dur) copy.dur = fx.dur;
      }
    }
    return copy;
  }

  // 새 판: 스킬을 고르고 준비된 상태로 시작한다
  skill.reset = function () {
    skill.def = LW.params.noskill ? null : makeDef(LW.curChar());
    skill.icon = 'skill_' + LW.curChar().id;
    skill.cdLeft = 0; skill.request = false; skill.uses = 0;
    skill.dashUntil = 0; skill.featherT = 0; skill.fxKind = 0; skill.fxT = 0; skill.fIdx = 0;
    for (let i = 0; i < FN; i++) skill.fL[i] = 0;
    skill.dashOn = false; skill.oI = 0; skill.oT = 0; skill.trT = 0;
    for (let i = 0; i < 8; i++) skill.oL[i] = 0;
  };

  function autoOn() { return LW.settings.skillAuto || !!LW.params.bot; }

  // 무적: 실제 무적(player.invuln)과 그리기용 표시(player.skillInv)를 함께 올린다
  function giveInv(t) {
    const player = LW.player;
    if (player.invuln < t) player.invuln = t;
    if (player.skillInv < t) player.skillInv = t;
  }

  // 감속: 더 센 감속(slowMul이 작은 쪽)이 남아 있으면 시간만 늘리고, 아니면 덮어쓴다. mul은 속도 배율이다.
  function slowE(enemy, mul, t) {
    if (enemy.slowT > 0 && enemy.slowMul <= mul) { if (enemy.slowT < t) enemy.slowT = t; return; }
    enemy.slowMul = mul; enemy.slowT = t;
  }

  LW.slowEnemy = slowE;      // 봉화 빛 터짐(js/entities/braziers.js)도 같은 감속을 쓴다

  function dmgOf(d) { return (d.dmgBase + d.dmgPerLv * LW.game.level) * LW.player.stats.might * d.dmgMul; }

  // ===== 새벽 섬광(오렌) =====
  function dawn(d) {
    const player = LW.player, bp = LW.ebullets, bi = bp.items;
    let i;
    // 이펙트를 먼저 낸다(처치 이펙트가 프레임당 한도를 다 쓰기 전에)
    player.lantern();
    effects.flash(0, 0.35, 0.5);                                   // 따뜻한 플래시(제한기를 거친다)
    effects.ring(player.x, player.y, 12, d.radius, 0.45, 0);
    LW.ringLater(0.1, player.x, player.y, 12, d.radius * 0.85, 0.45, 0);
    effects.emit(FX_ID.GLOW_DAWN, player.x, player.y, 0, 0);
    effects.emit(FX_ID.STREAK_DAWN, player.x, player.y, 0, 0);
    effects.emit(FX_ID.FLARE_LAMP, player.lampX, player.lampY, 0, 0);
    effects.shake(3, 0.3);
    LW.damageCircle(player.x, player.y, d.radius, dmgOf(d), LW.SKILL_SLOT, d.kb);
    if (d.clearBullets) {
      let cleared = 0;
      for (i = bp.count - 1; i >= 0; i--) {
        const b = bi[i], dx = b.x - player.x, dy = b.y - player.y, rr = d.radius + b.r;
        if (dx * dx + dy * dy <= rr * rr) {
          if (cleared < 20) { cleared++; effects.emit(FX_ID.SPARK_CLR, b.x, b.y, 0, 0); }     // 지워진 적 탄마다 불똥(20개까지)
          bp.remove(i);
        }
      }
    }
    giveInv(d.invuln);
    skill.fxKind = 1; skill.fxT = skill.fxMax = 0.5; skill.fxX = player.x; skill.fxY = player.y; skill.fxR = d.radius;
    return true;
  }

  // ===== 눈보라 날갯짓(하늬) =====
  // 시야 안의 적 전부에게 피해. 보스가 아닌 적은 빙결(엘리트는 짧게), 보스는 bossSlowDur 초 동안 속도 x bossSlow.
  function snow(d) {
    const player = LW.player, view = LW.view, items = LW.enemies.items, n = LW.enemies.count;
    let i;
    const hw = view.w / 2, hh = view.h / 2, dmg = dmgOf(d);
    // 이펙트를 먼저 낸다: 서리색 플래시, 충격파, 눈송이 40개(날개는 render가 fxT로 그린다)
    effects.flash(1, 0.2, 0.5);
    effects.ring(player.x, player.y, 20, Math.max(hw, hh) * 0.9, 0.55, 1);
    effects.emit(FX_ID.SNOW_BURST40, player.x, player.y, 0, 0);
    for (i = 0; i < n; i++) {
      const enemy = items[i];
      if (!enemy.active) continue;
      const dx = enemy.x - player.x, dy = enemy.y - player.y;
      if (dx >= hw || dx <= -hw || dy >= hh || dy <= -hh) continue;
      if (enemy.boss) slowE(enemy, d.bossSlow, d.bossSlowDur);
      else {
        const ft = enemy.elite ? d.freezeElite : d.freeze;
        if (enemy.freezeT < ft) enemy.freezeT = ft;
      }
      LW.dealDamage(enemy, dmg, LW.SKILL_SLOT, 0, 0, 0);
    }
    skill.fxKind = 2; skill.fxT = skill.fxMax = 1.2; skill.fxX = player.x; skill.fxY = player.y;
    for (i = 0; i < SN; i++) {
      skill.snowX[i] = (LW.fxRand() - 0.5) * view.w; skill.snowY[i] = (LW.fxRand() - 0.5) * view.h; skill.snowV[i] = LW.fxRand();
    }
    return true;
  }

  // ===== 깃털 질주(솔) =====
  function dash(d) {
    const player = LW.player, run = LW.game;
    player.dashT = d.dashDur; player.dashDx = player.lastDx; player.dashDy = player.lastDy; player.dashSp = d.dashSpeed;
    giveInv(d.dashDur + d.invulnAfter);
    skill.dashUntil = run.time + d.dashDur + 0.2;     // 이 시각 전에는 같은 적이 다시 맞지 않는다(한 질주에 한 번)
    skill.featherT = 0;
    skill.dashOn = true; skill.oT = 0; skill.trT = 0;
    // 출발점에서도 서리색 충격파와 깃털(끝에서 한 번 더 난다)
    effects.ring(player.x, player.y, 6, 44, 0.3, 1);
    effects.emit(FX_ID.FEATHER6, player.x, player.y, 0, 0);
    return true;
  }

  // 질주로 움직인 스텝마다: 스친 적에게 피해(적별 skillCd 가 지금 시각보다 크면 이미 맞은 적)
  function dashHit(d) {
    const player = LW.player, run = LW.game, buf = LW.qbuf, items = LW.enemies.items;
    const m = LW.grid.queryRadius(player.x, player.y, player.r + 6 + LW.MAX_ENEMY_R, buf), dmg = dmgOf(d);
    for (let k = 0; k < m; k++) {
      const enemy = items[buf[k]];
      if (!enemy.active || enemy.skillCd > run.time) continue;
      const dx = enemy.x - player.x, dy = enemy.y - player.y, rr = player.r + 6 + enemy.r, d2 = dx * dx + dy * dy;
      if (d2 > rr * rr) continue;
      enemy.skillCd = skill.dashUntil;
      effects.emit(FX_ID.SLASH_DASH, enemy.x, enemy.y, player.dashDx, player.dashDy);       // 스친 적마다 베기 자국
      const dd = Math.sqrt(d2);
      LW.dealDamage(enemy, dmg, LW.SKILL_SLOT, dd > 0.01 ? dx / dd : player.dashDx, dd > 0.01 ? dy / dd : player.dashDy, d.kb);
    }
  }

  // ===== 등불 심기(미루) =====
  function plant(d) {
    const player = LW.player;
    const a = LW.areas.add(LW.AREA.BEACON, LW.SKILL_SLOT, player.x, player.y, d.radius, dmgOf(d), d.dur);
    if (!a) return false;
    a.tick = d.tick; a.extra = d.slow;
    effects.ring(player.x, player.y, 8, d.radius * 0.8, 0.45, 0);
    effects.emit(FX_ID.MOTE10, player.x, player.y, 0, 0);
    return true;
  }

  // 등불 한 번의 틱(areas.update 가 부른다): 반경 안 적에게 피해, 보스가 아닌 적은 감속(slow는 감속 비율이라 속도 배율은 1 - slow)
  skill.beaconTick = function (a) {
    const buf = LW.qbuf, items = LW.enemies.items, mul = 1 - a.extra;
    LW.hitCandles(a.x, a.y, a.r);
    const m = LW.grid.queryRadius(a.x, a.y, a.r + LW.MAX_ENEMY_R, buf);
    for (let k = 0; k < m; k++) {
      const enemy = items[buf[k]];
      if (!enemy.active) continue;
      const dx = enemy.x - a.x, dy = enemy.y - a.y, rr = a.r + enemy.r, d2 = dx * dx + dy * dy;
      if (d2 > rr * rr) continue;
      if (!enemy.boss) slowE(enemy, mul, a.tick + 0.1);
      const d = Math.sqrt(d2);
      LW.dealDamage(enemy, a.dmg, a.slot, d > 0.01 ? dx / d : 0, d > 0.01 ? dy / d : 0, 0);
    }
  };

  // 지금 쓸 수 있으면 쓰고 true. 쿨다운 중이거나 스킬이 없으면 false.
  skill.use = function () {
    const d = skill.def;
    if (!d || skill.cdLeft > 0 || LW.game.state !== STATE.PLAYING) return false;
    let ok = false;
    switch (d.id) {
      case 'dawnflash': ok = dawn(d); break;
      case 'snowwing': ok = snow(d); break;
      case 'featherdash': ok = dash(d); break;
      case 'beaconplant': ok = plant(d); break;
    }
    if (!ok) return false;
    skill.cdLeft = d.cd; skill.uses++; skill.hinted = true;
    LW.audio.skill();
    return true;
  };

  // 자동 사용 조건(B.3 표). 봇과 "스킬 자동 사용" 설정이 같은 함수를 쓴다.
  // 반경 안(중심 거리) 적이 count마리 이상이고, hpBelow가 있으면 HP 비율이 그 값 미만일 때 참이다.
  skill.shouldAuto = function () {
    const d = skill.def, player = LW.player;
    if (!d || !d.auto || player.dashT > 0) return false;
    const a = d.auto;
    if (a.hpBelow > 0 && player.hp >= player.maxHp * a.hpBelow) return false;
    return LW.grid.queryRadius(player.x, player.y, a.radius, LW.qbuf) >= a.count;
  };

  // 고정 스텝마다. grid.rebuild 뒤, weapons.update 앞에서 부른다.
  skill.update = function (dt) {
    const player = LW.player, d = skill.def;
    let i;
    // 연출 타이머
    if (skill.fxT > 0) skill.fxT -= dt;
    for (i = 0; i < FN; i++) if (skill.fL[i] > 0) skill.fL[i] -= dt;
    for (i = 0; i < 8; i++) if (skill.oL[i] > 0) skill.oL[i] -= dt;
    if (!d) return;
    if (skill.cdLeft > 0) { skill.cdLeft -= dt; if (skill.cdLeft < 0) skill.cdLeft = 0; }

    // 질주: 이번 스텝에 질주로 움직였으면 스친 적을 맞히고 잔상 깃털을 남긴다
    if (player.dashStep) {
      player.dashStep = false;
      dashHit(d);
      skill.featherT -= dt;
      if (skill.featherT <= 0) {
        skill.featherT += 0.04;
        const fi = skill.fIdx; skill.fIdx = (fi + 1) % FN;
        skill.fX[fi] = player.x; skill.fY[fi] = player.y; skill.fA[fi] = Math.atan2(player.dashDy, player.dashDx); skill.fL[fi] = 0.35;
      }
      // 올빼미 잔상(위치 버퍼, 0.06초마다)과 경로 뒤에 남는 서리색 줄기(0.08초마다)
      skill.oT -= dt; skill.trT -= dt;
      if (skill.oT <= 0) {
        skill.oT += 0.06;
        const oi = skill.oI; skill.oI = (oi + 1) & 7;
        skill.oX[oi] = player.x; skill.oY[oi] = player.y; skill.oL[oi] = 0.24; skill.oF[oi] = (player.facing >= 0 ? 0 : 2) + (((player.animT * 3.5) | 0) & 1);
      }
      if (skill.trT <= 0) { skill.trT += 0.04; effects.emit(FX_ID.STREAK_TRAIL, player.x, player.y, player.dashDx, player.dashDy); }
      // 질주가 끝나는 스텝: 끝에서 작은 충격파와 깃털 6개
      if (player.dashT <= 0 && skill.dashOn) {
        skill.dashOn = false;
        effects.ring(player.x, player.y, 6, 34, 0.3, 0);
        effects.emit(FX_ID.FEATHER6, player.x, player.y, 0, 0);
      }
    }

    const want = skill.request;
    skill.request = false;
    if (skill.cdLeft <= 0) {
      if (want || (autoOn() && skill.shouldAuto())) skill.use();
      else if (!skill.hinted && !autoOn() && LW.game.time > 1) {
        LW.game.toast('스킬 버튼을 눌러 보세요');   // 처음 준비됐을 때 한 번만
        skill.hinted = true;
      }
    }
  };
})();
