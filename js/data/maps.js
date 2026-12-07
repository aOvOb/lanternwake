// 맵 표(DESIGN-170-MAPS.md 2장). 기본 맵 marsh는 지금 코드의 값 그대로라서 덮어써도 달라지는 것이 없다.
// 새 맵은 등불 규칙 수치(lantern), 웨이브 가중치(waves), 바닥 그림(bg), 어둠 바탕(darkBase), 맵 규칙(gloom)만 덮어쓴다.
// events 키는 두지 않는다. 서버 check_run이 엘리트와 보스 수를 LW.EVENTS 시각으로 검사한다.
// 덮어쓰는 방법은 js/maps.js의 LW.maps.begin(id)가 정한다. 이 파일은 데이터만 둔다.
(function () {
  // 표의 시각은 data/waves.js와 같이 15분 판 기준 분 단위로 적고, 승리 시각에 맞춰 줄인다
  const K = LW.WIN_TIME / 900;
  function W(from, to, weights, rate, minAlive) { return { from: from * 60 * K, to: to * 60 * K, weights: weights, rate: rate, minAlive: minAlive }; }

  LW.MAPS = {
    order: ['marsh', 'gloom'], def: 'marsh',
    marsh: {
      name: '잿빛 습지', desc: '안개 낀 늪가를 따라 봉화에서 봉화로 밤을 건너요.',
      // 바닥 그림 값은 render.js buildBg가 예전에 상수로 쓰던 값이다(색 #0b1418, 시드 777, 얼룩 6, 풀 16)
      bg: { seed: 777, base: '#0b1418', blob: { n: 6, c: '#0d1b20', rx: [8, 22], ry: [4, 10] }, grass: { n: 16, c: '#14272d' } },
      darkBase: 0.15
    },
    gloom: {
      name: '그믐 숲', desc: '켜진 봉화 곁을 벗어나면 어둠이 불을 갉아먹어요.',
      unlock: { wins: 1 },
      // 잿빛 습지(청록 물빛)와 한눈에 갈리게 보랏빛 도는 검은 흙, 짙은 자줏빛 이끼 얼룩, 굵은 뿌리, 녹슨 주황 낙엽(1.7.1 아이폰: 배경이 그대로 같다)
      bg: { seed: 913, base: '#150f18', blob: { n: 7, c: '#211828', rx: [10, 20], ry: [5, 9] },
            root: { n: 6, c: '#33263a', w: 2.6 }, leaf: { n: 22, c: ['#5e3420', '#7a4a24', '#46281a'] } },
      darkBase: 0.25,
      lantern: { brazier: { first: 20, every: 30, distMin: 300, distMax: 460, fire: 30, life: 40 },
                 thief: { every0: 18, every1: 11 } },
      // from: 규칙이 시작하는 판 시간(초), rate0과 rate1: 초당 감소량(판 600초에 걸쳐 늘어남), floor: 최대 불에 대한 하한 비율, safeR: 켜진 봉화 둘레 안전 반경
      gloom: { from: 20, rate0: 0.5, rate1: 0.9, floor: 0.3, safeR: 200 },
      // 기본 표에서 mudling은 전부 spore로, mite 가중치의 절반은 moth로 옮겼다
      waves: [
        W(0, 1, { mite: 50, moth: 50 }, 0.8, 6),
        W(1, 2, { mite: 35, moth: 65 }, 1, 8),
        W(2, 3, { mite: 20, moth: 50, spore: 30 }, 1.1, 10),
        W(3, 4, { moth: 30, spore: 70 }, 1.2, 12),
        W(4, 5, { mite: 10, moth: 10, spore: 50, rusthelm: 30 }, 1.4, 15),
        W(5, 6, { moth: 40, spore: 20, rusthelm: 40 }, 1.3, 14),
        W(6, 7, { moth: 30, rusthelm: 30, eye: 20, boar: 20 }, 2, 30),
        W(7, 8, { spore: 45, eye: 25, boar: 30 }, 2.3, 40),
        W(8, 9, { mite: 10, moth: 10, rusthelm: 30, eye: 30, boar: 20 }, 2.7, 52),
        W(9, 10, { mite: 7.5, moth: 22.5, spore: 30, rusthelm: 15, eye: 15, boar: 10 }, 3.6, 68),
        W(10, 11, { moth: 50, eye: 30, boar: 20 }, 5, 90),
        W(11, 12, { spore: 20, rusthelm: 30, eye: 20, boar: 30 }, 7, 125),
        W(12, 13, { mite: 15, moth: 15, spore: 20, rusthelm: 25, boar: 25 }, 8.4, 150),
        W(13, 14, { moth: 20, spore: 20, rusthelm: 20, eye: 20, boar: 20 }, 9.4, 170),
        W(14, 15, { moth: 30, rusthelm: 35, boar: 35 }, 8.4, 150)
      ]
    }
  };
})();
