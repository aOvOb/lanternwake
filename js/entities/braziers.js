// 봉화(DESIGN-130-LANTERN.md 2장). 맵의 큰 화로. 꺼진 봉화 곁에 머물러 밝히면 빛 터짐이 일어나고,
// 켜진 봉화는 곁에 선 플레이어에게 불을 나눠 준다. 풀(LW.pickups)을 쓰지 않는 고정 4칸 배열이라 갱신 중 할당이 없다.
// LW.LANTERN.on이 false(&nolantern=1)이면 아무것도 하지 않고 난수도 쓰지 않는다.
(function () {
  const STATE = LW.STATE;
  const LANTERN = LW.LANTERN, BRAZIER = LANTERN.brazier, TAU = Math.PI * 2;
  const N = 4;
  const items = [];
  for (let i = 0; i < N; i++) {
    // on: 칸이 쓰이는가, lit: 켜졌는가, prog: 밝히기 진행 0~1, fire: 봉화가 가진 불, life: 켜진 뒤 남은 시간(초),
    // hunted: 도둑이 노리는 중이면 남은 표시 시간(그리기 전용), healT: 회복 이펙트 남은 시간(그리기 전용), seen: 진행이 한 번이라도 찼는가(실패 집계용), age: 그리기 애니메이션 시계
    items.push({ on: false, lit: false, x: 0, y: 0, prog: 0, fire: 0, life: 0, hunted: 0, seen: false, age: 0, burstT: 0, healT: 0 });
  }
  const br = LW.braziers = { items: items, n: N, nUnlit: 0, nLit: 0 };
  let spawnT = BRAZIER.first;

  function count() {
    let u = 0, l = 0;
    for (let k = 0; k < N; k++) { if (!items[k].on) continue; if (items[k].lit) l++; else u++; }
    br.nUnlit = u; br.nLit = l;
  }

  // 꺼진 봉화를 만든다. near가 true면 가까이(자동 검사용), 아니면 플레이어에게서 distMin~distMax 떨어진 곳. 만들었으면 그 칸, 아니면 null.
  br.spawn = function (near) {
    if (!LANTERN.on) return null;
    count();
    if (br.nUnlit >= BRAZIER.maxUnlit) return null;
    let b = null, k;
    for (k = 0; k < N; k++) if (!items[k].on) { b = items[k]; break; }
    if (!b) return null;
    const player = LW.player, a = LW.rand() * TAU;
    const d = near ? 150 + LW.rand() * 100 : BRAZIER.distMin + LW.rand() * (BRAZIER.distMax - BRAZIER.distMin);
    b.on = true; b.lit = false; b.x = player.x + Math.cos(a) * d; b.y = player.y + Math.sin(a) * d;
    b.prog = 0; b.fire = 0; b.life = 0; b.hunted = 0; b.seen = false; b.age = 0; b.burstT = 0; b.healT = 0;
    br.nUnlit++;
    LW.game.lanternStats.brazierSpawned++;
    // 첫 봉화 안내(판 수가 3 미만이면 방법도 함께)
    if (LW.game.lanternStats.brazierSpawned === 1 && LW.game.state === STATE.PLAYING) LW.game.toast(LW.records.runs < 3 ? '꺼진 봉화가 나타났다  곁에 머물러 불을 밝히세요' : '꺼진 봉화가 나타났다');
    return b;
  };

  // 켜진 봉화의 불을 도둑이 훔친다. 실제로 가져간 양을 돌려준다.
  br.steal = function (b, amt) {
    let t = b.fire < amt ? b.fire : amt;
    if (t < 0) t = 0;
    b.fire -= t;
    LW.game.lanternStats.brazierFireStolen += t;
    return t;
  };

  function expire(b) {
    b.on = false;
    LW.game.lanternStats.brazierExpired++;
  }

  // 빛 터짐: 반경 안 일반 적 처치, 엘리트 기절, 보스 감속, 적 탄 삭제. 처치가 있었으면 true(호출한 쪽이 풀을 정리한다).
  function burst(b) {
    const effects = LW.effects, FX_ID = LW.FX.ID, st = LW.game.lanternStats;
    const items = LW.enemies.items, n = LW.enemies.count, r2 = BRAZIER.burstR * BRAZIER.burstR;
    let kills = 0, i;
    // 이펙트를 먼저 낸다(처치 이펙트가 프레임당 한도를 다 쓰기 전에)
    effects.flash(0, 0.4, 0.45);
    effects.ring(b.x, b.y, 14, BRAZIER.burstR, 0.5, 0);
    LW.ringLater(0.12, b.x, b.y, 14, BRAZIER.burstR * 0.8, 0.5, LW.FX.SOFT);
    effects.emit(FX_ID.PILLAR_GOLD, b.x, b.y - 40, 0, 0);
    effects.emit(FX_ID.FLARE_GOLD, b.x, b.y - 8, 0, 0);
    effects.emit(FX_ID.STAR_GOLD8, b.x, b.y - 8, 0, 0);
    effects.shake(4, 0.3);
    b.burstT = 0.5;
    for (i = 0; i < n; i++) {
      const enemy = items[i];
      if (!enemy.active) continue;
      const dx = enemy.x - b.x, dy = enemy.y - b.y;
      if (dx * dx + dy * dy > r2) continue;
      if (enemy.boss) { LW.slowEnemy(enemy, BRAZIER.bossSlow, BRAZIER.bossSlowDur); st.burstStuns++; }
      else if (enemy.elite) { if (enemy.freezeT < BRAZIER.eliteFreeze) enemy.freezeT = BRAZIER.eliteFreeze; st.burstStuns++; }
      else { enemy.hp = 0; LW.killEnemy(enemy); kills++; }
    }
    const bp = LW.ebullets, bi = bp.items;
    for (i = bp.count - 1; i >= 0; i--) {
      const bu = bi[i], bx = bu.x - b.x, by = bu.y - b.y, rr = BRAZIER.burstR + bu.r;
      if (bx * bx + by * by <= rr * rr) bp.remove(i);
    }
    st.burstKills += kills;
    if (kills > st.burstKillsMax) st.burstKillsMax = kills;
    LW.audio.skill();
    return kills > 0;
  }

  // 밝히기가 끝난 봉화를 켠다. 켜진 봉화가 이미 maxLit이면 남은 시간이 가장 짧은 것을 꺼서 자리를 낸다.
  function light(b) {
    let k, c = 0, old = null;
    for (k = 0; k < N; k++) {
      const o = items[k];
      if (!o.on || !o.lit) continue;
      c++;
      if (!old || o.life < old.life) old = o;
    }
    if (c >= BRAZIER.maxLit && old) expire(old);
    const rs = LW.relics.snap;
    b.lit = true; b.fire = BRAZIER.fire + rs.brazierFire; b.life = BRAZIER.life + rs.brazierLife; b.prog = 1;
    LW.game.lanternStats.brazierLit++;
  }

  br.reset = function () {
    for (let k = 0; k < N; k++) items[k].on = false;
    br.nUnlit = 0; br.nLit = 0;
    spawnT = BRAZIER.first;
  };

  // 그믐 숲의 규칙(DESIGN-170-MAPS.md 4장): 켜진 봉화 safeR 안에 없으면 불을 초당 rate만큼 갉아먹는다. 방어력, 무적, 피격 깜빡임과 관계없이 hp를 직접 줄이고,
  // 최대 불의 floor 비율 아래로는 줄이지 않으므로 이 규칙만으로는 죽지 않는다. 감소량에는 난이도 배율을 곱하지 않는다. inSafe는 이번 스텝에 안전 반경 안인가.
  function gloomDrain(rule, player, dt, inSafe) {
    const run = LW.game, mr = run.mapRule;
    if (run.time < rule.from || run.god) return;
    if (inSafe) { mr.safeT += dt; return; }
    const f = run.time / LW.WIN_TIME, floorHp = rule.floor * player.maxHp;
    if (player.hp <= floorHp) return;
    let amt = (rule.rate0 + (rule.rate1 - rule.rate0) * (f > 1 ? 1 : f)) * dt;
    if (amt > player.hp - floorHp) amt = player.hp - floorHp;
    if (mr.drained === 0 && run.state === STATE.PLAYING) run.toast('어둠이 불을 갉아먹는다  켜진 봉화 곁으로');
    player.hp -= amt; mr.drained += amt;
  }

  // 갱신 한 스텝. 처치가 있었으면 true를 돌려준다(game.js가 LW.enemies.compact()를 한 번 더 부른다).
  br.update = function (dt) {
    if (!LANTERN.on) return false;
    const player = LW.player, st = LW.game.lanternStats;
    let killed = false, k;
    spawnT -= dt;
    if (spawnT <= 0) { spawnT += BRAZIER.every; br.spawn(false); }
    const rs = LW.relics.snap, lr2 = BRAZIER.lightR * BRAZIER.lightR, dr2 = BRAZIER.drawR * BRAZIER.drawR, far2 = BRAZIER.far * BRAZIER.far;
    const rule = LW.maps.cur.gloom || null, safe2 = rule ? rule.safeR * rule.safeR : 0;     // 맵 규칙이 없으면(기본 맵) null이라 아래 분기는 모두 건너뛴다
    let inSafe = false;
    for (k = 0; k < N; k++) {
      const b = items[k];
      if (!b.on) continue;
      b.age += dt;
      if (b.burstT > 0) b.burstT -= dt;
      if (b.healT > 0) b.healT -= dt;
      if (b.hunted > 0) b.hunted -= dt;
      const dx = player.x - b.x, dy = player.y - b.y, d2 = dx * dx + dy * dy;
      if (!b.lit) {
        if (d2 > far2) { b.on = false; continue; }
        if (d2 <= lr2) {
          b.prog += dt / rs.lightTime;
          b.seen = true;
          if (b.prog >= 1) { light(b); if (burst(b)) killed = true; }
        } else if (b.prog > 0) {
          b.prog -= BRAZIER.decay * dt;
          if (b.prog <= 0) { b.prog = 0; if (b.seen) { st.lightBroken++; b.seen = false; } }
        }
        continue;
      }
      // 켜진 봉화: 곁에 서면 불을 받는다
      b.life -= dt;
      if (rule && d2 <= safe2) inSafe = true;
      if (d2 <= dr2 && player.hp < player.maxHp && b.fire > 0) {
        let amt = BRAZIER.drawRate * dt;
        if (amt > b.fire) amt = b.fire;
        if (amt > player.maxHp - player.hp) amt = player.maxHp - player.hp;
        player.hp += amt; b.fire -= amt; st.fireDrawn += amt;
        b.healT = 0.3;     // 그리기 전용: 회복 이펙트가 이 시간 동안 남았다가 사라진다(시뮬레이션은 읽지 않는다)
      }
      if (b.life <= 0 || b.fire <= 0.0001) expire(b);
    }
    if (rule) gloomDrain(rule, player, dt, inSafe);
    return killed;
  };
})();
