// 스폰: 시간대별 표(LW.WAVES), 이벤트(LW.EVENTS), 재배치
(function () {
  var spawner = LW.spawner = { acc: 0, evIdx: 0, fired: {}, spawned: {} };
  var pt = { x: 0, y: 0 };
  var prepared = null, events = null;
  var TAU = Math.PI * 2;
  var BOSS_WARN = 3;          // 보스 등장 3초 전에 경고
  var STALE = 5;              // 이 시간보다 오래 지난 이벤트는 시간 건너뛰기로 보고 건너뛴다

  // 구간마다 종류와 가중치를 배열로 미리 만든다. 이벤트는 시각순으로 정렬하고 보스 경고를 끼워 넣는다.
  function prepare() {
    var waves = LW.maps.waves();      // 맵이 웨이브 표를 따로 가지면 그 표, 아니면 LW.WAVES(DESIGN-170-MAPS.md 10장 3단계)
    prepared = [];
    for (var i = 0; i < waves.length; i++) {
      var w = waves[i], ids = [], ws = [], total = 0;
      for (var k in w.weights) { ids.push(k); ws.push(w.weights[k]); total += w.weights[k]; }
      prepared.push({ from: w.from, to: w.to, ids: ids, ws: ws, total: total, rate: w.rate, minAlive: w.minAlive });
    }
    events = [];
    for (var j = 0; j < LW.EVENTS.length; j++) {
      var ev = LW.EVENTS[j];
      if (ev.type === 'boss') events.push({ t: ev.t - BOSS_WARN, type: 'warn', id: ev.id });
      events.push(ev);
    }
    events.sort(function (a, b) { return a.t - b.t; });
  }
  function pickWave(t) {
    for (var i = 0; i < prepared.length; i++) if (t >= prepared[i].from && t < prepared[i].to) return prepared[i];
    return prepared[prepared.length - 1];
  }

  // 시야 사각형을 48 단위 넓힌 테두리 위의 무작위 지점. 변 길이에 비례해 고른다.
  function borderPoint() {
    var view = LW.view, player = LW.player;
    var W = view.w / 2 + 48, H = view.h / 2 + 48;
    var t = LW.rand() * (4 * W + 4 * H), x, y;
    if (t < 2 * W) { x = -W + t; y = -H; }
    else if ((t -= 2 * W) < 2 * H) { x = W; y = -H + t; }
    else if ((t -= 2 * H) < 2 * W) { x = W - t; y = H; }
    else { t -= 2 * W; x = -W; y = H - t; }
    pt.x = player.x + x; pt.y = player.y + y;
  }

  // 재배치: 플레이어 이동 방향 쪽 테두리로 옮긴다
  spawner.relocate = function (enemy) {
    var player = LW.player;
    borderPoint();
    var dot = (pt.x - player.x) * player.lastDx + (pt.y - player.y) * player.lastDy;
    if (dot < 0) { pt.x = 2 * player.x - pt.x; pt.y = 2 * player.y - pt.y; }
    enemy.x = pt.x; enemy.y = pt.y; enemy.kbX = 0; enemy.kbY = 0;
  };

  function spawnOne(w, minutes) {
    borderPoint();
    var id = w.ids[LW.weightedPick(w.ws, w.total)];
    return LW.enemies.spawnEnemy(id, pt.x, pt.y, minutes);
  }

  // 엘리트 한 마리를 시야 테두리에 만든다
  spawner.spawnElite = function (defId) {
    borderPoint();
    var enemy = LW.enemies.spawnEnemy(defId, pt.x, pt.y, LW.game.time / 60);
    if (enemy) LW.enemies.makeElite(enemy);
    return enemy;
  };

  // 떼 이벤트: 시야 한쪽 가장자리에서 반대쪽으로, 진행 방향에 수직인 줄로 지나간다(까마귀)
  spawner.spawnSwarm = function (n) {
    var view = LW.view, player = LW.player, d = (LW.rand() * 4) | 0;
    var dx = d === 0 ? 1 : (d === 1 ? -1 : 0), dy = d === 2 ? 1 : (d === 3 ? -1 : 0);
    var horiz = dx !== 0;
    var along = (horiz ? view.w : view.h) / 2 + 48, lateral = horiz ? view.h : view.w;
    var spacing = n > 1 ? Math.min(28, lateral * 0.9 / (n - 1)) : 0;
    var shift = (LW.rand() - 0.5) * 80;
    var minutes = LW.game.time / 60;
    for (var i = 0; i < n; i++) {
      var off = (i - (n - 1) / 2) * spacing + shift;
      var x = player.x - dx * along + (horiz ? 0 : off), y = player.y - dy * along + (horiz ? off : 0);
      var enemy = LW.enemies.spawnEnemy('crow', x, y, minutes);
      if (!enemy) break;
      enemy.special = true; enemy.ax = dx; enemy.ay = dy;
    }
  };

  // 포위 이벤트: 플레이어 중심의 타원 위에 진드기를 같은 간격으로 놓는다
  spawner.spawnRing = function (n) {
    var view = LW.view, player = LW.player, minutes = LW.game.time / 60;
    var rx = view.w / 2 + 60, ry = view.h / 2 + 60;
    for (var i = 0; i < n; i++) {
      var a = i * TAU / n;
      var enemy = LW.enemies.spawnEnemy('mite', player.x + Math.cos(a) * rx, player.y + Math.sin(a) * ry, minutes);
      if (!enemy) break;
      enemy.special = true;
    }
  };

  spawner.spawnBossAt = function (id) {
    borderPoint();
    return LW.enemies.spawnBoss(id, pt.x, pt.y);
  };

  function fire(ev) {
    var run = LW.game, k;
    spawner.fired[ev.type] = (spawner.fired[ev.type] || 0) + 1;
    switch (ev.type) {
      case 'elite': for (k = 0; k < ev.n; k++) spawner.spawnElite(ev.enemy); break;
      case 'swarm': spawner.spawnSwarm(ev.n); break;
      case 'ring': spawner.spawnRing(ev.n); break;
      case 'warn':
        run.bannerText = '경고  ' + LW.ENEMIES[ev.id].name + '이(가) 다가온다';
        run.bannerT = BOSS_WARN;
        LW.audio.bossWarn();
        LW.audio.vibrate(200);
        break;
      case 'boss': spawner.spawnBossAt(ev.id); break;
    }
  }

  // 시야 사각형을 64 단위 넓힌 안에 있는 적 수. 상한에 세는 일반 적 수는 normal에 담는다.
  var scan = { near: 0, normal: 0 };
  function count() {
    var view = LW.view, player = LW.player, items = LW.enemies.items, n = LW.enemies.count, c = 0, nm = 0;
    var hw = view.w / 2 + 64, hh = view.h / 2 + 64;
    for (var i = 0; i < n; i++) {
      var enemy = items[i];
      if (!enemy.active) continue;
      if (!enemy.special) nm++;
      var dx = enemy.x - player.x, dy = enemy.y - player.y;
      if (dx < hw && dx > -hw && dy < hh && dy > -hh) c++;
    }
    scan.near = c; scan.normal = nm;
  }

  // 시간 건너뛰기(자동 검사의 start, 디버그 T키): t보다 STALE초 넘게 지난 이벤트는 건너뛴다
  spawner.skipTo = function (t) {
    while (spawner.evIdx < events.length && events[spawner.evIdx].t < t - STALE) spawner.evIdx++;
  };

  // 심지 도둑(DESIGN-130-LANTERN.md 3.4): 웨이브 표와 따로 도는 타이머. 0:50부터 16초 간격이 판 끝에 9초가 되도록 줄이고, 한 번에 1에서 3마리.
  // 살아 있는 도둑이 maxAlive면 내지 않는다. 노리는 곳은 플레이어에게서 seekR 안의 불이 남은 켜진 봉화(가장 가까운 것), 없으면 플레이어.
  // &nolantern=1이면 만들지 않고 난수도 쓰지 않는다.
  var thiefT = LW.LANTERN.thief.first;
  spawner.spawnThief = function () {
    var LANTERN = LW.LANTERN;
    if (!LANTERN.on) return null;
    var T = LANTERN.thief, items = LW.enemies.items, n = LW.enemies.count, alive = 0, i;
    for (i = 0; i < n; i++) if (items[i].active && items[i].def.ai === 'thief') alive++;
    if (alive >= T.maxAlive) return null;
    borderPoint();
    var enemy = LW.enemies.spawnEnemy('thief', pt.x, pt.y, LW.game.time / 60);
    if (!enemy) return null;      // 풀이 차면 건너뛴다(오류가 아니다)
    enemy.special = true;
    var player = LW.player, bl = LW.braziers.items, bd = T.seekR * T.seekR;
    for (i = 0; i < bl.length; i++) {
      var b = bl[i];
      if (!b.on || !b.lit || b.fire <= 0) continue;
      var dx = b.x - player.x, dy = b.y - player.y, d2 = dx * dx + dy * dy;
      if (d2 <= bd) { bd = d2; enemy.targetBrazier = i; }
    }
    LW.game.lanternStats.thiefSpawned++;
    return enemy;
  };
  function thiefStep(run, dt) {
    var T = LW.LANTERN.thief;
    thiefT -= dt;
    if (thiefT > 0) return;
    var f = run.time / LW.WIN_TIME;
    thiefT += T.every0 + (T.every1 - T.every0) * (f < 0 ? 0 : (f > 1 ? 1 : f));
    var cnt = T.n[0];
    for (var k = 1; k < T.n.length; k++) if (run.time >= T.nAt[k] * LW.WIN_TIME / 600) cnt = T.n[k];
    for (var j = 0; j < cnt; j++) spawner.spawnThief();
  }

  spawner.reset = function () {
    spawner.acc = 0; spawner.evIdx = 0; spawner.fired = {}; spawner.spawned = {};
    thiefT = LW.LANTERN.thief.first;
    prepare();
  };

  spawner.update = function (dt) {
    var run = LW.game, enemies = LW.enemies, cap = LW.ENEMY_CAP, perf = LW.perf;
    var minutes = run.time / 60;
    var w = pickWave(run.time), k;

    // 이벤트
    spawner.skipTo(run.time);
    while (spawner.evIdx < events.length && events[spawner.evIdx].t <= run.time) fire(events[spawner.evIdx++]);

    if (LW.LANTERN.on) thiefStep(run, dt);

    count();
    var normal = scan.normal;

    // 부하 측정용: 300마리를 빠르게 채워 유지한다
    if (LW.params.stress) {
      for (k = 0; k < 12 && normal < cap; k++) if (spawnOne(w, 0)) normal++;
      if (normal > perf.maxNormal) perf.maxNormal = normal;
      return;
    }

    if (normal < cap) {
      if (scan.near < w.minAlive) {
        var add = Math.ceil((w.minAlive - scan.near) / 2);
        for (k = 0; k < add && normal < cap; k++) if (spawnOne(w, minutes)) normal++;
      }
      spawner.acc += w.rate * dt;
      while (spawner.acc >= 1) {
        spawner.acc -= 1;
        if (normal < cap && spawnOne(w, minutes)) normal++;
      }
    }
    if (normal > perf.maxNormal) perf.maxNormal = normal;
  };
})();
