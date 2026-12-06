// 화질 단계와 동적 하향.
// 해상도 단계(level)와 이펙트 단계(fxLevel)는 따로 움직인다(DESIGN-110-TIME-FX.md F.2).
// 자동(auto)일 때만 내리고, 한 판 안에서는 다시 올리지 않는다(새 판의 reset에서 첫 단계로 돌아간다).
//  - 3초 창의 프레임 간격 평균이 20ms를 넘는 창이 두 번 이어지면 해상도 단계를 한 단계 내린다(한 번뿐이면 지켜본다).
//    해상도가 이미 LOW이면 같은 조건으로 이펙트 단계를 내린다. 해상도를 먼저 낮추고 이펙트는 끝까지 지킨다.
//  - 평균 간격이 26ms를 넘을 만큼 아주 느리면 3초도 두 번도 기다리지 않는다. 프레임이 10장 이상 모인 1초 창에서 바로 한 단계 내린다.
//  - 같은 창의 render 평균이 5ms를 넘으면 이펙트 단계를 한 단계 내린다(캐시를 다시 만들지 않아 끊김이 없다).
(function () {
  const STATE = LW.STATE;
  const WINDOW = 3;          // 판정 창(초). 단계를 바꾸면 창을 비우므로 직후 3초도 판정하지 않는다
  const LIMIT = 0.020;       // 평균 프레임 간격 한계(초)
  const SEVERE = 0.026;      // 이보다 느리면 짧은 창(FAST)으로 판정한다
  const FAST = 1;            // 짧은 판정 창(초)
  const RLIMIT = 5;          // 평균 render 시간 한계(ms)
  let winT = 0, winN = 0, winR = 0, over = 0;
  const quality = LW.quality = {
    level: 0,
    dprCap: 2,
    dmgCap: 40,
    name: 'HIGH',
    // 이펙트 단계와 그 한도(LW.FXQ에서 채운다)
    fxLevel: 0,
    fxName: 'HIGH',
    partCap: 200, glowCap: 240, spawnCap: 60, ringCap: 24, sparkCap: 10, trail: 2, bloom: 2,
    areaBudget: 0.8,       // 프레임당 가산 면적 예산(화면 넓이의 배수). 강한 효과 줄이기가 켜지면 절반
    countMul: 1,           // 프리셋 개수 배율. 강한 효과 줄이기가 켜지면 절반
    auto: true,            // 동적 하향을 쓰는가
    drops: 0,              // 이번 판에서 해상도 단계를 내린 횟수
    fxDrops: 0,            // 이번 판에서 이펙트 단계를 내린 횟수
    lastAvgMs: 0,          // 마지막 판정의 평균 프레임 간격(ms)
    lastRenderMs: 0,       // 마지막 판정의 평균 render 시간(ms)
    log: [],               // 검사용: 판정 창마다 [평균 프레임 간격 ms, 평균 render ms, 판정 전 해상도 단계, 이펙트 단계] (16개까지)
    apply: function (lv) {
      const t = LW.QUALITY[lv];
      quality.level = lv;
      quality.name = t.name;
      quality.dprCap = t.dpr;
      quality.dmgCap = LW.settings.dmgNumbers ? t.dmgNums : 0;
    },
    // 이펙트 단계를 정한다. 강한 효과 줄이기 설정이 바뀌어도 이 함수를 다시 부른다.
    fxApply: function (lv) {
      const t = LW.FXQ[lv], rd = LW.settings.reduceFx;
      quality.fxLevel = lv;
      quality.fxName = t.name;
      quality.partCap = t.parts; quality.glowCap = t.glow; quality.spawnCap = t.spawn; quality.ringCap = t.rings;
      quality.sparkCap = t.sparks; quality.trail = t.trail; quality.bloom = t.bloom;
      quality.areaBudget = rd ? t.area / 2 : t.area;
      quality.countMul = rd ? t.count / 2 : t.count;
    },
    reset: function () {
      const s = LW.settings.quality;
      let lv = 0, fl = 0;
      quality.auto = s === 'auto';
      if (s === 'low') { lv = 2; fl = 2; }
      else if (s === 'high') { lv = 0; fl = 0; }
      // 자동: 휴대폰은 해상도만 MID에서 시작하고 이펙트는 HIGH에서 시작한다
      else if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) lv = 1;
      // 측정 전용: ?ql=0|1|2는 설정과 상관없이 두 단계를 모두 고정한다
      if (LW.params.ql >= 0) { lv = LW.params.ql; fl = LW.params.ql; quality.auto = false; if (LW.params.qf >= 0) fl = LW.params.qf; }
      quality.log.length = 0;
      quality.drops = 0; quality.fxDrops = 0; quality.lastAvgMs = 0; quality.lastRenderMs = 0;
      winT = 0; winN = 0; winR = 0; over = 0;
      quality.apply(lv);
      quality.fxApply(fl);
      quality.startName = quality.name;
      quality.fxStartName = quality.fxName;
    },
    // 프레임마다 호출. frameDt는 직전 프레임과의 간격(초), renderMs는 직전 프레임의 render 시간(ms). PLAYING에서만 판정한다.
    sample: function (frameDt, renderMs) {
      if (!quality.auto || LW.game.state !== STATE.PLAYING) return;
      if (LW.render.building) return;      // 그림 캐시를 만든 프레임은 한 번뿐인 비용이라 판정에서 뺀다(시작과 해상도 변경 직후)
      winT += frameDt; winN++; winR += renderMs;
      if (winT < WINDOW && !(winT >= FAST && winN >= 10 && winT / winN > SEVERE)) return;
      const avg = winT / winN, rAvg = winR / winN;
      winT = 0; winN = 0; winR = 0;
      quality.lastAvgMs = avg * 1000;
      quality.lastRenderMs = rAvg;
      if (quality.log.length < 16) quality.log.push([Math.round(quality.lastAvgMs * 10) / 10, Math.round(rAvg * 100) / 100, quality.level, quality.fxLevel]);     // 판정 전 단계
      const maxFx = LW.FXQ.length - 1;
      if (avg > LIMIT) {
        // 느린 창이 한 번뿐이면 지켜본다(레벨업, 보스 같은 순간 연출이 2초쯤 끊기게 만든다). 아주 느리면 바로 내린다.
        if (avg <= SEVERE && ++over < 2) return;
        over = 0;
        if (quality.level < LW.QUALITY.length - 1) {
          quality.apply(quality.level + 1);
          quality.drops++;
          // DPR 상한이 바뀌면 백버퍼와 스프라이트 캐시를 새 배율로 다시 만든다
          LW.platform.resize();
          return;
        }
        // 해상도가 이미 LOW: 이펙트를 내린다
        if (quality.fxLevel < maxFx) { quality.fxApply(quality.fxLevel + 1); quality.fxDrops++; return; }
      } else over = 0;
      if (rAvg > RLIMIT && quality.fxLevel < maxFx) { quality.fxApply(quality.fxLevel + 1); quality.fxDrops++; }
    }
  };
  quality.reset();
})();
