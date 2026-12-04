// 판화의 선과 점은 고정된 씨앗에서 만든다.
function drawAppIcon(ctx, size, opts = {}) {
  const ink = '#100b0b';
  const bone = '#ead7bf';
  const midBone = '#c9b49c';
  const darkBone = '#9f8f84';
  const small = size <= 48;
  const medium = size <= 256;
  const inset = opts.maskable ? 0.77 : 1;
  const turn = Math.PI * 2;
  const lanternScale = 0.704;
  const eyeX = 67;
  const eyeY = 43;
  const headScale = 1.075;
  let seed = 20261205;

  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  function oval(x, y, rx, ry, color, angle = 0) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, angle, 0, turn);
    ctx.fillStyle = color;
    ctx.fill();
  }

  function shape(path, color) {
    ctx.fillStyle = color;
    ctx.fill(path);
  }

  function hatch(count, draw) {
    for (let i = 0; i < count; i++) {
      const keep = !medium || i % 5 === 0 || i % 5 === 3;
      draw(i, keep);
    }
  }

  function cut(x, y, cx, cy, ex, ey, color, width, keep = true, localScale = 1) {
    if (!keep) return;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(cx, cy, ex, ey);
    ctx.strokeStyle = color;
    ctx.lineWidth = medium ? Math.max(70 / (size * inset * localScale), width * 1.6) : width;
    ctx.stroke();
  }

  const outline = new Path2D('M -15 57 C -13 35 -9 14 15 5 C 34 -4 57 0 72 10 C 84 18 88 29 86 41 C 87 48 93 53 89 63 Q 88 66 85 67 Q 86 61 81 60 C 79 67 76 72 70 75 C 78 83 87 101 98 118 L -15 118 Z');
  const disk = new Path2D('M 84 47 C 88 32 84 18 71 13 C 57 7 42 13 34 25 C 23 42 32 57 48 66 C 61 73 73 73 80 61 Q 84 56 84 47 Z');

  function plumage() {
    shape(outline, '#221818');
    ctx.save();
    ctx.clip(outline);

    // 아래쪽 깃부터 그려 윗줄이 뿌리를 덮게 한다.
    for (let row = 0; row < 15; row++) {
      for (let col = 0; col < 12; col++) {
        const x = -23 + col * 10 + (row % 2) * 5 + random() * 3;
        const y = 99 - row * 7.7 + 0.0036 * (x - 37) ** 2 + random() * 2;
        const w = 5.5 + random() * 3.5;
        const h = 14 + random() * 9;
        const angle = y < 47 ? 0.79 - x * 0.012 : 0.30 - x * 0.014;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);
        const feather = new Path2D();
        feather.moveTo(-w, 0);
        feather.bezierCurveTo(-w, h * 0.58, -w * 0.41, h * 0.87, 0, h);
        feather.bezierCurveTo(w * 0.62, h * 0.87, w, h * 0.45, w, 0);
        feather.closePath();
        const shade = ctx.createLinearGradient(-w, 0, w, h * 0.66);
        shade.addColorStop(0, '#120c0c');
        shade.addColorStop(0.48, '#2b1e1d');
        shade.addColorStop(0.77, '#675044');
        shade.addColorStop(1, '#9c806b');
        shape(feather, shade);
        ctx.clip(feather);
        hatch(70, (i, keep) => {
          const t = i / 69;
          const side = i % 2 ? -1 : 1;
          const spread = (0.4 + random() * 0.68) * w;
          const sy = t * h;
          const ey = sy - h * (0.11 + random() * 0.48);
          const color = random() > (side > 0 ? 0.40 : 0.68) ? midBone : darkBone;
          cut(side * spread * 0.07, sy, side * spread * 0.68, sy - h * 0.06,
            side * spread, ey, color, 0.07 + random() * 0.18, keep);
        });
        oval((random() - 0.5) * w, h * (0.52 + random() * 0.22),
          w * (0.12 + random() * 0.11), h * 0.078, '#1b1313', 0.23);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  function face() {
    const shade = ctx.createRadialGradient(eyeX, eyeY, 2, 59, 40, 35);
    shade.addColorStop(0, '#221819');
    shade.addColorStop(0.52, '#5b493f');
    shade.addColorStop(0.84, '#8b7463');
    shade.addColorStop(1, '#4d3934');
    ctx.save();
    ctx.clip(disk);
    // ?? ?? ??? ??? ?? ??? ??.
    for (let x = 28; x < 49; x += 0.5) {
      ctx.globalAlpha = Math.min(1, ((x - 28) / 20) ** 1.3);
      ctx.fillStyle = shade;
      ctx.fillRect(x, 8, 0.5, 66);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = shade;
    ctx.fillRect(49, 8, 39, 66);
    ctx.restore();

    // 원반 둘레의 두 줄은 서로 어긋나게 짧은 깃을 얹는다.
    ctx.save();
    ctx.clip(outline);
    for (let row = 0; row < 2; row++) {
      hatch(125, (i, keep) => {
        const a = (i + row * 0.5) * turn / 125;
        const r = 1 + row * 0.036;
        const x = 57.5 + Math.cos(a) * 28.8 * r + Math.sin(a) * 3;
        const y = 40.7 + Math.sin(a) * 29.6 * r;
        const tangentX = -Math.sin(a);
        const tangentY = Math.cos(a);
        const nx = Math.cos(a);
        const ny = Math.sin(a);
        const jitter = random();
        ctx.globalAlpha = 0.12 + 0.48 * Math.max(0, (nx + 1) / 2);
        cut(x - tangentX, y - tangentY, x + nx * 0.9, y + ny * 0.9,
          x + tangentX * 1.7 - nx, y + tangentY * 1.7 - ny,
          row ? '#665149' : '#ab927d', 0.17 + jitter * 0.13, keep);
        ctx.globalAlpha = 1;
      });
    }

    ctx.restore();

    ctx.save();
    ctx.clip(disk);
    hatch(2000, (i, keep) => {
      const a = (i + random()) * turn / 2000;
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      const x = 57.5 + dx * 32 + dy * 3;
      const y = 40.7 + dy * 32;
      const t = 0.30 + random() * 0.77;
      const end = 0.02 + random() * Math.min(0.54, t - 0.02);
      const sx = eyeX + (x - eyeX) * t;
      const sy = eyeY + (y - eyeY) * t;
      const ex = eyeX + (x - eyeX) * end;
      const ey = eyeY + (y - eyeY) * end;
      const bend = (t - end) * (4 + random() * 10);
      const warm = sx > 72 && sy > 48;
      const tint = random();
      const color = tint < 0.21 ? '#312323' :
        tint < 0.48 ? darkBone : tint < 0.77 ? midBone : warm ? '#f2d3a0' : bone;
      ctx.globalAlpha = Math.min(1, Math.max(0.06, (sx - 28) / 17)) * (0.38 + 0.62 * Math.min(1, t * 1.6));
      cut(sx, sy, (sx + ex) / 2 + dy * bend, (sy + ey) / 2 - dx * bend,
        ex, ey, color, 0.065 + random() * 0.18, keep);
    });
    ctx.restore();
  }

  function features() {
    const beak = new Path2D('M 76 48 Q 80 45 85 48 C 90 51 91 58 89 63 Q 88 66 85 67 Q 87 61 81 58 Q 77 55 76 48 Z');
    const horn = ctx.createLinearGradient(83, 48, 86, 64);
    horn.addColorStop(0, '#867365');
    horn.addColorStop(0.42, '#362a27');
    horn.addColorStop(1, ink);
    shape(beak, horn);
    hatch(15, (i, keep) => {
      const t = i / 14;
      cut(80.4 + t * 5, 50 + t * 0.2, 83 + t * 6, 52 + t * 3,
        83.6 + t * 5, 56 + t * 6, darkBone, 0.12, keep);
    });

    ctx.save();
    ctx.translate(eyeX, eyeY);
    ctx.scale(0.89, 0.89);
    ctx.translate(-65, -37);
    shape(new Path2D('M 56 34 Q 63 31 70 34 Q 75 37 71 41 Q 67 45 61 41 Q 57 39 56 34 Z'), '#342622');
    shape(new Path2D('M 57 34.8 Q 63 33 69 35 Q 73 36.7 70.6 40 Q 67 43 62 40.7 Q 58.6 39.1 57 34.8 Z'), '#100d0e');
    const brow = ctx.createLinearGradient(0, 28, 0, 36);
    brow.addColorStop(0, '#30211d00');
    brow.addColorStop(1, '#30211de6');
    shape(new Path2D('M 52 29 Q 66 26 75 35 Q 71 37 68 35 Q 62 32 56 35 Z'), brow);
    hatch(31, (i, keep) => {
      const t = i / 30;
      const x = 54 + t * 20;
      const y = 34 + 2.8 * t - 3.1 * Math.sin(t * Math.PI);
      cut(x - 2.1, y - 2.1 - random() * 1.8, x - 0.9, y - 0.6,
        x, y + 0.55, i % 3 ? '#2a1e1c' : '#42312c', 0.24, keep);
    });
    cut(59, 38.8, 64.2, 44.2, 70.6, 40.7, darkBone, 0.22);
    oval(67.1, 36.7, 0.49, 0.46, '#f8e4ce');
    ctx.restore();
  }

  function flame(x, y, w, h, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(w, h);
    shape(new Path2D('M 0.15 -0.62 C 0.03 -0.22 0.55 -0.07 0.49 0.2 C 0.43 0.59 -0.52 0.6 -0.49 0.15 C -0.48 -0.14 -0.16 -0.32 0.15 -0.62 Z'), color);
    ctx.restore();
  }

  function lantern() {
    const glow = ctx.createRadialGradient(82, 79, 0, 82, 79, 21);
    glow.addColorStop(0, 'rgba(255, 194, 84, 0.32)');
    glow.addColorStop(0.45, 'rgba(255, 194, 84, 0.10)');
    glow.addColorStop(1, 'rgba(255, 194, 84, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(61, 58, 42, 42);
    oval(82, 69.4, 2.5, 2.8, '#34363e');
    oval(82, 69.2, 1.3, 1.5, ink);
    shape(new Path2D('M 78 71 H 86 L 90 74 L 88.4 84 L 90 87 L 89 88 H 75 L 74 87 L 75.6 84 L 74 74 Z'), '#34363e');
    shape(new Path2D('M 76 75 H 88 L 86.4 84 H 77.6 Z'), '#211715');
    cut(75.5, 74, 77, 73, 78.5, 72, darkBone, 0.53, true, lanternScale);
    cut(77, 86, 82, 87, 87, 86, darkBone, 0.53, true, lanternScale);
    flame(82, 79.4, 7.8, 9.2, '#ff9a3c');
    flame(82, 80.1, 5.8, 7.3, '#ffd34d');
    flame(82, 81, 3.3, 4.7, '#fff6d0');
  }

  ctx.save();
  ctx.scale(size / 100, size / 100);
  ctx.lineCap = 'round';
  const night = opts.bg === 'night';
  const sky = ctx.createRadialGradient(50, 50, 0, 50, 50, 70.71);
  sky.addColorStop(0, night ? '#2a1a1c' : '#5a0f16');
  sky.addColorStop(1, night ? '#0c0809' : '#2a0509');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 100, 100);
  ctx.translate(50, 50);
  ctx.scale(inset, inset);
  ctx.translate(-50, -50);

  if (small) {
    const silhouette = new Path2D('M 8 42 C 9 24 23 11 42 9 C 63 6 80 18 81 38 Q 81 43 84 47 Q 87 53 81 59 Q 81 54 76 53 Q 72 67 60 70 Q 66 75 68 83 C 44 88 18 81 11 65 Q 6 55 8 42 Z');
    shape(silhouette, bone);
    oval(64, 39, 4.1, 3.6, ink);
    flame(86, 69, 8.5, 11.5, '#ffd34d');
  } else {
    ctx.save();
    ctx.translate(85, 51);
    ctx.scale(headScale, headScale);
    ctx.translate(-85, -51);
    plumage();
    face();
    features();
    ctx.restore();
    ctx.save();
    ctx.translate(89, 77);
    ctx.scale(lanternScale, lanternScale);
    ctx.translate(-82, -79);
    lantern();
    ctx.restore();
  }
  ctx.restore();
}
