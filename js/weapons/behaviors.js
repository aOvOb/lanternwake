// 무기별 update와 공통 피해 함수
// 수치는 LW.weaponLevel(w)가 돌려주는 표 값(진화하면 진화 표 값)에 플레이어 배율을 곱해 쓴다.
(function () {
  const TAU = Math.PI * 2;
  const cand = new Int32Array(LW.POOL.enemies);
  const FX_ID = LW.FX.ID, effects = LW.effects;

  // 슬롯별 명중 이펙트(DESIGN-110-TIME-FX.md F.4). 무기를 얻거나 진화할 때 길이 7의 Int8Array에 넣어 두고 dealDamage가 읽는다.
  // hitFx 주 프리셋, hitFx2 보조 프리셋(0이면 없음), hitSgn 방향 부호(-1이면 진행 반대쪽, 1이면 진행 방향). 마지막 칸은 스킬이라 비어 있다.
  const hitFx = LW.hitFx = new Int8Array(LW.WEAPON_SLOTS + 1);
  const hitFx2 = LW.hitFx2 = new Int8Array(LW.WEAPON_SLOTS + 1);
  const hitSgn = LW.hitSgn = new Int8Array(LW.WEAPON_SLOTS + 1);
  function setHitFx(weapon) {
    const id = weapon.def.id, evo = weapon.evolved;
    let a = 0, b = 0, s = -1;
    if (id === 'ember') { if (evo) { a = FX_ID.HIT_STAR2; b = FX_ID.HIT_SPARK4; } else { a = FX_ID.HIT_SPARK; b = FX_ID.FLARE_WARM; } }
    else if (id === 'orbit') a = FX_ID.HIT_MOTE_LANTERN;
    else if (id === 'scythe') { a = FX_ID.HIT_SLASH_FROST; s = 1; }
    else if (id === 'disc') a = evo ? FX_ID.HIT_SPARK2 : FX_ID.HIT_PETAL_THORN;
    hitFx[weapon.slot] = a; hitFx2[weapon.slot] = b; hitSgn[weapon.slot] = s;
    weapon.hitFxTier = evo ? 2 : 1;
  }
  // 일반 적 처치 조각의 계열: 그림자 계열 shard v3, 재와 금속 shard v1, 늪과 포자 mote v4. 적 정의에 처음 한 번만 정수 id를 붙인다.
  const KILL_FAMILY = { mite: 0, moth: 0, eye: 0, crow: 0, queen: 0, last: 0, rusthelm: 1, boar: 1, colossus: 1, mudling: 2, spore: 2 };
  function killPreset(d) {
    if (d.fxKill === undefined) {
      const fam = KILL_FAMILY[d.id];
      d.fxKill = fam === 1 ? FX_ID.KILL_SHARD_METAL : (fam === 2 ? FX_ID.KILL_MOTE_SPORE : FX_ID.KILL_SHARD_SHADOW);
    }
    return d.fxKill;
  }
  let hitTime = -1, hitSp = 0;      // 이번 스텝에 낸 명중 불똥 수(스텝마다 새로 센다)
  let lastBellShake = -9;

  // 주무기 보너스(js/data/characters.js의 sig). 지금 캐릭터의 주무기일 때만 정의를 돌려주고 아니면 null이다.
  function sigFor(id) {
    const c = LW.curChar();
    return c && c.weapon === id && c.sig ? c.sig : null;
  }
  // 보너스를 곱한 레벨 표 값을 새로 만든다. 레벨이나 진화가 바뀔 때만 부른다.
  function applySig(weapon, row) {
    const s = weapon.sig, o = {};
    let k, i;
    for (k in row) o[k] = row[k];
    if (o[s.stat] !== undefined) o[s.stat] = row[s.stat] * s.mul;
    if (s.also) {
      for (i = 0; i < s.also.length; i++) {
        k = s.also[i];
        const v = row[k] !== undefined ? row[k] : weapon.def.base[k];
        if (v !== undefined) o[k] = v * s.mul;
      }
    }
    return o;
  }

  // 레벨업 카드용: 정의 def의 lv레벨(1부터) 표 값에 지금 캐릭터의 주무기 보너스를 곱한 값. 정의마다 한 번 만들어 둔다.
  const rowCache = {};
  LW.weaponRow = function (def, lv) {
    const s = sigFor(def.id);
    if (!s) return def.levels[lv - 1];
    let t = rowCache[def.id];
    if (!t || t.sig !== s) {
      t = rowCache[def.id] = { sig: s, rows: [] };
      const pw = { sig: s, def: def };
      for (let i = 0; i < def.levels.length; i++) t.rows.push(applySig(pw, def.levels[i]));
    }
    return t.rows[lv - 1];
  };

  // 무기 인스턴스를 만든다. 슬롯 번호는 보유 순서다.
  LW.makeWeapon = function (id, slot) {
    return {
      def: LW.WEAPON_BY_ID[id], lv: 1, slot: slot, cdLeft: 0.2, burstLeft: 0, burstT: 0,
      evolved: false, evo: null, sig: sigFor(id), sigSrc: null, sigL: null,
      ang: 0, on: false, phaseLeft: 0.2, tickT: 0.2, volley: 0, regenT: 0, pulse: 0, curR: 0,
      px: new Float32Array(8), py: new Float32Array(8), pn: 0, fxAcc: 0, hitFxTier: 0,
      swOn: false, swT: 0, swD: 1, swC: 0, swN: 1, swR: 0, swSpan: 0, swCirc: false, swFlip: false
    };
  };
  // 레벨 표 값(진화하면 진화 표 값). 주무기 보너스가 있으면 곱한 값을 캐시해 두고 원본 표가 바뀔 때만 다시 만든다.
  LW.weaponLevel = function (weapon) {
    const row = weapon.evo ? weapon.evo.L : weapon.def.levels[weapon.lv - 1];
    if (!weapon.sig) return row;
    if (weapon.sigSrc !== row) { weapon.sigSrc = row; weapon.sigL = applySig(weapon, row); }
    return weapon.sigL;
  };
  LW.weaponName = function (weapon) { return weapon.evo ? weapon.evo.name : weapon.def.name; };
  LW.weaponColor = function (weapon) { return weapon.evo ? weapon.evo.color : weapon.def.color; };

  // 반경 r 안의 모든 적에게 피해. 중심에서 바깥 방향으로 넉백. 맞힌 수를 돌려준다.
  LW.damageCircle = function (x, y, r, dmg, slot, kb) {
    const buf = LW.qbuf, items = LW.enemies.items;
    let hit = 0;
    LW.hitCandles(x, y, r);      // 촛대도 같은 범위에 닿으면 부서진다(qbuf를 쓰지 않는다)
    const m = LW.grid.queryRadius(x, y, r + LW.MAX_ENEMY_R, buf);
    for (let k = 0; k < m; k++) {
      const enemy = items[buf[k]];
      if (!enemy.active) continue;
      const dx = enemy.x - x, dy = enemy.y - y, rr = r + enemy.r;
      const d2 = dx * dx + dy * dy;
      if (d2 > rr * rr) continue;
      const d = Math.sqrt(d2);
      LW.dealDamage(enemy, dmg, slot, d > 0.01 ? dx / d : 0, d > 0.01 ? dy / d : 0, kb);
      hit++;
    }
    return hit;
  };

  // 반경 r 안(적 반경 포함)에 적이 있는지
  LW.enemyNear = function (x, y, r) {
    const buf = LW.qbuf, items = LW.enemies.items;
    const m = LW.grid.queryRadius(x, y, r + LW.MAX_ENEMY_R, buf);
    for (let k = 0; k < m; k++) {
      const enemy = items[buf[k]];
      if (!enemy.active) continue;
      const dx = enemy.x - x, dy = enemy.y - y, rr = r + enemy.r;
      if (dx * dx + dy * dy <= rr * rr) return true;
    }
    return false;
  };

  // 종류별 동작. 새 무기는 여기에 항목을 더한다.
  const BEHAVIORS = LW.WEAPON_BEHAVIORS = {};

  // 쿨다운 배율 적용
  function cdOf(row) { return row.cd * Math.max(LW.POLICY.COOLDOWN_FLOOR, LW.player.stats.cooldown); }

  // W1 불씨 화살: 가장 가까운 적에게 쏜다. 적이 없으면 마지막 이동 방향. 여러 발은 연사.
  function aim(out) {
    const player = LW.player;
    const idx = LW.grid.nearest(player.x, player.y);
    out.x = player.lastDx; out.y = player.lastDy;
    if (idx >= 0) {
      const enemy = LW.enemies.items[idx];
      const ex = enemy.x - player.x, ey = enemy.y - player.y, d = Math.sqrt(ex * ex + ey * ey);
      if (d > 0.01) { out.x = ex / d; out.y = ey / d; }
    }
  }
  const dir = { x: 0, y: 0 };
  function fireDart(weapon, row) {
    const player = LW.player, base = weapon.def.base, stats = player.stats;
    aim(dir);
    LW.projectiles.fire(weapon.slot, player.x, player.y, dir.x, dir.y, (row.speed || base.speed) * stats.projSpeed, row.r || base.r,
      row.dmg * stats.might, row.pierce, base.life, base.kb);
    player.lantern();
    effects.emit(FX_ID.EMBER_MUZZLE, player.lampX, player.lampY, dir.x, dir.y);      // 등불에서 불씨 두 알
  }
  BEHAVIORS.dart = {
    update: function (weapon, dt) {
      const row = LW.weaponLevel(weapon), stats = LW.player.stats, player = LW.player;
      weapon.cdLeft -= dt;
      if (weapon.burstLeft <= 0 && weapon.cdLeft <= 0) {
        weapon.burstLeft = row.n + stats.amount;
        weapon.burstT = 0;
        weapon.cdLeft += cdOf(row);
        weapon.volley++;
        // 햇살 화살비: 일정 연사마다 8방향 원형 탄 추가
        if (row.ring && weapon.volley % row.ring === 0) {
          effects.ring(player.x, player.y, 6, 30, 0.28, 0);       // 고리 탄 발사: 플레이어 둘레의 작은 충격파
          for (let i = 0; i < 8; i++) {
            const a = i * TAU / 8;
            LW.projectiles.fire(weapon.slot, player.x, player.y, Math.cos(a), Math.sin(a), (row.speed || weapon.def.base.speed) * stats.projSpeed,
              row.r || weapon.def.base.r, row.dmg * stats.might, 1, weapon.def.base.life, weapon.def.base.kb);
          }
        }
      }
      if (weapon.burstLeft > 0) {
        const iv = row.interval || weapon.def.base.interval;
        weapon.burstT -= dt;
        while (weapon.burstLeft > 0 && weapon.burstT <= 0) {
          fireDart(weapon, row);
          weapon.burstLeft--;
          weapon.burstT += iv;
        }
      }
    }
  };

  // W2 맴도는 등불: 지속 시간 동안 켜졌다가 쿨다운 동안 꺼진다. 같은 적은 hitGap초에 한 번만 맞는다.
  BEHAVIORS.orbit = {
    update: function (weapon, dt) {
      const row = LW.weaponLevel(weapon), stats = LW.player.stats, player = LW.player, base = weapon.def.base;
      if (row.always) weapon.on = true;
      else {
        weapon.phaseLeft -= dt;
        if (weapon.phaseLeft <= 0) {
          if (weapon.on) { weapon.on = false; weapon.phaseLeft = cdOf(row); }
          else { weapon.on = true; weapon.phaseLeft = row.dur * stats.duration; }
        }
      }
      if (!weapon.on) { weapon.pn = 0; return; }
      weapon.ang += base.spin * dt;
      const n = Math.min(8, row.n + stats.amount);
      const orbitRadius = (row.orbitR || base.orbitR) * stats.area, rad = base.r * stats.area;
      const gap = row.hitGap || base.hitGap, time = LW.game.time, dmg = row.dmg * stats.might;
      const buf = LW.qbuf, items = LW.enemies.items, grid = LW.grid;
      weapon.pn = n; weapon.curR = orbitRadius;
      for (let i = 0; i < n; i++) {
        const a = weapon.ang + i * TAU / n;
        const x = player.x + Math.cos(a) * orbitRadius, y = player.y + Math.sin(a) * orbitRadius;
        weapon.px[i] = x; weapon.py[i] = y;
        LW.hitCandles(x, y, rad);
        const m = grid.queryRadius(x, y, rad + LW.MAX_ENEMY_R, buf);
        for (let k = 0; k < m; k++) {
          const enemy = items[buf[k]];
          if (!enemy.active || enemy.hitCd[weapon.slot] > time) continue;
          const dx = enemy.x - x, dy = enemy.y - y, rr = rad + enemy.r;
          const d2 = dx * dx + dy * dy;
          if (d2 > rr * rr) continue;
          enemy.hitCd[weapon.slot] = time + gap;
          const d = Math.sqrt(d2);
          LW.dealDamage(enemy, dmg, weapon.slot, d > 0.01 ? dx / d : 0, d > 0.01 ? dy / d : 0, base.kb);
        }
      }
    }
  };

  // W3 불빛 고리: 항상 켜져 있는 오라. 틱마다 반경 안의 적 전부에게 피해
  BEHAVIORS.halo = {
    update: function (weapon, dt) {
      const row = LW.weaponLevel(weapon), stats = LW.player.stats, player = LW.player;
      const radius = row.r * stats.area;
      weapon.curR = radius;
      if (weapon.pulse > 0) weapon.pulse -= dt;
      // 원 안을 떠도는 불씨(그리기 전용): 불빛 고리은 초당 4개, 성스러운 빛 고리은 위로 오르는 빛 초당 6개
      weapon.fxAcc += dt * (weapon.evolved ? 6 : 4);
      if (weapon.fxAcc >= 1) {
        weapon.fxAcc -= 1;
        const fa = LW.fxRand() * TAU, fr = radius * Math.sqrt(LW.fxRand());
        effects.emit(weapon.evolved ? FX_ID.MOTE_SANCT : FX_ID.MOTE_ASH, player.x + Math.cos(fa) * fr, player.y + Math.sin(fa) * fr, 0, 0);
      }
      weapon.tickT -= dt;
      if (weapon.tickT <= 0) {
        weapon.tickT += row.tick;
        weapon.pulse = 0.3;                                   // 틱마다 번지는 선 고리를 그리는 시간(render가 읽는다)
        if (weapon.evolved) effects.emit(FX_ID.FLARE_SANCT, player.x, player.y, 0, 0);
        LW.hitCandles(player.x, player.y, radius);
        const buf = LW.qbuf, items = LW.enemies.items;
        let cnt = 0;
        const dmg = row.dmg * stats.might;
        const m = LW.grid.queryRadius(player.x, player.y, radius + LW.MAX_ENEMY_R, buf);
        for (let k = 0; k < m; k++) {
          const enemy = items[buf[k]];
          if (!enemy.active) continue;
          const dx = enemy.x - player.x, dy = enemy.y - player.y, rr = radius + enemy.r;
          const d2 = dx * dx + dy * dy;
          if (d2 > rr * rr) continue;
          const d = Math.sqrt(d2);
          LW.dealDamage(enemy, dmg, weapon.slot, d > 0.01 ? dx / d : 0, d > 0.01 ? dy / d : 0, weapon.def.base.kb);
          cnt++;
          // 성스러운 빛 고리: 범위 안 적 감속
          if (row.slow && enemy.active) { enemy.slowT = row.tick + 0.1; enemy.slowMul = 1 - row.slow; }
        }
        if (row.regen && cnt > 0) weapon.regenT = row.tick + 0.1;
      }
      if (weapon.regenT > 0) {
        weapon.regenT -= dt;
        if (player.hp < player.maxHp) player.hp = Math.min(player.maxHp, player.hp + row.regen * dt);
      }
    }
  };

  // W4 서리 낫: 플레이어 둘레에서 낫을 호로 휘두른다. 휘두름마다 시계 방향과 반시계 방향을 번갈아 쓴다(화면 기준).
  // 판정은 날이 훑고 지나간 얇은 부채꼴 조각을 프레임마다 검사하므로 그림의 날이 닿는 순간에 적이 맞는다.
  // 일반형은 바라보는 방향 중심 140도 호를 n개(균등 간격), 얼음 반달은 반원 두 개가 마주 보며 돌아 한 바퀴를 덮는다.
  // 휘두름 상태는 무기 인스턴스(swOn, swT, swD, swC, swN, swR, swSpan, swCirc)에 두고, 그림은 장판 SWING이 같은 값을 복사해 그린다.
  const SW_FADE = 0.14;                   // 휘두른 뒤 잔상이 옅어지는 시간
  // 휘두름 진행도 t(0~1)를 각도 진행도 u(0~1)로. 처음에 빠르고 끝에서 느려지는 곡선
  LW.swingU = function (t) { const k = 1 - t; return 1 - k * k; };
  // 날 끝의 각도. c는 팔의 기준 각, d는 방향(1 시계, -1 반시계), span은 호 크기
  LW.swingAng = function (c, d, span, u) { return c + d * (span * (u - 0.5)); };
  function wrapPi(x) { return x - TAU * Math.round(x / TAU); }

  BEHAVIORS.scythe = {
    update: function (weapon, dt) {
      const row = LW.weaponLevel(weapon), stats = LW.player.stats, player = LW.player, base = weapon.def.base;
      let i;
      weapon.cdLeft -= dt;
      if (!weapon.swOn && weapon.cdLeft <= 0) {
        weapon.cdLeft += cdOf(row);
        const circle = !!row.circle;
        weapon.swOn = true; weapon.swT = 0; weapon.fxAcc = 0;
        weapon.swCirc = circle;
        weapon.swN = circle ? 2 : Math.min(4, row.n + stats.amount);
        weapon.swR = row.range * stats.area;
        weapon.swSpan = circle ? Math.PI : base.arc * Math.PI / 180;
        weapon.swD = weapon.swFlip ? -1 : 1; weapon.swFlip = !weapon.swFlip;
        weapon.swC = Math.atan2(player.lastDy, player.lastDx);
        const ar = LW.areas.add(LW.AREA.SWING, weapon.slot, player.x, player.y, weapon.swR, 0, base.anim + SW_FADE);
        if (ar) { ar.ang = weapon.swC; ar.extra = weapon.swD; ar.sx = weapon.swSpan; ar.sy = base.anim; ar.tick = weapon.swN; ar.flag = circle ? 1 : 0; }
        if (circle) {
          // 얼음 반달: 충격파, 서리 조각 12개, 눈송이 10개가 밖으로
          effects.ring(player.x, player.y, weapon.swR * 0.3, weapon.swR * 1.05, 0.38, 1);
          effects.emit(FX_ID.SHARD_FROST12, player.x, player.y, 0, 0);
          effects.emit(FX_ID.SNOW_BURST10, player.x, player.y, 0, 0);
          LW.hitCandlesFan(player.x, player.y, weapon.swR, weapon.px, weapon.py, 1, 1, true);
        }
      }
      if (!weapon.swOn) return;
      const n = weapon.swN, range = weapon.swR, d = weapon.swD, span = weapon.swSpan, circle2 = weapon.swCirc;
      const t0 = weapon.swT, t1 = Math.min(base.anim, t0 + dt), u0 = LW.swingU(t0 / base.anim), u1 = LW.swingU(t1 / base.anim);
      weapon.swT = t1;
      const last = t1 >= base.anim, first = t0 === 0;
      const sl = (u1 - u0) * span, dmg = row.dmg * stats.might, arm = TAU / n;
      // 날 끝에서 흩날리는 서리 조각. 진행 방향(접선)으로 뒤따라 날린다
      weapon.fxAcc += dt;
      if (weapon.fxAcc >= 0.04) {
        weapon.fxAcc -= 0.04;
        for (i = 0; i < n; i++) {
          const ta = LW.swingAng(weapon.swC + i * arm, d, span, u1);
          effects.emit(FX_ID.SHARD_FROST, player.x + Math.cos(ta) * range * 0.9, player.y + Math.sin(ta) * range * 0.9, -Math.sin(ta) * d, Math.cos(ta) * d);
        }
      }
      // 이번 프레임에 날이 지난 각도 범위(조각)에 든 촛불과 적을 친다
      if (!circle2) {
        const cosHalf = Math.cos(sl / 2 + 0.05);
        for (i = 0; i < n; i++) {
          const ma = LW.swingAng(weapon.swC + i * arm, d, span, (u0 + u1) / 2);
          weapon.px[i] = Math.cos(ma); weapon.py[i] = Math.sin(ma);
        }
        LW.hitCandlesFan(player.x, player.y, range, weapon.px, weapon.py, n, cosHalf, false);
      }
      const buf = LW.qbuf, items = LW.enemies.items;
      const m = LW.grid.queryRadius(player.x, player.y, range + LW.MAX_ENEMY_R, buf);
      for (let k = 0; k < m; k++) {
        const enemy = items[buf[k]];
        if (!enemy.active) continue;
        const dx = enemy.x - player.x, dy = enemy.y - player.y, rr = range + enemy.r;
        const d2 = dx * dx + dy * dy;
        if (d2 > rr * rr) continue;
        const dd = Math.sqrt(d2), ux = dd > 0.01 ? dx / dd : 0, uy = dd > 0.01 ? dy / dd : 0;
        let inside = false;
        if (dd <= enemy.r) inside = first;               // 몸에 붙은 적은 휘두름 시작에 한 번만 맞는다
        else {
          const ea = Math.atan2(dy, dx);
          for (i = 0; i < n && !inside; i++) {
            const a0 = LW.swingAng(weapon.swC + i * arm, d, span, u0);
            const rel = wrapPi(ea - a0) * d;
            if (rel >= (first ? -0.0001 : 0) && (last ? rel <= sl + 0.0001 : rel < sl)) inside = true;
          }
        }
        if (!inside) continue;
        LW.dealDamage(enemy, dmg, weapon.slot, ux, uy, base.kb);
        if (row.freeze && !enemy.boss && enemy.active) enemy.freezeT = row.freeze * (enemy.elite ? 0.5 : 1);
      }
      if (last) weapon.swOn = false;
    }
  };

  // W5 번개 종: 시야 안의 서로 다른 적을 무작위로 골라 낙뢰
  BEHAVIORS.bell = {
    update: function (weapon, dt) {
      const row = LW.weaponLevel(weapon), stats = LW.player.stats, player = LW.player, view = LW.view;
      weapon.cdLeft -= dt;
      if (weapon.cdLeft > 0) return;
      weapon.cdLeft += cdOf(row);
      const items = LW.enemies.items, n = LW.enemies.count;
      let c = 0, i;
      const hw = view.w / 2, hh = view.h / 2;
      for (i = 0; i < n; i++) {
        const enemy = items[i];
        if (!enemy.active) continue;
        const dx = enemy.x - player.x, dy = enemy.y - player.y;
        if (dx < hw && dx > -hw && dy < hh && dy > -hh) cand[c++] = i;
      }
      // 앞선 낙뢰가 후보를 죽였다면 그 후보는 건너뛰고 남은 후보에서 계속 뽑는다(낙뢰 수 유지)
      const strikes = Math.min(c, row.n + stats.amount);
      let done = 0;
      const r = row.r * stats.area, dmg = row.dmg * stats.might, kb = weapon.def.base.kb;
      for (i = 0; i < c && done < strikes; i++) {
        const j = i + ((LW.rand() * (c - i)) | 0);
        const t = cand[i]; cand[i] = cand[j]; cand[j] = t;
        const tg = items[cand[i]];
        if (!tg.active) continue;
        done++;
        const x = tg.x, y = tg.y;
        // 낙뢰 이펙트를 먼저 낸다(처치 이펙트가 프레임당 한도를 다 쓰기 전에)
        effects.emit(FX_ID.GLOW_STRIKE, x, y, 0, 0);
        effects.ring(x, y, 10, 60, 0.2, 0);
        effects.emit(FX_ID.SPARK_BOLT, x, y, 0, 0);
        if (row.chain && (LW.game.time - lastBellShake >= 0.3 || LW.game.time < lastBellShake)) { effects.shake(1.5, 0.2); lastBellShake = LW.game.time; }
        LW.damageCircle(x, y, r, dmg, weapon.slot, kb);
        LW.areas.add(LW.AREA.BOLT, weapon.slot, x, y, r, 0, 0.25);
        if (row.chain) chain(weapon, row, x, y, r, dmg);
      }
    }
  };

  // 폭풍 종탑: 맞은 지점에서 chainR 안의 가장 가까운 적 chain마리에게 연쇄
  function chain(weapon, row, x, y, r, dmg) {
    const buf = LW.qbuf, items = LW.enemies.items;
    const m = LW.grid.queryRadius(x, y, row.chainR, buf);
    let b1 = -1, b2 = -1, d1 = 1e12, d2v = 1e12;
    for (let k = 0; k < m; k++) {
      const enemy = items[buf[k]];
      if (!enemy.active) continue;
      const dx = enemy.x - x, dy = enemy.y - y, d2 = dx * dx + dy * dy, rr = r + enemy.r;
      if (d2 <= rr * rr) continue;       // 낙뢰에 이미 맞은 적은 제외
      if (d2 < d1) { b2 = b1; d2v = d1; b1 = buf[k]; d1 = d2; }
      else if (d2 < d2v) { b2 = buf[k]; d2v = d2; }
    }
    for (let i = 0; i < row.chain && i < 2; i++) {
      const pi = i === 0 ? b1 : b2;
      if (pi < 0) continue;
      const t = items[pi];
      if (!t.active) continue;
      const a = LW.areas.add(LW.AREA.CHAIN, weapon.slot, t.x, t.y, 0, 0, 0.2);
      if (a) { a.sx = x; a.sy = y; }
      LW.dealDamage(t, dmg * row.chainMul, weapon.slot, 0, 0, 0);
    }
  }

  // W6 가시 원반: 무작위 방향으로 던진다
  BEHAVIORS.disc = {
    update: function (weapon, dt) {
      const row = LW.weaponLevel(weapon), stats = LW.player.stats, player = LW.player, base = weapon.def.base;
      weapon.cdLeft -= dt;
      if (weapon.cdLeft > 0) return;
      weapon.cdLeft += cdOf(row);
      const n = row.n + stats.amount;
      for (let i = 0; i < n; i++) {
        const a = LW.rand() * TAU;
        LW.projectiles.fireDisc(weapon.slot, player.x, player.y, Math.cos(a), Math.sin(a), row.speed * stats.projSpeed,
          (row.r || base.r) * stats.area, row.dmg * stats.might, row.dur * stats.duration, base.kb, base.hitGap, row.turn || 0);
      }
    }
  };

  // W7 독안개 병: 300 단위 안의 무작위 적 위치로 던진다. 없으면 무작위 지점
  BEHAVIORS.flask = {
    update: function (weapon, dt) {
      const row = LW.weaponLevel(weapon), stats = LW.player.stats, player = LW.player, base = weapon.def.base;
      weapon.cdLeft -= dt;
      if (weapon.cdLeft > 0) return;
      weapon.cdLeft += cdOf(row);
      const items = LW.enemies.items, en = LW.enemies.count, R2 = base.range * base.range;
      const n = row.n + stats.amount;
      for (let i = 0; i < n; i++) {
        let cnt = 0, k, enemy, tx, ty;
        for (k = 0; k < en; k++) {
          enemy = items[k];
          if (!enemy.active) continue;
          const dx = enemy.x - player.x, dy = enemy.y - player.y;
          if (dx * dx + dy * dy <= R2) cnt++;
        }
        if (cnt > 0) {
          let pick = (LW.rand() * cnt) | 0;
          for (k = 0; k < en; k++) {
            enemy = items[k];
            if (!enemy.active) continue;
            const ex = enemy.x - player.x, ey = enemy.y - player.y;
            if (ex * ex + ey * ey > R2) continue;
            if (pick-- === 0) { tx = enemy.x; ty = enemy.y; break; }
          }
        } else {
          const ang = LW.rand() * TAU, dd = Math.sqrt(LW.rand()) * base.range;
          tx = player.x + Math.cos(ang) * dd; ty = player.y + Math.sin(ang) * dd;
        }
        const a = LW.areas.add(LW.AREA.FLASK, weapon.slot, tx, ty, row.r * stats.area, row.dmg * stats.might, base.fly);
        if (a) { a.sx = player.x; a.sy = player.y; a.extra = row.dur * stats.duration; a.flag = row.pull ? 1 : 0; }
      }
    }
  };

  // W8 터지는 씨앗: 플레이어 위치에 떨군다. 2개 이상이면 반경 60 안에 흩뿌린다.
  BEHAVIORS.seed = {
    update: function (weapon, dt) {
      const row = LW.weaponLevel(weapon), stats = LW.player.stats, player = LW.player, base = weapon.def.base;
      weapon.cdLeft -= dt;
      if (weapon.cdLeft > 0) return;
      weapon.cdLeft += cdOf(row);
      const n = row.n + stats.amount;
      for (let i = 0; i < n; i++) {
        let x = player.x, y = player.y;
        if (n > 1) {
          const ang = LW.rand() * TAU, dd = Math.sqrt(LW.rand()) * base.scatter;
          x += Math.cos(ang) * dd; y += Math.sin(ang) * dd;
        }
        const a = LW.areas.add(LW.AREA.SEED, weapon.slot, x, y, row.r * stats.area, row.dmg * stats.might, base.life);
        if (a) {
          a.extra = base.kb;
          a.tick = row.mini || 0; a.sx = row.miniR || 0; a.sy = row.miniMul || 0;
        }
      }
    }
  };

  LW.weapons = {
    update: function (dt) {
      const list = LW.game.weapons;
      for (let i = 0; i < list.length; i++) {
        const weapon = list[i];
        if (weapon.hitFxTier !== (weapon.evolved ? 2 : 1)) setHitFx(weapon);
        BEHAVIORS[weapon.def.behavior].update(weapon, dt);
      }
    }
  };

  // 공통 피해 함수
  LW.dealDamage = function (enemy, amount, slot, kx, ky, kb) {
    const run = LW.game;
    enemy.hp -= amount;
    enemy.flashT = 0.08;
    run.dmgBySlot[slot] += amount;
    LW.effects.dmgNum(enemy.x, enemy.y - enemy.r, amount);
    // 명중 이펙트: 슬롯별 프리셋을 스텝당 한도(화질 단계) 안에서 낸다. 연출 난수만 쓴다.
    const hp1 = hitFx[slot];
    if (hp1 !== 0) {
      if (hitTime !== run.time) { hitTime = run.time; hitSp = 0; }
      if (hitSp < LW.quality.sparkCap) {
        hitSp++;
        const sg = hitSgn[slot], hx = kx * sg, hy = ky * sg;
        effects.emit(hp1, enemy.x, enemy.y, hx, hy);
        if (hitFx2[slot] !== 0) effects.emit(hitFx2[slot], enemy.x, enemy.y, hx, hy);
      }
    }
    if (!enemy.boss) {
      const k = kb * (1 - enemy.kbRes);
      enemy.kbX += kx * k; enemy.kbY += ky * k;
    }
    LW.audio.hit();
    if (enemy.hp <= 0 && enemy.active) LW.killEnemy(enemy);
  };

  // 풀에서의 제거는 enemies.compact()가 한 번에 한다(질의 결과의 인덱스를 지키기 위해)
  // 주의: dealDamage와 killEnemy 안에서는 LW.qbuf를 쓰는 질의(queryRadius, nearest)를 부르지 않는다.
  // 호출한 쪽이 qbuf를 순회 중이라 덮어써진다. 포자 폭발은 예고 장판으로 미뤄서 처리한다.
  LW.killEnemy = function (enemy) {
    const run = LW.game;
    enemy.active = false;
    run.kills++;
    const rn = run.runStat, mi = (run.time / 60) | 0;       // 계정 제출용 분별 처치, 엘리트, 보스 수
    rn.kpm[mi > 14 ? 14 : mi]++;
    if (enemy.elite) rn.elites++;
    if (enemy.boss) rn.bosses++;
    LW.codex.markKill(enemy.def.id, enemy.boss);       // 도감: 종류별 처치(난수와 판 상태를 건드리지 않는다)
    LW.spawnGem(enemy.x, enemy.y, enemy.xp);
    // 불을 든 도둑이 처치되면 훔쳐 간 만큼의 불꽃이 떨어진다(DESIGN-130-LANTERN.md 3.3)
    if (enemy.def.ai === 'thief') {
      run.lanternStats.thiefKilled++;
      if (enemy.carry > 0) { LW.dropFlame(enemy.x, enemy.y, enemy.carry, enemy.carryFrom); enemy.carry = 0; }
    }
    // 기름: 일반 적 0.3%, 엘리트는 상자와 함께 50%(재주 "넉넉한 상자"는 65%)
    if (enemy.elite) { LW.dropChest(enemy.x, enemy.y, false); if (LW.rand() < LW.meta.snap.eliteOil) LW.dropOil(enemy.x + 16, enemy.y, true); }
    else if (!enemy.boss && LW.rand() < LW.POLICY.OIL_DROP_CHANCE) LW.dropOil(enemy.x, enemy.y, false);
    if (enemy.boss) {
      LW.dropChest(enemy.x, enemy.y, true); run.bossKilled = (run.bossKilled || 0) + 1;
      if (enemy.def.id === 'last') run.lastBossKilled = true;
    }
    // 부푼 포자: 0.6초 예고 뒤 반경 55 폭발(플레이어 피해 14). 질의 없이 장판으로 미룬다
    if (enemy.def.id === 'spore') {
      const blast = LW.POLICY.SPORE_BLAST;
      LW.areas.add(LW.AREA.TELE, 0, enemy.x, enemy.y, blast.r, blast.dmg, blast.warn);
    }
    const pieces = LW.POLICY.KILL_BURST_PIECES, n = pieces[Math.min(LW.quality.level, pieces.length - 1)];     // 화질 단계가 늘어도 마지막 값을 쓴다
    LW.effects.burst(enemy.x, enemy.y, n, 2);
    // 처치 이펙트(F.4): 보스, 엘리트, 일반 적
    const ex = enemy.x, ey = enemy.y;
    if (enemy.boss) {
      effects.flash(0, 0.5, 0.7);
      effects.ring(ex, ey, 14, 150, 0.5, 0);
      LW.ringLater(0.12, ex, ey, 14, 220, 0.55, 0);
      LW.ringLater(0.24, ex, ey, 14, 300, 0.6, 0);
      effects.emit(FX_ID.SHARD_BOSS20, ex, ey, 0, 0);
      effects.emit(FX_ID.STAR_BOSS20, ex, ey, 0, 0);
      effects.emit(FX_ID.ELITE_FLARE, ex, ey, 0, 0);
      effects.shake(6, 0.5);
    } else if (enemy.elite) {
      effects.ring(ex, ey, 10, 80, 0.38, 0);
      effects.emit(FX_ID.ELITE_SHARD, ex, ey, 0, 0);
      effects.emit(FX_ID.ELITE_FLARE, ex, ey, 0, 0);
      effects.emit(FX_ID.STAR_GOLD, ex, ey, 0, 0);
      effects.shake(2.5, 0.25);
    } else {
      effects.emit(killPreset(enemy.def), ex, ey, 0, 0);
      if (LW.quality.fxLevel === 0) effects.emit(FX_ID.KILL_PUFF, ex, ey, 0, 0);
    }
  };
})();
