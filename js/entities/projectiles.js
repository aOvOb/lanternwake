// 아군 투사체 풀. kind 0: 화살류(관통 수만큼 맞히고 사라짐), kind 1: 가시 원반(튕김, 재타격 간격)
(function () {
  const MIN_DIR_LEN = LW.POLICY.MIN_DIR_LEN;

  function make() {
    return {
      active: false, kind: 0, slot: 0, x: 0, y: 0, vx: 0, vy: 0, dx: 0, dy: 0, r: 5,
      dmg: 0, pierce: 1, life: 0, hitIds: new Int32Array(16), hitN: 0, extra: 0,
      hitGap: 0, turn: 0, speed: 0, maxLife: 0, hitT: new Float32Array(16)
    };
  }
  const pool = LW.projectiles = LW.makePool(LW.POOL.projectiles, make);

  // 방향 (dx, dy)는 단위 벡터. extra에는 넉백 값을 넣는다.
  pool.fire = function (slot, x, y, dx, dy, speed, r, dmg, pierce, life, kb) {
    const p = pool.spawn();
    if (!p) return null;
    p.kind = 0; p.slot = slot; p.x = x; p.y = y;
    p.dx = dx; p.dy = dy; p.vx = dx * speed; p.vy = dy * speed; p.speed = speed;
    p.r = r; p.dmg = dmg; p.pierce = pierce; p.life = life; p.maxLife = life;
    p.hitN = 0; p.extra = kb; p.hitGap = 0; p.turn = 0;
    return p;
  };

  // 가시 원반: 관통 무한, 같은 적은 hitGap초에 한 번만 맞는다. turn은 초당 회전각(칼날 폭풍)
  pool.fireDisc = function (slot, x, y, dx, dy, speed, r, dmg, life, kb, hitGap, turn) {
    const p = pool.fire(slot, x, y, dx, dy, speed, r, dmg, 1, life, kb);
    if (!p) return null;
    p.kind = 1; p.hitGap = hitGap; p.turn = turn;
    return p;
  };

  // 원반 방향을 가장 가까운 적 쪽으로 turn 만큼 튼다
  function steer(p, dt) {
    const idx = LW.grid.nearest(p.x, p.y);
    if (idx < 0) return;
    const enemy = LW.enemies.items[idx];
    let tx = enemy.x - p.x, ty = enemy.y - p.y;
    const d = Math.sqrt(tx * tx + ty * ty);
    if (d < MIN_DIR_LEN) return;
    tx /= d; ty /= d;
    const cross = p.dx * ty - p.dy * tx, dot = p.dx * tx + p.dy * ty;
    let ang = Math.atan2(cross, dot);
    const maxA = p.turn * dt;
    if (ang > maxA) ang = maxA; else if (ang < -maxA) ang = -maxA;
    const c = Math.cos(ang), s = Math.sin(ang);
    const nx = p.dx * c - p.dy * s, ny = p.dx * s + p.dy * c;
    p.dx = nx; p.dy = ny; p.vx = nx * p.speed; p.vy = ny * p.speed;
  }

  pool.update = function (dt) {
    const items = pool.items, grid = LW.grid, buf = LW.qbuf, enemies = LW.enemies.items;
    const maxR = LW.MAX_ENEMY_R, time = LW.game.time, view = LW.view, cam = LW.render.cam;
    for (let i = pool.count - 1; i >= 0; i--) {
      const p = items[i];
      if (p.kind === 1) {
        if (p.turn > 0) steer(p, dt);
        // 시야 가장자리에서 튕긴다
        const lx = cam.x - view.w / 2 + p.r, rx = cam.x + view.w / 2 - p.r;
        const ty2 = cam.y - view.h / 2 + p.r, by = cam.y + view.h / 2 - p.r;
        if (p.x < lx && p.vx < 0 || p.x > rx && p.vx > 0) { p.vx = -p.vx; p.dx = -p.dx; }
        if (p.y < ty2 && p.vy < 0 || p.y > by && p.vy > 0) { p.vy = -p.vy; p.dy = -p.dy; }
      }
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) { pool.remove(i); continue; }
      LW.hitCandles(p.x, p.y, p.r);

      const m = grid.queryRadius(p.x, p.y, p.r + maxR, buf);
      for (let k = 0; k < m; k++) {
        const enemy = enemies[buf[k]];
        if (!enemy.active) continue;
        const dx = enemy.x - p.x, dy = enemy.y - p.y, rr = p.r + enemy.r;
        if (dx * dx + dy * dy > rr * rr) continue;
        if (p.kind === 1) {
          // 원반마다 자기 재타격 쿨다운을 가진다(hitIds와 hitT가 짝). 같은 무기의 다른 원반은 막지 않는다.
          let hi = -1, free = -1, oldest = 0, hh;
          for (hh = 0; hh < p.hitN; hh++) {
            if (p.hitIds[hh] === enemy.uid) { hi = hh; break; }
            if (free < 0 && p.hitT[hh] <= time) free = hh;
            if (p.hitT[hh] < p.hitT[oldest]) oldest = hh;
          }
          if (hi >= 0) {
            if (p.hitT[hi] > time) continue;
          } else if (free >= 0) hi = free;
          else if (p.hitN < 16) hi = p.hitN++;
          else hi = oldest;               // 16칸이 모두 쿨다운 중이면 가장 먼저 풀릴 칸을 덮어쓴다
          p.hitIds[hi] = enemy.uid;
          p.hitT[hi] = time + p.hitGap;
          LW.dealDamage(enemy, p.dmg, p.slot, p.dx, p.dy, p.extra);
          continue;
        }
        let seen = false;
        for (let h = 0; h < p.hitN; h++) if (p.hitIds[h] === enemy.uid) { seen = true; break; }
        if (seen) continue;
        if (p.hitN < 16) p.hitIds[p.hitN++] = enemy.uid;
        LW.dealDamage(enemy, p.dmg, p.slot, p.dx, p.dy, p.extra);
        if (--p.pierce <= 0) { pool.remove(i); break; }
      }
    }
  };

  pool.reset = function () { pool.clear(); };
})();
