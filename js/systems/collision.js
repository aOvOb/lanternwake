// 충돌: 적 접촉(접촉 중인 적 가운데 피해가 가장 큰 1마리만 적용)과 적 탄
(function () {
  LW.collision = {
    update: function (dt) {
      const player = LW.player, run = LW.game, buf = LW.qbuf, items = LW.enemies.items;
      const m = LW.grid.queryRadius(player.x, player.y, player.r + LW.MAX_ENEMY_R, buf);
      let best = 0, bestE = null;
      for (let k = 0; k < m; k++) {
        const enemy = items[buf[k]];
        if (!enemy.active) continue;
        const dx = enemy.x - player.x, dy = enemy.y - player.y, rr = player.r + enemy.r;
        if (dx * dx + dy * dy <= rr * rr && enemy.dmg > best) { best = enemy.dmg; bestE = enemy; }
      }
      if (best > 0 && player.invuln <= 0 && !run.god) {
        const before = player.hp;
        player.hurt(best);
        // 심지 도둑의 접촉: 실제로 줄어든 불을 들고 달아난다(DESIGN-130-LANTERN.md 3.3)
        if (bestE.def.ai === 'thief' && bestE.aiState === 0) {
          const lost = before - player.hp;
          if (lost > 0) {
            bestE.carry = lost; bestE.carryFrom = 0; bestE.aiState = 1; bestE.aiT = LW.LANTERN.thief.fleeTime; bestE.dmg = 0;
            if (LW.relics.snap.thiefHold > 0 && bestE.freezeT < LW.relics.snap.thiefHold) bestE.freezeT = LW.relics.snap.thiefHold;     // 유물 도둑 방울: 잠깐 멈춘 뒤 달아난다(이미 더 길게 얼었으면 줄이지 않는다)
            if (run.lanternStats.fireStolen === 0) run.toast('불을 빼앗겼다!  쫓아가 되찾으세요');
            run.lanternStats.fireStolen += lost;
          }
        }
      }

      // 적 탄: 이동, 수명, 플레이어 피격
      const bp = LW.ebullets, bi = bp.items;
      for (let i = bp.count - 1; i >= 0; i--) {
        const b = bi[i];
        b.x += b.vx * dt; b.y += b.vy * dt;
        b.life -= dt;
        if (b.life <= 0) { bp.remove(i); continue; }
        const bx = player.x - b.x, by = player.y - b.y, rr = player.r + b.r;
        if (bx * bx + by * by <= rr * rr) {
          if (player.invuln <= 0 && !run.god) player.hurt(b.dmg);
          bp.remove(i);   // 무적 중에 맞아도 탄은 사라진다
        }
      }
    }
  };
})();
