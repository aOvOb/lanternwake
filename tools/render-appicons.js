#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { execFile } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const SHEET = process.env.APPICON_SHEET || path.join(os.tmpdir(), 'lw-appicon-sheet.png');
const ICONS = [
  ['favicon-32.png', 32],
  ['apple-touch-icon-180.png', 180],
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['icon-maskable-512.png', 512, true]
];

// 홈 대표 그림. 크기와 JPEG 품질은 200KB 이하를 목표로 잡는다.
const HERO_SIZE = 768;
const HERO_NAME = 'hero.jpg';
const HERO_QUALITY = 0.85;

// art-preview.html처럼 한 페이지에서 캔버스를 그려 PNG를 DOM으로 돌려준다.
function renderPage(icons, owlImg, HERO_SIZE, HERO_NAME, HERO_QUALITY) {
  function canvas(width, height = width) {
    const element = document.createElement('canvas');
    element.width = width;
    element.height = height;
    return element;
  }

  function output(id, element) {
    const data = document.createElement('pre');
    data.id = id;
    data.textContent = element.toDataURL('image/png').split(',')[1];
    document.body.append(data);
  }

  for (const [name, size, maskable] of icons) {
    const icon = canvas(size);
    drawAppIcon(icon.getContext('2d'), size, { maskable, owlImg });
    output(name, icon);
  }

  const gap = 20;
  const width = icons.reduce((sum, [, size]) => sum + size + gap, gap);
  // 홈 대표 그림(JPEG). 검정 바탕에 가장자리를 지워 홈 배경 위에 screen 으로 얹는다.
  const hero = canvas(HERO_SIZE);
  drawAppIcon(hero.getContext('2d'), HERO_SIZE, { hero: true, owlImg });
  const heroData = document.createElement('pre');
  heroData.id = HERO_NAME;
  heroData.textContent = hero.toDataURL('image/jpeg', HERO_QUALITY).split(',')[1];
  document.body.append(heroData);

  const sheet = canvas(width, 1312);
  const ctx = sheet.getContext('2d');
  ctx.fillStyle = '#223036';
  ctx.fillRect(0, 0, width, sheet.height);

  function preview(x, y, size, options, crop) {
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    if (crop === 'circle') ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    else if (crop === 'rounded') ctx.roundRect(0, 0, size, size, size * 0.22);
    else ctx.rect(0, 0, size, size);
    ctx.clip();
    drawAppIcon(ctx, size, { ...options, owlImg });
    ctx.restore();
  }

  let x = gap;
  for (const [, size, maskable] of icons) {
    preview(x, 580 - size, size, { maskable });
    x += size + gap;
  }

  const panels = [
    ['#f3efe6', 'circle'],
    ['#f3efe6', 'rounded'],
    ['#0b1418', 'circle'],
    ['#0b1418', 'rounded']
  ];
  const panelWidth = (width - gap * 5) / panels.length;
  for (const [index, [color, crop]] of panels.entries()) {
    const left = gap + index * (panelWidth + gap);
    ctx.fillStyle = color;
    ctx.fillRect(left, 600, panelWidth, 140);
    for (const [column, maskable] of [false, true].entries()) {
      preview(left + 14 + column * (panelWidth / 2), 632, 72, { maskable }, crop);
    }
  }

  // 큰 그림 옆에 홈 화면 크기를 놓고, 60px 칸은 6배로 키워 읽히는지 본다.
  preview(gap, 780, 512, {});
  preview(gap + 532, 780, 180, {});
  ctx.fillStyle = '#1c1c1e';
  ctx.fillRect(gap + 532, 980, 180, 114);
  preview(gap + 544, 991, 60, {}, 'rounded');
  preview(gap + 626, 1005, 32, {}, 'rounded');
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(gap + 544, 1110, 60, 60, 13);
  ctx.clip();
  ctx.drawImage(owlImg, gap + 544, 1110, 60, 60);
  ctx.restore();
  ctx.imageSmoothingEnabled = false;
  // 차례로 60px 직접, 192px를 줄인 것, OwL 원본 60px.
  for (const [column, source] of [60, 192, 0].entries()) {
    const tile = canvas(source || 60);
    if (source) drawAppIcon(tile.getContext('2d'), source, { owlImg });
    const home = canvas(60);
    home.getContext('2d').drawImage(source ? tile : owlImg, 0, 0, 60, 60);
    ctx.drawImage(home, gap + 732 + column * 260, 780, 240, 240);
  }
  output('appicon-sheet', sheet);
}

