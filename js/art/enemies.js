// 적 열한 종의 두 프레임을 그린다.
(function () {
  const { enemies, PAL: p } = LW.ART;

  function fill(ctx, color, outline) {
    ctx.fillStyle = color;
    ctx.fill();
    if (outline) ctx.stroke();
  }

  function oval(ctx, x, y, rx, ry, color, outline = false) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    fill(ctx, color, outline);
  }

  function trace(ctx, points) {
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  }

  function shape(ctx, points, color, outline = true) {
    trace(ctx, points);
    ctx.closePath();
    fill(ctx, color, outline);
  }

  function line(ctx, points, color, width) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    trace(ctx, points);
    ctx.stroke();
    ctx.restore();
  }

  function pair(ctx, draw) {
    draw();
    ctx.save();
    ctx.scale(-1, 1);
    draw();
    ctx.restore();
  }

  // 좌표와 외곽선 굵기를 함께 확대한다.
  function register(id, base, draw, outline = 1.8) {
    enemies[id] = function (ctx, r, frame) {
      ctx.save();
      ctx.scale(r, r);
      ctx.strokeStyle = p.ink;
      ctx.lineWidth = outline / base;
      ctx.lineCap = ctx.lineJoin = 'round';
      draw(ctx, frame);
      ctx.restore();
    };
  }

  // 그을음 진드기: 가장 작고 많은 적이라 어두운 바닥에서 묻히지 않게 다리와 몸을 밝은 회보라로, 등에 불씨 무늬를 둔다.
  register('mite', 8, (ctx, frame) => {
    const stride = frame ? 0.16 : -0.16;
    for (const side of [-1, 1]) {
      const swing = side * stride;
      // 다리는 가는 다각형에 외곽선을 두르면 외곽선에 묻힌다. 어두운 밑선 위에 밝은 선을 겹쳐 긋는다.
      const front = [side * 0.55, -0.25, side * 1.02, -0.62, side * 1.4, -0.3 + swing];
      const back = [side * 0.6, 0.25, side * 1.0, 0.32, side * 1.32, 0.78 - swing];
      line(ctx, front, p.ink, 0.36);
      line(ctx, back, p.ink, 0.36);
      line(ctx, front, '#b4a8c6', 0.17);
      line(ctx, back, '#a093b4', 0.17);
    }
    oval(ctx, 0, 0, 0.83, 0.68, '#5a4f68', true);
    oval(ctx, 0, 0.12, 0.42, 0.3, '#e0684a');
    oval(ctx, 0, 0.1, 0.2, 0.14, '#ffc06a');
    ctx.save();
    ctx.strokeStyle = '#d6cbe4';
    ctx.lineWidth = 0.16;
    ctx.beginPath();
    ctx.ellipse(0, 0, 0.64, 0.5, 0, 3.42, 5.43);
    ctx.stroke();
    ctx.restore();
    pair(ctx, () => oval(ctx, 0.27, -0.22, 0.14, 0.13, p.enemyEye));
  });

  // 심지 도둑: 길고 낮은 그림자 족제비, 오른쪽을 본다. 등에 빈 무쇠 등롱 틀을 졌고 눈은 작은 붉은 점 하나다.
  // 몸이 어둡고 다리가 가늘어 외곽선에 묻히므로, 어두운 밑선 위에 밝은 선을 겹치고 등 윗면에 밝은 테두리 빛을 둔다.
  register('thief', 10, (ctx, frame) => {
    const rim = '#b4c8e4';
    // 다리: 앞다리 둘과 뒷다리 둘, 프레임마다 뻗고 모은다. 먼 쪽 다리는 어둡게 먼저 그린다.
    const reach = frame ? 0.5 : 1.05;
    const kick = frame ? -0.4 : -1.05;
    function leg(x, foot, y, color) {
      const pts = [x, 0.2, (x + foot) / 2 + 0.08, 0.55, foot, y];
      line(ctx, pts, p.ink, 0.4);
      line(ctx, pts, color, 0.21);
    }
    leg(0.5, reach - 0.3, 0.72, '#6a7a96');
    leg(-0.8, kick + 0.3, 0.72, '#6a7a96');
    // 몸통과 꼬리: 가로로 긴 한 덩이
    ctx.beginPath();
    ctx.moveTo(-1.76, 0.14);
    ctx.bezierCurveTo(-1.45, -0.14, -1.2, -0.3, -0.9, -0.32);
    ctx.bezierCurveTo(-0.4, -0.56, 0.3, -0.5, 0.8, -0.4);
    ctx.lineTo(1.08, -0.4);
    ctx.bezierCurveTo(1.35, -0.3, 1.5, -0.06, 1.64, 0.12);
    ctx.bezierCurveTo(1.5, 0.28, 1.3, 0.34, 1, 0.42);
    ctx.bezierCurveTo(0.4, 0.46, -0.3, 0.44, -0.9, 0.34);
    ctx.bezierCurveTo(-1.2, 0.28, -1.45, 0.24, -1.76, 0.14);
    ctx.closePath();
    fill(ctx, '#3b4862', true);
    // 배 쪽 그늘
    shape(ctx, [-0.9, 0.26, 0.3, 0.16, 1.3, 0.14, 1.32, 0.28, 1, 0.42, 0.4, 0.45, -0.3, 0.43], '#232c3e', false);
    // 귀
    shape(ctx, [0.76, -0.38, 0.88, -0.7, 1.05, -0.39], '#3b4862');
    // 등 윗면의 밝은 테두리 빛(꼬리 끝에서 코까지)
    line(ctx, [-1.66, 0.08, -1.2, -0.23, -0.9, -0.26, -0.4, -0.47, 0.3, -0.45, 0.8, -0.36], rim, 0.13);
    line(ctx, [1.1, -0.35, 1.38, -0.2, 1.54, 0.02], rim, 0.1);
    // 등롱 틀: 지붕, 바닥판, 세로 살, 걸이 고리. 안은 비어 어둡다.
    const cx = -0.2;
    shape(ctx, [cx - 0.46, -0.54, cx + 0.46, -0.54, cx + 0.5, -0.42, cx - 0.5, -0.42], p.iron);
    shape(ctx, [cx - 0.4, -1.28, cx + 0.4, -1.28, cx + 0.52, -1.08, cx - 0.52, -1.08], p.iron);
    shape(ctx, [cx - 0.44, -1.08, cx + 0.44, -1.08, cx + 0.44, -0.54, cx - 0.44, -0.54], '#10161e', false);
    for (const dx of [-0.44, 0, 0.44]) {
      line(ctx, [cx + dx, -1.08, cx + dx, -0.54], p.ink, 0.27);
      line(ctx, [cx + dx, -1.08, cx + dx, -0.54], '#b6bac2', 0.12);
    }
    line(ctx, [cx - 0.38, -1.26, cx + 0.38, -1.26], '#c4c7cd', 0.08);
    ctx.beginPath();
    ctx.arc(cx, -1.28, 0.22, Math.PI, 0);
    ctx.save();
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = 0.27;
    ctx.stroke();
    ctx.strokeStyle = '#b6bac2';
    ctx.lineWidth = 0.12;
    ctx.stroke();
    ctx.restore();
    // 가까운 쪽 다리
    leg(0.75, reach + 0.1, 0.76, '#c2d0e4');
    leg(-0.55, kick - 0.1, 0.76, '#c2d0e4');
    // 눈 하나, 작고 붉다
    oval(ctx, 1.12, -0.1, 0.12, 0.1, p.enemyEye, true);
    oval(ctx, 1.1, -0.12, 0.04, 0.035, '#ffc0a8');
  });

  register('moth', 9, (ctx, frame) => {
    const top = frame ? -1.06 : -0.67;
    pair(ctx, () => {
      shape(ctx, [0.13, -0.16, 1.43, top, 1.05, 0.84], '#7c53b1');
      shape(ctx, [0.17, -0.05, 1.05, 0.84, 1.16, 0.33], p.mireDark, false);
      shape(ctx, [0.44, -0.15, 1.24, top + 0.18, 1.03, top + 0.52], '#b38ad4', false);
    });
    oval(ctx, 0, -0.03, 0.34, 0.65, p.shade1, true);
    line(ctx, [-0.19, -0.39, -0.11, -0.52, 0.08, -0.54], '#b285cf', 0.14);
  });

  register('mudling', 14, (ctx, frame) => {
    const spread = frame ? 1.12 : 0.96;
    const tip = frame ? -1 : -1.23;
    ctx.beginPath();
    ctx.moveTo(-0.22, tip);
    ctx.bezierCurveTo(-0.28, -0.58, -spread, -0.29, -spread, 0.47);
    ctx.bezierCurveTo(-spread, 0.9, -0.52, 0.69, -0.36, 0.85);
    ctx.bezierCurveTo(-0.19, 1.04, 0.07, 0.77, 0.28, 0.87);
    ctx.bezierCurveTo(0.52, 1, spread, 0.87, spread, 0.5);
    ctx.bezierCurveTo(spread, -0.17, 0.14, -0.58, -0.22, tip);
    ctx.closePath();
    fill(ctx, '#906042', true);
    shape(ctx, [0.25, -0.38, 0.88, 0.31, spread - 0.09, 0.57,
      0.68, 0.74, 0.13, 0.65, 0.56, 0.41], '#56382d', false);
    line(ctx, [-0.36, -0.53, -0.63, -0.17, -0.77, 0.11], '#c3915e', 0.15);
    pair(ctx, () => oval(ctx, 0.25, 0.23, 0.13, 0.1, '#fc6b52', true));
  });

  register('spore', 12, (ctx, frame) => {
    const swell = frame ? 1.06 : 1;
    ctx.scale(swell, swell);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      oval(ctx, Math.cos(a) * 0.93, Math.sin(a) * 0.93, 0.25, 0.25, '#88ad3d', true);
    }
    oval(ctx, 0, 0, 0.92, 0.92, p.leaf, true);
    oval(ctx, -0.31, -0.35, 0.33, 0.22, '#e0f68a');
    line(ctx, [0.25, -0.84, 0.06, -0.37, 0.35, -0.15, 0.12, 0.16, 0.37, 0.4, 0.28, 0.76],
      p.leafDark, frame ? 0.15 : 0.11);
    line(ctx, [0.12, 0.16, -0.15, 0.31, -0.37, 0.28], p.leafDark, 0.1);
  });

  register('rusthelm', 15, (ctx, frame) => {
    shape(ctx, [-1.09, 0.71, -0.93, 0.34, -0.86, -0.43, -0.48, -0.95,
      0.3, -1.03, 0.73, -0.74, 0.93, -0.3, 1, 0.33, 1.13, 0.66, 0.64, 0.89, -0.8, 0.88], '#81858c');
    shape(ctx, [0.30, -0.94, 0.67, -0.65, 0.81, -0.26, 0.91, 0.34,
      1.01, 0.61, 0.58, 0.78, 0.38, 0.67, 0.54, 0.29], '#454a55', false);
    line(ctx, [-0.76, -0.35, -0.42, -0.82, 0.13, -0.90], '#c3c6ca', 0.11);
    shape(ctx, [-0.59, -0.56, -0.32, -0.63, -0.26, -0.44, -0.42, -0.21, -0.67, -0.24], p.rust, false);
    shape(ctx, [0.62, 0.36, 0.84, 0.41, 0.84, 0.58, 0.53, 0.66], '#bd7043', false);
    shape(ctx, [-0.88, 0.09, -0.06, -0.08, 0.89, 0.1, 0.7, 0.34, -0.78, 0.32], p.ink, false);
    line(ctx, [-0.63, 0.21, -0.06, 0.12, 0.64, 0.21], frame ? '#ff715c' : p.enemyEye, 0.11);
  });

  register('eye', 12, (ctx, frame) => {
    oval(ctx, 0, 0, 1.0, 1.0, '#344783', true);
    oval(ctx, 0.12, 0.22, 0.73, 0.7, '#22284f');
    line(ctx, [-0.83, -0.28, -0.62, -0.65, -0.22, -0.84], '#8699d8', 0.12);
    ctx.beginPath();
    ctx.moveTo(-0.79, -0.01);
    ctx.quadraticCurveTo(0, frame ? -0.49 : -1.13, 0.79, -0.01);
    ctx.quadraticCurveTo(0, frame ? 0.15 : 0.96, -0.79, -0.01);
    ctx.closePath();
    fill(ctx, p.flame, true);
    oval(ctx, 0, frame ? -0.07 : -0.04, 0.16, frame ? 0.15 : 0.39, p.ink);
  });

  register('boar', 15, (ctx, frame) => {
    const lift = frame ? 0.09 : 0;
    shape(ctx, [-1.1, -0.48, -0.87, -0.84, -0.83, -1.12 - lift, -0.52, -0.92,
      -0.52, -1.22, -0.2, -0.92, -0.08, -1.08, 0.2, -0.79, 0.52, -0.79,
      0.9, -0.36, 1.11, -0.06, 1.13, 0.47, 0.83, 0.74, -0.75, 0.77, -1.16, 0.31],
    '#73767e');
    shape(ctx, [-1.04, 0.19, -0.66, 0.38, 0.49, 0.33, 0.88, 0.62, 0.46, 0.69,
      -0.72, 0.65], '#474750', false);
    line(ctx, [-0.98, -0.41, -0.72, -0.68, -0.33, -0.73], '#aaa8ab', 0.15);
    oval(ctx, 0.5, 0.33, 0.47, 0.34, '#99949a', true);
    oval(ctx, 0.64, 0.29, 0.085, 0.075, p.ink);
    oval(ctx, -0.09, -0.25, 0.125, 0.105, p.enemyEye, true);
    oval(ctx, 0.55, -0.32, 0.12, 0.095, p.enemyEye, true);
    for (const x of [0.03, 0.83]) {
      ctx.beginPath();
      ctx.moveTo(x - 0.13, 0.5);
      ctx.quadraticCurveTo(x - 0.08, 1.09 - lift, x + 0.28, 0.93 - lift);
      ctx.quadraticCurveTo(x + 0.11, 0.76, x + 0.16, 0.5);
      ctx.closePath();
      fill(ctx, '#f0e4cf', true);
    }
  });

  register('crow', 9, (ctx, frame) => {
    const tip = frame ? -0.96 : -0.51;
    shape(ctx, [-1.48, tip, -0.78, tip + 0.12, -0.23, 0, -0.13, -0.27,
      0.13, -0.27, 0.23, 0, 0.78, tip + 0.12, 1.48, tip,
      1.05, tip + 0.59, 0.76, tip + 0.55, 0.62, tip + 0.91, 0.38, 0.44,
      0.18, 0.79, 0, 0.63, -0.18, 0.79, -0.38, 0.44, -0.62, tip + 0.91,
      -0.76, tip + 0.55, -1.05, tip + 0.59], '#171923');
    pair(ctx, () => line(ctx, [1.24, tip + 0.12, 0.79, tip + 0.22, 0.33, 0.11], '#8995aa', 0.18));
    line(ctx, [-0.11, -0.16, 0.09, -0.16], '#778398', 0.12);
    shape(ctx, [-0.13, 0.13, 0.14, 0.13, 0, 0.35], '#74636a', false);
  });

  register('colossus', 36, (ctx, frame) => {
    const shift = frame ? 0.08 : 0;
    pair(ctx, () => {
      shape(ctx, [0.62, -0.65, 1.09, -0.67, 1.33, -0.33, 1.24, 0.5 + shift,
        0.99, 0.84 + shift, 0.66, 0.67], '#726763');
      shape(ctx, [0.79, -0.5, 1.05, -0.58, 1.21, -0.35, 1.07, -0.21], '#a39587', false);
      shape(ctx, [0.8, 0.18, 1.1, 0.19, 1.17, 0.54 + shift, 0.99, 0.72 + shift], '#493e3e', false);
    });
    shape(ctx, [-0.74, 0.8, -0.86, -0.25, -0.66, -0.77, -0.31, -1.08,
      0.36, -1.08, 0.71, -0.74, 0.85, -0.22, 0.72, 0.88, 0.21, 1.08, -0.47, 1.03], p.ash);
    shape(ctx, [-0.69, -0.37, -0.55, -0.71, -0.28, -0.97, 0.26, -0.96,
      0.51, -0.65, 0.1, -0.55, -0.28, -0.64], '#a39587', false);
    shape(ctx, [0.65, -0.22, 0.71, 0.67, 0.18, 0.97, -0.37, 0.91, -0.54, 0.63,
      0.16, 0.48], '#382f32', false);
    line(ctx, [-0.06, -0.96, 0.02, -0.58, -0.23, -0.27, -0.12, 0.02,
      -0.43, 0.29, -0.34, 0.71, -0.43, 0.91], frame ? '#ffab4d' : '#ef752e', 0.085);
    line(ctx, [0.61, 0.06, 0.33, 0.24, 0.41, 0.51, 0.13, 0.69], '#e0622a', 0.073);
    pair(ctx, () => shape(ctx, [0.13, -0.37, 0.55, -0.45, 0.42, -0.22, 0.22, -0.23], '#ffad56'));
  }, 3);

  register('queen', 32, (ctx, frame) => {
    const flap = frame ? 0.18 : 0;
    pair(ctx, () => {
      ctx.beginPath();
      ctx.moveTo(0.12, -0.19);
      ctx.bezierCurveTo(0.55, -0.31, 1.34, -0.12, 1.19, 0.57 + flap);
      ctx.bezierCurveTo(1.08, 1.13 + flap, 0.41, 1.03 + flap, 0.22, 0.53);
      ctx.closePath();
      fill(ctx, '#7e4896', true);
      shape(ctx, [0.41, 0.28, 1.13, 0.6 + flap, 0.79, 0.89 + flap, 0.55, 0.77 + flap], '#bf80bb', false);
      ctx.beginPath();
      ctx.moveTo(0.16, 0.26);
      ctx.bezierCurveTo(0.34, -0.65, 0.87, -1.11 - flap, 1.46, -0.93 - flap);
      ctx.bezierCurveTo(1.29, -0.35, 1.5, 0.52, 0.74, 0.45);
      ctx.closePath();
      fill(ctx, '#a569c6', true);
      shape(ctx, [0.38, 0.18, 0.78, -0.55, 1.25, -0.78 - flap, 0.96, -0.31, 0.86, 0.11], '#d19ada', false);
      shape(ctx, [0.52, 0.24, 1.2, -0.22, 1.14, 0.21, 0.82, 0.35], '#64387c', false);
    });
    oval(ctx, 0, 0.17, 0.37, 0.77, p.shade1, true);
    line(ctx, [-0.17, 0.35, -0.03, 0.47, 0.14, 0.44], '#9463a8', 0.105);
    pair(ctx, () => oval(ctx, 0.15, -0.23, 0.105, 0.105, '#ff89b3'));
    shape(ctx, [-0.31, -0.45, -0.43, -0.91, -0.17, -0.76, 0, -1.15,
      0.17, -0.76, 0.43, -0.91, 0.31, -0.45], p.brass);
    shape(ctx, [-0.27, -0.54, 0, -1.01, 0.12, -0.58], p.flame, false);
  }, 3);

  register('last', 40, (ctx, frame) => {
    const tear = frame ? 0.15 : 0;
    ctx.beginPath();
    ctx.moveTo(-1.24, 1.09);
    ctx.bezierCurveTo(-0.97, 0.25, -1.21, -0.36, -0.74, -0.88);
    ctx.bezierCurveTo(-0.31, -1.42, 0.54, -1.34, 0.87, -0.74);
    ctx.bezierCurveTo(1.12, -0.27, 0.94, 0.74, 1.23, 1.15);
    ctx.lineTo(0.72, 0.87 - tear);
    ctx.lineTo(0.61, 1.2);
    ctx.lineTo(0.23, 0.89 + tear);
    ctx.lineTo(-0.02, 1.22);
    ctx.lineTo(-0.33, 0.88 - tear);
    ctx.lineTo(-0.7, 1.19);
    ctx.lineTo(-0.8, 0.84 + tear);
    ctx.closePath();
    fill(ctx, p.shade0, true);
    shape(ctx, [0.47, -0.73, 0.82, -0.5, 0.94, 0.58, 1.05, 0.92,
      0.7, 0.74, 0.59, 1.04, 0.34, 0.75, 0.48, 0.06], '#33213f', false);
    ctx.save();
    ctx.strokeStyle = '#a46bce';
    ctx.lineWidth = 0.13;
    ctx.beginPath();
    ctx.moveTo(-0.98, 0.3);
    ctx.bezierCurveTo(-0.99, -0.09, -0.92, -0.57, -0.66, -0.84);
    ctx.bezierCurveTo(-0.26, -1.31, 0.39, -1.28, 0.72, -0.82);
    ctx.stroke();
    ctx.restore();
    pair(ctx, () => shape(ctx, [0.14, -0.34, 0.51, -0.49, 0.45, -0.15 + tear * 0.45,
      0.27, -0.09 + tear * 0.45], '#e6d8f4', false));
  }, 3);
})();
