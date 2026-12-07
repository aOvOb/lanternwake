// 그림 모듈 등록부. 아이콘, 캐릭터, 적, 이펙트 그리기 함수는 js/art/ 아래 각 파일이 여기에 등록한다.
// 계약은 DESIGN-ART-CHARS.md A.2를 따른다. 등록이 없으면 게임은 기존 도형 그림을 쓴다.
(function () {
  const ART = LW.ART = { icons: {}, chars: {}, enemies: {}, fx: {} };

  // 팔레트(기존 def.color와 맞춘 값, A.3)
  ART.PAL = {
    night0: '#0b1418', night1: '#12242b', night2: '#1d3a44',
    ink: '#141019',
    flameCore: '#fff6d0', flame: '#ffd34d', amber: '#ff9a3c', emberDeep: '#e0622a',
    brown: '#8a5a34', brownDark: '#5c3a20', cream: '#e8d3a8', eye: '#ffe9a8', beak: '#e07a2e',
    iron: '#34363e', ironLight: '#7d8088', brass: '#d9a441',
    frost: '#8fd8ff', frostLight: '#e6f8ff',
    bolt: '#fff27a',
    mire: '#a56bd8', mireDark: '#4a2a7a',
    leaf: '#b6e04a', leafDark: '#3f5a14', thorn: '#7bd88f',
    shade0: '#0c0714', shade1: '#2a1a40', shade2: '#6a3fa0',
    ash: '#5a4f48', rust: '#a0522d', enemyEye: '#d83a3a'
  };

  // 필수 id 목록(tools/art-check.js가 누락을 검사한다)
  ART.REQUIRED = {
    icons: [
      'ember', 'orbit', 'halo', 'scythe', 'bell', 'disc', 'flask', 'seed',
      'P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10',
      'sunlance', 'lanternring', 'sanctuary', 'halfmoon', 'stormtower', 'bladestorm', 'gluttonswamp', 'burstgarden',
      'oil', 'lock', 'skill_oren', 'skill_hanui', 'skill_sol', 'skill_miru'
    ],
    chars: ['oren', 'hanui', 'sol', 'miru'],
    enemies: ['mite', 'moth', 'mudling', 'spore', 'rusthelm', 'eye', 'boar', 'crow', 'colossus', 'queen', 'last', 'thief'],
    fx: [
      { id: 'lantern', w: 12, h: 14, n: 2 }, { id: 'flame', w: 16, h: 24, n: 1 },
      { id: 'ember', w: 16, h: 16, n: 2 }, { id: 'disc', w: 32, h: 32, n: 2 },
      { id: 'flask', w: 16, h: 20, n: 1 }, { id: 'pool', w: 128, h: 128, n: 2 },
      { id: 'seed', w: 16, h: 16, n: 2 }, { id: 'blast', w: 128, h: 128, n: 3 },
      { id: 'swing', w: 128, h: 128, n: 2 }, { id: 'bolt', w: 48, h: 160, n: 1 },
      { id: 'spark', w: 64, h: 64, n: 1 }, { id: 'gem', w: 12, h: 16, n: 3 },
      { id: 'chest', w: 28, h: 24, n: 2 }, { id: 'candle', w: 16, h: 28, n: 1 },
      { id: 'oil', w: 18, h: 22, n: 1 }, { id: 'bell', w: 20, h: 22, n: 1 },
      { id: 'light', w: 28, h: 28, n: 1 }, { id: 'ebullet', w: 16, h: 16, n: 1 },
      { id: 'skill_ring', w: 128, h: 128, n: 1 }, { id: 'beacon_zone', w: 128, h: 128, n: 1 },
      { id: 'feather', w: 20, h: 10, n: 1 }, { id: 'snow', w: 12, h: 12, n: 1 },
      // 이펙트 강화용 16종(DESIGN-110-TIME-FX.md F.3)
      { id: 'glow', w: 64, h: 64, n: 6 }, { id: 'flare', w: 64, h: 64, n: 3 },
      { id: 'ring', w: 128, h: 128, n: 4 }, { id: 'ring_soft', w: 128, h: 128, n: 2 },
      { id: 'streak', w: 48, h: 12, n: 4 }, { id: 'mote', w: 8, h: 8, n: 6 },
      { id: 'shard', w: 10, h: 10, n: 4 }, { id: 'petal', w: 10, h: 8, n: 3 },
      { id: 'star', w: 12, h: 12, n: 3 }, { id: 'puff', w: 32, h: 32, n: 3 },
      { id: 'spark_bit', w: 12, h: 4, n: 2 }, { id: 'ray_fan', w: 128, h: 128, n: 2 },
      { id: 'pillar', w: 32, h: 128, n: 2 }, { id: 'wing_arc', w: 128, h: 96, n: 1 },
      { id: 'drop', w: 8, h: 10, n: 2 }, { id: 'slash', w: 48, h: 16, n: 2 },
      // 등불 규칙용(DESIGN-130-LANTERN.md 3.5)
      { id: 'brazier', w: 36, h: 48, n: 2 }, { id: 'flamepick', w: 16, h: 20, n: 1 },
      // 맵(DESIGN-170-MAPS.md 8장): 도감 그믐 숲 항목
      { id: 'gloom', w: 40, h: 40, n: 1 }, { id: 'marsh', w: 40, h: 40, n: 1 }
    ]
  };
})();
