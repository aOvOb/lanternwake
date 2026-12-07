// 카메라, 배경, 스프라이트 캐시, 월드 그리기, 올빼미(LW.drawOwl)
(function () {
  const STATE = LW.STATE;
  const renderState = LW.render = { ppu: 1, bgTile: null, cam: { x: 0, y: 0 }, bgPat: null, vig: null, glow: null, owl: [], time: 0,
    regenMs: 0, building: false, fxFrameMs: 0, fxMs: 0, fxMaxMs: 0, regenLog: [], fxMaxAllMs: 0 };
  // 캐시 재생성 시간(ms): onResize 전체, 한 프레임에 새로 만든 그림(이펙트, 적), 그 최댓값(마지막 resize 이후, 전체 기간)
  const TAU = Math.PI * 2;

  // ===== 도형 도우미 =====
  function ellipse(ctx, x, y, rx, ry) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU); }
  function circle(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); }
  function tri(ctx, x1, y1, x2, y2, x3, y3) {
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.closePath();
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // 불꽃: 물방울 모양. h는 높이
  LW.drawFlame = function (ctx, x, y, h) {
    ctx.beginPath();
    ctx.moveTo(x, y - h * 0.6);
    ctx.quadraticCurveTo(x + h * 0.42, y - h * 0.05, x, y + h * 0.4);
    ctx.quadraticCurveTo(x - h * 0.42, y - h * 0.05, x, y - h * 0.6);
    ctx.fillStyle = '#ffd34d';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x, y - h * 0.2);
    ctx.quadraticCurveTo(x + h * 0.2, y + h * 0.08, x, y + h * 0.34);
    ctx.quadraticCurveTo(x - h * 0.2, y + h * 0.08, x, y - h * 0.2);
    ctx.fillStyle = '#fff6d0';
    ctx.fill();
  };

  // 등불 위치(올빼미 중심 기준, 단위 1배 기준). 진행 방향 쪽에 둔다.
  // 호출마다 객체를 만들지 않도록 공용 객체를 채워서 돌려준다(바로 쓰고 보관하지 않는다).
  const lanternPos = { x: 0, y: 0 };
  LW.owlLantern = function (facing) {
    lanternPos.x = facing * 9; lanternPos.y = facing === 0 ? 17 : 15;
    return lanternPos;
  };

  // ===== 아이콘 =====
  // (id, size, ppu)별 오프스크린 캐시. 처음 그릴 때 만들고, ppu가 바뀌면 전부 다시 만든다.
  // x, y는 아이콘 중심, size는 지름(논리 단위). color는 그림이 없을 때 쓰는 색 원의 색,
  // ring이 0보다 크면 색 원에 그 굵기의 어두운 테두리를 두른다(그림이 있으면 둘 다 쓰지 않는다).
  let iconCache = {}, iconK = 0;
  LW.drawIcon = function (ctx, id, x, y, size, color, ring) {
    const fn = LW.ART.icons[id];
    if (!fn) {
      circle(ctx, x, y, size / 2);
      ctx.fillStyle = color || '#888';
      ctx.fill();
      if (ring > 0) { ctx.strokeStyle = '#0b1418'; ctx.lineWidth = ring; ctx.stroke(); }
      return;
    }
    if (iconK !== renderState.ppu) { iconCache = {}; iconK = renderState.ppu; }
    const list = iconCache[id] || (iconCache[id] = []);
    let c = null, i;
    for (i = 0; i < list.length; i++) if (list[i].sz === size) { c = list[i]; break; }
    if (!c) {
      c = makeCanvas(size * iconK, size * iconK);
      c.sz = size;
      const cx = c.getContext('2d');
      cx.scale(c.width / 64, c.height / 64);
      cx.lineJoin = 'round'; cx.lineCap = 'round';
      fn(cx);
      list.push(c);
    }
    ctx.drawImage(c, x - size / 2, y - size / 2, size, size);
  };

  // 기존 도형 등불. 손잡이 끈, 무쇠 몸통, 창, 불꽃(flame 값에 따라)
  function drawOldLantern(ctx, lx, ly, flame) {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#2b1a0e';
    ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.moveTo(lx, ly - 4); ctx.lineTo(lx * 0.45, 11); ctx.stroke();
    ctx.lineWidth = 1.3;
    ctx.strokeStyle = '#15161a';
    ctx.fillStyle = '#34363e';
    roundRect(ctx, lx - 3.6, ly - 4, 7.2, 8.4, 1.8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = flame > 0 ? '#ffe08a' : (flame === 0 ? '#2a2a2e' : '#3b3320');
    ctx.fillRect(lx - 2.2, ly - 2.4, 4.4, 5.2);
    if (flame > 0) LW.drawFlame(ctx, lx, ly + 0.4, 6.2 * flame);
    else if (flame === 0) { ctx.fillStyle = '#7a2a14'; circle(ctx, lx, ly + 2, 0.9); ctx.fill(); }
  }

  // 지금 고른 캐릭터 id
  function curChar() { return LW.curChar().id; }
  const artOpts = { view: 0, step: 0, blink: 0 };     // 캐릭터 그림에 넘기는 공용 객체
  // 그림 파일이 있으면 캐릭터 그림, 등불, 불꽃 순으로 그린다. 원점은 몸 중심(이미 이동, 배율 적용됨).
  function drawOwlArt(ctx, art, f, step, blink, lx, ly, flame) {
    ctx.save();
    if (f < 0) ctx.scale(-1, 1);        // 그림은 오른쪽 보기만 있다
    artOpts.view = f === 0 ? 0 : 1; artOpts.step = step; artOpts.blink = blink > 0.5 ? 1 : 0;
    art(ctx, artOpts);
    ctx.restore();
    const lan = LW.ART.fx.lantern;
    if (!lan) { drawOldLantern(ctx, lx, ly, flame); return; }
    ctx.save();
    ctx.translate(lx, ly);
    lan.draw(ctx, flame === 0 ? 0 : 1);
    ctx.restore();
    const fl = LW.ART.fx.flame;
    if (flame > 0) {
      if (fl) {
        // 그림 높이 20(위 -12, 아래 끝 +8)을 기존 불꽃 높이 6.2*flame에 맞추고 아래 끝을 기존 위치에 둔다
        ctx.save();
        ctx.translate(lx, ly + 0.4);
        ctx.scale(6.2 * flame / 20, 6.2 * flame / 20);
        fl.draw(ctx, 0);
        ctx.restore();
      } else LW.drawFlame(ctx, lx, ly + 0.4, 6.2 * flame);
    }
  }
  // 캐릭터와 등불 그림이 모두 있으면 플레이어 위 등불 창을 그림이 대신하므로 덧그리지 않는다
  function owlLanternArt() { return !!(LW.ART.chars[curChar()] && LW.ART.fx.lantern); }

  // ===== 올빼미 =====
  // x, y: 몸 중심. scale: 1이면 반경 12 단위 크기. opts: { facing, bob, flame, blink }
  // flame < 0이면 불꽃을 그리지 않는다(캐시용). flame 0이면 꺼진 등불.
  LW.drawOwl = function (ctx, x, y, scale, opts) {
    const o = opts || {};
    const f = o.facing || 0;
    const bob = o.bob || 0;
    const flame = o.flame === undefined ? 1 : o.flame;
    const blink = o.blink || 0;
    const lx = f * 9, ly = f === 0 ? 17 : 15;

    ctx.save();
    ctx.translate(x, y + bob * scale);
    ctx.scale(scale, scale);
    const art = LW.ART.chars[o.char || curChar()];
    if (art) {
      drawOwlArt(ctx, art, f, o.step || 0, blink, lx, ly, flame);
      ctx.restore();
      return;
    }
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#2b1a0e';

    // 귀깃
    ctx.fillStyle = '#8a5a34';
    tri(ctx, -9.5, -7, -9, -17, -3, -13.5); ctx.fill(); ctx.stroke();
    tri(ctx, 9.5, -7, 9, -17, 3, -13.5); ctx.fill(); ctx.stroke();
    // 몸과 배
    ellipse(ctx, 0, 3, 10.5, 12); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#e8d3a8';
    ellipse(ctx, 0, 6, 6, 7); ctx.fill();
    // 머리
    ctx.fillStyle = '#8a5a34';
    circle(ctx, 0, -5, 9.5); ctx.fill(); ctx.stroke();
    // 눈
    const ey = -5.5, ex = 4.3;
    if (blink > 0.5) {
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-ex - 3.5, ey); ctx.lineTo(-ex + 3.5, ey);
      ctx.moveTo(ex - 3.5, ey); ctx.lineTo(ex + 3.5, ey); ctx.stroke();
      ctx.lineWidth = 1.5;
    } else {
      ctx.fillStyle = '#ffe9a8';
      ctx.lineWidth = 1;
      circle(ctx, -ex, ey, 4.2); ctx.fill(); ctx.stroke();
      circle(ctx, ex, ey, 4.2); ctx.fill(); ctx.stroke();
      ctx.lineWidth = 1.5;
      ctx.fillStyle = '#111';
      circle(ctx, -ex + f * 1.1, ey, 1.9); ctx.fill();
      circle(ctx, ex + f * 1.1, ey, 1.9); ctx.fill();
    }
    // 부리
    ctx.fillStyle = '#e07a2e';
    tri(ctx, f * 0.8 - 1.8, -2.2, f * 0.8 + 1.8, -2.2, f * 0.8, 1.6); ctx.fill();

    // 등불
    drawOldLantern(ctx, lx, ly, flame);

    // 발
    ctx.strokeStyle = '#2b1a0e';
    ctx.fillStyle = '#e07a2e';
    ctx.lineWidth = 1;
    ellipse(ctx, -4, 14.6, 2.7, 1.7); ctx.fill(); ctx.stroke();
    ellipse(ctx, 4, 14.6, 2.7, 1.7); ctx.fill(); ctx.stroke();
    ctx.restore();
  };

  // ===== 적 모양 =====
  const ENEMY_SHAPES = {
    // 검은 타원과 다리 4개
    mite: function (ctx, r, frame, flash) {
      const body = flash ? '#fff' : '#1b1722';
      const leg = frame ? 1.6 : -1.6;
      ctx.strokeStyle = flash ? '#fff' : '#0a0810';
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i < 2; i++) {
        const yy = (i ? 0.45 : -0.2) * r;
        ctx.moveTo(-r * 0.6, yy); ctx.lineTo(-r * 1.25, yy + leg + (i ? 3 : -3));
        ctx.moveTo(r * 0.6, yy); ctx.lineTo(r * 1.25, yy - leg + (i ? 3 : -3));
      }
      ctx.stroke();
      ctx.fillStyle = body;
      ctx.lineWidth = 1.8;
      ellipse(ctx, 0, 0, r, r * 0.78); ctx.fill(); ctx.stroke();
      if (!flash) {
        ctx.fillStyle = '#d83a3a';
        circle(ctx, -r * 0.3, -r * 0.2, 1.2); ctx.fill();
        circle(ctx, r * 0.3, -r * 0.2, 1.2); ctx.fill();
      }
    },
    // 보라 삼각 날개
    moth: function (ctx, r, frame, flash) {
      const wing = flash ? '#fff' : '#6a3fa0', edge = flash ? '#fff' : '#1d0f33', up = frame ? 0.25 : -0.15;
      ctx.lineWidth = 1.6; ctx.lineJoin = 'round'; ctx.strokeStyle = edge;
      ctx.fillStyle = wing;
      tri(ctx, -r * 0.2, 0, -r * 1.5, -r * (0.9 + up), -r * 1.1, r * 0.8); ctx.fill(); ctx.stroke();
      tri(ctx, r * 0.2, 0, r * 1.5, -r * (0.9 + up), r * 1.1, r * 0.8); ctx.fill(); ctx.stroke();
      ctx.fillStyle = flash ? '#fff' : '#2a1a40';
      ellipse(ctx, 0, 0, r * 0.38, r * 0.7); ctx.fill(); ctx.stroke();
      if (!flash) { ctx.fillStyle = '#ffd34d'; circle(ctx, -r * 0.16, -r * 0.3, 1.1); ctx.fill(); circle(ctx, r * 0.16, -r * 0.3, 1.1); ctx.fill(); }
    },
    // 갈색 물방울과 흰 눈
    mudling: function (ctx, r, frame, flash) {
      const sq = frame ? 1.06 : 0.96;
      ctx.lineWidth = 2; ctx.strokeStyle = flash ? '#fff' : '#2a1c10'; ctx.fillStyle = flash ? '#fff' : '#7a5230';
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.1);
      ctx.quadraticCurveTo(r * 1.2 * sq, -r * 0.1, r * 0.9 * sq, r * 0.6);
      ctx.quadraticCurveTo(0, r * 1.15, -r * 0.9 * sq, r * 0.6);
      ctx.quadraticCurveTo(-r * 1.2 * sq, -r * 0.1, 0, -r * 1.1);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      if (!flash) {
        ctx.fillStyle = '#fff'; circle(ctx, -r * 0.32, 0, r * 0.22); ctx.fill(); circle(ctx, r * 0.32, 0, r * 0.22); ctx.fill();
        ctx.fillStyle = '#111'; circle(ctx, -r * 0.3, r * 0.04, r * 0.09); ctx.fill(); circle(ctx, r * 0.34, r * 0.04, r * 0.09); ctx.fill();
      }
    },
    // 연두 원과 돌기
    spore: function (ctx, r, frame, flash) {
      const pul = frame ? 1.06 : 0.97;
      ctx.lineWidth = 1.8; ctx.strokeStyle = flash ? '#fff' : '#26401a'; ctx.fillStyle = flash ? '#fff' : '#8ccf4a';
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4; circle(ctx, Math.cos(a) * r * 0.95 * pul, Math.sin(a) * r * 0.95 * pul, r * 0.26); ctx.fill(); ctx.stroke();
      }
      circle(ctx, 0, 0, r * 0.85 * pul); ctx.fill(); ctx.stroke();
      if (!flash) { ctx.fillStyle = '#d6f59a'; circle(ctx, -r * 0.2, -r * 0.2, r * 0.3); ctx.fill(); ctx.fillStyle = '#3a5a22'; circle(ctx, r * 0.15, r * 0.2, r * 0.14); ctx.fill(); }
    },
    // 회색 투구와 빨간 눈 틈
    rusthelm: function (ctx, r, frame, flash) {
      ctx.lineWidth = 2; ctx.strokeStyle = flash ? '#fff' : '#1c1d22'; ctx.fillStyle = flash ? '#fff' : '#7d8088';
      ctx.beginPath(); ctx.arc(0, -r * 0.1, r * 0.95, Math.PI, 0); ctx.lineTo(r * 0.95, r * 0.75); ctx.lineTo(-r * 0.95, r * 0.75); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = flash ? '#fff' : '#555860'; ctx.fillRect(-r * 1.05, r * 0.55, r * 2.1, r * 0.35); ctx.strokeRect(-r * 1.05, r * 0.55, r * 2.1, r * 0.35);
      if (!flash) {
        ctx.fillStyle = '#d83a2a'; ctx.fillRect(-r * 0.7, r * 0.0, r * 1.4, r * 0.2 + (frame ? 0.6 : 0));
        ctx.fillStyle = '#a0522d'; ctx.fillRect(-r * 0.5, -r * 0.6, r * 0.25, r * 0.3);
      }
    },
    // 남색 원과 노란 눈동자
    eye: function (ctx, r, frame, flash) {
      ctx.lineWidth = 1.8; ctx.strokeStyle = flash ? '#fff' : '#0a0f2a'; ctx.fillStyle = flash ? '#fff' : '#2a3a8a';
      circle(ctx, 0, 0, r); ctx.fill(); ctx.stroke();
      if (!flash) {
        ctx.fillStyle = '#ffe14d'; ellipse(ctx, 0, 0, r * 0.72, r * (frame ? 0.5 : 0.56)); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#111'; ellipse(ctx, 0, 0, r * 0.2, r * 0.46); ctx.fill();
      }
    },
    // 회색 둥근 사각형과 엄니
    boar: function (ctx, r, frame, flash) {
      ctx.lineWidth = 2; ctx.strokeStyle = flash ? '#fff' : '#1e1e22'; ctx.fillStyle = flash ? '#fff' : '#8b8d94';
      roundRect(ctx, -r, -r * 0.8, r * 2, r * 1.6, r * 0.5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = flash ? '#fff' : '#eee8d0';
      tri(ctx, -r * 0.55, r * 0.5, -r * 0.2, r * 0.55, -r * 0.45, r * 1.15); ctx.fill(); ctx.stroke();
      tri(ctx, r * 0.55, r * 0.5, r * 0.2, r * 0.55, r * 0.45, r * 1.15); ctx.fill(); ctx.stroke();
      if (!flash) { ctx.fillStyle = '#d83a3a'; circle(ctx, -r * 0.4, -r * 0.2, 1.5); ctx.fill(); circle(ctx, r * 0.4, -r * 0.2, 1.5); ctx.fill(); }
      ctx.strokeStyle = flash ? '#fff' : '#3a3a40'; ctx.lineWidth = 2; ctx.beginPath();
      ctx.moveTo(-r * 0.5, -r * 0.8); ctx.lineTo(-r * 0.3, -r * (1.15 + (frame ? 0.1 : 0))); ctx.moveTo(r * 0.5, -r * 0.8); ctx.lineTo(r * 0.3, -r * (1.15 + (frame ? 0.1 : 0))); ctx.stroke();
    },
    // 심지 도둑(그림이 없을 때): 길고 낮은 그림자, 등에 빈 무쇠 등롱 틀, 붉은 눈 하나
    thief: function (ctx, r, frame, flash) {
      const body = flash ? '#fff' : '#17121f', edge = flash ? '#fff' : '#08060d', iron = flash ? '#fff' : '#5a5d68';
      const lift = frame ? 0.8 : -0.8;
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.lineWidth = 1.6; ctx.strokeStyle = edge; ctx.fillStyle = body;
      ctx.beginPath();
      ctx.moveTo(-r * 1.6, r * 0.3 + lift); ctx.quadraticCurveTo(-r * 0.7, -r * 0.55, 0, -r * 0.35);
      ctx.quadraticCurveTo(r * 0.7, -r * 0.55, r * 1.6, r * 0.3 - lift);
      ctx.quadraticCurveTo(r * 0.7, r * 0.75, 0, r * 0.7); ctx.quadraticCurveTo(-r * 0.7, r * 0.75, -r * 1.6, r * 0.3 + lift);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      // 빈 등롱 틀
      ctx.lineWidth = 1.2; ctx.strokeStyle = iron;
      ctx.strokeRect(-r * 0.32, -r * 0.95, r * 0.64, r * 0.75);
      ctx.beginPath(); ctx.moveTo(-r * 0.32, -r * 0.95); ctx.lineTo(0, -r * 1.25); ctx.lineTo(r * 0.32, -r * 0.95); ctx.stroke();
      if (!flash) { ctx.fillStyle = '#e04a4a'; circle(ctx, r * 0.55, r * 0.05, 1.3); ctx.fill(); }
    },
    // 검은 V자(날개를 편 실루엣)
    crow: function (ctx, r, frame, flash) {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      const tip = frame ? 0.5 : 0.1;
      ctx.beginPath(); ctx.moveTo(-r * 1.5, -r * tip); ctx.lineTo(0, r * 0.5); ctx.lineTo(r * 1.5, -r * tip);
      ctx.lineWidth = 4.2; ctx.strokeStyle = flash ? '#fff' : '#08080c'; ctx.stroke();
      ctx.lineWidth = 2; ctx.strokeStyle = flash ? '#fff' : '#3c3c48'; ctx.stroke();
      if (!flash) { ctx.fillStyle = '#e04a4a'; circle(ctx, 0, r * 0.1, 1.1); ctx.fill(); }
    },
    // 보스: 잿더미 거인(재색 덩어리, 주황 균열과 눈)
    colossus: function (ctx, r, frame, flash) {
      ctx.lineWidth = 3; ctx.strokeStyle = flash ? '#fff' : '#17110d'; ctx.fillStyle = flash ? '#fff' : '#5a4f48';
      ctx.beginPath();
      ctx.moveTo(-r * 0.7, r * 0.9); ctx.lineTo(-r * 1.0, r * 0.1); ctx.lineTo(-r * 0.75, -r * 0.7);
      ctx.lineTo(-r * 0.2, -r * 1.0); ctx.lineTo(r * 0.5, -r * 0.85); ctx.lineTo(r * 1.0, -r * 0.2);
      ctx.lineTo(r * 0.85, r * 0.8); ctx.closePath(); ctx.fill(); ctx.stroke();
      if (!flash) {
        ctx.strokeStyle = '#ff7a2a'; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.moveTo(-r * 0.5, -r * 0.5); ctx.lineTo(-r * 0.2, -r * 0.05); ctx.lineTo(-r * 0.45, r * 0.45);
        ctx.moveTo(r * 0.45, -r * 0.4); ctx.lineTo(r * 0.2, r * 0.1); ctx.lineTo(r * 0.5, r * 0.6); ctx.stroke();
        ctx.fillStyle = frame ? '#ffd34d' : '#ff9a3c';
        circle(ctx, -r * 0.3, -r * 0.35, r * 0.13); ctx.fill(); circle(ctx, r * 0.3, -r * 0.35, r * 0.13); ctx.fill();
      }
    },
    // 보스: 밤나방 여왕(큰 보라 날개와 왕관)
    queen: function (ctx, r, frame, flash) {
      const up = frame ? 0.2 : -0.1;
      ctx.lineWidth = 2.5; ctx.lineJoin = 'round'; ctx.strokeStyle = flash ? '#fff' : '#1d0f33'; ctx.fillStyle = flash ? '#fff' : '#7a45b8';
      tri(ctx, -r * 0.2, -r * 0.1, -r * 1.5, -r * (1.0 + up), -r * 1.15, r * 0.9); ctx.fill(); ctx.stroke();
      tri(ctx, r * 0.2, -r * 0.1, r * 1.5, -r * (1.0 + up), r * 1.15, r * 0.9); ctx.fill(); ctx.stroke();
      ctx.fillStyle = flash ? '#fff' : '#4a2a7a';
      tri(ctx, -r * 0.2, r * 0.1, -r * 1.0, r * 0.2, -r * 0.8, r * 1.0); ctx.fill(); ctx.stroke();
      tri(ctx, r * 0.2, r * 0.1, r * 1.0, r * 0.2, r * 0.8, r * 1.0); ctx.fill(); ctx.stroke();
      ctx.fillStyle = flash ? '#fff' : '#2a1a40';
      ellipse(ctx, 0, 0, r * 0.42, r * 0.8); ctx.fill(); ctx.stroke();
      if (!flash) {
        ctx.fillStyle = '#ffd34d'; ctx.strokeStyle = '#6a4a10'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(-r * 0.3, -r * 0.62); ctx.lineTo(-r * 0.3, -r * 1.0); ctx.lineTo(-r * 0.1, -r * 0.78); ctx.lineTo(0, -r * 1.05);
        ctx.lineTo(r * 0.1, -r * 0.78); ctx.lineTo(r * 0.3, -r * 1.0); ctx.lineTo(r * 0.3, -r * 0.62); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#ff5a8a'; circle(ctx, -r * 0.15, -r * 0.2, 2); ctx.fill(); circle(ctx, r * 0.15, -r * 0.2, 2); ctx.fill();
      }
    },
    // 보스: 마지막 그림자(검은 윤곽과 보랏빛 흰 눈)
    last: function (ctx, r, frame, flash) {
      ctx.lineWidth = 3; ctx.strokeStyle = flash ? '#fff' : '#9a5adf'; ctx.fillStyle = flash ? '#fff' : '#0c0714';
      ctx.beginPath(); ctx.moveTo(-r * 0.95, r * 0.95);
      for (let i = 0; i < 5; i++) {
        ctx.lineTo(-r * 0.95 + (i + 0.5) * r * 0.38, r * (frame ? 0.7 : 0.8));
        ctx.lineTo(-r * 0.95 + (i + 1) * r * 0.38, r * 0.95);
      }
      ctx.lineTo(r * 0.95, -r * 0.1);
      ctx.arc(0, -r * 0.1, r * 0.95, 0, Math.PI, true);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      if (!flash) {
        ctx.fillStyle = '#f4e8ff'; ellipse(ctx, -r * 0.33, -r * 0.2, r * 0.17, r * 0.27); ctx.fill(); ellipse(ctx, r * 0.33, -r * 0.2, r * 0.17, r * 0.27); ctx.fill();
        ctx.fillStyle = '#9a5adf'; circle(ctx, -r * 0.33, -r * 0.18, r * 0.07); ctx.fill(); circle(ctx, r * 0.33, -r * 0.18, r * 0.07); ctx.fill();
      }
    }
  };

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w));
    c.height = Math.max(1, Math.ceil(h));
    return c;
  }

  // ===== 이펙트 스프라이트 캐시(스킬 연출용) =====
  // LW.ART.fx[id]의 변형 v를 오프스크린 캐시에 한 번 그려 두고 drawImage로 늘려 쓴다. ppu가 바뀌면 다시 만든다.
  // 해상도 배수는 id마다 하나로 정한다(LW.FX.BIG에 있으면 2, 없으면 1). 호출부마다 다르면 먼저 만든 해상도로 굳기 때문이다.
  // 그림이 없으면 null을 돌려주고 호출한 쪽이 도형으로 대신한다.
  // 미리 만들기: onResize가 대기열을 비우고, 프레임마다 stepFxBuild가 4ms 예산으로 전부 만든다(F.2).
  // 대기열이 도는 동안 ppu가 바뀐 옛 그림은 그대로 쓰고(늘려 그린다), 아직 없는 그림만 그 자리에서 만든다.
  const fxCache = {};
  let fxList = null, fxQ = 0;           // 미리 만들 (id, 변형) 목록과 다음 차례
  let vigStale = false;                 // 화면 테두리 그림(피격, 경고)을 다시 만들어야 하는가
  function buildFxSprite(id, v, f) {
    const list = fxCache[id] || (fxCache[id] = []);
    const t0 = performance.now();
    const os = LW.FX.BIG[id] ? 2 : 1;
    const k = renderState.ppu * os, c = makeCanvas(f.w * k, f.h * k), cx = c.getContext('2d');
    cx.translate(c.width / 2, c.height / 2);
    cx.scale(k, k);
    cx.lineJoin = 'round'; cx.lineCap = 'round';
    cx.save();
    f.draw(cx, v);
    cx.restore();
    renderState.fxFrameMs += performance.now() - t0;      // 이번 프레임에 새로 만든 스프라이트 시간(renderState.frame이 끝에서 모아 기록)
    return (list[v] = { c: c, w: f.w, h: f.h, k: renderState.ppu });
  }
  function fxSprite(id, v) {
    const f = LW.ART.fx[id];
    if (!f) return null;
    const list = fxCache[id], e = list && list[v];
    if (e && (e.k === renderState.ppu || (fxList && fxQ < fxList.length))) return e;
    return buildFxSprite(id, v, f);
  }
  function stepFxBuild() {
    if (!fxList) return;
    const t0 = performance.now();
    let t = t0, e, f, it;
    if (vigStale) {
      const cv = LW.canvas, rr = Math.sqrt(cv.width * cv.width + cv.height * cv.height) / 2;
      renderState.vigHurt = edgeVig(renderState.vigHurt, cv.width, cv.height, rr, '210,24,34');
      renderState.vigWarn = edgeVig(renderState.vigWarn, cv.width, cv.height, rr, '235,80,40');
      vigStale = false;
      t = performance.now();
      renderState.fxFrameMs += t - t0;
    }
    if (fxQ < fxList.length) renderState.building = true;
    while (fxQ < fxList.length && t - t0 < 4) {
      it = fxList[fxQ++];
      f = LW.ART.fx[it[0]];
      e = fxCache[it[0]] && fxCache[it[0]][it[1]];
      if (!e || e.k !== renderState.ppu) buildFxSprite(it[0], it[1], f);
      t = performance.now();
    }
  }
  // 스프라이트 s를 중심 (x, y)에 배율 k로 그린다(k 1은 그림의 논리 단위 그대로)
  function drawFx(ctx, s, x, y, k) {
    const w = s.w * k, h = s.h * k;
    ctx.drawImage(s.c, x - w / 2, y - h / 2, w, h);
  }

  // 이펙트 그림 id의 변형 v를 중심 (x, y)에 가로 w, 세로 h, 회전 rot(라디안), 투명도 a로 그린다. 그림이 없으면 false.
  // 호출한 쪽이 합성 모드를 정해 둔다. 투명도는 그린 뒤 그대로 두므로 묶음이 끝나면 호출한 쪽이 1로 돌린다.
  function drawArt(ctx, id, v, x, y, w, h, rot, a) {
    const s = fxSprite(id, v);
    if (!s) return false;
    if (fxCount) fxArea += w * h;
    ctx.globalAlpha = a;
    if (rot !== 0) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.drawImage(s.c, -w / 2, -h / 2, w, h);
      ctx.restore();
    } else ctx.drawImage(s.c, x - w / 2, y - h / 2, w, h);
    return true;
  }
  // ui.js 같은 월드 밖 그리기에서 쓰는 공개판(합성 모드와 투명도는 호출한 쪽이 정하고, 그린 뒤 투명도 1로 돌린다)
  renderState.drawArt = function (ctx, id, v, x, y, w, h, rot, a) {
    const ok = drawArt(ctx, id, v, x, y, w, h, rot, a);
    ctx.globalAlpha = 1;
    return ok;
  };

  // 적 종류마다 3장: 출렁임 2프레임, 흰색 피격 1장
  function buildEnemySprite(id) {
    const ppu = renderState.ppu;
    const d = LW.ENEMIES[id];
    const half = d.r * 1.5 + 6;
    d.sprHalf = half;
    d.spr = [];
    for (let k = 0; k < 3; k++) {
      const c = makeCanvas(half * 2 * ppu, half * 2 * ppu);
      const cx = c.getContext('2d');
      cx.translate(c.width / 2, c.height / 2);
      cx.scale(ppu, ppu);
      const art = LW.ART.enemies[id];
      if (art) {
        cx.save();
        art(cx, d.r, k === 1 ? 1 : 0);
        cx.restore();
        if (k === 2) {
          // 피격용 흰 그림: 0번 프레임의 모양을 흰색으로 덮는다
          cx.globalCompositeOperation = 'source-in';
          cx.fillStyle = '#fff';
          cx.fillRect(-half, -half, half * 2, half * 2);
          cx.globalCompositeOperation = 'source-over';
        }
      } else ENEMY_SHAPES[d.shape](cx, d.r, k === 1 ? 1 : 0, k === 2);
      d.spr.push(c);
    }
  }
  // 처음에는 전부 바로 만든다. ppu가 바뀐 뒤에는 이전 그림을 잠시 그대로 쓰고, 프레임마다 시간 예산(2ms)만큼씩 다시 만든다.
  // 한꺼번에 만들면 화질 하향 순간에 8ms를 넘기기 때문이다. 대기열은 적 종류 id 목록과 다음 차례 번호다.
  let enemyIds = null, enemyQ = 0;
  function buildEnemySprites() {
    let i;
    if (!enemyIds) { enemyIds = []; for (const id in LW.ENEMIES) enemyIds.push(id); }
    if (!LW.ENEMIES[enemyIds[0]].spr) { for (i = 0; i < enemyIds.length; i++) buildEnemySprite(enemyIds[i]); enemyQ = enemyIds.length; }
    else enemyQ = 0;
  }
  function stepEnemyBuild() {
    if (!enemyIds || enemyQ >= enemyIds.length) return;
    renderState.building = true;
    const t0 = performance.now();
    let t;
    do { buildEnemySprite(enemyIds[enemyQ++]); t = performance.now(); } while (enemyQ < enemyIds.length && t - t0 < 2);
    renderState.fxFrameMs += t - t0;
  }

  // 플레이어: 오른쪽 보기 2프레임, 왼쪽 보기 2프레임
  // 그림을 CHAR_DRAW_SCALE배로 그리므로 캐시 상자와 원점도 그만큼 키운다(원래 44x56, 원점 22,30)
  const CS = LW.CHAR_DRAW_SCALE;
  const OWL_W = Math.ceil(44 * CS), OWL_H = Math.ceil(56 * CS), OWL_OX = Math.ceil(22 * CS), OWL_OY = Math.ceil(30 * CS);
  function buildOwlSprites() {
    const ppu = renderState.ppu;
    renderState.owl.length = 0;
    for (let fi = 0; fi < 2; fi++) {
      for (let b = 0; b < 2; b++) {
        const c = makeCanvas(OWL_W * ppu, OWL_H * ppu);
        const cx = c.getContext('2d');
        LW.drawOwl(cx, OWL_OX * ppu, OWL_OY * ppu, ppu * CS, { facing: fi ? -1 : 1, bob: b ? -1 : 0, step: b, flame: -1 });
        renderState.owl.push(c);
      }
    }
  }

  // 등불 빛 번짐
  function buildGlow() {
    if (renderState.glow) return;     // 크기가 고정이라 한 번만 만든다
    const c = makeCanvas(128, 128), cx = c.getContext('2d');
    const g = cx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,190,90,0.7)');
    g.addColorStop(0.4, 'rgba(255,150,60,0.25)');
    g.addColorStop(1, 'rgba(255,140,50,0)');
    cx.fillStyle = g;
    cx.fillRect(0, 0, 128, 128);
    renderState.glow = c;
  }

  // iOS 홈 화면 앱은 높이를 상태 표시줄만큼 짧게 알려 줄 때가 있어 캔버스 아래로 페이지 바탕이 드러난다.
  // 그 띠가 메뉴에서는 탭 바, 판 중에는 바닥과 같은 색으로 보이게 바탕색을 맞춘다. 바뀔 때만 스타일을 쓴다.
  let pageBgNow = '';
  function pageBg(c) {
    if (c === pageBgNow) return;
    pageBgNow = c;
    document.documentElement.style.background = c;
    document.body.style.background = c;
  }

  // 배경 타일 128 단위. spec은 맵 표의 bg(js/data/maps.js, DESIGN-170-MAPS.md 3장)다. 기본 맵 값은 예전에 여기 있던 상수와 같고
  // 난수를 부르는 순서도 같아서 같은 그림이 나온다. 그믐 숲은 풀 대신 뿌리와 낙엽을 그린다. 한 번만 그리므로 프레임 비용은 같다.
  // 타일 한 장을 그린다(T 단위 정사각형, cx는 이미 배율이 걸려 있다). 맵 고르기 팝업의 미리보기도 같은 그림을 쓴다(renderState.paintBgTile).
  function paintBgTile(cx, T, spec) {
    cx.fillStyle = spec.base;
    cx.fillRect(0, 0, T, T);
    const rnd = LW.mulberry32(spec.seed);
    let i, dx, dy;
    const blob = spec.blob;
    for (i = 0; i < blob.n; i++) {
      const px = rnd() * T, py = rnd() * T, rx = blob.rx[0] + rnd() * (blob.rx[1] - blob.rx[0]), ry = blob.ry[0] + rnd() * (blob.ry[1] - blob.ry[0]);
      for (dx = -T; dx <= T; dx += T) for (dy = -T; dy <= T; dy += T) {
        cx.fillStyle = blob.c;
        ellipse(cx, px + dx, py + dy, rx, ry); cx.fill();
      }
    }
    if (spec.grass) {
      cx.strokeStyle = spec.grass.c;
      cx.lineWidth = 1.2;
      cx.lineCap = 'round';
      for (i = 0; i < spec.grass.n; i++) {
        const gx = rnd() * T, gy = rnd() * T;
        for (dx = -T; dx <= T; dx += T) for (dy = -T; dy <= T; dy += T) {
          cx.beginPath();
          cx.moveTo(gx + dx, gy + dy); cx.lineTo(gx + dx - 2, gy + dy - 5);
          cx.moveTo(gx + dx, gy + dy); cx.lineTo(gx + dx + 2, gy + dy - 6);
          cx.stroke();
        }
      }
    }
    // 뿌리: 휘어진 선(quadraticCurveTo). 타일 가장자리를 넘는 부분은 이웃 칸에 겹쳐 그려 이음매가 보이지 않는다
    if (spec.root) {
      cx.strokeStyle = spec.root.c;
      cx.lineWidth = spec.root.w;
      cx.lineCap = 'round';
      for (i = 0; i < spec.root.n; i++) {
        const x0 = rnd() * T, y0 = rnd() * T, ang = rnd() * TAU, len = 22 + rnd() * 26, bend = (rnd() - 0.5) * 24;
        const ex = x0 + Math.cos(ang) * len, ey = y0 + Math.sin(ang) * len;
        const qx = (x0 + ex) / 2 - Math.sin(ang) * bend, qy = (y0 + ey) / 2 + Math.cos(ang) * bend;
        for (dx = -T; dx <= T; dx += T) for (dy = -T; dy <= T; dy += T) {
          cx.beginPath();
          cx.moveTo(x0 + dx, y0 + dy); cx.quadraticCurveTo(qx + dx, qy + dy, ex + dx, ey + dy);
          cx.stroke();
        }
      }
    }
    // 낙엽: 기울인 작은 타원
    if (spec.leaf) {
      for (i = 0; i < spec.leaf.n; i++) {
        const lx = rnd() * T, ly = rnd() * T, la = rnd() * Math.PI, lr = 2.4 + rnd() * 2, lc = spec.leaf.c[(rnd() * spec.leaf.c.length) | 0];
        cx.fillStyle = lc;
        for (dx = -T; dx <= T; dx += T) for (dy = -T; dy <= T; dy += T) {
          cx.beginPath(); cx.ellipse(lx + dx, ly + dy, lr, lr * 0.45, la, 0, TAU); cx.fill();
        }
      }
    }
  }
  renderState.paintBgTile = paintBgTile;

  function buildBg(spec) {
    const T = 128, ppu = renderState.ppu;
    const w = Math.round(T * ppu), c = makeCanvas(w, w), cx = c.getContext('2d');
    cx.scale(w / T, w / T);
    paintBgTile(cx, T, spec);
    // 타일을 화면보다 한 타일 크게 미리 깔아 둔다. 프레임마다 정수 화소 오프셋으로 1:1 복사한다(drawBg)
    const bw = LW.canvas.width + w, bh = LW.canvas.height + w;
    const big = renderState.bgBig || document.createElement('canvas');
    big.width = bw; big.height = bh;
    const bx = big.getContext('2d');
    let ix, iy;
    for (iy = 0; iy < bh; iy += w) for (ix = 0; ix < bw; ix += w) bx.drawImage(c, ix, iy);
    renderState.bgBig = big;
    renderState.bgTile = c;
    renderState.bgPat = LW.ctx.createPattern(c, 'repeat');
    if (renderState.bgPat.setTransform) renderState.bgPat.setTransform(new DOMMatrix([T / c.width, 0, 0, T / c.height, 0, 0]));
  }

  // 비네트: 캔버스 전체 크기로 한 번만 만든다
  function buildVignette() {
    const cv = LW.canvas;
    // 캔버스 객체는 재사용하고 크기만 다시 지정한다(iOS 캔버스 메모리 한도 대비)
    const c = renderState.vig || document.createElement('canvas');
    c.width = Math.max(1, cv.width); c.height = Math.max(1, cv.height);
    const cx = c.getContext('2d');
    const w = c.width, h = c.height, rr = Math.sqrt(w * w + h * h) / 2;
    const g = cx.createRadialGradient(w / 2, h / 2, rr * 0.45, w / 2, h / 2, rr);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.55)');
    cx.fillStyle = g;
    cx.fillRect(0, 0, w, h);
    renderState.vig = c;
    // 어둠 덮개: 가운데(대각선 절반의 38%까지)를 비운 1/4 해상도 그림 한 장. 늘려 그린다(iOS 캔버스 메모리 대비).
    const dk = renderState.vigDark || document.createElement('canvas');
    dk.width = Math.max(1, Math.ceil(w / 4)); dk.height = Math.max(1, Math.ceil(h / 4));
    const dx2 = dk.getContext('2d'), dr = rr / 4;
    const dg = dx2.createRadialGradient(dk.width / 2, dk.height / 2, dr * 0.38, dk.width / 2, dk.height / 2, dr);
    dg.addColorStop(0, 'rgba(6,8,16,0)');
    dg.addColorStop(1, 'rgba(6,8,16,1)');
    dx2.clearRect(0, 0, dk.width, dk.height);
    dx2.fillStyle = dg;
    dx2.fillRect(0, 0, dk.width, dk.height);
    renderState.vigDark = dk;
    // 피격 테두리(붉은색)와 보스 경고 테두리(주황 붉은색): 가운데는 비우고 가장자리만 칠한 화면 크기 그림
    // 처음에는 바로 만들고, 크기가 바뀐 뒤에는 옛 그림을 늘려 쓰다가 stepFxBuild가 다시 만든다
    if (!renderState.vigHurt || !renderState.vigWarn) {
      renderState.vigHurt = edgeVig(renderState.vigHurt, w, h, rr, '210,24,34');
      renderState.vigWarn = edgeVig(renderState.vigWarn, w, h, rr, '235,80,40');
    } else vigStale = true;
  }
  function edgeVig(c, w, h, rr, rgb) {
    c = c || document.createElement('canvas');
    c.width = w; c.height = h;
    const cx = c.getContext('2d');
    const g = cx.createRadialGradient(w / 2, h / 2, rr * 0.5, w / 2, h / 2, rr * 0.98);
    g.addColorStop(0, 'rgba(' + rgb + ',0)');
    g.addColorStop(0.6, 'rgba(' + rgb + ',0.45)');
    g.addColorStop(1, 'rgba(' + rgb + ',1)');
    cx.fillStyle = g;
    cx.fillRect(0, 0, w, h);
    return c;
  }

  // 맵(DESIGN-170-MAPS.md 3장): 바닥 그림과 어둠 바탕은 맵이 바뀔 때만 다시 만든다. 같은 맵이면 아무것도 하지 않는다(기본 맵의 그림과 비용은 그대로).
  // 메뉴 배경도 같은 bgPat이라 홈에서 맵을 바꾸면 미리보기가 된다. 첫 onResize 전에는 값만 정해 두고 그림은 onResize가 만든다.
  renderState.mapId = LW.MAPS.def;
  renderState.darkBase = LW.MAPS[LW.MAPS.def].darkBase;
  renderState.bgReady = false;
  renderState.setMap = function (id) {
    id = LW.maps.valid(id);
    if (id === renderState.mapId) return;
    renderState.mapId = id;
    renderState.darkBase = LW.MAPS[id].darkBase;
    if (renderState.bgReady) buildBg(LW.MAPS[id].bg);
  };

  // 캐릭터를 바꿨을 때 플레이어 캐시를 다시 만든다
  renderState.rebuildOwl = function () { if (renderState.ppu) buildOwlSprites(); };

  renderState.onResize = function () {
    const view = LW.view, t0 = performance.now();
    renderState.ppu = view.scale * view.dprUsed;
    if (!renderState.bgReady) renderState.setMap(LW.maps.chosen());      // 처음 그릴 때는 고른 맵으로(홈에서 보이는 배경)
    buildBg(LW.MAPS[renderState.mapId].bg);
    renderState.bgReady = true;
    buildOwlSprites();
    buildEnemySprites();
    buildGlow();
    buildVignette();
    buildArrows();
    if (LW.ui) LW.ui.onResize();
    renderState.regenMs = performance.now() - t0;
    if (renderState.regenLog.length < 16) renderState.regenLog.push(Math.round(renderState.regenMs * 100) / 100);     // 검사용 기록(첫 값은 시작할 때의 첫 생성)
    renderState.fxMaxMs = 0;       // 이펙트 스프라이트는 프레임마다 4ms 예산으로 다시 만든다(stepFxBuild). 그 시간은 여기서부터 다시 잰다
    if (!fxList) {
      fxList = [];
      for (const fid in LW.ART.fx) for (let fv = 0; fv < LW.ART.fx[fid].n; fv++) fxList.push([fid, fv]);
    }
    fxQ = 0;
  };

  // ===== 월드 그리기 =====
  const GEM_COLORS = ['#4aa3ff', '#5be37d', '#ff5a5a'];

  function drawGems(ctx, run, l, r, t, b) {
    const items = LW.gems.items, n = LW.gems.count;
    for (let i = 0; i < n; i++) {
      const gm = items[i];
      if (gm.x < l || gm.x > r || gm.y < t || gm.y > b) continue;
      const red = gm.value >= 10 || gm.merged;     // 병합된 보석은 값과 상관없이 빨강
      const s = red ? 6 : 4.5;
      const gs = fxSprite('gem', red ? 2 : (gm.value >= 2 ? 1 : 0));
      if (gs) {
        // 끌려오는 보석만 잔상 1겹(HIGH)
        if (gm.homing && LW.quality.fxLevel === 0) {
          const gdx = LW.player.x - gm.x, gdy = LW.player.y - gm.y, gd = Math.sqrt(gdx * gdx + gdy * gdy);
          if (gd > 1) {
            ctx.globalAlpha = 0.4;
            drawFx(ctx, gs, gm.x - gdx / gd * gm.spd * 0.035, gm.y - gdy / gd * gm.spd * 0.035, s / 7.2);
            ctx.globalAlpha = 1;
          }
        }
        drawFx(ctx, gs, gm.x, gm.y, s / 7.2);
        continue;
      }      // 그림의 마름모 반높이 7.2를 기존 크기 s에 맞춘다
      ctx.fillStyle = red ? GEM_COLORS[2] : (gm.value >= 2 ? GEM_COLORS[1] : GEM_COLORS[0]);
      ctx.beginPath();
      ctx.moveTo(gm.x, gm.y - s); ctx.lineTo(gm.x + s * 0.75, gm.y);
      ctx.lineTo(gm.x, gm.y + s); ctx.lineTo(gm.x - s * 0.75, gm.y);
      ctx.closePath();
      ctx.fill();
    }
  }

  // 맵 아이템 그리기. 빛 번짐은 미리 그린 스프라이트를 쓴다.
  function glowAt(ctx, x, y, size, alpha) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha;
    ctx.drawImage(renderState.glow, x - size / 2, y - size / 2, size, size);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  // 상자: 갈색 상자와 금색 걸쇠. 보스 상자는 보라색에 더 크다
  function drawChest(ctx, it, bob) {
    const boss = it.kind === 1, k = boss ? 1.5 : 1;
    glowAt(ctx, it.x, it.y + bob, 56 * k, 0.6);
    const cs = fxSprite('chest', boss ? 1 : 0);
    if (cs) { drawFx(ctx, cs, it.x, it.y + bob, boss ? 1.25 : 0.8); return; }       // 몸통 폭 25를 기존 18(보스 27)에 가깝게 맞춘다
    const w = 18 * k, h = 13 * k, x = it.x - w / 2, y = it.y - h / 2 + bob;
    roundRect(ctx, x, y, w, h, 2.5);
    ctx.fillStyle = boss ? '#6a3a8a' : '#8a5a34'; ctx.fill();
    ctx.lineWidth = 1.6; ctx.strokeStyle = '#2b1a0e'; ctx.stroke();
    ctx.fillStyle = boss ? '#4a2866' : '#6e4524';
    ctx.fillRect(x + 1, y + 1, w - 2, h * 0.35);
    ctx.fillStyle = '#ffd34d';
    ctx.fillRect(it.x - 2 * k, y + h * 0.3, 4 * k, 5 * k);
  }

  // 촛대: 어두운 금속 받침과 밀랍 기둥, 위에 불꽃. 아무 공격에나 부서진다
  function drawCandle(ctx, it) {
    const x = it.x, y = it.y, fl = 1 + 0.12 * Math.sin(renderState.time * 11 + x);
    glowAt(ctx, x, y - 8, 48, 0.45);
    const cd = fxSprite('candle', 0);
    if (cd) drawFx(ctx, cd, x, y, 1);
    else {
      ctx.lineJoin = 'round';
      ctx.lineWidth = 1.5; ctx.strokeStyle = '#1c1a16';
      ctx.fillStyle = '#4a4640';
      roundRect(ctx, x - 6, y + 6, 12, 4, 1.5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ece0b8';
      roundRect(ctx, x - 3.2, y - 8, 6.4, 15, 1.5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#c9b98a';
      ctx.fillRect(x + 0.6, y - 7, 1.8, 13);
    }
    LW.drawFlame(ctx, x, y - 13, 8 * fl);
  }

  // 등잔 기름: 둥근 병과 노란 기름
  function drawOil(ctx, it, bob) {
    const x = it.x, y = it.y + bob;
    glowAt(ctx, x, y, 36, 0.5);
    const os = fxSprite('oil', 0);
    if (os) { drawFx(ctx, os, x, y, 1); return; }
    ctx.lineWidth = 1.5; ctx.strokeStyle = '#2b1a0e';
    ctx.fillStyle = '#d9a441';
    circle(ctx, x, y + 1.5, 6.5); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#8a5a34';
    ctx.fillRect(x - 2.2, y - 9, 4.4, 4); ctx.strokeRect(x - 2.2, y - 9, 4.4, 4);
    ctx.fillStyle = 'rgba(255,246,208,0.8)';
    circle(ctx, x - 2.2, y - 0.5, 1.6); ctx.fill();
  }

  // 자석종: 금색 종
  function drawBell(ctx, it, bob) {
    const x = it.x, y = it.y + bob;
    glowAt(ctx, x, y, 40, 0.5);
    const bs = fxSprite('bell', 0);
    if (bs) { drawFx(ctx, bs, x, y, 1); return; }
    ctx.lineWidth = 1.5; ctx.strokeStyle = '#3a2a08';
    ctx.fillStyle = '#e8b830';
    ctx.beginPath();
    ctx.moveTo(x - 8, y + 6); ctx.quadraticCurveTo(x - 7, y - 8, x, y - 8);
    ctx.quadraticCurveTo(x + 7, y - 8, x + 8, y + 6); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff1a8';
    ctx.fillRect(x - 3.5, y - 4, 1.8, 7);
    ctx.fillStyle = '#6a4a10';
    circle(ctx, x, y + 8, 2); ctx.fill();
  }

  // 정화의 빛: 하얀 별 모양 빛덩이
  function drawLight(ctx, it, bob) {
    const x = it.x, y = it.y + bob, pul = 1 + 0.12 * Math.sin(renderState.time * 8);
    let i;
    glowAt(ctx, x, y, 56 * pul, 0.8);
    const ls = fxSprite('light', 0);
    if (ls) { drawFx(ctx, ls, x, y, pul); return; }
    ctx.beginPath();
    for (i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, rr = (i & 1) ? 4 : 10 * pul;
      const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = '#f4fbff'; ctx.fill();
    ctx.lineWidth = 1.2; ctx.strokeStyle = '#7ac8ff'; ctx.stroke();
  }

  // 불꽃: 도둑에게서 되찾는 불. 그림이 없으면 불꽃 도형
  function drawFlamePick(ctx, it, bob) {
    const x = it.x, y = it.y + bob, pul = 1 + 0.1 * Math.sin(renderState.time * 10 + x);
    glowAt(ctx, x, y, 44 * pul, 0.7);
    const fs = fxSprite('flamepick', 0);
    if (fs) { drawFx(ctx, fs, x, y, pul); return; }
    LW.drawFlame(ctx, x, y, 14 * pul);
  }

  function drawPickups(ctx, l, r, t, b) {
    const items = LW.pickups.items, n = LW.pickups.count;
    for (let i = 0; i < n; i++) {
      const it = items[i];
      if (it.x < l || it.x > r || it.y < t || it.y > b) continue;
      // 수명이 5초 남으면 깜빡인다
      if (it.life > 0 && it.life < 5 && (((it.life * 6) | 0) & 1) === 0) continue;
      const bob = Math.sin(renderState.time * 3 + it.x) * 1.5;
      switch (it.kind) {
        case 0: case 1: drawChest(ctx, it, bob); break;
        case 2: drawCandle(ctx, it); break;
        case 3: drawOil(ctx, it, bob); break;
        case 4: drawBell(ctx, it, bob); break;
        case 5: drawLight(ctx, it, bob); break;
        case 6: drawFlamePick(ctx, it, bob); break;
      }
    }
  }

  // top이 true면 엘리트와 보스만 그린다(어둠 덮개 위에 다시 그려 가려지지 않게 한다)
  // ===== 봉화(DESIGN-130-LANTERN.md 7장) =====
  // 꺼진 봉화는 둘레에 점선 원(반경 lightR)과 진행 호, 켜진 봉화는 불꽃과 남은 불 막대. 그림이 없으면 돌 받침과 그릇 도형.
  const DASH = [5, 6], NODASH = [];
  function drawBrazierBody(ctx, x, y, lit) {
    const bs = fxSprite('brazier', lit ? 1 : 0);
    if (bs) { drawFx(ctx, bs, x, y, 1); return; }
    ctx.lineJoin = 'round'; ctx.lineWidth = 1.4; ctx.strokeStyle = '#1c1a16';
    ctx.fillStyle = '#6b665f';
    ctx.beginPath(); ctx.moveTo(x - 14, y + 23); ctx.lineTo(x + 14, y + 23); ctx.lineTo(x + 8, y + 4); ctx.lineTo(x - 8, y + 4); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#34363e';
    ctx.beginPath(); ctx.moveTo(x - 16, y - 6); ctx.quadraticCurveTo(x - 14, y + 9, x, y + 9); ctx.quadraticCurveTo(x + 14, y + 9, x + 16, y - 6); ctx.closePath(); ctx.fill(); ctx.stroke();
    ellipse(ctx, x, y - 6, 16, 3.6); ctx.fillStyle = lit ? '#c0501e' : '#4a4540'; ctx.fill(); ctx.stroke();
  }
  function drawBraziers(ctx, l, r, t, b) {
    if (!LW.LANTERN.on) return;
    const items = LW.braziers.items, BRAZIER = LW.LANTERN.brazier, safeR = LW.maps.cur.gloom ? LW.maps.cur.gloom.safeR : 0;
    for (let i = 0; i < items.length; i++) {
      const br = items[i];
      if (!br.on || br.x < l - 80 || br.x > r + 80 || br.y < t - 80 || br.y > b + 80) continue;
      const x = br.x, y = br.y;
      if (!br.lit) {
        ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(255,179,71,0.6)';
        ctx.setLineDash(DASH); ctx.lineDashOffset = -renderState.time * 8;
        circle(ctx, x, y, BRAZIER.lightR); ctx.stroke();
        ctx.setLineDash(NODASH);
        if (br.prog > 0) {
          ctx.beginPath(); ctx.arc(x, y, BRAZIER.lightR, -Math.PI / 2, -Math.PI / 2 + br.prog * TAU);
          ctx.lineWidth = 3.5; ctx.strokeStyle = '#ffd34d'; ctx.stroke();
          glowAt(ctx, x, y - 8, 40 + 70 * br.prog, 0.5 * br.prog);
        }
        drawBrazierBody(ctx, x, y, false);
      } else {
        const q = Math.min(1, br.fire / BRAZIER.fire * 1.5, br.life / 5), fl = 0.5 + 0.5 * q;
        // 그믐 숲: 어둠이 불을 갉아먹지 않는 안전 반경을 옅은 금색 원 하나(선 1개, 그라데이션 없음)로 보인다
        if (safeR > 0) { ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255,214,120,0.3)'; circle(ctx, x, y, safeR); ctx.stroke(); }
        glowAt(ctx, x, y - 10, 150 * fl, 0.6);
        drawBrazierBody(ctx, x, y, true);
        const h = 20 * fl * (1 + 0.1 * Math.sin(renderState.time * 12 + x));
        LW.drawFlame(ctx, x, y - 6 - h * 0.35, h);
        LW.drawFlame(ctx, x - 6, y - 5 - h * 0.2, h * 0.55);
        // 남은 불 막대
        ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x - 14, y + 27, 28, 3);
        ctx.fillStyle = '#ffb347'; ctx.fillRect(x - 14, y + 27, 28 * Math.min(1, br.fire / BRAZIER.fire), 3);     // 유물 화로 불씨로 B.fire를 넘어도 막대는 넘치지 않는다
      }
      if (br.burstT > 0) glowAt(ctx, x, y - 10, 120 + 520 * (1 - br.burstT / 0.5), 0.85 * br.burstT / 0.5);
      if (br.lit && br.healT > 0) drawBrazierHeal(ctx, br);
    }
  }
  // 봉화 회복: 그릇에서 플레이어로 불씨가 휘어 흘러들고, 플레이어 둘레에 따뜻한 빛과 오르는 + 표시. 난수 없이 R.time으로 움직인다.
  function drawBrazierHeal(ctx, br) {
    const player = LW.player, a = Math.min(1, br.healT / 0.3), sx = br.x, sy = br.y - 12, ex = player.x, ey = player.y - 4;
    const dx = ex - sx, dy = ey - sy, len = Math.sqrt(dx * dx + dy * dy) || 1, nx = -dy / len, ny = dx / len;
    let i, u, w, px, py, bend;
    ctx.globalCompositeOperation = 'lighter';
    for (i = 0; i < 6; i++) {
      u = (renderState.time * 1.6 + i / 6) % 1;
      bend = Math.sin(u * Math.PI) * 18 * (i % 2 ? 1 : -1);
      px = sx + dx * u + nx * bend; py = sy + dy * u + ny * bend;
      w = 2.2 + 1.6 * Math.sin(u * Math.PI);
      ctx.globalAlpha = a * (0.35 + 0.65 * Math.sin(u * Math.PI));
      ctx.fillStyle = i % 3 ? '#ffb347' : '#ffe9a0';
      circle(ctx, px, py, w); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    glowAt(ctx, ex, ey, 70 + 8 * Math.sin(renderState.time * 9), 0.45 * a);
    ctx.lineCap = 'round'; ctx.lineWidth = 2.4;
    for (i = 0; i < 3; i++) {
      u = (renderState.time * 0.9 + i / 3) % 1;
      px = ex + Math.sin(i * 2.1 + 0.7) * 16; py = ey - 6 - u * 26;
      w = 3.6;
      ctx.globalAlpha = a * Math.sin(u * Math.PI);
      ctx.strokeStyle = '#ffd34d';
      ctx.beginPath(); ctx.moveTo(px - w, py); ctx.lineTo(px + w, py); ctx.moveTo(px, py - w); ctx.lineTo(px, py + w); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // 화면 밖 봉화 화살표: 가장자리에 최대 2개. 색 3(꺼짐 호박, 켜짐 노랑, 도둑이 노리면 붉은 주황) x 16방향을 미리 그려 둔다.
  const ARW = 28;
  let arrowC = null;
  const ARW_COL = ['#ffb347', '#ffe36a', '#ff6a3c'];
  function buildArrows() {
    arrowC = [];
    for (let c = 0; c < 3; c++) {
      for (let d = 0; d < 16; d++) {
        const cv = makeCanvas(ARW * renderState.ppu, ARW * renderState.ppu), cx = cv.getContext('2d');
        cx.translate(cv.width / 2, cv.height / 2);
        cx.scale(renderState.ppu, renderState.ppu);
        cx.rotate(d * TAU / 16);
        cx.lineJoin = 'round';
        cx.beginPath(); cx.moveTo(11, 0); cx.lineTo(-7, -8); cx.lineTo(-3, 0); cx.lineTo(-7, 8); cx.closePath();
        cx.fillStyle = ARW_COL[c]; cx.fill();
        cx.lineWidth = 1.8; cx.strokeStyle = 'rgba(10,12,20,0.85)'; cx.stroke();
        arrowC.push(cv);
      }
    }
  }
  const arwI = [-1, -1], arwD = [0, 0];
  function drawBrazierArrows(ctx) {
    if (!LW.LANTERN.on) return;
    const view = LW.view, player = LW.player, items = LW.braziers.items, hw = view.w / 2, hh = view.h / 2;
    let i;
    arwI[0] = -1; arwI[1] = -1; arwD[0] = 1e12; arwD[1] = 1e12;
    for (i = 0; i < items.length; i++) {
      const br = items[i];
      if (!br.on) continue;
      const dx = br.x - player.x, dy = br.y - player.y;
      if (dx < hw - 18 && dx > -hw + 18 && dy < hh - 18 && dy > -hh + 18) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 < arwD[0]) { arwI[1] = arwI[0]; arwD[1] = arwD[0]; arwI[0] = i; arwD[0] = d2; }
      else if (d2 < arwD[1]) { arwI[1] = i; arwD[1] = d2; }
    }
    for (let k = 0; k < 2; k++) {
      if (arwI[k] < 0) continue;
      const b = items[arwI[k]], ex = b.x - player.x, ey = b.y - player.y;
      const sx = (hw - 30) / (Math.abs(ex) || 0.001), sy = (hh - 30) / (Math.abs(ey) || 0.001);
      let s = sx < sy ? sx : sy;
      if (s > 1) s = 1;
      const ang = Math.atan2(ey, ex), di = Math.round(ang / (TAU / 16)) & 15;
      const ci = b.hunted > 0 ? 2 : (b.lit ? 1 : 0);
      ctx.globalAlpha = 0.9;
      ctx.drawImage(arrowC[ci * 16 + di], hw + ex * s - ARW / 2, hh + ey * s - ARW / 2, ARW, ARW);
    }
    ctx.globalAlpha = 1;
  }

  function drawEnemies(ctx, run, l, r, t, b, top) {
    const items = LW.enemies.items, n = LW.enemies.count;
    const frameBase = (run.time * 6) | 0;
    for (let i = 0; i < n; i++) {
      const enemy = items[i];
      if (!enemy.active || enemy.x < l || enemy.x > r || enemy.y < t || enemy.y > b) continue;
      if (top && !enemy.elite && !enemy.boss) continue;
      const d = enemy.def;
      if (!d.spr) continue;      // 적 그림은 여러 프레임에 나눠 만든다. 아직 없으면 이번 프레임은 건너뛴다
      const spr = d.spr[enemy.flashT > 0 ? 2 : ((frameBase + enemy.uid) & 1)];
      const half = d.sprHalf * (enemy.r / d.r);
      if (enemy.elite) {
        ctx.beginPath(); ctx.ellipse(enemy.x, enemy.y + enemy.r * 0.4, enemy.r * 1.25, enemy.r * 0.95, 0, 0, TAU);
        ctx.fillStyle = 'rgba(255,211,77,0.18)'; ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = '#ffd34d'; ctx.stroke();
      }
      if (d.thief && enemy.vx < 0) {
        // 도둑 그림은 오른쪽을 본다: 왼쪽으로 달리면 좌우 반전
        ctx.save(); ctx.translate(enemy.x, enemy.y); ctx.scale(-1, 1);
        ctx.drawImage(spr, -half, -half, half * 2, half * 2);
        ctx.restore();
      } else ctx.drawImage(spr, enemy.x - half, enemy.y - half, half * 2, half * 2);
      if (enemy.carry > 0) {
        // 훔친 불을 등롱 틀 위에 든다: 불꽃과 빛 번짐
        const fy = enemy.y - enemy.r - 12, fh = 12 * (1 + 0.12 * Math.sin(renderState.time * 14 + enemy.uid));
        glowAt(ctx, enemy.x, fy, 52, 0.65);
        LW.drawFlame(ctx, enemy.x, fy, fh);
      }
      if (enemy.hp < enemy.maxHp) {
        const bw = enemy.r * 2, by = enemy.y - enemy.r - 7;
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fillRect(enemy.x - enemy.r, by, bw, 3);
        ctx.fillStyle = '#e04a4a';
        ctx.fillRect(enemy.x - enemy.r, by, bw * (enemy.hp / enemy.maxHp), 3);
      }
    }
  }

  // 깃털 질주의 올빼미 잔상: 위치 버퍼의 최근 몇 개를 가산으로 옅게(플레이어 밑에 깔린다)
  function drawOwlGhosts(ctx) {
    const skill = LW.skill;
    let i, on = false;
    if (skill.dashOn) {
      // 질주 중에는 몸 둘레에 서리빛 번짐이 붙는다
      ctx.globalCompositeOperation = 'lighter'; on = true;
      drawArt(ctx, 'glow', 2, LW.player.x, LW.player.y, 74, 74, 0, 0.85);
    }
    for (i = 0; i < 8; i++) {
      if (skill.oL[i] <= 0) continue;
      if (!on) { ctx.globalCompositeOperation = 'lighter'; on = true; }
      const spr = renderState.owl[skill.oF[i]];
      ctx.globalAlpha = skill.oL[i] / 0.24 * 0.95;
      ctx.drawImage(spr, skill.oX[i] - OWL_OX, skill.oY[i] - OWL_OY, spr.width / renderState.ppu, spr.height / renderState.ppu);
    }
    if (on) { ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; }
  }

  function drawPlayer(ctx, run) {
    const player = LW.player;
    const now = renderState.time;
    const f = 1 + 0.08 * Math.sin(now * 13 + Math.sin(now * 4.3) * 2.5);   // 불꽃 크기 +-8%
    const dir = player.facing >= 0 ? 1 : -1;
    const lan = LW.owlLantern(dir);
    const lx = player.x + lan.x * CS, ly = player.y + lan.y * CS;      // 그림이 CS배로 그려지므로 등불 위치도 같이 키운다

    // 빛 번짐. 불 비율 fr이 낮을수록 작아진다(연출만, 판정은 그대로)
    let fr = player.hp > 0 ? player.hp / player.maxHp : 0;
    if (fr > 1) fr = 1;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.min(1, 0.55 + 0.1 * Math.sin(now * 9) + 0.2 * player.gemGlow);
    const gz = 80 * (0.6 + 0.4 * fr) * (1 + 0.3 * player.gemGlow);
    ctx.drawImage(renderState.glow, lx - gz, ly - gz, gz * 2, gz * 2);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    // 스킬 무적 중에는 깜빡이지 않고 몸 둘레가 밝게 빛난다(맞은 뒤의 깜빡임과 구분)
    const sInv = player.skillInv > 0;
    if (sInv) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.55 + 0.25 * Math.sin(now * 20);
      ctx.drawImage(renderState.glow, player.x - 36 * CS, player.y - 36 * CS, 72 * CS, 72 * CS);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
    const blinkOff = !sInv && player.invuln > 0 && (((player.invuln * 12) | 0) & 1) === 1;
    if (!blinkOff) {
      const idx = (dir > 0 ? 0 : 2) + (((player.animT * 3.5) | 0) & 1);
      const spr = renderState.owl[idx];
      ctx.drawImage(spr, player.x - OWL_OX, player.y - OWL_OY, spr.width / renderState.ppu, spr.height / renderState.ppu);
      if (!owlLanternArt()) {
        ctx.fillStyle = '#ffe08a';
        ctx.fillRect(lx - 2.2 * CS, ly - 2.4 * CS, 4.4 * CS, 5.2 * CS);
      }
      LW.drawFlame(ctx, lx, ly + 0.4 * CS, 6.2 * (0.65 + 0.35 * fr) * f * CS);
    }
    // 불 게이지(그림이 커진 만큼 위로 올린다). 도둑이 들고 달아나는 불은 옆에 옅은 칸으로 보인다.
    const bw = 28, by = player.y - 27 * CS;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(player.x - bw / 2, by, bw, 4);
    ctx.fillStyle = fr < 0.3 ? '#ff6a3c' : '#ffb347';
    ctx.fillRect(player.x - bw / 2, by, bw * fr, 4);
    if (player.stolen > 0) {
      let sr = player.stolen / player.maxHp;
      if (sr > 1 - fr) sr = 1 - fr;
      ctx.fillStyle = 'rgba(255,179,71,0.3)';
      ctx.fillRect(player.x - bw / 2 + bw * fr, by, bw * sr, 4);
    }
  }

  // 투사체 그리기는 save, translate, rotate, restore 대신 setTransform으로 직접 놓는다(cos, sin은 한 번만 계산).
  // 회전을 놓은 뒤에는 projRot를 켜고, 투사체 묶음이 끝나면 월드 변환을 한 번 되돌린다. 도형으로 대신 그릴 때도 먼저 되돌린다.
  let projRot = false;
  const TRAIL_C = [1, Math.cos(0.35), Math.cos(0.7), Math.cos(1.05)], TRAIL_S = [0, Math.sin(0.35), Math.sin(0.7), Math.sin(1.05)];
  function projPlace(ctx, x, y, cs, sn) {
    ctx.setTransform(wmK * cs, wmK * sn, -wmK * sn, wmK * cs, wmK * x + wmX, wmK * y + wmY);
    projRot = true;
  }
  function projReset(ctx) {
    ctx.setTransform(wmK, 0, 0, wmK, wmX, wmY);
    projRot = false;
  }

  // 가시 원반: 회전하는 가시 원
  function drawDisc(ctx, p) {
    const rot = (p.maxLife - p.life) * 9, r = p.r;
    let i;
    const ds = fxSprite('disc', p.turn > 0 ? 1 : 0);       // turn이 있으면 칼날 폭풍
    if (ds) {
      const c0 = Math.cos(rot), s0 = Math.sin(rot), dk = r * 1.15 / 14.7;
      let tc, ts;
      // 같은 그림을 겹쳐 찍는 잔상은 쓰지 않는다(폰에서 이상한 잔상처럼 보였다). 빛 줄기는 drawBlooms가 그린다
      projPlace(ctx, p.x, p.y, c0, s0);
      drawFx(ctx, ds, 0, 0, dk);              // 그림의 가시 끝 반경 14.7을 기존 가시 끝 1.15r에 맞춘다
      return;
    }
    if (projRot) projReset(ctx);
    ctx.beginPath();
    for (i = 0; i < 16; i++) {
      const a = rot + i * Math.PI / 8, rr = (i & 1) ? r * 0.62 : r * 1.15;
      const px = p.x + Math.cos(a) * rr, py = p.y + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = '#7bd88f';
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = '#1d4a2a';
    ctx.stroke();
    ctx.fillStyle = '#1d4a2a';
    circle(ctx, p.x, p.y, r * 0.3); ctx.fill();
  }

  function drawProjectiles(ctx, l, r, t, b) {
    const items = LW.projectiles.items, n = LW.projectiles.count;
    ctx.lineCap = 'round';
    projRot = false;
    for (let i = 0; i < n; i++) {
      const p = items[i];
      if (p.x < l || p.x > r || p.y < t || p.y > b) continue;
      if (p.kind === 1) { drawDisc(ctx, p); continue; }
      const wp = LW.game.weapons[p.slot], ev = wp && wp.evolved ? 1 : 0, es = fxSprite('ember', ev);
      if (es) {
        const ea = Math.atan2(p.dy, p.dx), ek = p.r / (ev ? 6 : 4.6), ec = Math.cos(ea), esn = Math.sin(ea);
        // 같은 그림을 겹쳐 찍는 잔상은 쓰지 않는다. 빛 줄기는 drawBlooms가 그린다
        projPlace(ctx, p.x, p.y, ec, esn);
        drawFx(ctx, es, 0, 0, ek);      // 날개 반폭을 판정 반경 p.r에 맞춘다
        continue;
      }
      if (projRot) projReset(ctx);
      ctx.strokeStyle = '#ff7a2a';
      ctx.lineWidth = p.r * 0.8;
      ctx.beginPath();
      ctx.moveTo(p.x - p.dx * 12, p.y - p.dy * 12);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      ctx.fillStyle = '#ffd34d';
      circle(ctx, p.x, p.y, p.r); ctx.fill();
      ctx.fillStyle = '#fff6d0';
      circle(ctx, p.x, p.y, p.r * 0.5); ctx.fill();
    }
    if (projRot) projReset(ctx);
    ctx.globalAlpha = 1;
  }

  // 장판, 폭발, 예고, 번개 연출
  const BLAST_FILL = ['255,154,60', '182,224,74', '230,60,60'];
  // 테마별 채우기와 테두리 색 문자열은 미리 만들어 둔다(프레임마다 새로 만들지 않는다)
  const BLAST_FILLS = [], BLAST_STROKES = [];
  for (let bf = 0; bf < BLAST_FILL.length; bf++) {
    BLAST_FILLS.push('rgba(' + BLAST_FILL[bf] + ',0.55)');
    BLAST_STROKES.push('rgba(' + BLAST_FILL[bf] + ',1)');
  }
  // 심은 등불(미루 스킬): 바닥 빛 원과 땅에 꽂힌 등불. 처음 0.25초 동안 켜지고 마지막 0.6초 동안 사그라든다.
  function drawBeacon(ctx, a) {
    const zs = fxSprite('beacon_zone', 0);
    let fade = Math.min(1, a.life / 0.6, (a.maxLife - a.life) / 0.25 + 0.02);
    if (fade < 0) fade = 0;
    const pul = 0.85 + 0.15 * Math.sin(renderState.time * 5 + a.x);
    ctx.globalAlpha = fade * pul;
    if (zs) {
      const sz = a.r * 2 * 64 / 62;           // 그림의 빛 원 반경 62가 장판 반경에 맞는다
      ctx.drawImage(zs.c, a.x - sz / 2, a.y - sz / 2, sz, sz);
    } else {
      circle(ctx, a.x, a.y, a.r);
      ctx.fillStyle = 'rgba(255,190,90,0.2)'; ctx.fill();
      ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255,211,77,0.6)'; ctx.stroke();
    }
    ctx.globalAlpha = fade;
    const ls = fxSprite('lantern', 1), fl = 1 + 0.1 * Math.sin(renderState.time * 11 + a.y);
    if (ls) ctx.drawImage(ls.c, a.x - 8.4, a.y - 17, 16.8, 19.6);       // 등불은 1.4배, 아래 끝이 장판 중심
    LW.drawFlame(ctx, a.x, a.y - 9.4, 8 * fl);
    ctx.globalAlpha = 1;
  }

  // 서리 낫 휘두름: 낫 날이 플레이어 둘레를 호로 돈다. 날 뒤로 초승달 모양 잔상이 남고 휘두른 뒤 옅어진다.
  // 각도는 무기(behaviors.js)가 쓰는 LW.swingU, LW.swingAng를 그대로 써서 판정과 그림이 맞는다. 위치는 플레이어를 따라간다.
  // 잔상은 바깥 호 하나와 안쪽 곡선 하나로 이은 경로 하나다. 겹마다 꼬리 시작점만 달라 안쪽 가장자리가 겹쳐 매끄럽다.
  // 객체를 만들지 않고 경로만 쓴다. 겹 수는 fxLevel로 줄인다(0단계 3장, 1단계 2장, 그 밖 1장).
  const SW_STEP = 14;
  const SW_LAYER_F = [0, 0.35, 0.65];            // 겹별 꼬리 시작 위치(0 꼬리 끝, 1 날 끝)
  const SW_LAYER_A = [0.2, 0.22, 0.3];           // 겹별 불투명도
  const SW_LAYER_A2 = [0.34, 0.3, 0.3];          // 진화형(더 밝게)
  // 초승달 한 겹: 꼬리 비율 f0부터 날 끝(1)까지. 두께는 날 쪽이 가장 두껍고 꼬리로 갈수록 가늘다.
  function swCrescent(ctx, x, y, r, tail, head, ccw, f0, thick) {
    const span = head - tail;
    let k, f, ang, rr;
    ctx.beginPath();
    ctx.arc(x, y, r, tail + span * f0, head, ccw);
    for (k = SW_STEP; k >= 0; k--) {
      f = f0 + (1 - f0) * k / SW_STEP;
      ang = tail + span * f;
      rr = r - thick * Math.pow(f, 1.4);
      ctx.lineTo(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr);
    }
    ctx.closePath();
  }
  // 굽은 낫 날: 자루 끝(ba 각도 뒤)에서 바깥으로 휘어 날 끝(head)에서 뾰족해진다.
  function swBlade(ctx, x, y, r, head, d, ba, wid) {
    const hb = head - d * ba, c = Math.cos, s = Math.sin, a1 = hb + d * ba * 0.35, a2 = head - d * ba * 0.3;
    const ro = r * (1.1 + wid * 0.5), ri = r * (0.9 - wid * 0.2), rb = r * (0.7 - wid * 0.9);
    ctx.beginPath();
    ctx.moveTo(x + c(hb) * r * 0.7, y + s(hb) * r * 0.7);
    ctx.quadraticCurveTo(x + c(a1) * ro, y + s(a1) * ro, x + c(head) * r * 1.02, y + s(head) * r * 1.02);
    ctx.quadraticCurveTo(x + c(a2) * ri, y + s(a2) * ri, x + c(hb) * rb, y + s(hb) * rb);
    ctx.closePath();
  }
  function drawSwing(ctx, a) {
    const player = LW.player, el = a.maxLife - a.life, anim = a.sy, d = a.extra, span = a.sx, n = a.tick || 1, circle = a.flag === 1;
    const t = el >= anim ? 1 : el / anim, u = LW.swingU(t), fade = el > anim ? 1 - (el - anim) / (a.maxLife - anim) : 1;
    if (fade <= 0) return;
    const r = a.r, arm = TAU / n, uTail = Math.max(0, u - 0.6), x = player.x, y = player.y, ccw = d < 0;
    let i, k;
    const fl = LW.quality.fxLevel, layers = fl === 0 ? 3 : fl === 1 ? 2 : 1, la = circle ? SW_LAYER_A2 : SW_LAYER_A;
    const thick = r * (circle ? 0.5 : 0.4), ba = circle ? 0.42 : 0.38, old = ctx.globalAlpha;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (i = 0; i < n; i++) {
      const c = a.ang + i * arm, head = LW.swingAng(c, d, span, u), tail = LW.swingAng(c, d, span, uTail);
      if (Math.abs(head - tail) > 0.02) {
        ctx.fillStyle = circle ? '#b8ecff' : '#9fe0ff';
        for (k = 0; k < layers; k++) {
          ctx.globalAlpha = fade * la[layers === 1 ? 1 : k];
          swCrescent(ctx, x, y, r, tail, head, ccw, SW_LAYER_F[layers === 1 ? 1 : k], thick);
          ctx.fill();
        }
        // 바깥 가장자리: 날 쪽이 밝고 꼬리 쪽이 옅은 선 두 번
        ctx.strokeStyle = '#e6f8ff'; ctx.lineWidth = circle ? 2.2 : 1.6;
        ctx.globalAlpha = fade * 0.35;
        ctx.beginPath(); ctx.arc(x, y, r, tail, head, ccw); ctx.stroke();
        ctx.globalAlpha = fade * 0.75;
        ctx.beginPath(); ctx.arc(x, y, r, tail + (head - tail) * 0.55, head, ccw); ctx.stroke();
      }
      // 짧고 반투명한 자루, 굽은 낫 날(밝은 테두리)
      const hb = head - d * ba;
      ctx.globalAlpha = fade * 0.4;
      ctx.lineWidth = 2.5; ctx.strokeStyle = '#7f93aa';
      ctx.beginPath(); ctx.moveTo(x + Math.cos(hb) * 10, y + Math.sin(hb) * 10); ctx.lineTo(x + Math.cos(hb) * r * 0.72, y + Math.sin(hb) * r * 0.72); ctx.stroke();
      ctx.globalAlpha = fade;
      swBlade(ctx, x, y, r, head, d, ba, circle ? 0.26 : 0.22);
      ctx.fillStyle = circle ? '#d8f4ff' : '#cdeeff'; ctx.fill();
      ctx.lineWidth = circle ? 2 : 1.6; ctx.strokeStyle = '#ffffff'; ctx.stroke();
    }
    ctx.globalAlpha = old;
  }

  // 독 장판과 삼키는 늪
  function drawPoison(ctx, a) {
    ctx.globalAlpha = Math.min(1, a.life / 0.4);
    const ps = fxSprite('pool', a.flag ? 1 : 0);         // flag가 있으면 삼키는 늪
    if (ps) {
      const psz = a.r * 2 * 64 / 62;                       // 그림의 늪 반경 62가 장판 반경에 맞는다
      ctx.drawImage(ps.c, a.x - psz / 2, a.y - psz / 2, psz, psz);
      ctx.globalAlpha = 1;
      return;
    }
    circle(ctx, a.x, a.y, a.r);
    ctx.fillStyle = a.flag ? 'rgba(90,40,140,0.45)' : 'rgba(122,79,176,0.32)'; ctx.fill();
    ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(185,140,240,0.7)'; ctx.stroke();
    ctx.fillStyle = 'rgba(210,180,255,0.5)';
    for (let q = 0; q < 3; q++) {
      const ph = renderState.time * 1.3 + q * 2.1 + a.x * 0.01;
      circle(ctx, a.x + Math.cos(ph * 2) * a.r * 0.5, a.y - ((ph % 1) - 0.5) * a.r * 0.8, 2.5);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // 폭발 연출
  function drawBlast(ctx, a, p) {
    const bls = fxSprite('blast', a.flag);              // 0 주황, 1 연두, 2 빨강(기존 BLAST_FILL 순서)
    if (bls) {
      const bsz = a.r * (0.4 + 0.6 * p) * 2 * 64 / 62;
      ctx.globalAlpha = 1 - p;
      ctx.drawImage(bls.c, a.x - bsz / 2, a.y - bsz / 2, bsz, bsz);
      ctx.globalAlpha = 1;
      return;
    }
    ctx.globalAlpha = (1 - p) * 0.7;
    circle(ctx, a.x, a.y, a.r * (0.4 + 0.6 * p));
    ctx.fillStyle = BLAST_FILLS[a.flag]; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = BLAST_STROKES[a.flag]; ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // 낙뢰 연출(그림이 있으면 4번 층 가산 묶음이 그린다)
  function drawBolt(ctx, a) {
    ctx.globalAlpha = Math.min(1, a.life / 0.12);
    circle(ctx, a.x, a.y, a.r);
    ctx.fillStyle = 'rgba(255,242,122,0.4)'; ctx.fill();
    if (LW.ART.fx.bolt) { ctx.globalAlpha = 1; return; }      // 번개 그림은 4번 층 가산 묶음에서 그린다

    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(a.x + 10, a.y - 150); ctx.lineTo(a.x - 8, a.y - 100);
    ctx.lineTo(a.x + 7, a.y - 55); ctx.lineTo(a.x - 4, a.y - 20); ctx.lineTo(a.x, a.y);
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(255,242,122,0.6)'; ctx.stroke();
    ctx.lineWidth = 2; ctx.strokeStyle = '#ffffff'; ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // 날아가는 항아리
  function drawFlask(ctx, a, p) {
    circle(ctx, a.x, a.y, a.r);
    ctx.strokeStyle = 'rgba(185,140,240,0.35)'; ctx.lineWidth = 1; ctx.stroke();
    const fks = fxSprite('flask', 0), fkx = a.sx + (a.x - a.sx) * p, fky = a.sy + (a.y - a.sy) * p - Math.sin(p * Math.PI) * 50;
    if (fks) { drawFx(ctx, fks, fkx, fky, 1); return; }
    ctx.fillStyle = '#a56bd8';
    circle(ctx, fkx, fky, 5);
    ctx.fill();
    ctx.lineWidth = 1.2; ctx.strokeStyle = '#2a1640'; ctx.stroke();
  }

  // 심은 씨앗
  function drawSeed(ctx, a) {
    const armed = a.tickT >= 0.5, sds = fxSprite('seed', armed ? 1 : 0);       // 0 대기, 1 무장
    if (sds) drawFx(ctx, sds, a.x, a.y, 1);
    else {
      ctx.fillStyle = armed && (((renderState.time * 6) | 0) & 1) ? '#f4ff9a' : '#b6e04a';
      circle(ctx, a.x, a.y, 4.5); ctx.fill();
      ctx.lineWidth = 1.2; ctx.strokeStyle = '#2f4a10'; ctx.stroke();
    }
    if (armed) {
      ctx.globalAlpha = 0.35; circle(ctx, a.x, a.y, 24);
      ctx.strokeStyle = '#b6e04a'; ctx.stroke(); ctx.globalAlpha = 1;
    }
  }

  // 예고 원
  function drawTele(ctx, a, p) {
    circle(ctx, a.x, a.y, a.r);
    ctx.fillStyle = 'rgba(230,60,60,0.14)'; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,90,90,0.9)'; ctx.stroke();
    circle(ctx, a.x, a.y, a.r * p);
    ctx.fillStyle = 'rgba(230,60,60,0.32)'; ctx.fill();
  }

  // danger가 false면 예고 원을 뺀 장판 전부(1번 층), true면 예고 원만(5번 층, 모든 아군 이펙트 위)
  function drawAreas(ctx, l, r, t, b, danger) {
    const items = LW.areas.items, n = LW.areas.count, AREA = LW.AREA;
    let i;
    for (i = 0; i < n; i++) {
      const a = items[i];
      if ((a.kind === AREA.TELE) !== danger) continue;
      const ext = a.r + 20;
      if (a.x + ext < l || a.x - ext > r || a.y + ext < t || a.y - ext > b) continue;
      let p = a.maxLife > 0 ? 1 - a.life / a.maxLife : 1;
      if (p < 0) p = 0;
      switch (a.kind) {
        case AREA.POISON: drawPoison(ctx, a); break;
        case AREA.BLAST: drawBlast(ctx, a, p); break;
        case AREA.SWING:
          drawSwing(ctx, a);
          break;
        case AREA.BOLT: drawBolt(ctx, a); break;
        case AREA.CHAIN:
          break;                                               // 연쇄 선은 4번 층 가산 묶음에서 그린다
        case AREA.FLASK: drawFlask(ctx, a, p); break;
        case AREA.SEED: drawSeed(ctx, a); break;
        case AREA.BEACON:
          drawBeacon(ctx, a);
          break;
        case AREA.TELE: drawTele(ctx, a, p); break;
      }
    }
  }

  // 스킬 연출: 새벽 섬광 고리, 눈보라 눈송이, 질주 잔상 깃털. 상태는 LW.skill에 있고 여기서는 읽기만 한다.
  function drawSkillFx(ctx) {
    const skill = LW.skill;
    let i;
    if (skill.fxT > 0) {
      const p = 1 - skill.fxT / skill.fxMax;
      if (skill.fxKind === 1) {
        // 빛 고리가 중심에서 반경까지 빠르게 퍼지며 사라진다
        const rs = fxSprite('skill_ring', 0), rad = skill.fxR * (0.2 + 0.8 * p * (2 - p)), size = rad * 2 * 64 / 62;
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 1 - p;
        if (rs) ctx.drawImage(rs.c, skill.fxX - size / 2, skill.fxY - size / 2, size, size);
        else { circle(ctx, skill.fxX, skill.fxY, rad); ctx.lineWidth = 5; ctx.strokeStyle = '#fff6d0'; ctx.stroke(); }
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
      } else if (skill.fxKind === 2) {
        // 눈송이가 시야 전체에 흩날리며 내려앉는다
        const ss = fxSprite('snow', 0);
        ctx.globalAlpha = Math.min(1, (1 - p) * 2);
        for (i = 0; i < skill.SN; i++) {
          const v = skill.snowV[i], x = skill.fxX + skill.snowX[i] + Math.sin(p * 6 + i) * 8, y = skill.fxY + skill.snowY[i] + p * (40 + v * 50);
          const sz2 = 9 + v * 9;
          if (ss) ctx.drawImage(ss.c, x - sz2 / 2, y - sz2 / 2, sz2, sz2);
          else { ctx.fillStyle = '#e6f8ff'; ctx.fillRect(x - 2, y - 2, 4, 4); }
        }
        ctx.globalAlpha = 1;
      }
    }
    const fs = fxSprite('feather', 0);
    for (i = 0; i < skill.fN; i++) {
      if (skill.fL[i] <= 0) continue;
      ctx.save();
      ctx.translate(skill.fX[i], skill.fY[i]);
      ctx.rotate(skill.fA[i]);
      ctx.globalAlpha = skill.fL[i] / 0.35;
      if (fs) ctx.drawImage(fs.c, -12, -6, 24, 12);
      else { ctx.fillStyle = '#e8d3a8'; ctx.fillRect(-9, -2, 18, 4); }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  // 돌진 예고선: 멧돼지와 마지막 그림자가 방향을 고정하고 기다리는 동안 그 방향으로 붉은 띠를 보여준다
  function drawChargeLines(ctx, l, r, t, b) {
    const items = LW.enemies.items, n = LW.enemies.count;
    for (let i = 0; i < n; i++) {
      const enemy = items[i];
      if (!enemy.active || enemy.aiState !== 1 || (enemy.def.ai !== 'charge' && enemy.def.ai !== 'last')) continue;
      if (enemy.x < l - 300 || enemy.x > r + 300 || enemy.y < t - 300 || enemy.y > b + 300) continue;
      const len = enemy.def.ai === 'last' ? 400 * 0.5 : 340 * 0.6;
      const nx = -enemy.ay * enemy.r, ny = enemy.ax * enemy.r;
      const x2 = enemy.x + enemy.ax * (len + enemy.r), y2 = enemy.y + enemy.ay * (len + enemy.r);
      ctx.globalAlpha = 0.28 + 0.2 * Math.sin(renderState.time * 30);
      ctx.beginPath();
      ctx.moveTo(enemy.x + nx, enemy.y + ny); ctx.lineTo(x2 + nx, y2 + ny);
      ctx.lineTo(x2 - nx, y2 - ny); ctx.lineTo(enemy.x - nx, enemy.y - ny);
      ctx.closePath();
      ctx.fillStyle = '#e63c3c'; ctx.fill();
      ctx.globalAlpha = 0.8;
      ctx.lineWidth = 1.5; ctx.strokeStyle = '#ff6a6a'; ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  // 적 탄: 어두운 붉은 핵과 주황 테두리
  function drawEBullets(ctx, l, r, t, b) {
    const items = LW.ebullets.items, n = LW.ebullets.count;
    for (let i = 0; i < n; i++) {
      const q = items[i];
      if (q.x < l || q.x > r || q.y < t || q.y > b) continue;
      const bs = fxSprite('ebullet', 0);
      if (bs) { drawFx(ctx, bs, q.x, q.y, (q.r + 1.5) / 6.9); continue; }     // 그림 바깥 반경 6.9를 기존 q.r+1.5에 맞춘다
      circle(ctx, q.x, q.y, q.r + 1.5);
      ctx.fillStyle = '#ff7a3a'; ctx.fill();
      circle(ctx, q.x, q.y, q.r * 0.7);
      ctx.fillStyle = '#5a1020'; ctx.fill();
    }
  }

  // 항상 켜진 무기 연출: 불빛 고리, 맴도는 등불
  function drawWeaponFx(ctx, run) {
    const player = LW.player, list = run.weapons;
    for (let i = 0; i < list.length; i++) {
      const weapon = list[i], bh = weapon.def.behavior;
      if (bh === 'halo') {
        const hr = weapon.curR || 55, hot = weapon.pulse > 0.18;
        circle(ctx, player.x, player.y, hr);
        ctx.fillStyle = weapon.evolved ? 'rgba(255,233,168,0.10)' : 'rgba(185,169,154,0.09)'; ctx.fill();
        ctx.lineWidth = hot ? 3 : 1.5;
        ctx.strokeStyle = weapon.evolved ? 'rgba(255,233,168,0.7)' : 'rgba(200,186,172,' + (hot ? 0.85 : 0.4) + ')';
        ctx.stroke();
        // 틱마다 안에서 밖으로 번지는 얇은 선 고리(weapon.pulse에서 계산, 풀 없음)
        if (weapon.pulse > 0) {
          const hp = 1 - weapon.pulse / 0.3;
          circle(ctx, player.x, player.y, hr * (0.2 + 0.8 * hp));
          ctx.globalAlpha = (1 - hp) * 0.9;
          ctx.lineWidth = 1.4;
          ctx.strokeStyle = weapon.evolved ? '#fff3c4' : '#e8ddd0';
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
      } else if (bh === 'orbit' && weapon.on) {
        for (let k = 0; k < weapon.pn; k++) {
          const x = weapon.px[k], y = weapon.py[k];
          ctx.fillStyle = '#34363e';
          roundRect(ctx, x - 4.5, y - 5.5, 9, 11, 2.2); ctx.fill();
          ctx.lineWidth = 1.3; ctx.strokeStyle = '#15161a'; ctx.stroke();
          ctx.fillStyle = '#ffe08a';
          ctx.fillRect(x - 2.8, y - 3.6, 5.6, 7.2);
          LW.drawFlame(ctx, x, y + 0.5, 7);
        }
      }
    }
  }

  // ===== 가산 빛 번짐(DESIGN-110-TIME-FX.md F.1 층 2, 4) =====
  // 바닥 빛(적 밑): 무장한 씨앗, 삼키는 늪 중심. 합성 모드는 처음 쓸 때 한 번만 바꾼다.
  function drawGround(ctx, run, l, r, t, b) {
    const items = LW.areas.items, n = LW.areas.count, AREA = LW.AREA;
    let on = false, i;
    fxCount = true;
    for (i = 0; i < n; i++) {
      const a = items[i];
      if (a.x + a.r < l || a.x - a.r > r || a.y + a.r < t || a.y - a.r > b) continue;
      const armed = a.kind === AREA.SEED && a.tickT >= 0.5, swamp = a.kind === AREA.POISON && a.flag === 1, bcn = a.kind === AREA.BEACON;
      if (!armed && !swamp && !bcn) continue;
      if (swamp && fxArea > fxBudget * CAP_PART0) { LW.effects.stats.areaSkip++; continue; }
      if (!on) { ctx.globalCompositeOperation = 'lighter'; on = true; }
      if (bcn) {
        // 심은 등불 밑 빛 번짐(크기 120, 깜빡임). 켜질 때와 꺼질 때는 장판과 같은 비율로 변한다
        let bfade = Math.min(1, a.life / 0.6, (a.maxLife - a.life) / 0.25 + 0.02);
        if (bfade < 0) bfade = 0;
        drawArt(ctx, 'glow', 0, a.x, a.y - 6, 120, 120, 0, bfade * (0.7 + 0.2 * Math.sin(renderState.time * 13 + a.x) + 0.1 * Math.sin(renderState.time * 29)));
      } else if (armed) drawArt(ctx, 'glow', 4, a.x, a.y, 30 + 6 * Math.sin(renderState.time * 10 + a.x), 30 + 6 * Math.sin(renderState.time * 10 + a.x), 0, 0.85);
      else drawArt(ctx, 'glow', 3, a.x, a.y, a.r * 1.1, a.r * 1.1, 0, Math.min(1, a.life / 0.4) * (0.55 + 0.15 * Math.sin(renderState.time * 3 + a.y)));
    }
    // 보스 밑 늪 보라 빛 번짐 한 장
    const bs = LW.enemies.boss;
    if (bs && bs.active && bs.boss && fxArea <= fxBudget * CAP_PART0) {
      if (!on) { ctx.globalCompositeOperation = 'lighter'; on = true; }
      const bgs = bs.r * 3.4;
      drawArt(ctx, 'glow', 3, bs.x, bs.y + bs.r * 0.2, bgs, bgs, 0, 0.7 + 0.15 * Math.sin(renderState.time * 3));
    }
    if (on) { ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; }
    fxCount = false;
  }

  // 투사체와 무기 밑 빛(투사체 밑 빛 번짐, 속도 방향 줄기, 등롱 빛과 잔상, 궤도 고리, 성역 고리). 화질 단계가 겹 수를 정한다.
  function drawBlooms(ctx, run, l, r, t, b) {
    const quality = LW.quality, items = LW.projectiles.items, n = LW.projectiles.count, list = run.weapons, player = LW.player;
    let i, j, k;
    const capB = fxBudget * CAP_BLOOM, capO = fxBudget * CAP_ORBIT;
    ctx.globalCompositeOperation = 'lighter';
    fxCount = true;
    if (quality.bloom > 0) {
      for (i = 0; i < n; i++) {
        if (fxArea > capB) { LW.effects.stats.areaSkip += n - i; break; }       // 예산을 넘으면 남은 빛 번짐을 건너뛴다
        const p = items[i];
        if (p.x < l || p.x > r || p.y < t || p.y > b) continue;
        const wp = list[p.slot], ev = wp && wp.evolved;
        if (quality.bloom < 2 && !ev) continue;
        if (p.kind === 1) {
          if (!ev) continue;
          // 칼날 폭풍: 연두 빛 번짐과 회전 접선 방향 줄기 세 개
          drawArt(ctx, 'glow', 4, p.x, p.y, p.r * 3.6, p.r * 3.6, 0, 0.7);
          const rot = (p.maxLife - p.life) * 9;
          for (j = 0; j < 3; j++) {
            const ra = rot + j * TAU / 3;
            drawArt(ctx, 'streak', 2, p.x + Math.cos(ra) * p.r * 1.05, p.y + Math.sin(ra) * p.r * 1.05, 30, 8, ra + 1.5708, 0.85);
          }
        } else if (ev) {
          // 태양창: 금빛 줄기를 속도 방향으로 늘려 두 겹, 금빛 흰 번짐
          const ea = Math.atan2(p.dy, p.dx);
          drawArt(ctx, 'glow', 1, p.x, p.y, 46, 46, 0, 0.8);
          drawArt(ctx, 'streak', 1, p.x - p.dx * 4, p.y - p.dy * 4, 66, 13, ea, 0.95);
          drawArt(ctx, 'streak', 1, p.x - p.dx * 15, p.y - p.dy * 15, 66, 11, ea, 0.5);
        } else drawArt(ctx, 'glow', 0, p.x, p.y, 32, 32, 0, 0.75);
      }
    }
    for (i = 0; i < list.length; i++) {
      const weapon = list[i], bh = weapon.def.behavior;
      if (fxArea > capO) { if (bh === 'orbit' || bh === 'halo') LW.effects.stats.areaSkip++; continue; }
      if (bh === 'orbit' && weapon.on) {
        const cnt = weapon.pn, rr = weapon.curR, tn = quality.trail > 0 ? (weapon.evolved ? quality.trail + 1 : quality.trail) : 0;
        for (k = 0; k < cnt; k++) {
          ctx.globalAlpha = 0.5;
          fxArea += 52 * 52;
          ctx.drawImage(renderState.glow, weapon.px[k] - 26, weapon.py[k] - 26, 52, 52);
          // 궤도를 따라 뒤로 이어지는 옅은 빛 호. 같은 그림을 겹쳐 찍지 않는다(폰에서 이상한 잔상처럼 보였다)
          if (tn > 0) {
            const oa = weapon.ang + k * TAU / cnt, span = 0.22 * (tn + 1);
            ctx.globalAlpha = 0.22; ctx.strokeStyle = '#ffcf6a'; ctx.lineWidth = 7; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.arc(player.x, player.y, rr, oa - span, oa - 0.12); ctx.stroke();
            ctx.globalAlpha = 0.35; ctx.lineWidth = 2.5;
            ctx.beginPath(); ctx.arc(player.x, player.y, rr, oa - span * 0.6, oa - 0.12); ctx.stroke();
            fxArea += rr * span * 7;
          }
        }
        // 꺼지지 않는 등불: 궤도 반경을 따라 옅은 빛 띠 한 장
        if (weapon.evolved) {
          const bs = 128 * rr / 53;
          if (fxArea + bs * bs <= capO) drawArt(ctx, 'ring_soft', 0, player.x, player.y, bs, bs, 0, 0.25);
          else LW.effects.stats.areaSkip++;
        }
      } else if (bh === 'halo' && weapon.evolved && quality.fxLevel <= 1) {
        // 성스러운 빛 고리: 반경 가장자리에 옅은 금빛 띠(HIGH, MID만)
        const hs = weapon.curR * 2 * 64 / 60;
        if (fxArea + hs * hs <= capO) drawArt(ctx, 'ring_soft', 0, player.x, player.y, hs, hs, 0, 0.38 + 0.1 * Math.sin(renderState.time * 4));
        else LW.effects.stats.areaSkip++;
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    fxCount = false;
  }

  // 4번 층 가산 묶음 안에서 그리는 월드 빛: 낙뢰, 연쇄 번개, 빙결된 적 위 반짝임
  function drawAddWorld(ctx, run, l, r, t, b) {
    const items = LW.areas.items, n = LW.areas.count, AREA = LW.AREA;
    let i;
    for (i = 0; i < n; i++) {
      const a = items[i];
      let p = a.maxLife > 0 ? 1 - a.life / a.maxLife : 1;
      if (p < 0) p = 0;
      if (a.kind === AREA.BOLT) {
        if (a.x + 60 < l || a.x - 60 > r || a.y + 20 < t || a.y - 170 > b) continue;
        const ba = Math.min(1, a.life / 0.12);
        drawArt(ctx, 'bolt', 0, a.x, a.y - 80, 48, 160, 0, ba);                 // 그림의 아래 끝(0, 80)이 낙뢰 지점
        drawArt(ctx, 'spark', 0, a.x, a.y, 64, 64, 0, ba);
      } else if (a.kind === AREA.BEACON && a.tick > 0) {
        // 틱마다 번지는 얇은 고리(tickT에서 계산)
        const bp = 1 - a.tickT / a.tick;
        if (bp > 0 && bp < 1) {
          ctx.beginPath(); ctx.arc(a.x, a.y, a.r * bp, 0, TAU);
          ctx.globalAlpha = (1 - bp) * 0.7; ctx.lineWidth = 1.3; ctx.strokeStyle = '#ffe9a8'; ctx.stroke();
        }
      } else if (a.kind === AREA.CHAIN) {
        // 굵은 옅은 선과 가는 흰 선, 두 번(가산)
        const ca = Math.min(1, a.life / 0.1), mx = (a.sx + a.x) / 2 + 6, my = (a.sy + a.y) / 2 - 6;
        ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(mx, my); ctx.lineTo(a.x, a.y);
        ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        ctx.globalAlpha = ca * 0.5; ctx.lineWidth = 7; ctx.strokeStyle = '#ffe85a'; ctx.stroke();
        ctx.globalAlpha = ca; ctx.lineWidth = 1.7; ctx.strokeStyle = '#ffffff'; ctx.stroke();
      }
    }
    // 보스 상자 위에 보라 빛 기둥을 계속 세워 위치를 알린다
    const pk = LW.pickups.items, pn = LW.pickups.count;
    for (i = 0; i < pn; i++) {
      const it = pk[i];
      if (it.kind !== 1 || it.x < l - 30 || it.x > r + 30 || it.y < t - 120 || it.y > b + 130) continue;
      drawArt(ctx, 'pillar', 1, it.x, it.y + 8 - 64 * 1.4, 32 * 1.4, 128 * 1.4, 0, 0.7 + 0.2 * Math.sin(renderState.time * 4));
    }
    // 눈보라 날갯짓: 서리 날개 한 쌍이 0.35초 동안 펼쳐지고 옅어진다(플레이어를 따라간다)
    const skill = LW.skill, player = LW.player;
    if (skill.fxKind === 2 && skill.fxT > 0) {
      const el = skill.fxMax - skill.fxT, op = Math.min(1, el / 0.35), wa = el < 0.35 ? 1 : Math.max(0, 1 - (el - 0.35) / 0.45);
      if (wa > 0) {
        const ws = 128 * (0.5 + 1.0 * op * (2 - op)), wh = ws * 0.75;
        drawArt(ctx, 'wing_arc', 0, player.x + 0.25 * ws, player.y - 0.36 * wh, ws, wh, 0, wa);
        ctx.save();
        ctx.translate(player.x - 0.25 * ws, player.y - 0.36 * wh);
        ctx.scale(-1, 1);
        drawArt(ctx, 'wing_arc', 0, 0, 0, ws, wh, 0, wa);
        ctx.restore();
      }
    }
    // 빙결된 적 위 반짝임(프레임당 6개까지, 눈보라 날갯짓 직후에는 24개까지)
    const lim = skill.fxKind === 2 && skill.fxT > 0 ? 24 : 6;
    let c = 0;
    const en = LW.enemies.items, m = LW.enemies.count;
    for (i = 0; i < m && c < lim; i++) {
      const enemy = en[i];
      if (!enemy.active || enemy.freezeT <= 0 || enemy.x < l || enemy.x > r || enemy.y < t || enemy.y > b) continue;
      c++;
      const sz = 11 + 3 * Math.sin(renderState.time * 9 + enemy.uid);
      drawArt(ctx, 'star', 1, enemy.x, enemy.y - enemy.r - 5, sz, sz, renderState.time * 2 + enemy.uid, 0.9);
    }
    ctx.globalAlpha = 1;
  }

  // ===== 파티클, 고리, 데미지 숫자 =====
  // 월드 변환을 화면 픽셀로 옮기는 값. drawWorld가 매 프레임 정한다(회전 파티클이 setTransform으로 직접 그린다).
  let wmK = 1, wmX = 0, wmY = 0;
  let fxCount = false;               // drawArt가 그린 면적을 fxArea에 더하는가(가산 묶음 안에서만 켠다)
  let fxArea = 0;                    // 이번 프레임의 가산 그리기 면적(논리 단위 제곱). drawWorld가 프레임 처음에 0으로 되돌린다
  let fxBudget = 0;                  // 이번 프레임의 면적 예산(quality.areaBudget / DPR x 화면 넓이)
  // 우선순위가 낮은 것부터 건너뛴다(F.2). 값은 예산에 대한 비율이고, 누적 면적이 이 값을 넘으면 그 종류를 건너뛴다.
  // 투사체 밑 빛 번짐이 가장 먼저 그려지므로 낮은 비율로 막아 뒤에 오는 스킬과 고리가 쓸 여유를 남긴다.
  const CAP_BLOOM = 0.3;               // 투사체 밑 빛 번짐, 줄기
  const CAP_ORBIT = 0.75;              // 등롱 빛과 잔상, 궤도와 성역의 빛 띠
  const CAP_PART0 = 1;                 // 우선순위 0 가산 파티클, 바닥 장식 빛(늪, 보스 밑)
  const CAP_PART1 = 1.6;               // 우선순위 1 가산 파티클(처치, 무기 폭발). 우선순위 2(보스, 스킬, 레벨업)는 건너뛰지 않는다
  const CAP_RING = 1.3;                // 충격파 고리(스킬, 보스, 레벨업)는 가장 늦게 건너뛴다. 스킬 그림과 무장한 씨앗은 건너뛰지 않는다

  // 파티클 한 풀을 그린다. add면 가산 합성이 이미 켜져 있고 면적 예산을 센다.
  // 그림이 없으면 col 색의 사각형으로 대신한다. mode 0은 회전 없음, 1은 분출 방향 고정(저장한 cos, sin), 2는 도는 파티클.
  function drawParts(ctx, pool, l, r, t, b, add, budget) {
    const items = pool.items, n = pool.count;
    let rot = false, i;
    for (i = 0; i < n; i++) {
      const p = items[i];
      if (p.x < l || p.x > r || p.y < t || p.y > b) continue;
      if (add && p.pri < 2 && fxArea > (p.pri === 0 ? budget : budget * CAP_PART1 / CAP_PART0)) { LW.effects.stats.areaSkip++; continue; }      // 예산을 넘으면 우선순위 0, 그보다 크게 넘으면 1을 건너뛴다. 2는 건너뛰지 않는다
      const u = p.life / p.maxLife, sc = p.s1 + (p.s0 - p.s1) * u;
      ctx.globalAlpha = p.al * (u > 0.3 ? 1 : u / 0.3);
      const s = p.spr ? fxSprite(p.spr, p.v) : null;
      if (s) {
        const w = s.w * sc, h = s.h * sc;
        if (add) fxArea += w * h;
        if (p.mode === 0) { ctx.drawImage(s.c, p.x - w / 2, p.y - h / 2, w, h); continue; }
        let cs, sn;
        if (p.mode === 1) { cs = p.c; sn = p.s; } else { cs = Math.cos(p.ang); sn = Math.sin(p.ang); }
        ctx.setTransform(wmK * cs, wmK * sn, -wmK * sn, wmK * cs, wmK * p.x + wmX, wmK * p.y + wmY);
        ctx.drawImage(s.c, -w / 2, -h / 2, w, h);
        rot = true;
      } else {
        const hw = p.fw * sc;
        if (add) fxArea += hw * hw * 4;
        ctx.fillStyle = p.col;
        ctx.fillRect(p.x - hw, p.y - hw, hw * 2, hw * 2);
      }
    }
    if (rot) ctx.setTransform(wmK, 0, 0, wmK, wmX, wmY);
    ctx.globalAlpha = 1;
  }

  // 3번 층: 일반 합성 파티클(연기, 조각)
  function drawNormalParts(ctx, l, r, t, b) {
    if (LW.particles.count > 0) drawParts(ctx, LW.particles, l, r, t, b, false, 0);
  }

  // 4번 층: 가산 묶음(충격파 고리, 가산 파티클). 합성 모드는 한 번만 바꾼다.
  function drawAdditive(ctx, l, r, t, b) {
    const rg = LW.rings, gp = LW.glowParts;
    const view = LW.view, area = view.w * view.h, capR = fxBudget * CAP_RING;
    let i;
    ctx.globalCompositeOperation = 'lighter';
    fxCount = true;
    if (!NF.addworld) drawAddWorld(ctx, LW.game, l, r, t, b);
    fxCount = false;
    for (i = 0; i < (NF.rings ? 0 : rg.count); i++) {
      const q = rg.items[i], p = 1 - q.life / q.maxLife;
      if (q.x + q.r1 < l || q.x - q.r1 > r || q.y + q.r1 < t || q.y - q.r1 > b) continue;
      const rad = q.r0 + (q.r1 - q.r0) * (1 - (1 - p) * (1 - p));
      // 큰 고리 하나가 예산을 크게 넘기지 않게, 예산의 절반을 넘긴 뒤에는 이 고리를 더한 면적으로 판단한다
      if (fxArea > capR || (fxArea > fxBudget * 0.5 && fxArea + rad * rad * 4.55 > capR)) { LW.effects.stats.areaSkip++; continue; }
      const rs = q.v >= LW.FX.SOFT ? fxSprite('ring_soft', q.v - LW.FX.SOFT) : fxSprite('ring', q.v);
      ctx.globalAlpha = 1 - p;
      if (rs) {
        const sz = rad * 2 * 64 / 60;                            // 그림의 바깥 반경 60이 rad에 맞는다
        fxArea += sz * sz;
        ctx.drawImage(rs.c, q.x - sz / 2, q.y - sz / 2, sz, sz);
      } else {
        fxArea += rad * rad * 0.5;
        circle(ctx, q.x, q.y, rad);
        ctx.lineWidth = 3; ctx.strokeStyle = LW.FX.RING_COL[q.v & 3]; ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    if (gp.count > 0 && !NF.glowparts) drawParts(ctx, gp, l, r, t, b, true, fxBudget * CAP_PART0);
    ctx.globalCompositeOperation = 'source-over';
    const ar = fxArea / area;
    if (ar > LW.effects.stats.areaMax) LW.effects.stats.areaMax = ar;
  }

  const DMG_FONT = 'bold 11px ' + LW.FONT;
  // 6번 층: 데미지 숫자
  function drawDmgNums(ctx, l, r, t, b) {
    const dn = LW.dmgNums.items, m = LW.dmgNums.count;
    let i;
    if (m > 0) {
      ctx.font = DMG_FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (i = 0; i < m; i++) {
        const d = dn[i];
        ctx.globalAlpha = d.life > 0.2 ? 1 : d.life / 0.2;
        ctx.fillStyle = '#000';
        ctx.fillText(d.str, d.x + 1, d.y + 1);
        ctx.fillStyle = '#fff6d0';
        ctx.fillText(d.str, d.x, d.y);
      }
      ctx.globalAlpha = 1;
    }
  }

  // 그리는 층(아래에서 위로): 1 배경과 바닥 장판, 2 보석, 아이템, 적, 플레이어, 스킬, 무기, 투사체,
  // 3 일반 파티클, 4 가산 묶음, 5 위험 표시(예고 원, 돌진 예고선, 적 탄), 6 데미지 숫자(이후 비네트, 플래시, UI는 renderState.frame)
  // 측정 전용 층 끄기(?nofx=ground,bloom,...). 기본은 모두 켜짐이라 평소 비용은 변하지 않는다.
  const NOFXS = ',' + LW.params.nofx + ',';
  function off(name) { return NOFXS.indexOf(',' + name + ',') >= 0; }
  const NF = {
    ground: off('ground'), bloom: off('bloom'), addworld: off('addworld'), rings: off('rings'), glowparts: off('glowparts'),
    parts: off('parts'), vig: off('vig'), ghosts: off('ghosts'), skillfx: off('skillfx'), weaponfx: off('weaponfx'),
    areas: off('areas'), proj: off('proj'), orbit: off('orbit'), bg: off('bg')
  };

  // 바닥 무늬: 변환이 걸린 패턴이나 확대 그림 채우기는 소프트웨어 래스터에서 화소마다 표본을 추출해 느리다
  // (후반 bench에서 프레임당 약 17ms). 미리 깔아 둔 큰 캔버스를 정수 화소 위치에서 1:1로 복사하면 거의 공짜다.
  // 무늬는 월드와 같은 속도로 흐르고(월드 원점의 화면 위치 wmX, wmY를 따른다), 화면 흔들림도 같이 흔들린다.
  function drawBg(ctx) {
    const big = renderState.bgBig, W = renderState.bgTile.width, H = renderState.bgTile.height, cv = LW.canvas;
    const sx = ((-Math.round(wmX)) % W + W) % W, sy = ((-Math.round(wmY)) % H + H) % H;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(big, sx, sy, cv.width, cv.height, 0, 0, cv.width, cv.height);
    ctx.setTransform(wmK, 0, 0, wmK, wmX, wmY);
  }

  // 어둠 덮개(DESIGN-130-LANTERN.md 1.3, 2026-12-05 사용자 결정으로 강화): 불 비율 f가 0.7 아래로 내려가면 가장자리가 어두워지고,
  // 불이 가득이어도 옅은 가장자리 어둠(맵의 darkBase, 기본 맵 0.15)이 상시 있다. 최대 투명도 0.8, 강한 효과 줄이기에서는 0.35.
  // 가운데 빈 원은 화면 대각선 절반의 38%(buildVignette)라 예고 원, 돌진 예고선, 적 탄이 가려지지 않는다.
  const DARK_MAX = 0.8, DARK_MAX_RFX = 0.35, DARK_FROM = 0.7;
  renderState.darkAlpha = 0;
  function drawDark(ctx, run) {
    const player = LW.player, f = player.maxHp > 0 ? player.hp / player.maxHp : 1, mx = LW.settings.reduceFx ? DARK_MAX_RFX : DARK_MAX;
    const t = f >= DARK_FROM ? 0 : (DARK_FROM - (f > 0 ? f : 0)) / DARK_FROM;
    const base = renderState.darkBase < mx ? renderState.darkBase : mx;
    const a = base + (mx - base) * t;
    renderState.darkAlpha = a;
    if (!renderState.vigDark || !LW.LANTERN.on) return;
    const cv = LW.canvas;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = a;
    ctx.drawImage(renderState.vigDark, 0, 0, cv.width, cv.height);
    ctx.restore();
  }

  function drawWorld(ctx, run) {
    const view = LW.view, cam = renderState.cam, fx = LW.effects;
    const l = cam.x - view.w / 2 - 32, r = cam.x + view.w / 2 + 32;
    const t = cam.y - view.h / 2 - 32, b = cam.y + view.h / 2 + 32;
    // 화면 흔들림은 월드에만 적용한다(UI는 흔들지 않는다). 플레이 중에만 흔든다.
    if (run.state === STATE.PLAYING) fx.shakeCalc(renderState.time); else { fx.shX = 0; fx.shY = 0; }
    const tx = view.w / 2 - cam.x + fx.shX, ty = view.h / 2 - cam.y + fx.shY;
    const k = view.scale * view.dprUsed;
    wmK = k; wmX = k * tx + view.offX * view.dprUsed; wmY = k * ty + view.offY * view.dprUsed;
    fxArea = 0; fxBudget = LW.quality.areaBudget / view.dprUsed * view.w * view.h;       // 가산 면적 예산은 프레임 처음부터 센다(바닥 빛, 투사체 빛, 줄기, 고리 모두). 래스터 비용은 장치 화소에 비례하므로 DPR이 크면 논리 면적을 줄인다
    ctx.save();
    ctx.translate(tx, ty);
    if (!NF.bg) drawBg(ctx);
    if (!NF.areas) drawAreas(ctx, l, r, t, b, false);
    if (!NF.ground) drawGround(ctx, run, l, r, t, b);
    drawGems(ctx, run, l, r, t, b);
    drawPickups(ctx, l, r, t, b);
    drawBraziers(ctx, l, r, t, b);
    drawEnemies(ctx, run, l, r, t, b, false);
    if (!NF.ghosts) drawOwlGhosts(ctx);
    drawPlayer(ctx, run);
    if (!NF.skillfx) drawSkillFx(ctx);
    if (!NF.weaponfx) drawWeaponFx(ctx, run);
    if (!NF.bloom) drawBlooms(ctx, run, l, r, t, b);
    if (!NF.proj) drawProjectiles(ctx, l, r, t, b);
    if (!NF.parts) drawNormalParts(ctx, l, r, t, b);
    drawAdditive(ctx, l, r, t, b);
    if (!NF.vig) drawDark(ctx, run);
    drawEnemies(ctx, run, l, r, t, b, true);
    if (!NF.areas) drawAreas(ctx, l, r, t, b, true);
    drawChargeLines(ctx, l, r, t, b);
    drawEBullets(ctx, l, r, t, b);
    drawDmgNums(ctx, l, r, t, b);
    ctx.restore();
  }

  // 한 프레임을 그린다
  renderState.frame = function (run) {
    const ctx = LW.ctx, view = LW.view, cv = LW.canvas, player = LW.player;
    renderState.time = performance.now() / 1000;
    if (!renderState.glow) renderState.onResize();      // 첫 프레임이 resize보다 먼저 오면 캐시부터 만든다
    renderState.building = false;      // 이 프레임에 그림 캐시를 만들면 아래 step 함수가 다시 켠다(quality.sample이 다음 프레임에 읽는다)
    stepEnemyBuild();
    stepFxBuild();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0b1418';
    ctx.fillRect(0, 0, cv.width, cv.height);
    const k = view.scale * view.dprUsed;
    ctx.setTransform(k, 0, 0, k, view.offX * view.dprUsed, view.offY * view.dprUsed);
    if (view.letterbox) { ctx.save(); ctx.beginPath(); ctx.rect(0, 0, view.w, view.h); ctx.clip(); }

    if (run.state === STATE.TITLE || run.state === STATE.ACCOUNT || run.state === STATE.RANKING || run.state === STATE.DAILY || run.state === STATE.SELECT || run.state === STATE.GROWTH || (run.state === STATE.CODEX && LW.ui.codexFrom !== STATE.PAUSED) || (run.state === STATE.SETTINGS && LW.ui.settingsFrom === STATE.TITLE)) {
      renderState.cam.x = 0; renderState.cam.y = 0;
      LW.ui.drawTitleScene(ctx, run);
      pageBg('#120c0d');
    } else {
      renderState.cam.x = player.x; renderState.cam.y = player.y;
      pageBg('#0b1418');
      drawWorld(ctx, run);
      // 비네트와 피격, 경고 테두리는 화면 전체 크기 그림이라 변환 없이 그린다
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (!NF.vig) ctx.drawImage(renderState.vig, 0, 0);
      if (run.state === STATE.PLAYING && !NF.vig) {
        const rfx = LW.settings.reduceFx;
        if (player.hurtFx > 0) {
          ctx.globalAlpha = (rfx ? 0.14 : 0.45) * Math.min(1, player.hurtFx / 0.3);
          ctx.drawImage(renderState.vigHurt, 0, 0, cv.width, cv.height);
        }
        // 보스 경고 3초 동안 1초 주기로 천천히 맥동(강한 효과 줄이기에서는 맥동 없이 고정)
        if (run.bannerT > 0) {
          ctx.globalAlpha = (rfx ? 0.3 : 0.42 + 0.26 * Math.sin(run.bannerT * TAU)) * Math.min(1, run.bannerT / 0.4);
          ctx.drawImage(renderState.vigWarn, 0, 0, cv.width, cv.height);
        }
        ctx.globalAlpha = 1;
      }
      ctx.restore();
      if (run.state === STATE.PLAYING) drawBrazierArrows(ctx);
      LW.ui.draw(ctx, run);
    }
    if (view.letterbox) ctx.restore();
    if (renderState.fxFrameMs > 0) {
      renderState.fxMs = renderState.fxFrameMs;
      if (renderState.fxMs > renderState.fxMaxMs) renderState.fxMaxMs = renderState.fxMs;
      if (renderState.fxMs > renderState.fxMaxAllMs) renderState.fxMaxAllMs = renderState.fxMs;
      renderState.fxFrameMs = 0;
    }
  };
})();
