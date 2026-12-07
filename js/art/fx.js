// 이펙트와 아이템, 좌표 원점은 각 상자의 중심이다.
(function () {
  const art = LW.ART, fx = art.fx, p = art.PAL;
  const tau = Math.PI * 2;

  function register(id, w, h, n, draw) {
    fx[id] = { w: w, h: h, n: n, draw: draw };
  }

  function paint(ctx, color, outline) {
    ctx.fillStyle = color;
    ctx.fill();
    if (outline) {
      ctx.strokeStyle = p.ink;
      ctx.lineWidth = outline;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
  }

  function polygon(ctx, color, points, outline) {
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.closePath();
    paint(ctx, color, outline);
  }

  function circle(ctx, color, x, y, r, outline) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, tau);
    paint(ctx, color, outline);
  }

  function line(ctx, color, width, points) {
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
  }

  // 마지막 색 정지점에서 알파를 0으로 내려 확대해도 상자 경계가 드러나지 않게 한다.
  function glow(ctx, radius, stops) {
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
    for (let i = 0; i < stops.length; i += 2) g.addColorStop(stops[i], stops[i + 1]);
    return g;
  }

  function star(ctx, color, outer, inner, tips, outline) {
    const points = [];
    for (let i = 0; i < tips * 2; i++) {
      const angle = i * Math.PI / tips, r = i % 2 ? inner : outer;
      points.push(Math.sin(angle) * r, -Math.cos(angle) * r);
    }
    polygon(ctx, color, points, outline);
  }

  register('lantern', 12, 14, 2, function (ctx, v) {
    line(ctx, p.ink, 2.4, [-2, -3, -2, -5.5, 2, -5.5, 2, -3]);
    line(ctx, p.ironLight, 0.9, [-2, -4, -2, -5.5, 2, -5.5, 2, -4]);
    polygon(ctx, p.iron, [-3, -3.5, 3, -3.5, 4.8, -1.5, 4, 4.5, 4.8, 5.8,
      -4.8, 5.8, -4, 4.5, -4.8, -1.5], 1.2);
    polygon(ctx, v ? p.flame : p.night0, [-3, -1.5, 3, -1.5, 2.5, 4, -2.5, 4]);
    polygon(ctx, v ? p.amber : p.night2, [1, -1.5, 3, -1.5, 2.5, 4, 1, 4]);
    line(ctx, p.ironLight, 0.9, [-3.2, -2.6, 2.4, -2.6]);
    line(ctx, p.iron, 0.8, [0, -1.5, 0, 4]);
  });

  register('flame', 16, 24, 1, function (ctx) {
    ctx.beginPath();
    ctx.moveTo(0, 8);
    ctx.bezierCurveTo(-8, 6, -7, 0, -4, -4);
    ctx.quadraticCurveTo(-1, -8, 0, -11);
    ctx.bezierCurveTo(0, -5, 12, 3, 0, 8);
    ctx.closePath();
    // 아래 끝의 좌표를 유지하도록 외곽선 위에 불꽃 면을 겹친다.
    paint(ctx, p.ink);
    ctx.beginPath();
    ctx.moveTo(0, 8);
    ctx.bezierCurveTo(-6, 5, -5.8, 0, -2.8, -4);
    ctx.quadraticCurveTo(-0.5, -7, 0, -9);
    ctx.bezierCurveTo(1, -4, 9, 3, 0, 8);
    ctx.closePath();
    paint(ctx, p.emberDeep);
    ctx.beginPath();
    ctx.moveTo(-1, 5.8);
    ctx.quadraticCurveTo(-6, 2, -0.3, -5);
    ctx.bezierCurveTo(0, -1, 6, 3.2, -1, 5.8);
    paint(ctx, p.flame);
    polygon(ctx, p.flameCore, [-1.2, 4.6, -2.3, 2, -0.6, -1, 0.9, 2.5]);
  });

  register('ember', 16, 16, 2, function (ctx, v) {
    const tip = v ? 7 : 6, wing = v ? 6 : 4.6;
    polygon(ctx, v ? p.flame : p.amber, [tip, 0, -5, wing, -2.8, 0, -5, -wing], 1.2);
    polygon(ctx, v ? p.amber : p.emberDeep, [tip - 1.2, 0.4, -4, wing - 1, -2.8, 0]);
    polygon(ctx, p.flameCore, [tip - 1.5, -0.2, -3.1, -wing + 1.1, -0.9, -0.3]);
  });

  register('disc', 32, 32, 2, function (ctx, v) {
    const points = [], teeth = v ? 6 : 8;
    for (let i = 0; i < teeth; i++) {
      const a = i * tau / teeth;
      points.push(9 * Math.cos(a - 0.26), 9 * Math.sin(a - 0.26),
        14.7 * Math.cos(a), 14.7 * Math.sin(a),
        10.5 * Math.cos(a + (v ? 0.62 : 0.24)), 10.5 * Math.sin(a + (v ? 0.62 : 0.24)));
    }
    polygon(ctx, v ? p.leaf : p.thorn, points, 1.3);
    circle(ctx, p.leafDark, 0, 0, 7.9);
    ctx.beginPath();
    ctx.arc(0, 0, 6, Math.PI * 0.96, Math.PI * 1.78);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = p.thorn;
    ctx.stroke();
    circle(ctx, p.iron, 0, 0, 3.1, 1);
    circle(ctx, p.ironLight, -0.8, -0.9, 1.05);
  });

  register('flask', 16, 20, 1, function (ctx) {
    polygon(ctx, p.mireDark, [-1.5, -6, 3, -4, 1.8, -1.5, 5.5, 2, 5, 5.5,
      1.6, 8.6, -4.5, 7.4, -6.8, 4, -6, 0.5, -2.5, -2.5], 1.2);
    polygon(ctx, p.mire, [-5, 1.5, -0.8, 1, 4.7, 3, 4, 5, 1.4, 7.6, -4, 6.4, -5.7, 3.7]);
    polygon(ctx, p.brown, [-2, -8.7, 5, -6.5, 4, -3.4, -3, -5.7], 1.1);
    line(ctx, p.cream, 0.9, [-1.1, -7.6, 2.6, -6.4]);
    line(ctx, p.frostLight, 1.15, [-4.1, 0.5, -4.9, 2.3]);
  });

  register('pool', 128, 128, 2, function (ctx, v) {
    const base = v ? p.mireDark : p.mire;
    circle(ctx, glow(ctx, 62, [0, base + 'd4', 0.61, base + 'a6',
      0.77, base + '75', 0.86, p.mire + '60', 1, base + '00']), 0, 0, 62);
    if (v) {
      ctx.strokeStyle = p.mire + '85';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const a = i * tau / 3, x = Math.cos(a), y = Math.sin(a);
        ctx.beginPath();
        ctx.moveTo(x * 38, y * 38);
        ctx.bezierCurveTo(x * 21 - y * 22, y * 21 + x * 22,
          -y * 23, x * 23, -x * 8 - y * 8, -y * 8 + x * 8);
        ctx.stroke();
      }
    }
    circle(ctx, p.frostLight + '90', -24, -12, 2.6);
    circle(ctx, p.mire + 'c0', 16, -24, 4.2);
    circle(ctx, p.frostLight + '80', 17, -25, 1.6);
    circle(ctx, p.mire + 'b0', 11, 26, 3);
  });

  register('seed', 16, 16, 2, function (ctx, v) {
    if (v) star(ctx, p.leaf + '95', 7.7, 4.9, 4);
    ctx.beginPath();
    ctx.moveTo(-3.8, -2.1);
    ctx.quadraticCurveTo(-0.5, -4.7, 4.7, -4.2);
    ctx.quadraticCurveTo(4.5, 1.8, 0.6, 4.9);
    ctx.quadraticCurveTo(-6, 5.3, -3.8, -2.1);
    ctx.closePath();
    paint(ctx, p.leafDark, 1.2);
    polygon(ctx, p.leaf, [-3.1, -1.5, 3.8, -3.4, 1.6, 1.8, -1.1, 3.3]);
    line(ctx, v ? p.flameCore : p.thorn, 1.2, [-2.1, 1.1, 0.8, -1.1, 2.3, -1.8]);
  });

  register('blast', 128, 128, 3, function (ctx, v) {
    const color = [p.amber, p.leaf, p.enemyEye][v];
    circle(ctx, glow(ctx, 62, [0, color + '00', 0.44, color + '0c',
      0.69, color + '50', 0.82, color + 'ed', 0.89, color + 'b0', 1, color + '00']),
    0, 0, 62);
    for (let i = 0; i < 7; i++) {
      const a = (i + 0.22) * tau / 7, x = Math.cos(a), y = Math.sin(a);
      line(ctx, color + 'a0', 1.8, [x * 35, y * 35, x * 46 - y * 2, y * 46 + x * 2]);
    }
  });

  register('swing', 128, 128, 2, function (ctx, v) {
    const outer = 60, inner = 33, half = 70 * Math.PI / 180;
    const color = glow(ctx, outer, [0, p.frost + '00', inner / outer, p.frost + '00',
      0.73, p.frost + '5c', 0.89, p.frostLight + 'eb', 1, p.frost + '00']);
    ctx.beginPath();
    if (v) {
      ctx.arc(0, 0, outer, 0, tau);
      ctx.moveTo(inner, 0);
      ctx.arc(0, 0, inner, 0, tau, true);
    } else {
      // 부채꼴 안에서 양 끝을 뾰족하게 좁혀 초승달 윤곽을 만든다.
      const arcEnd = half - 0.13, tip = 47;
      ctx.moveTo(tip * Math.cos(half), -tip * Math.sin(half));
      ctx.quadraticCurveTo(59 * Math.cos(half), -59 * Math.sin(half),
        outer * Math.cos(arcEnd), -outer * Math.sin(arcEnd));
      ctx.arc(0, 0, outer, -arcEnd, arcEnd);
      ctx.quadraticCurveTo(59 * Math.cos(half), 59 * Math.sin(half),
        tip * Math.cos(half), tip * Math.sin(half));
      ctx.quadraticCurveTo(34 * Math.cos(half), 34 * Math.sin(half),
        inner * Math.cos(arcEnd), inner * Math.sin(arcEnd));
      ctx.arc(0, 0, inner, arcEnd, -arcEnd, true);
      ctx.quadraticCurveTo(34 * Math.cos(half), -34 * Math.sin(half),
        tip * Math.cos(half), -tip * Math.sin(half));
    }
    ctx.closePath();
    paint(ctx, color);
  });

  register('bolt', 48, 160, 1, function (ctx) {
    polygon(ctx, p.shade1, [13, -79, -12, -39, 3, -19, -13, 19, 2, 40, 0, 80,
      10, 39, -5, 17, 11, -22, -3, -42, 21, -79]);
    polygon(ctx, p.bolt, [15, -79, -10, -40, 5, -20, -11, 19, 4, 40, 0, 80,
      8, 40, -7, 17, 9, -21, -5, -41, 19, -79]);
    polygon(ctx, p.flameCore, [16, -79, -8.5, -40, 6.2, -20, -9.5, 18, 5.3, 40, 0, 80,
      6.7, 40, -8, 17, 7.8, -21, -6.8, -41, 17.5, -79]);
    line(ctx, p.bolt + 'ba', 1.6, [7, -22, 17, -33, 15, -43, 22, -54]);
    line(ctx, p.bolt + 'ba', 1.4, [-9, 19, -18, 30, -16, 39, -22, 47]);
  });

  register('spark', 64, 64, 1, function (ctx) {
    circle(ctx, glow(ctx, 31, [0, p.flameCore + 'd0', 0.35, p.bolt + '85',
      0.68, p.amber + '36', 1, p.amber + '00']), 0, 0, 31);
    star(ctx, p.bolt, 19, 5.5, 6);
    star(ctx, p.flameCore, 12, 4, 4);
    line(ctx, p.bolt, 1.5, [-19, -8, -24, -13]);
    line(ctx, p.bolt, 1.5, [19, 8, 25, 11]);
  });

  register('gem', 12, 16, 3, function (ctx, v) {
    const base = ['#4aa3ff', '#5be37d', '#ff5a5a'][v];
    const shade = ['#245caa', p.leafDark, '#861f37'][v];
    const shine = [p.frostLight, '#d4ffc0', '#ffd0b7'][v];
    polygon(ctx, base, [0, -7.2, 5.2, 0, 0, 7.2, -5.2, 0], 1.1);
    polygon(ctx, shade, [5, 0, 0, 6.6, -1, 1.4, 1.6, -0.4]);
    polygon(ctx, shine, [0, -6.4, -3.9, -0.5, -1, 1.4, 1.6, -0.4]);
  });

  register('chest', 28, 24, 2, function (ctx, v) {
    const base = v ? p.shade2 : p.brown, shade = v ? p.mireDark : p.brownDark;
    const trim = v ? p.mire : p.brass;
    polygon(ctx, base, [-12.5, -3, -10, -8, 9, -8, 12.5, -3, 12, 8, 10, 10,
      -10, 10, -12, 8], 1.4);
    polygon(ctx, shade, [-11.6, -1, 11.6, -1, 11.2, 7.6, 9.6, 9.1, -9.6, 9.1, -11.2, 7.6]);
    line(ctx, trim, 1.3, [-10.1, -3.8, -8.5, -6.4, 7.3, -6.4]);
    line(ctx, trim, 1.6, [-8, -1, -8, 7, -4.8, 7]);
    line(ctx, trim, 1.6, [8, -1, 8, 7, 4.8, 7]);
    line(ctx, p.ink, 1.1, [-11.6, -1.4, 11.6, -1.4]);
    polygon(ctx, p.brass, [-3, -3.4, 3, -3.4, 3, 3.8, -3, 3.8], 1);
    line(ctx, p.flameCore, 1, [-1.9, -2.3, 1.7, -2.3]);
    circle(ctx, v ? p.shade1 : p.brownDark, 0, 1, 1.1);
  });

  register('candle', 16, 28, 1, function (ctx) {
    polygon(ctx, p.iron, [-4.3, 7.2, 4.3, 7.2, 6.8, 10, 6.8, 12, -6.8, 12, -6.8, 10], 1.3);
    line(ctx, p.ironLight, 1.1, [-5.2, 10, 3.7, 10]);
    line(ctx, p.ink, 1.4, [-0.8, -7.7, -1.2, -11]);
    polygon(ctx, p.cream, [-3.8, -7.1, -1.4, -8, 3.8, -7.1, 3.8, 7.7, -3.8, 7.7], 1.2);
    polygon(ctx, p.brass, [1, -6.4, 3.2, -6.5, 3.2, 7, 1, 7]);
    polygon(ctx, p.flameCore, [-3.2, -6.7, -0.8, -7.3, 1.4, -6.5, 0.8, -3.3, -2, -4.7, -3, -2.2]);
  });

  // 그믐 숲(도감 맵 항목): 둥근 밤하늘 창 안에 가는 그믐달, 이끼 언덕, 죽은 나무 두 그루, 아래쪽 땅에 켜진 봉화 하나와 그 둘레의 금빛 고리.
  register('gloom', 40, 40, 1, function (ctx) {
    // 하늘 원판
    circle(ctx, '#1a2c30', 0, 0, 18.5, 1.4);
    ctx.save();
    ctx.beginPath(); ctx.arc(0, 0, 17.6, 0, tau); ctx.clip();
    // 그믐달: 밝은 원 위에 하늘색 원을 어긋나게 덮어 가는 초승 모양만 남긴다
    circle(ctx, p.cream, -5, -8, 6);
    circle(ctx, '#1a2c30', -2.4, -9.6, 5.6);
    // 땅: 이끼 낀 언덕
    ctx.beginPath();
    ctx.moveTo(-19, 9); ctx.quadraticCurveTo(-6, 4.5, 4, 8); ctx.quadraticCurveTo(12, 10.5, 19, 7); ctx.lineTo(19, 19); ctx.lineTo(-19, 19); ctx.closePath();
    paint(ctx, '#0f1d18');
    // 죽은 나무 두 그루: 줄기 한 경로, 가지 한 경로
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = p.ink;
    ctx.beginPath();
    ctx.moveTo(-11, 9); ctx.lineTo(-10.4, 1); ctx.lineTo(-11.6, -4);
    ctx.moveTo(12, 8); ctx.lineTo(12.4, 1.6); ctx.lineTo(11.6, -2);
    ctx.lineWidth = 2.2; ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-10.6, 2); ctx.lineTo(-6.8, -1.6); ctx.lineTo(-5.6, -4.4);
    ctx.moveTo(-6.8, -1.6); ctx.lineTo(-4.4, -1.2);
    ctx.moveTo(-11.2, -1.4); ctx.lineTo(-14.6, -4.2);
    ctx.moveTo(12.3, 3); ctx.lineTo(15.2, 0.2);
    ctx.moveTo(12, 0.4); ctx.lineTo(9.4, -1.8);
    ctx.lineWidth = 1.2; ctx.stroke();
    // 봉화 둘레 금빛 고리(게임의 안전 반경 원)
    ctx.beginPath(); ctx.ellipse(2, 11.6, 8.6, 2.6, 0, 0, tau);
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,211,77,0.75)'; ctx.stroke();
    ctx.restore();
    // 작은 봉화: 받침, 그릇, 불꽃
    polygon(ctx, '#77726c', [-1.6, 13, 5.6, 13, 4.6, 9.4, -0.6, 9.4], 1);
    ctx.beginPath();
    ctx.moveTo(-2.6, 6.4); ctx.bezierCurveTo(-2.6, 9, 0, 10, 2, 10); ctx.bezierCurveTo(4, 10, 6.6, 9, 6.6, 6.4); ctx.closePath();
    paint(ctx, p.iron, 1);
    polygon(ctx, p.amber, [-0.6, 6.2, 0.6, 2.2, 2, 4, 2.8, 0, 4.4, 3.6, 4.8, 6.2], 0.9);
    polygon(ctx, p.flameCore, [1, 6, 2, 3.6, 2.8, 2.4, 3.6, 4.4, 3.8, 6]);
  });

  // 잿빛 습지(맵 선택 카드): 둥근 밤하늘 창 안에 안개 낀 늪, 갈대 무더기, 물빛 반짝임, 그루터기에 앉은 작은 올빼미와 물가에 켜진 등불.
  // 호출 수 상한 80을 지키려고 모양마다 경로 하나로 묶어 그린다.
  register('marsh', 40, 40, 1, function (ctx) {
    // 하늘 원판
    circle(ctx, '#16303a', 0, 0, 18.5, 1.4);
    ctx.save();
    ctx.beginPath(); ctx.arc(0, 0, 17.6, 0, tau); ctx.clip();
    // 먼 별 두 개
    ctx.beginPath();
    ctx.moveTo(-9, -12); ctx.arc(-10, -12, 0.8, 0, tau);
    ctx.moveTo(10, -10); ctx.arc(9, -10, 0.8, 0, tau);
    ctx.fillStyle = 'rgba(230,248,255,0.8)'; ctx.fill();
    // 물: 어두운 청록 바닥과 그 위의 안개 띠
    ctx.beginPath(); ctx.rect(-19, 5, 38, 14);
    paint(ctx, '#0d1f25');
    ctx.beginPath(); ctx.ellipse(0, 4.6, 22, 4.2, 0, 0, tau);
    paint(ctx, 'rgba(143,216,255,0.17)');
    // 물빛 반짝임
    ctx.beginPath();
    ctx.moveTo(-14, 12); ctx.lineTo(-9.4, 12);
    ctx.moveTo(8, 15); ctx.lineTo(13, 15);
    ctx.lineWidth = 0.9; ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(230,248,255,0.5)'; ctx.stroke();
    // 갈대: 왼쪽 두 포기, 오른쪽 두 포기
    ctx.lineJoin = 'round'; ctx.strokeStyle = '#2f5240';
    ctx.beginPath();
    ctx.moveTo(-15, 9); ctx.quadraticCurveTo(-15.6, 2, -18, -3);
    ctx.moveTo(-12.6, 9); ctx.quadraticCurveTo(-12, 0, -13.6, -6.4);
    ctx.moveTo(14, 9); ctx.quadraticCurveTo(14.6, 1, 17.2, -4.4);
    ctx.moveTo(11.6, 9); ctx.quadraticCurveTo(11.4, 3, 9.4, -0.4);
    ctx.lineWidth = 1.2; ctx.stroke();
    // 부들 이삭 두 개
    ctx.beginPath();
    ctx.ellipse(-13.8, -4.4, 1, 2.2, -0.1, 0, tau);
    ctx.ellipse(16.6, -2.6, 0.9, 2, 0.3, 0, tau);
    paint(ctx, p.brownDark);
    // 등불 빛무리
    const g = ctx.createRadialGradient(7, 6, 0, 7, 6, 8);
    g.addColorStop(0, 'rgba(255,211,77,0.6)'); g.addColorStop(1, 'rgba(255,154,60,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(7, 6, 8, 0, tau); ctx.fill();
    ctx.restore();
    // 그루터기와 올빼미(몸, 귀깃, 눈)
    ctx.beginPath(); ctx.rect(-6.8, 3.8, 5.8, 6);
    paint(ctx, p.brownDark);
    ctx.beginPath(); ctx.ellipse(-3.9, -0.8, 3.7, 4.6, 0, 0, tau);
    paint(ctx, '#2b2431', 1.1);
    ctx.beginPath();
    ctx.moveTo(-7, -3.2); ctx.lineTo(-6.4, -7); ctx.lineTo(-4.8, -4.6);
    ctx.moveTo(-0.8, -3.2); ctx.lineTo(-1.4, -7); ctx.lineTo(-3, -4.6);
    paint(ctx, '#2b2431');
    ctx.beginPath(); ctx.arc(-5.2, -1.8, 1, 0, tau); ctx.moveTo(-1.6, -1.8); ctx.arc(-2.6, -1.8, 1, 0, tau);
    ctx.fillStyle = p.eye; ctx.fill();
    // 작은 등불: 기둥, 틀, 불꽃
    line(ctx, p.iron, 1.2, [7, 13, 7, 9]);
    ctx.beginPath(); ctx.rect(4.8, 4.6, 4.4, 4.6);
    paint(ctx, p.amber, 0.9);
    ctx.beginPath(); ctx.rect(6.2, 5.8, 1.6, 2.4);
    paint(ctx, p.flameCore);
  });

  // 봉화 화로: 돌 받침과 무쇠 그릇. 불꽃은 게임이 그릇 위(0, -7 부근)에 따로 그린다. v0 식은 재, v1 숯불.
  register('brazier', 36, 48, 2, function (ctx, v) {
    const stone = '#77726c', stoneDark = '#47433f', stoneLight = '#a49d93';
    // 바닥 판과 기둥
    polygon(ctx, stone, [-16, 23, 16, 23, 14, 17.5, -14, 17.5], 1.3);
    line(ctx, stoneLight, 1, [-13, 18.6, 12.6, 18.6]);
    polygon(ctx, stone, [-9.5, 17.5, 9.5, 17.5, 7.5, 6, -7.5, 6], 1.3);
    line(ctx, p.ink, 0.9, [-8.6, 12, 8.6, 12]);
    line(ctx, stoneLight, 1, [-8.3, 16.4, -6.4, 7.2]);
    // 받침 윗돌
    polygon(ctx, stoneDark, [-11, 7.2, 11, 7.2, 12.5, 2.5, -12.5, 2.5], 1.2);
    // 무쇠 그릇
    ctx.beginPath();
    ctx.moveTo(-16, -6);
    ctx.bezierCurveTo(-16, 2.5, -8, 8.4, 0, 8.4);
    ctx.bezierCurveTo(8, 8.4, 16, 2.5, 16, -6);
    ctx.closePath();
    paint(ctx, p.iron, 1.4);
    line(ctx, p.ironLight, 1.1, [-14.6, -3, -13.6, 1.4, -9.5, 5.4]);
    // 그릇 입구 테두리와 속
    ctx.beginPath();
    ctx.ellipse(0, -6, 16.4, 3.8, 0, 0, tau);
    paint(ctx, '#4b4e59', 1.3);
    ctx.beginPath();
    ctx.ellipse(0, -6, 13.4, 2.6, 0, 0, tau);
    paint(ctx, v ? '#3a130e' : '#3b3633', 0.8);
    ctx.beginPath();
    ctx.ellipse(0, -6, 15.2, 3.3, 0, Math.PI * 1.04, Math.PI * 1.9);
    ctx.lineWidth = 0.9;
    ctx.strokeStyle = p.ironLight;
    ctx.stroke();
    if (v) {
      // 숯불: 그릇 속에 붉고 주황 덩이, 가운데는 밝다
      const coals = [[-8.5, -5.6, 3.1, 1.3, p.emberDeep], [-2.6, -6.6, 3.6, 1.5, p.amber],
        [4.2, -5.9, 3.2, 1.35, p.emberDeep], [9, -6.2, 2.2, 1, p.amber],
        [1.4, -4.9, 2.6, 1, p.emberDeep]];
      for (let i = 0; i < coals.length; i++) {
        const c = coals[i];
        ctx.beginPath();
        ctx.ellipse(c[0], c[1], c[2], c[3], 0, 0, tau);
        paint(ctx, c[4]);
      }
      ctx.beginPath();
      ctx.ellipse(-2.2, -6.7, 2, 0.8, 0, 0, tau);
      paint(ctx, p.flame);
    } else {
      // 식은 재: 회색 재 덩이와 타다 남은 검은 숯
      const ashes = [[-7, -6.1, 3.4, 1.2, '#6c635b'], [-1, -6.6, 4, 1.4, '#7d746b'],
        [6, -6.1, 3.6, 1.2, '#6c635b']];
      for (let j = 0; j < ashes.length; j++) {
        const a = ashes[j];
        ctx.beginPath();
        ctx.ellipse(a[0], a[1], a[2], a[3], 0, 0, tau);
        paint(ctx, a[4]);
      }
      polygon(ctx, '#1c1a1a', [2.4, -7.2, 4.6, -7.6, 5.4, -6.6, 3, -6.2]);
    }
  });

  // 불꽃 덩이: 작은 불꽃 한 뭉치. 겹친 네 겹에 가운데 심이 가장 밝다.
  register('flamepick', 16, 20, 1, function (ctx) {
    function blob() {
      ctx.beginPath();
      ctx.moveTo(0, 8.5);
      ctx.bezierCurveTo(-6.5, 8.5, -7, 2, -4.8, -1.5);
      ctx.bezierCurveTo(-4.6, -4, -3, -5, -3.2, -7.2);
      ctx.bezierCurveTo(-1.2, -6, -0.5, -4.5, 0, -3);
      ctx.bezierCurveTo(0.6, -6, 1.8, -8.5, 2.8, -9);
      ctx.bezierCurveTo(3.2, -6, 7, -3, 6.6, 2.5);
      ctx.bezierCurveTo(6.3, 6.5, 3.5, 8.5, 0, 8.5);
      ctx.closePath();
    }
    blob();
    paint(ctx, p.emberDeep, 1.2);
    const layers = [[0.74, 2.4, p.amber], [0.5, 3.6, p.flame], [0.26, 4.6, p.flameCore]];
    for (let i = 0; i < layers.length; i++) {
      ctx.save();
      ctx.translate(-0.2, layers[i][1]);
      ctx.scale(layers[i][0], layers[i][0]);
      blob();
      ctx.restore();
      paint(ctx, layers[i][2]);
    }
  });

  register('oil', 18, 22, 1, function (ctx) {
    ctx.beginPath();
    ctx.moveTo(-2.4, -6.2);
    ctx.lineTo(2.4, -6.2);
    ctx.lineTo(2.9, -3.6);
    ctx.bezierCurveTo(9.6, -1, 9, 8.5, 3.6, 9.2);
    ctx.lineTo(-3.6, 9.2);
    ctx.bezierCurveTo(-9, 8.5, -9.6, -1, -2.9, -3.6);
    ctx.closePath();
    paint(ctx, p.night2, 1.3);
    ctx.beginPath();
    ctx.moveTo(-6.5, 1.2);
    ctx.quadraticCurveTo(-2.5, 2.2, 0, 1.1);
    ctx.quadraticCurveTo(3, 0, 6.5, 1);
    ctx.quadraticCurveTo(7, 7, 3.5, 8.2);
    ctx.lineTo(-3.5, 8.2);
    ctx.quadraticCurveTo(-7, 7, -6.5, 1.2);
    paint(ctx, p.brass);
    polygon(ctx, p.brown, [-3.2, -9.3, 3.2, -9.3, 2.6, -5.4, -2.6, -5.4], 1.1);
    line(ctx, p.cream, 1, [-2.2, -8.2, 0.8, -8.2]);
    line(ctx, p.flameCore, 1.2, [-4.3, -0.8, -5, 1.4, -4.9, 3.1]);
  });

  register('bell', 20, 22, 1, function (ctx) {
    circle(ctx, p.brass, 0, -7.6, 2.3, 1.1);
    circle(ctx, p.brown, 0.5, 7.3, 2.6, 1.15);
    ctx.beginPath();
    ctx.moveTo(-8.7, 5.5);
    ctx.quadraticCurveTo(-6.8, 3.8, -6.3, -0.8);
    ctx.bezierCurveTo(-5.7, -8.1, 5.7, -8.1, 6.3, -0.8);
    ctx.quadraticCurveTo(6.8, 3.8, 8.7, 5.5);
    ctx.quadraticCurveTo(0, 8, -8.7, 5.5);
    ctx.closePath();
    paint(ctx, p.brass, 1.2);
    polygon(ctx, p.flame, [-7, 4.9, -4.7, 0.2, -3.8, -3.5, 0, -5.3, 2.5, -2.3,
      2.9, 1, 4.7, 4.9, 0, 5.7]);
    line(ctx, p.flameCore, 1.3, [-3.9, 1.7, -3.2, -1.7, -1.6, -3.5]);
  });

  register('light', 28, 28, 1, function (ctx) {
    circle(ctx, glow(ctx, 13.6, [0, p.frostLight + 'd0', 0.5, p.frost + '80',
      1, p.frost + '00']), 0, 0, 13.6);
    star(ctx, p.frost, 10.7, 4.2, 4, 0.7);
    star(ctx, p.frostLight, 8.5, 3.1, 4);
  });

  register('ebullet', 16, 16, 1, function (ctx) {
    circle(ctx, p.emberDeep, 0, 0, 6.9, 1.1);
    circle(ctx, '#5a1020', 0, 0, 5.35);
    ctx.beginPath();
    ctx.arc(0, 0, 4.35, Math.PI, Math.PI * 1.58);
    ctx.strokeStyle = p.enemyEye;
    ctx.lineWidth = 1.25;
    ctx.stroke();
    circle(ctx, p.ink, 0.6, 0.6, 2.4);
  });

  register('skill_ring', 128, 128, 1, function (ctx) {
    circle(ctx, glow(ctx, 62, [0, p.flameCore + '00', 0.49, p.flameCore + '00',
      0.72, p.flame + '38', 0.84, p.flameCore + 'f0', 0.89, p.flameCore + 'a0',
      1, p.flame + '00']), 0, 0, 62);
  });

  register('beacon_zone', 128, 128, 1, function (ctx) {
    circle(ctx, glow(ctx, 62, [0, p.flameCore + '72', 0.25, p.flame + '53',
      0.67, p.amber + '2a', 0.82, p.flame + '3b', 1, p.amber + '00']), 0, 0, 62);
  });

  register('feather', 20, 10, 1, function (ctx) {
    ctx.beginPath();
    ctx.moveTo(-9, 3.8);
    ctx.quadraticCurveTo(-6.7, -2, -2, -3.2);
    ctx.quadraticCurveTo(4, -5.2, 9, -2.8);
    ctx.quadraticCurveTo(7.1, 1.6, 2, 3.1);
    ctx.lineTo(2.7, 1.7);
    ctx.lineTo(-0.6, 3.7);
    ctx.quadraticCurveTo(-4.6, 5, -6, 2.5);
    ctx.closePath();
    paint(ctx, p.cream, 1);
    polygon(ctx, p.brown, [-6.2, 2.6, -0.6, 0.6, 6.7, -1.8, 2.4, 1.6, -0.6, 3.3, -3.4, 3.6]);
    line(ctx, p.flameCore, 0.9, [-7.1, 2.6, -0.8, -0.2, 5.6, -2.2]);
  });

  register('snow', 12, 12, 1, function (ctx) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = i * tau / 6, x = Math.sin(a), y = -Math.cos(a);
      ctx.moveTo(0, 0);
      ctx.lineTo(x * 4.8, y * 4.8);
      ctx.moveTo(x * 3.8 + y * 1.1, y * 3.8 - x * 1.1);
      ctx.lineTo(x * 2.6, y * 2.6);
      ctx.lineTo(x * 3.8 - y * 1.1, y * 3.8 + x * 1.1);
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = p.frost;
    ctx.lineWidth = 0.95;
    ctx.stroke();
    circle(ctx, p.frostLight, 0, 0, 1.05);
  });

  // 단위원의 빛을 필요한 폭과 높이로 늘린다.
  function softEllipse(ctx, x, y, rx, ry, stops) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(rx, ry);
    circle(ctx, glow(ctx, 1, stops), 0, 0, 1);
    ctx.restore();
  }

  function linearLight(ctx, x0, y0, x1, y1, stops) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    for (let i = 0; i < stops.length; i += 2) g.addColorStop(stops[i], stops[i + 1]);
    return g;
  }

  register('glow', 64, 64, 6, function (ctx, v) {
    const color = [p.amber, p.flame, p.frost, p.mire, p.leaf, p.enemyEye][v];
    const core = [p.flame, p.flameCore, p.frostLight, p.mire, p.leaf, p.enemyEye][v];
    circle(ctx, glow(ctx, 32, [0, core, 0.22, color + 'df', 0.55, color + '63',
      0.81, color + '16', 0.98, color + '00', 1, color + '00']), 0, 0, 32);
  });

  register('flare', 64, 64, 3, function (ctx, v) {
    const color = [p.flameCore, p.frostLight, p.flame][v];
    const beam = [0, color + 'fa', 0.24, color + 'b8', 0.62, color + '38', 1, color + '00'];
    softEllipse(ctx, 0, 0, 30, 2.6, beam);
    softEllipse(ctx, 0, 0, 2.6, 30, beam);
    circle(ctx, glow(ctx, 6, [0, color, 0.37, color + 'e0', 1, color + '00']), 0, 0, 6);
  });

  register('ring', 128, 128, 4, function (ctx, v) {
    const color = [p.flameCore, p.frost, p.mire, p.enemyEye][v];
    circle(ctx, glow(ctx, 60, [0, color + '00', 0.80, color + '00', 0.89, color + '28',
      0.94, color + 'dc', 0.97, color + 'a0', 1, color + '00']), 0, 0, 60);
  });

  register('ring_soft', 128, 128, 2, function (ctx, v) {
    const color = v ? p.frost : p.flame;
    circle(ctx, glow(ctx, 60, [0, color + '00', 46 / 60, color + '00',
      0.85, color + '40', 0.91, color + '78', 0.96, color + '39', 1, color + '00']), 0, 0, 60);
  });

  register('streak', 48, 12, 4, function (ctx, v) {
    const color = [p.amber, p.flame, p.thorn, p.frostLight][v];
    const core = [p.flame, p.flameCore, p.leaf, p.frostLight][v];
    const tail = linearLight(ctx, -22, 0, 18, 0, [0, color + '00', 0.45, color + '38',
      0.79, color + 'b0', 1, color + '00']);
    ctx.beginPath();
    ctx.moveTo(-22, 0);
    ctx.quadraticCurveTo(8, -0.9, 15, -3);
    ctx.quadraticCurveTo(19, 0, 15, 3);
    ctx.quadraticCurveTo(8, 0.9, -22, 0);
    ctx.closePath();
    paint(ctx, tail);
    softEllipse(ctx, 18, 0, 5, 4.7, [0, core, 0.38, color + 'eb', 1, color + '00']);
  });

  register('mote', 8, 8, 6, function (ctx, v) {
    const color = [p.flameCore, p.amber, p.frostLight, p.mire, p.leaf, p.ash][v];
    const core = v === 5 ? p.cream : color;
    circle(ctx, glow(ctx, 3.6, [0, core, 0.34, core + 'e9', 0.65, color + '68',
      1, color + '00']), 0, 0, 3.6);
  });

  register('shard', 10, 10, 4, function (ctx, v) {
    const colors = [
      [p.frost, p.night2, p.frostLight],
      [p.ash, p.iron, p.ironLight],
      [p.flame, p.brass, p.flameCore],
      [p.shade2, p.shade1, p.mire]
    ][v];
    polygon(ctx, colors[0], [-3.8, -1.2, 1.5, -4.2, 4, -0.7, 0.7, 4.2, -3, 2.1], 0.8);
    polygon(ctx, colors[1], [3.6, -0.7, 0.6, 3.8, -1, 1, 0.3, -1.2]);
    polygon(ctx, colors[2], [-3.2, -1.1, 1.4, -3.8, 0.3, -1.2, -1, 1]);
  });

  register('petal', 10, 8, 3, function (ctx, v) {
    const colors = [
      [p.leaf, p.leafDark, p.thorn],
      [p.amber, p.emberDeep, p.flame],
      [p.thorn, p.leafDark, p.leaf]
    ][v];
    const tipY = [-2.6, -1.6, -3.1][v];
    ctx.beginPath();
    ctx.moveTo(-4.1, 1.7);
    ctx.quadraticCurveTo(-2.7, -2.9, 4.2, tipY);
    ctx.quadraticCurveTo(v === 2 ? 0.6 : 3.2, 4.5, -4.1, 1.7);
    ctx.closePath();
    paint(ctx, colors[0], 0.8);
    polygon(ctx, colors[1], [-3.4, 1.6, 1, 0.15, 0.2, 2.2, -1.9, 2.1]);
    polygon(ctx, colors[2], [-3, 1, -1.4, -0.9, 3, tipY + 0.5, 0.3, -0.2]);
  });

  register('star', 12, 12, 3, function (ctx, v) {
    const color = [p.flame, p.frostLight, p.frost][v];
    const core = [p.flameCore, p.frostLight, p.frostLight][v];
    star(ctx, glow(ctx, 5.5, [0, core, 0.28, color, 0.69, color + 'aa',
      1, color + '00']), 5.5, 2.1, 4);
  });

  register('puff', 32, 32, 3, function (ctx, v) {
    const color = [p.ash, p.brown, p.mireDark][v];
    const light = [p.ironLight, p.brown, p.mire][v];
    const lobes = [0, light + 'a0', 0.42, color + '82', 0.73, color + '3c', 1, color + '00'];
    softEllipse(ctx, -6, 1, 9, 8, lobes);
    softEllipse(ctx, -1, -4, 10, 11, lobes);
    softEllipse(ctx, 6, 1, 9, 9, lobes);
    softEllipse(ctx, 0, 5, 11, 9, lobes);
  });

  register('spark_bit', 12, 4, 2, function (ctx, v) {
    const color = v ? p.flameCore : p.bolt;
    softEllipse(ctx, 0, 0, 5.7, 1.75, [0, color, 0.48, color + 'eb',
      0.76, color + '81', 1, color + '00']);
  });

  // 같은 색의 빛살을 한 경로로 모아 채운다.
  function fanRays(ctx, color, start, step) {
    ctx.beginPath();
    for (let i = start; i < 12; i += step) {
      const a = i * tau / 12, x = Math.cos(a), y = Math.sin(a);
      const width = i % 2 ? 3.3 : 5.5;
      ctx.moveTo(0, 0);
      ctx.lineTo(x * 27 - y * width, y * 27 + x * width);
      ctx.lineTo(x * 62, y * 62);
      ctx.lineTo(x * 27 + y * width, y * 27 - x * width);
      ctx.closePath();
    }
    paint(ctx, glow(ctx, 62, [0, color + 'fb', 0.34, color + 'd0',
      0.68, color + '70', 1, color + '00']));
  }

  register('ray_fan', 128, 128, 2, function (ctx, v) {
    fanRays(ctx, p.flame, 0, v ? 2 : 1);
    if (v) fanRays(ctx, p.mire, 1, 2);
  });

  register('pillar', 32, 128, 2, function (ctx, v) {
    const color = v ? p.mire : p.flame;
    const core = v ? p.mire : p.flameCore;
    ctx.save();
    ctx.scale(14, 64);
    // 아래쪽에 밝은 핵을 두고, 위쪽으로 길게 흐려지게 한다.
    const g = ctx.createRadialGradient(0, 0.7, 0, 0, 0, 1);
    g.addColorStop(0, core);
    g.addColorStop(0.19, color + 'e8');
    g.addColorStop(0.52, color + '79');
    g.addColorStop(0.86, color + '12');
    g.addColorStop(0.97, color + '00');
    g.addColorStop(1, color + '00');
    circle(ctx, g, 0, 0, 1);
    ctx.restore();
  });

  register('wing_arc', 128, 96, 1, function (ctx) {
    const frost = glow(ctx, 61, [0, p.frost + '00', 0.25, p.frost + '22',
      0.61, p.frost + 'd9', 0.80, p.frostLight + 'c0', 1, p.frost + '00']);
    ctx.beginPath();
    ctx.moveTo(-32, 35);
    ctx.bezierCurveTo(11, 41, 48, -6, 52, -44);
    ctx.bezierCurveTo(65, -22, 58, 29, 15, 41);
    ctx.quadraticCurveTo(-10, 47, -32, 35);
    ctx.closePath();
    paint(ctx, frost);

    const feather = linearLight(ctx, -24, 36, 43, -36, [0, p.frostLight + '00',
      0.38, p.frostLight + 'c9', 0.65, p.frostLight + 'ed', 1, p.frostLight + '00']);
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      ctx.moveTo(-20 + i * 7, 33 - i * 2);
      ctx.quadraticCurveTo(1 + i * 9, 20 - i * 5, 9 + i * 11, 1 - i * 13);
      ctx.quadraticCurveTo(17 + i * 10, 21 - i * 6, -20 + i * 7, 33 - i * 2);
      ctx.closePath();
    }
    paint(ctx, feather);
  });

  register('drop', 8, 10, 2, function (ctx, v) {
    const colors = v ? [p.flame, p.brass, p.flameCore] : [p.mire, p.mireDark, p.frostLight];
    ctx.beginPath();
    ctx.moveTo(0.5, -4.2);
    ctx.bezierCurveTo(0.8, -2.5, 3.3, -0.3, 3.3, 1.2);
    ctx.bezierCurveTo(3.3, 5.2, -3.3, 5.2, -3.3, 1.2);
    ctx.quadraticCurveTo(-3.3, -0.3, 0.5, -4.2);
    ctx.closePath();
    paint(ctx, colors[0], 0.8);
    ctx.beginPath();
    ctx.moveTo(1.1, -1.3);
    ctx.bezierCurveTo(4.3, 1.8, 2.1, 4.2, -0.7, 3.6);
    ctx.quadraticCurveTo(1.7, 2.3, 1.1, -1.3);
    ctx.closePath();
    paint(ctx, colors[1]);
    polygon(ctx, colors[2], [-2.2, 0.9, -0.3, -1.6, -0.9, 0.7, -1.9, 1.6]);
  });

  register('slash', 48, 16, 2, function (ctx, v) {
    const color = v ? p.frost : p.flameCore;
    const core = v ? p.frostLight : p.flameCore;
    const edge = linearLight(ctx, -23, 0, 23, 0, [0, color + '00',
      0.3, color + 'a0', 0.62, core, 0.86, color + 'b0', 1, color + '00']);
    ctx.beginPath();
    ctx.moveTo(-23, 5.5);
    ctx.quadraticCurveTo(-5, -5, 23, -5.5);
    ctx.quadraticCurveTo(-4, -1, -23, 5.5);
    ctx.closePath();
    paint(ctx, edge);
  });
})();
