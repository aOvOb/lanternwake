# DESIGN-170-MAPS: 새 맵 "그믐 숲"

- 상태: 설계 확정(2026-12-07), 구현 전. 수치는 밸런스 측정 뒤 확정한다.
- 원칙: 기본 맵(잿빛 습지)의 동작과 결정론 기준선은 비트 단위로 그대로다.

## 1. 결정

첫 새 맵은 "그믐 숲"이다. 켜진 봉화에서 멀어지면 어둠이 불을 조금씩 갉아먹는다. 서버는 V8에서 `runs.map` 열만 더하고, 첫 버전의 그믐 숲 판은 "순위 제외(map)"로 둔다.

- 봉화, 어둠 덮개(drawDark), 심지 도둑을 그대로 쓴다. 시뮬레이션의 새 규칙은 `braziers.update` 한 곳이고, 나머지는 데이터 덮어쓰기다.
- 서버 `check_run`은 엘리트, 보스 수를 `LW.EVENTS` 시각으로 검사한다. 새 맵은 EVENTS를 그대로 두고 WAVES 가중치만 바꾼다.
- 결정론 비교 대상(STRICT)인 `bot.summary`, `records`, `lantern`에는 기본 맵에서 키를 하나도 더하지 않는다.

버린 후보:

| 후보 | 규칙 | 버린 이유 |
|---|---|---|
| 잿바람 고개 | 75초마다 바람 방향이 바뀌어 이동 속도, 적 탄, 보석이 밀림 | 플레이어 이동, 스폰 위치, 탄과 보석 이동을 모두 고친다 |
| 가라앉은 둑길 | 물웅덩이에서 플레이어 0.7배, 적 0.8배 속도 | 적마다 매 스텝 지형 판정이 필요해 핫 루프 성능과 결정론 위험이 크다 |

## 2. 데이터 (`js/data/maps.js`)

```js
LW.MAPS = {
  order: ['marsh', 'gloom'], def: 'marsh',
  marsh: { name: '잿빛 습지', desc: '', bg: { /* 지금 buildBg 값 그대로: 색 #0b1418, 시드 777, 얼룩 6, 풀 16 */ } },
  gloom: {
    name: '그믐 숲', desc: '켜진 봉화 곁을 벗어나면 어둠이 불을 갉아먹어요.',
    unlock: { wins: 1 },
    bg: { seed: 913, base: '#0a1012', blob: { n: 7, c: '#0f1d18', rx: [10, 20], ry: [5, 9] },
          root: { n: 5, c: '#1b2a24', w: 2 }, leaf: { n: 14, c: ['#2b2018', '#3a2a1a'] } },
    darkBase: 0.25,
    lantern: { brazier: { first: 20, every: 30, distMin: 300, distMax: 460, fire: 30, life: 40 },
               thief: { every0: 18, every1: 11 } },
    gloom: { from: 20, rate0: 0.5, rate1: 0.9, floor: 0.3, safeR: 200 },
    waves: [ /* 15줄. mudling은 전부 spore로, mite의 절반은 moth로 */ ]
  }
};
```

- `events` 키는 두지 않는다(시험이 확인한다).
- 런타임 `js/maps.js`의 `LW.maps.begin(id)`:
  - 페이지를 열 때 `LW.LANTERN.brazier`, `LW.LANTERN.thief`의 원래 값을 한 번 복사해 둔다.
  - begin은 모든 키를 "맵 값이 있으면 그 값, 없으면 원래 값"으로 제자리에 덮어쓴다. 표를 읽는 파일(`braziers.js`, `enemies.js`, `collision.js`, `render.js`, `relics.js`)은 고치지 않는다.
  - 난수를 쓰지 않는다. 기본 맵에서는 같은 숫자를 다시 쓰기만 한다.
- `newRun`에서 도전 판 처리 바로 뒤, `meta.begin`과 `relics.begin`보다 앞에서 부른다(`relics.js`가 판 시작 때 `lightTime`을 읽는다).
- 오늘의 도전 판은 항상 `marsh`다.

## 3. 바닥 그림

- `render.js`의 `buildBg()`를 `buildBg(spec)`으로 바꾼다. 128 단위 타일, 9칸 오프셋, `bgBig` 사전 타일링은 그대로다. `marsh` 값은 지금 상수와 똑같다.
- 그믐 숲: 이끼 얼룩, `quadraticCurveTo` 뿌리, 기울인 작은 타원 낙엽. 한 번만 그려 프레임 비용은 같다.
- `R.setMap(id)`: 맵이 바뀔 때만 다시 만든다. 메뉴 배경도 `bgPat`이라 홈에서 맵을 바꾸면 미리보기가 된다.
- `drawDark`의 기본 어둠은 맵의 `darkBase`를 읽는다.
- 그믐 숲에서는 켜진 봉화 둘레에 반경 200의 옅은 금색 원(`arc` 선 1개, 프레임마다 그라데이션을 만들지 않는다).

