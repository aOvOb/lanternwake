#!/usr/bin/env node
// 그림 시트 PNG와 검사 보고 JSON 만들기(DESIGN-ART-CHARS.md A.2).
//
//   node tools/art-shot.js <icons|chars|enemies|fx> <출력.png>
//
// tools/balance.js 와 같은 방식으로 정적 서버와 헤드리스 Chrome을 띄워 tools/art-preview.html 이 쓴
// <pre id="art-report">(JSON)와 <pre id="art-png">(base64 PNG)를 꺼내 저장한다.
// 보고 JSON은 출력 PNG 경로의 확장자를 .json 으로 바꾼 파일에 쓴다. 그림이 비어 있어도 둘 다 만든다.
// 종료 코드: 파일을 만들면 0, 도구 자체가 실패하면 1(그림의 경계, 채움 실패는 보고 JSON의 failures 로 본다).
// Chrome 경로는 환경 변수 CHROME으로 바꿀 수 있다. Node 기본 모듈만 쓴다.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { execFile } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const SHEETS = ['icons', 'chars', 'enemies', 'fx'];

// 정적 서버(balance.js 와 같은 방식). 빈 포트를 골라 띄운다.
function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const f = path.join(ROOT, p);
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(f).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

function unescapeHtml(s) {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}

function runChrome(port, sheet) {
  return new Promise((resolve) => {
    const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'lw-art-'));
    const url = `http://127.0.0.1:${port}/tools/art-preview.html?sheet=${sheet}`;
    const args = ['--headless=new', '--disable-gpu', `--user-data-dir=${prof}`, '--window-size=1280,900',
      '--virtual-time-budget=10000', '--dump-dom', url];
    execFile(CHROME, args, { maxBuffer: 256 * 1024 * 1024, timeout: 120 * 1000 }, (err, stdout) => {
      try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) { /* 무시 */ }
      resolve({ err: err ? String(err.message).slice(0, 200) : '', dom: stdout || '' });
    });
  });
}

async function main() {
  const sheet = process.argv[2], out = process.argv[3];
  if (SHEETS.indexOf(sheet) < 0 || !out) throw new Error('사용법: node tools/art-shot.js <icons|chars|enemies|fx> <출력.png>');
  const srv = await serve();
  const r = await runChrome(srv.address().port, sheet);
  srv.close();

  const rep = /<pre id="art-report">([\s\S]*?)<\/pre>/.exec(r.dom);
  const png = /<pre id="art-png">([\s\S]*?)<\/pre>/.exec(r.dom);
  if (!rep || !png || !png[1].trim()) throw new Error('미리보기 결과를 얻지 못했다' + (r.err ? ': ' + r.err : ''));
  const report = JSON.parse(unescapeHtml(rep[1]));
  const pngPath = path.resolve(out);
  const jsonPath = pngPath.replace(/\.png$/i, '') + '.json';
  fs.mkdirSync(path.dirname(pngPath), { recursive: true });
  fs.writeFileSync(pngPath, Buffer.from(unescapeHtml(png[1]).trim(), 'base64'));
  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 1));
  console.log('PNG: ' + pngPath);
  console.log('JSON: ' + jsonPath);
  console.log(`${sheet}: 항목 ${report.items.length}개, 누락 id ${report.missing.length}개, 실패 항목 ${report.failures}개`);
  const bad = report.items.filter((x) => x.fail.length && !x.missing);
  for (const b of bad) console.log('  실패 ' + b.label + ': ' + b.fail.join(', '));
}

main().catch((e) => { console.error(e.message); process.exit(1); });
