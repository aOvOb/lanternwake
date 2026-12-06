// 적 풀과 갱신(AI, 넉백, 밀어내기, 재배치)
(function () {
  const MIN_DIR_LEN = LW.POLICY.MIN_DIR_LEN;
  let uidSeq = 0;

  function make() {
    return {
      active: false, uid: 0, def: null, x: 0, y: 0, vx: 0, vy: 0, r: 8,
      hp: 1, maxHp: 1, speed: 0, dmg: 0, xp: 0, elite: false, boss: false, special: false,
      summoned: false, kbRes: 0, kbX: 0, kbY: 0, slowT: 0, slowMul: 1, freezeT: 0, flashT: 0, skillCd: 0,
      aiState: 0, aiT: 0, aiT2: 0, ax: 0, ay: 0, hitCd: new Float32Array(6),
      carry: 0, carryFrom: 0, targetBrazier: -1       // 심지 도둑: 훔쳐 든 불의 양, 어디서 훔쳤나(0 플레이어, 1 봉화), 노리는 봉화 칸(-1이면 플레이어)
    };
  }
  const pool = LW.enemies = LW.makePool(LW.POOL.enemies, make);

  const TAU = Math.PI * 2;

  // 추적: 플레이어 쪽으로 속도 sp
  function chase(enemy, dx, dy, d, sp) {
    if (d > MIN_DIR_LEN) { enemy.vx = dx / d * sp; enemy.vy = dy / d * sp; }
  }

  // 돌진 상태 기계(멧돼지, 마지막 그림자). 0 대기와 추적, 1 예고선, 2 돌진.
  // 대기 시간이 끝났고 거리 조건이 맞으면 예고를 시작한다. 방향은 예고 시작 때 고정한다.
  function charge(enemy, dt, dx, dy, d, sp, cycle, range, warn, dashT, dashSp) {
    if (enemy.aiState === 0) {
      chase(enemy, dx, dy, d, sp);
      enemy.aiT -= dt;
      if (enemy.aiT <= 0 && d <= range && d > MIN_DIR_LEN) {
        enemy.aiState = 1; enemy.aiT = warn; enemy.ax = dx / d; enemy.ay = dy / d;
      }
    } else if (enemy.aiState === 1) {
      enemy.vx = 0; enemy.vy = 0;
      enemy.aiT -= dt;
      if (enemy.aiT <= 0) { enemy.aiState = 2; enemy.aiT = dashT; }
    } else {
      enemy.vx = enemy.ax * dashSp; enemy.vy = enemy.ay * dashSp;
      enemy.aiT -= dt;
      if (enemy.aiT <= 0) { enemy.aiState = 0; enemy.aiT = cycle; }
    }
  }

  // 심지 도둑. 0 노림: 목표(켜진 봉화 또는 플레이어)를 쫓는다. 플레이어에게 닿아 피해를 입히는 것은 collision.js가 처리한다.
  // 봉화에 닿으면 봉화의 불을 가져가 1 달아남으로 넘어간다. 1 달아남: 플레이어 반대쪽으로 fleeMul배 속도로 fleeTime초.
  // 시간이 다하거나 화면에서 멀어지면 처치 처리 없이 사라지고 든 불은 잃는다. 달아나는 동안은 접촉 피해가 없다(dmg 0).
  function thief(enemy, dt, dx, dy, d, sp, ux, uy) {
    const T = LW.LANTERN.thief;
    if (enemy.aiState === 1) {
      enemy.vx = -ux * sp * T.fleeMul; enemy.vy = -uy * sp * T.fleeMul;
      enemy.aiT -= dt;
      const view = LW.view, far = Math.max(view.w, view.h) / 2 + 400;
      if (enemy.aiT <= 0 || d > far) { enemy.active = false; LW.game.lanternStats.thiefEscaped++; }
      return;
    }
    let tb = enemy.targetBrazier >= 0 ? LW.braziers.items[enemy.targetBrazier] : null;
    if (tb && (!tb.on || !tb.lit || tb.fire <= 0)) { tb = null; enemy.targetBrazier = -1; }      // 봉화가 꺼졌다: 플레이어로 바꾼다
    if (tb) {
      const bx = tb.x - enemy.x, by = tb.y - enemy.y, bd = Math.sqrt(bx * bx + by * by);
      chase(enemy, bx, by, bd, sp);
      tb.hunted = 0.3;
      if (bd <= enemy.r + LW.LANTERN.brazier.r) {
        enemy.carry = LW.braziers.steal(tb, T.brazierSteal); enemy.carryFrom = 1;
        enemy.aiState = 1; enemy.aiT = T.fleeTime; enemy.dmg = 0;
        if (LW.relics.snap.thiefHold > 0) enemy.freezeT = LW.relics.snap.thiefHold;     // 유물 도둑 방울
      }
    } else {
      chase(enemy, dx, dy, d, sp);
      // 플레이어를 못 따라잡아 멀어지면 다른 적처럼 앞쪽 테두리로 옮긴다(noReloc은 달아나는 도둑이 사라지게 하려는 표시다)
      const v2 = LW.view, far2 = Math.max(v2.w, v2.h) / 2 + 400;
      if (d > far2) LW.spawner.relocate(enemy);
    }
  }

  // 적 종류별 행동. enemy.vx, enemy.vy를 정한다.
  function ai(enemy, dt, dx, dy, d) {
    const sp = enemy.speed * enemy.slowMul, ux = d > MIN_DIR_LEN ? dx / d : 0, uy = d > MIN_DIR_LEN ? dy / d : 0;
    let k;
    switch (enemy.def.ai) {
      case 'flutter': {
        // 진행 방향의 수직으로 3Hz로 흔들며 추적(가로 속도 진폭 120)
        const sw = Math.sin(LW.game.time * TAU * 3 + enemy.uid) * 120;
        enemy.vx = ux * sp - uy * sw; enemy.vy = uy * sp + ux * sw;
        break;
      }
      case 'shoot':
        // 160~220 거리를 유지하고, 2.8초마다 탄 발사
        if (d > 220) { enemy.vx = ux * sp; enemy.vy = uy * sp; }
        else if (d < 160) { enemy.vx = -ux * sp; enemy.vy = -uy * sp; }
        else { enemy.vx = 0; enemy.vy = 0; }
        enemy.aiT -= dt;
        if (enemy.aiT <= 0) {
          if (d < 320) { LW.ebullets.fire(enemy.x, enemy.y, ux, uy, 170, 5, 9, 4); enemy.aiT += 2.8; }
          else enemy.aiT = 0.2;
        }
        break;
      case 'charge':
        // 4초마다, 거리 350 이하면 0.5초 예고선 뒤 340/s로 0.6초 돌진
        charge(enemy, dt, dx, dy, d, sp, 4, 350, 0.5, 0.6, 340);
        break;
      case 'fly':
        // 직선 비행(방향은 ax, ay). 수명이 다하면 처치 처리 없이 사라진다
        enemy.vx = enemy.ax * enemy.speed; enemy.vy = enemy.ay * enemy.speed;
        enemy.aiT -= dt;
        if (enemy.aiT <= 0) enemy.active = false;
        break;
      case 'colossus':
        chase(enemy, dx, dy, d, sp);
        enemy.aiT -= dt;
        if (enemy.aiT <= 0) {
          enemy.aiT += 4;
          LW.areas.add(LW.AREA.TELE, 0, LW.player.x, LW.player.y, 110, 25, 0.8);
        }
        break;
      case 'queen':
        chase(enemy, dx, dy, d, sp);
        enemy.aiT -= dt;
        if (enemy.aiT <= 0) {
          enemy.aiT += 5;
          LW.ebullets.ring(enemy.x, enemy.y, 12, LW.rand() * TAU, 140, 6, 12, 6);
        }
        enemy.aiT2 -= dt;
        if (enemy.aiT2 <= 0) {
          enemy.aiT2 += 8;
          // 살아 있는 소환 나방이 상한(24)이면 더 부르지 않는다
          let alive = 0;
          const list = LW.enemies.items, cnt = LW.enemies.count;
          for (k = 0; k < cnt; k++) if (list[k].active && list[k].summoned) alive++;
          for (k = 0; k < 8 && alive < LW.SUMMON_CAP; k++, alive++) {
            const a = k * TAU / 8, m = LW.enemies.spawnEnemy('moth', enemy.x + Math.cos(a) * 50, enemy.y + Math.sin(a) * 50, LW.game.time / 60);
            if (m) { m.special = true; m.summoned = true; }
          }
        }
        break;
      case 'last':
        // 5초마다 0.6초 예고선 뒤 400/s로 0.5초 돌진, 4초마다 16방향 탄
        charge(enemy, dt, dx, dy, d, sp, 5, 99999, 0.6, 0.5, 400);
        enemy.aiT2 -= dt;
        if (enemy.aiT2 <= 0) {
          enemy.aiT2 += 4;
          LW.ebullets.ring(enemy.x, enemy.y, 16, LW.rand() * TAU, 150, 6, 14, 6);
        }
        break;
      case 'thief':
        thief(enemy, dt, dx, dy, d, sp, ux, uy);
        break;
      default:
        chase(enemy, dx, dy, d, sp);
    }
  }

  // minutes: 경과 분. 시간 보정은 스폰할 때 한 번만 적용한다
  // 보스가 아닌 적은 풀 끝 BOSS_RESERVE칸을 쓰지 않는다. 보스 칸이 찰 일이 없게 하기 위해서다.
  pool.spawnEnemy = function (defId, x, y, minutes, isBoss) {
    const enemy = pool.spawn(isBoss ? undefined : pool.capacity - LW.BOSS_RESERVE);
    if (!enemy) return null;
    enemy.summoned = false;
    const d = LW.ENEMIES[defId];
    enemy.def = d; enemy.uid = ++uidSeq;
    enemy.x = x; enemy.y = y; enemy.vx = 0; enemy.vy = 0; enemy.r = d.r;
    enemy.maxHp = d.hp * (1 + LW.PACE.hpPerMin * minutes);
    if (LW.game.hpMul !== 1) enemy.maxHp *= LW.game.hpMul;     // 난이도 배율(중간은 건너뛴다)
    enemy.hp = enemy.maxHp;
    enemy.speed = d.speed;
    if (LW.game.spdMul !== 1) enemy.speed *= LW.game.spdMul;
    enemy.dmg = d.dmg * (1 + LW.PACE.dmgPerMin * minutes);
    enemy.xp = d.xp;
    enemy.elite = false; enemy.boss = false; enemy.special = false;
    enemy.kbRes = d.kbRes; enemy.kbX = 0; enemy.kbY = 0;
    enemy.slowT = 0; enemy.slowMul = 1; enemy.freezeT = 0; enemy.flashT = 0; enemy.skillCd = 0;
    enemy.aiState = 0; enemy.aiT = 0; enemy.aiT2 = 0; enemy.ax = 0; enemy.ay = 0;
    enemy.carry = 0; enemy.carryFrom = 0; enemy.targetBrazier = -1;
    // 첫 행동 시점을 흩어 놓는다
    if (d.ai === 'shoot') enemy.aiT = LW.rand() * 2.8;
    else if (d.ai === 'charge') enemy.aiT = 1 + LW.rand() * 3;
    else if (d.ai === 'colossus') enemy.aiT = 2;
    else if (d.ai === 'queen') { enemy.aiT = 3; enemy.aiT2 = 6; }
    else if (d.ai === 'last') { enemy.aiT = 4; enemy.aiT2 = 3; }
    else if (d.ai === 'fly') enemy.aiT = 6;
    const sc = LW.spawner.spawned;
    sc[defId] = (sc[defId] || 0) + 1;
    enemy.hitCd.fill(0);
    return enemy;
  };

  // 엘리트 보정: HP x12, 반경 x1.5, 접촉 피해 x1.5, 속도 x0.9, XP 20, 넉백 저항 0.8. 상한과 무관한 특수 적이다.
  pool.makeElite = function (enemy) {
    enemy.elite = true; enemy.special = true;
    enemy.maxHp *= 12;
    if (LW.game.mod.eliteHp !== 1) enemy.maxHp *= LW.game.mod.eliteHp;     // 오늘의 도전: 사나운 우두머리
    enemy.hp = enemy.maxHp;
    enemy.r *= 1.5; enemy.dmg *= 1.5; enemy.speed *= 0.9;
    enemy.xp = 20; enemy.kbRes = 0.8;
    return enemy;
  };

  // 풀이 가득 찼을 때 보스 자리를 만든다. 일반 적을 먼저, 없으면 보스가 아닌 아무 적을 고른다.
  function freeFarthest() {
    const player = LW.player, items = pool.items, n = pool.count;
    let best = -1, bd = -1, bs = false, i;
    for (i = 0; i < n; i++) {
      const enemy = items[i];
      if (!enemy.active || enemy.boss) continue;
      const dx = enemy.x - player.x, dy = enemy.y - player.y, d2 = dx * dx + dy * dy;
      // 일반 적(special 아님)이 항상 먼저다
      if (best < 0 || (bs && !enemy.special) || (bs === enemy.special && d2 > bd)) { best = i; bd = d2; bs = enemy.special; }
    }
    if (best < 0) return false;
    items[best].active = false;
    pool.compact();
    return true;
  }

  // 보스: 시간 보정 없이 표의 값 그대로. 넉백, 빙결, 끌어당김이 통하지 않고 상한과 무관하다.
  pool.spawnBoss = function (defId, x, y) {
    let enemy = pool.spawnEnemy(defId, x, y, 0, true);
    if (!enemy) {
      // 예약 칸까지 찼다면 플레이어에서 가장 먼 적 하나를 처치 처리 없이 지우고 그 칸을 쓴다
      if (!freeFarthest()) return null;
      enemy = pool.spawnEnemy(defId, x, y, 0, true);
      if (!enemy) return null;
    }
    enemy.boss = true; enemy.special = true; enemy.xp = 100; enemy.kbRes = 1;
    pool.boss = enemy;
    LW.game.bossesSeen.push(defId);
    // 등장 순간 연출: 흔들림 4, 충격파, 그림자 조각 20개(보스 밑 빛 번짐은 render가 그린다)
    LW.effects.shake(4, 0.4);
    LW.effects.ring(enemy.x, enemy.y, 10, 170, 0.55, 3);
    LW.effects.emit(LW.FX.ID.SHARD_SHADOW20, enemy.x, enemy.y, 0, 0);
    LW.effects.emit(LW.FX.ID.GLOW_BOSS, enemy.x, enemy.y, 0, 0);
    LW.effects.emit(LW.FX.ID.PILLAR_MIRE, enemy.x, enemy.y + enemy.r - 64 * 1.6, 0, 0);
    LW.ringLater(0.15, enemy.x, enemy.y, 10, 250, 0.6, 3);
    return enemy;
  };

  pool.update = function (dt) {
    const items = pool.items, n = pool.count, player = LW.player, view = LW.view, grid = LW.grid;
    const KB = LW.KB_SCALE;
    const kbDecay = Math.max(0, 1 - 10 * dt);
    const far = Math.max(view.w, view.h) / 2 + 400, far2 = far * far;
    let i;

    // 1) 이동, 넉백, 타이머. 심지 도둑이 들고 있는 불의 합은 player.stolen(그리기용)에 둔다.
    let stolen = 0;
    for (i = 0; i < n; i++) {
      const enemy = items[i];
      if (!enemy.active) continue;
      if (enemy.flashT > 0) enemy.flashT -= dt;
      if (enemy.slowT > 0) { enemy.slowT -= dt; if (enemy.slowT <= 0) enemy.slowMul = 1; }
      const dx = player.x - enemy.x, dy = player.y - enemy.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (enemy.freezeT > 0) {
        enemy.freezeT -= dt;
        enemy.vx = 0; enemy.vy = 0;
      } else {
        ai(enemy, dt, dx, dy, d);
        if (!enemy.active) continue;      // 까마귀가 수명이 다해 사라졌다
      }
      if (enemy.carry > 0) stolen += enemy.carry;
      enemy.x += (enemy.vx + enemy.kbX * KB) * dt;
      enemy.y += (enemy.vy + enemy.kbY * KB) * dt;
      enemy.kbX *= kbDecay; enemy.kbY *= kbDecay;
    }

    player.stolen = stolen;

    // 2) 밀어내기: 시야 안의 적만, 이웃 최대 8
    const left = player.x - view.w / 2 - 32, right = player.x + view.w / 2 + 32;
    const top = player.y - view.h / 2 - 32, bottom = player.y + view.h / 2 + 32;
    const cols = grid.cols, rows = grid.rows, start = grid.start, order = grid.order;
    for (i = 0; i < n; i++) {
      const a = items[i];
      if (!a.active || a.boss) continue;
      if (a.x < left || a.x > right || a.y < top || a.y > bottom) continue;
      const fx = Math.floor((a.x - grid.ox) / LW.CELL), fy = Math.floor((a.y - grid.oy) / LW.CELL);
      if (fx < 0 || fy < 0 || fx >= cols || fy >= rows) continue;
      let cnt = 0;
      for (let cy = fy - 1; cy <= fy + 1 && cnt < 8; cy++) {
        if (cy < 0 || cy >= rows) continue;
        for (let cx = fx - 1; cx <= fx + 1 && cnt < 8; cx++) {
          if (cx < 0 || cx >= cols) continue;
          const c = cy * cols + cx;
          for (let k = start[c], end = start[c + 1]; k < end && cnt < 8; k++) {
            const j = order[k];
            if (j === i) continue;
            const o = items[j];
            if (!o.active) continue;
            let ex = a.x - o.x, ey = a.y - o.y;
            const rr = a.r + o.r;
            const d2 = ex * ex + ey * ey;
            if (d2 >= rr * rr) continue;
            cnt++;
            let dd = Math.sqrt(d2);
            if (dd < 0.001) { ex = i < j ? 0.01 : -0.01; ey = 0; dd = 0.01; }
            const push = (rr - dd) * 0.35 / dd;
            a.x += ex * push; a.y += ey * push;
          }
        }
      }
    }

    // 3) 재배치: 너무 멀어지면 처치 처리 없이 플레이어 이동 방향 쪽 테두리로 옮긴다
    for (i = 0; i < n; i++) {
      const f = items[i];
      if (!f.active || f.boss || f.def.noReloc) continue;
      const rx = f.x - player.x, ry = f.y - player.y;
      if (rx * rx + ry * ry > far2) LW.spawner.relocate(f);
    }
  };

  pool.reset = function () { pool.clear(); pool.boss = null; };
})();
