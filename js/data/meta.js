// 성장 요소 데이터와 공식(DESIGN-META.md). 불씨(재화), 빛(계정 경험치), 등불 밝기(계정 레벨 1~30), 강화 8종, 재주 30칸.
// 브라우저 전용 API를 쓰지 않아 Node에서도 읽을 수 있다. tools/gen-bounds.js가 이 파일을 읽어 server/bounds.json의 meta 영역을 만든다.
// 서버는 효과 수치를 모른다. 비용, 앞 칸, 불씨 배율, 지급 공식만 안다. 밸런스 조정은 이 파일에서만 한다(M 단계).
// 성장 상태: { coins 불씨, xp 누적 빛, up: { 강화id: 단계 }, tree: [재주id], treeRev }
(function () {
  const RULES = LW.META = {};

  RULES.minVersion = '1.1.0';       // 이 버전부터 지급한다(서버)
  RULES.dailyCoinCap = 10000;       // 하루 지급 상한(서버)
  RULES.guestRunCap = 50;           // 계정당 평생 받는 게스트 판 수(서버)

  // 판 결과로 얻는 불씨(1.2), 빛(3장) 공식의 상수
  RULES.earn = { timeDiv: 10, killDiv: 40, killCap: 100, elite: 8, boss: 25, win: 60, dawn: 40 };
  RULES.lux = { timeDiv: 3, win: 50, dawn: 30 };
  // 밝기 n에서 n+1로 가는 데 필요한 빛 = lvBase + lvStep x n
  RULES.lvMax = 30; RULES.lvBase = 20; RULES.lvStep = 20;
  RULES.coinMul = { c2: 1.1 };      // 재주가 불씨에 곱하는 배율

  // 강화 8종(2장). key는 능력치 이름, per는 단계당 효과, costs는 1~5단계 비용.
  // key 뜻: hp 최대 HP, might 피해(+비율), cool 쿨다운(-비율), speed 이동 속도(+비율), area 범위(+비율),
  // regen 재생(/초), magnet 끌어오는 거리(기본 60에 대한 비율), oil 등잔 기름 회복(+HP)
  RULES.UP = [
    { id: 'hp', name: '굳센 몸', per: 4, unit: '불 최대치', costs: [50, 110, 200, 330, 510] },
    { id: 'might', name: '날 선 부리', per: 0.02, unit: '피해', costs: [80, 170, 310, 500, 740] },
    { id: 'cool', name: '빠른 손', per: 0.01, unit: '쿨다운', costs: [80, 170, 310, 500, 740] },
    { id: 'speed', name: '가벼운 날개', per: 0.01, unit: '이동 속도', costs: [50, 110, 200, 330, 510] },
    { id: 'area', name: '넓은 불빛', per: 0.02, unit: '범위', costs: [50, 110, 200, 330, 510] },
    { id: 'regen', name: '숨 고르기', per: 0.01, unit: '재생', costs: [50, 110, 200, 330, 510] },
    { id: 'magnet', name: '밝은 눈', per: 0.04, unit: '끌어오는 거리', costs: [20, 60, 130, 230, 360] },
    { id: 'oil', name: '넉넉한 기름', per: 1, unit: '등잔 기름 회복', costs: [20, 60, 130, 230, 360] }
  ];
  RULES.UP_MAX = 5;

  // 재주 30칸(4장). prev는 앞 칸 id(빈 문자열이면 맨 앞 칸), br은 갈래(a 불꽃, b 깃, c 살림, o h s m 캐릭터 가지), char는 캐릭터 가지의 캐릭터 id.
  // fx는 효과 수치(G1이 읽는다). 이름이 있는 키는 능력치에 더하고, 나머지는 판 시작 때 한 번 바꾸는 값이다.
  RULES.TREE = [
    { id: 'a1', br: 'a', prev: '', name: '달군 불씨', desc: '피해 +2%', fx: { might: 0.02 } },
    { id: 'a2', br: 'a', prev: 'a1', name: '번지는 빛', desc: '범위 +3%', fx: { area: 0.03 } },
    { id: 'a3', br: 'a', prev: 'a2', name: '오래 타는 불', desc: '지속 시간 +4%', fx: { duration: 0.04 } },
    { id: 'a4', br: 'a', prev: 'a3', name: '센 불길', desc: '피해 +3%', fx: { might: 0.03 } },
    { id: 'a5', br: 'a', prev: 'a4', name: '잦은 불티', desc: '쿨다운 -3%', fx: { cool: 0.03 } },
    { id: 'a6', br: 'a', prev: 'a5', name: '첫 불길', desc: '시작 무기를 Lv2로 시작', fx: { startLv: 2 } },
    { id: 'b1', br: 'b', prev: '', name: '두꺼운 솜털', desc: '불 최대치 +5', fx: { hp: 5 } },
    { id: 'b2', br: 'b', prev: 'b1', name: '가벼운 발', desc: '이동 속도 +2%', fx: { speed: 0.02 } },
    { id: 'b3', br: 'b', prev: 'b2', name: '든든한 깃', desc: '불 최대치 +5', fx: { hp: 5 } },
    { id: 'b4', br: 'b', prev: 'b3', name: '고른 숨', desc: '재생 +0.03/초', fx: { regen: 0.03 } },
    { id: 'b5', br: 'b', prev: 'b4', name: '재빠른 몸', desc: '맞은 뒤 무적 0.4초 > 0.45초', fx: { invuln: 0.05 } },
    { id: 'b6', br: 'b', prev: 'b5', name: '꺼지지 않는 불씨', desc: '판마다 한 번, 쓰러질 피해를 받으면 불 20%로 버티고 2초 무적', fx: { survive: 1 } },
    { id: 'c1', br: 'c', prev: '', name: '멀리 보는 눈', desc: '보석 끌어오는 거리 +10%', fx: { magnet: 0.10 } },
    { id: 'c2', br: 'c', prev: 'c1', name: '알뜰한 손', desc: '판 끝에 받는 불씨 +10%', fx: { coinMul: 1.1 } },
    { id: 'c3', br: 'c', prev: 'c2', name: '기름 한 방울 더', desc: '등잔 기름 회복 +3', fx: { oil: 3 } },
    { id: 'c4', br: 'c', prev: 'c3', name: '밝은 촛대', desc: '촛대가 생기는 간격 40초 > 36초', fx: { candleEvery: 36 } },
    { id: 'c5', br: 'c', prev: 'c4', name: '넉넉한 상자', desc: '엘리트가 기름을 떨굴 확률 50% > 65%', fx: { eliteOil: 0.65 } },
    { id: 'c6', br: 'c', prev: 'c5', name: '다시 뽑기', desc: '레벨업 카드를 판마다 2번 다시 뽑는다', fx: { rerolls: 2 } },
    { id: 'o1', br: 'o', char: 'oren', prev: '', name: '넓은 새벽', desc: '새벽 섬광 반경 160 > 180', fx: { radius: 180 } },
    { id: 'o2', br: 'o', char: 'oren', prev: 'o1', name: '긴 새벽빛', desc: '새벽 섬광 무적 1초 > 1.5초', fx: { invuln: 1.5 } },
    { id: 'o3', br: 'o', char: 'oren', prev: 'o2', name: '이른 새벽', desc: '새벽 섬광 쿨다운 40초 > 34초', fx: { cd: 34 } },
    { id: 'h1', br: 'h', char: 'hanui', prev: '', name: '깊은 서리', desc: '빙결 3초 > 3.5초(엘리트 1.5초 > 1.75초)', fx: { freeze: 3.5, freezeElite: 1.75 } },
    { id: 'h2', br: 'h', char: 'hanui', prev: 'h1', name: '매서운 바람', desc: '스킬 피해 +25%', fx: { dmgMul: 1.25 } },
    { id: 'h3', br: 'h', char: 'hanui', prev: 'h2', name: '잦은 날갯짓', desc: '쿨다운 50초 > 43초', fx: { cd: 43 } },
    { id: 's1', br: 's', char: 'sol', prev: '', name: '긴 질주', desc: '질주 0.3초 > 0.36초', fx: { dashDur: 0.36 } },
    { id: 's2', br: 's', char: 'sol', prev: 's1', name: '날 선 깃', desc: '스킬 피해 +25%', fx: { dmgMul: 1.25 } },
    { id: 's3', br: 's', char: 'sol', prev: 's2', name: '가쁜 숨', desc: '쿨다운 10초 > 8.5초', fx: { cd: 8.5 } },
    { id: 'm1', br: 'm', char: 'miru', prev: '', name: '오래 타는 등불', desc: '지속 8초 > 9.5초', fx: { dur: 9.5 } },
    { id: 'm2', br: 'm', char: 'miru', prev: 'm1', name: '넓은 등불 자리', desc: '반경 100 > 115', fx: { radius: 115 } },
    { id: 'm3', br: 'm', char: 'miru', prev: 'm2', name: '잦은 등불', desc: '쿨다운 35초 > 30초', fx: { cd: 30 } }
  ];

  const UP_BY_ID = RULES.UP_BY_ID = Object.create(null);
  const TREE_BY_ID = RULES.TREE_BY_ID = Object.create(null);
  let i;
  for (i = 0; i < RULES.UP.length; i++) UP_BY_ID[RULES.UP[i].id] = RULES.UP[i];
  for (i = 0; i < RULES.TREE.length; i++) TREE_BY_ID[RULES.TREE[i].id] = RULES.TREE[i];

  // 판 요약({timeMs, kills, elites, bosses, won, fullDawn})으로 불씨를 계산한다. mul은 1 또는 1.1(알뜰한 손). 정수만 쓴다.
  RULES.coinsOf = function (s, mul) {
    const enemy = RULES.earn, sec = Math.floor((s.timeMs || 0) / 1000);
    const base = Math.floor(sec / enemy.timeDiv) + Math.min(enemy.killCap, Math.floor((s.kills || 0) / enemy.killDiv)) +
      enemy.elite * (s.elites || 0) + enemy.boss * (s.bosses || 0) + (s.won ? enemy.win : 0) + (s.fullDawn ? enemy.dawn : 0);
    // 배율은 100분율 정수로 곱해 서버(파이썬)와 부동소수 오차 없이 같은 값이 나오게 한다
    return Math.floor(base * Math.round((mul || 1) * 100) / 100);
  };
  RULES.luxOf = function (s) {
    const l = RULES.lux, sec = Math.floor((s.timeMs || 0) / 1000);
    return Math.floor(sec / l.timeDiv) + (s.won ? l.win : 0) + (s.fullDawn ? l.dawn : 0);
  };
  // 밝기 L에 닿는 데 필요한 누적 빛(L은 1~lvMax). 밝기 1은 0
  RULES.xpToLevel = function (L) {
    const n = Math.max(1, Math.min(RULES.lvMax, Math.floor(L)));
    return (n - 1) * RULES.lvBase + RULES.lvStep * (n - 1) * n / 2;
  };
  RULES.levelOf = function (xp) {
    let L = 1;
    xp = Math.floor(xp) || 0;
    while (L < RULES.lvMax && xp >= RULES.xpToLevel(L + 1)) L++;
    return L;
  };
  // 밝기와 같은 수가 깃털 총수다
  RULES.feathersOf = function (xp) { return RULES.levelOf(xp); };

  RULES.upCost = function (id, lv) {   // lv 단계에서 lv+1 단계로 가는 비용. 끝이면 0
    const u = UP_BY_ID[id];
    return u && lv >= 0 && lv < RULES.UP_MAX ? u.costs[lv] : 0;
  };
  RULES.upTotalCost = function (up) {  // 산 강화의 비용 합
    let sum = 0, k, j;
    for (k = 0; k < RULES.UP.length; k++) {
      const lv = up && up[RULES.UP[k].id] || 0;
      for (j = 0; j < lv && j < RULES.UP_MAX; j++) sum += RULES.UP[k].costs[j];
    }
    return sum;
  };

  function int0(v) { v = Math.floor(Number(v)); return v > 0 && isFinite(v) ? v : 0; }

  // 모르는 id, 범위 밖 단계, 앞 칸 없는 재주를 걸러 낸 새 상태를 돌려준다(입력은 바꾸지 않는다)
  RULES.clean = function (st) {
    const out = { coins: 0, xp: 0, up: {}, tree: [], treeRev: 0 };
    if (!st || typeof st !== 'object') return out;
    out.coins = int0(st.coins); out.xp = int0(st.xp); out.treeRev = int0(st.treeRev);
    let k, lv;
    if (st.up && typeof st.up === 'object') {
      for (k = 0; k < RULES.UP.length; k++) {
        lv = Math.floor(Number(st.up[RULES.UP[k].id]));
        if (lv > 0) out.up[RULES.UP[k].id] = Math.min(RULES.UP_MAX, lv);
      }
    }
    if (Array.isArray(st.tree)) {
      const want = Object.create(null), have = Object.create(null);
      for (k = 0; k < st.tree.length; k++) if (typeof st.tree[k] === 'string') want[st.tree[k]] = true;
      for (k = 0; k < RULES.TREE.length; k++) {
        const t = RULES.TREE[k];   // 표는 앞 칸이 먼저 오는 순서다
        if (want[t.id] && (t.prev === '' || have[t.prev])) { have[t.id] = true; out.tree.push(t.id); }
      }
    }
    return out;
  };

  // 적용된 강화 단계 수와 재주 칸 수의 합(판 요약의 grow, 0이면 맨몸)
  RULES.growOf = function (st) {
    const c = RULES.clean(st);
    let sum = c.tree.length, k;
    for (k in c.up) sum += c.up[k];
    return sum;
  };

  // 밸런스 측정용 프리셋(9.1). mid의 캐릭터 가지는 charId의 3칸만 넣고, max와 max-tree는 30칸 전부다. 알 수 없는 이름이면 null(성장 없음)
  function allUp(n) { const o = {};
  let k; for (k = 0; k < RULES.UP.length; k++) o[RULES.UP[k].id] = n; return o; }
  function treeOf(pred) {
    const o = [];
    let k;
    for (k = 0; k < RULES.TREE.length; k++) if (pred(RULES.TREE[k])) o.push(RULES.TREE[k].id);
    return o;
  }
  function isCommon(t) { return !t.char; }
  RULES.PRESET_NAMES = ['mid', 'max', 'max-up', 'max-tree'];
  RULES.preset = function (name, charId) {
    let up = {}, tree = [];
    switch (name) {
      case 'mid':
        up = allUp(2); up.hp = 3; up.might = 3;
        tree = treeOf(function (t) { return (isCommon(t) && /^[abc][1-4]$/.test(t.id)) || t.char === charId; });
        break;
      case 'max': up = allUp(RULES.UP_MAX); tree = treeOf(function () { return true; }); break;
      case 'max-up': up = allUp(RULES.UP_MAX); break;
      case 'max-tree': tree = treeOf(function () { return true; }); break;
      default: return null;
    }
    return RULES.clean({ up: up, tree: tree });
  };
})();
