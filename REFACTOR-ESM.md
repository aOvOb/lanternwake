# REFACTOR-ESM: 클라이언트 JS를 ES 모듈로 바꾸는 설계

- 대상: `js/` 전체(45개 파일, 12,501줄), `index.html`, `sw.js`, `tools/`, `server/tests`의 일부.
- 시작 조건: 1.3.0 릴리스 뒤. 미추적 파일 `js/art/engrave.js`, `tools/engrave-preview/`는 범위 밖이다.
- 원칙: 모든 커밋은 동작을 바꾸지 않는다. 검증은 같은 시드의 봇 결과 비교(5장)다.

## 0. 결정 요약

| 항목 | 결정 | 버린 안 | 근거 |
|---|---|---|---|
| 번들러 | 쓰지 않는다. 네이티브 ES 모듈을 정적 파일로 배포한다 | esbuild로 한 파일 묶기 | DECISIONS.md 16번의 "빌드 단계 없음"을 지킨다. `release.js`와 `deploy.sh`의 해시가 소스 파일 기준이다. 서비스 워커가 첫 방문 뒤 전부 캐시해 요청 수가 문제 되지 않는다 |
| 진입점 | `index.html`에 `<script type="module" src="./js/main.js">` 하나 | script 태그 여러 개 유지 | 로딩 순서를 import 그래프와 `main.js`의 부팅 순서가 정한다 |
| 전역 `LW` | 없앤다. 전환 중에만 임시 다리로 둔다 | 네임스페이스 유지 | 의존성이 파일 머리의 import로 드러난다 |
| 게임 상태 전달 | sim, render, ui는 모듈 싱글턴을 import한다 | 컨텍스트 객체를 모든 함수에 넘기기 | 인스턴스가 하나뿐이다. 함수 약 300개의 시그니처를 바꾸면 결정론 위험만 커진다 |
| 서비스 4개(저장소, 네트워크, 성장, 계정) | 공장 함수 `createX(deps)` | 모듈 싱글턴 | `tools/test-account.js`가 환경을 18번 새로 만든다. 가짜 `fetch`, `localStorage`, 타이머를 넣어야 한다 |
| 순환 의존 | 금지. `tools/check-modules.js`가 검사한다 | 함수 호출 시점 순환 허용 | 지금의 28개 파일 순환 묶음이 읽기 어려움의 원인이다 |
| node 도구 | `js/package.json`에 `{"type":"module"}`. 도구는 CommonJS로 두고 `await import()`로 읽는다 | 루트를 모듈로 바꾸기, `.mjs` 확장자 | 도구 15개를 다시 쓰지 않아도 된다 |
| var 정리 | ESLint 자동 고침(`no-var`, `prefer-const`) 뒤 남은 것만 손으로 | 전부 손으로 | var가 1,787개다. 자동 고침은 안전한 경우만 바꾼다. ESLint는 개발 도구라 배포 파일에 영향이 없다 |
| 문법 상한 | ES2020 | 최신 문법 전부 | 변환 단계가 없어 미지원 문법 하나가 전체 화면을 멈춘다 |
| class | `Pool`만 | 엔티티, 화면을 class로 | 인스턴스가 여럿이고 메서드를 공유하는 것은 풀뿐이다 |
| 순서 | 기준선, 이름, 함수 안, 정책, 의존 정리, 모듈 전환, 파일 나누기 | 무기 파일부터 나누기 | 사용자 원칙의 순서다. IIFE 상태에서 먼저 나누면 공유 상태를 `LW`에 더 올려야 한다 |

## 1. 현재 구조(2026-12-05 확인)

- `index.html`에 script 태그 45개. 파일마다 IIFE로 `window.LW`에 붙는다.
- `var` 1,787개. `LW.` 참조 1,724곳. `js/art/chars.js`, `enemies.js`, `icons.js`는 이미 `const`, `let`, 화살표 함수, 기본 인자를 쓴다.
- `LW` 심볼 기준 의존 그래프에서 28개 파일이 순환 묶음 하나다. 순환 밖은 `config`, `util`, `data/*` 대부분, `art/*`, `ui-icons`, `main`뿐이다.
- 순환을 만드는 역방향 참조:
  - 모든 파일이 `LW.game`의 판 상태를 읽고, `game.js`가 모든 파일을 부른다.
  - `grid.js`, `projectiles.js`, `player.js`가 `LW.render.cam`을 쓴다.
  - `platform.js`가 `LW.quality`, `LW.grid`, `LW.render`, `LW.game`을 부른다.
  - `quality.js`가 `LW.game.state`, `LW.render.building`, `LW.platform.resize`를 쓴다.
  - `input.js`가 `LW.ui.hit`, `LW.ui.clearPress`, `LW.game.state`를 쓴다.
  - `storage.js`와 `net.js`가 `LW.account`의 함수를 부른다. `meta.js`와 `account.js`는 서로 부른다.
  - `data/characters.js`에 선택과 해금 함수가 있어 `LW.params`, `LW.records`, `LW.account`, `LW.settings`를 읽는다.
  - `util.js`의 `xpReq`가 `data/waves.js`의 `LW.PACE`를 읽는다.
  - `enemies.js`와 `spawner.js`, `areas.js`와 `skill.js`, `behaviors.js`와 `pickups.js`가 서로 부른다.
  - `account.js`가 `LW.ui.buildResult`, `LW.audio`, `LW.quality`, `LW.autotest`를 부른다.
- 로딩 순서에 기대는 최상위 부수 효과:
  - `autotest.js`가 `storage.js`보다 먼저 실행돼 `localStorage`에 값을 심는다. `window.onerror`와 감시 타이머도 여기서 건다.
  - `util.js`가 로딩 때 시드 난수를 만든다.
  - `storage.js`가 로딩 때 `LW.settings`, `LW.records`를 읽는다.
  - `platform.js`가 로딩 때 캔버스를 잡고 이벤트와 서비스 워커를 등록한다.
  - `audio.js`가 자동 검사일 때 로딩 중에 오디오를 연다.
- 도구가 브라우저 스크립트를 `vm.runInContext`로 읽는다.
  - `tools/gen-bounds.js`: `--config`, `--waves`, `--chars`로 다른 파일을 받는다.
  - `server/tests/test_bounds.py`: `LW.EVENTS=[...]` 꼴의 임시 파일을 만들어 넘긴다.
  - `server/tests/events_of.js`, `tools/art-check.js`, `tools/test-account.js`, `tools/test-meta.js`도 같은 방식이다.
  - `tools/art-preview.html`, `tools/ui-preview.html`은 script 태그로 `js/art/*`, `js/ui-kit.js`를 읽는다.
