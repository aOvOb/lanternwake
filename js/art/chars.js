// 올빼미 네 종의 깃, 걸음, 눈 깜빡임을 그린다.
(function () {
  const { chars, PAL: p } = LW.ART;

  function oval(ctx, x, y, rx, ry, color, outline = false) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    finish(ctx, color, outline);
  }

  function finish(ctx, color, outline) {
    ctx.fillStyle = color;
    ctx.fill();
    if (outline) ctx.stroke();
  }

  function feather(ctx, x, y, tipX, tipY, color) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x - 8, y + 2, tipX, tipY);
    ctx.quadraticCurveTo(x + 4, y + 9, x + 4, y + 3);
    ctx.closePath();
    finish(ctx, color, true);
  }

  function head(ctx, id, side, color) {
    const miru = id === 'miru';
    const tuft = id === 'oren' || id === 'sol';
    const earY = id === 'oren' ? -24 : -21;
    const width = miru ? 11 : 12;
    ctx.beginPath();
    ctx.moveTo(-width, -8);
    if (tuft) {
      ctx.quadraticCurveTo(-13, -13, side ? -12 : -11, earY);
      ctx.lineTo(-5, -17);
      ctx.quadraticCurveTo(0, -19, 6, -17);
      ctx.lineTo(side ? 10 : 11, earY + (side ? 4 : 0));
      ctx.quadraticCurveTo(13, -13, 12, -8);
    } else {
      ctx.bezierCurveTo(-14, -24, 13, -24, width, -8);
    }
    ctx.quadraticCurveTo(11, -1, miru ? 2 : 0, miru ? 3 : 1);
    ctx.quadraticCurveTo(-10, 1, -width, -8);
    ctx.closePath();
    finish(ctx, color, true);
  }

  function heart(ctx, side) {
    const x = side ? 2 : 0;
    ctx.beginPath();
    ctx.moveTo(x, -13);
    ctx.bezierCurveTo(x - 13, -22, x - 14, -5, x, 1);
    ctx.bezierCurveTo(x + 13, -5, x + 12, -22, x, -13);
    ctx.closePath();
    finish(ctx, '#f3dfba', false);
  }

  function face(ctx, o, plumage, id) {
    const side = o.view === 1;
    const miru = id === 'miru';
    // 옆 보기도 두 눈을 같은 크기로 그린다(먼 쪽 눈을 줄이면 짝짝이로 보인다). 진행 방향은 눈 위치와 동공으로 보인다.
    const near = side ? 6.4 : 5;
    const far = side ? -1.8 : -5;
    const eyeY = -8.5;
    if (miru) {
      heart(ctx, side);
    } else {
      oval(ctx, far, eyeY, side ? 4.6 : 5.8, 5.9, plumage.mask);
      oval(ctx, near, eyeY, side ? 4.6 : 5.8, 5.9, plumage.mask);
    }

    for (const x of [far, near]) {
      const rx = side ? 3.4 : 4;
      if (o.blink) {
        ctx.beginPath();
        ctx.moveTo(x - rx, eyeY);
        ctx.quadraticCurveTo(x, eyeY + 2.8, x + rx, eyeY);
        ctx.stroke();
      } else if (miru) {
        oval(ctx, x, eyeY, rx * 0.66, 2.7, p.ink);
        oval(ctx, x - 0.6, eyeY - 0.9, 0.65, 0.65, '#ceb9c9');
      } else {
        oval(ctx, x, eyeY, rx, 4.25, plumage.iris, true);
        const pupil = x + (side ? 0.85 : 0);
        oval(ctx, pupil, eyeY + 0.15, 1.9, 2.65, p.ink);
        oval(ctx, pupil - 0.65, eyeY - 1.1, 0.85, 0.85, p.flameCore);
      }
    }

    const beak = side ? 2.6 : 0;
    ctx.beginPath();
    ctx.moveTo(beak - 2.1, -4);
    ctx.quadraticCurveTo(beak, -5.6, beak + 2.1, -4);
    ctx.quadraticCurveTo(beak + 2, -1.4, beak, -0.7);
    ctx.closePath();
    finish(ctx, miru ? '#ad827a' : p.beak, false);
  }

  // 손잡이와 맞닿는 끝점은 걸음 프레임 사이에도 고정한다.
  function draw(ctx, o, plumage, id) {
    const side = o.view === 1;
    const stride = o.step ? 1 : -1;
    const size = id === 'sol' ? 0.85 : 1;
    const gripX = (side ? 9 : 0) / size;
    const gripY = (side ? 15 : 17) / size;
    ctx.save();
    ctx.scale(size, size);
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = 1.5 / size;
    ctx.lineCap = ctx.lineJoin = 'round';

    oval(ctx, -5 - (side ? 2 : 0), 13.6 + stride, 3, 1.8, plumage.feet, true);
    oval(ctx, 4, 13.6 - stride, 3, 1.8, plumage.feet, true);
    oval(ctx, side ? -2 : 0, 3, 11.2, 12, plumage.body, true);
    oval(ctx, side ? 2.3 : 0, 5, side ? 6.5 : 8.2, 8.8, plumage.belly);
    feather(ctx, side ? -9 : -10, 0, side ? -15 : -12, 10 + stride, plumage.wing);
    if (!side) {
      ctx.save();
      ctx.scale(-1, 1);
      feather(ctx, -10, 1, -12, 10 - stride, plumage.wing);
      ctx.restore();
    }

    if (id === 'hanui') {
      for (const [x, y] of [[-8, 3], [-5, 8], [1, 10], [5, 6], [8, 2]]) {
        oval(ctx, x, y, 1.05, 0.85, '#8a93a3');
      }
    } else {
      ctx.beginPath();
      ctx.moveTo(-6, 3);
      ctx.quadraticCurveTo(-4, 7, -5, 9);
      ctx.strokeStyle = plumage.body;
      ctx.stroke();
      ctx.strokeStyle = p.ink;
    }

    ctx.save();
    if (side) ctx.translate(1, 0);
    if (side && id === 'sol') ctx.rotate(0.12);
    head(ctx, id, side, plumage.body);
    face(ctx, o, plumage, id);
    ctx.restore();

    ctx.beginPath();
    ctx.moveTo(side ? 7 : 5, 8 - stride * 0.5);
    ctx.quadraticCurveTo(gripX + 2, gripY - 5, gripX, gripY);
    ctx.stroke();
    oval(ctx, gripX, gripY - 1.35, 1.7, 1.25, plumage.feet, true);
    ctx.restore();
  }

  const plumage = {
    oren: { body: '#a57243', wing: p.brownDark, belly: p.cream, mask: '#c79460', iris: p.eye, feet: '#c78342' },
    hanui: { body: '#f0efeb', wing: '#b5bdc9', belly: '#f9f6ef', mask: '#a5d4e3', iris: '#fff0b6', feet: '#a8a4ac' },
    sol: { body: '#81746b', wing: '#544b52', belly: '#b2a195', mask: '#af9480', iris: '#ffa34f', feet: '#b27f5c' },
    miru: { body: '#60536b', wing: '#382d47', belly: '#8a7589', feet: '#ab8992' }
  };

  for (const id of Object.keys(plumage)) {
    chars[id] = function (ctx, o) {
      draw(ctx, o, plumage[id], id);
    };
  }
})();
