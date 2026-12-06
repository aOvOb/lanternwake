// 등불지기(캐릭터) 4명. 브라우저 전용 API를 쓰지 않아 Node에서도 읽을 수 있다(함수는 부를 때만 LW.params, LW.records를 본다).
// base: 기본 능력치. maxHp 최대 HP, speed 이동 속도, magnet 보석 흡수 거리, might 피해 배율.
// skill: 특수 스킬 수치(B.3). 동작은 C2에서 구현한다. 조정은 이 파일에서만 한다.
//   cd 쿨다운(초), dmg 피해 = (dmgBase + dmgPerLv x 레벨) x might, auto 자동 사용 조건
//   (radius 안의 적이 count마리 이상, hpBelow가 있으면 HP 비율이 그 값 미만일 때).
//   스킬 아이콘 id는 'skill_' + 캐릭터 id 이다.
//   수치의 뜻(js/systems/skill.js가 읽는다): radius 반경(적 반경 포함 겹침), kb 넉백, invuln 무적 시간(초), level은 run.level.
//   bossSlow는 속도 배율이다(0.5면 속도 x0.5, slowMul에 그대로 넣는다). slow는 감속 비율이다(0.4면 40% 느려져 slowMul = 1 - 0.4).
//   freeze, freezeElite는 빙결 초, bossSlowDur는 보스 감속 초. dashDur 질주 시간(초), dashSpeed 초속, invulnAfter 질주 뒤 무적 추가 시간(초).
//   dur 등불 지속(초), tick 피해 간격(초).
// sig: 주무기 보너스. 이 캐릭터가 시작 무기로 쓰는 weapon(과 그 진화형)의 모든 레벨 수치에 곱한다. 다른 캐릭터가 같은 무기를 얻으면 적용하지 않는다.
//   stat 곱할 무기 수치 키(js/data/weapons.js의 keys), mul 배율, also 같이 곱할 키 목록(표에 없으면 무기 base 값을 쓴다), label 화면 문구.
//   적용은 js/weapons/behaviors.js의 LW.weaponLevel 한 곳에서 하고, 레벨이나 진화가 바뀔 때만 다시 계산한다. 조정은 이 파일에서만 한다.
// unlock: 해금 조건. 적힌 항목 중 하나라도 만족하면 열린다(bestTime 초, wins 승리 수, runs 판 수). 없으면 처음부터.
(function () {
  LW.CHARACTERS = [
    {
      id: 'oren', name: '오렌', species: '수리부엉이', weapon: 'ember',
      sig: { stat: 'cd', mul: 2 / 3, also: ['interval'], label: '공격 속도 1.5배' },
      base: { maxHp: 100, speed: 150, magnet: 60, might: 1 },
      skill: {
        id: 'dawnflash', name: '새벽 섬광', cd: 40,
        radius: 160, dmgBase: 40, dmgPerLv: 4, kb: 14, clearBullets: true, invuln: 1,
        auto: { hpBelow: 0.5, radius: 100, count: 6 }
      },
      unlock: null, cond: ''
    },
    {
      id: 'hanui', name: '하늬', species: '흰올빼미', weapon: 'scythe',
      sig: { stat: 'range', mul: 1.5, label: '사거리 1.5배' },
      base: { maxHp: 120, speed: 150, magnet: 60, might: 1.1 },
      skill: {
        id: 'snowwing', name: '눈보라 날갯짓', cd: 50,
        freeze: 3, freezeElite: 1.5, dmgBase: 10, dmgPerLv: 2, bossSlow: 0.5, bossSlowDur: 3,
        auto: { radius: 120, count: 10 }
      },
      unlock: { bestTime: 200 }, cond: '3분 20초 생존'
    },
    {
      id: 'sol', name: '솔', species: '소쩍새', weapon: 'seed',
      sig: { stat: 'dmg', mul: 2, label: '피해 2배' },
      base: { maxHp: 90, speed: 165, magnet: 80, might: 1.1 },
      skill: {
        id: 'featherdash', name: '깃털 질주', cd: 10,
        dashDur: 0.3, dashSpeed: 380, invulnAfter: 0.2, dmgBase: 20, dmgPerLv: 3, kb: 8,
        auto: { radius: 60, count: 4 }
      },
      unlock: { bestTime: 400 }, cond: '6분 40초 생존'
    },
    {
      id: 'miru', name: '미루', species: '가면올빼미', weapon: 'bell',
      sig: { stat: 'r', mul: 1.4, label: '범위 1.4배' },
      base: { maxHp: 110, speed: 150, magnet: 60, might: 1.1 },
      skill: {
        id: 'beaconplant', name: '등불 심기', cd: 35,
        dur: 8, radius: 100, tick: 0.5, dmgBase: 8, dmgPerLv: 1.5, slow: 0.4,
        auto: { radius: 100, count: 8 }
      },
      unlock: { wins: 1, runs: 20 }, cond: '완주 1회 또는 20판'
    }
  ];

  const byId = LW.CHAR_BY_ID = Object.create(null);
  let i;
  for (i = 0; i < LW.CHARACTERS.length; i++) byId[LW.CHARACTERS[i].id] = LW.CHARACTERS[i];

  // 자동 검사(autotest)에서만 char=id 매개변수를 듣는다. 그 캐릭터는 해금을 건너뛴다.
  function forcedId() {
    const params = LW.params, run = LW.game;
    if (run && run.daily && run.mod.fixedChar && byId[run.daily.char]) return run.daily.char;      // 오늘의 도전 정해진 등불지기(해금을 건너뛴다)
    return params && params.autotest > 0 && params.char && byId[params.char] ? params.char : '';
  }

  // 해금 여부. 로컬 기록과 계정 기록 사본 중 큰 값으로 계산하고 저장하지 않는다.
  LW.charUnlocked = function (id) {
    const c = byId[id];
    if (!c) return false;
    const u = c.unlock;
    if (!u || forcedId() === id) return true;
    const r = LW.records, a = LW.account && LW.account.records ? LW.account.records() : null;
    let t = r.bestTime, w = r.wins, n = r.runs;
    if (a) {
      if (a.bestTimeMs / 1000 > t) t = a.bestTimeMs / 1000;
      if (a.wins > w) w = a.wins;
      if (a.runs > n) n = a.runs;
    }
    return (u.bestTime > 0 && t >= u.bestTime) || (u.wins > 0 && w >= u.wins) || (u.runs > 0 && n >= u.runs);
  };

  // 열린 캐릭터의 비트 마스크(CHARACTERS 순서). 판 시작과 끝을 비교해 새로 열린 캐릭터를 찾는다.
  LW.charUnlockMask = function () {
    let m = 0;
    for (let k = 0; k < LW.CHARACTERS.length; k++) if (LW.charUnlocked(LW.CHARACTERS[k].id)) m |= 1 << k;
    return m;
  };

  // 지금 쓰는 캐릭터. 잠겼거나 없는 id면 오렌이다.
  LW.curChar = function () {
    const id = forcedId() || (LW.settings ? LW.settings.char : 'oren');
    const c = byId[id];
    return c && LW.charUnlocked(c.id) ? c : byId.oren;
  };
})();
