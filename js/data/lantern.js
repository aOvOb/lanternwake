// 등불 규칙 수치 표(DESIGN-130-LANTERN.md 2.6). 밸런스 조정은 이 파일과 js/data/enemies.js에서만 한다.
// on이 false(&nolantern=1)이면 봉화와 심지 도둑이 모두 꺼져 1.2.7과 같은 판이 된다(난수도 쓰지 않는다).
(function () {
  LW.LANTERN = {
    on: !LW.params.noLantern,
    brazier: { first: 40, every: 55, maxUnlit: 2, maxLit: 2, distMin: 340, distMax: 520, far: 1100,
               r: 18, lightR: 64, lightTime: 2.0, decay: 1.0,
               burstR: 230, eliteFreeze: 3.0, bossSlow: 0.5, bossSlowDur: 3.0,
               fire: 20, drawR: 90, drawRate: 4, life: 25 },
    thief:   { first: 50, every0: 20, every1: 12, n: [1, 2, 3], nAt: [0, 200, 400], maxAlive: 8,
               fleeMul: 1.2, fleeTime: 6, brazierSteal: 10, seekR: 700 },
    flame:   { life: 12 }
  };
})();
