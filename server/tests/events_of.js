// 시험용 도우미: waves 파일의 LW.EVENTS에서 엘리트와 보스만 뽑아 JSON으로 찍는다.
// gen-bounds.js와 따로 만든 구현이라, 둘이 같은 결과를 내는지 비교하는 데 쓴다.
//   node server/tests/events_of.js js/data/waves.js [js/config.js]
// waves.js는 LW.WIN_TIME으로 시각을 줄이므로 config 파일을 먼저 실행한다(기본 js/config.js).
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const cfg = process.argv[3] || path.join(__dirname, '..', '..', 'js', 'config.js');
const box = { location: { search: '' }, URLSearchParams: URLSearchParams, navigator: { userAgent: 'node' }, isSecureContext: true };
box.window = box;
vm.createContext(box);
vm.runInContext(fs.readFileSync(cfg, 'utf8'), box);
vm.runInContext(fs.readFileSync(process.argv[2], 'utf8'), box);
const ev = box.LW.EVENTS || [];
console.log(JSON.stringify({
  elites: ev.filter((e) => e.type === 'elite').map((e) => [e.t, e.n || 1]).sort((a, b) => a[0] - b[0]),
  bosses: ev.filter((e) => e.type === 'boss').map((e) => e.t).sort((a, b) => a - b)
}));
