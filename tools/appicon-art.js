// Shared by the browser preview and the PNG renderer.
function drawAppIcon(ctx, size, opts = {}) {
  const ink = '#0c0809';
  const silhouette = '#161012';
  const bone = '#ead7bf';
  const midBone = '#c9b49c';
  const darkBone = '#9f8f84';
  const amber = '#ff9a3c';
  const ember = '#e0622a';
  const gold = '#ffd34d';
  const core = '#fff6d0';
  const iron = '#34363e';
  const ironEdge = '#7d8088';
  const small = size <= 48;
  const medium = size <= 256;
  const inset = opts.maskable ? 0.74 : 1;
  const tau = 2 * Math.PI;
  const eyes = [29, 64];
  let seed = 20261204;

  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  function fill(color) {
    ctx.fillStyle = color;
    ctx.fill();
  }

  function stroke(color, width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function oval(x, y, rx, ry, color) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, tau);
    fill(color);
  }

  function shape(color, points) {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const point of points.slice(1)) ctx.lineTo(...point);
    ctx.closePath();
    fill(color);
  }

  function head() {
    ctx.beginPath();
    ctx.moveTo(12, 10);
    ctx.bezierCurveTo(23, 13, 29, 17, 34, 23);
    ctx.bezierCurveTo(41, 20, 51, 20, 59, 23);
    ctx.bezierCurveTo(65, 17, 72, 13, 81, 10);
    ctx.bezierCurveTo(79, 20, 79, 26, 83, 34);
    ctx.bezierCurveTo(95, 55, 75, 67, 57, 68);
    ctx.quadraticCurveTo(46.5, 72, 36, 68);
    ctx.bezierCurveTo(18, 67, -2, 55, 10, 34);
    ctx.bezierCurveTo(14, 26, 14, 20, 12, 10);
    ctx.closePath();
  }

  function flame(x, y, width, height, color) {
    ctx.beginPath();
    ctx.moveTo(x + width * 0.13, y - height * 0.59);
    ctx.bezierCurveTo(x + width * 0.12, y - height * 0.16,
      x + width * 0.59, y - height * 0.13, x + width * 0.48, y + height * 0.19);
    ctx.bezierCurveTo(x + width * 0.40, y + height * 0.51,
      x - width * 0.47, y + height * 0.51, x - width * 0.49, y + height * 0.15);
    ctx.bezierCurveTo(x - width * 0.52, y - height * 0.10,
      x - width * 0.13, y - height * 0.26, x + width * 0.13, y - height * 0.59);
    ctx.closePath();
    fill(color);
  }

  function lightAt(x, y) {
    return Math.max(0, 1 - Math.hypot(x - 74, y - 76) / 90);
  }

  function cut(x, y, controlX, controlY, endX, endY, weight = 1) {
    const light = lightAt(x, y);
    const width = 0.18 + 0.27 * light * weight;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(controlX, controlY, endX, endY);
    stroke(light > 0.63 ? bone : light > 0.34 ? midBone : darkBone,
      medium ? Math.max(70 / (size * inset), width * 1.6) : width);
  }

  function drawBreast() {
    ctx.beginPath();
    ctx.moveTo(22, 48);
    ctx.bezierCurveTo(7, 66, 14, 89, 29, 94);
    ctx.bezierCurveTo(41, 99, 61, 98, 72, 89);
    ctx.bezierCurveTo(83, 79, 76, 59, 66, 51);
    ctx.closePath();
    fill(silhouette);
    ctx.save();
    ctx.clip();

    // Paint from the bottom up so each feather overlaps the row beneath it.
    for (let row = 4; row >= 0; row--) {
      for (let column = 0; column < 7; column++) {
        const x = 15 + column * 9.5 + (row % 2) * 4.75;
        const y = 55 + row * 7.25 + Math.pow((x - 46.5) / 19, 2) + random() * 1.5;
        const tip = x + (x - 46.5) * 0.12 + (random() - 0.5) * 1.8;
        ctx.beginPath();
        ctx.moveTo(x - 4.9, y);
        ctx.bezierCurveTo(x - 5.8, y + 6, tip - 3.2, y + 11, tip, y + 14);
        ctx.bezierCurveTo(tip + 3.8, y + 12, x + 6.3, y + 5, x + 4.9, y);
        ctx.closePath();
        fill(silhouette);
        cut(x - 4.9, y + 2, x - 5.1, y + 9, tip, y + 14);
        if (!medium) cut(x + 4.9, y + 3, x + 5.4, y + 10, tip, y + 14);
        cut(x, y + 2.5, x, y + 9, tip, y + 13.5);
        const pairs = medium ? 1 : lightAt(x, y) > 0.65 ? 5 : 4;
        for (let i = 0; i < pairs; i++) {
          const t = (i + 1) / (pairs + 1);
          const startX = x + (tip - x) * t;
          const startY = y + 3 + t * 9;
          const spread = 4.4 - 2.5 * t;
          for (const side of [-1, 1]) {
            cut(startX, startY, startX + side * spread * 0.82, startY - 1.05,
              startX + side * spread, startY - 3.3 - random() * 0.65, 0.82);
          }
        }
        oval(tip - 0.2, y + 11.7, 0.95, 1.2, ink);
        if (row === 2 && x > 57 && x < 71) {
          oval(tip, y + 13, 0.55, 0.55, amber + '50');
        }
      }
    }
    ctx.restore();
  }

  function drawCrown() {
    head();
    fill(silhouette);
    ctx.save();
    ctx.clip();
    for (const side of [-1, 1]) {
      const count = medium ? 9 : side < 0 ? 19 : 24;
      for (let i = 0; i < count; i++) {
        const t = (i + random() * 0.7) / count;
        const x = 46.5 + side * (17 + 16 * t);
        const y = 24 - 12 * t + random() * 4.6;
        const length = 3.3 + random() * 6.4;
        cut(x - side * length * 0.7, y + length,
          x - side * length * 0.46, y + length * 0.26, x, y);
      }
    }
    const rows = medium ? 5 : 8;
    const columns = medium ? 26 : 48;
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const x = 8 + (column + random() * 0.8) * 77 / columns;
        const edge = Math.min(1, Math.abs(x - 46.5) / 37);
        const y = 27 - 12 * edge + (row + random()) * 40 / rows;
        const length = 2.1 + random() * 3.5 + edge * 2.8;
        const keep = 0.28 + edge * 0.65 + lightAt(x, y) * 0.15;
        if (random() > keep) continue;
        const slant = (x - 46.5) * (0.045 + 0.075 * edge) + (random() - 0.5) * 2;
        cut(x, y, x + slant * 0.2, y - length * 0.57, x + slant, y - length,
          0.48 + edge * 0.52);
      }
    }
    ctx.restore();
  }

  function diskPoint(x, angle, distance) {
    const outward = x < 46.5 ? -1 : 1;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const rx = 19.6 + 3.5 * dx * outward;
    const ry = 19.9 + 2.7 * dy;
    return [x + dx * rx * distance - dy * outward * 1.25 * distance,
      42 + dy * ry * distance + dx * outward * distance * 0.8];
  }

  function drawDisks() {
    for (const x of eyes) {
      ctx.beginPath();
      for (let i = 0; i <= 80; i++) {
        const point = diskPoint(x, i * tau / 80, 1.04);
        if (i === 0) ctx.moveTo(...point);
        else ctx.lineTo(...point);
      }
      ctx.closePath();
      fill(silhouette);
    }
    for (const x of eyes) {
      const rays = medium ? 90 : 224;
      for (let i = 0; i < rays; i++) {
        const angle = (i + (random() - 0.5) * 0.9) * tau / rays;
        const [edgeX, edgeY] = diskPoint(x, angle, 1);
        const light = lightAt(edgeX, edgeY);
        const inner = 0.54 + random() * (0.35 - 0.16 * light);
        const outer = 0.98 - random() * (0.23 - 0.12 * light);
        const start = diskPoint(x, angle, inner);
        const end = diskPoint(x, angle + 0.04 + Math.sin(angle) * 0.07, outer);
        const control = diskPoint(x, angle - 0.035, (inner + outer) / 2);
        cut(...end, ...control, ...start);
      }
      const border = medium ? 54 : 136;
      for (let i = 0; i < border; i++) {
        const angle = (i + random() * 0.43) * tau / border;
        const start = diskPoint(x, angle - 0.041, 1.015 + random() * 0.033);
        const control = diskPoint(x, angle + 0.006, 1.055);
        const end = diskPoint(x, angle + 0.034, 0.964 - random() * 0.037);
        cut(...start, ...control, ...end);
      }
    }
  }

  function drawEye(x) {
    if (small) {
      oval(x, 42, 12, 12, amber);
      oval(x, 42, 6.7, 7.4, ink);
      return;
    }
    oval(x, 42, 13.35, 12.85, ink);
    const iris = ctx.createRadialGradient(x, 42, 5, x, 42, 11.8);
    iris.addColorStop(0, amber);
    iris.addColorStop(0.57, amber);
    iris.addColorStop(1, ember);
    oval(x, 42, 11.8, 11.25, iris);
    oval(x, 42, 7.2, 7.6, ink);
    oval(x + 3.6, 45.4, 1.22, 1.05, core);
  }

  function drawBeak() {
    ctx.beginPath();
    ctx.moveTo(42, 52.6);
    ctx.quadraticCurveTo(46.5, 48, 51, 52.6);
    ctx.quadraticCurveTo(51, 58.1, 46, 63.5);
    ctx.quadraticCurveTo(43.1, 59, 42, 52.6);
    fill(ink);
    cut(42.8, 53.7, 46.3, 49, 50.3, 53.8);
    cut(50.3, 53.8, 50.1, 58.4, 46, 62.8);
    cut(46.8, 52.6, 48.9, 55.7, 46, 60.9);
    cut(45.6, 53.9, 46.7, 55.9, 45.7, 57.8);
  }

  function drawLantern() {
    const glow = ctx.createRadialGradient(74, 77, 1, 74, 77, 30);
    glow.addColorStop(0, gold + '70');
    glow.addColorStop(0.42, gold + '22');
    glow.addColorStop(1, gold + '00');
    ctx.fillStyle = glow;
    ctx.fillRect(44, 47, 60, 60);

    ctx.beginPath();
    ctx.ellipse(74, 67, 2.65, 3.1, 0, 0, tau);
    stroke(ink, 2.6);
    stroke(ironEdge, 1);
    const frame = [[70, 69.8], [78, 69.8], [82.3, 73.3], [80.4, 83.8],
      [82.1, 87], [81.2, 88], [66.8, 88], [65.9, 87], [67.6, 83.8], [65.7, 73.3]];
    shape(iron, frame);
    stroke(ink, 1.2);
    shape(silhouette, [[67.8, 74], [80.2, 74], [78.6, 83.9], [69.4, 83.9]]);
    ctx.beginPath();
    ctx.moveTo(67, 73.2);
    ctx.lineTo(70.5, 70.7);
    ctx.lineTo(77.5, 70.7);
    ctx.lineTo(81, 73.2);
    ctx.lineTo(79.3, 83.8);
    ctx.moveTo(68, 86.8);
    ctx.lineTo(80, 86.8);
    stroke(ironEdge, 0.85);
    flame(74, 79.2, 8.9, 10.5, amber);
    flame(74, 80.3, 6.6, 7.8, gold);
    flame(74, 81.05, 3.6, 4.5, core);
  }

  ctx.save();
  ctx.scale(size / 100, size / 100);
  ctx.lineCap = ctx.lineJoin = 'round';
  const sky = ctx.createLinearGradient(0, 0, 0, 100);
  sky.addColorStop(0, ink);
  sky.addColorStop(1, '#12242b');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 100, 100);
  const vignette = ctx.createRadialGradient(50, 50, 31, 50, 50, 72);
  vignette.addColorStop(0, '#02030500');
  vignette.addColorStop(1, '#020305a0');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, 100, 100);

  ctx.translate(50, 50);
  ctx.scale(inset, inset);
  ctx.translate(-50, -50);

  if (small) {
    head();
    fill(bone);
    for (const x of eyes) drawEye(x);
    flame(74, 79.2, 13, 17, amber);
  } else {
    drawBreast();
    drawCrown();
    drawDisks();
    drawBeak();
    for (const x of eyes) drawEye(x);
    drawLantern();
  }
  ctx.restore();
}
