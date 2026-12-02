// 이펙트 프리셋 표(DESIGN-110-TIME-FX.md F.1). 호출부는 문자열이 아니라 LW.FX.ID의 정수 id로 찾는다.
// 그림 id와 변형(v)은 LW.ART.fx의 항목이다. 그림이 없으면 런타임이 col 색의 사각형(반절 크기 fw)으로 대신 그린다.
// 여기의 값은 HIGH 기준이다. 개수는 화질 단계(LW.FXQ.count)와 강한 효과 줄이기가 줄인다.
//
// 프리셋 필드
//   art, v     그림 id와 변형        col, fw  그림이 없을 때 색과 반절 크기(논리 단위)
//   n          개수                 spd0, spd1  초기 속도 범위(단위/초)
//   spread     퍼짐 각(라디안, 방향이 있을 때 그 방향 중심의 전체 폭)  방향이 없으면 사방으로 퍼진다
//   life0, life1  수명 범위(초)     s0, s1  시작과 끝 크기 배율(그림 원래 크기가 1)
//   drag       초당 감속 비율(0이면 감속 없음)   grav  아래로 당기는 가속(단위/초 제곱, 음수는 위로)
//   rot        회전 속도(라디안/초). mode 2일 때만 쓴다
//   mode       0 회전 없음, 1 분출 방향으로 고정(cos, sin을 저장), 2 도는 파티클
//   add        1이면 가산 합성 풀   al  최대 투명도   pri  우선순위 0 낮음, 1 보통, 2 높음
(function () {
  var FX = LW.FX = { ID: {}, P: [null], count: 0 };

  // 그림 id별 논리 크기(w, h). 그림 모듈의 값과 같다(F.3). 그림이 없을 때와 면적 계산에는 쓰지 않는다. 참고용이다.
  FX.ART = {
    glow: [64, 64], flare: [64, 64], ring: [128, 128], ring_soft: [128, 128], streak: [48, 12], mote: [8, 8],
    shard: [10, 10], petal: [10, 8], star: [12, 12], puff: [32, 32], spark_bit: [12, 4], ray_fan: [128, 128],
    pillar: [32, 128], wing_arc: [128, 96], drop: [8, 10], slash: [48, 16]
  };

  // 그림이 크게 늘어나 쓰이는 id는 해상도를 2배로 만든다(render.js의 fxSprite)
  FX.BIG = { ring: 1, ring_soft: 1, ray_fan: 1, wing_arc: 1, pillar: 1 };

  // 충격파 고리의 그림이 없을 때 쓰는 선 색(ring 변형 순서: 따뜻한 흰색, 서리, 늪 보라, 어두운 붉은색)
  FX.RING_COL = ['#fff1d6', '#bfe9ff', '#b98cf0', '#b3303a'];

  function def(name, o) {
    var p = {
      art: '', v: 0, col: '#fff', fw: 1.5, n: 1, spd0: 0, spd1: 0, spread: 6.2832, life0: 0.4, life1: 0.6,
      s0: 1, s1: 1, drag: 0, grav: 0, rot: 0, mode: 0, add: 0, al: 1, pri: 1
    };
    for (var k in o) p[k] = o[k];
    var id = FX.P.length;
    FX.P.push(p);
    FX.ID[name] = id;
    FX.count = id;
  }

  // 기존 burst(x, y, n, colorIdx) 호출부용. 색 번호 0 금, 1 주황, 2 보라, 3 흰색(기존 COLORS 순서)
  def('BURST_GOLD', { art: 'mote', v: 1, col: '#ffd34d', fw: 2, spd0: 40, spd1: 120, life0: 0.3, life1: 0.5, s0: 1.4, s1: 0.6, drag: 3.5, add: 1 });
  def('BURST_ORANGE', { art: 'mote', v: 0, col: '#ff9a3c', fw: 2, spd0: 40, spd1: 120, life0: 0.3, life1: 0.5, s0: 1.4, s1: 0.6, drag: 3.5, add: 1 });
  def('BURST_PURPLE', { art: 'mote', v: 3, col: '#c9a0ff', fw: 2, spd0: 40, spd1: 120, life0: 0.3, life1: 0.5, s0: 1.4, s1: 0.6, drag: 3.5, add: 1 });
  def('BURST_WHITE', { art: 'mote', v: 5, col: '#e8e8f0', fw: 2, spd0: 40, spd1: 120, life0: 0.3, life1: 0.5, s0: 1.4, s1: 0.6, drag: 3.5, add: 1 });

  // 일반 적 처치(F.4): 적 계열 색 조각과 연기
  def('KILL_SHARD_SHADOW', { art: 'shard', v: 3, col: '#6a4a9a', fw: 2.5, n: 5, spd0: 50, spd1: 130, life0: 0.3, life1: 0.55, s0: 1.2, s1: 0.5, drag: 3, rot: 9, mode: 2 });
  def('KILL_SHARD_METAL', { art: 'shard', v: 1, col: '#8a8f99', fw: 2.5, n: 5, spd0: 50, spd1: 130, life0: 0.3, life1: 0.55, s0: 1.2, s1: 0.5, drag: 3, rot: 9, mode: 2 });
  def('KILL_MOTE_SPORE', { art: 'mote', v: 4, col: '#b6e04a', fw: 2, n: 5, spd0: 40, spd1: 110, life0: 0.3, life1: 0.55, s0: 1.5, s1: 0.5, drag: 3, add: 1 });
  def('KILL_PUFF', { art: 'puff', v: 0, col: '#6b6b75', fw: 5, n: 1, spd0: 0, spd1: 18, life0: 0.35, life1: 0.5, s0: 0.5, s1: 1.1, drag: 2, al: 0.7, pri: 1 });

  // 명중과 보조
  def('HIT_SPARK', { art: 'spark_bit', v: 1, col: '#fff1d6', fw: 1.5, n: 3, spd0: 90, spd1: 190, spread: 1.2, life0: 0.12, life1: 0.22, s0: 1, s1: 0.5, drag: 4, mode: 1, add: 1, pri: 0 });
  def('FLARE_WARM', { art: 'flare', v: 0, col: '#fff1d6', fw: 4, n: 1, spd0: 0, spd1: 0, life0: 0.08, life1: 0.1, s0: 0.6, s1: 1, add: 1, pri: 1 });
  def('STAR_GOLD', { art: 'star', v: 0, col: '#ffd34d', fw: 2.5, n: 6, spd0: 30, spd1: 110, life0: 0.4, life1: 0.7, s0: 1.2, s1: 0.4, drag: 2.5, grav: -20, rot: 4, mode: 2, add: 1, pri: 2 });
  def('MOTE_RISE', { art: 'mote', v: 0, col: '#ffd34d', fw: 2, n: 8, spd0: 10, spd1: 40, life0: 0.5, life1: 0.9, s0: 1.2, s1: 0.4, drag: 1, grav: -45, add: 1, pri: 1 });
})();
