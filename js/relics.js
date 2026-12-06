// 유물 상태와 판 적용 계산(DESIGN-160-RELICS.md 5.1, 6.1). 데이터는 js/data/relics.js(LW.RELICS)에 있다.
// 유물은 서버 장부가 원본이다(가진 목록은 LW.account.relicsHave()). 장착(최대 2개)은 이 기기에만 저장한다(LW.settings.relicEq).
// 판 진행 코드는 snap의 숫자 칸만 읽는다. 이 모듈은 LW.rand, LW.fxRand를 부르지 않고, 로딩 때 부수 효과가 없다.
(function () {
  const R = LW.RELICS;

  // 판 값. 모든 칸을 처음부터 가진 객체 하나이고 begin이 값만 다시 채운다(판 중에 칸을 더하거나 지우지 않는다).
  // 유물이 없는 판의 값은 0이고 lightTime은 지금 봉화 값과 같다(x + 0, dt / 2.0은 지금과 비트 단위로 같다).
  // oil, invuln, candleEvery, eliteOil, rerolls는 칸을 두지 않고 begin이 받은 metaSnap에 더한다.
  const snap = {
    on: false, n: 0, id0: '', id1: '',
    hp: 0, regen: 0, speed: 0, magnet: 0,
    brazierFire: 0, brazierLife: 0, lightTime: 2, thiefHold: 0,
    flameLife: 0, flameBonus: 0, itemLife: 0, startCandle: false,
    heart: 0, heartUsed: false
  };

  function lightTimeBase() {
    const LANTERN = LW.LANTERN;
    return LANTERN && LANTERN.brazier && LANTERN.brazier.lightTime > 0 ? LANTERN.brazier.lightTime : 2;
  }

  function clear() {
    snap.on = false; snap.n = 0; snap.id0 = ''; snap.id1 = '';
    snap.hp = 0; snap.regen = 0; snap.speed = 0; snap.magnet = 0;
    snap.brazierFire = 0; snap.brazierLife = 0; snap.lightTime = lightTimeBase(); snap.thiefHold = 0;
    snap.flameLife = 0; snap.flameBonus = 0; snap.itemLife = 0; snap.startCandle = false;
    snap.heart = 0; snap.heartUsed = false;
  }

  // 쉼표로 이은 id 문자열에서 아는 id만, 겹침 없이, 최대 max개 남긴다. 문자열이 아니면 빈 목록이다.
  function parseIds(s, max) {
    const out = [];
    let parts, i, id;
    if (typeof s !== 'string' || !s) return out;
    parts = s.split(',');
    for (i = 0; i < parts.length && out.length < max; i++) {
      id = parts[i];
      if (R.BY_ID[id] && out.indexOf(id) < 0) out.push(id);
    }
    return out;
  }

  function owned(id) {
    const have = LW.relics.have();
    return have.indexOf(id) >= 0;
  }

  LW.relics = {
    snap: snap,

    // 서버가 준 가진 목록(LW.account.relicsHave()). 로그아웃했거나 서버가 유물을 모르면 빈 목록이다.
    have: function () {
      const account = LW.account;
      return account && account.relicsHave ? account.relicsHave() : [];
    },

    // 저장된 장착 목록에서 지금 가진 것만 남긴 새 배열(최대 equipMax개). 화면과 판 시작 때만 부른다.
    equipped: function () {
      const saved = parseIds(LW.settings && LW.settings.relicEq, R.LIST.length), have = LW.relics.have(), out = [];
      let i;
      for (i = 0; i < saved.length && out.length < R.equipMax; i++) if (have.indexOf(saved[i]) >= 0) out.push(saved[i]);
      return out;
    },

    // 끼거나 뺀다. 가진 유물만 끼고, equipMax개가 찼으면 끼지 않는다. 바뀌었으면 true.
    toggle: function (id) {
      const cur = LW.relics.equipped(), at = cur.indexOf(id);
      if (at >= 0) cur.splice(at, 1);
      else if (!R.BY_ID[id] || !owned(id) || cur.length >= R.equipMax) return false;
      else cur.push(id);
      LW.settings.relicEq = cur.join(',');
      LW.saveSettings();
      return true;
    },

    // 판 시작 때 snap을 채운다. run.newRun에서 LW.meta.begin 바로 다음에 부른다(meta.begin이 metaSnap을 처음으로 돌리므로 순서를 지킨다).
    // pure(맨몸 도전)이면 아무것도 켜지 않는다. forced가 문자열이면(자동 검사의 &relics=) 저장소와 가진 목록을 보지 않고 그 id를 쓴다.
    begin: function (pure, metaSnap, forced) {
      clear();
      if (pure) return snap;
      const ids = typeof forced === 'string' ? parseIds(forced, R.equipMax) : LW.relics.equipped();
      let i, fx;
      if (!ids.length) return snap;
      snap.on = true; snap.n = ids.length; snap.id0 = ids[0]; snap.id1 = ids.length > 1 ? ids[1] : '';
      for (i = 0; i < ids.length; i++) {
        fx = R.BY_ID[ids[i]].fx;
        if (fx.hp) snap.hp += fx.hp;
        if (fx.regen) snap.regen += fx.regen;
        if (fx.speed) snap.speed += fx.speed;
        if (fx.magnet) snap.magnet += fx.magnet;
        if (fx.brazierFire) snap.brazierFire += fx.brazierFire;
        if (fx.brazierLife) snap.brazierLife += fx.brazierLife;
        if (fx.lightTime && fx.lightTime < snap.lightTime) snap.lightTime = fx.lightTime;
        if (fx.thiefHold) snap.thiefHold += fx.thiefHold;
        if (fx.flameLife) snap.flameLife += fx.flameLife;
        if (fx.flameBonus) snap.flameBonus += fx.flameBonus;
        if (fx.itemLife) snap.itemLife += fx.itemLife;
        if (fx.startCandle) snap.startCandle = true;
        if (fx.heart) snap.heart += fx.heart;
        if (metaSnap) {
          if (fx.oil) metaSnap.oilHeal += fx.oil;
          if (fx.invuln) metaSnap.invuln += fx.invuln;
          if (fx.candleEvery) metaSnap.candleEvery += fx.candleEvery;
          if (fx.eliteOil) metaSnap.eliteOil += fx.eliteOil;
          if (fx.rerolls) metaSnap.rerolls += fx.rerolls;
        }
      }
      return snap;
    },

    // recomputeStats가 LW.meta.applyStats(P) 다음 줄에서 부른다. 능력치 4종(불 최대치, 재생, 이동 속도, 보석 끌어오는 거리)만 더한다.
    applyStats: function (player) {
      if (!snap.on) return;
      player.maxHp += snap.hp;
      player.regen += snap.regen;
      player.moveMul += snap.speed;
      player.magnet += 60 * snap.magnet;        // 성장의 보석 거리와 같은 기준(기본 60)에 더한다
    }
  };
})();
