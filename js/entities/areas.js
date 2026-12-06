// 장판, 폭발, 예고, 번개 연출 풀. 종류마다 갱신이 다르다.
(function () {
  // 종류: 독 장판, 폭발 연출, 낫 휘두름 연출, 낙뢰 연출, 날아가는 항아리, 씨앗, 적 예고 원, 연쇄 번개 선, 심은 등불(미루 스킬)
  // BEACON은 피해와 감속을 주는 판정용 장판이라 연출용 예약 칸(FX_RESERVE)의 목록에 넣지 않는다.
  const AREA = LW.AREA = { POISON: 1, BLAST: 2, SWING: 3, BOLT: 4, FLASK: 5, SEED: 6, TELE: 7, CHAIN: 8, BEACON: 9 };

  function make() {
    return {
      active: false, kind: 0, slot: 0, x: 0, y: 0, r: 0, dmg: 0, life: 0, maxLife: 0, tick: 0, tickT: 0, extra: 0,
      sx: 0, sy: 0, ang: 0, flag: 0
    };
  }
  const pool = LW.areas = LW.makePool(LW.POOL.areas, make);

  // 새 장판. 나머지 필드는 호출한 쪽에서 채운다.
  // 연출용(폭발, 낙뢰, 연쇄, 낫)은 풀 끝 FX_RESERVE칸을 쓰지 않는다. 판정용(독, 항아리, 씨앗, 예고)이 자리를 못 얻는 일을 막는다.
  const FX_RESERVE = 24;
  pool.add = function (kind, slot, x, y, r, dmg, life) {
    const fx = kind === AREA.BLAST || kind === AREA.BOLT || kind === AREA.CHAIN || kind === AREA.SWING;
    const a = pool.spawn(fx ? pool.capacity - FX_RESERVE : undefined);
    if (!a) return null;
    a.kind = kind; a.slot = slot; a.x = x; a.y = y; a.r = r; a.dmg = dmg;
    a.life = a.maxLife = life;
    a.tick = 0; a.tickT = 0; a.extra = 0; a.sx = 0; a.sy = 0; a.ang = 0; a.flag = 0;
    return a;
  };

  // 폭발 연출. theme: 0 주황, 1 연두, 2 빨강
  pool.blast = function (x, y, r, theme) {
    const a = pool.add(AREA.BLAST, 0, x, y, r, 0, 0.25);
    if (a) a.flag = theme;
    return a;
  };

  function explodeSeed(a) {
    const effects = LW.effects, FX_ID = LW.FX.ID;
    // 폭발 이펙트를 먼저 낸다(처치 이펙트가 프레임당 한도를 다 쓰기 전에)
    effects.emit(FX_ID.FLARE_SEED, a.x, a.y, 0, 0);
    effects.ring(a.x, a.y, a.r * 0.2, a.r * 1.1, 0.3, 0);
    effects.emit(FX_ID.PETAL_LEAF6, a.x, a.y, 0, 0);
    effects.emit(FX_ID.PETAL_FIRE4, a.x, a.y, 0, 0);
    effects.emit(FX_ID.PUFF_ASH2, a.x, a.y, 0, 0);
    if (a.tick > 0) effects.emit(FX_ID.GLOW_BIG, a.x, a.y, 0, 0);       // 불꽃 정원의 큰 폭발
    effects.shake(2, 0.2);
    LW.damageCircle(a.x, a.y, a.r, a.dmg, a.slot, a.extra);
    pool.blast(a.x, a.y, a.r, 1);
    LW.effects.burst(a.x, a.y, 4, 1);
    // 불꽃 정원: 폭발마다 주변 3곳에 작은 폭발(tick 개수, sx 반경, sy 피해 배율)
    for (let i = 0; i < a.tick; i++) {
      const ang = LW.rand() * 6.2832, d = a.r * (0.5 + LW.rand() * 0.6);
      const mx = a.x + Math.cos(ang) * d, my = a.y + Math.sin(ang) * d;
      effects.emit(FX_ID.PETAL_LEAF4, mx, my, 0, 0);               // 작은 폭발마다 꽃잎(흔들림 없음)
      LW.damageCircle(mx, my, a.sx, a.dmg * a.sy, a.slot, a.extra * 0.5);
      pool.blast(mx, my, a.sx, 1);
    }
  }

  // 독 장판 안의 적을 중심으로 끌어당긴다(삼키는 늪). 보스는 제외
  function pull(a, dt) {
    const buf = LW.qbuf, items = LW.enemies.items;
    const m = LW.grid.queryRadius(a.x, a.y, a.r, buf);
    const step = 60 * dt;
    for (let k = 0; k < m; k++) {
      const enemy = items[buf[k]];
      if (!enemy.active || enemy.boss) continue;
      const dx = a.x - enemy.x, dy = a.y - enemy.y, d = Math.sqrt(dx * dx + dy * dy);
      if (d < 0.5) continue;
      const s = step < d ? step : d;
      enemy.x += dx / d * s; enemy.y += dy / d * s;
    }
  }

  function tickFlask(a) {
    const effects = LW.effects, FX_ID = LW.FX.ID;
    // 날아가는 동안 늪 보라 알갱이를 2스텝에 1개 흘린다(tickT는 이 종류에서 그리기 전용 카운터)
    a.tickT += 1;
    if (a.tickT >= 2 && a.life > 0) {
      a.tickT = 0;
      const fp = 1 - a.life / a.maxLife;
      effects.emit(FX_ID.MOTE_FLASK, a.sx + (a.x - a.sx) * fp, a.sy + (a.y - a.sy) * fp - Math.sin(fp * Math.PI) * 50, 0, 0);
    }
  }

  function tickPoison(a, dt) {
    const effects = LW.effects, FX_ID = LW.FX.ID;
    a.tickT -= dt;
    if (a.tickT <= 0 && a.life > 0) {
      a.tickT += 0.5;
      LW.damageCircle(a.x, a.y, a.r, a.dmg, a.slot, 0);
    }
    if (a.flag === 1 && a.life > 0) pull(a, dt);
    // 웅덩이에서 오르는 알갱이 초당 3개, 삼키는 늪은 가장자리에서 중심으로 도는 알갱이 초당 6개(sx는 그리기 전용 카운터)
    if (a.life > 0) {
      a.sx += dt * (a.flag === 1 ? 6 : 3);
      if (a.sx >= 1) {
        a.sx -= 1;
        const pa = LW.fxRand() * 6.2832;
        if (a.flag === 1) {
          const ta = pa + 3.1416 - 0.5;
          effects.emit(FX_ID.MOTE_SWAMP_IN, a.x + Math.cos(pa) * a.r, a.y + Math.sin(pa) * a.r, Math.cos(ta), Math.sin(ta));
        } else {
          const pr = a.r * 0.8 * Math.sqrt(LW.fxRand());
          effects.emit(FX_ID.MOTE_POOL, a.x + Math.cos(pa) * pr, a.y + Math.sin(pa) * pr, 0, 0);
        }
      }
    }
  }

  function tickBeacon(a, dt) {
    const effects = LW.effects, FX_ID = LW.FX.ID;
    // 심은 등불: tick(초)마다 반경 안 적에게 피해와 감속(tick은 간격, extra는 감속 비율). 첫 틱은 심자마자 나간다.
    a.tickT -= dt;
    if (a.tickT <= 0 && a.life > 0) {
      a.tickT += a.tick;
      LW.skill.beaconTick(a);
    }
    // 지속 중 위로 오르는 알갱이 초당 6개(sx는 이 종류에서 그리기 전용 카운터)
    if (a.life > 0) {
      a.sx += dt * 6;
      if (a.sx >= 1) {
        a.sx -= 1;
        const ba = LW.fxRand() * 6.2832, br = a.r * 0.9 * Math.sqrt(LW.fxRand());
        effects.emit(FX_ID.MOTE_BEACON, a.x + Math.cos(ba) * br, a.y + Math.sin(ba) * br, 0, 0);
      }
    }
  }

  function tickSeed(a, dt) {
    a.tickT += dt;
    if (a.life > 0 && a.tickT >= 0.5 && LW.enemyNear(a.x, a.y, 24)) a.life = 0;
  }

  // 수명이 다한 장판의 마무리(종류별 이펙트와 후속 장판)
  function finishArea(a) {
    const effects = LW.effects, FX_ID = LW.FX.ID, player = LW.player;
    if (a.kind === AREA.FLASK) {
      // 깨질 때: 충격파, 물방울 8개(중력), 늪 안개 2덩이
      effects.ring(a.x, a.y, 6, a.r * 0.9, 0.3, 2);
      effects.emit(FX_ID.FLASK_DROP, a.x, a.y, 0, 0);
      effects.emit(FX_ID.PUFF_MIRE, a.x, a.y, 0, 0);
      const p = pool.add(AREA.POISON, a.slot, a.x, a.y, a.r, a.dmg, a.extra);
      if (p) { p.flag = a.flag; p.tickT = 0.1; }
    } else if (a.kind === AREA.BEACON) {
      effects.emit(FX_ID.PUFF_BEACON, a.x, a.y, 0, 0);               // 등불이 꺼질 때 연기 한 덩이
    } else if (a.kind === AREA.SEED) {
      explodeSeed(a);
    } else if (a.kind === AREA.TELE) {
      // 예고가 끝나면 터진다. 플레이어가 원 안에 있으면 피해
      const dx = player.x - a.x, dy = player.y - a.y, rr = a.r + player.r * 0.5;
      if (dx * dx + dy * dy <= rr * rr && player.invuln <= 0 && !LW.game.god) player.hurt(a.dmg);
      pool.blast(a.x, a.y, a.r, 2);
      // 폭발 연출: 어두운 붉은 충격파, 연기와 바위 조각. 거인 내려찍기(반경 100 이상)는 먼지와 흔들림이 더 크다
      effects.ring(a.x, a.y, a.r * 0.3, a.r * 1.15, 0.35, 3);
      effects.emit(a.r >= 100 ? FX_ID.GLOW_BLAST_BIG : FX_ID.GLOW_BLAST, a.x, a.y, 0, 0);
      effects.emit(FX_ID.PUFF_ASH3, a.x, a.y, 0, 0);
      effects.emit(FX_ID.SHARD_ROCK6, a.x, a.y, 0, 0);
      if (a.r >= 100) { effects.emit(FX_ID.PUFF_DUST6, a.x, a.y, 0, 0); effects.shake(4, 0.3); }
    }
  }

  pool.update = function (dt) {
    const items = pool.items;
    for (let i = pool.count - 1; i >= 0; i--) {
      const a = items[i];
      a.life -= dt;
      switch (a.kind) {
        case AREA.FLASK: tickFlask(a); break;
        case AREA.POISON: tickPoison(a, dt); break;
        case AREA.BEACON: tickBeacon(a, dt); break;
        case AREA.SEED: tickSeed(a, dt); break;
      }
      if (a.life > 0) continue;
      finishArea(a);
      pool.remove(i);
    }
  };

  pool.reset = function () { pool.clear(); };
})();