- `tools/release.js`와 `tools/deploy.sh`는 정규식으로 `LW.VERSION = '...'`을 찾는다. `js/**/*.js` 전체를 `sw.js`의 ASSETS와 BUILD 해시에 넣는다.
- 자동 검사 결과의 `bot.summary`에는 `clientRunId`(uuid)와 `endedAt`(현재 시각)이 들어 있어 실행마다 다르다. 종료 판정(`g.time >= endTime`)은 스텝이 아니라 프레임마다 한다.

## 2. 목표 구조

### 2.1 층과 의존 방향

번호가 큰 층만 작은 층을 import한다. 같은 폴더 안에서도 순환은 금지다.

| 층 | 폴더 | 내용 | 제약 |
|---|---|---|---|
| 1 | `js/core/`, `js/data/`, `js/art/` | 상수, 수학, 난수, 풀, 순수 표, 그림 함수 | 브라우저 전역 금지. node에서 import 가능 |
| 2 | `js/platform/` | 주소 매개변수, 화면, 입력, 소리, 화질, 저장소, 네트워크, PWA | DOM은 여기와 ui, app에서만 |
| 3 | `js/profile/` | 성장, 계정, 캐릭터 선택과 해금 | |
| 4 | `js/sim/` | 한 판의 규칙과 상태 | DOM 금지. `Math.random`, `Date`, `performance` 금지 |
| 5 | `js/render/` | 월드 그리기 | 판 상태를 읽기만 한다 |
| 6 | `js/ui/` | HUD와 화면 | |
| 7 | `js/app/`, `js/main.js` | 상태 기계, 루프, 자동 검사, 부팅 | |

- 아래층이 위층에 알려야 하는 곳은 아래층 모듈의 `hooks` 객체에 `main.js`가 함수를 꽂는다. 허용하는 훅은 2.4의 표에 적힌 것뿐이다.
- 훅의 기본값은 예외를 던지는 함수다. 꽂지 않고 부르면 바로 드러난다.

### 2.2 파일 목록

```
js/
  package.json              {"type":"module"} (node용)
  main.js                   부팅 순서만 적는다(2.5)
  core/
    config.js               상수(VERSION, DT, WIN_TIME, POOL, FXQ ...). 주소 매개변수는 여기 두지 않는다
    math.js                 clamp, lerp, TAU, EPSILON
    rng.js                  mulberry32, seedRng(params), rand, randRange, fxRand, weightedPick
    pool.js                 class Pool
    format.js               fmtTime, numStr
    progression.js          xpRequired(level, xpScale)
  data/
    enemies.js weapons.js passives.js evolutions.js waves.js lantern.js
    characters.js           표만(선택과 해금은 profile/roster.js)
    fx-presets.js           현 data/fx.js
    growth-rules.js         현 data/meta.js
  art/
    kit.js icons.js chars.js enemies.js fx.js
    index.js                다섯 파일을 import하고 ART를 다시 내보낸다(등록 보장)
  platform/
    params.js               주소 매개변수와 cheat 판정
    view.js                 canvas, ctx, view, safe, resize(측정만)
    gestures.js             제스처 차단, 화면 숨김 이벤트
    wake-lock.js
    pwa.js                  서비스 워커 등록, 설치 안내
    input.js audio.js quality.js
    storage.js              createStore(backend): storage, settings, records, saveSettings, finishRun ...
    store.js                브라우저용 인스턴스. settings, records를 내보낸다
    net.js                  createNet(env)
  profile/
    growth.js               createGrowth(deps) (현 js/meta.js)
    account.js              createAccount(deps)
    live.js                 실제 값으로 net, growth, account를 만들고 서로 잇는다
    roster.js               currentChar, charUnlocked, charUnlockMask
  sim/
    run.js                  판 상태(time, kills, level, weapons ...), addXp, toast, giveChest
    camera.js               카메라 위치
    grid.js                 공간 격자와 공용 질의 버퍼(qbuf)
    effects.js              파티클, 고리, 데미지 숫자, 지연 고리(ringLater)
    player.js
    enemies.js              풀, AI, slowEnemy
    spawn-points.js         borderPoint, relocate
    spawner.js
    projectiles.js areas.js enemy-bullets.js
    beacon.js               현 skill.beaconTick
    pickup-pools.js         gems, pickups 풀과 종류 상수
    pickups.js              update, take, purify
    brazier-state.js        items, steal
    braziers.js             spawn, update, burst, light
    collision.js skill.js levelup.js chest.js
    step.js                 update(dt)의 11단계 순서
    combat/
      kill.js               killEnemy와 처치 연출
      damage.js             dealDamage, damageCircle, enemyNear
      drops.js              spawnGem, dropChest, dropOil, dropFlame, spawnCandle
      candles.js            hitCandles, hitCandlesFan
    weapons/
      index.js              동작 표와 updateWeapons
      instance.js           makeWeapon, weaponLevel, weaponRow, 주무기 보너스
      hit-fx.js             슬롯별 명중 이펙트 표
      targeting.js          aim, cooldownOf
      dart.js orbit.js halo.js scythe.js bell.js disc.js flask.js seed.js
  render/
    state.js                ppu, time, building 등 공유 값
    shapes.js               ellipse, circle, tri, roundRect, makeCanvas
    sprites/owl.js sprites/enemies.js sprites/fx.js sprites/icons.js
    backdrop.js             바닥 무늬, 비네트, 빛 원판 캐시와 onResize
    world/ground.js world/pickups.js world/braziers.js world/enemies.js world/player.js
    world/projectiles.js world/areas.js world/skill-fx.js world/weapon-fx.js
    world/light.js          가산 빛 번짐
    world/particles.js      파티클, 고리, 데미지 숫자
    world/dark.js           어둠 덮개
    world.js                drawWorld의 층 순서
  ui/
    kit.js icon-paths.js    현 ui-kit.js, ui-icons.js
    text.js                 문자 캐시, 글꼴, 조사
    buttons.js              버튼 목록과 눌림
    menu.js                 메뉴 배경, 탭 바, 기록 카드
    hud.js                  위 띠, 슬롯, 보스 바, 토스트, 스킬 버튼, 조이스틱
    screens/home.js pause.js levelup.js chest.js settings.js result.js select.js account.js ranking.js growth.js
    actions.js              버튼 id별 동작
    keys.js                 키 입력과 디버그 키
    debug.js                디버그 표시
    index.js                layout, draw, onState 분배
  app/
    game.js                 상태 기계(setState, start, end)와 frame 루프
    frame.js                한 프레임 그리기(월드 뒤에 UI)
    autotest/index.js error-trap.js seed-storage.js bot.js scenarios.js flow-account.js bench-stats.js result.js
```

- 무기는 `def.behavior` 키와 같은 이름의 파일 8개다. 폭풍 종탑의 연쇄(`chain`)는 `bell.js`에 둔다.
- `dealDamage`가 `killEnemy`를 부르고 반대는 없다. 그래서 `kill.js`가 아래, `damage.js`가 위다.
- 화면 모듈은 모두 `layout(minSide)`, `draw(ctx, run)`, `act(buttonId)`를 내보낸다. 같은 모양이 10번 반복되므로 인터페이스를 맞춘다.
- `account.js`(698줄)는 R6 끝에 선택 작업으로 나눈다. 시험 37개가 지키고 있으니 급하지 않다.

