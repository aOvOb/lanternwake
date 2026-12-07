// LW 네임스페이스 생성. 이 파일에서만 window.LW를 만든다.
window.LW = window.LW || {};
(function () {
  const q = new URLSearchParams(location.search);

  LW.VERSION = '1.7.0';
  LW.DT = 1 / 60;
  LW.MAX_STEPS = 4;
  LW.WIN_TIME = 600;

  // 주소 매개변수
  LW.params = {
    debug: q.get('debug') === '1',
    stress: q.get('stress') === '1',
    nosw: q.get('nosw') === '1',
    // bench=초: 실시간 성능 측정(헤드리스 가상 시간에서는 performance.now가 멈춘다).
    // 자동 검사 장치를 쓰되 rAF로 돌리고, 따로 지정하지 않으면 후반 구간(start=WIN_TIME * 13 / 15) 무적 전체 빌드로 시작한다.
    // burn=ms는 프레임마다 그만큼 바쁜 루프를 돌려 부하를 주고, ql=0|1|2는 화질 단계를 고정한다(측정 전용).
    bench: Math.max(0, Number(q.get('bench')) || 0),
    burn: Math.max(0, Number(q.get('burn')) || 0),
    // nofx=이름,이름: 이펙트 층을 꺼서 층별 비용을 잰다(측정 전용, 기본은 모두 켜짐). 이름은 render.js의 NOFX 표 참고
    nofx: q.get('nofx') || '',
    // qf=0|1|2: ql과 함께 쓰면 이펙트 단계만 따로 고정한다(측정 전용, 해상도와 이펙트 비용을 갈라 보려는 용도)
    qf: q.get('qf') === null ? -1 : Math.max(0, Math.min(2, Math.floor(Number(q.get('qf')) || 0))),
    ql: q.get('ql') === null ? -1 : Math.max(0, Math.min(2, Math.floor(Number(q.get('ql')) || 0))),
    autotest: Math.max(0, Number(q.get('autotest')) || Number(q.get('bench')) || 0),
    // 자동 검사 보조 옵션: god=1 무적, build=all|alt 시작 빌드, start=초 시간 건너뛰기, snap=게임 초 목록
    god: q.get('god') === '1' || Number(q.get('bench')) > 0,
    elite: q.get('elite') === '1',
    candle: q.get('candle') === '1',
    snapChest: q.get('snapchest') === '1',
    // 자동 검사: rounds=N 연속 N판(사망 후 다시 하기), dieAt=초 각 판을 그 시각에 강제로 사망시킴,
    // snapstate=TITLE|RESULT|PAUSED|SETTINGS 그 화면에서 스냅샷
    rounds: Math.max(0, Math.floor(Number(q.get('rounds')) || 0)),
    crowd: q.get('crowd') === '1',
    killLast: q.get('killlast') === '1',
    dieAt: Math.max(0, Number(q.get('dieat')) || 0),
    snapState: q.get('snapstate') || '',
    build: q.get('build') || (Number(q.get('bench')) > 0 ? 'all' : ''),
    start: Math.max(0, q.get('start') === null && Number(q.get('bench')) > 0 ? Math.round(LW.WIN_TIME * 13 / 15) : Number(q.get('start')) || 0),
    snap: (q.get('snap') || '').split(',').map(Number).filter(function (v) { return v > 0; }),
    // 계정: noacct=1 계정 기능 끄기. 자동 검사는 기본으로 끄고 acct=1이면 켠다. devlogin=이름은 개발 서버의 가짜 로그인(자동 검사용),
    // rt=1은 자동 검사를 실제 시간(rAF)으로 돌리고(서버의 경과 시간 검사 때문), sink=1은 결과를 /__sink/ 로 보낸다(tools/devserver.py --sink),
    // flow=acct는 판이 끝난 뒤 ACCOUNT, RANKING 화면을 거쳐 스냅샷을 남긴다
    noacct: q.get('noacct') === '1',
    acct: q.get('acct') === '1',
    devLogin: q.get('devlogin') || '',
    rt: q.get('rt') === '1',
    sink: q.get('sink') === '1',
    flow: q.get('flow') || '',
    // guestrec=1은 자동 검사 시작 전에 게스트 기록(최고 시간 120초 등)과 소리 꺼짐 설정을 저장소에 심는다(가져오기와 설정 동기화 검사용)
    guestRec: q.get('guestrec') === '1',
    // 밸런스 점검: bot=1 휴리스틱 봇, bot=naive 불씨 화살만 유지하는 무강화 봇, seed=N 난수 시드(자동 검사에서만, 기본 12345)
    bot: q.get('bot') === '1' ? '1' : (q.get('bot') === 'naive' ? 'naive' : ''),
    seed: Math.floor(Number(q.get('seed'))) || 12345,
    // daily=변형자 id: 자동 검사에서 서버 없이 그 변형자와 seed로 오늘의 도전 판을 연다(DESIGN-132-BOARDS.md 3.4, cheat로 센다)
    daily: q.get('daily') || '',
    // dailyfake=변형자 id[,in][,me][,캐릭터 id]: 자동 검사에서 서버 없이 오늘의 도전 정보를 심는다(홈 카드, 도전 화면, 오늘 순위 스냅샷용).
    // in은 로그인한 것처럼, me는 오늘 내 기록이 있는 것처럼 보이게 한다. acct=1이 함께 있어야 계정 기능이 켜진다. cheat로 세지 않는다(화면 확인 전용).
    dailyFake: q.get('dailyfake') || '',
    // dailyrun=1: 자동 검사의 판을 서버가 정한 오늘의 도전으로 연다(표 요청 포함, devlogin과 함께, cheat 아님. 종단 검사용)
    dailyRun: q.get('dailyrun') === '1',
    // char=id: 시작 캐릭터를 강제한다(자동 검사에서만 듣고 해금을 건너뛴다)
    char: q.get('char') || '',
    // meta=mid|max|max-up|max-tree: 자동 검사에서 성장 프리셋을 주입한다(저장소를 읽거나 쓰지 않는다). 없으면 성장 0
    meta: q.get('meta') || '',
    // relics=id,id: 자동 검사에서 그 유물을 낀 판으로 연다(최대 2개, 저장소와 가진 목록을 읽지 않는다). 순위 제외 판이라 cheat로 세지 않는다(DESIGN-160-RELICS.md 6.1)
    relics: q.get('relics') || '',
    // noskill=1: 특수 스킬을 끈다(버튼도 없다, 밸런스 비교용). skillforce=1: 자동 검사에서 스킬이 준비되면 조건 없이 바로 쓴다(검사용)
    noskill: q.get('noskill') === '1',
    skillForce: q.get('skillforce') === '1',
    // skillside=left, skillauto=1: 자동 검사에서 설정(스킬 버튼 위치, 스킬 자동 사용)을 심는다(autotest.js가 저장소에 쓴다)
    skillSide: q.get('skillside') === 'left' ? 'left' : '',
    skillAuto: q.get('skillauto') === '1',
    // shake=0, reducefx=1: 자동 검사에서 설정(화면 흔들림 끔, 강한 효과 줄이기 켬)을 심는다(autotest.js가 저장소에 쓴다)
    shakeOff: q.get('shake') === '0',
    reduceFx: q.get('reducefx') === '1',
    // map=맵 id: 자동 검사에서 그 맵으로 판을 연다(해금을 건너뛴다, DESIGN-170-MAPS.md 9장). 모르는 값이면 기본 맵. cheat로 세지 않는다(그믐 숲 판은 서버가 순위에서 뺀다)
    map: q.get('map') || '',
    // 등불 규칙(DESIGN-130-LANTERN.md 5장): nolantern=1 새 규칙 끔(1.2.7과 같은 결과), brazier=1 8초마다 가까이 꺼진 봉화, thief=1 5초마다 심지 도둑 1마리(자동 검사용)
    noLantern: q.get('nolantern') === '1',
    brazier: q.get('brazier') === '1',
    thief: q.get('thief') === '1',
    // firepct=0.3: 자동 검사에서 불(HP)을 그 비율로 고정한다(어둠 덮개 스냅샷용, god=1과 함께 쓴다)
    firePct: Math.max(0, Math.min(1, Number(q.get('firepct')) || 0)),
    // diff=easy|hard|hell: 자동 검사에서 난이도를 강제한다(없으면 설정값). 순위에는 중간 난이도 판만 오른다
    diff: ['easy', 'hard', 'hell'].indexOf(q.get('diff')) >= 0 ? q.get('diff') : '',
    // codex=1: 자동 검사에서 도감 기록을 켠다(없으면 도감을 읽지도 쓰지도 않아 결과가 예전과 같다). 결과 JSON에 codex 항목이 생긴다.
    codex: q.get('codex') === '1',
    // codexUi: 자동 검사에서 도감 화면을 읽고 그린다(codex=1, codexall=1, snapstate=CODEX, codextab, codexpause). 기록하지는 않는다. 기본 검사는 도감 저장소를 건드리지 않는다.
    codexUi: q.get('codex') === '1' || q.get('codexall') === '1' || q.get('snapstate') === 'CODEX' || q.get('codextab') !== null || q.get('codexpause') === '1',
    // codexall=1: 자동 검사 시작 전에 도감 저장소에 모든 항목이 열린 값과, 등불지기 4명이 열리는 기록을 심는다(화면 확인용)
    codexAll: q.get('codexall') === '1',
    // codexfresh=1: codexall과 함께 쓰면 본 항목이 없는 상태로 심는다(새 칩과 점 확인용)
    codexFresh: q.get('codexfresh') === '1',
    // snaptoast=1: codex=1과 함께 쓰면 도감 알림이 그려질 때마다 스냅샷(toast1, toast2, ...)을 찍는다
    snapToast: q.get('snaptoast') === '1'
  };

  // 자동 검사 중인지(?autotest=초 또는 ?bench=초). 이 판단은 여기서 한 번만 하고 다른 파일은 이 값을 읽는다.
  LW.AUTOTEST = LW.params.autotest > 0;

  // 시험용 매개변수가 하나라도 켜지면 cheat: 그 판은 순위에 올리지 않는다(account.onRunEnd).
  // 개발용 로그인(devlogin)을 쓰는 자동 검사는 예외로 제출한다.
  const params = LW.params;
  params.cheat = !!(params.god || params.stress || params.debug || params.start > 0 || params.build || params.elite || params.candle || params.crowd || params.killLast || params.bench > 0 || params.burn > 0 || params.skillForce || params.noLantern || params.daily || params.brazier || params.thief || params.firePct > 0);

  // 난이도 배율(판 시작 때 run.diff로 고정). normal은 모든 배율이 1이라 계산을 건너뛴다(결과가 예전과 같다).
  // hp: 적 체력, dmg: 적이 주는 피해(접촉, 적 탄, 보스 패턴, 도둑), spd: 적 이동 속도. 적 수, 생성 주기, 경험치, 보상은 바꾸지 않는다.
  LW.DIFFICULTY = {
    order: ['easy', 'normal', 'hard', 'hell'],
    names: { easy: '쉬움', normal: '중간', hard: '어려움', hell: '지옥' },
    easy: { hp: 0.7, dmg: 0.6, spd: 1 },
    normal: { hp: 1, dmg: 1, spd: 1 },
    hard: { hp: 1.3, dmg: 1.3, spd: 1 },
    hell: { hp: 1.7, dmg: 1.7, spd: 1.1 }
  };

  // 계정 API(같은 출처). 게스트로 바로 플레이하고 서버가 없으면 계정 기능만 "오프라인"이 된다.
  LW.API = './api/';
  LW.ACCOUNT = isSecureContext && !LW.params.noacct && (!LW.AUTOTEST || LW.params.acct);
  LW.TICKET_POOL = 5;
  LW.QUEUE_MAX = 50;

  // 화면: 짧은 변 450 단위, 긴 변 최대 1050 단위
  LW.SHORT = 450;
  LW.MAX_LONG = 1050;

  // 풀 용량
  LW.POOL = {
    enemies: 360, projectiles: 500, enemyBullets: 150, areas: 120,
    gems: 250, pickups: 20, particles: 200, glowParts: 240, rings: 24, dmgNums: 40
  };
  LW.ENEMY_CAP = 300;
  LW.BOSS_RESERVE = 4;      // 풀 끝 몇 칸은 보스 전용(보스가 아닌 스폰은 풀 크기에서 이만큼 뺀 곳까지만)
  LW.SUMMON_CAP = 24;       // 밤나방 여왕이 소환한 나방의 동시 수 상한
  LW.MAX_ENEMY_R = 40;

  // 그리드
  LW.CELL = 64;
  LW.GRID_MARGIN = 256;
  LW.GRID_MAX = 32;

  // 화질 단계(해상도와 데미지 숫자). 이펙트 한도는 아래 LW.FXQ가 따로 정한다.
  LW.QUALITY = [
    { name: 'HIGH', dpr: 3, dmgNums: 40 },
    { name: 'MID', dpr: 2, dmgNums: 20 },
    { name: 'LOW', dpr: 1, dmgNums: 0 }
  ];
  // 이펙트 단계 fxLevel(DESIGN-110-TIME-FX.md F.2). 해상도 단계와 따로 내려간다.
  // parts, glow: 일반, 가산 파티클 동시 수. spawn: 프레임당 새 파티클. rings: 충격파 고리 동시 수.
  // sparks: 스텝당 명중 불똥. trail: 투사체 잔상 겹. bloom: 투사체 밑 빛 번짐(2 전부, 1 진화 무기만, 0 없음).
  // area: 프레임당 가산 면적 예산(화면 넓이의 배수, DPR 1 기준이고 render.js가 DPR로 나눈다). count: 프리셋 개수 배율.
  LW.FXQ = [
    { name: 'HIGH', parts: 200, glow: 240, spawn: 60, rings: 24, sparks: 10, trail: 2, bloom: 2, area: 0.8, count: 1 },
    { name: 'MID', parts: 110, glow: 130, spawn: 30, rings: 12, sparks: 5, trail: 1, bloom: 1, area: 0.6, count: 0.6 },
    { name: 'LOW', parts: 36, glow: 28, spawn: 8, rings: 4, sparks: 0, trail: 0, bloom: 0, area: 0.15, count: 0.3 }
  ];

  // 조이스틱(CSS px)
  LW.JOY = { R: 56, dead: 8, knob: 22 };

  LW.INVULN = 0.4;
  LW.CHAR_DRAW_SCALE = 1.25;    // 플레이어 그림만 이만큼 키워 그린다(판정 반경 12는 그대로)
  LW.OVERLAY_LOCK = 0.4;
  LW.KB_SCALE = 30;
  LW.WEAPON_SLOTS = 6;
  LW.SKILL_SLOT = LW.WEAPON_SLOTS;    // 스킬 피해는 run.dmgBySlot 의 마지막 칸(무기 칸 뒤)에 모은다
  LW.PASSIVE_SLOTS = 6;
  // 밸런스와 규칙 수치. 코드 안에 숫자를 직접 쓰지 않고 이름으로 부른다.
  LW.POLICY = {
    OIL_DROP_CHANCE: 0.003,     // 기름: 일반 적 처치 때 떨어질 확률
    SPORE_BLAST: { r: 55, dmg: 14, warn: 0.6 },   // 부푼 포자: 처치되면 warn초 예고 뒤 반경 r 폭발(플레이어 피해 dmg)
    COOLDOWN_FLOOR: 0.4,        // 쿨다운 배율의 하한(아무리 줄여도 무기 쿨다운은 기본의 40% 아래로 내려가지 않는다)
    KILL_BURST_PIECES: [6, 4, 2],   // 처치 때 튀는 조각 수, 화질 단계(HIGH, MID, LOW) 순
    MIN_DIR_LEN: 0.01           // 방향 벡터 길이가 이보다 짧으면 정규화하지 않는다(0으로 나누기를 피한다)
  };
  // 게임 상태 이름(run.state, LW.game.state). 값은 문자열 그대로라 저장 데이터와 자동 검사 출력에 영향이 없다.
  LW.STATE = Object.freeze({
    TITLE: 'TITLE', PLAYING: 'PLAYING', PAUSED: 'PAUSED', LEVELUP: 'LEVELUP', CHEST: 'CHEST', RESULT: 'RESULT',
    SELECT: 'SELECT', SETTINGS: 'SETTINGS', ACCOUNT: 'ACCOUNT', RANKING: 'RANKING', GROWTH: 'GROWTH', CODEX: 'CODEX', DAILY: 'DAILY'
  });
  // 화면 위에 덮이는 메뉴와 결과 화면. 이 상태로 들어가면 눌려 있던 입력을 놓는다(game.js setState).
  LW.OVERLAY_STATES = Object.freeze({
    PAUSED: true, RESULT: true, TITLE: true, SETTINGS: true, ACCOUNT: true, RANKING: true, DAILY: true, SELECT: true, GROWTH: true, CODEX: true
  });
  LW.FONT = '"Pretendard","Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif';

  // 질의 결과 공용 버퍼
  LW.qbuf = new Int32Array(512);
})();