// art-shot.js와 같은 루프백 정적 서버를 쓰고 필요한 세 경로만 제공한다.
async function serve() {
  const art = fs.readFileSync(path.join(__dirname, 'appicon-art.js'));
  const owl = fs.readFileSync(path.join(__dirname, 'appicon-src', 'owl.jpg'));
  const page = `<!doctype html><meta charset="utf-8"><body hidden>
<script src="/appicon-art.js"></script>
<script>
const owl = new Image();
owl.onload = () => (${renderPage.toString()})(${JSON.stringify(ICONS)}, owl, ${HERO_SIZE}, '${HERO_NAME}', ${HERO_QUALITY});
owl.src = '/owl.jpg';
</script>`;
  const server = http.createServer((req, res) => {
    if (req.url === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(page);
    } else if (req.url === '/appicon-art.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
      res.end(art);
    } else if (req.url === '/owl.jpg') {
      res.writeHead(200, { 'Content-Type': 'image/jpeg' });
      res.end(owl);
    } else {
      res.writeHead(404).end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return server;
}

// art-shot.js처럼 격리된 프로필과 dump-dom으로 Chrome을 한 번만 실행한다.
function runChrome(port, profile) {
  const args = [
    '--headless=new', '--disable-gpu', '--no-first-run', '--disable-background-networking',
    `--user-data-dir=${profile}`, '--virtual-time-budget=10000', '--dump-dom',
    `http://127.0.0.1:${port}/`
  ];
  return new Promise((resolve, reject) => {
    let timedOut = false;
    const chrome = execFile(CHROME, args, { maxBuffer: 32 * 1024 * 1024 }, (error, dom, stderr) => {
      clearTimeout(timer);
      if (timedOut) reject(new Error('Chrome 렌더링 시간 초과'));
      else if (error) reject(error);
      else if (!dom.includes('<pre id=')) reject(new Error(stderr + '\n' + dom.slice(0, 600)));
      else resolve(dom);
    });
    const timer = setTimeout(() => {
      timedOut = true;
      if (process.platform === 'win32') {
        execFile('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], (error) => {
          if (error) chrome.kill('SIGKILL');
        });
      } else {
        chrome.kill('SIGKILL');
      }
    }, 120_000);
  });
}

function readPng(outputs, id, width, height = width) {
  const png = Buffer.from(outputs.get(id) || '', 'base64');
  if (png.length < 24 || png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
      png.readUInt32BE(16) !== width || png.readUInt32BE(20) !== height) {
    throw new Error(`PNG 크기 또는 형식 오류: ${id}`);
  }
  return png;
}

async function main() {
  const profile = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'lw-appicon-'));
  let server;
  try {
    server = await serve();
    const dom = await runChrome(server.address().port, profile);
    const outputs = new Map(Array.from(
      dom.matchAll(/<pre id="([^"]+)">([\w+/=]+)<\/pre>/g),
      ([, name, data]) => [name, data]
    ));
    const icons = ICONS.map(([name, size]) => [name, readPng(outputs, name, size)]);
    const heroJpg = Buffer.from(outputs.get(HERO_NAME) || '', 'base64');
    if (heroJpg.length < 4 || heroJpg.subarray(0, 3).toString('hex') !== 'ffd8ff') throw new Error('JPEG 형식 오류: ' + HERO_NAME);
    const sheetWidth = ICONS.reduce((sum, [, size]) => sum + size + 20, 20);
    const sheet = readPng(outputs, 'appicon-sheet', sheetWidth, 1312);
    await fs.promises.mkdir(path.dirname(SHEET), { recursive: true });
    await fs.promises.writeFile(SHEET, sheet);
    for (const [name, png] of icons) {
      await fs.promises.writeFile(path.join(ROOT, 'icons', name), png);
      console.log(`icons/${name}`);
    }
    await fs.promises.mkdir(path.join(ROOT, 'img'), { recursive: true });
    await fs.promises.writeFile(path.join(ROOT, 'img', HERO_NAME), heroJpg);
    console.log('img/' + HERO_NAME + ' (' + heroJpg.length + ' bytes)');
    console.log(SHEET);
  } finally {
    if (server) server.close();
    await fs.promises.rm(profile, { recursive: true, force: true, maxRetries: 10 });
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
