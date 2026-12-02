// 시험용: 15분 판 설계(DESIGN.md 5.4) 당시의 config 값. waves-design.js, bounds-design.json과 짝이다.
// 실제 js/config.js는 1.1.0부터 10분(600초)이라, gen-bounds 고정본 시험은 이 파일을 --config로 넘긴다.
window.LW = window.LW || {};
LW.VERSION = '1.0.0';
LW.WIN_TIME = 900;
LW.params = {};   // js/util.js가 읽는 주소 매개변수(시험에서는 비움)
