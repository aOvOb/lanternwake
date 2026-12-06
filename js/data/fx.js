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
  const FX = LW.FX = { ID: {}, P: [null], count: 0 };

  // 그림 id별 논리 크기(w, h). 그림 모듈의 값과 같다(F.3). 그림이 없을 때와 면적 계산에는 쓰지 않는다. 참고용이다.
  FX.ART = {
    glow: [64, 64], flare: [64, 64], ring: [128, 128], ring_soft: [128, 128], streak: [48, 12], mote: [8, 8],
    shard: [10, 10], petal: [10, 8], star: [12, 12], puff: [32, 32], spark_bit: [12, 4], ray_fan: [128, 128],
    pillar: [32, 128], wing_arc: [128, 96], drop: [8, 10], slash: [48, 16]
  };

  // 해상도를 2배로 만드는 id(render.js의 fxSprite). 호출부마다 배수를 따로 주면 먼저 만든 해상도로 굳으므로 id마다 하나로 정한다.
  // 크게 늘어나 쓰이는 빛 그림과 기존 스킬 그림(심은 등불, 등롱, 장판, 폭발, 휘두름, 고리, 눈, 깃털)이 들어 있다.
  FX.BIG = {
    ring: 1, ring_soft: 1, ray_fan: 1, wing_arc: 1, pillar: 1,
    beacon_zone: 1, lantern: 1, pool: 1, blast: 1, swing: 1, skill_ring: 1, snow: 1, feather: 1
  };

  // 충격파 고리의 그림이 없을 때 쓰는 선 색(ring 변형 순서: 따뜻한 흰색, 서리, 늪 보라, 어두운 붉은색)
  FX.RING_COL = ['#fff1d6', '#bfe9ff', '#b98cf0', '#b3303a'];

  // LW.effects.ring의 변형 v가 SOFT 이상이면 ring 대신 ring_soft(변형 v - SOFT)를 그린다(넓고 옅은 빛 띠). 0 금색, 1 서리.
  FX.SOFT = 4;

  function def(name, o) {
    const p = {
      art: '', v: 0, col: '#fff', fw: 1.5, n: 1, spd0: 0, spd1: 0, spread: 6.2832, life0: 0.4, life1: 0.6,
      s0: 1, s1: 1, drag: 0, grav: 0, rot: 0, mode: 0, add: 0, al: 1, pri: 1
    };
    for (const k in o) p[k] = o[k];
    const id = FX.P.length;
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

  // ===== 무기(F.4) =====
  // 불씨 화살: 등불에서 나오는 불씨, 명중 불똥(진행 반대쪽 부채꼴)
  def('EMBER_MUZZLE', { art: 'mote', v: 1, col: '#ff9a3c', fw: 2, n: 2, spd0: 20, spd1: 70, life0: 0.25, life1: 0.45, s0: 1.6, s1: 0.5, drag: 2, grav: -30, add: 1, pri: 0 });
  def('HIT_SPARK4', { art: 'spark_bit', v: 1, col: '#fff1d6', fw: 1.5, n: 4, spd0: 110, spd1: 230, spread: 1.6, life0: 0.12, life1: 0.24, s0: 1.1, s1: 0.5, drag: 4, mode: 1, add: 1, pri: 0 });
  def('HIT_STAR2', { art: 'star', v: 0, col: '#ffd34d', fw: 2.5, n: 2, spd0: 40, spd1: 120, spread: 2.2, life0: 0.2, life1: 0.35, s0: 1.3, s1: 0.4, drag: 3, rot: 8, mode: 2, add: 1, pri: 0 });
  def('HIT_SPARK2', { art: 'spark_bit', v: 1, col: '#c8ffd0', fw: 1.5, n: 2, spd0: 100, spd1: 210, spread: 1.6, life0: 0.12, life1: 0.22, s0: 1.1, s1: 0.5, drag: 4, mode: 1, add: 1, pri: 0 });
  // 등롱, 서리 낫, 가시 원반 명중
  def('HIT_MOTE_LANTERN', { art: 'mote', v: 0, col: '#ffe27a', fw: 2, n: 2, spd0: 30, spd1: 90, life0: 0.25, life1: 0.45, s0: 1.5, s1: 0.4, drag: 3, add: 1, pri: 0 });
  def('HIT_SLASH_FROST', { art: 'slash', v: 1, col: '#bfe9ff', fw: 3, n: 1, spd0: 0, spd1: 40, spread: 0.9, life0: 0.14, life1: 0.22, s0: 0.9, s1: 1.5, drag: 5, mode: 1, add: 1, pri: 0, al: 0.95 });
  def('HIT_PETAL_THORN', { art: 'petal', v: 2, col: '#7bd88f', fw: 2, n: 2, spd0: 50, spd1: 130, life0: 0.3, life1: 0.5, s0: 1.2, s1: 0.5, drag: 3, rot: 12, mode: 2, pri: 0 });
  // 불빛 고리, 성스러운 빛 고리
  def('MOTE_ASH', { art: 'mote', v: 5, col: '#c8baa8', fw: 2, n: 1, spd0: 4, spd1: 14, life0: 0.7, life1: 1.2, s0: 1.4, s1: 0.5, grav: -14, pri: 0 });
  def('MOTE_SANCT', { art: 'mote', v: 0, col: '#ffe9a8', fw: 2, n: 1, spd0: 6, spd1: 24, life0: 0.7, life1: 1.1, s0: 1.5, s1: 0.4, grav: -42, add: 1, pri: 0 });
  def('FLARE_SANCT', { art: 'flare', v: 2, col: '#ffd34d', fw: 4, n: 1, life0: 0.16, life1: 0.2, s0: 0.5, s1: 1.0, add: 1, pri: 0 });
  // 서리 낫, 얼음 반달
  def('SHARD_FROST', { art: 'shard', v: 0, col: '#8fd8ff', fw: 2.5, n: 1, spd0: 60, spd1: 170, spread: 0.7, life0: 0.3, life1: 0.55, s0: 1.3, s1: 0.5, drag: 2.5, rot: 10, mode: 2, pri: 1 });
  def('SHARD_FROST12', { art: 'shard', v: 0, col: '#8fd8ff', fw: 2.5, n: 12, spd0: 70, spd1: 200, life0: 0.35, life1: 0.65, s0: 1.4, s1: 0.5, drag: 2.5, rot: 10, mode: 2, pri: 1 });
  def('SNOW_BURST10', { art: 'snow', v: 0, col: '#e6f8ff', fw: 2, n: 10, spd0: 60, spd1: 170, life0: 0.5, life1: 0.9, s0: 1.0, s1: 0.5, drag: 2.2, grav: 12, rot: 4, mode: 2, pri: 1 });
  // 번개 종: 낙뢰 지점의 빛 번짐과 불똥
  def('GLOW_STRIKE', { art: 'glow', v: 1, col: '#fff7c0', fw: 6, n: 1, life0: 0.22, life1: 0.28, s0: 1.5, s1: 1.1, add: 1, pri: 1 });
  def('SPARK_BOLT', { art: 'spark_bit', v: 0, col: '#fff27a', fw: 1.5, n: 6, spd0: 120, spd1: 270, life0: 0.15, life1: 0.3, s0: 1.2, s1: 0.5, drag: 3.5, mode: 1, add: 1, pri: 1 });
  // 독안개 병, 삼키는 늪
  def('MOTE_FLASK', { art: 'mote', v: 3, col: '#b98cf0', fw: 2, n: 1, spd0: 0, spd1: 14, life0: 0.3, life1: 0.45, s0: 1.5, s1: 0.4, add: 1, pri: 0 });
  def('FLASK_DROP', { art: 'drop', v: 0, col: '#a56bd8', fw: 2, n: 8, spd0: 70, spd1: 170, life0: 0.4, life1: 0.65, s0: 1.2, s1: 0.8, drag: 1.5, grav: 320, pri: 1 });
  def('PUFF_MIRE', { art: 'puff', v: 2, col: '#8a6aa8', fw: 5, n: 2, spd0: 8, spd1: 30, life0: 0.5, life1: 0.8, s0: 0.5, s1: 1.4, drag: 2, al: 0.65, pri: 1 });
  def('MOTE_POOL', { art: 'mote', v: 3, col: '#b98cf0', fw: 2, n: 1, spd0: 4, spd1: 16, life0: 0.7, life1: 1.1, s0: 1.4, s1: 0.4, grav: -28, add: 1, pri: 0 });
  def('MOTE_SWAMP_IN', { art: 'mote', v: 3, col: '#c9a0ff', fw: 2, n: 1, spd0: 70, spd1: 120, spread: 0.3, life0: 0.45, life1: 0.65, s0: 1.7, s1: 0.5, add: 1, pri: 0 });
  // 터지는 씨앗, 불꽃 정원
  def('FLARE_SEED', { art: 'flare', v: 0, col: '#fff1d6', fw: 4, n: 1, life0: 0.1, life1: 0.12, s0: 0.8, s1: 1.5, add: 1, pri: 1 });
  def('PETAL_LEAF6', { art: 'petal', v: 0, col: '#b6e04a', fw: 2.5, n: 6, spd0: 70, spd1: 190, life0: 0.4, life1: 0.7, s0: 1.4, s1: 0.6, drag: 2.2, grav: 30, rot: 10, mode: 2, pri: 1 });
  def('PETAL_FIRE4', { art: 'petal', v: 1, col: '#ffb347', fw: 2.5, n: 4, spd0: 80, spd1: 200, life0: 0.4, life1: 0.7, s0: 1.4, s1: 0.6, drag: 2.2, grav: 30, rot: 10, mode: 2, pri: 1 });
  def('PETAL_LEAF4', { art: 'petal', v: 0, col: '#b6e04a', fw: 2.5, n: 4, spd0: 60, spd1: 150, life0: 0.35, life1: 0.6, s0: 1.2, s1: 0.5, drag: 2.2, grav: 30, rot: 10, mode: 2, pri: 1 });
  def('PUFF_ASH2', { art: 'puff', v: 0, col: '#6b6b75', fw: 5, n: 2, spd0: 10, spd1: 40, life0: 0.4, life1: 0.65, s0: 0.5, s1: 1.4, drag: 2, al: 0.65, pri: 1 });
  // ===== 스킬(F.4) =====
  // 새벽 섬광: 밖으로 뻗는 줄기 24개, 등불 번쩍임, 지운 적 탄의 불똥
  def('STREAK_DAWN', { art: 'streak', v: 1, col: '#ffd34d', fw: 2, n: 24, spd0: 340, spd1: 640, life0: 0.34, life1: 0.6, s0: 2.3, s1: 1.1, drag: 2.2, mode: 1, add: 1, pri: 2 });
  def('FLARE_LAMP', { art: 'flare', v: 0, col: '#fff1d6', fw: 5, n: 1, life0: 0.3, life1: 0.32, s0: 0.9, s1: 2.0, add: 1, pri: 2 });
  def('GLOW_DAWN', { art: 'glow', v: 1, col: '#fff1d6', fw: 8, n: 1, life0: 0.4, life1: 0.45, s0: 2.0, s1: 6.0, add: 1, pri: 2, al: 0.9 });
  def('SPARK_CLR', { art: 'spark_bit', v: 0, col: '#fff27a', fw: 1.5, n: 1, spd0: 60, spd1: 170, life0: 0.15, life1: 0.3, s0: 1.2, s1: 0.5, drag: 3, mode: 1, add: 1, pri: 1 });
  // 눈보라 날갯짓: 눈송이 40개
  def('SNOW_BURST40', { art: 'snow', v: 0, col: '#e6f8ff', fw: 2, n: 40, spd0: 90, spd1: 260, life0: 0.6, life1: 1.1, s0: 1.1, s1: 0.5, drag: 2.2, grav: 14, rot: 4, mode: 2, pri: 2 });
  // 깃털 질주: 경로 뒤 줄기, 끝의 깃털 6개, 스친 적의 베기 자국
  def('STREAK_TRAIL', { art: 'streak', v: 3, col: '#e6f8ff', fw: 2, n: 1, spd0: 10, spd1: 40, spread: 0.2, life0: 0.32, life1: 0.46, s0: 2.0, s1: 0.8, drag: 3, mode: 1, add: 1, pri: 1 });
  def('FEATHER6', { art: 'feather', v: 0, col: '#e8d3a8', fw: 2.5, n: 6, spd0: 50, spd1: 140, life0: 0.5, life1: 0.9, s0: 1.1, s1: 0.8, drag: 2.2, grav: 24, rot: 7, mode: 2, pri: 1 });
  def('SLASH_DASH', { art: 'slash', v: 0, col: '#fff1d6', fw: 3, n: 1, spd0: 0, spd1: 40, spread: 0.7, life0: 0.14, life1: 0.22, s0: 0.9, s1: 1.5, drag: 5, mode: 1, add: 1, pri: 1 });
  // 등불 심기: 위로 오르는 빛 10개, 지속 중 알갱이, 끝의 연기
  def('MOTE10', { art: 'mote', v: 0, col: '#ffe9a8', fw: 2, n: 10, spd0: 20, spd1: 80, life0: 0.5, life1: 1.0, s0: 1.6, s1: 0.4, drag: 1.2, grav: -70, add: 1, pri: 2 });
  def('MOTE_BEACON', { art: 'mote', v: 1, col: '#ff9a3c', fw: 2, n: 1, spd0: 6, spd1: 26, life0: 0.8, life1: 1.3, s0: 1.5, s1: 0.4, grav: -36, add: 1, pri: 0 });
  def('PUFF_BEACON', { art: 'puff', v: 0, col: '#6b6b75', fw: 5, n: 1, spd0: 4, spd1: 14, life0: 0.5, life1: 0.7, s0: 0.5, s1: 1.2, drag: 2, al: 0.6, pri: 1 });

  // ===== 적과 보스(F.4) =====
  // 엘리트 처치: 조각 14개, 번쩍임
  def('ELITE_SHARD', { art: 'shard', v: 1, col: '#c8c8d0', fw: 2.5, n: 14, spd0: 90, spd1: 230, life0: 0.4, life1: 0.75, s0: 1.7, s1: 0.6, drag: 2.4, rot: 10, mode: 2, pri: 2 });
  def('ELITE_FLARE', { art: 'flare', v: 2, col: '#ffd34d', fw: 5, n: 1, life0: 0.25, life1: 0.3, s0: 0.9, s1: 2.2, add: 1, pri: 2 });
  // 예고 원 폭발, 포자 자폭, 거인 내려찍기
  def('PUFF_ASH3', { art: 'puff', v: 0, col: '#6b6b75', fw: 5, n: 3, spd0: 14, spd1: 55, life0: 0.45, life1: 0.75, s0: 0.7, s1: 2.3, drag: 2, al: 0.75, pri: 1 });
  def('SHARD_ROCK6', { art: 'shard', v: 1, col: '#8a8f99', fw: 2.5, n: 8, spd0: 90, spd1: 250, life0: 0.45, life1: 0.8, s0: 2.2, s1: 0.8, drag: 2.4, rot: 9, mode: 2, pri: 1 });
  def('GLOW_BLAST', { art: 'glow', v: 5, col: '#ff6a4a', fw: 8, n: 1, life0: 0.3, life1: 0.35, s0: 1.2, s1: 2.6, add: 1, pri: 1, al: 0.9 });
  def('GLOW_BLAST_BIG', { art: 'glow', v: 5, col: '#ff6a4a', fw: 8, n: 1, life0: 0.4, life1: 0.45, s0: 2.4, s1: 5.2, add: 1, pri: 2, al: 0.9 });
  def('GLOW_BOSS', { art: 'glow', v: 3, col: '#b98cf0', fw: 8, n: 1, life0: 0.6, life1: 0.65, s0: 2.5, s1: 8.0, add: 1, pri: 2, al: 0.9 });
  def('PILLAR_MIRE', { art: 'pillar', v: 1, col: '#b98cf0', fw: 6, n: 1, life0: 0.7, life1: 0.75, s0: 1.2, s1: 2.0, add: 1, pri: 2 });
  def('PUFF_DUST6', { art: 'puff', v: 1, col: '#8a6a44', fw: 5, n: 6, spd0: 30, spd1: 110, life0: 0.55, life1: 0.95, s0: 0.6, s1: 2.0, drag: 2.2, al: 0.75, pri: 1 });
  // 플레이어 피격
  def('FEATHER4', { art: 'feather', v: 0, col: '#e8d3a8', fw: 2.5, n: 4, spd0: 40, spd1: 120, life0: 0.5, life1: 0.9, s0: 1.2, s1: 0.8, drag: 2, grav: 24, rot: 7, mode: 2, pri: 2 });
  def('MOTE_HURT', { art: 'mote', v: 1, col: '#ff9a3c', fw: 2, n: 4, spd0: 50, spd1: 140, life0: 0.3, life1: 0.55, s0: 1.7, s1: 0.4, drag: 3, add: 1, pri: 2 });
  // 보석, 촛대, 아이템
  def('STAR_BLUE', { art: 'star', v: 2, col: '#4aa3ff', fw: 2.5, n: 1, spd0: 20, spd1: 60, life0: 0.25, life1: 0.4, s0: 1.2, s1: 0.4, drag: 3, grav: -30, rot: 6, mode: 2, add: 1, pri: 0 });
  def('SHARD_WAX6', { art: 'shard', v: 2, col: '#ece0b8', fw: 2.5, n: 6, spd0: 60, spd1: 170, life0: 0.35, life1: 0.65, s0: 1.4, s1: 0.6, drag: 2.5, grav: 60, rot: 10, mode: 2, pri: 1 });
  def('MOTE_GOLD4', { art: 'mote', v: 0, col: '#ffe27a', fw: 2, n: 4, spd0: 30, spd1: 100, life0: 0.4, life1: 0.7, s0: 1.6, s1: 0.4, drag: 2, grav: -40, add: 1, pri: 1 });
  def('FLARE_SMALL', { art: 'flare', v: 0, col: '#fff1d6', fw: 4, n: 1, life0: 0.12, life1: 0.14, s0: 0.4, s1: 0.9, add: 1, pri: 1 });
  def('STAR_GOLD8', { art: 'star', v: 0, col: '#ffd34d', fw: 2.5, n: 8, spd0: 60, spd1: 220, life0: 0.5, life1: 0.9, s0: 1.4, s1: 0.4, drag: 2.2, rot: 5, mode: 2, add: 1, pri: 2 });
  def('MOTE2', { art: 'mote', v: 0, col: '#ffe9a8', fw: 2, n: 2, spd0: 20, spd1: 70, life0: 0.4, life1: 0.8, s0: 1.5, s1: 0.4, drag: 2, grav: -50, add: 1, pri: 1 });
  // 진행 연출: 레벨업, 진화, 보스
  def('PILLAR_GOLD', { art: 'pillar', v: 0, col: '#ffe9a8', fw: 6, n: 1, life0: 0.45, life1: 0.5, s0: 1.2, s1: 2.0, add: 1, pri: 2 });
  def('STAR_GOLD16', { art: 'star', v: 0, col: '#ffd34d', fw: 2.5, n: 16, spd0: 40, spd1: 150, life0: 0.5, life1: 1.0, s0: 1.5, s1: 0.4, drag: 2, grav: -70, rot: 5, mode: 2, add: 1, pri: 2 });
  def('FLARE_GOLD', { art: 'flare', v: 2, col: '#ffd34d', fw: 6, n: 1, life0: 0.3, life1: 0.34, s0: 1.0, s1: 2.8, add: 1, pri: 2 });
  def('SHARD_SHADOW20', { art: 'shard', v: 3, col: '#6a4a9a', fw: 2.5, n: 20, spd0: 100, spd1: 260, life0: 0.5, life1: 0.95, s0: 1.8, s1: 0.6, drag: 2.2, rot: 9, mode: 2, pri: 2 });
  def('SHARD_BOSS20', { art: 'shard', v: 3, col: '#9a7ad0', fw: 2.5, n: 20, spd0: 110, spd1: 300, life0: 0.6, life1: 1.1, s0: 1.9, s1: 0.6, drag: 2, rot: 9, mode: 2, pri: 2 });
  def('STAR_BOSS20', { art: 'star', v: 0, col: '#ffd34d', fw: 2.5, n: 20, spd0: 80, spd1: 280, life0: 0.7, life1: 1.2, s0: 1.8, s1: 0.4, drag: 1.8, grav: -30, rot: 5, mode: 2, add: 1, pri: 2 });

  def('GLOW_BIG', { art: 'glow', v: 1, col: '#fff7c0', fw: 8, n: 1, life0: 0.3, life1: 0.35, s0: 1.4, s1: 2.8, add: 1, pri: 1 });
})();
