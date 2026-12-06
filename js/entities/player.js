(function () {
  var P = LW.player = {
    x: 0, y: 0, r: 12,
    hp: 100, maxHp: 100, speed: 150, moveMul: 1, magnet: 60, armor: 0, regen: 0,
    invuln: 0, facing: 1, lastDx: 1, lastDy: 0, animT: 0,
    hurtFx: 0, gemGlow: 0,      // 그리기 전용: 피격 테두리 남은 시간(초), 보석 흡수로 커진 등불 빛(1에서 0으로 감쇠)
    // 스킬: dashT 질주 남은 시간(양수면 입력 대신 질주), dashDx, dashDy 질주 방향, dashSp 질주 속도, dashStep 이번 스텝에 질주로 움직였는지, skillInv 스킬 무적 표시용 남은 시간
    dashT: 0, dashDx: 1, dashDy: 0, dashSp: 0, dashStep: false, skillInv: 0,
    stolen: 0,                  // 심지 도둑이 들고 달아나는 불의 합(그리기 전용, enemies.update가 채운다)
    surviveUsed: false,         // 재주 "꺼지지 않는 불씨"를 이번 판에 썼는지(판마다 초기화)
    stats: { might: 1, cooldown: 1, area: 1, duration: 1, projSpeed: 1, amount: 0 }
  };

  // 패시브를 얻거나 레벨이 오를 때만 호출한다. 기본값에서 다시 계산한다.
  // 최대 HP가 늘면 늘어난 만큼 현재 HP도 오른다.
  P.recomputeStats = function () {
    var s = P.stats, old = P.maxHp;
    s.might = 1; s.cooldown = 1; s.area = 1; s.duration = 1; s.projSpeed = 1; s.amount = 0;
    P.moveMul = 1;
    var cb = LW.curChar().base;
    P.maxHp = cb.maxHp; P.speed = cb.speed; P.magnet = cb.magnet; P.armor = 0; P.regen = 0;
    s.might = cb.might;
    LW.meta.applyStats(P);      // 성장(강화, 재주): 캐릭터 기본값 뒤, 패시브 앞. 성장 0이면 아무것도 바꾸지 않는다
    LW.relics.applyStats(P);    // 유물: 불 최대치, 재생, 이동 속도, 보석 거리(성장 바로 뒤). 유물이 없으면 아무것도 바꾸지 않는다
    var list = LW.game ? LW.game.passives : null;
    if (list) for (var i = 0; i < list.length; i++) list[i].def.apply(P, list[i].lv);
    // 오늘의 도전 변형자(배율이 1이면 건너뛴다): 짧은 심지는 최대 불, 무딘 손은 보석 끌어오는 거리
    var md = LW.game ? LW.game.mod : null;
    if (md && md.maxHp !== 1) P.maxHp = Math.max(1, Math.round(P.maxHp * md.maxHp));
    if (md && md.magnet !== 1) P.magnet *= md.magnet;
    if (P.maxHp > old) P.hp += P.maxHp - old;
    if (P.hp > P.maxHp) P.hp = P.maxHp;
  };

  // 등불 불꽃의 월드 좌표를 P.lampX, P.lampY에 채운다(이펙트가 등불에서 나올 때 쓴다). 그림 배율은 render.js의 플레이어 그리기와 같다.
  P.lampX = 0; P.lampY = 0;
  P.lantern = function () {
    var lan = LW.owlLantern(P.facing >= 0 ? 1 : -1);
    P.lampX = P.x + lan.x * LW.CHAR_DRAW_SCALE; P.lampY = P.y + lan.y * LW.CHAR_DRAW_SCALE;
  };

  P.heal = function (n) { P.hp = Math.min(P.maxHp, P.hp + n); };

  P.reset = function () {
    P.x = 0; P.y = 0;
    P.invuln = 0; P.facing = 1; P.lastDx = 1; P.lastDy = 0; P.animT = 0;
    P.dashT = 0; P.dashStep = false; P.skillInv = 0; P.hurtFx = 0; P.gemGlow = 0;
    P.surviveUsed = false; P.stolen = 0;
    P.maxHp = LW.curChar().base.maxHp;
    P.recomputeStats();
    P.hp = P.maxHp;
  };

  P.update = function (dt) {
    var inp = LW.input;
    inp.getMove();
    var mx = inp.mx, my = inp.my;
    var sp = P.speed * P.moveMul;
    if (P.dashT > 0) {
      // 질주(솔의 스킬): 입력 대신 고정 방향과 속도로 움직인다
      mx = P.dashDx; my = P.dashDy; sp = P.dashSp;
      P.dashT -= dt; P.dashStep = true;
    }
    P.x += mx * sp * dt;
    P.y += my * sp * dt;
    var m2 = mx * mx + my * my;
    if (m2 > 0.0004) {
      var m = Math.sqrt(m2);
      P.lastDx = mx / m; P.lastDy = my / m;
      P.animT += dt * 1.5;
    }
    if (mx > 0.1) P.facing = 1; else if (mx < -0.1) P.facing = -1;
    P.animT += dt;
    if (P.invuln > 0) P.invuln -= dt;
    if (P.skillInv > 0) P.skillInv -= dt;
    if (P.hurtFx > 0) P.hurtFx -= dt;
    if (P.gemGlow > 0) { P.gemGlow -= dt * 5; if (P.gemGlow < 0) P.gemGlow = 0; }
    if (P.regen > 0 && P.hp < P.maxHp) {
      P.hp += P.regen * dt;
      if (P.hp > P.maxHp) P.hp = P.maxHp;
    }
  };

  // 받는 피해는 max(1, 피해 - armor). 맞은 뒤 무적(기본 0.4초, 재주로 0.45초)
  // 적이 주는 피해에는 난이도 배율을 먼저 곱한다(중간은 건너뛴다). 접촉, 적 탄, 보스 패턴, 도둑이 모두 이 함수를 지난다.
  P.hurt = function (dmg) {
    if (LW.game.dmgMul !== 1) dmg *= LW.game.dmgMul;
    var a = dmg - P.armor;
    if (a < 1) a = 1;
    P.hp -= a;
    var sn = LW.meta.snap;
    P.invuln = sn.invuln;
    // 꺼지지 않는 불씨(재주 b6): 판마다 한 번, 쓰러질 피해를 받으면 HP 20%로 버티고 2초 무적
    if (P.hp <= 0 && !P.surviveUsed && sn.tree.b6 === true) {
      P.surviveUsed = true;
      P.hp = Math.ceil(P.maxHp * 0.2);
      P.invuln = 2;
      LW.effects.ring(P.x, P.y, 12, 160, 0.45, 0);      // 새벽 섬광의 고리를 다시 쓴다(피해 없음)
      LW.game.toast('꺼지지 않는 불씨');
    }
    // 품은 불씨(유물): 판마다 한 번, 불이 30% 아래로 내려가면 불을 되찾는다
    var rs = LW.relics.snap;
    if (rs.heart > 0 && !rs.heartUsed && P.hp > 0 && P.hp < P.maxHp * 0.3) {
      rs.heartUsed = true;
      P.heal(rs.heart);
      LW.game.toast('품은 불씨');
    }
    // 피격 연출: 붉은 테두리는 플래시 제한기를 거친다(거부되면 흔들림만). 깃털과 불똥.
    var fxe = LW.effects, FXI = LW.FX.ID;
    if (fxe.flashGate()) P.hurtFx = 0.3;
    fxe.shake(3, 0.15);
    fxe.emit(FXI.FEATHER4, P.x, P.y, 0, 0);
    fxe.emit(FXI.MOTE_HURT, P.x, P.y, 0, 0);
    LW.audio.hurt();
    LW.audio.vibrate(30);
  };
})();
