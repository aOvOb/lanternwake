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

// art-preview.html처럼 한 페이지에서 캔버스를 그려 PNG를 DOM으로 돌려준다.
function renderPage(icons) {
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

  const images = icons.map(([name, size, maskable]) => {
    const image = canvas(size);
    drawAppIcon(image.getContext('2d'), size, { maskable });
    output(name, image);
    return image;
  });

  const gap = 20;
  const width = images.reduce((sum, image) => sum + image.width + gap, gap);
  const sheet = canvas(width, 870);
  const ctx = sheet.getContext('2d');
  ctx.fillStyle = '#223036';
  ctx.fillRect(0, 0, width, sheet.height);
  ctx.font = '16px sans-serif';
  ctx.fillStyle = '#fff6d0';
  ctx.fillText('Lanternwake / PNGs at actual size', gap, 28);

  let x = gap;
  for (const [index, image] of images.entries()) {
    ctx.fillText(index === 0 ? '32 px' : icons[index][0], x, 57);
    ctx.drawImage(image, x, 580 - image.height);
    x += image.width + gap;
  }

  const panels = [
    ['Circle / light', '#f3efe6', true],
    ['Rounded square / light', '#f3efe6', false],
    ['Circle / dark', '#0b1418', true],
    ['Rounded square / dark', '#0b1418', false]
  ];
  const panelWidth = (width - gap * 5) / panels.length;
  for (const [index, [label, color, circle]] of panels.entries()) {
    const left = gap + index * (panelWidth + gap);
    ctx.fillStyle = color;
    ctx.fillRect(left, 600, panelWidth, 140);
    const ink = index < 2 ? '#141019' : '#fff6d0';
    ctx.fillStyle = ink;
    ctx.fillText(label, left + 14, 625);
    for (const [column, image] of [images[3], images[4]].entries()) {
      const previewX = left + 14 + column * (panelWidth / 2);
      const y = 638;
      const size = 72;
      ctx.save();
      ctx.beginPath();
      if (circle) ctx.arc(previewX + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
      else ctx.roundRect(previewX, y, size, size, 16);
      ctx.clip();
      ctx.drawImage(image, previewX, y, size, size);
      ctx.restore();
      ctx.fillText(column ? 'Maskable' : 'Regular', previewX, 730);
    }
  }
  ctx.fillStyle = '#1c1c1e';
  ctx.fillRect(gap, 760, width - gap * 2, 90);
  const preview = canvas(60);
  drawAppIcon(preview.getContext('2d'), 60);
  const left = gap + 14;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(left, 775, 60, 60, 13);
  ctx.clip();
  ctx.drawImage(preview, left, 775);
  ctx.restore();
  ctx.beginPath();
  ctx.roundRect(left + 74, 775, 60, 60, 13);
  ctx.fillStyle = '#9e1f27';
  ctx.fill();
  ctx.fillStyle = '#fff6d0';
  ctx.fillText('Home screen / 60 px', left + 154, 811);
  output('appicon-sheet', sheet);
}

// art-shot.js와 같은 루프백 정적 서버를 쓰고 필요한 두 경로만 제공한다.
async function serve() {
  const art = fs.readFileSync(path.join(__dirname, 'appicon-art.js'));
  const page = `<!doctype html><meta charset="utf-8"><body hidden>
<script src="/appicon-art.js"></script>
<script>(${renderPage.toString()})(${JSON.stringify(ICONS)});</script>`;
  const server = http.createServer((req, res) => {
    if (req.url === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(page);
    } else if (req.url === '/appicon-art.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
      res.end(art);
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
    const sheetWidth = ICONS.reduce((sum, [, size]) => sum + size + 20, 20);
    const sheet = readPng(outputs, 'appicon-sheet', sheetWidth, 870);
    await fs.promises.mkdir(path.dirname(SHEET), { recursive: true });
    await fs.promises.writeFile(SHEET, sheet);
    for (const [name, png] of icons) {
      await fs.promises.writeFile(path.join(ROOT, 'icons', name), png);
      console.log(`icons/${name}`);
    }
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