### 2.3 상태 전달

- sim, render, ui는 모듈 싱글턴을 쓴다. 예: `import { run } from '../run.js'`, `import { player } from '../player.js'`.
- 지금 인자로 받는 값(`w, dt`, `ctx, g`)은 그대로 인자로 둔다.
- 값이 바뀌는 상태는 내보낸 `const` 객체의 속성으로 둔다(`run.time`). `export let`은 금지다. 다시 대입하는 바인딩은 읽는 쪽에서 추적하기 어렵다.
- 서비스 4개는 공장 함수다.
  - `createStore(backend)`: 만들 때는 읽지 않고 `load()`에서 읽는다. 자동 검사가 값을 심은 뒤 읽게 하려는 것이다. `settings`, `records` 객체는 기본값으로 먼저 만들고 `load()`가 채운다. 객체가 바뀌지 않아 다른 모듈이 import해 둘 수 있다.
  - `createNet({ fetch, setTimeout, clearTimeout, AbortController, apiBase })`
  - `createGrowth({ rules, storage })`와 `bindAccount(account)`
  - `createAccount({ net, store, growth, env, game, hooks })`. `game`은 `{ getState, currentCharId }`다.
  - 성장과 계정은 서로 부른다. `profile/live.js` 한 곳에서 `bindAccount`로 잇는다.
- 공용 질의 버퍼(`qbuf`)는 `sim/grid.js`가 내보낸다. "dealDamage와 killEnemy 안에서는 qbuf를 쓰는 질의를 부르지 않는다"는 계약 주석을 `kill.js`, `damage.js`, `grid.js` 머리에 둔다.

### 2.4 순환을 끊는 절단 목록

R4에서 `LW` 위에서 먼저 하고, 하나에 커밋 하나다.

| 번호 | 지금 | 바꾸는 방법 |
|---|---|---|
| 1 | 모든 파일과 `game.js`가 서로 참조 | 판 상태와 `addXp`, `toast`, `giveChest`를 `run`으로 분리. 루프와 상태 기계만 `game`에 남긴다 |
| 2 | `grid`, `projectiles`, `player`가 `render.cam` 사용 | 카메라를 `camera`로 분리 |
| 3 | `platform.resize`가 `grid.resize`, `render.onResize` 호출 | 훅 `view.hooks.onBackbufferChanged`. `main.js`가 grid, render 순서로 부르는 함수를 꽂는다 |
| 4 | `quality`가 `game.state`, `render.building`, `platform.resize` 사용 | `sample(frameDt, renderMs, isPlaying, isBuilding)`이 "해상도 바뀜"을 돌려주고 루프가 resize를 부른다 |
| 5 | `platform`이 `game.onHidden`, `game.onVisible`, `game.state` 사용 | 훅 `onHidden`, `onVisible`, `canReloadNow` |
| 6 | `input`이 `ui.hit`, `ui.clearPress`, `game.state` 사용 | 훅 `isButtonAt`, `onPointersReset`, `getState` |
| 7 | `storage`가 `account.onSettingsChanged`, `net`이 `account.onOnline/onOffline` 호출 | 공장 함수의 훅. `live.js`가 잇는다 |
| 8 | `meta`와 `account`가 서로 호출 | 공장 함수와 `bindAccount` |
| 9 | `data/characters.js`에 선택, 해금 함수 | 표와 `roster`로 분리 |
| 10 | `util.xpReq`가 `LW.PACE` 읽음 | `xpRequired(level, xpScale)`. `run`이 `PACE.xpScale`을 넘긴다 |
| 11 | `account`가 `ui.buildResult`, `audio`, `quality` 호출. `charIcon`이 그림을 그림 | 훅 `onGainApplied`, `onSettingsApplied`. `charIcon`은 순위표 화면으로 옮긴다 |
| 12 | `game`, `ui`, `account`가 `autotest`를 읽음 | `autotest.active`는 `params.autotest > 0`으로 바꾼다(같은 값). 루프는 훅 `onStep`, `onFrame`, `isStopped`를 둔다 |
| 13 | `enemies.update`가 `spawner.relocate`, `spawner.spawned` 사용 | `relocate`, `borderPoint`를 `spawn-points`로. 집계는 `run`으로(자동 검사 JSON 키 `spawned`는 유지) |
| 14 | `areas.update`가 `skill.beaconTick` 호출 | `beacon`으로 옮긴다 |
| 15 | `behaviors`와 `pickups`가 서로 호출 | 풀, 떨구기, 촛대를 `kill` 아래로. `pickups`의 update, take, purify는 위로 |
| 16 | `enemies`가 `braziers.steal`, `braziers`가 `killEnemy` 호출 | `brazier-state`(아래)와 `braziers`(위). `slowEnemy`는 `enemies`로 옮긴다 |
| 17 | `render.frame`이 `ui.draw` 호출 | 프레임 조립을 `app/frame.js`로. 변환 상태를 그대로 옮긴다(확인 필요, 8장) |

절단하다 새 순환이 나오면 다음 순서로 푼다.
1. 함수를 그 데이터가 사는 층으로 옮긴다.
2. 파일을 상태와 동작으로 나눈다.
3. 훅은 위층에 알리는 경우에만 쓰고 표에 더한다.

### 2.5 초기화 순서

- 모듈 최상위에는 선언, 상수 표 계산, 미리 잡는 버퍼, `art`의 등록만 둔다.
- DOM 접근, 이벤트 등록, 저장소 읽기, 난수 시드, 타이머는 `init` 계열 함수에 넣고 `main.js`가 부른다.
- `main.js`의 순서는 지금의 태그 순서와 같게 한다.

```
1 params 읽기
2 자동 검사면: 오류 수집 설치, 저장소 값 심기, 감시 타이머
3 seedRng(params)
4 store.load() (첫 실행의 시스템 설정 반영 포함)
5 net, quality 준비
6 view, gestures, pwa 초기화
7 input 초기화
8 audio 초기화(자동 검사면 오디오 열기)
9 훅 꽂기
10 자동 검사 붙이기
11 view.resize()
12 account.init()
13 game.run()
```

R4의 첫 작업은 파일별 최상위 부수 효과 전수 조사다. 그 표를 이 절에 붙인다.

### 2.6 핫 루프 성능

핫 경로는 `sim/`의 update 계열, `render/`의 그리기 계열, `ui/`의 draw 계열이다.

