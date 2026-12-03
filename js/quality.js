// 화질 단계와 동적 하향.
// 해상도 단계(level)와 이펙트 단계(fxLevel)는 따로 움직인다(DESIGN-110-TIME-FX.md F.2).
// 자동(auto)일 때만 내리고, 한 판 안에서는 다시 올리지 않는다(새 판의 reset에서 첫 단계로 돌아간다).
//  - 3초 창의 프레임 간격 평균이 19ms를 넘으면 해상도 단계를 한 단계 내린다.
//    해상도가 이미 LOW인데 다음 창에서도 넘으면 이펙트 단계를 내린다. 해상도를 먼저 낮추고 이펙트는 끝까지 지킨다.
//  - 같은 창의 render 평균이 5ms를 넘으면 이펙트 단계를 한 단계 내린다(캐시를 다시 만들지 않아 끊김이 없다).
(function () {
  var WINDOW = 3;          // 판정 창(초). 단계를 바꾸면 창을 비우므로 직후 3초도 판정하지 않는다
  var LIMIT = 0.019;       // 평균 프레임 간격 한계(초)
  var RLIMIT = 5;          // 평균 render 시간 한계(ms)
  var winT = 0, winN = 0, winR = 0, lowOver = 0;
  var q = LW.quality = {
    level: 0,
    dprCap: 2,
    dmgCap: 40,
    name: 'HIGH',
    // 이펙트 단계와 그 한도(LW.FXQ에서 채운다)
    fxLevel: 0,
    fxName: 'HIGH',
    partCap: 200, glowCap: 240, spawnCap: 60, ringCap: 24, sparkCap: 10, trail: 2, bloom: 2,
    areaBudget: 1.5,       // 프레임당 가산 면적 예산(화면 넓이의 배수). 강한 효과 줄이기가 켜지면 절반
    countMul: 1,           // 프리셋 개수 배율. 강한 효과 줄이기가 켜지면 절반
    auto: true,            // 동적 하향을 쓰는가
    drops: 0,              // 이번 판에서 해상도 단계를 내린 횟수
    fxDrops: 0,            // 이번 판에서 이펙트 단계를 내린 횟수
    lastAvgMs: 0,          // 마지막 판정의 평균 프레임 간격(ms)
    lastRenderMs: 0,       // 마지막 판정의 평균 render 시간(ms)
    log: [],               // 검사용: 판정 창마다 [평균 프레임 간격 ms, 평균 render ms, 판정 전 해상도 단계, 이펙트 단계] (16개까지)
    apply: function (lv) {
      var t = LW.QUALITY[lv];
      q.level = lv;
      q.name = t.name;
      q.dprCap = t.dpr;
      q.dmgCap = LW.settings.dmgNumbers ? t.dmgNums : 0;
    },
    // 이펙트 단계를 정한다. 강한 효과 줄이기 설정이 바뀌어도 이 함수를 다시 부른다.
    fxApply: function (lv) {
      var t = LW.FXQ[lv], rd = LW.settings.reduceFx;
      q.fxLevel = lv;
      q.fxName = t.name;
      q.partCap = t.parts; q.glowCap = t.glow; q.spawnCap = t.spawn; q.ringCap = t.rings;
      q.sparkCap = t.sparks; q.trail = t.trail; q.bloom = t.bloom;
      q.areaBudget = rd ? t.area / 2 : t.area;
      q.countMul = rd ? t.count / 2 : t.count;
    },
    reset: function () {
      var s = LW.settings.quality;
      var lv = 0, fl = 0;
      q.auto = s === 'auto';
      if (s === 'low') { lv = 2; fl = 2; }
      else if (s === 'high') { lv = 0; fl = 0; }
      // 자동: 휴대폰은 해상도만 MID에서 시작하고 이펙트는 HIGH에서 시작한다
      else if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) lv = 1;
      // 측정 전용: ?ql=0|1|2는 설정과 상관없이 두 단계를 모두 고정한다
      if (LW.params.ql >= 0) { lv = LW.params.ql; fl = LW.params.ql; q.auto = false; if (LW.params.qf >= 0) fl = LW.params.qf; }
      q.log.length = 0;
      q.drops = 0; q.fxDrops = 0; q.lastAvgMs = 0; q.lastRenderMs = 0;
      winT = 0; winN = 0; winR = 0; lowOver = 0;
      q.apply(lv);
      q.fxApply(fl);
      q.startName = q.name;
      q.fxStartName = q.fxName;
    },
    // 프레임마다 호출. frameDt는 직전 프레임과의 간격(초), renderMs는 직전 프레임의 render 시간(ms). PLAYING에서만 판정한다.
    sample: function (frameDt, renderMs) {
      if (!q.auto || LW.game.state !== 'PLAYING') return;
      if (LW.render.building) return;      // 그림 캐시를 만든 프레임은 한 번뿐인 비용이라 판정에서 뺀다(시작과 해상도 변경 직후)
      winT += frameDt; winN++; winR += renderMs;
      if (winT < WINDOW) return;
      var avg = winT / winN, rAvg = winR / winN;
      winT = 0; winN = 0; winR = 0;
      q.lastAvgMs = avg * 1000;
      q.lastRenderMs = rAvg;
      if (q.log.length < 16) q.log.push([Math.round(q.lastAvgMs * 10) / 10, Math.round(rAvg * 100) / 100, q.level, q.fxLevel]);     // 판정 전 단계
      var maxFx = LW.FXQ.length - 1;
      if (avg > LIMIT) {
        if (q.level < LW.QUALITY.length - 1) {
          q.apply(q.level + 1);
          lowOver = q.level >= LW.QUALITY.length - 1 ? 1 : 0;     // LOW에 닿은 이 창도 센다(다음 창에서도 넘으면 이펙트를 내린다)
          q.drops++;
          // DPR 상한이 바뀌면 백버퍼와 스프라이트 캐시를 새 배율로 다시 만든다
          LW.platform.resize();
          return;
        }
        // 해상도가 이미 LOW: 다음 창에서도 넘으면 이펙트를 내린다
        if (++lowOver >= 2 && q.fxLevel < maxFx) { lowOver = 0; q.fxApply(q.fxLevel + 1); q.fxDrops++; return; }
      } else lowOver = 0;
      if (rAvg > RLIMIT && q.fxLevel < maxFx) { q.fxApply(q.fxLevel + 1); q.fxDrops++; }
    }
  };
  q.reset();
})();
