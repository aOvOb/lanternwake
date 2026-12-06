// 성장 상태와 판 적용 계산(DESIGN-META.md). 데이터와 공식은 js/data/meta.js(LW.META)에 있다.
// G0 단계: 상태 읽기와 쓰기, 판 시작 때 쓰는 값(snap), 능력치 적용(applyStats)만 둔다.
// 판 진행 코드는 아직 이 모듈을 부르지 않는다. snap.on이 거짓이면 applyStats는 아무것도 바꾸지 않는다.
(function () {
  const RULES = LW.META;
  let guest = null;   // 게스트 성장 사본(저장소에서 한 번 읽는다)

  // 성장 0일 때의 판 값. 기본값은 지금 게임의 값과 같다(등잔 기름 30, 무적 LW.INVULN, 촛대 40초, 엘리트 기름 50%).
  // 유물(js/relics.js)이 판 시작 때 oilHeal, invuln, candleEvery, eliteOil, rerolls에 값을 더할 수 있다(meta.begin 바로 뒤).
  // 값은 판 시작 때만 채우므로 갱신 루프에서 할당하지 않는다.
  const snap = {
    on: false, grow: 0, up: {}, tree: {},
    has: function (id) { return this.tree[id] === true; },
    oilHeal: 30, invuln: 0.4, candleEvery: 40, eliteOil: 0.5, rerolls: 0
  };

  function clear() {
    let k;
    for (k in snap.up) delete snap.up[k];
    for (k in snap.tree) delete snap.tree[k];
    snap.on = false; snap.grow = 0;
    snap.oilHeal = 30; snap.invuln = LW.INVULN || 0.4; snap.candleEvery = 40; snap.eliteOil = 0.5; snap.rerolls = 0;
  }

  LW.meta = {
    snap: snap,

    // 계정 성장(서버 사본 + 예상 불씨 - 못 올린 구매)을 쓰는 상태인가. 로그아웃했거나 meta 가 없는 옛 서버면 거짓이다.
    accountActive: function () {
      const account = LW.account;
      return !!(account && account.metaActive && account.metaActive());
    },
    // 게스트 성장(이 기기 저장소). 로그인 상태에서도 아직 옮기지 못한 게스트 성장을 읽을 때 쓴다.
    guestState: function () {
      if (!guest) guest = RULES.clean(LW.storage.loadMeta());
      return guest;
    },
    // 지금 쓰는 성장 상태: 로그인 상태면 계정 사본, 아니면 게스트 성장. 바뀌지 않으면 같은 객체를 돌려준다.
    cur: function () {
      return LW.meta.accountActive() ? LW.account.metaView() : LW.meta.guestState();
    },
    // 게스트 성장을 바꾸고 저장한다(정리한 사본을 쓴다)
    setGuest: function (st) {
      guest = RULES.clean(st);
      LW.storage.saveMeta(guest);
      return guest;
    },
    // 구매와 재주 배우기를 적는다. 계정 상태면 못 올린 구매로 적어 서버에 올리고, 아니면 게스트 성장에 쓴다.
    set: function (st) {
      return LW.meta.accountActive() ? LW.account.setMetaWant(st) : LW.meta.setGuest(st);
    },
    // 게스트 성장과 게스트 판 기록을 비운다(계정에 합친 뒤)
    clearGuest: function () {
      guest = RULES.clean(null);
      LW.storage.saveMeta(guest);
      LW.storage.saveGuestRuns([]);
    },

    // 판 시작 때 성장을 snap에 복사한다. 판 도중 상태가 바뀌어도 능력치는 변하지 않는다.
    // pure가 참(맨몸 도전)이거나 성장이 0이면 on은 거짓이고 값은 성장 0과 같다. st를 안 주면 cur()를 쓴다.
    begin: function (st, pure) {
      clear();
      const c = RULES.clean(st || LW.meta.cur());
      let k, t, fx, i;
      const grow = RULES.growOf(c);
      if (pure || grow === 0) return snap;
      snap.on = true; snap.grow = grow;
      for (k in c.up) snap.up[k] = c.up[k];
      for (i = 0; i < c.tree.length; i++) {
        t = RULES.TREE_BY_ID[c.tree[i]]; fx = t.fx;
        snap.tree[t.id] = true;
        if (fx.oil) snap.oilHeal += fx.oil;
        if (fx.invuln && t.br === 'b') snap.invuln += fx.invuln;
        if (fx.candleEvery) snap.candleEvery = fx.candleEvery;
        if (fx.eliteOil) snap.eliteOil = fx.eliteOil;
        if (fx.rerolls) snap.rerolls = fx.rerolls;
      }
      snap.oilHeal += snap.up.oil || 0;
      return snap;
    },

    // 판 끝에 받는 불씨 배율(알뜰한 손). 성장이 꺼진 판은 재주가 없으므로 1이다.
    coinMul: function () { return snap.tree.c2 === true ? RULES.coinMul.c2 : 1; },

    // recomputeStats가 캐릭터 기본값을 넣은 직후, 패시브 앞에서 부른다. 피해, 쿨다운, 범위는 패시브처럼 더한다(곱하지 않는다).
    applyStats: function (player) {
      if (!snap.on) return;
      const s = player.stats, up = snap.up;
      let id, t, fx;
      player.maxHp += 4 * (up.hp || 0);
      s.might += 0.02 * (up.might || 0);
      s.cooldown -= 0.01 * (up.cool || 0);
      player.moveMul += 0.01 * (up.speed || 0);
      s.area += 0.02 * (up.area || 0);
      player.regen += 0.01 * (up.regen || 0);
      player.magnet += 60 * 0.04 * (up.magnet || 0);
      for (id in snap.tree) {
        t = RULES.TREE_BY_ID[id]; fx = t.fx;
        if (t.char) continue;   // 캐릭터 가지는 스킬 사본에서 쓴다(G1)
        if (fx.might) s.might += fx.might;
        if (fx.cool) s.cooldown -= fx.cool;
        if (fx.area) s.area += fx.area;
        if (fx.duration) s.duration += fx.duration;
        if (fx.hp) player.maxHp += fx.hp;
        if (fx.speed) player.moveMul += fx.speed;
        if (fx.regen) player.regen += fx.regen;
        if (fx.magnet) player.magnet += 60 * fx.magnet;
      }
    }
  };
})();