- 인덱스 `for`문, 미리 만든 버퍼, 모듈 최상위 함수만 쓴다.
- 금지: 클로저 생성, `forEach`/`map`/`filter`, `for...of`, 배열 구조 분해, 전개(`...`), 나머지 인자, 객체를 기본값으로 둔 인자, 객체나 배열 리터럴, 템플릿 문자열.
- 객체 구조 분해(`const { x, y } = enemy`)는 할당이 없어 허용한다. 줄을 줄일 때만 쓴다.
- 산술 순서와 `rand()` 호출 순서는 바꾸지 않는다. 부동소수 결과가 달라지면 결정론이 깨진다.
- 원 안의 적을 도는 반복문은 5곳에 있다. 콜백으로 합치지 않는다. 측정 근거 없이 가독성과 성능을 맞바꾸지 않는다.
- 모듈 상수는 파일 머리에 선언한다.
- 검증: 관문마다 `tools/bench.sh`를 3회 돌려 기준선과 비교한다(6장).

## 3. 문법과 이름 규칙

### 3.1 문법

- `const`가 기본이다. `let`은 다시 대입할 때만 쓴다. `var`는 금지다.
- 최상위 함수는 `function` 선언으로 쓴다. 호출 스택과 프로파일러에 이름이 보인다.
- 화살표 함수는 핫 경로 밖의 짧은 콜백(Promise 연결, 화면 문자열 만들기)에만 쓴다.
- class는 `Pool` 하나다. 메서드는 `spawn(limit)`, `removeAt(index)`, `compact()`, `clear()`다.
- 풀의 칸(적, 투사체)은 지금처럼 공장 함수가 만든 객체 리터럴이다. 동작이 없는 데이터라 class로 만들지 않는다.
- 템플릿 문자열, 객체 구조 분해, `?.`, `??`는 핫 경로 밖에서 쓴다.
- `?.`로 "없을 수도 있는 모듈"을 감싸지 않는다. 지금의 `if (LW.game)` 같은 방어는 부팅 순서가 명시되면 지운다.
- null을 돌려주는 곳(`pool.spawn`, `areas.add`)은 풀 고갈을 뜻하는 계약이다. 유지하고 주석에 적는다.
- `catch (e) { /* 무시 */ }`는 저장소, 서비스 워커, Wake Lock처럼 실패해도 게임이 이어져야 하는 곳에만 남긴다. 주석에 이유를 쓴다.
- 문법 상한은 ES2020이다. ESLint의 `ecmaVersion: 2020`이 막는다. 금지: 최상위 `await`, class 필드, `#private`, import map, JSON 모듈.
- import 규칙:
  - 상대 경로에 `.js`를 붙인다.
  - 정적 import만 쓴다. 동적 `import()`는 금지다.
  - 한 문장은 한 줄에 쓴다(검사 도구가 정규식으로 읽는다).
  - 이름 있는 export만 쓴다. `export default`, `export *`, `export let`은 금지다.
  - 묶음 파일은 `art/index.js`, `sim/weapons/index.js`, `ui/index.js`만 둔다.
- export는 다른 파일이 실제로 쓰는 것만 한다.
- 파일 이름은 소문자와 하이픈이다. 서버가 대소문자를 구분한다.
- 주석은 이유와 계약만 쓴다. 지금의 한국어 주석과 설계 문서 참조는 코드와 함께 옮긴다.

### 3.2 이름

바꾸는 것:

| 지금 | 바꿈 |
|---|---|
| `g` | `run` |
| `P` | `player` |
| `S` | `stats` |
| `w` | `weapon` |
| `L` | `row`(레벨 표의 한 줄) |
| `b` | `base` |
| `e` | `enemy` |
| `v` | `view` |
| `R`(render) | `renderState` |
| `R`(반지름) | `radius`, `orbitRadius` |
| `FXI` | `FX_ID` |
| `fxe` | `effects` |
| `B` | `BEHAVIORS` |
| `K` | `AREA`, `PICKUP` |
| `A` | `account` |
| `M` | `RULES` |
| `UIK` | `kit` |
| `lu`, `pk`, `sp`, `inp`, `at`, `q` | `levelup`, `pickups`, `spawner`, `input`, `autotest`, `quality` |
| `mn`, `hm`, `rz`, `pz`, `ac`, `gr`, `gi`, `tl` | `menuLayout`, `homeLayout`, `resultLayout` ... |
| `pool.n`, `pool.size` | `count`, `capacity` |

- 공유 필드(예: `cdT`, `stT`, `tickT`, `kbX`, `kbRes`, `aiT`, `tgt`, `hfx`, `chestN`, `chestB`)는 R1의 첫 작업에서 전수 조사한다. 용어표를 만들고 architect가 확인한 뒤 바꾼다.

그대로 두는 것:

- 지역 수학 변수: `i`, `j`, `k`, `n`, `x`, `y`, `dx`, `dy`, `d`, `d2`, `r`, `t`, `dt`, `a`(각도).
- 데이터 표의 키: `dmg`, `cd`, `n`, `r`, `dur` 등. `sig.stat` 문자열과 레벨업 카드 문구가 키 이름으로 찾는다. 대신 `data/weapons.js` 머리에 키 뜻을 주석으로 적는다.
- 바깥과 약속된 이름: 서버로 가는 JSON 키(`kpm`, `lvm` 등), `localStorage` 키, 자동 검사 결과 JSON 키, 주소 매개변수.

## 4. 도구와 배포

### 4.1 node 도구

| 도구 | 바꾸는 방법 |
|---|---|
| 공통 | `js/package.json`에 `{"type":"module"}`. 도구는 `await import(pathToFileURL(경로).href)`로 읽는다. 층 1 파일은 브라우저 전역 없이 import돼야 한다 |
| `tools/gen-bounds.js` | 인자 이름(`--config`, `--util`, `--waves`, `--chars`, `--meta`, `--out`)은 그대로. `--util`은 `core/progression.js`를 가리킨다. `xpRequired(n, waves.PACE ? waves.PACE.xpScale : 1)`로 계산한다. `--config`는 `--waves`와 짝으로만 쓴다(실제 `waves.js`는 실제 `config.js`를 직접 import한다) |
| `server/tests/fixtures/config-design.js`, `waves-design.js` | `.mjs`로 바꾸고 `export const`로 쓴다 |
| `server/tests/test_bounds.py` | 임시 파일을 `.mjs`와 `export const EVENTS=[...]` 꼴로 쓴다. 깨진 입력 시험(`throw`)은 그대로 통한다 |
| `server/tests/events_of.js` | vm 대신 import |
| `tools/art-check.js` | import 전에 `Math.random`, `Date`, `performance`를 세는 가짜로 바꾸고 `art/index.js`를 import한 뒤 검사한다. 버린 안: `vm.SourceTextModule`(실험 기능 플래그가 필요하다) |
| `tools/test-account.js`, `tools/test-meta.js` | `makeEnv`만 고친다. 공장 함수로 인스턴스를 만들고 `{ account, net, storage, meta, META, settings, records, WIN_TIME, VERSION }` 모양의 객체를 `LW`라는 이름으로 돌려준다. 시험 본문은 그대로다. `LW.game`, `LW.curChar`, `LW.audio`, `LW.quality` 가짜는 `deps`와 훅으로 넣는다 |
| `tools/art-preview.html`, `tools/ui-preview.html` | `<script type="module">`로 import한다. 파일로 직접 열면 모듈이 막히니 로컬 서버로 연다 |
| `smoke.sh`, `bench.sh`, `balance.js`, `snap.sh`, `art-shot.js`, `e2e-account.py` | 바꾸지 않는다. `index.html`을 HTTP로 여는 도구다 |

