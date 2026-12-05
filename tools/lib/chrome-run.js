// 헤드리스 Chrome으로 ?autotest=... 한 판을 돌려 결과 JSON을 받는 공용 코드(tools/determinism.js가 쓴다).
// balance.js와 같은 방식(정적 서버 + --dump-dom + 가상 시간)이고 balance.js는 건드리지 않는다. Node 기본 모듈만 쓴다.
//
//   const { withServer, runAutotest, acquireLock } = require('./lib/chrome-run');
//
// Chrome 동시 실행 상한: 기본 1개, 최대 5개(2026-12-03, 노트북이 멈춰 재부팅함). 환경 변수 LW_CHROME_JOBS로 올릴 수 있지만 5를 넘으면 5로 줄인다.
// 띄운 Chrome은 프로필 폴더와 표식 플래그(--lw-run-marker=...)로 구분해 끝나거나 실패하면 그 Chrome만 끈다. 다른 Chrome 창은 건드리지 않는다.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn, execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json', '.css': 'text/css' };

const MAX_CHROME = 5;
function chromeJobs() {
  const n = Number(process.env.LW_CHROME_JOBS || 1);
  if (!(n >= 1)) return 1;
  return Math.min(Math.floor(n), MAX_CHROME);
}

// 동시 실행 제한: 대기열 방식의 세마포어. 한 프로세스 안에서 Chrome이 chromeJobs()개를 넘지 않게 한다.
let running = 0;
const waiters = [];
function acquireSlot() {
  return new Promise((resolve) => {
    const go = () => { running++; resolve(); };
    if (running < chromeJobs()) go(); else waiters.push(go);
  });
}
function releaseSlot() {
  running--;
  const next = waiters.shift();
  if (next) next();
}

// 임시 폴더의 잠금: 다른 실행(다른 프로세스)과 겹치지 않게 한다. 폴더 만들기가 원자적이라 잠금으로 쓴다.
function acquireLock(name) {
  const dir = path.join(os.tmpdir(), name + '.lock');
  const pidFile = path.join(dir, 'pid');
  for (let tries = 0; tries < 2; tries++) {
    try {
      fs.mkdirSync(dir);
      fs.writeFileSync(pidFile, String(process.pid));
      return () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* 무시 */ } };
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let owner = 0;
      try { owner = Number(fs.readFileSync(pidFile, 'utf8')); } catch (e2) { /* 무시 */ }
      let alive = false;
      if (owner) { try { process.kill(owner, 0); alive = true; } catch (e3) { alive = e3.code === 'EPERM'; } }
      if (alive) throw new Error('다른 실행이 잠금을 쥐고 있습니다(pid ' + owner + '): ' + dir);
      fs.rmSync(dir, { recursive: true, force: true });     // 죽은 실행이 남긴 잠금
    }
  }
  throw new Error('잠금을 얻지 못했습니다: ' + dir);
}

// 정적 서버(저장소 루트). 포트는 운영체제가 정한다.
function withServer() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const f = path.join(ROOT, p);
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(f).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve({ port: srv.address().port, close: () => srv.close() }));
  });
}

// 표식이 붙은 Chrome만 끈다(Windows는 CommandLine으로 찾고, 그 밖은 프로세스 그룹).
function killMarked(marker, child) {
  if (process.platform === 'win32') {
    try {
      execFileSync('powershell', ['-NoProfile', '-Command',
        `Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*${marker}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`],
      { stdio: 'ignore', timeout: 30000 });
    } catch (e) { /* 무시: 이미 없음 */ }
  } else if (child && child.pid) {
    try { process.kill(child.pid, 'SIGKILL'); } catch (e) { /* 무시 */ }
  }
}

// 비정상 종료(Ctrl-C 등) 때도 이 프로세스가 띄운 Chrome은 남기지 않는다.
const activeMarkers = new Set();
process.on('exit', () => { for (const m of activeMarkers) killMarked(m, null); });
process.on('SIGINT', () => process.exit(130));
process.on('SIGTERM', () => process.exit(143));

function unescapeHtml(t) {
  return t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}

// 헤드리스 Chrome 1개로 한 판을 돌린다. query는 "autotest=90&bot=1&seed=1" 꼴(앞의 ? 없이).
// 돌려주는 값: { json, error, wallSec, consoleLog }  json이 없으면 error와 Chrome 콘솔 줄(오류 위주)을 본다.
async function runAutotest(port, query, opt) {
  const o = Object.assign({ secs: 0, timeoutSec: 0 }, opt || {});
  const m = /(?:^|&)autotest=(\d+)/.exec(query);
  const secs = o.secs || (m ? Number(m[1]) : 60);
  const marker = 'lw-run-' + process.pid + '-' + Date.now() + '-' + Math.floor(Math.random() * 1e6);
  await acquireSlot();
  activeMarkers.add(marker);
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), marker + '-'));
  const t0 = Date.now();
  let child = null;
  try {
    // rounds 판은 시작 시각 때문에 게임 시간이 secs보다 길 수 있어 예산에 여유를 둔다
    const budget = secs * 2000 + 15000 + (o.extraBudgetMs || 0);
    const args = ['--headless=new', '--disable-gpu', `--user-data-dir=${prof}`, '--window-size=412,915',
      `--virtual-time-budget=${budget}`, '--no-first-run', '--no-default-browser-check',
      '--enable-logging=stderr', '--v=0', `--lw-run-marker=${marker}`, '--dump-dom',
      `http://127.0.0.1:${port}/index.html?${query}&nosw=1`];
    const timeoutMs = (o.timeoutSec || secs * 3 + 90) * 1000;
    const out = await new Promise((resolve) => {
      let stdout = '', stderr = '', done = false;
      child = spawn(CHROME, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
      const finish = (error) => { if (done) return; done = true; clearTimeout(timer); resolve({ stdout, stderr, error }); };
      const timer = setTimeout(() => finish('시간 초과(' + Math.round(timeoutMs / 1000) + '초)'), timeoutMs);
      child.stdout.on('data', (d) => { stdout += d; if (stdout.length > 64 * 1024 * 1024) stdout = stdout.slice(-32 * 1024 * 1024); });
      child.stderr.on('data', (d) => { stderr += d; if (stderr.length > 4 * 1024 * 1024) stderr = stderr.slice(-2 * 1024 * 1024); });
      child.on('error', (e) => finish('Chrome 실행 실패: ' + e.message));
      child.on('close', () => finish(''));
    });
    const mm = /<pre id="autotest">([\s\S]*?)<\/pre>/.exec(out.stdout);
    let json = null, error = out.error;
    if (mm) {
      try { json = JSON.parse(unescapeHtml(mm[1])); } catch (e) { error = error || 'JSON 해석 실패: ' + e.message; }
    } else if (!error) error = 'autotest JSON 없음';
    // 콘솔 줄: 모듈 로딩 실패 같은 오류가 여기서만 보인다
    const consoleLog = out.stderr.split(/\r?\n/).filter((l) => /CONSOLE|ERROR|Uncaught|SyntaxError|Failed to load/i.test(l) && !/GPU|gpu|dbus|ptrace|sandbox/i.test(l)).slice(-20);
    return { json, error, wallSec: Math.round((Date.now() - t0) / 1000), consoleLog };
  } finally {
    killMarked(marker, child);
    activeMarkers.delete(marker);
    try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) { /* 무시: 프로필이 아직 잠겨 있을 수 있다 */ }
    releaseSlot();
  }
}

module.exports = { ROOT, MAX_CHROME, chromeJobs, withServer, runAutotest, acquireLock };