## 4. 규칙 (`braziers.update` 끝)

- 조건: `time >= 20`, 켜진 봉화 200 안에 없음, god 아님, 등불 켜짐. 거리는 루프에서 이미 구한 d2로 판정한다.
- 감소량: 초당 `0.5 + 0.4 * min(1, t / 600)`. `0.3 * maxHp` 아래로는 줄이지 않는다. 방어력, 무적, 피격 깜빡임과 관계없다.
- 이 규칙만으로는 죽지 않는다. 어둠 덮개(불 70% 미만에서 진해짐)와 줄어든 여유로 압박한다. 불 100이 하한까지 약 100초, 봉화 회복은 초당 4다.
- 난이도 배율과 유물(`brazierFire`, `brazierLife`)은 그대로 적용한다. 감소량에는 난이도 배율을 곱하지 않는다.
- 첫 감소 때 토스트 한 번: "어둠이 불을 갉아먹는다  켜진 봉화 곁으로".
- 집계는 새 객체 `run.mapRule = { drained, safeT }`. `lanternStats`에는 키를 더하지 않는다.

## 5. 해금과 화면

- 해금: `records.wins >= 1`. 새 저장 필드는 없다.
- 홈 시작 버튼 아래 줄. 해금 전에는 줄이 없어 기존 스냅샷이 그대로다. 해금 뒤에는 높이 44 CSS px 이상의 탭 줄 "길: 잿빛 습지"와 오른쪽 화살표. 탭하면 "길 고르기" 팝업이 홈 위에 뜬다(맵마다 일러스트 카드: 바닥 무늬와 문장 그림, 이름, 설명, 맵별 기록. 잠긴 맵은 회색과 여는 조건). 카드를 누르면 고르고 닫으며, 바깥, 닫기 버튼, Esc로도 닫는다. 새로 열린 맵은 줄의 점으로 표시하고, 팝업을 열면 본 것으로 친다.
- 일시정지 시트에 "길: 그믐 숲" 한 줄, 결과 화면에 맵 이름.

## 6. 저장

- `settings.map`(`'marsh'|'gloom'`, 이 기기에만, `syncSig` 제외, 모르는 값은 marsh), `settings.mapSeen`.
- 새 키 `lw_maprec`: `{ gloom: { bestTime, bestKills, bestLevel, wins, runs } }`. `records` 안에 넣지 않는다(STRICT 필드).
- `finishRun`은 그믐 숲 판에서 최상위 기록 중 레벨, 판 수, 승리만 올리고 최고 시간과 처치는 올리지 않는다. 이 값은 `/api/me/import`로 서버 기본 맵 기록에 합쳐지기 때문이다. `byDiff`는 건너뛴다(도전 판과 같다). 신기록 비교는 `lw_maprec`과 한다.

## 7. 서버

- V8: `ALTER TABLE runs ADD COLUMN map TEXT NOT NULL DEFAULT '';` 빈 값이 기본 맵. 백업은 기존 마이그레이션이 자동으로 한다.
- `parse_run`: 없으면 `''`. `MOD_RE`에 맞는 16자 이하가 아니면 `range`. `daily`와 함께 오면 `range`.
- `process_run`: map 값이 있으면 `grown` 판정 앞에서 `unranked, "map"`. records의 best_time, kills는 올리지 않고(old_version과 같다), 불씨와 빛은 준다.
- 클라이언트 `buildSummary`는 기본 맵이 아닐 때만 `map` 키를 넣고 표를 null로 보낸다. 옛 서버에서도 `no_ticket`으로 순위 밖이 된다.
- 사유 문구 `map: '그믐 숲: 순위 제외'`.
- 맵별 순위는 다음 단계. `board_key`에 `time.m.gloom` 꼴을 더하고 `rebuild_best`로 소급한다.

## 8. 도감

- `road_gloom`(비트 90): "그믐 숲에서 판을 시작하면 열린다".
- `note_11`(비트 91): "그믐밤", "그믐 숲에서 새벽을 맞음".
- 문구는 3문장, 120자 이하(test-codex 규칙).

## 9. 결정론

- 기본 맵: `rand()` 순서 불변, `lanternStats`, `records`, `bot.summary`에 키 추가 없음, 새 분기는 `map !== 'marsh'`에서만.
- autotest: `&map=gloom`(자동 검사에서만, 해금 건너뜀). 결과 JSON의 `map`, `mapRule`은 기본 맵이면 넣지 않는다. STRICT에 두 키를 더한다.
- 새 프로필: `gloom`(`autotest=120&bot=1&seed=8&map=gloom&start=60`), `gloom-rounds`(`autotest=60&rounds=2&dieat=20&seed=9&map=gloom`, 다음 판에서 값이 돌아오는지).