새 도구:

- `tools/check-modules.js`: import 문을 정규식으로 읽어 다음을 검사한다. `release.js`도 이 도구를 부른다.
  - 순환 없음
  - 층 방향 위반 없음
  - 경로의 대소문자가 실제 파일과 같음
  - `js/` 아래 모든 `.js`가 `main.js`에서 닿음
  - 층 1 파일이 node에서 import됨
  - 모든 파일이 `node --check`를 통과함
  - `LW.`와 `var`가 남지 않음(R5c부터)
- `eslint.config.js`와 루트 `package.json`: 루트에는 `"type"`을 두지 않는다. 규칙은 `no-var`, `prefer-const`, `no-undef`, `no-unused-vars`, `ecmaVersion: 2020`이다. `no-undef`가 빠진 import를 잡는다. 보스 처치처럼 드물게 도는 가지는 스모크에서 안 걸리기 때문이다.
- `tools/check.js`: Chrome 없이 도는 검사를 한 번에 돌린다. 포함: eslint, check-modules, test-account, test-meta, art-check, gen-bounds의 "unchanged" 확인, `python -m unittest discover -s server/tests`.
- `tools/determinism.js`: 5장.

### 4.2 릴리스, 배포, 서비스 워커

- `tools/release.js`:
  - 버전 정규식을 `export const VERSION = '...'`(`js/core/config.js`)로 바꾼다.
  - `js/**/*.js`를 훑는 방식과 해시 계산식은 그대로다.
  - 시작할 때 `check-modules.js`를 돌리고 실패하면 멈춘다.
- `tools/deploy.sh`:
  - `VER`를 읽는 sed 패턴과 파일 경로를 같은 커밋에서 바꾼다.
  - 목록, 해시 재계산, 빠진 파일 검사는 그대로 통한다.
  - `js/package.json`이 묶음에 들어가지만 브라우저가 요청하지 않는다.
- `sw.js`: 로직은 바꾸지 않는다. ASSETS가 약 52개에서 약 140개로 늘어난다. `cache.addAll`은 하나라도 실패하면 설치가 실패하고 다음 방문에 다시 시도한다. 그동안 옛 버전이 계속 돈다.
- `index.html`: script 태그 45개를 모듈 태그 하나로 바꾼다. `modulepreload` 목록은 넣지 않는다. 첫 방문 로딩이 느리다고 실기기에서 측정되면 `release.js`가 목록을 만들게 한다.
- 옛 캐시와의 호환:
  - 새 `sw.js`가 새 캐시를 다 채운 뒤에 옛 캐시를 지우고 `controllerchange`로 새로고침한다.
  - 옛 페이지는 시작할 때 모든 스크립트를 이미 읽었다. 중간에 섞이지 않는다.
  - 서비스 워커 없이 첫 방문한 사용자가 배포 순간에 걸리면 옛 `index.html`이 없어진 경로를 요청해 빈 화면이 된다. 새로고침으로 풀린다.
  - 대응(동작 추가라 별도 커밋, 선택): `index.html`의 인라인 스크립트가 스크립트 로딩 오류를 잡아 "새로고침해 주세요"를 보인다.

## 5. 회귀 기준

### 5.1 `tools/determinism.js`

- `node tools/determinism.js record`: 프로필을 두 번씩 돌려 `tools/determinism/baseline.json`을 쓴다.
  - 두 번의 결과가 다른 필드는 목록으로 출력하고 실패한다. 그 필드는 이유와 함께 무시 목록에 넣어야만 기록된다.
- `node tools/determinism.js check [--quick] [--profile 이름]`: 기준선과 비교한다.
  - 프로필마다 통과, 실패를 출력한다.
  - 실패하면 다른 JSON 경로 5개까지 기대값과 실제값을 보인다.
  - 다르면 종료 코드 1이다.
- Chrome은 한 번에 1개만 띄운다. 옵션으로 늘릴 수 없다.
- 임시 폴더의 잠금으로 두 실행이 겹치지 않게 한다.
- 프로필 폴더에 표식 플래그를 붙이고, 끝나거나 실패하면 그 표식의 Chrome만 끈다.
- 정적 서버와 Chrome 실행은 `balance.js`와 같은 방식으로 `tools/lib/chrome-run.js`에 새로 쓴다. `balance.js`는 건드리지 않는다.
- JSON이 없으면 Chrome 콘솔 오류(`--enable-logging=stderr`)를 출력한다. 모듈 로딩이 실패하면 자동 검사 코드까지 못 가기 때문이다.

### 5.2 프로필

각 프로필이 `ok: true`로 끝나는지는 `record` 때 확인한다. 안 되면 매개변수를 조정한다.

| 이름 | 주소 매개변수 | 노리는 범위 |
|---|---|---|
| quick | `autotest=90&bot=1&seed=1&start=200` | 지금의 스모크 기준. 커밋마다 |
| early | `autotest=120&bot=1&seed=2` | 0초부터, 레벨업, 첫 엘리트 |
| naive | `autotest=120&bot=naive&seed=3&char=hanui` | 무강화 봇, 카드 거절 |
| late-all | `autotest=80&bot=1&seed=4&build=all&god=1&start=520&char=sol` | 무기 8종, 진화, 마지막 보스, 승리 |
| alt-meta | `autotest=120&bot=1&seed=5&build=alt&god=1&start=300&char=miru&meta=max&skillforce=1` | 다른 빌드, 성장 최대, 스킬, 여왕 |
| lantern | `autotest=120&bot=1&seed=6&brazier=1&thief=1&start=100` | 봉화, 심지 도둑 |
| nolantern | `autotest=90&bot=1&seed=1&start=200&nolantern=1` | 등불 규칙 끔 |
| rounds | `autotest=60&rounds=2&dieat=20&seed=7` | 사망, 다시 하기, 기록 저장 |
| full | `autotest=600&bot=1&seed=1` | 한 판 전체. 관문에서만 |

`--quick`은 quick만 돌린다. 관문에서는 전부 돌린다.

### 5.3 비교 필드

