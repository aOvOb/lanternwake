// 맵 런타임(DESIGN-170-MAPS.md 2장). 판을 시작할 때 LW.maps.begin(id)가 LW.LANTERN의 표를 제자리에서 덮어쓴다.
// braziers.js, enemies.js, collision.js, render.js, relics.js는 LW.LANTERN.brazier 같은 표를 참조로 쥐고 있어서 객체를 바꿔 끼우지 않고 값만 쓴다.
// 맵 값이 있는 키는 그 값, 없는 키는 페이지를 열 때 복사해 둔 원래 값이다. 난수를 쓰지 않으므로 기본 맵에서는 같은 숫자를 다시 쓰기만 한다.
(function () {
  const MAPS = LW.MAPS, LANTERN = LW.LANTERN;
  // 원래 값(얕은 복사면 충분하다. 값은 숫자이고, 배열 키는 아무도 바꾸지 않는다)
  const orig = { brazier: Object.assign({}, LANTERN.brazier), thief: Object.assign({}, LANTERN.thief) };

  function overwrite(dst, base, over) {
    for (const k in base) dst[k] = over && over[k] !== undefined ? over[k] : base[k];
  }

  const maps = LW.maps = {
    id: MAPS.def,
    cur: MAPS[MAPS.def],
    // 맵 id가 표에 있으면 그대로, 아니면 기본 맵
    valid: function (id) { return MAPS.order.indexOf(id) >= 0 ? id : MAPS.def; },
    // 이 맵의 웨이브 표. 맵에 표가 없으면 기본 LW.WAVES다.
    waves: function () { return maps.cur.waves || LW.WAVES; },
    // 해금 여부. 맵에 unlock이 없으면 항상 열려 있다. wins는 승리 횟수다(maps.wins()).
    unlocked: function (id, wins) {
      const m = MAPS[maps.valid(id)];
      return !m.unlock || wins >= m.unlock.wins;
    },
    // 승리 횟수. 도감의 해금 판정과 같게 이 기기의 기록과 로그인 계정의 서버 기록 사본 중 큰 값을 쓴다(새 저장 필드는 없다).
    wins: function () {
      const r = LW.records, a = LW.account && LW.account.records ? LW.account.records() : null;
      return a && a.wins > r.wins ? a.wins : r.wins;
    },
    // 지금 고른 맵: 설정(settings.map)이 가리키는 맵이 열려 있으면 그 맵, 아니면 기본 맵(모르는 값, 잠긴 맵도 기본 맵)
    chosen: function () {
      const id = maps.valid(LW.settings.map);
      return maps.unlocked(id, maps.wins()) ? id : MAPS.def;
    },
    // 열려 있는 맵 id 목록(표 순서)
    openIds: function () {
      const w = maps.wins(), out = [];
      for (let i = 0; i < MAPS.order.length; i++) if (maps.unlocked(MAPS.order[i], w)) out.push(MAPS.order[i]);
      return out;
    },
    begin: function (id) {
      id = maps.valid(id);
      const m = MAPS[id], lan = m.lantern || null;
      maps.id = id; maps.cur = m;
      overwrite(LANTERN.brazier, orig.brazier, lan && lan.brazier);
      overwrite(LANTERN.thief, orig.thief, lan && lan.thief);
      return id;
    }
  };
})();
