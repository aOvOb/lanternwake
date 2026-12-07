// 도감 관찰(DESIGN-140-CODEX.md 7장). 판 상태(g)를 읽기만 하고, 도감 모듈(LW.codex)의 mark를 부른다.
// 난수를 쓰지 않고 판 상태를 바꾸지 않는다. poll은 game.js의 frame()이 PLAYING일 때 30프레임마다 부른다.
// 종류별 처치는 LW.killEnemy가 LW.codex.markKill로 직접 알린다(이 파일을 거치지 않는다).
(function () {
  const REVEAL_LV = 4;    // 짝 패시브 없이 조합이 공개되는 무기 레벨(1.4.1, 진화 조건 Lv6보다 두 단계 낮춰 짝 패시브를 고를 시간을 준다)

  // deps: codex(상태 모듈), data(LW.CODEX), evolutions, enabled()(도감을 쓰는 실행인지), on()(이번 판을 기록하는지), charId()(지금 캐릭터 id)
  function createCodexWatch(deps) {
    const cx = deps.codex, D = deps.data, EVO = deps.evolutions;
    const weaponBit = Object.create(null), passiveBit = Object.create(null), meetBit = Object.create(null);
    const evoOf = Object.create(null);           // 기반 무기 id로 진화 번호를 찾는다
    const evoPassive = [], evoReveal = [], evoDone = [];
    let i;
    for (i = 0; i < D.ENTRIES.length; i++) {
      const e = D.ENTRIES[i];
      if (e.group === 'weapon') weaponBit[e.ref] = e.bit;
      else if (e.group === 'passive') passiveBit[e.ref] = e.bit;
      else if (e.group === 'boss') meetBit[e.ref] = e.bit;
    }
    for (i = 0; i < EVO.length; i++) {
      evoOf[EVO[i].weapon] = i;
      evoPassive.push(EVO[i].passive);
      evoReveal.push(cx.bitOf('evo', EVO[i].id, false));
      evoDone.push(cx.bitOf('evo', EVO[i].id, true));
    }
    const roadChest = cx.bitOf('road', 'chest', false), roadCandle = cx.bitOf('road', 'candle', false);
    const roadOil = cx.bitOf('road', 'oil', false), roadBell = cx.bitOf('road', 'bell', false);
    const roadLight = cx.bitOf('road', 'light', false), roadBrazier = cx.bitOf('road', 'brazier', false);
    const roadFlame = cx.bitOf('road', 'flamepick', false);
    const roadGloom = cx.bitOf('road', 'gloom', false), noteGloom = cx.bitOf('note', '11', false);
    let seenN = 0;                                // run.bossesSeen에서 이미 본 칸 수

    // 판 시작(run.newRun 끝). 기록하는 판이 아니면 도감을 읽지도 쓰지도 않는다.
    function begin() {
      seenN = 0;
      if (!deps.enabled()) return;
      cx.beginRun(deps.charId(), deps.on());
    }

    // 무기, 패시브, 진화, 보스 만남, 등불과 길을 한 번 훑는다. 할당 없음(무기 6개 이하, 패시브 6개 이하의 이중 반복).
    function poll(run) {
      if (!cx.recording()) return;
      const ws = run.weapons, ps = run.passives;
      let a, b;
      for (a = 0; a < ws.length; a++) {
        const weapon = ws[a], id = weapon.def.id;
        const wb = weaponBit[id];
        if (wb !== undefined) cx.mark(wb);
        const k = evoOf[id];
        if (k === undefined) continue;
        if (weapon.evolved) {
          cx.mark(evoReveal[k]);
          cx.mark(evoDone[k]);
        } else if (weapon.lv >= REVEAL_LV) {
          cx.mark(evoReveal[k]);
        } else {
          for (b = 0; b < ps.length; b++) {
            if (ps[b].def.id === evoPassive[k] && ps[b].lv >= 1) { cx.mark(evoReveal[k]); break; }
          }
        }
      }
      for (b = 0; b < ps.length; b++) {
        const pb = passiveBit[ps[b].def.id];
        if (pb !== undefined) cx.mark(pb);
      }
      const bs = run.bossesSeen;
      for (; seenN < bs.length; seenN++) {
        const mb = meetBit[bs[seenN]];
        if (mb !== undefined) cx.mark(mb);
      }
      if (run.chestsOpened > 0) cx.mark(roadChest);
      const ms = run.mapStats, ls = run.lanternStats;
      if (ms.candleBroken > 0) cx.mark(roadCandle);
      if (ms.oil > 0) cx.mark(roadOil);
      if (ms.bell > 0) cx.mark(roadBell);
      if (ms.light > 0) cx.mark(roadLight);
      if (ls.brazierLit > 0) cx.mark(roadBrazier);
      if (ls.fireRecovered > 0) cx.mark(roadFlame);
      if (run.map === 'gloom') cx.mark(roadGloom);
    }

    // 판 끝(run.end). 마지막으로 한 번 훑고, 판 끝 보장과 수첩 평가와 저장을 한다.
    function finish(run) {
      if (!cx.recording()) return;
      poll(run);
      if (run.won && run.map === 'gloom') cx.mark(noteGloom);      // 그믐 숲에서 새벽을 맞음
      cx.endRun(deps.charId(), !!run.won);
    }

    return { begin: begin, poll: poll, finish: finish };
  }

  LW.createCodexWatch = createCodexWatch;
  // 자동 검사에서는 &codex=1일 때만 도감을 쓴다(결정론 유지). 기록하는 판은 &codex=1이거나 시험 매개변수가 없는 실제 판이다.
  LW.codexWatch = createCodexWatch({
    codex: LW.codex, data: LW.CODEX, evolutions: LW.EVOLUTIONS,
    enabled: function () { return !LW.AUTOTEST || LW.params.codex; },
    on: function () { return LW.params.codex || (!LW.params.cheat && !LW.AUTOTEST); },
    charId: function () { return LW.curChar().id; }
  });
})();
