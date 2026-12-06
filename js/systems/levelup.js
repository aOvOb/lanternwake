// 레벨업 후보 생성과 선택. 후보 버퍼와 카드 객체 3개는 미리 만들어 재사용한다(열 때 배열, 객체를 새로 만들지 않는다).
(function () {
  const STATE = LW.STATE;
  function mkCard() { return { type: '', id: '', name: '', color: '', tag: '', desc: '' }; }
  const levelup = LW.levelup = {
    cands: [mkCard(), mkCard(), mkCard()],   // 화면에 보이는 카드 {type, id, name, color, tag, desc}
    n: 0,                                    // 카드 수(1~3)
    focus: 0,
    openedAt: 0,
    rerollsLeft: 0,                          // 이번 판에 남은 다시 뽑기 횟수(재주 "다시 뽑기", 판 시작 때 정한다)
    rerollsUsed: 0
  };

  function fmt(v) { return String(Math.round(v * 100) / 100); }

  // 다음 레벨에서 바뀌는 수치 한 줄(주무기 보너스를 곱한 값)
  function weaponDiff(def, lv) {
    const a = LW.weaponRow(def, lv), b = LW.weaponRow(def, lv + 1);
    let out = '';
    const keys = def.keys;
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (a[k] !== b[k]) out += (out ? ', ' : '') + def.labels[k] + ' ' + fmt(a[k]) + '→' + fmt(b[k]);
    }
    return out;
  }

  // 후보 풀 버퍼: 종류(0 무기, 1 패시브), 정의, 현재 레벨(0이면 새 항목), 가중치
  const MAXP = 32;
  const pType = new Int8Array(MAXP), pLv = new Int8Array(MAXP), pW = new Float32Array(MAXP), pDef = new Array(MAXP);
  let pn = 0;
  function addCand(type, def, lv, w) {
    if (pn >= MAXP) return;
    pType[pn] = type; pDef[pn] = def; pLv[pn] = lv; pW[pn] = w; pn++;
  }

  // 보유 무기 중 최대 레벨 미만, 슬롯이 남았으면 아직 없는 무기. 보유 1.5, 새 항목 1.0
  function buildPool() {
    const run = LW.game, list = run.weapons;
    let i, j;
    pn = 0;
    for (i = 0; i < list.length; i++) {
      const weapon = list[i];
      if (weapon.lv >= weapon.def.maxLv || weapon.evolved) continue;
      addCand(0, weapon.def, weapon.lv, 1.5);
    }
    if (list.length < run.mod.slots) {     // 오늘의 도전 한 자루는 slots가 1이다
      for (i = 0; i < LW.WEAPONS.length; i++) {
        const def = LW.WEAPONS[i];
        let owned = false;
        for (j = 0; j < list.length; j++) if (list[j].def === def) owned = true;
        if (!owned) addCand(0, def, 0, 1.0);
      }
    }
    const pl = run.passives;
    for (i = 0; i < pl.length; i++) {
      if (pl[i].lv >= pl[i].def.maxLv) continue;
      addCand(1, pl[i].def, pl[i].lv, 1.5);
    }
    if (pl.length < LW.PASSIVE_SLOTS) {
      for (i = 0; i < LW.PASSIVES.length; i++) {
        const pd = LW.PASSIVES[i];
        let own = false;
        for (j = 0; j < pl.length; j++) if (pl[j].def === pd) own = true;
        if (!own) addCand(1, pd, 0, 1.0);
      }
    }
  }

  // 후보 i를 카드 c에 채운다
  function fillCard(c, i) {
    const def = pDef[i], lv = pLv[i];
    c.type = pType[i] === 0 ? 'weapon' : 'passive';
    c.id = def.id; c.name = def.name; c.color = def.color;
    if (lv > 0) {
      c.tag = 'Lv ' + lv + ' → ' + (lv + 1);
      c.desc = pType[i] === 0 ? weaponDiff(def, lv) : def.desc;
    } else {
      c.tag = '새로 얻음';
      c.desc = pType[i] === 0 ? '레벨 1' : def.desc;
    }
  }

  // 후보 풀을 다시 만들어 카드를 채운다(열 때와 다시 뽑을 때 같은 경로)
  function rollCards() {
    let i;
    buildPool();
    if (pn === 0) {
      const h = levelup.cands[0];
      h.type = 'heal'; h.id = 'oil'; h.name = '등잔 기름'; h.color = '#ffd34d'; h.tag = '회복'; h.desc = '불 ' + LW.meta.snap.oilHeal + ' 회복';
      levelup.n = 1;
    } else {
      // 중복 없이 최대 3개. 뽑은 항목은 맨 뒤 항목으로 덮어 뺀다.
      levelup.n = 0;
      while (levelup.n < 3 && pn > 0) {
        let total = 0;
        for (i = 0; i < pn; i++) total += pW[i];
        let r = LW.randCard() * total, pick = pn - 1;
        for (i = 0; i < pn; i++) { r -= pW[i]; if (r < 0) { pick = i; break; } }
        fillCard(levelup.cands[levelup.n++], pick);
        const last = --pn;
        pType[pick] = pType[last]; pDef[pick] = pDef[last]; pLv[pick] = pLv[last]; pW[pick] = pW[last];
      }
    }
  }

  levelup.open = function () {
    const run = LW.game;
    rollCards();
    levelup.focus = 0;
    levelup.openedAt = performance.now();
    run.setState(STATE.LEVELUP);
    LW.input.onOverlayOpen();
    LW.audio.levelup();
  };

  // 다시 뽑기(재주 c6): 같은 후보 풀에서 카드를 다시 뽑는다. 카드 난수(LW.randCard)를 쓴다.
  // 레벨업 창에서만, 횟수가 남았고 카드가 실제 후보일 때만 된다(후보가 없어 회복 카드만 있으면 안 된다). 성공하면 true.
  levelup.reroll = function () {
    if (LW.game.state !== STATE.LEVELUP || levelup.rerollsLeft <= 0 || levelup.cands[0].type === 'heal') return false;
    levelup.rerollsLeft--; levelup.rerollsUsed++;
    rollCards();
    levelup.focus = 0;
    levelup.openedAt = performance.now();
    LW.input.onOverlayOpen();             // 새 카드가 뜬 뒤에도 입력 잠금 시간을 다시 둔다(버튼, R 키 어느 경로든 걸린다)
    return true;
  };

  levelup.choose = function (i) {
    const run = LW.game;
    if (run.state !== STATE.LEVELUP || i < 0 || i >= levelup.n) return;
    const c = levelup.cands[i];
    if (c.type === 'weapon') {
      const list = run.weapons;
      let found = null;
      for (let k = 0; k < list.length; k++) if (list[k].def.id === c.id) found = list[k];
      if (found) found.lv++;
      else list.push(LW.makeWeapon(c.id, list.length));
    } else if (c.type === 'passive') {
      const pl = run.passives;
      let pf = null;
      for (let q = 0; q < pl.length; q++) if (pl[q].def.id === c.id) pf = pl[q];
      if (pf) pf.lv++;
      else pl.push({ def: LW.PASSIVE_BY_ID[c.id], lv: 1 });
    } else if (c.type === 'heal') {
      const player = LW.player;
      player.hp = Math.min(player.maxHp, player.hp + LW.meta.snap.oilHeal);
    }
    LW.player.recomputeStats();
    run.pending--;
    if (run.pending > 0) levelup.open();      // 여러 레벨을 넘었으면 창이 연속으로 뜬다
    else {
      run.setState(STATE.PLAYING);
      // 창이 뜨면 갱신이 멈추므로 월드 연출은 선택을 마치고 PLAYING으로 돌아올 때 낸다: 빛 기둥, 충격파, 위로 오르는 별
      const player = LW.player, effects = LW.effects, FX_ID = LW.FX.ID;
      effects.emit(FX_ID.PILLAR_GOLD, player.x, player.y + 14 - 64 * 1.6, 0, 0);
      effects.ring(player.x, player.y, 10, 130, 0.5, 0);
      effects.emit(FX_ID.STAR_GOLD16, player.x, player.y, 0, 0);
    }
  };

  // ===== 상자 =====
  // 일반 상자: 진화 가능한 무기가 있으면 그중 하나를 진화, 없으면 보유 항목 하나를 레벨업, 그것도 없으면 HP 30 회복.
  // 보스 상자는 이 판정을 3회 반복한다. 결과는 CHEST 창에 목록으로 보여준다.
  // 결과 칸 3개(보스 상자의 최대 굴림 수)를 미리 만들어 재사용한다. 열 때 객체를 만들지 않는다.
  const chest = LW.chest = { results: [{ text: '', color: '', evo: false, id: '' }, { text: '', color: '', evo: false, id: '' }, { text: '', color: '', evo: false, id: '' }], n: 0, boss: false, openedAt: 0, evoGot: false };
  const evoBuf = [], itemBuf = [];

  function findEvolvable(out) {
    const run = LW.game, list = run.weapons;
    let i, j;
    out.length = 0;
    for (i = 0; i < list.length; i++) {
      const weapon = list[i];
      if (weapon.evolved || weapon.lv < LW.EVO_LV) continue;
      const evo = LW.EVO_BY_WEAPON[weapon.def.id];
      if (!evo) continue;
      for (j = 0; j < run.passives.length; j++) {
        if (run.passives[j].def.id === evo.passive && run.passives[j].lv >= 1) { out.push(weapon); break; }
      }
    }
    return out;
  }
  chest.hasEvolvable = function () { return findEvolvable(evoBuf).length > 0; };

  function addResult(text, color, evo, id) {
    const r = chest.results[chest.n++];
    r.text = text; r.color = color; r.evo = evo; r.id = id;
  }

  function rollOne() {
    const run = LW.game, player = LW.player;
    let i;
    const evs = findEvolvable(evoBuf);
    if (evs.length > 0) {
      const weapon = evs[(LW.randCard() * evs.length) | 0], evo = LW.EVO_BY_WEAPON[weapon.def.id];
      const from = weapon.def.name;
      weapon.evolved = true; weapon.evo = evo; weapon.cdLeft = 0.2; weapon.phaseLeft = 0.2; weapon.on = false; weapon.burstLeft = 0; weapon.volley = 0;
      addResult('진화! ' + from + ' → ' + evo.name, evo.color, true, evo.id);
      chest.evoGot = true;
      return;
    }
    itemBuf.length = 0;
    for (i = 0; i < run.weapons.length; i++) {
      if (run.weapons[i].lv < run.weapons[i].def.maxLv && !run.weapons[i].evolved) itemBuf.push(run.weapons[i]);
    }
    for (i = 0; i < run.passives.length; i++) {
      if (run.passives[i].lv < run.passives[i].def.maxLv) itemBuf.push(run.passives[i]);
    }
    if (itemBuf.length > 0) {
      const it = itemBuf[(LW.randCard() * itemBuf.length) | 0];
      const nm = it.evo ? it.evo.name : it.def.name;
      addResult(nm + ' Lv ' + it.lv + ' → ' + (it.lv + 1), it.def.color, false, it.evo ? it.evo.id : it.def.id);
      it.lv++;
      return;
    }
    player.hp = Math.min(player.maxHp, player.hp + LW.meta.snap.oilHeal);
    addResult('불 ' + LW.meta.snap.oilHeal + ' 회복', '#ffd34d', false, 'oil');
  }

  chest.open = function (boss) {
    const run = LW.game, rolls = boss ? 3 : 1;
    chest.n = 0;
    chest.boss = !!boss;
    chest.evoGot = false;
    for (let i = 0; i < rolls; i++) {
      rollOne();
      LW.player.recomputeStats();
    }
    run.chestsOpened++;
    chest.openedAt = performance.now();
    run.setState(STATE.CHEST);
    LW.input.onOverlayOpen();
    LW.audio.chest();
  };

  chest.close = function () {
    const run = LW.game;
    if (run.state !== STATE.CHEST) return;
    run.setState(STATE.PLAYING);
    // 진화를 얻었으면 PLAYING으로 돌아올 때 빛 기둥, 번쩍임, 충격파 두 겹, 흔들림
    if (chest.evoGot) {
      chest.evoGot = false;
      const player = LW.player, effects = LW.effects, FX_ID = LW.FX.ID;
      effects.emit(FX_ID.PILLAR_GOLD, player.x, player.y + 14 - 64 * 1.6, 0, 0);
      effects.emit(FX_ID.FLARE_GOLD, player.x, player.y, 0, 0);
      effects.ring(player.x, player.y, 10, 120, 0.5, 0);
      effects.ring(player.x, player.y, 10, 190, 0.7, 0);
      effects.shake(2, 0.3);
    }
  };
})();