## 10. 구현 단계 (커밋마다 `node tools/check.js` 통과)

1. 문서: 이 파일과 DECISIONS.md.
2. 데이터와 런타임(동작 변화 없음): `js/data/maps.js`, `js/maps.js`, `index.html`, `config.js`(params.map), `game.js`(run.map, begin). 새 시험 `tools/test-maps.js`(begin gloom 뒤 begin marsh가 원래 값과 깊은 비교로 같음, events 없음, waves 15줄)를 check.js에 등록. 기존 9개 프로필 전체 통과.
3. 규칙: `braziers.js`, `spawner.js`(prepare가 맵 waves를 읽음), `autotest.js`, `determinism.js`(STRICT, 새 프로필 2개 record).
4. 그림: `render.js`. 기본 맵 스냅샷은 화소 단위로 같아야 한다.
5. 저장과 화면: `storage.js`, `ui.js`, `game.js`(prevBest). 360x640, 412x915, 가로에서 TITLE, PAUSED, RESULT 스냅샷.
6. 서버: `game_api.py`(V8, parse_run, process_run), `server/tests/test_maps.py`, `account.js`, `e2e-account.py`에 그믐 숲 한 판.
7. 도감: `data/codex.js`, `systems/codex-watch.js`, `test-codex.js`.
8. 밸런스와 릴리스: `balance.js --query "&map=gloom" --jobs 4`(Chrome 5개 이하), 수치 조정 뒤 `record --profile gloom`. 서버를 먼저 배포한다.

## 11. 위험

- 표 덮어쓰기에서 키가 빠지면 그믐 숲 값이 다음 기본 판에 남는다. `test-maps.js`와 `gloom-rounds`로 막는다.
- 작은 세로 화면에서 홈 줄이 늘면 대표 그림이 줄어든다. 360x640 스냅샷으로 확인한다.
- 봇이 봉화를 찾지 않으면 측정이 실제보다 어렵게 나온다.

## 12. 구현 결과와 정한 것

확인 필요였던 세 가지의 답과, 구현하며 보수적인 쪽으로 정한 것이다.

1. 해금 판정의 승리 횟수는 이 기기의 `LW.records.wins`와 로그인 계정의 서버 기록 사본 중 큰 값이다(`LW.maps.wins()`). 도감과 같은 방식이고 새 저장 필드는 없다.
2. 새 맵 판(unranked, reason `map`)도 유물 상자 드롭과 불씨, 빛 보상을 받는다. 순위표와 최고 기록만 뺀다. `test_maps.py`가 드롭을 확인한다.
3. 감소 수치(0.5에서 0.9, 하한 30%, 반경 200)와 봉화 간격 30초는 설계 값 그대로 두었다. 봇 4판(시드 1~4, 봇 모드 1)은 그믐 숲 완주 3/4(사망 4:47 한 판), 기본 맵 4/4였다. 평균 진화는 3.8 대 5, 불씨 평균은 335 대 415, 켠 봉화는 9.8 대 7이다. 더 어렵지만 깨진 수준은 아니라서 조정하지 않았다. 사람 판 기준 측정은 하지 않았다.
4. 요약(`buildSummary`)의 `map`은 기본 맵이 아닐 때만 넣는다. 서버는 모르는 id도 `map` 판으로 순위에서 뺀다.
5. 맵 판에는 시작 표를 붙이지 않고 돌려놓는다(성장 판, 유물 판과 같다).
6. 그믐 숲 판은 최상위 기록 중 레벨, 판 수, 승리만 올리고(최고 시간과 처치는 서버 기본 맵 기록에 섞이지 않게 올리지 않는다, 2026-12-07 리뷰) `byDiff`는 건너뛴다. 맵별 기록은 `lanternwake.v1.maprec`에 따로 둔다. 기존 기록과 `records` 키는 바뀌지 않는다.
7. 오늘의 도전 판은 항상 기본 맵이다. 요약에 `daily`와 `map`이 함께 오면 서버가 range 오류로 거절한다.
8. 도감 `road_gloom`은 새 그림을 그리지 않고 봉화 그림을 빌린다(`art: 'brazier'`). 새 그림은 다음에 그린다. `note_11`은 `evalNotes`가 아니라 `codex-watch`의 판 끝에서 연다(그믐 숲에서 이겼을 때).
9. 홈 화면의 맵 줄은 맵이 잠겨 있으면 나오지 않아 기본 화면이 예전과 화소 단위로 같다. 360x640에서는 줄이 생길 때만 대표 그림 최소 크기를 88로 둔다.
10. `sw.js`의 ASSETS에는 새 파일(`js/data/maps.js`, `js/maps.js`)이 아직 없다. 릴리스 때 `tools/release.js`가 다시 쓴다. 이 브랜치에서는 실행하지 않았다.
11. 맵별 순위는 이번 범위가 아니다(7장 그대로).
