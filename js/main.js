// 초기화와 시작
(function () {
  LW.platform.resize();
  // 도감은 계정 기록이 들어오기 전에 읽는다(로그인 뒤에는 codex.retroAgain이 소급 해제를 다시 돌린다). 자동 검사는 &codex=1 등 codexUi일 때만 켠다.
  if (!LW.autotest.active || LW.params.codexUi) LW.codex.init();
  LW.account.init();
  LW.game.run();
})();
