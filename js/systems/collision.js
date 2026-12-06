// 충돌: 적 접촉(접촉 중인 적 가운데 피해가 가장 큰 1마리만 적용)과 적 탄
(function () {
  LW.collision = {
    update: function (dt) {
      var P = LW.player, run = LW.game, buf = LW.qbuf, items = LW.enemies.items;
      var m = LW.grid.queryRadius(P.x, P.y, P.r + LW.MAX_ENEMY_R, buf);
      var best = 0, bestE = null;
      for (var k = 0; k < m; k++) {
        var e = items[buf[k]];
        if (!e.active) continue;
        var dx = e.x - P.x, dy = e.y - P.y, rr = P.r + e.r;
        if (dx * dx + dy * dy <= rr * rr && e.dmg > best) { best = e.dmg; bestE = e; }
      }
      if (best > 0 && P.invuln <= 0 && !run.god) {
        var before = P.hp;
        P.hurt(best);
        // 심지 도둑의 접촉: 실제로 줄어든 불을 들고 달아난다(DESIGN-130-LANTERN.md 3.3)
        if (bestE.def.ai === 'thief' && bestE.aiState === 0) {
          var lost = before - P.hp;
          if (lost > 0) {
            bestE.carry = lost; bestE.carryFrom = 0; bestE.aiState = 1; bestE.aiT = LW.LANTERN.thief.fleeTime; bestE.dmg = 0;
            if (LW.relics.snap.thiefHold > 0 && bestE.freezeT < LW.relics.snap.thiefHold) bestE.freezeT = LW.relics.snap.thiefHold;     // 유물 도둑 방울: 잠깐 멈춘 뒤 달아난다(이미 더 길게 얼었으면 줄이지 않는다)
            if (run.lanternStats.fireStolen === 0) run.toast('불을 빼앗겼다!  쫓아가 되찾으세요');
            run.lanternStats.fireStolen += lost;
          }
        }
      }

      // 적 탄: 이동, 수명, 플레이어 피격
      var bp = LW.ebullets, bi = bp.items;
      for (var i = bp.n - 1; i >= 0; i--) {
        var b = bi[i];
        b.x += b.vx * dt; b.y += b.vy * dt;
        b.life -= dt;
        if (b.life <= 0) { bp.remove(i); continue; }
        var bx = P.x - b.x, by = P.y - b.y, rr = P.r + b.r;
        if (bx * bx + by * by <= rr * rr) {
          if (P.invuln <= 0 && !run.god) P.hurt(b.dmg);
          bp.remove(i);   // 무적 중에 맞아도 탄은 사라진다
        }
      }
    }
  };
})();
