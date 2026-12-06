// UI 토큰과 부품 그리기(DESIGN-UI-OWL.md 2절, 3절). 게임 화면(js/ui.js)이 쓰는 공용 부품이다.
// 표면은 오프스크린 캔버스에 한 번 그려 두고 화면에는 drawImage 한 번으로 그린다.
// 그라데이션과 그림자는 캐시를 만드는 함수 안에서만 쓴다. 프레임마다 색 문자열을 만들지 않는다.
(function () {
  'use strict';
  const TAU = Math.PI * 2;

  const UI = LW.UI = {
    // 색
    C: {
      bg: '#0c0809', elev: '#161012', elev2: '#201719', sheet: '#2c2023', segOn: '#3a2b2e',
      line: 'rgba(239,226,211,0.09)', lineStrong: 'rgba(239,226,211,0.18)',
      text: '#f3e9dd', muted: '#9f8f84', faint: '#8a7d75', bone: '#ead7bf', white: '#ffffff',
      accent: '#e0414a', accentDeep: '#9e1f27', danger: '#ff5a5f',
      gold: '#ffd34d', goldSoft: '#ffe9a8'
    },
    // 표면 채움
    F: {
      dim: 'rgba(12,8,9,0.62)', dimHeavy: 'rgba(12,8,9,0.82)', backdrop: 'rgba(0,0,0,0.45)',
      surface: 'rgba(22,16,18,0.90)', card: 'rgba(32,23,25,0.94)', sheet: 'rgba(44,32,35,0.96)',
      tabbar: 'rgba(18,12,13,0.92)', mini: 'rgba(38,27,30,0.92)', toast: 'rgba(40,30,32,0.95)',
      slot: 'rgba(22,16,18,0.62)', chip: 'rgba(12,8,9,0.55)', press: 'rgba(255,255,255,0.05)',
      glassTop: 'rgba(86,73,75,0.88)', glassBot: 'rgba(66,51,54,0.88)',
      hiTop: 'rgba(255,255,255,0.34)', hiBot: 'rgba(255,255,255,0.08)',
      track: 'rgba(255,255,255,0.12)'
    },
    A: { disabled: 0.45, pressed: 0.85, locked: 0.4 },
    R: { xs: 6, sm: 10, md: 14, lg: 18 },
    W: { hair: 1, line: 1.5, sel: 2, focus: 2.5, icon: 1.9 },
    S: { x1: 4, x2: 8, x3: 12, x4: 16, x5: 20, x6: 24, page: 20 },
    T: { cap: 12, sub: 13, body: 15, row: 16, head: 17, btn: 18, title2: 22, title: 30 },
    H: { pillLg: 56, pill: 48, pillSm: 36, round: 40, roundLg: 52, row: 52, rankRow: 48,
         sheetItem: 56, tabbar: 56, topbar: 48, mini: 56, toast: 40, seg: 36 },
    M: { sheet: 0.26, pop: 0.12, press: 0 },
    FONT: LW.FONT,
    WT: { r: '400', m: '600', b: '800' },
    // 미리보기처럼 LW.render가 없는 곳에서 배율을 직접 정한다(0이면 쓰지 않는다)
    ppuOverride: 0
  };
  const C = UI.C, F = UI.F, W = UI.W, H = UI.H;

  function ppu() { return UI.ppuOverride || (LW.render && LW.render.ppu) || 1; }
  UI.ppu = ppu;
  // UI 캐시를 새로 만드는 프레임은 한 번뿐인 비용이라 화질 자동 판정(quality.sample)에서 빠지게 표시한다
  UI.markBuild = function () { if (LW.render) LW.render.building = true; };

  // 글꼴 문자열은 굵기, 크기, 글꼴 순서다. 같은 값은 한 번만 만든다.
  const fontMemo = {};
  UI.font = function (wt, size) {
    const k = wt + '|' + size;
    return fontMemo[k] || (fontMemo[k] = wt + ' ' + size + 'px ' + UI.FONT);
  };

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w));
    c.height = Math.max(1, Math.ceil(h));
    return c;
  }
  function rrPath(ctx, x, y, w, h, r) {
    if (r > h / 2) r = h / 2;
    if (r > w / 2) r = w / 2;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function reduceFx() { return !!(LW.settings && LW.settings.reduceFx); }
  UI.reduceFx = reduceFx;

  // ===== 표면 캐시 =====
  // 열쇠는 kind|w|h|r|ppu다. ppu가 바뀌면 통째로 버리고, 48장이 넘어도 전부 버린다.
  const PAD = 16, MAX_SURF = 48;
  let surfCache = {}, nSurf = 0, surfK = 0;

  // 종류별 모양. fill은 'glass', 'primary', 색 문자열, null 중 하나.
  // stroke는 'hi'(위쪽 빛 선), 색 문자열, null 중 하나.
  const KINDS = {
    glass:     { fill: 'glass', stroke: 'hi', sw: 1, shadow: true },
    primary:   { fill: 'primary', stroke: 'hi', sw: 1, shadow: true },
    ghost:     { fill: null, stroke: C.lineStrong, sw: 1, shadow: false },
    dangerOn:  { fill: 'glass', stroke: C.danger, sw: 1.5, shadow: true },
    roundFlat: { fill: F.chip, stroke: C.lineStrong, sw: 1, shadow: false },
    card:      { fill: F.card, stroke: 'hi', sw: 1, shadow: true },
    cardSel:   { fill: F.card, stroke: C.accent, sw: 2, shadow: true },
    cardEvo:   { fill: F.card, stroke: C.gold, sw: 1.5, shadow: true },
    surface:   { fill: F.surface, stroke: C.line, sw: 1, shadow: false },
    sheet:     { fill: F.sheet, stroke: C.line, sw: 1, shadow: true },
    mini:      { fill: F.mini, stroke: C.line, sw: 1, shadow: true },
    toast:     { fill: F.toast, stroke: null, sw: 0, shadow: true },
    chest:     { fill: F.sheet, stroke: 'rgba(255,211,77,0.55)', sw: 1.5, shadow: true },
    chestBoss: { fill: F.sheet, stroke: 'rgba(196,140,240,0.6)', sw: 1.5, shadow: true },
    slotEmpty: { fill: F.slot, stroke: C.line, sw: 1, shadow: false },
    slotUsed:  { fill: F.slot, stroke: C.lineStrong, sw: 1, shadow: false },
    slotEvo:   { fill: F.slot, stroke: C.gold, sw: 2, shadow: false },
    seg:       { fill: C.elev2, stroke: null, sw: 0, shadow: false },
    segOn:     { fill: C.segOn, stroke: null, sw: 0, shadow: false },
    swOff:     { fill: C.elev2, stroke: C.lineStrong, sw: 1, shadow: false },
    swOn:      { fill: C.accent, stroke: null, sw: 0, shadow: false },
    tag:       { fill: 'rgba(234,215,191,0.14)', stroke: null, sw: 0, shadow: false },
    tagEvo:    { fill: 'rgba(255,211,77,0.18)', stroke: null, sw: 0, shadow: false },
    rowHi:     { fill: 'rgba(224,65,74,0.10)', stroke: null, sw: 0, shadow: false }
  };
  UI.KINDS = KINDS;

  function buildSurface(kind, w, h, r, k) {
    const def = KINDS[kind];
    const c = makeCanvas((w + PAD * 2) * k, (h + PAD * 2) * k), cx = c.getContext('2d');
    let g;
    cx.scale(k, k);
    const x = PAD, y = PAD;
    if (def.fill) {
      if (def.fill === 'glass' || def.fill === 'primary') {
        g = cx.createLinearGradient(0, y, 0, y + h);
        if (def.fill === 'glass') { g.addColorStop(0, F.glassTop); g.addColorStop(1, F.glassBot); }
        else { g.addColorStop(0, C.accent); g.addColorStop(1, C.accentDeep); }
        cx.fillStyle = g;
      } else cx.fillStyle = def.fill;
      if (def.shadow) {
        cx.shadowColor = 'rgba(0,0,0,0.35)';
        cx.shadowBlur = 10 * k;
        cx.shadowOffsetY = 4 * k;
      }
      rrPath(cx, x, y, w, h, r);
      cx.fill();
      cx.shadowColor = 'transparent'; cx.shadowBlur = 0; cx.shadowOffsetY = 0;
    }
    if (def.stroke) {
      const half = def.sw / 2;
      rrPath(cx, x + half, y + half, w - def.sw, h - def.sw, Math.max(0, r - half));
      if (def.stroke === 'hi') {
        g = cx.createLinearGradient(0, y, 0, y + h);
        g.addColorStop(0, F.hiTop); g.addColorStop(1, F.hiBot);
        cx.strokeStyle = g;
      } else cx.strokeStyle = def.stroke;
      cx.lineWidth = def.sw;
      cx.stroke();
    }
    return c;
  }
  // 표면 캔버스를 돌려준다. 그릴 때는 (x - PAD, y - PAD)에 (w + 2 PAD, h + 2 PAD) 크기로 그린다.
  UI.surface = function (kind, w, h, r) {
    const k = ppu();
    if (surfK !== k) { surfCache = {}; nSurf = 0; surfK = k; }
    const key = kind + '|' + w + '|' + h + '|' + r + '|' + k;
    let c = surfCache[key];
    if (c) return c;
    if (!KINDS[kind]) return null;
    if (nSurf >= MAX_SURF) { surfCache = {}; nSurf = 0; }
    UI.markBuild();
    c = surfCache[key] = buildSurface(kind, w, h, r, k);
    nSurf++;
    return c;
  };
  UI.surfaceCount = function () { return nSurf; };

  // 표면을 그린다. pressed면 0.97배와 투명도 0.85, disabled면 투명도 0.45
  UI.drawSurface = function (ctx, kind, x, y, w, h, r, pressed, disabled) {
    const c = UI.surface(kind, w, h, r);
    if (!c) return;
    const a = disabled ? UI.A.disabled : (pressed ? UI.A.pressed : 1);
    if (a !== 1) ctx.globalAlpha = a;
    if (pressed) {
      const cx = x + w / 2, cy = y + h / 2, tw = (w + PAD * 2) * 0.97, th = (h + PAD * 2) * 0.97;
      ctx.drawImage(c, cx - tw / 2, cy - th / 2, tw, th);
    } else ctx.drawImage(c, x - PAD, y - PAD, w + PAD * 2, h + PAD * 2);
    if (a !== 1) ctx.globalAlpha = 1;
  };

  // ===== 선 아이콘 =====
  // LW.UI_ICONS(js/ui-icons.js)가 없거나 id가 없으면 조용히 아무것도 그리지 않는다.
  const paths = {};
  let iconCache = {}, nIcon = 0, iconK = 0;
  function pathOf(id) {
    const p = paths[id];
    if (p) return p;
    const def = LW.UI_ICONS && LW.UI_ICONS[id];
    if (!def || !def.d || typeof Path2D === 'undefined') return null;
    return (paths[id] = new Path2D(def.d));
  }
  UI.hasIcon = function (id) { return !!pathOf(id); };
  // x, y는 아이콘 중심, size는 한 변(논리 단위)
  UI.icon = function (ctx, id, x, y, size, color) {
    const p = pathOf(id);
    if (!p) return;
    const k = ppu();
    if (iconK !== k || nIcon > 160) { iconCache = {}; nIcon = 0; iconK = k; }
    const key = id + '|' + size + '|' + color;
    let c = iconCache[key];
    if (!c) {
      c = makeCanvas(size * k, size * k);
      const cx = c.getContext('2d');
      cx.scale(c.width / 24, c.height / 24);
      cx.lineWidth = W.icon;
      cx.lineCap = 'round'; cx.lineJoin = 'round';
      if (LW.UI_ICONS[id].fill) { cx.fillStyle = color; cx.fill(p); }
      cx.strokeStyle = color;
      cx.stroke(p);
      iconCache[key] = c; nIcon++; UI.markBuild();
    }
    ctx.drawImage(c, x - size / 2, y - size / 2, size, size);
  };

  // 그림 캔버스 tc의 모양을 faint 색 실루엣(투명도 0.5)으로 바꿔 cx에 그린다. cx는 변환 없이 같은 픽셀 크기로 겹친다.
  function silhouette(cx, tc) {
    const t = tc.getContext('2d');
    t.setTransform(1, 0, 0, 1, 0, 0);
    t.globalCompositeOperation = 'source-in';
    t.fillStyle = C.faint;
    t.fillRect(0, 0, tc.width, tc.height);
    cx.save();
    cx.setTransform(1, 0, 0, 1, 0, 0);
    cx.globalAlpha = 0.5;
    cx.drawImage(tc, 0, 0);
    cx.restore();
  }

  // ===== 아이템 원판 =====
  // kind는 weapon(원), passive(둥근 사각형), evo(금색 두 줄 고리), skill(금색 고리), bare(원판 없음), relic(유물, 원판은 weapon과 같고 그림은 icons.r_<id>)
  // relic은 그림이 아직 없으면 색 원판에 이름 첫 글자를 그린다(DESIGN-160-RELICS.md 1.4). 잠기면 흐린 원판에 물음표다.
  const RELIC_COLOR = ['#e08a7a', '#e6b35a', '#7ec8e3', '#9bd68f', '#f2d36b', '#d98fc4', '#8fa8e6', '#ffb14d'];
  let itemCache = {}, nItem = 0, itemK = 0;
  // locked가 참이면 원판은 그대로 두고 그림만 실루엣(faint 색, 투명도 0.5)으로 그린다(도감의 잠긴 항목)
  UI.itemIcon = function (ctx, id, kind, x, y, size, locked) {
    const k = ppu();
    if (itemK !== k || nItem > 120) { itemCache = {}; nItem = 0; itemK = k; }
    const key = id + '|' + kind + '|' + size + (locked ? '|L' : '');
    let c = itemCache[key];
    if (!c) {
      const pad = 4;
      c = makeCanvas((size + pad * 2) * k, (size + pad * 2) * k);
      const cx = c.getContext('2d'), mid = size / 2 + pad;
      cx.scale(k, k);
      if (kind !== 'bare') {
        cx.fillStyle = C.elev2;
        if (kind === 'passive') {
          rrPath(cx, pad, pad, size, size, size * 0.28);
          cx.fill();
          cx.strokeStyle = C.lineStrong; cx.lineWidth = 1;
          rrPath(cx, pad + 0.5, pad + 0.5, size - 1, size - 1, size * 0.28 - 0.5);
          cx.stroke();
        } else {
          cx.beginPath(); cx.arc(mid, mid, size / 2, 0, TAU); cx.fill();
          if (kind === 'evo') {
            cx.strokeStyle = C.gold; cx.lineWidth = 2;
            cx.beginPath(); cx.arc(mid, mid, size / 2 - 1, 0, TAU); cx.stroke();
            cx.strokeStyle = 'rgba(255,211,77,0.35)'; cx.lineWidth = 1;
            cx.beginPath(); cx.arc(mid, mid, size / 2 + 2.5, 0, TAU); cx.stroke();
          } else if (kind === 'skill') {
            cx.strokeStyle = C.gold; cx.lineWidth = 1.5;
            cx.beginPath(); cx.arc(mid, mid, size / 2 - 0.75, 0, TAU); cx.stroke();
          } else {
            cx.strokeStyle = 'rgba(234,215,191,0.45)'; cx.lineWidth = 1.5;
            cx.beginPath(); cx.arc(mid, mid, size / 2 - 0.75, 0, TAU); cx.stroke();
          }
        }
      }
      const rel = kind === 'relic', art = LW.ART && LW.ART.icons && LW.ART.icons[rel ? 'r_' + id : id];
      if (rel && !art) {
        const rd = LW.RELICS && LW.RELICS.BY_ID[id], ri = rd ? LW.RELICS.LIST.indexOf(rd) : 0;
        cx.fillStyle = locked ? C.line : RELIC_COLOR[ri % RELIC_COLOR.length];
        if (locked) cx.globalAlpha = 0.6;
        cx.beginPath(); cx.arc(mid, mid, size * 0.34, 0, TAU); cx.fill();
        cx.globalAlpha = 1;
        UI.text(cx, locked ? '?' : (rd ? rd.name.charAt(0) : '?'), mid, mid + 1, size * 0.34, locked ? C.faint : '#2a1c10', UI.WT.b, 'center');
      }
      if (art) {
        const s = kind === 'bare' ? size : size * 0.78;
        let tc = null, tx = cx;
        if (locked) { tc = makeCanvas((size + pad * 2) * k, (size + pad * 2) * k); tx = tc.getContext('2d'); tx.scale(k, k); }
        tx.save();
        tx.translate(mid - s / 2, mid - s / 2);
        tx.scale(s / 64, s / 64);
        tx.lineJoin = 'round'; tx.lineCap = 'round';
        art(tx);
        tx.restore();
        if (locked) silhouette(cx, tc);
      }
      itemCache[key] = c; nItem++;
    }
    ctx.drawImage(c, x - size / 2 - 4, y - size / 2 - 4, size + 8, size + 8);
  };

  // ===== 도감 그림 =====
  // kind: weapon, passive, evo(원판이 있는 itemIcon), enemy(LW.ART.enemies를 칸에 맞춰 줄이거나 키움), fx(LW.ART.fx 이름).
  // enemy는 반경을 size * 0.42로 그려 칸에 맞춘다(보스는 줄고 일반 적은 커진다). 원판 없이 그림만 그리고, locked면 실루엣이다.
  // 캐시 열쇠는 id|kind|size|locked이고 ppu가 바뀌면 비운다. x, y는 그림 중심이다.
  let entCache = {}, nEnt = 0, entK = 0;
  UI.entryIcon = function (ctx, kind, id, x, y, size, locked) {
    if (kind === 'weapon' || kind === 'passive' || kind === 'evo') { UI.itemIcon(ctx, id, kind, x, y, size, locked); return; }
    const k = ppu();
    if (entK !== k || nEnt > 80) { entCache = {}; nEnt = 0; entK = k; }
    const key = id + '|' + kind + '|' + size + '|' + (locked ? 1 : 0);
    let c = entCache[key];
    const pad = 4;
    if (!c) {
      c = makeCanvas((size + pad * 2) * k, (size + pad * 2) * k);
      const cx = c.getContext('2d'), mid = size / 2 + pad;
      let ok = false;
      cx.scale(k, k);
      cx.translate(mid, mid);
      if (kind === 'enemy') {
        const ea = LW.ART && LW.ART.enemies && LW.ART.enemies[id];
        if (ea) { cx.save(); ea(cx, size * 0.42, 0); cx.restore(); ok = true; }
      } else if (kind === 'fx') {
        const fa = LW.ART && LW.ART.fx && LW.ART.fx[id];
        if (fa && LW.render && LW.render.drawArt) {
          const sc = size / Math.max(fa.w, fa.h);
          ok = LW.render.drawArt(cx, id, 0, 0, 0, fa.w * sc, fa.h * sc, 0, 1);
        }
      }
      if (locked && ok) {
        cx.setTransform(1, 0, 0, 1, 0, 0);
        cx.globalCompositeOperation = 'source-in';
        cx.fillStyle = C.faint;
        cx.fillRect(0, 0, c.width, c.height);
      }
      if (!ok) return;                 // 그림이 아직 없으면 캐시하지 않고 다음 프레임에 다시 시도한다
      entCache[key] = c; nEnt++;
      UI.markBuild();
    }
    if (locked) ctx.globalAlpha = 0.5;
    ctx.drawImage(c, x - size / 2 - pad, y - size / 2 - pad, size + pad * 2, size + pad * 2);
    if (locked) ctx.globalAlpha = 1;
  };

  // ===== 글자 =====
  // 메뉴용 fillText 도우미. y는 글자 가운데 기준이다.
  UI.text = function (ctx, str, x, y, size, color, wt, align) {
    ctx.font = UI.font(wt || UI.WT.r, size);
    ctx.fillStyle = color;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(str, x, y);
  };
  let meas = null;
  UI.measure = function (str, wt, size) {
    if (!meas) meas = makeCanvas(2, 2).getContext('2d');
    meas.font = UI.font(wt, size);
    return meas.measureText(str).width;
  };

  // 버튼 한 개: 표면, 글자, 아이콘. kind는 glass, primary, ghost, dangerOn, roundFlat 중 하나.
  // opt: icon(아이콘 id), danger(글자색 danger), pressed, disabled, selected(둥근 버튼의 아이콘을 진홍으로)
  UI.button = function (ctx, kind, x, y, w, h, label, opt) {
    opt = opt || {};
    const pressed = !!opt.pressed, disabled = !!opt.disabled;
    UI.drawSurface(ctx, kind, x, y, w, h, h / 2, pressed, disabled);
    const color = kind === 'primary' ? C.white : (opt.danger ? C.danger : C.text);
    const a = disabled ? UI.A.disabled : (pressed ? UI.A.pressed : 1);
    if (a !== 1) ctx.globalAlpha = a;
    const cy = y + h / 2, isz = h >= 56 ? 24 : 22;
    if (label) {
      const tw = UI.measure(label, UI.WT.m, UI.T.btn);
      const total = tw + (opt.icon ? isz + 8 : 0);
      let sx = x + w / 2 - total / 2;
      if (opt.icon) { UI.icon(ctx, opt.icon, sx + isz / 2, cy, isz, color); sx += isz + 8; }
      UI.text(ctx, label, sx, cy + 1, UI.T.btn, color, UI.WT.m, 'left');
    } else if (opt.icon) {
      UI.icon(ctx, opt.icon, x + w / 2, cy, w >= H.roundLg ? 26 : 22, opt.selected ? C.accent : C.white);
    }
    if (a !== 1) ctx.globalAlpha = 1;
  };

  // ===== 스위치 =====
  // x, y는 왼쪽 위. 크기 46x28. 꺼짐은 elev2, 켜짐은 accent, 손잡이는 흰 원 24
  UI.drawSwitch = function (ctx, x, y, on, disabled) {
    UI.drawSurface(ctx, on ? 'swOn' : 'swOff', x, y, 46, 28, 14, false, disabled);
    if (disabled) ctx.globalAlpha = UI.A.disabled;
    ctx.fillStyle = C.white;
    ctx.beginPath(); ctx.arc(on ? x + 46 - 14 : x + 14, y + 14, 12, 0, TAU); ctx.fill();
    if (disabled) ctx.globalAlpha = 1;
  };

  // ===== 구획 선택 =====
  // 높이 36, 바탕 elev2 반경 9, 안쪽 여백 2. 고른 칸은 segOn 반경 7. 칸 폭은 모두 같다.
  UI.drawSegmented = function (ctx, x, y, w, labels, sel, disabled) {
    const n = labels.length, cw = Math.floor((w - 4) / n);
    let i;
    UI.drawSurface(ctx, 'seg', x, y, cw * n + 4, H.seg, 9, false, disabled);
    if (disabled) ctx.globalAlpha = UI.A.disabled;
    UI.drawSurface(ctx, 'segOn', x + 2 + sel * cw, y + 2, cw, H.seg - 4, 7, false, false);
    for (i = 0; i < n; i++) {
      UI.text(ctx, labels[i], x + 2 + i * cw + cw / 2, y + H.seg / 2 + 1, 13.5, i === sel ? C.text : C.muted, UI.WT.m, 'center');
    }
    if (disabled) ctx.globalAlpha = 1;
  };

  // 키보드 초점: 흰 고리 2.5, 대상 밖 2 단위(메뉴용, 경로를 그린다)
  UI.drawFocus = function (ctx, x, y, w, h, r) {
    const o = 2 + W.focus / 2;
    rrPath(ctx, x - o, y - o, w + o * 2, h + o * 2, r + o);
    ctx.strokeStyle = C.white; ctx.lineWidth = W.focus;
    ctx.stroke();
  };

  // ===== 시트 =====
  // 머리(제목, 보조), 항목 묶음, 닫기 칸 하나. 폭은 부르는 쪽이 정한다(min(view.w - 16, 520)).
  // spec: { title, sub, items: [{ label, tone: 'accent'|'danger', pressed }], close: { label, primary, pressed } }
  // x, y는 왼쪽 위. 가로 화면의 가운데 창도 부르는 쪽이 x, y, w를 정한다. 전체 높이를 돌려준다.
  UI.SHEET_HEAD = 56;
  UI.sheetHeight = function (spec) {
    const n = spec.items ? spec.items.length : 0;
    return UI.SHEET_HEAD + n * H.sheetItem + (spec.close ? 8 + H.sheetItem : 0);
  };
  UI.drawSheet = function (ctx, x, y, w, spec) {
    const items = spec.items || [], n = items.length;
    let i, iy;
    const gh = UI.SHEET_HEAD + n * H.sheetItem;
    UI.drawSurface(ctx, 'sheet', x, y, w, gh, UI.R.md);
    UI.text(ctx, spec.title || '', x + w / 2, y + 22, 14, C.text, UI.WT.m, 'center');
    if (spec.sub) UI.text(ctx, spec.sub, x + w / 2, y + 41, UI.T.sub, C.muted, UI.WT.r, 'center');
    ctx.fillStyle = C.line;
    ctx.fillRect(x, y + UI.SHEET_HEAD - 1, w, 1);
    for (i = 0; i < n; i++) {
      iy = y + UI.SHEET_HEAD + i * H.sheetItem;
      if (items[i].pressed) { ctx.fillStyle = F.press; ctx.fillRect(x, iy, w, H.sheetItem); }
      UI.text(ctx, items[i].label, x + w / 2, iy + H.sheetItem / 2 + 1, UI.T.btn, items[i].tone === 'danger' ? C.danger : C.accent, UI.WT.m, 'center');
      if (i < n - 1) { ctx.fillStyle = C.line; ctx.fillRect(x, iy + H.sheetItem - 1, w, 1); }
    }
    if (spec.close) {
      const cy = y + gh + 8, cl = spec.close;
      UI.drawSurface(ctx, cl.primary ? 'primary' : 'sheet', x, cy, w, H.sheetItem, UI.R.md, !!cl.pressed, false);
      UI.text(ctx, cl.label, x + w / 2, cy + H.sheetItem / 2 + 1, UI.T.btn, cl.primary ? C.white : C.accent, UI.WT.m, 'center');
    }
    return UI.sheetHeight(spec);
  };
  // 시트가 올라오는 거리 비율. 0이면 다 올라온 것, 1이면 아래 밖. t는 열린 뒤 경과 초. reduceFx면 항상 0
  UI.sheetSlide = function (t) {
    if (reduceFx() || t >= UI.M.sheet) return 0;
    const u = 1 - t / UI.M.sheet;
    return u * u * u;
  };

  // ===== 토스트 =====
  // 글자가 바뀔 때만 표면과 글자를 한 장으로 다시 만든다. 화면에는 drawImage 한 번.
  // cx는 가운데 x, y는 위쪽, maxW는 최대 폭, reward가 참이면 글자를 goldSoft로 칠한다.
  // 토스트가 떠 있는 동안 매 프레임 열쇠 문자열을 만들지 않도록 마지막 글자, 보상 여부, 폭, 배율과 그 캐시를 기억한다.
  let toastCache = {}, nToast = 0, toastK = 0, lastStr = null, lastReward = false, lastMaxW = 0, lastK = 0, lastT = null;
  UI.drawToast = function (ctx, str, cx, y, maxW, alpha, reward) {
    if (!str || alpha <= 0) return;
    const k = ppu(), rw = !!reward;
    let t;
    if (lastT && str === lastStr && rw === lastReward && maxW === lastMaxW && k === lastK) t = lastT;
    else {
    if (toastK !== k || nToast > 8) { toastCache = {}; nToast = 0; toastK = k; }
    const key = str + '|' + (reward ? 1 : 0) + '|' + maxW;
    t = toastCache[key];
    if (!t) {
      UI.markBuild();
      const tw = UI.measure(str, UI.WT.m, 14), w = Math.min(maxW, Math.ceil(tw) + 32), h = H.toast;
      const c = makeCanvas((w + PAD * 2) * k, (h + PAD * 2) * k), g = c.getContext('2d');
      g.drawImage(UI.surface('toast', w, h, 12), 0, 0);
      g.scale(k, k);
      g.font = UI.font(UI.WT.m, 14);
      g.fillStyle = reward ? C.goldSoft : C.text;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(str, PAD + w / 2, PAD + h / 2 + 1, w - 20);
      t = toastCache[key] = { c: c, w: w, h: h };
      nToast++;
    }
    lastStr = str; lastReward = rw; lastMaxW = maxW; lastK = k; lastT = t;
    }
    if (alpha < 1) ctx.globalAlpha = alpha;
    ctx.drawImage(t.c, cx - t.w / 2 - PAD, y - PAD, t.w + PAD * 2, t.h + PAD * 2);
    if (alpha < 1) ctx.globalAlpha = 1;
  };
})();
