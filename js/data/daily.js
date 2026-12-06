// 오늘의 도전 변형자 표(DESIGN-132-BOARDS.md 3.3). 브라우저 전역을 쓰지 않는다(gen-bounds.js가 vm에서 읽는다).
// 배율 칸은 1이면 건너뛴다. 꺼진 칸은 적지 않는다. 판 시작 때 run.mod의 고정 칸에 값만 채운다.
//   hp, spd, dmg   적 체력, 적 이동 속도, 적이 주는 피해 배율
//   maxHp          플레이어 최대 불 배율
//   magnet         보석 끌어오는 거리 배율
//   eliteHp        엘리트 체력 배율
//   xpNeed         레벨업 경험치 요구량 배율
//   slots          무기 칸 수 제한(숫자)
//   noMagnetBell   true면 자석종이 나오지 않는다(자리는 기름)
//   noOil          true면 등잔 기름이 떨어지지 않는다
//   fixedChar      true면 모두 같은 캐릭터로 한다(서버가 정한 char)
//   kpmMul         서버 처치 속도 검사 배율(없으면 1)
//   on             false면 목록에서 뺀다(beacons, thieves는 측정 뒤에 더한다)
(function () {
  LW.DAILY = {
    mods: {
      swift:    { name: '빠른 그림자', desc: '적이 25% 더 빠르게 움직여요.', spd: 1.25, on: true },
      tough:    { name: '단단한 그림자', desc: '적의 체력이 30% 늘어요.', hp: 1.3, on: true },
      sharp:    { name: '날 선 밤', desc: '적이 주는 피해가 50% 커져요.', dmg: 1.5, on: true },
      thinwick: { name: '짧은 심지', desc: '최대 불이 40% 줄어요.', maxHp: 0.6, on: true },
      oneblade: { name: '한 자루', desc: '무기 칸이 1개예요. 시작 무기만 키울 수 있어요.', slots: 1, on: true },
      nomagnet: { name: '무딘 손', desc: '보석을 끌어오는 거리가 줄고, 자석종이 나오지 않아요.', magnet: 0.4, noMagnetBell: true, on: true },
      nooil:    { name: '마른 등잔', desc: '등잔 기름이 떨어지지 않아요. 레벨업 회복 카드는 그대로예요.', noOil: true, on: true },
      elite:    { name: '사나운 우두머리', desc: '엘리트의 체력이 2배예요.', eliteHp: 2, on: true },
      slowgrow: { name: '더딘 불씨', desc: '레벨업에 필요한 경험치가 25% 늘어요.', xpNeed: 1.25, on: true },
      fixedchar: { name: '정해진 등불지기', desc: '모두 같은 등불지기로 도전해요. 해금은 필요 없어요.', fixedChar: true, on: true }
    },
    order: ['swift', 'tough', 'sharp', 'thinwick', 'oneblade', 'nomagnet', 'nooil', 'elite', 'slowgrow', 'fixedchar']
  };
})();
