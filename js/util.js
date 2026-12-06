(function () {
  LW.clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  LW.lerp = function (a, b, t) { return a + (b - a) * t; };

  // 시드 RNG(mulberry32)
  LW.mulberry32 = function (seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  const baseRng = LW.mulberry32(LW.params.autotest ? LW.params.seed : ((Date.now() ^ (Math.random() * 1e9)) >>> 0));
  let rng = baseRng, cardRng = null;
  LW.rand = function () { return rng(); };
  LW.randRange = function (a, b) { return a + (b - a) * rng(); };
  // 오늘의 도전 판의 시드 고정(DESIGN-132-BOARDS.md 3.4). seedRun(seed)는 게임 난수를 seed로, 레벨업 카드 난수를 seed ^ 0x9E3779B9로 바꾼다.
  // seedRun(null)은 페이지를 열 때 만든 원래 난수로 되돌리고 카드 난수를 없앤다. 일반 판은 카드 난수가 없어 randCard가 rand와 같은 흐름을 쓴다.
  LW.seedRun = function (seed) {
    if (seed === null || seed === undefined) { rng = baseRng; cardRng = null; return; }
    rng = LW.mulberry32(seed);
    cardRng = LW.mulberry32(seed ^ 0x9E3779B9);
  };
  LW.randCard = function () { return cardRng ? cardRng() : rng(); };
  // 그리기 전용 난수. 파티클과 데미지 숫자처럼 게임 결과에 영향이 없는 곳만 쓴다.
  // 화질 단계에 따라 호출 횟수가 달라져도 게임 난수 흐름이 바뀌지 않게 따로 둔다.
  const fxRng = LW.mulberry32(LW.params.autotest ? 54321 : ((Date.now() ^ (Math.random() * 1e9)) >>> 0));
  LW.fxRand = function () { return fxRng(); };

  // 가중치 랜덤 선택: ws는 숫자 배열, total은 합계
  LW.weightedPick = function (ws, total) {
    let r = rng() * total;
    for (let i = 0; i < ws.length; i++) {
      r -= ws[i];
      if (r < 0) return i;
    }
    return ws.length - 1;
  };

  // mm:ss
  LW.fmtTime = function (sec) {
    const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  };

  // 숫자 문자열 캐시(데미지 숫자용)
  LW.numStr = [];
  for (let i = 0; i < 1000; i++) LW.numStr.push(String(i));

  // 객체 풀: 갱신 중 제거는 active를 끄고 compact()로 한 번에 swap-remove 한다
  LW.makePool = function (size, factory) {
    const items = new Array(size);
    for (let i = 0; i < size; i++) items[i] = factory(i);
    return {
      items: items,
      capacity: size,
      count: 0,
      spawn: function (limit) {
        if (this.count >= (limit === undefined ? size : limit)) return null;
        const it = items[this.count++];
        it.active = true;
        return it;
      },
      remove: function (i) {
        const last = --this.count;
        const it = items[i];
        items[i] = items[last];
        items[last] = it;
        it.active = false;
      },
      compact: function () {
        for (let i = this.count - 1; i >= 0; i--) if (!items[i].active) this.remove(i);
      },
      clear: function () {
        for (let i = 0; i < this.count; i++) items[i].active = false;
        this.count = 0;
      }
    };
  };

  // 경험치 요구량: 레벨 n에서 n+1로
  LW.xpReq = function (n) {
    let base;
    if (n < 20) base = 5 + 10 * (n - 1);
    else {
      const r19 = 5 + 10 * 18;
      if (n < 40) base = r19 + 13 * (n - 19);
      else base = r19 + 13 * 20 + 16 * (n - 39);
    }
    // LW.PACE는 js/data/waves.js에 있다. 없는 환경(15분 설계 고정본 시험)에서는 배율 1이다.
    return Math.round(base * (LW.PACE ? LW.PACE.xpScale : 1));
  };
})();
