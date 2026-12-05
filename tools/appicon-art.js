// 등불지기 앱 아이콘. OwL 판화 올빼미 그림(tools/appicon-src/owl.png) 위에 등불과 그 빛을 얹는다.
// opts.owlImg 로 올빼미 그림을 받는다. 등불의 선과 불티는 고정된 씨앗에서 만든다.
// opts.hero 는 홈 화면용 변형이다. 그림을 안쪽으로 줄여 놓고 가장자리를 검정으로 부드럽게 지운다.
// 검정 바탕이라 홈에서 screen 으로 합성하면 사각형 경계 없이 배경에 녹는다.
function drawAppIcon(ctx, size, opts = {}) {
  const small = size <= 48;
  const medium = !small && size <= 256;
  const detail = small ? 0 : Math.min(1, (size - 48) / 464);
  const turn = Math.PI * 2;
  // 올빼미 그림의 배율과 자리. 왼쪽으로 밀어 부리 앞에 등불 자리를 낸다.
  // maskable 은 등불을 줄이고 안쪽으로 당겨 눈, 부리, 불꽃이 중심 반지름 40 안에 온다.
  const zoom = opts.maskable ? 1 : 1.04;
  const owlX = -22;
  const owlY = opts.maskable ? 0 : -2;
  const LX = opts.maskable ? 77.5 : 81;
  const LY = opts.maskable ? 66 : 68.5;
  const group = (opts.maskable ? 0.76 : 0.9) / 0.85;
  const FX = LX;
  const FY = LY + 3.4 * group;
  const minLine = medium ? 80 / (size * group) : 0;
  let seed = 20261205;
  // 홈용: 그림 폭 W, 높이 H(안쪽 좌표). 오른쪽은 등불 바탕을 더 늘이고, 줄이는 배율과 자리는 바깥 좌표 100 기준이다.
  const W = opts.hero ? 125 : 100;
  const H = opts.hero ? 102 : 100;
  const HERO_S = 0.74;
  const HERO_X = 4;
  const HERO_Y = 12;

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

  function filled(path, color) {
    shape(new Path2D(path), color);
  }

  function wash(x, y, radius, stops) {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    for (const [at, color] of stops) gradient.addColorStop(at, color);
    return gradient;
  }

  function slope(x0, y0, x1, y1, stops) {
    const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
    for (const [at, color] of stops) gradient.addColorStop(at, color);
    return gradient;
  }

  function cut(x, y, cx, cy, ex, ey, color, width, localScale = 1) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(cx, cy, ex, ey);
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(width, minLine / localScale);
    ctx.stroke();
  }

  // 빛과 그늘은 그림 위에 색을 섞는 방식으로만 얹는다. 선을 덧그리지 않는다.
  function blend(mode, x, y, radius, stops) {
    ctx.globalCompositeOperation = mode;
    ctx.fillStyle = wash(x, y, radius, stops);
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
  }

  function staff() {
    const crook = new Path2D('M 100 140 C 98.5 104 96 72 94 57 C 92.2 44.5 80.4 40.5 80 51');
    ctx.strokeStyle = '#120a09';
    ctx.lineWidth = 3.6;
    ctx.stroke(crook);
    if (small) return;
    ctx.strokeStyle = '#a06c44';
    ctx.lineWidth = Math.max(0.55, minLine * 0.8);
    ctx.stroke(new Path2D('M 98.7 140 C 97.2 104 94.7 72 92.7 57.4 C 91.2 47 82 43 81 50'));
    // 나뭇결을 따라 짧은 칼자국을 넣는다.
    for (let i = 0; i < Math.round(detail * 26); i++) {
      const y = 56 + random() * 60;
      const x = 94.2 + (y - 57) * 0.062 + (random() - 0.3) * 1.6;
      cut(x, y, x + 0.3, y + 2, x + 0.3, y + 3 + random() * 3, i % 3 ? '#050303' : '#6d4a32', 0.2);
    }
  }
  function lantern() {
    const ring = 'M 82 57 C 81 51 89 51 89 56 Q 89 59 86 60 L 85 58 C 89 57 87 53 85 54 Q 83 54 84 57 Z';
    const roof = new Path2D('M 82 57 L 88 57 L 91 61 L 96 64 L 95 66 L 77 66 L 74 64 L 79 61 Z');
    const glass = 'M 76 65 L 94 65 L 92 82 L 89 85 L 80 84 L 77 81 Z';
    const base = new Path2D('M 77 81 L 81 83 L 90 83 L 92 81 L 93 85 L 95 87 L 93 89 L 80 90 L 75 87 Z');
    filled(ring, '#77533a');
    filled(glass, wash(85, 76, 12, [[0, '#f6a64a'], [0.3, '#aa4e22'], [0.65, '#4d241a'], [1, '#201112']]));
    filled('M 85.2 81 C 83.5 80.9 82.8 79.3 83.4 77.4 C 84 75.5 85.7 74.1 85.3 72.1 C 85 70.1 86.2 68.4 87.3 67.5 C 86.6 69.6 88 71 87.2 73.8 C 86.7 75.7 88.1 77.4 87.2 79.5 Q 86.5 80.9 85.2 81 Z',
      wash(85.4, 78.5, 10, [[0, '#fff6d0'], [0.24, '#fff6d0'], [0.48, '#ffd34d'], [0.73, '#ff9a3c'], [1, '#c2410c']]));
    const frame = new Path2D();
    frame.addPath(roof);
    frame.addPath(base);
    for (const post of ['M 75 64 L 77 65 L 79.1 83 L 77.1 84 Z', 'M 79 65 L 80.3 65.2 L 81.5 84 L 79.9 84 Z',
      'M 90.8 65 L 92.6 64.8 L 90.4 85 L 88.6 85 Z', 'M 94 64 L 95.7 64 L 93.2 84 L 91.7 83 Z']) {
      frame.addPath(new Path2D(post));
    }
    shape(frame, slope(75, 62, 94, 88, [[0, '#422a24'], [0.4, '#241816'], [0.69, '#62402d'], [1, '#251614']]));
    if (small) return;
    ctx.save();
    ctx.clip(frame);
    for (let i = 0; i < Math.round(40 + detail * 310); i++) {
      const x = 74 + random() * 22;
      const y = 57 + random() * 33;
      const length = 1 + random() * 3;
      cut(x, y, x + 0.6, y + length * 0.42, x + 1.3, y + length,
        ['#c29167', '#9c512e', '#44241d', '#1a1010', '#694639'][i % 5], 0.25, 0.85);
    }
    ctx.restore();
    cut(75, 64, 81, 65.5, 95, 64, '#af8060', 0.43, 0.85);
    cut(79, 61, 82, 61.8, 91, 61, '#916248', 0.39, 0.85);
    cut(80.3, 66.6, 80.6, 75, 81.2, 82.4, '#d9a778', 0.45, 0.85);
    cut(90.9, 66.4, 90.5, 75, 89.3, 83.5, '#cc9568', 0.45, 0.85);
    cut(76.7, 86.2, 85, 88.7, 93.9, 86.4, '#a47455', 0.43, 0.85);
    for (const [x, y] of [[76.7, 65.1], [79.8, 65.5], [91.7, 65.5], [94.4, 65.1],
      [78.5, 85.6], [81.2, 86.1], [90, 85.8], [92.7, 85.2]]) {
      oval(x, y, 0.47, 0.43, '#201211');
      oval(x - 0.12, y - 0.12, 0.24, 0.15, '#d1a278');
    }
  }

  ctx.save();
  ctx.scale(size / 100, size / 100);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (opts.hero) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 100, 100);
    ctx.save();
    ctx.translate(HERO_X, HERO_Y);
    ctx.scale(HERO_S, HERO_S);
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.clip();
  }
  ctx.fillStyle = '#2c0208';
  ctx.fillRect(0, 0, W, H);

  const img = opts.owlImg;
  if (img) {
    const side = 100 * zoom;
    const edge = owlX + side;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    // 그림 오른쪽 끝 한 줄을 늘여 등불이 설 바탕을 잇는다.
    ctx.drawImage(img, img.width - 3, 0, 1, img.height, edge - 0.5, owlY, W - edge + 1, side);
    ctx.drawImage(img, owlX, owlY, side, side);
  }
  // 가장자리를 가라앉히고, 등불에서 먼 쪽을 조금 어둡게 한다.
  blend('source-over', 44, 42, 86, [[0, 'rgba(8,1,3,0)'], [0.55, 'rgba(8,1,3,0)'], [0.82, 'rgba(8,1,3,0.42)'], [1, 'rgba(8,1,3,0.82)']]);
  blend('multiply', FX, FY, 112, [[0, '#ffffff'], [0.3, '#f4ebe6'], [0.7, '#a89a98'], [1, '#6c6064']]);
  // 등불 빛이 부리, 얼굴 아래쪽, 가슴깃에 닿는다.
  blend('overlay', FX, FY, 46, [[0, 'rgba(255,150,48,0.95)'], [0.3, 'rgba(255,128,40,0.6)'], [0.7, 'rgba(236,96,30,0.2)'], [1, 'rgba(220,80,24,0)']]);
  blend('soft-light', FX, FY, 64, [[0, 'rgba(255,170,80,0.8)'], [0.5, 'rgba(255,140,60,0.35)'], [1, 'rgba(255,120,40,0)']]);
  blend('screen', FX, FY, 30, [[0, 'rgba(255,132,52,0.5)'], [0.4, 'rgba(214,84,32,0.2)'], [1, 'rgba(180,50,20,0)']]);

  if (small) {
    oval(FX, FY, 9, 9, wash(FX, FY, 9, [[0, 'rgba(255,150,60,0.9)'], [1, 'rgba(255,120,40,0)']]));
    oval(FX, FY, 4.6, 6.4, '#ff9a3c');
    oval(FX, FY + 0.8, 2.7, 4.2, '#fff0c0');
  } else {
    ctx.save();
    ctx.translate(LX, LY);
    ctx.scale(group, group);
    ctx.translate(-80, -67);
    // 등불 뒤에 깔리는 그늘. 등불이 그림 위에 떠 보이지 않게 한다.
    oval(82.5, 72, 13, 18, wash(82.5, 72, 18, [[0, 'rgba(6,1,2,0.5)'], [0.6, 'rgba(6,1,2,0.2)'], [1, 'rgba(6,1,2,0)']]));
    staff();
    ctx.save();
    ctx.translate(80, 67);
    ctx.scale(0.85, 0.85);
    ctx.translate(-85, -72);
    lantern();
    ctx.restore();
    ctx.globalCompositeOperation = 'screen';
    oval(80, 70.4, 14, 14, wash(80, 70.4, 14, [[0, 'rgba(255,176,90,0.5)'], [0.3, 'rgba(240,120,48,0.14)'], [1, 'rgba(200,70,30,0)']]));
    ctx.globalCompositeOperation = 'source-over';
    ctx.shadowColor = '#ff9a3c';
    ctx.shadowBlur = size * 0.012;
    for (let i = 0; i < Math.round(5 + detail * 9); i++) {
      const rise = (i + random()) / 14;
      const x = 79 + rise * 5 + (random() - 0.5) * (3 + rise * 9);
      const y = 47 - 26 * rise;
      const r = (medium ? 0.55 : 0.2) + 0.32 * (1 - rise);
      oval(x, y, r, r * 1.3, i % 4 ? '#ffb054' : '#e16c32', 0.32);
    }
    ctx.shadowBlur = 0;
    ctx.restore();
  }
  if (opts.hero) {
    // 네 변에서 안쪽으로 검정을 부드럽게 올린다. 그림이 끝나는 줄에서 완전한 검정이 된다.
    // 줄 단위: 왼쪽 0, 위 -2, 오른쪽 W, 아래 H(등불 바깥쪽과 아래쪽은 등불과 겹치지 않게 폭을 정했다).
    const ramp = [[0, 1], [0.35, 0.72], [0.7, 0.25], [1, 0]];
    for (const [x0, y0, x1, y1] of [[0, 0, 26, 0], [W, 0, 100, 0], [0, -2, 0, 22], [0, H, 0, 80]]) {
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      for (const [at, alpha] of ramp) g.addColorStop(at, 'rgba(0,0,0,' + alpha + ')');
      ctx.fillStyle = g;
      ctx.fillRect(-10, -10, W + 20, H + 20);
    }
    // 붉은 바탕이 네모로 남지 않게 타원 모양으로도 지운다. 등불이 거의 가려지지 않게 중심을 오른쪽으로 둔다.
    ctx.save();
    ctx.translate(56, 52);
    ctx.scale(82, 66);
    const vignette = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (const [at, alpha] of [[0, 0], [0.55, 0], [0.75, 0.35], [0.9, 0.8], [1, 1]]) vignette.addColorStop(at, 'rgba(0,0,0,' + alpha + ')');
    ctx.fillStyle = vignette;
    ctx.fillRect(-3, -3, 6, 6);
    ctx.restore();
    ctx.restore();
  }
  ctx.restore();
}