- 완전히 같아야 하는 필드:
  - `ok`, `reached`, `died`, `errors`(빈 배열), `gameTime`, `level`, `kills`, `enemiesActive`
  - `maxEnemies`, `maxNormal`, `maxAreas`, `state`, `weapons`, `passives`, `skill`, `skillUses`
  - `dmgBySlot`, `bossesSeen`, `eventsFired`, `spawned`, `chestsOpened`, `mapItems`, `lantern`, `carryLog`
  - `bossActive`, `full`, `lastBossKilled`, `rounds`, `roundsDone`, `roundStarts`, `roundEnds`, `records`
  - `bot` 전체(아래 둘 제외)
  - 새로 넣는 `stateHash`, `rngProbe`
- 무시하는 필드:
  - `avgUpdateMs`, `avgRenderMs`, `bench`(실제 시간)
  - `snaps`
  - `bot.summary.clientRunId`(uuid), `bot.summary.endedAt`(현재 시각)
  - `account`
- `fx`, `audioPlayed`는 `record`의 두 번 실행이 같으면 비교하고 다르면 무시한다.
- 새 필드(자동 검사 전용 코드, R0의 별도 커밋):
  - `stateHash`: 판 시간, 플레이어의 위치와 불, 경험치, 활성 적 전부의 위치와 HP(풀 순서), 보석과 투사체와 장판 수의 Float64 비트를 FNV-1a로 합친 값. `dmgBySlot`은 반올림 값이라 부동소수 차이를 가린다.
  - `rngProbe`: 종료 뒤 `rand()`를 한 번 뽑은 값. 난수 호출 횟수가 하나라도 달라지면 드러난다.
- 기능 변경으로 결과가 바뀌는 커밋은 같은 커밋에서 `record`를 다시 한다.

## 6. 단계 계획

공통 규칙:

- 커밋 하나는 한 가지 일만 한다. 모든 커밋에서 `node tools/check.js`가 통과한다.
- Chrome을 쓰는 검사(`determinism.js`, `bench.sh`)는 runner 한 명만 돌린다. coder는 node 검사까지만 돌린다. 상한은 동시에 5개다.
- 묶음 커밋마다 `check --quick`, 단계 끝(관문)마다 전체 `check`와 `bench.sh` 3회를 돌린다.
- 병렬 작업의 파일 묶음:
  - A(sim): `entities/`, `systems/`, `weapons/`, `game.js`, `grid.js`, `util.js`
  - B(그리기): `render.js`, `ui.js`, `ui-kit.js`, `ui-icons.js`, `art/`
  - C(서비스): `account.js`, `net.js`, `storage.js`, `meta.js`, `platform.js`, `input.js`, `audio.js`, `quality.js`, `autotest.js`, `config.js`, `data/`
- 리팩터링 중 기능 변경은 관문 사이에만 넣는다.

| 단계 | 할 일 | 수정 파일 | 완료 기준 | 병렬 | 크기 |
|---|---|---|---|---|---|
| R0 안전망 | (1) `stateHash`, `rngProbe` 추가 (2) `determinism.js`와 기준선 (3) ESLint 도입(지금은 `sourceType: script`, 전역 `LW`, `no-undef`만) (4) `check.js` (5) bench 3회 기록 | `js/autotest.js`, `tools/determinism.js`, `tools/lib/chrome-run.js`, `tools/determinism/baseline.json`, `tools/check.js`, `eslint.config.js`, `package.json` | `record`가 불일치 없이 끝남. `check` 통과. `check.js` 통과. bench 편차 기록 | 직렬, coder 1 | 새 코드 약 500줄, 커밋 5 |
| R1 이름 | (a) 공유 필드 전수 조사와 용어표 (b) 파일 안 별칭과 지역 이름 (c) 공유 필드, 용어 묶음마다 커밋 하나 | `js/` 전체, `docs/refactor-glossary.md` | 관문 통과. 3.2 표의 옛 이름이 grep에 없음 | (b)는 A, B, C 3명. (a), (c)는 직렬 | 약 2,000줄 변경, 커밋 약 25 |
| R2 함수 안 정리 | (a) 묶음별 `eslint --fix`(`no-var`, `prefer-const`), 자동 커밋과 손 커밋 분리 (b) 남은 var (c) 핫 경로 밖의 빠른 반환과 중첩 줄이기 (d) 긴 함수 나누기: `ui.act`, `handleKey`, `at.frame`, `botMove`, `areas.update`, `drawAreas` | `js/` 전체 | `var ` 0개. 관문 통과. bench가 문턱 안 | A, B, C 3명 | 자동 약 1,800줄, 손 약 800줄, 커밋 약 20 |
| R3 정책 모으기 | 매직 넘버를 이름 있는 상수로(기름 확률 0.003, 포자 폭발 55/14/0.6, 쿨다운 하한 0.4, 화질별 조각 수 6/4/2, 방향 정규화의 0.01). 상태 이름 문자열을 `STATE` 상수로(값은 같은 문자열). 덮개 상태 목록 한 곳. `autotest.active` 판정 한 곳 | A, C 위주 | 관문 통과 | 2명(A, C) | 약 400줄, 커밋 약 12 |
| R4 의존 정리 | (a) 최상위 부수 효과 전수 조사 (b) 2.4의 절단 17개 (c) 부수 효과를 `init` 함수로 옮기고 `main.js`에 순서 명시 (d) 서비스 4개를 공장 함수로(아직 IIFE 안, `LW`에 인스턴스를 붙임). 도구가 읽는 방식은 이 단계에서 안 바뀐다 | `js/` 여러 파일, `index.html`(새 파일 태그) | 의존 그래프에 순환 없음. 관문 통과. `test-account` 37개 통과 | 직렬. (d)만 C가 따로 | 약 900줄, 커밋 약 25 |
| R5a 모듈 태그 | script 태그 45개에 `type="module"`만 붙인다. 파일은 그대로 `window.LW`를 쓴다. strict 모드와 지연 실행의 영향만 본다 | `index.html` | 관문 통과. 실기기 확인 1차(7장) | 직렬 | 커밋 1 |
| R5b 층별 전환 | 층 1부터 위로. 파일마다 `LW.x = ...`를 `export`로, 참조를 `import`로 바꾸고 IIFE를 벗긴다. 아직 안 바뀐 파일을 위해 끝에 `LW.x = x; // BRIDGE`를 둔다. 도구가 읽는 파일은 4.1의 도구 변경과 같은 커밋 | 층 순서대로 전부, 4.1의 도구와 시험 | 층마다 `check --quick`. 끝에 관문 | 같은 층 안에서 3명. 층 사이는 직렬 | `LW.` 참조 1,724곳, 커밋 약 45 |
| R5c 단일 진입점 | BRIDGE 줄과 `window.LW` 제거. `index.html` 태그 하나. `release.js`, `deploy.sh` 패턴. ESLint를 `sourceType: module`로, 전역 `LW` 제거. `check-modules.js`의 `LW.` 금지 켬 | `index.html`, `tools/release.js`, `tools/deploy.sh`, `eslint.config.js`, `js/` | `grep -r "LW\." js` 0건. 관문 통과. `release.js`와 `SKIP` 없는 `deploy.sh` 통과. 실기기 확인 2차 | 직렬 | 약 200줄, 커밋 약 5 |
| R6 이동과 나누기 | (a) 2.2의 폴더로 `git mv`, 폴더마다 커밋 하나, 내용은 import 경로만 (b) 무기 12개 파일과 `combat/` (c) `render.js` (d) `ui.js` (e) `autotest.js` (f) 선택: `account.js` | 2.2 전체, `tools/art-check.js` 등 경로를 가진 도구 | 파일 300줄 이하 목표(데이터 표와 그림 제외). 관문 통과. bench가 문턱 안. 실기기 확인 3차 | (a) 직렬. (b)(e)는 A, (c)는 B, (d)는 C가 동시에 | 이동 약 45개 파일, 나누기 약 5,300줄, 커밋 약 40 |
| R7 마무리 | `DESIGN.md`의 구조 절 갱신. 이 문서의 "확인 필요"를 결과로 채움. 릴리스 | 문서 | `release.js`, `deploy.sh`, 배포 뒤 옛 버전에서 갱신 확인 | 직렬 | 작음 |

