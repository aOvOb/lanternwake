#!/usr/bin/env node
// Chrome 없이 도는 검사를 한 번에 돌린다(REFACTOR-ESM.md 4.1). 모든 커밋에서 통과해야 한다.
//
//   node tools/check.js
//
// 순서: eslint, test-account, test-meta, test-daily, test-relics, test-relics-client, test-maps, art-check, gen-bounds(unchanged 확인), python unittest, test-codex(파일이 있을 때만).
// 하나라도 실패하면 그 출력의 끝부분을 보이고 종료 코드 1이다. 끝까지 다 돌린다.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const PYTHON = process.env.PYTHON || 'python';

function run(cmd, args, opt) {
  const r = spawnSync(cmd, args, Object.assign({ cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8' }) }, opt || {}));
  return { code: r.status === null ? 1 : r.status, out: (r.stdout || '') + (r.stderr || ''), error: r.error };
}

const steps = [];

// eslint: 오류가 있으면 실패, 경고는 허용
steps.push({
  name: 'eslint',
  run() {
    const bin = path.join(ROOT, 'node_modules', 'eslint', 'bin', 'eslint.js');
    if (!fs.existsSync(bin)) return { code: 1, out: 'eslint가 없다. npm install을 먼저 한다.' };
    return run(process.execPath, [bin, 'js']);
  },
  note(r) { const m = /(\d+) warnings?/.exec(r.out); return m ? '경고 ' + m[1] + '개' : ''; }
});

for (const t of ['test-account.js', 'test-meta.js', 'test-daily.js', 'test-relics.js', 'test-relics-client.js', 'test-maps.js', 'art-check.js']) {
  steps.push({ name: t.replace(/\.js$/, ''), run: () => run(process.execPath, [path.join('tools', t)]) });
}

// gen-bounds: 임시 복사본에 다시 만들어 보고 "unchanged"인지 본다(server/bounds.json을 건드리지 않는다)
steps.push({
  name: 'gen-bounds unchanged',
  run() {
    const src = path.join(ROOT, 'server', 'bounds.json');
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lw-check-'));
    const tmp = path.join(tmpDir, 'bounds.json');
    try {
      fs.copyFileSync(src, tmp);
      const r = run(process.execPath, [path.join('tools', 'gen-bounds.js'), '--out', tmp]);
      if (r.code === 0 && !/^unchanged /.test(r.out.trim())) return { code: 1, out: 'server/bounds.json이 게임 데이터와 다르다(node tools/gen-bounds.js로 다시 만든다).\n' + r.out };
      return r;
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }
});

steps.push({ name: 'python unittest', run: () => run(PYTHON, ['-m', 'unittest', 'discover', '-s', 'server/tests']) });

// test-codex는 아직 없는 브랜치도 있으므로 파일이 있을 때만 돌린다
if (fs.existsSync(path.join(ROOT, 'tools', 'test-codex.js'))) {
  steps.push({ name: 'test-codex', run: () => run(process.execPath, [path.join('tools', 'test-codex.js')]) });
}

let failed = 0;
for (const s of steps) {
  const t0 = Date.now();
  const r = s.run();
  const sec = ((Date.now() - t0) / 1000).toFixed(1);
  if (r.code === 0) {
    const note = s.note ? s.note(r) : '';
    console.log('통과 ' + s.name + ' (' + sec + '초)' + (note ? ' ' + note : ''));
  } else {
    failed++;
    console.log('실패 ' + s.name + ' (' + sec + '초, 종료 코드 ' + r.code + ')');
    const lines = r.out.split(/\r?\n/);
    console.log(lines.slice(-30).map((l) => '  ' + l).join('\n'));
  }
}
console.log(failed ? '\ncheck 실패 ' + failed + '개' : '\ncheck 통과 ' + steps.length + '개');
process.exit(failed ? 1 : 0);
