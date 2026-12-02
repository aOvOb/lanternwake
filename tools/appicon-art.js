// 게임 스크립트 없이 브라우저와 Node vm에서 같은 그림을 그린다.
function drawAppIcon(ctx, size, opts = {}) {
  // LW.ART.PAL에서 옮긴 색과 오렌의 깃 하이라이트를 쓴다.
  const p = {
    night0: '#0b1418', night1: '#12242b', night2: '#1d3a44', ink: '#141019',
    flameCore: '#fff6d0', flame: '#ffd34d', amber: '#ff9a3c', emberDeep: '#e0622a',
    brown: '#8a5a34', brownDark: '#5c3a20', cream: '#e8d3a8', eye: '#ffe9a8',
    beak: '#e07a2e', iron: '#34363e', brass: '#d9a441', feather: '#a57243'
  };
  const small = size <= 48;
  ctx.save();
  ctx.scale(size / 100, size / 100);
  ctx.lineJoin = ctx.lineCap = 'round';

  function paint(color, width = 0) {
    ctx.fillStyle = color;
    ctx.fill();
    if (width) {
      ctx.strokeStyle = p.ink;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }

  function oval(x, y, rx, ry, color, width) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    paint(color, width);
  }

  function polygon(color, width, ...points) {
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.closePath();
    paint(color, width);
  }

  const sky = ctx.createLinearGradient(0, 0, 0, 100);
  sky.addColorStop(0, p.night0);
  sky.addColorStop(0.52, p.night1);
  sky.addColorStop(1, p.night2);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 100, 100);

  if (opts.maskable) {
    // 가장 먼 귀깃과 등불 받침도 중심에서 40 단위 이내에 둔다.
    ctx.translate(50, 50);
    ctx.scale(0.72, 0.72);
    ctx.translate(-50, -50);
  }

  const glow = ctx.createRadialGradient(72, 72, 1, 72, 72, 34);
  glow.addColorStop(0, p.flame + 'b8');
  glow.addColorStop(0.45, p.amber + '66');
  glow.addColorStop(1, p.emberDeep + '00');
  ctx.fillStyle = glow;
  ctx.fillRect(38, 38, 68, 68);

  // 몸통과 접힌 날개, 아래쪽은 등불 쪽의 밝은 면으로 나눈다.
  ctx.beginPath();
  ctx.moveTo(22, 49);
  ctx.bezierCurveTo(10, 61, 12, 80, 27, 88);
  ctx.bezierCurveTo(42, 95, 63, 91, 71, 80);
  ctx.bezierCurveTo(78, 67, 70, 55, 61, 49);
  ctx.closePath();
  paint(p.brownDark, 3);
  oval(44, 69, 20, 18, p.cream);
  if (!small) {
    ctx.beginPath();
    ctx.moveTo(19, 60);
    ctx.quadraticCurveTo(16, 78, 29, 84);
    ctx.quadraticCurveTo(25, 77, 28, 67);
    ctx.closePath();
    paint(p.brown);
    for (const [x, y] of [[34, 73], [44, 77], [53, 71]]) {
      polygon(p.brown, 0, x - 2.7, y, x, y + 1.4, x + 2.7, y, x, y + 4);
    }
  }

  // 뾰족한 귀깃과 볼 아래로 모이는 깃이 정면 실루엣을 만든다.
  ctx.beginPath();
  ctx.moveTo(13, 12);
  ctx.quadraticCurveTo(23, 13, 33, 22);
  ctx.quadraticCurveTo(44, 17, 54, 22);
  ctx.quadraticCurveTo(64, 13, 74, 12);
  ctx.quadraticCurveTo(71, 23, 76, 34);
  ctx.quadraticCurveTo(83, 48, 71, 60);
  ctx.quadraticCurveTo(56, 70, 44, 70);
  ctx.quadraticCurveTo(29, 69, 16, 59);
  ctx.quadraticCurveTo(5, 48, 12, 34);
  ctx.quadraticCurveTo(17, 23, 13, 12);
  ctx.closePath();
  paint(p.brown, 3.6);

  if (!small) {
    ctx.beginPath();
    ctx.moveTo(15, 15);
    ctx.quadraticCurveTo(26, 19, 33, 25);
    ctx.quadraticCurveTo(44, 20, 55, 25);
    ctx.quadraticCurveTo(65, 17, 71, 15);
    ctx.quadraticCurveTo(65, 24, 67, 33);
    ctx.quadraticCurveTo(53, 27, 44, 39);
    ctx.quadraticCurveTo(31, 26, 17, 34);
    ctx.quadraticCurveTo(22, 25, 15, 15);
    ctx.closePath();
    paint(p.feather);
  }

  ctx.beginPath();
  ctx.moveTo(44, 39);
  ctx.bezierCurveTo(30, 26, 15, 30, 16, 46);
  ctx.bezierCurveTo(17, 57, 31, 62, 44, 65);
  ctx.bezierCurveTo(57, 62, 71, 57, 72, 46);
  ctx.bezierCurveTo(73, 30, 58, 26, 44, 39);
  ctx.closePath();
  paint(p.cream);

  for (const x of [29.5, 58.5]) {
    oval(x, 44, 10.6, 10.8, p.eye, small ? 2.6 : 2.8);
    if (!small) {
      oval(x + 0.7, 46, 7.7, 7.7, p.brass);
    }
    oval(x + 0.7, 44.5, 5.5, 6.7, p.ink);
    oval(x - 1.25, 42, small ? 2.1 : 2.4, small ? 2.1 : 2.4, p.flameCore);
  }
  polygon(p.beak, 1.8, 39, 53, 44, 50, 49, 53, 44, 60);

  // 손잡이와 금속 틀, 작은 아이콘에는 큰 유리 면과 불꽃을 남긴다.
  if (!small) {
    oval(73, 60, 5, 6, p.brass, 2.5);
    oval(73, 60, 2.3, 3.2, p.ink);
    oval(68.5, 59, 4.5, 2.7, p.feather, 2);
  }
  polygon(p.iron, 3.2, 67, 63, 79, 63, 85, 68, 82, 83, 85, 88, 61, 88, 64, 83, 61, 68);
  polygon(p.amber, 0, 64, 69, 82, 69, 79.5, 83, 66.5, 83);
  if (!small) {
    polygon(p.brass, 0, 67.5, 64.5, 78.5, 64.5, 82, 67.5, 64, 67.5);
    polygon(p.brass, 0, 66, 84, 80, 84, 82, 86.5, 64, 86.5);
  }
  ctx.beginPath();
  ctx.moveTo(73, 69);
  ctx.bezierCurveTo(73, 73, 79, 75, 78, 79);
  ctx.bezierCurveTo(77, 84, 68, 84, 68, 79);
  ctx.bezierCurveTo(68, 75, 72, 73, 73, 69);
  ctx.closePath();
  paint(p.flameCore);
  ctx.restore();
}