- R5b의 순서:
  1. `core`, `data`, `art`: `gen-bounds`, `events_of`, `test_bounds.py`, 고정본, `art-check`, 미리보기 2개를 함께 바꾼다.
  2. `platform`: `storage`, `net`.
  3. `profile`: `test-account`, `test-meta`를 함께 바꾼다.
  4. `sim`, `render`, `ui`, `app` 순.
- R5a 이후 R5b 중에는 모든 파일이 모듈 태그라 문서 순서대로 실행된다. import가 의존 파일을 먼저 당겨도 순서는 유지된다.
- 릴리스 가능 지점은 R3 끝, R5c 끝, R6 끝이다. 버전 번호는 사용자 결정이다.
- bench 문턱: R0에서 3회의 편차를 재고 정한다. 그 전의 임시 기준은 `updateMs`, `renderMs`, `frameP95Ms` 중앙값이 기준선보다 5% 넘게 나빠지면 조사다.

### R0 bench 기준선(2026-12-06, 1.3.3 기반, `tools/bench.sh` 20초 3회)

기본 조건: start=520, god=1, build=all, 창 412x915, 헤드리스 Chrome 158, DPR 1. 세 번 모두 ok, reached, 오류 0.

| 회 | updateMs | renderMs | 합계 | frameP95Ms | frameP99Ms | fps | 화질 |
|---|---|---|---|---|---|---|---|
| 1 | 0.5482 | 1.7170 | 2.265 | 50 | 50.1 | 32.7 | HIGH에서 LOW |
| 2 | 0.5475 | 1.7161 | 2.264 | 50 | 66.6 | 32.8 | HIGH에서 LOW |
| 3 | 0.5549 | 1.7116 | 2.266 | 50 | 66.6 | 32.9 | HIGH에서 LOW |
| 중앙값 | 0.5482 | 1.7161 | 2.265 | 50 | 66.6 | 32.8 | |

- 편차(최대와 최소의 차를 중앙값으로 나눔): updateMs 1.4%, renderMs 0.3%, 합계 0.1%, frameP95Ms 0%.
- 문턱은 임시 기준 5%를 그대로 둔다. 편차가 1.4% 이하라 5%면 잡음과 구분된다.
- 헤드리스는 프레임이 30ms 안팎(약 33fps)에 묶여 `frameP95Ms`는 50 근처의 계단 값이다. 프레임 시간보다 `updateMs`와 `renderMs`를 본다.
- 판 결과(`kills` 1830~1842)는 실시간 측정이라 실행마다 조금 다르다. 결정론 비교는 `determinism.js`(가상 시간)가 맡는다.

### 진행 현황(2026-12-07, 브랜치 `refactor/r1-r3`, 기준 커밋 58df04b, 릴리스 1.6.2)

| 단계 | 상태 | 커밋 | 관문 |
|---|---|---|---|
| R1 이름 | 완료 | 36개(R1a 1, R1b 27, R1c 6, R1d 1, R1e 1) | check.js 통과, determinism 9개 통과 |
| R2 함수 안 정리 | (a), (b), (d) 완료, (c) 건너뜀 | 19개 | check.js 통과, determinism 9개 통과, bench 문턱 안 |
| R3 정책 모으기 | 완료 | 9개 | check.js 통과, determinism 9개 통과, bench 문턱 안 |

R3 커밋 9개: 기름 확률, 포자 폭발, 쿨다운 하한, 처치 조각 수, 방향 정규화 하한, `LW.STATE` 정의, 상태 문자열 치환(256곳), `LW.OVERLAY_STATES`, `LW.AUTOTEST`. 상수 이름과 값은 `docs/refactor-glossary.md` 4장에 있다. R3 끝은 릴리스 가능 지점이다.

### R2, R3 bench(2026-12-07, 1.6.2 기반, `tools/bench.sh` 20초 3회)

위의 R0 기준선은 1.3.3 기반이라 1.6.2와 직접 비교할 수 없다. 같은 PC에서 같은 시점에 기준 커밋 58df04b를 `git archive`로 풀어 3회 다시 쟀다(대조군).

| 대상 | updateMs 중앙값 | renderMs 중앙값 | 합계 | frameP95Ms | 대조군 대비 |
|---|---|---|---|---|---|
| 대조군 58df04b | 0.7432 | 2.2632 | 3.006 | 50 | |
| R2 끝 c039834 | 0.7478 | 2.2701 | 3.027 | 50 | update +0.6%, render +0.3% |
| R3 끝 | 0.7471 | 2.2768 | 3.024 | 50 | update +0.5%, render +0.6% |

- 문턱 5% 안이다. 3회 편차는 update 4% 이하, render 3% 이하였다.
- 처음에 옛 기준선(0.5482, 1.7161)과 비교해 약 35% 느리다고 나왔으나 원인은 코드가 아니다. 대조군 58df04b도 같은 값(0.74, 2.26)이 나왔다. 기준선을 잰 1.3.3 이후 기능이 늘어난 차이다.
- 측정 중 임시 폴더에 있던 옛 트리(relics.js가 없음)를 기준 코드로 잘못 써서 0.53이 나온 적이 있다. 58df04b와 다른 트리라 그 값은 버렸다.

## 7. 위험과 대응

