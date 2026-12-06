// 이펙트 런타임: 파티클 풀 2개(일반, 가산), 충격파 고리 풀, 지연 분출, 흔들림, 플래시 제한기, 데미지 숫자.
// DESIGN-110-TIME-FX.md F.1, F.2, F.5. 화면에 보이는 한도는 화질 단계(LW.quality)가 정한다.
// 규칙: 난수는 그리기 전용 LW.fxRand만 쓴다(게임 난수 LW.rand와 판정은 읽지도 바꾸지도 않는다).
// 갱신 루프에서 객체, 배열, 클로저, 문자열을 만들지 않는다(풀과 고정 배열만 쓴다).
(function () {
  const TAU = 6.2832;

  function mkPart() {
    return {
      active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, s0: 1, s1: 1, drag: 0, grav: 0, al: 1,
      mode: 0, c: 1, s: 0, ang: 0, spin: 0, spr: '', v: 0, col: '#fff', fw: 1.5, pri: 0
    };
  }
  const particles = LW.particles = LW.makePool(LW.POOL.particles, mkPart);      // 일반 합성(연기, 조각)
  const glowParts = LW.glowParts = LW.makePool(LW.POOL.glowParts, mkPart);      // 가산 합성(빛, 불똥)
  const rings = LW.rings = LW.makePool(LW.POOL.rings, function () {
    return { active: false, x: 0, y: 0, r0: 0, r1: 0, life: 0, maxLife: 1, v: 0 };
  });
  const dmgNums = LW.dmgNums = LW.makePool(LW.POOL.dmgNums, function () {
    return { active: false, x: 0, y: 0, life: 0, str: '' };
  });

  const fx = LW.effects = {};
  fx.t = 0;                          // 이펙트 시계(초). 갱신 스텝마다 흐른다(플래시 제한기가 쓴다)
  fx.stats = { partsMax: 0, glowMax: 0, ringsMax: 0, dropped: 0, areaMax: 0, areaSkip: 0 };    // bench 통계. 판마다 0에서 시작
  let frameNew = 0;                  // 이번 프레임에 새로 만든 파티클 수

  // ===== 파티클 분출 =====
  // 한 개를 만든다. ang0은 중심 각, omni면 사방(ang0 무시). 한도에 걸리면 false.
  function spawnOne(P, x, y, ang0, omni) {
    const quality = LW.quality;
    const pool = P.add ? glowParts : particles, cap = P.add ? quality.glowCap : quality.partCap;
    // 풀 사용이 한도의 60%를 넘으면 우선순위 0을, 85%를 넘으면 1도 버린다
    if (P.pri < 2 && pool.count > cap * (P.pri === 0 ? 0.6 : 0.85)) { fx.stats.dropped++; return false; }
    if (frameNew >= quality.spawnCap) { fx.stats.dropped++; return false; }
    const p = pool.spawn(cap);
    if (!p) { fx.stats.dropped++; return false; }
    frameNew++;
    const a = omni ? LW.fxRand() * TAU : ang0 + (LW.fxRand() - 0.5) * P.spread;
    const sp = P.spd0 + (P.spd1 - P.spd0) * LW.fxRand();
    const cs = Math.cos(a), sn = Math.sin(a);
    p.x = x; p.y = y; p.vx = cs * sp; p.vy = sn * sp;
    p.maxLife = p.life = P.life0 + (P.life1 - P.life0) * LW.fxRand();
    p.s0 = P.s0; p.s1 = P.s1; p.drag = P.drag; p.grav = P.grav; p.al = P.al;
    p.mode = P.mode; p.c = cs; p.s = sn;
    p.ang = LW.fxRand() * TAU; p.spin = P.rot * (LW.fxRand() * 2 - 1);
    p.spr = P.art; p.v = P.v; p.col = P.col; p.fw = P.fw; p.pri = P.pri;
    return true;
  }

  // 프리셋 분출. preset은 LW.FX.ID의 정수, dx, dy는 방향 단위 벡터(없으면 0, 0이고 사방으로 퍼진다).
  fx.emit = function (preset, x, y, dx, dy) {
    const P = LW.FX.P[preset];
    if (!P) return;
    let n = Math.round(P.n * LW.quality.countMul);
    if (n < 1 && P.n > 0 && P.pri >= 1) n = 1;
    const omni = !dx && !dy, a = omni ? 0 : Math.atan2(dy, dx);
    for (let i = 0; i < n; i++) if (!spawnOne(P, x, y, a, omni)) return;
  };

  // 충격파 고리. 반경 r0에서 r1로 life초 동안 번지며 사라진다. v는 ring 그림의 변형.
  fx.ring = function (x, y, r0, r1, life, v) {
    const quality = LW.quality;
    const p = rings.spawn(quality.ringCap);
    if (!p) { fx.stats.dropped++; return; }
    p.x = x; p.y = y; p.r0 = r0; p.r1 = r1; p.maxLife = p.life = life > 0.01 ? life : 0.01; p.v = v | 0;
  };

  // 지연 분출: 고정 8칸. 가득 차면 버린다.
  const LATER = 8;
  const lDelay = new Float32Array(LATER), lPre = new Int16Array(LATER), lX = new Float32Array(LATER), lY = new Float32Array(LATER);
  fx.later = function (delay, preset, x, y) {
    for (let i = 0; i < LATER; i++) {
      if (lPre[i] !== 0) continue;
      lDelay[i] = delay; lPre[i] = preset; lX[i] = x; lY[i] = y;
      return;
    }
    fx.stats.dropped++;
  };

  // 기존 호출부 호환: n개를 한 번에. colorIdx 0 금, 1 주황, 2 보라, 3 흰색(번호가 커지면 돌아간다).
  fx.burst = function (x, y, n, colorIdx) {
    const base = LW.FX.ID.BURST_GOLD, P = LW.FX.P;
    for (let i = 0; i < n; i++) {
      if (!spawnOne(P[base + ((colorIdx + (i & 1)) % 4)], x, y, 0, true)) return;
    }
  };

  // ===== 화면 흔들림 =====
  let shAmp = 0, shT = 0, shDur = 1;
  fx.shX = 0; fx.shY = 0;
  // amp는 논리 단위(최대 6), dur는 초. 화면 흔들림이 꺼져 있거나 강한 효과 줄이기가 켜져 있으면 아무 일도 하지 않는다.
  fx.shake = function (amp, dur) {
    const s = LW.settings;
    if (!s.shake || s.reduceFx || amp <= 0 || dur <= 0) return;
    if (amp > 6) amp = 6;
    const cur = shT > 0 ? shAmp * shT / shDur : 0;
    if (amp < cur) return;
    shAmp = amp; shDur = dur; shT = dur;
  };
  // 그리기 시각 t(초)로 흔들림 값을 구해 fx.shX, fx.shY에 둔다. 게임 상태는 바꾸지 않는다.
  fx.shakeCalc = function (t) {
    if (shT <= 0) { fx.shX = 0; fx.shY = 0; return; }
    const a = shAmp * shT / shDur;
    fx.shX = Math.sin(t * 83) * a; fx.shY = Math.cos(t * 71) * a;
  };

  // ===== 전체 화면 플래시와 제한기 =====
  // 최근 1초 안에 받아들인 플래시가 2번이면 거부한다. 켜진 뒤에는 사라지기만 하고 다시 밝아지지 않는다(켜져 있는 동안 새 요청은 거부).
  // 색은 따뜻한 흰색(v 0)과 서리색(v 1)만 쓴다.
  const FLASH_COL = ['#fff1d6', '#e6f8ff'];
  let gtOld = -9, gtNew = -9;
  let flT = 0, flDur = 1, flAl = 0;
  fx.flashCur = 0;                   // 지금 그릴 투명도
  fx.flashCol = FLASH_COL[0];
  // 제한기만 쓰는 호출부(피격 테두리)용. 받아들이면 시각을 기록하고 true, 거부하면 false.
  fx.flashGate = function () {
    if (fx.t - gtOld < 1) return false;
    gtOld = gtNew; gtNew = fx.t;
    return true;
  };
  fx.flash = function (v, alpha, dur) {
    if (alpha > 0.5) alpha = 0.5;
    if (LW.settings.reduceFx) {
      if (alpha > 0.12) alpha = 0.12;
      if (dur < 0.5) dur = 0.5;
    }
    if (alpha <= 0 || dur <= 0 || flT > 0) return false;
    if (!fx.flashGate()) return false;
    flAl = alpha; flDur = dur; flT = dur;
    fx.flashCol = FLASH_COL[v === 1 ? 1 : 0];
    fx.flashCur = alpha;
    return true;
  };

  // 플레이를 벗어날 때(레벨업 창, 일시정지 등) 켜진 플래시를 끈다. 갱신이 멈춰 플래시가 굳는 것을 막는다.
  fx.flashOff = function () { flT = 0; fx.flashCur = 0; };

  // ===== 데미지 숫자 =====
  fx.dmgNum = function (x, y, amount) {
    const cap = LW.quality.dmgCap;
    if (cap <= 0) return;
    const d = dmgNums.spawn(cap);
    if (!d) return;
    const v = Math.round(amount);
    d.x = x + (LW.fxRand() - 0.5) * 8; d.y = y; d.life = 0.6;
    d.str = v < 1000 ? LW.numStr[v < 0 ? 0 : v] : '999+';
  };

  // ===== 갱신 =====
  function stepParts(pool, dt) {
    const items = pool.items;
    let it;
    for (let i = pool.count - 1; i >= 0; i--) {
      it = items[i];
      it.life -= dt;
      if (it.life <= 0) { pool.remove(i); continue; }
      it.x += it.vx * dt; it.y += it.vy * dt;
      if (it.drag > 0) { let d = 1 - it.drag * dt; if (d < 0) d = 0; it.vx *= d; it.vy *= d; }
      it.vy += it.grav * dt;
      if (it.mode === 2) it.ang += it.spin * dt;
    }
  }

  // 프레임마다 한 번(game.frame): 프레임당 새 파티클 한도를 새로 센다
  fx.beginFrame = function () { frameNew = 0; };

  fx.update = function (dt) {
    let i, it;
    const st = fx.stats;
    fx.t += dt;
    stepParts(particles, dt);
    stepParts(glowParts, dt);
    for (i = rings.count - 1; i >= 0; i--) {
      it = rings.items[i];
      it.life -= dt;
      if (it.life <= 0) rings.remove(i);
    }
    for (i = dmgNums.count - 1; i >= 0; i--) {
      it = dmgNums.items[i];
      it.life -= dt;
      if (it.life <= 0) { dmgNums.remove(i); continue; }
      it.y -= 30 * dt;
    }
    // 지연 분출: 시간이 되면 사방으로 낸다
    for (i = 0; i < LATER; i++) {
      if (lPre[i] === 0) continue;
      lDelay[i] -= dt;
      if (lDelay[i] > 0) continue;
      const pre = lPre[i];
      lPre[i] = 0;
      fx.emit(pre, lX[i], lY[i], 0, 0);
    }
    if (shT > 0) shT -= dt;
    if (flT > 0) {
      flT -= dt;
      fx.flashCur = flT > 0 ? flAl * flT / flDur : 0;
    }
    if (particles.count > st.partsMax) st.partsMax = particles.count;
    if (glowParts.count > st.glowMax) st.glowMax = glowParts.count;
    if (rings.count > st.ringsMax) st.ringsMax = rings.count;
  };

  // 새 판: 모두 0으로 돌린다
  fx.reset = function () {
    particles.clear(); glowParts.clear(); rings.clear(); dmgNums.clear();
    for (let i = 0; i < LATER; i++) lPre[i] = 0;
    shT = 0; shAmp = 0; fx.shX = 0; fx.shY = 0;
    flT = 0; flAl = 0; fx.flashCur = 0;
    gtOld = -9; gtNew = -9; fx.t = 0; frameNew = 0;
    const st = fx.stats;
    st.partsMax = 0; st.glowMax = 0; st.ringsMax = 0; st.dropped = 0; st.areaMax = 0; st.areaSkip = 0;
  };
})();
