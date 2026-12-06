// 보석(경험치)과 맵 아이템 풀(상자, 촛대, 등잔 기름, 자석종, 정화의 빛)
(function () {
  const MIN_DIR_LEN = LW.POLICY.MIN_DIR_LEN;
  let seq = 0;
  const gems = LW.gems = LW.makePool(LW.POOL.gems, function () {
    return { active: false, x: 0, y: 0, value: 0, homing: false, spd: 0, seq: 0, merged: false };
  });
  // 맵 아이템 풀. kind: 0 상자, 1 보스 상자, 2 촛대, 3 등잔 기름, 4 자석종, 5 정화의 빛, 6 불꽃(val 불의 양, src 0 플레이어에게서 훔친 불, 1 봉화에서 훔친 불)
  // life는 남은 수명(초)이다. 0이면 사라지지 않는다(상자, 촛대).
  const pickups = LW.pickups = LW.makePool(LW.POOL.pickups, function () {
    return { active: false, kind: 0, x: 0, y: 0, life: 0, val: 0, src: 0 };
  });
  const PICKUP = LW.PK = { CHEST: 0, BOSS_CHEST: 1, CANDLE: 2, OIL: 3, BELL: 4, LIGHT: 5, FLAME: 6 };
  let starT = -1, starN = 0;       // 이번 스텝에 낸 보석 반짝임 수(스텝마다 새로 센다)
  const CANDLE_MAX = 3, ITEM_LIFE = 30, CANDLE_HIT_R = 10, CANDLE_FAR = 1000;
  let candleT = 40;           // 촛대 간격은 판 시작 때 LW.meta.snap.candleEvery로 정한다(기본 40초)

  // 상자를 떨어뜨린다. 풀이 가득 차면 바로 받는다.
  LW.dropChest = function (x, y, boss) {
    const it = pickups.spawn();
    if (!it) { LW.game.giveChest(boss); return; }
    it.kind = boss ? PICKUP.BOSS_CHEST : PICKUP.CHEST; it.x = x; it.y = y; it.life = 0;
  };

  // 등잔 기름을 떨어뜨린다. force가 true(엘리트)이고 풀이 가득 차면 바로 HP를 회복한다.
  // 일반 적은 풀 끝 4칸을 촛대와 상자 몫으로 남겨 두고, 없으면 그냥 떨어뜨리지 않는다.
  LW.dropOil = function (x, y, force) {
    if (LW.game.mod.noOil) return;      // 오늘의 도전: 마른 등잔(난수는 부르기 전에 이미 썼으므로 흐름이 같다)
    if (!force && pickups.count >= pickups.capacity - 4) return;
    const it = pickups.spawn();
    if (!it) { if (force) LW.player.heal(LW.meta.snap.oilHeal); return; }
    it.kind = PICKUP.OIL; it.x = x; it.y = y; it.life = ITEM_LIFE + LW.relics.snap.itemLife;
  };

  // 불꽃: 불을 든 도둑을 잡으면 그 자리에 떨어진다. 훔쳐 간 만큼 불을 돌려준다. 풀이 가득 차면 바로 돌려준다.
  LW.dropFlame = function (x, y, val, src) {
    const it = pickups.spawn();
    if (!it) { LW.player.heal(val); if (src === 0) LW.game.lanternStats.fireRecovered += val; return; }
    it.kind = PICKUP.FLAME; it.x = x; it.y = y; it.life = LW.LANTERN.flame.life + LW.relics.snap.flameLife; it.val = val; it.src = src;
  };

  pickups.nCandle = 0;     // 지금 있는 촛대 수(투사체마다 풀 전체를 훑지 않으려고 따로 센다)

  // 촛대를 만든다. near가 true면 가까이(자동 검사용), 아니면 플레이어에게서 300~600 떨어진 곳.
  // 동시에 최대 3개다.
  LW.spawnCandle = function (near) {
    if (pickups.nCandle >= CANDLE_MAX) return null;
    const it = pickups.spawn();
    if (!it) return null;
    const player = LW.player, a = LW.rand() * 6.2832;
    const d = near ? 150 + LW.rand() * 100 : 300 + LW.rand() * 300;
    it.kind = PICKUP.CANDLE; it.x = player.x + Math.cos(a) * d; it.y = player.y + Math.sin(a) * d; it.life = 0;
    pickups.nCandle++;
    LW.game.mapStats.candleSpawned++;
    if (pickups.nCandle > LW.game.mapStats.candleMax) LW.game.mapStats.candleMax = pickups.nCandle;
    return it;
  };

  // 촛대가 부서진다: 등잔 기름 60%, 자석종 25%, 정화의 빛 15% 중 하나가 같은 자리에 나온다.
  function breakCandle(it) {
    const r = LW.rand();
    it.kind = r < 0.6 ? PICKUP.OIL : (r < 0.85 ? PICKUP.BELL : PICKUP.LIGHT);
    it.life = ITEM_LIFE + LW.relics.snap.itemLife;
    // 오늘의 도전: 무딘 손은 자석종 자리에 기름, 마른 등잔은 기름 자리에 아무것도 남기지 않는다(다음 갱신에서 사라진다)
    if (it.kind === PICKUP.BELL && LW.game.mod.noMagnetBell) it.kind = PICKUP.OIL;
    if (it.kind === PICKUP.OIL && LW.game.mod.noOil) it.life = 0.001;
    pickups.nCandle--;
    LW.game.mapStats.candleBroken++;
    LW.effects.burst(it.x, it.y, 6, 0);
    LW.effects.emit(LW.FX.ID.SHARD_WAX6, it.x, it.y, 0, 0);
    LW.effects.emit(LW.FX.ID.MOTE_GOLD4, it.x, it.y, 0, 0);
    LW.effects.emit(LW.FX.ID.FLARE_SMALL, it.x, it.y - 8, 0, 0);
    LW.audio.candle();
  }

  // 아군 공격이 촛대에 닿았는지 확인한다(원). 닿으면 1회로 부서진다. LW.qbuf를 쓰지 않아 어디서든 부를 수 있다.
  LW.hitCandles = function (x, y, r) {
    if (pickups.nCandle <= 0) return;
    const items = pickups.items;
    for (let i = pickups.count - 1; i >= 0; i--) {
      const it = items[i];
      if (it.kind !== PICKUP.CANDLE) continue;
      const dx = it.x - x, dy = it.y - y, rr = r + CANDLE_HIT_R;
      if (dx * dx + dy * dy <= rr * rr) breakCandle(it);
    }
  };

  // 부채꼴 또는 원형 베기(서리 낫). ux, uy는 휘두름 방향 단위 벡터 배열, cosHalf는 반각의 코사인
  LW.hitCandlesFan = function (x, y, range, ux, uy, n, cosHalf, circle) {
    if (pickups.nCandle <= 0) return;
    const items = pickups.items;
    for (let i = pickups.count - 1; i >= 0; i--) {
      const it = items[i];
      if (it.kind !== PICKUP.CANDLE) continue;
      const dx = it.x - x, dy = it.y - y, rr = range + CANDLE_HIT_R, d2 = dx * dx + dy * dy;
      if (d2 > rr * rr) continue;
      const d = Math.sqrt(d2), vx = d > MIN_DIR_LEN ? dx / d : 0, vy = d > MIN_DIR_LEN ? dy / d : 0;
      let inside = circle || d <= CANDLE_HIT_R;
      for (let k = 0; k < n && !inside; k++) if (vx * ux[k] + vy * uy[k] >= cosHalf) inside = true;
      if (inside) breakCandle(it);
    }
  };

  // 정화의 빛: 시야 안의 일반 적(엘리트와 보스 제외)을 모두 처치한다
  function purify() {
    const view = LW.view, player = LW.player, items = LW.enemies.items, n = LW.enemies.count, hw = view.w / 2, hh = view.h / 2;
    let c = 0;
    const effects = LW.effects;
    // 이펙트를 먼저 낸다: 플래시(제한기 경유)와 화면 끝까지 번지는 충격파
    effects.flash(0, 0.5, 0.45);
    effects.ring(player.x, player.y, 12, Math.max(view.w, view.h) * 0.62, 0.6, 0);
    for (let i = 0; i < n; i++) {
      const enemy = items[i];
      if (!enemy.active || enemy.elite || enemy.boss) continue;
      const dx = enemy.x - player.x, dy = enemy.y - player.y;
      if (dx < hw && dx > -hw && dy < hh && dy > -hh) {
        effects.emit(LW.FX.ID.MOTE2, enemy.x, enemy.y, 0, 0);       // 사라지는 적마다 빛 알갱이(한도 안에서)
        enemy.hp = 0; LW.killEnemy(enemy); c++;
      }
    }
    return c;
  }

  // 아이템을 받는다
  function take(it) {
    const run = LW.game, ms = run.mapStats;
    switch (it.kind) {
      case PICKUP.OIL:
        LW.player.heal(LW.meta.snap.oilHeal); ms.oil++; run.toast('등잔 기름  불 +' + LW.meta.snap.oilHeal);
        LW.effects.emit(LW.FX.ID.MOTE_RISE, LW.player.x, LW.player.y, 0, 0);
        LW.effects.ring(LW.player.x, LW.player.y, 8, 58, 0.5, LW.FX.SOFT);
        break;
      case PICKUP.BELL:
        gems.attractAll(); ms.bell++; run.toast('자석종  보석이 모여든다');
        LW.effects.ring(LW.player.x, LW.player.y, 10, 300, 0.5, 0);
        LW.effects.emit(LW.FX.ID.STAR_GOLD8, LW.player.x, LW.player.y, 0, 0);
        break;
      case PICKUP.FLAME: {
        const fv = it.val + LW.relics.snap.flameBonus;      // 유물 마른 불쏘시개: 주운 불꽃의 회복량에 더한다
        LW.player.heal(fv); if (it.src === 0) run.lanternStats.fireRecovered += it.val;
        run.toast('불꽃  불 +' + Math.round(fv));
        LW.effects.emit(LW.FX.ID.MOTE_RISE, LW.player.x, LW.player.y, 0, 0);
        LW.effects.ring(LW.player.x, LW.player.y, 8, 50, 0.45, LW.FX.SOFT);
        break;
      }
      case PICKUP.LIGHT: ms.purified += purify(); ms.light++; run.toast('정화의 빛'); break;
    }
    LW.audio.pickup();
  }

  // 보석을 떨어뜨린다. 풀이 가득 차면 가장 오래된 보석에 값을 더하고 빨강으로 표시한다.
  LW.spawnGem = function (x, y, value) {
    const gm = gems.spawn();
    if (!gm) {
      const items = gems.items;
      let oldest = items[0];
      for (let i = 1; i < gems.count; i++) if (items[i].seq < oldest.seq) oldest = items[i];
      oldest.value += value;
      oldest.merged = true;
      return oldest;
    }
    gm.x = x; gm.y = y; gm.value = value; gm.homing = false; gm.spd = 0; gm.seq = ++seq; gm.merged = false;
    return gm;
  };

  // 자석종(S9)에서도 쓴다: 모든 보석이 즉시 날아온다
  gems.attractAll = function () {
    for (let i = 0; i < gems.count; i++) gems.items[i].homing = true;
  };

  gems.update = function (dt) {
    const player = LW.player, run = LW.game, items = gems.items;
    const mag2 = player.magnet * player.magnet, got2 = (player.r + 6) * (player.r + 6);
    for (let i = gems.count - 1; i >= 0; i--) {
      const gm = items[i];
      const dx = player.x - gm.x, dy = player.y - gm.y, d2 = dx * dx + dy * dy;
      if (!gm.homing && d2 <= mag2) { gm.homing = true; gm.spd = 200; }
      if (!gm.homing) continue;
      if (gm.spd < 200) gm.spd = 200;
      if (d2 <= got2) {
        run.addXp(gm.value);
        LW.audio.gem();
        // 먹는 순간: 파란 반짝임(스텝당 6개까지)과 등불 빛 번짐이 잠깐 커진다(값 하나의 감쇠)
        if (starT !== run.time) { starT = run.time; starN = 0; }
        if (starN < 6) { starN++; LW.effects.emit(LW.FX.ID.STAR_BLUE, gm.x, gm.y, 0, 0); }
        player.gemGlow = 1;
        gems.remove(i);
        continue;
      }
      gm.spd += 600 * dt;
      const d = Math.sqrt(d2);
      let step = gm.spd * dt;
      if (step > d) step = d;
      gm.x += dx / d * step; gm.y += dy / d * step;
    }
  };

  gems.reset = function () { gems.clear(); seq = 0; };
  pickups.reset = function () { pickups.clear(); pickups.nCandle = 0; candleT = LW.meta.snap.candleEvery; };
  pickups.update = function (dt) {
    gems.update(dt);
    const player = LW.player, items = pickups.items;
    candleT -= dt;
    if (candleT <= 0) { candleT += LW.meta.snap.candleEvery; LW.spawnCandle(false); }
    for (let i = pickups.count - 1; i >= 0; i--) {
      const it = items[i];
      const dx = player.x - it.x, dy = player.y - it.y, d2 = dx * dx + dy * dy;
      if (it.kind === PICKUP.CANDLE) {
        // 너무 멀어진 촛대는 없애서 새 촛대가 생길 자리를 낸다
        if (d2 > CANDLE_FAR * CANDLE_FAR) { pickups.nCandle--; pickups.remove(i); }
        continue;
      }
      if (it.life > 0) {
        it.life -= dt;
        if (it.life <= 0) { pickups.remove(i); continue; }
      }
      const rr = player.r + (it.kind === PICKUP.BOSS_CHEST ? 18 : (it.kind === PICKUP.CHEST ? 13 : 12));
      if (d2 > rr * rr) continue;
      if (it.kind === PICKUP.CHEST || it.kind === PICKUP.BOSS_CHEST) LW.game.giveChest(it.kind === PICKUP.BOSS_CHEST);
      else take(it);
      pickups.remove(i);
    }
  };
})();