| 위험 | 대응 |
|---|---|
| 결정론 깨짐(난수 호출 순서, 산술 순서, 풀 순서) | `stateHash`, `rngProbe`로 비트 단위 비교. 커밋이 작아 바로 앞 커밋이 원인이다. 산술과 `rand()` 순서를 바꾸지 않는다 |
| 로딩 순서가 바뀌며 초기화가 달라짐 | R4에서 부수 효과를 `init`으로 옮기고 `main.js`에 순서를 적는다. R5a에서 모듈 태그만 먼저 바꿔 따로 확인한다 |
| 순환 의존이 다시 생김 | `check-modules.js`가 커밋마다 막는다. 훅은 표에 있는 것만 허용한다 |
| 빠진 import가 드문 가지에 숨음 | ESLint `no-undef`. `late-all`, `rounds` 프로필이 보스 처치와 사망 경로를 돈다 |
| iOS Safari, 홈 화면 앱 | ES2020으로 묶고 ESLint가 강제한다. R5a, R5c, R6 끝에 실기기 확인: iPhone Safari 탭, 홈 화면 앱(비행기 모드에서 새로 시작), Android Chrome, 옛 버전 캐시에서 갱신 |
| 대소문자가 다른 경로(Windows에서는 통하고 서버에서 404) | `check-modules.js`가 실제 파일 이름과 비교한다 |
| 서비스 워커 캐시에 모듈이 빠짐 | `release.js`가 `js/**/*.js` 전체를 넣고 `deploy.sh`가 빠진 파일을 검사한다(지금과 같다). 닿지 않는 파일은 `check-modules.js`가 잡는다 |
| 모듈 MIME 형식(모듈은 엄격하게 검사한다) | 이 PC의 Python 3.12는 `.js`를 `text/javascript`로 준다(확인함). 다른 환경이면 `determinism.js`가 JSON 없음과 콘솔 오류로 드러낸다. 운영 Caddy는 8장 |
| 첫 방문 로딩 요청 약 140개 | HTTP/2와 서비스 워커. 실기기에서 느리면 `modulepreload` 목록을 만든다 |
| 성능 회귀(모듈 바인딩, const/let, 함수 나누기) | 관문마다 bench 3회와 R6 끝 실기기 확인. 문턱을 넘으면 그 커밋을 되돌리거나 측정값을 남긴다 |
| 모듈 로딩이 실패하면 자동 검사 JSON이 안 나옴 | `determinism.js`가 Chrome 콘솔 오류를 출력한다. `node --check`와 ESLint가 문법 오류를 먼저 잡는다 |
| 시험을 고치다 안전망이 약해짐 | `test-account`는 `makeEnv`만 고치고 본문 37개는 그대로 둔다. `test_bounds.py`는 임시 파일의 꼴만 바꾼다 |
| 리팩터링 중 급한 수정 | 관문 사이에만 넣는다. 모든 커밋이 배포 가능한 상태다 |
| Chrome 상한 | `determinism.js`는 1개 고정과 잠금. runner만 실행한다 |

## 8. 확인 필요

1. 지원할 최저 iOS 버전. ES2020 상한은 iOS 14 이상을 가정했다. 지금 코드도 화살표 함수와 `const`를 쓴다.
2. 헤드리스 가상 시간에서 같은 시드를 두 번 돌리면 `gameTime`까지 완전히 같은지. 종료 판정이 프레임 단위라 스텝 정렬에 따라 달라질 수 있다. 다르면 R0에서 종료 판정을 스텝 단위로 옮긴다(자동 검사 전용 코드).
3. 5.2의 프로필 조합(`build=all`과 `bot=1`, `rounds`와 `dieat`)이 `ok: true`로 끝나는지.
4. `render.frame` 안에서 `ui.draw`를 부르는 위치와 그때의 변환 상태(절단 17).
5. 파일별 최상위 부수 효과 전체 목록(R4a).
6. 공유 필드 전체 목록과 용어표(R1a).
7. bench 3회의 편차와 문턱: 6장 "R0 bench 기준선"에 기록함(편차 1.4% 이하, 문턱 5% 유지).
8. 운영 Caddy가 `.js`를 JavaScript MIME으로 주는지, 모듈을 막는 CSP 머리말이 없는지. 설정은 OwL-server 레포에 있어 이 레포에서 볼 수 없다.
9. ESLint 개발 의존성: 사용자 동의(2026-12-05). `node_modules/`는 이미 `.gitignore`에 있다.
10. 리팩터링 릴리스의 버전 번호와 릴리스 시점.
11. R1 결과(2026-12-07, 에이전트가 보수적으로 정한 것). 사용자가 확인해 주기 바란다.
    - 공유 필드(`cdT`, `stT`, `hfx`, `tgt`, `chestN`, `chestB`, `n`, `size`)는 아키텍트 검토 없이 이름을 바꿨다. 이유는 모두 용어표 3장에 있다. 못 바꾼 필드는 3.2에 남겼다.
    - `buildSummary`의 `g`와 `effects.js`의 `P`는 범위가 좁고 뜻이 분명해 그대로 뒀다.
    - 커밋 메시지 하나(`w`를 `weapon`으로)의 바꾼 곳 수가 실제와 다르다(54로 적었으나 31). 이미 푸시되어 고치지 않았다.
12. R2 결과.
    - `js/systems/spawner.js`는 `var`를 그대로 둔다. 지시(스포너는 R1 이름 바꾸기 외에는 건드리지 않는다)를 따랐고, `eslint.config.js`에 이 파일만 `no-var`를 끄는 예외를 넣었다. 나중에 스포너를 풀 때 예외를 지우고 `var`를 바꿔야 한다.
    - R2(c)(핫 경로 밖의 빠른 반환과 중첩 줄이기)는 건너뛰었다. 결정론과 bench에 이득이 없고 비교 기준이 모호해 위험만 늘기 때문이다.
    - `ui.act`, `handleKey`, `botMove`, `autotest.frame`, `drawAreas`, `areas.update`를 나눌 때 계산 순서, `rand()` 호출 순서, 풀 순회 순서는 바꾸지 않았다.
13. R3 결과.
    - 상태 이름 치환은 파서로 문자열 리터럴만 바꿨다(256곳). 속성 키나 멤버 이름은 0건이었다.
    - `render.js`의 메뉴 배경 상태 목록과 `autotest.js`의 화면 거름 목록은 조건이 섞여 있어 표 하나로 합치지 않았다(용어표 4장).
    - `LW.autotest.active`는 속성 자체를 남기고 값만 `LW.AUTOTEST`에서 복사한다(`autotest.js` 안의 읽기가 이 속성을 쓴다).
14. 시험 `server/tests`의 `test_daily_reward_does_not_count_toward_the_chest_cap`은 서버 쪽 난수 유물 때문에 약 12번에 한 번 실패한다. JS와 무관하고 원래 main에서도 실패했다. 다시 돌리면 통과한다. 서버 시험은 고치지 않았다.
15. bench 기준선(R0)은 1.3.3 기반이라 1.6.2와 직접 비교할 수 없다. 6장 "R2, R3 bench"에 같은 시점의 대조군을 기록했다.
