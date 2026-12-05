# DESIGN-132-BOARDS: 난이도별 순위(A)와 오늘의 도전(B)

- 작성 기준: main `85ff228`(판 요약에 `diff` 추가까지 반영), 2026-12-05.
- 읽은 것: `server/game_api.py` 전체, `server/bounds.json`, `server/tests`의 목록과 `support_runs.py`, `test_difficulty.py`, `js/account.js`, `js/net.js`, `js/storage.js`, `js/game.js`, `js/config.js`, `js/util.js`, `js/systems/spawner.js`, `js/systems/levelup.js`(일부), `js/data/waves.js`, `js/data/lantern.js`, `js/ui.js`의 홈, 결과, 설정, 순위 부분, `tools/gen-bounds.js`, `deploy/install-game.sh`, DESIGN-ACCOUNT 6장, DESIGN-META 6장, DESIGN-140-CODEX 0, 5, 6, 8, 9장, REFACTOR-ESM 0, 4.2, 6장, DECISIONS.md 끝부분, PRIVACY.md.
- 측정하지 않았다. 코드에서 확인하지 못한 값은 "확인 필요"로 적었다.

## 0. 요약

**결정 (A):** 순위표 키를 `best.board` 문자열에 담아(`time`, `time.easy` 등) 난이도 4개를 나눈다. 스키마는 `runs.diff` 열 하나만 더하고(V5), 1.3.3으로 낸다.

**결정 (B):** 오늘의 도전은 한국 시간 자정 기준이다. 서버가 날짜마다 시드와 변형자를 정해 DB에 고정한다. 로그인 필요, 맨몸 강제, 중간 난이도 고정, 시도 무제한에 최고 기록 1개다. 도감(1.4.0) 다음에 1.5.0으로 낸다.

**근거:**
- `best`는 `runs`에서 다시 만들 수 있는 표다. 키를 `board` 문자열에 담으면 `best` 표를 다시 만들 필요가 없다. 옛 서버 코드로 되돌려도 `time`, `kills` 행만 읽으므로 중간 난이도 순위가 그대로 맞는다.
- 같은 키 방식이 하루 순위(`time.d20261206`)에도 그대로 쓰인다. 순위 함수(`rank_of`, `update_best`, 캐시)를 한 벌만 둔다.
- 지금 HEAD는 모든 난이도 판을 한 보드에 `ranked`로 올린다(2.1). A보다 먼저 막아야 한다.
- B는 판 로직(`rand` 시드, 레벨업 난수)을 건드린다. REFACTOR-ESM의 R0(결정론 안전망) 뒤에 넣으면 "일반 판이 바뀌지 않았다"를 `stateHash`로 확인할 수 있다.

**용어:**

| 말 | 뜻 |
|---|---|
| 구획 | 순위표를 나누는 단위. 난이도 4개와 "오늘" |
| 보드 키 | `best.board`에 넣는 문자열. 구획과 보드 종류를 합친 값 |
| 변형자 | 오늘의 도전에만 붙는 규칙 하나. 판 시작 때 정해지는 상수다 |
| 도전 날짜 | 한국 시간 기준 `YYYY-MM-DD` 문자열 |

## 1. 현재 구조와 제약

- 서버 판 처리: `parse_run`(1357행)이 `diff`를 읽고 `r["diff"]`에 둔다. `process_run`(1526행)은 `diff`를 판정과 저장에 쓰지 않는다. `runs`에 `diff` 열이 없다.
- 순위: `best(user_id, board, run_id, v1, v2, achieved_at)`, 기본 키 `(user_id, board)`. `board`는 `time`, `kills` 두 값이다. `update_best`(1438행), `rank_of`(1418행), `user_ranks`(1408행), `h_leaderboard`(1856행), `find_suspects`(1929행), `rebuild_best`(1447행)가 이 두 값을 직접 쓴다.
- 마이그레이션: `MIGRATIONS` 목록(235행). `Db.migrate`가 단계마다 한 트랜잭션으로 올리고, 올리기 전에 `<DB>.v<ver>.bak` 사본을 만든다. `install-game.sh`는 서버 코드가 바뀌면 백업, 교체, 헬스 체크, `rebuild-best`, `rebuild-meta` 순서로 돈다.
- bounds: `kpmMax`는 분마다 11900이다. 근거는 중간 난이도 봇 최댓값 9191에 1.3을 곱한 값이다(DECISIONS 2026-12-05). `tools/gen-bounds.js`의 `readManual`은 `kpmMax`, `minRankedVersion` 두 키만 보존한다. 새 수동 키를 넣으면 다시 만들 때 사라진다.
- 스폰: `spawner.js`가 시야 안 적이 `minAlive`보다 적으면 모자란 수의 절반을 그 스텝에 채운다. 분당 처치의 상한은 스폰 표가 아니라 처치 능력이 정한다(DESIGN-META 6.3).
- 난수: `js/util.js` 16행의 `rng`는 페이지를 열 때 한 번만 시드한다. 판마다 다시 시드하는 함수가 없다. `LW.rand` 하나를 스폰, 무기, 아이템, 봉화, 레벨업 카드가 함께 쓴다.
- 클라이언트 순위: `A.boards = { time, kills }`, `fetchBoard(board)`, 저장 키 `lanternwake.v1.board`. 순위 화면은 구획 선택 한 줄(생존 시간, 처치 수)이다.
- 표(ticket): 미리 5장을 받아 두고 14일 유효. 서버는 미사용 표가 6장을 넘으면 가장 오래된 것을 지운다.
- 작업 트리에 `js/ui.js`의 미커밋 변경이 있다(난이도 작업 중인 coder). A의 UI 단계는 그 커밋 뒤에 시작한다.

## 2. (A) 난이도별 순위

### 2.1 먼저 고칠 것 (1.3.2 릴리스 전, 필수)

- `server/tests/test_difficulty.py`의 `test_allowed_diffs_parse_and_rank_for_now`가 보여 주듯, HEAD에서는 쉬움 판도 `ranked`가 되어 하나뿐인 보드에 오른다. `js/account.js` 275행과 349행도 성장 판만 표를 빼고 난이도는 보지 않는다. `js/config.js` 75행의 주석("순위에는 중간 난이도 판만 오른다")과 다르다.
- `runs`에 `diff`가 저장되지 않아, 이 상태로 1.3.2가 나가면 그 사이 쌓인 쉬움 판을 나중에 가려낼 수 없다.
- 고칠 방법(1.3.2에 넣는다):
  - 서버 `process_run`의 `grown` 가지 다음에 `elif r["diff"] != "normal": status, reason = "unranked", "difficulty"`.
  - 클라이언트 `account.js`의 `onRunStart`, `onRunEnd`에서 `diff !== 'normal'`이면 표를 쓰지 않고 풀로 돌려놓는다. `REASON.difficulty = '순위 제외: 중간 난이도만 순위에 올라요'`.
  - 테스트 이름과 기대값을 `unranked`, `difficulty`로 바꾼다.
- 쉬움의 `kpm` 상한도 1.3.2 전에 봐야 한다(2.5). `rejected`가 되면 그 판의 기록과 불씨를 모두 잃는다.

### 2.2 스키마 선택

| 선택지 | 장점 | 단점 |
|---|---|---|
| a. `best`에 `diff` 열을 더하고 기본 키를 `(user_id, board, diff)`로 | 열 이름이 뜻과 같다 | SQLite는 기본 키를 못 바꿔 표를 새로 만들고 옮겨야 한다. 옛 코드로 되돌리면 `WHERE user_id=? AND board=?`가 여러 행을 만나 순위가 틀린다. B에서 날짜 키를 또 더해야 한다 |
| b. `board` 문자열에 구획을 담는다 (추천) | `best`를 건드리지 않는다. 기존 행(`time`, `kills`)이 그대로 중간 난이도다. 옛 코드로 되돌려도 맞다. `best_rank` 색인이 그대로 쓰인다. B의 하루 순위도 같은 방식이다 | 키를 만드는 함수 한 곳을 반드시 거쳐야 한다 |
| c. 난이도마다 표를 따로 | 없음 | 표와 코드가 4벌 |

결정: b. DESIGN-META 6.1이 "`best.board`가 TEXT라서 값을 더하면 된다"고 남겨 둔 길이다.

- 보드 키 규칙: 중간은 `time`, `kills`. 나머지는 `time.easy`, `kills.easy`, `time.hard`, `kills.hard`, `time.hell`, `kills.hell`. 하루 순위는 `time.dYYYYMMDD`(B).
- 함수: `board_key(board, diff="normal", day=None)`. 문자열을 직접 이어 붙이는 코드는 이 함수뿐이어야 한다.

### 2.3 마이그레이션 V5

```sql
ALTER TABLE runs ADD COLUMN diff TEXT NOT NULL DEFAULT 'normal';
```

- `MIGRATIONS`에 `SCHEMA_V5`로 더한다. 옛 판은 모두 `normal`이 된다. 2.1의 가드가 1.3.2에 들어가야 이 값이 사실과 맞는다.
- 백업은 지금 장치 두 겹을 그대로 쓴다. `Db.backup_before_migrate`가 `game.db.v4.bak`를 만들고, `install-game.sh` 4단계가 `/srv/stack/backups/game-<시각>.db`를 남긴다. 배포 스크립트는 고치지 않는다.
- 되돌리기: 옛 코드(V4)는 `user_version`이 5여도 그대로 뜬다(`range(ver, len(MIGRATIONS))`가 빈 범위). `INSERT`가 `diff`를 안 넣어도 기본값이 들어간다.
- `process_run`의 `INSERT`에 `diff`를 더한다.

### 2.4 판정, best, rebuild-best

- 순위 조건은 그대로다(검사 통과, 버전, 30초 이상, 맨몸, 유효한 표). 통과한 판은 자기 난이도 보드 두 개에만 오른다. 2.1의 `difficulty` 가드는 A에서 지운다.
- `update_best(c, user_id, run_id, time_ms, kills, at, diff)`: 보드 키 두 개를 만들어 지금 로직을 그대로 돈다.
- `user_ranks(c, user_id, diff)`: 그 난이도의 `{time, kills}`를 돌려준다.
- `rebuild_best`: `SELECT`에 `diff`를 더하고 판마다 `update_best(..., r["diff"])`를 부른다. `DELETE FROM best`는 그대로다. 배포 때 자동으로 한 번 돌므로 따로 할 일이 없다. V5는 `best`를 비우지 않아서 `rebuild-best`가 실패해도 중간 난이도 순위는 남는다.
- `find_suspects`: 1위 조회를 난이도 4개에 대해 돌고, `kpm_top`의 상위 0.1% 기준도 난이도별로 따로 잡는다. 섞으면 쉬움 판만 걸린다.
- 남는 허점: 고친 클라이언트가 쉬움으로 하고 `diff`를 빼서 올리면 중간 보드에 오른다. `grow: 0` 허점과 같은 종류이고 `suspects`, `hide`, `ban`으로 다룬다.

### 2.5 bounds 검사와 난이도

| 검사 | 쉬움(체력 0.7, 피해 0.6) | 어려움, 지옥 | 조치 |
|---|---|---|---|
| `range`, `win`, `dawn`, `shape`, `events` | 영향 없음. 시간표, 엘리트, 보스 수가 같다 | 없음 | 없음 |
| `xp` | 영향 없음. 처치당 경험치 상한 5, 엘리트 20, 보스 100이 그대로다. 처치가 늘면 상한도 같이 는다 | 없음 | 없음 |
| `kpm` | 있음. 체력이 0.7이면 같은 화력으로 최대 1/0.7 = 1.43배 빨리 잡는다. 봇 최댓값 9191 x 1.43 = 약 13100으로 지금 상한 11900을 넘을 수 있다 | 처치가 줄어 여유가 커진다 | 아래 |
| 레벨 상한 200 | 처치가 늘어 레벨이 오른다. 중간 봇이 처치 3만에 레벨 59~81이라 200과는 멀다 | 없음 | 측정 때 최고 레벨도 같이 본다 |
| `elapsed` | 없음 | 없음 | 없음 |

`kpm` 조치:
- `bounds.json`에 수동 키 `kpmMaxByDiff`를 더한다. 예: `{"easy": [15개]}`. 없는 난이도는 `kpmMax`를 쓴다. 전체 `kpmMax`를 올리지 않는 이유는 중간 보드의 검사가 느슨해지기 때문이다.
- `Bounds.kpm_for(diff)`를 만들고 `check_run`의 1345행이 이것을 쓴다.
- `tools/gen-bounds.js`의 `readManual`이 `kpmMaxByDiff`를 보존하게 고친다. 같은 커밋에서 해야 `test_bounds.py`가 깨지지 않는다.
- 값은 측정으로 정한다(확인 필요 1). 규칙은 DESIGN-META 6.3과 같다: `ceil(봇 최댓값 x 1.3 / 100) x 100`. 측정 전 임시값은 `ceil(9191 x 1.43 x 1.3 / 100) x 100 = 17100`이다. 클라이언트 `kpm` 버퍼(Uint16, 65535)와 서버 형식 검사 안이다.
- 측정 명령(runner, Chrome 동시 5개 이하): `node tools/balance.js --mode 1 --seeds 1,2,3 --jobs 4 --query "&diff=easy&char=<id>"`를 캐릭터 4개에 돌리고, 결과를 `python tools/check-bot-runs.py`에 넣는다.

### 2.6 API

- `GET /api/leaderboard?board=time|kills&diff=easy|normal|hard|hell&limit=N`
  - `diff`가 없으면 `normal`이다. 옛 클라이언트는 지금과 같은 응답을 받는다. 모르는 값은 400.
  - 응답에 `"diff"`를 더한다. `entries`, `me`의 모양은 그대로다.
  - 캐시 `app.boards`의 키를 보드 키로 바꾼다. 항목은 최대 8개다.
- `POST /api/runs` 결과: `rank`는 그 판의 난이도 보드 순위다. 결과에 `"diff"`를 더한다. `diff`를 안 보내는 옛 클라이언트는 중간이라 지금과 같다.
- `duplicate` 응답의 `rank`도 저장된 `runs.diff`로 구한다.

### 2.7 클라이언트

`js/account.js`:
- `A.boards`를 보드 키로 찾는 객체로 바꾼다. `A.boardKey(board, diff)`는 서버와 같은 규칙이다. 저장본(`lanternwake.v1.board`)의 기존 `time`, `kills`는 그대로 중간이다.
- `A.fetchBoard(board, diff)`. 순위 화면에 들어올 때 고른 난이도의 두 보드만 받는다. 난이도를 바꾸면 그 두 보드가 30초 넘게 묵었을 때만 받는다. 서버 제한(IP당 분당 30회) 안이다.
- `rebuildBoards`, `invalidateBoards`, 658행의 초기화가 `['time', 'kills']` 대신 저장본의 키 전체를 돈다.
- `lineOf`: 중간이 아니면 `'순위 반영(쉬움): 생존 3위, 처치 5위'`처럼 난이도 이름을 넣는다.
- 2.1의 표 가드를 지운다.

`js/ui.js` 순위 화면:
- `rank.diff`를 더한다. 순위 화면에 들어올 때 `LW.settings.difficulty`로 맞춘다.
- 구획 선택을 두 줄로 둔다. 첫 줄은 난이도(A는 4칸, B에서 맨 앞에 "오늘"이 붙어 5칸), 둘째 줄은 지금의 생존 시간, 처치 수다.
- 크기: `cw = min(mn.w - 40, 520)`. 폭 360px 기기는 450 단위에 scale 0.8이라 `cw` 410, 5칸이면 칸 폭 82 단위(65 CSS px)다. 높이는 `h44 = max(MIN, 44)`로 55 단위(44 CSS px)다.
- 두 줄의 터치 영역이 겹치지 않게 둘째 줄의 y를 첫 줄에서 `h44 + 4` 내린다. `rank.top`도 그만큼 내려간다. 폭 360px 세로 화면에서 목록이 약 1.2줄 줄어든다.
- 가로 화면에서 `cw >= 500`이면 한 줄에 나란히 둔다(난이도 62%, 보드 종류 38%, 사이 8). 915x412는 scale 약 0.92라 5칸의 칸 폭이 약 57 CSS px다.
- 버튼 id: `rk_easy`, `rk_normal`, `rk_hard`, `rk_hell`(B에서 `rk_today`). `ui.act`가 `rank.diff`를 바꾸고 스크롤을 0으로 돌리고 `fetchBoard`를 부른다.
- 키: 숫자 1~4(B에서 1~5)로 구획, 좌우는 지금처럼 보드 종류.
- `rkStat`, `rkMe`의 캐시 비교에 보드 키를 쓴다. 그리는 중에 문자열을 만들지 않는 지금 규칙을 지킨다.
- 내 순위 띠 문구: `'아직 순위에 오른 기록이 없어요'`는 구획별로 그대로 쓴다.

### 2.8 개인 최고 기록(로컬 records)

| 선택지 | 장점 | 단점 |
|---|---|---|
| 하나로 둔다 | 변경 없음 | 쉬움으로 완주하면 홈 카드가 10:00에 고정되고, 다른 난이도에서 "최고" 표시가 뜨지 않는다 |
| 난이도별 최고를 로컬에만 더한다 (추천) | 고른 난이도의 최고와 신기록 표시가 맞다. 서버와 해금 로직을 건드리지 않는다 | 저장 형식에 칸이 하나 는다. 새 기기에서는 비어 있다 |
| 서버 `records`도 난이도별로 | 기기 사이에 이어진다 | 스키마, 가져오기(`/api/me/import`), 동기화를 모두 고친다 |

결정: 로컬에만 난이도별 최고를 더한다.

- `LW.records`에 `byDiff`를 더한다. 모양은 `{ easy: {bestTime, bestKills, bestLevel}, normal: {...}, hard: {...}, hell: {...} }`.
- 지금의 최상위 칸(`bestTime` 등)은 "모든 난이도 통합 최고"로 남긴다. 캐릭터 해금(`LW.charUnlocked`), 계정 가져오기, 서버 `records`가 이 값을 쓰므로 고치지 않는다.
- 첫 로딩 때 `byDiff.normal`을 최상위 값으로 채운다. 1.3.2 이전 판은 모두 중간이기 때문이다.
- `LW.commitProgress`, `LW.finishRun`이 `g.diff`의 칸도 올린다. `g.prevBest`, `g.newBest`는 `byDiff[g.diff]`와 비교한다.
- 홈 기록 카드(`ui.refreshBest`)는 `byDiff[settings.difficulty]`를 보인다. 난이도를 바꾸면 다시 만든다.
- `storage.js`의 `load`는 `typeof`만 맞춰 보므로 `byDiff`는 읽은 뒤 숫자 칸만 다시 걸러 담는다(`load2`와 같은 방식).
- 오늘의 도전 판은 `byDiff`를 올리지 않는다(3.6).

## 3. (B) 오늘의 도전

### 3.1 규칙 결정

| 항목 | 결정 | 근거 |
|---|---|---|
| 날짜 기준 | 한국 시간 자정. 서버가 `(now + 9시간)`의 날짜로 계산한다 | 사용자가 한국에 있다. 한국은 서머타임이 없어 계산이 고정이다. 기기 시계를 믿지 않는다 |
| 시도 횟수 | 무제한, 그날 최고 기록 1개 | 1회 제한은 전화, 앱 종료, 통신 끊김이 곧 하루 실패다. 1회를 지키려면 표 발급 때 횟수를 세야 하고 버린 판 처리가 복잡하다. 사용자가 적어 판 수가 많은 쪽이 낫다. 보상은 하루 1회라 반복 이득이 없다 |
| 맨몸 | 강제 | 조건이 같아야 한다. 순위 검사(`grow > 0`이면 제외)와 bounds 보정이 맨몸 기준이다 |
| 난이도 | 중간 고정 | 변형자가 난이도 역할을 한다. 구획이 날짜 x 난이도로 갈라지면 보드가 빈다 |
| 캐릭터 | 자유. 변형자 "정해진 등불지기"인 날만 고정 | 캐릭터는 검사식을 바꾸지 않는다(DESIGN-ACCOUNT 6.2) |
| 로그인 | 필요 | 도전 날짜에 묶인 표가 부정 방지의 기준이다. 게스트용 경로(표 없는 시작, 게스트 판 올리기)를 따로 만들지 않는다 |
| 오프라인 | 시작할 수 없다. 판 도중에 끊기면 끝까지 하고 연결되면 올린다(마감 뒤 6시간까지) | 시드와 표를 서버에서 받아야 한다 |
| 순위 값 | 보드 하나. 생존 시간 내림차순, 같으면 처치 수, 같으면 먼저 달성 | 지금 `time` 보드 규칙과 같다. 하루 보드를 둘로 나누면 빈다 |
| 보관 | 하루 순위는 지난 7일까지 조회. `best`의 하루 행은 8일 뒤 지운다. `runs`와 `daily_days`는 남긴다 | `runs`는 `rebuild-best`, `rebuild-meta`의 원본이다 |
| 보상 | 그날 처음 순위에 오른 60초 이상 판에 불씨 60(승리 보너스와 같은 값) | 하루 1회. `dailyCoinCap` 10000 안에서 준다 |

### 3.2 시드와 변형자 정하기

- 키: `daily_key = HMAC-SHA256(pepper, "lw-daily-v1")`. pepper를 직접 쓰지 않고 용도별 키를 만든다. 새 비밀 파일이 없다.
- `h = HMAC-SHA256(daily_key, day)`.
  - `seed = h[0:4]`를 부호 없는 32비트 정수로. 0이면 1.
  - 변형자: `bounds.daily.mods`에서 최근 3일에 쓴 것을 뺀 목록의 `h[4:8] % 길이`번째. 남은 것이 없으면 전체 목록에서 고른다.
  - 변형자가 `fixedchar`이면 `char = 정렬한 bounds.chars[h[8] % 개수]`.
- HMAC을 쓰는 이유: 공개 해시면 내일의 시드를 미리 계산해 연습할 수 있다.
- 그날 처음 조회될 때 `daily_days`에 `INSERT OR IGNORE`하고, 이후에는 그 행을 읽는다. 배포로 변형자 목록이 바뀌어도 오늘의 규칙이 도중에 바뀌지 않는다. 지난 날짜의 규칙도 이 표로 보여 준다.

### 3.3 변형자 후보

모든 변형자는 판 시작 때 `g.mod`의 상수로 정해진다. 난수를 더 쓰지 않는다. 표의 "bounds"는 서버 검사에 주는 영향이다.

| id | 이름 | 효과 | 적용 위치 | bounds |
|---|---|---|---|---|
| `swift` | 빠른 그림자 | 적 이동 속도 x1.25 | `g.spdMul`에 곱한다. 새 코드 없음 | 없음 |
| `tough` | 단단한 그림자 | 적 체력 x1.3 | `g.hpMul`에 곱한다. 새 코드 없음 | 없음. 처치가 준다 |
| `sharp` | 날 선 밤 | 적이 주는 피해 x1.5 | `g.dmgMul`에 곱한다. 새 코드 없음 | 없음 |
| `thinwick` | 짧은 심지 | 최대 불 x0.6 | `player.js` `recomputeStats` 끝 | 없음 |
| `oneblade` | 한 자루 | 무기 칸 1개. 시작 무기만 키운다 | `levelup.js` `buildPool`의 `LW.WEAPON_SLOTS` 비교 | 없음. 처치가 준다 |
| `nomagnet` | 무딘 손 | 보석 끌어오는 거리 x0.4, 자석종이 나오지 않는다 | `player.js`, `pickups.js` `breakCandle`(자석종 자리는 기름) | 없음. 경험치가 준다 |
| `nooil` | 마른 등잔 | 등잔 기름이 떨어지지 않는다. 레벨업 회복 카드는 남는다 | `LW.dropOil`, `breakCandle` | 없음 |
| `elite` | 사나운 우두머리 | 엘리트 체력 x2 | `enemies.js` `makeElite` | 없음. 엘리트 수는 그대로다 |
| `slowgrow` | 더딘 불씨 | 경험치 요구량 x1.25 | `g.xpNeed` 계산 | 없음. 레벨이 낮아져 `xp` 검사 여유가 커진다 |
| `fixedchar` | 정해진 등불지기 | 모두 같은 캐릭터로 한다. 해금을 건너뛴다 | `characters.js` `forcedId()`에 도전 중 캐릭터를 더한다 | 없음. 서버가 `char` 일치만 본다 |
| `beacons` | 봉화의 밤 | 봉화가 15초부터 30초 간격으로 선다(기본 40초, 55초) | `braziers.js`의 타이머 | 확인 필요 2. 빛 터짐 처치가 늘어 `kpm`이 조금 오른다 |
| `thieves` | 도둑 떼 | 심지 도둑 간격 x0.6 | `spawner.js` `thiefStep` | 확인 필요 2. 적이 늘어 처치가 조금 는다(도둑 경험치 3은 상한 5 안) |

검사를 깨는 종류와 조정 방법(1.5.0에는 넣지 않는다):
- 처치를 빠르게 하는 것(적 체력 감소, 내 피해 증가, 스폰 증가): `kpm`을 넘는다. 넣으려면 `js/data/daily.js`의 그 변형자에 `kpmMul`을 적는다. `gen-bounds.js`가 `bounds.daily.kpmMul`로 옮기고, 서버는 `kpm_for("normal") x kpmMul`로 검사한다. 값은 봇 측정으로 정한다.
- 경험치를 늘리는 것(요구량 감소, 보석 값 증가): `xp` 검사를 넘는다. 서버 `xpToReach`를 변형자별로 줄여야 하므로 넣지 않는다.
- 엘리트나 보스를 더 부르는 것, 판 시간을 바꾸는 것: `events`, `win`을 넘는다. 넣지 않는다.

출시 묶음: 위 12개 중 `beacons`, `thieves`를 뺀 10개로 시작한다. 두 개는 측정 뒤 목록에 더한다.

### 3.4 결정론

- `js/util.js`에 더한다.
  - `LW.seedRun(seed)`: `rng`를 `mulberry32(seed)`로, 카드 난수를 `mulberry32(seed ^ 0x9E3779B9)`로 바꾼다. `LW.seedRun(null)`은 페이지를 열 때 만든 원래 `rng`로 되돌리고 카드 난수를 없앤다.
  - `LW.randCard()`: 카드 난수가 있으면 그것을, 없으면 `rng`를 부른다.
- `js/systems/levelup.js`의 91, 185, 200행 `LW.rand()`를 `LW.randCard()`로 바꾼다.
- 일반 판은 카드 난수가 없어 `randCard`가 같은 `rng`를 같은 순서로 부른다. 호출 순서와 값이 지금과 같다.
- 도전 판에서 카드 난수를 나누는 이유: `LW.rand` 하나를 스폰과 무기가 같이 써서, 플레이가 조금만 달라도 첫 레벨업 카드가 달라진다. 카드 흐름을 따로 두면 "같은 선택을 하면 같은 카드가 나온다"가 성립한다.
- `g.newRun`은 도전 판이면 맨 처음에 `LW.seedRun(seed)`를 부른다. 일반 판은 직전 판이 도전 판이었을 때만 `LW.seedRun(null)`을 부른다. 자동 검사(시드 고정)의 일반 판은 `seedRun`을 부르지 않는다.
- `g.mod`는 고정 칸을 가진 객체 하나다. `newRun`에서 값만 다시 채운다. 갱신 루프에서 새 객체를 만들지 않는다. 배율이 1인 칸은 지금의 `if (g.hpMul !== 1)` 방식으로 건너뛴다.
- 자동 검사용 매개변수: `&daily=<변형자 id>`(서버 없이 그 변형자와 `seed`로 도전 판을 연다, cheat로 센다).
- 확인 방법(runner): 같은 시드의 일반 판 봇 결과가 변경 전후로 같아야 한다. R0이 있으면 `tools/determinism.js check`, 없으면 `tools/smoke.sh`의 결과 JSON(`kills`, `level`, `weapons`, `dmgBySlot`)을 시드 1, 2, 3으로 비교한다.

### 3.5 서버

마이그레이션 V6:

```sql
ALTER TABLE runs ADD COLUMN daily TEXT NOT NULL DEFAULT '';
ALTER TABLE tickets ADD COLUMN daily TEXT NOT NULL DEFAULT '';
CREATE TABLE daily_days (
  day        TEXT PRIMARY KEY,
  seed       INTEGER NOT NULL,
  mod        TEXT NOT NULL,
  char       TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX runs_daily ON runs(user_id, daily) WHERE daily <> '';
```

- 옛 코드로 되돌려도 새 열은 기본값으로 채워진다.

`bounds.json`의 `daily` 영역:
- 자동(`gen-bounds.js`가 `js/data/daily.js`에서 만든다): `mods`(켜진 변형자 id 목록), `kpmMul`.
- 수동(`readManual`이 보존): `minVersion`("1.5.0"), `bonus`(60), `bonusMinMs`(60000), `graceSec`(21600), `keepDays`(7).
- `daily` 영역이 없으면 기능이 꺼진 것으로 읽는다(`meta` 영역과 같은 방식). 옛 고정본으로 도는 테스트가 그대로 통과한다.

API:
- `GET /api/daily` (로그인 선택): `{ day, mod, char, endsAt, now, bonus, total, me }`. `me`는 로그인했을 때 `{ rank, timeMs, kills, bonusPaid }`. 시드는 주지 않는다. 요청 제한은 `board` 버킷을 같이 쓴다. 기능이 꺼져 있으면 404.
- `POST /api/runs/tickets { count: 1, daily: "<day>" }` (로그인 필수): `day`가 서버의 오늘이 아니면 409 `daily_changed`. 맞으면 `tickets.daily = day`, 만료는 `그날 끝 + graceSec`인 표 1장과 `daily: { day, seed, mod, char }`를 돌려준다.
  - 미사용 표 상한 6장은 `daily = ''`인 표만 센다. 도전 표는 사용자당 미사용 2장까지 두고 넘으면 오래된 도전 표를 지운다. 미리 받아 둔 일반 표가 밀려 지워지지 않게 하려는 것이다.
- `GET /api/leaderboard?day=<day>`: `board`는 `time`만. `day`는 오늘부터 `keepDays`일 전까지, 밖이면 400. `diff`와 같이 오면 400. 응답에 `day`, `mod`, `total`을 더한다.
- `POST /api/runs`의 판 요약에 `daily: { day, seed, mod }`(선택)를 더한다.

`process_run`의 도전 판 처리(요약에 `daily`가 있을 때):

| 순서 | 조건 | 결과 |
|---|---|---|
| 1 | `daily` 형식 오류, 또는 `diff`가 `normal`이 아님 | `rejected`, `range` |
| 2 | `daily_days`에 그 날짜가 없음, `seed`나 `mod`가 다름, `fixedchar`인데 `char`가 다름 | `rejected`, `daily` |
| 3 | `check_run` (`kpm`은 `kpm_for("normal") x kpmMul`) | 지금과 같음 |
| 4 | 게스트, 버전이 `daily.minVersion` 미만, 30초 미만, `grow > 0` | 지금과 같은 `unranked` 사유 |
| 5 | 표가 없거나, 이미 썼거나, `tickets.daily`가 그 날짜가 아님 | `unranked`, `no_ticket` |
| 6 | 표 만료(그날 끝 + 6시간) | `unranked`, `ticket_expired` |
| 7 | `elapsed` 실패 | `rejected`, `elapsed` |
| 8 | 통과 | `ranked`. 보드 키 `time.dYYYYMMDD`에만 올린다. 난이도 보드에는 올리지 않는다 |

- 반대 방향도 막는다. 요약에 `daily`가 없는데 표의 `daily`가 비어 있지 않으면 `no_ticket`이다.
- `runs.daily`에 날짜를 저장한다(순위 밖이어도 저장).
- 결과: `rank`는 `{ "time": n }`, `daily`는 날짜, 보상을 줬으면 `bonus`.
- 서버 `records`는 일반 판처럼 올린다(통합 최고).

보상:
- 조건: 도전 판이 `ranked`이고, `time_ms >= bonusMinMs`이고, 같은 사용자, 같은 날짜에 이 조건을 채운 앞선 판이 없다.
- `pay_run`이 식으로 계산한 불씨에 `bonus`를 더한 뒤 하루 상한을 적용하고 `runs.coins`에 적는다.
- `rebuild_meta`도 같은 규칙으로 다시 계산한다. 제출 순서로 돌면서 날짜별로 첫 판에만 더한다. 표나 열을 따로 두지 않으므로 여러 번 돌려도 결과가 같다.

보관:
- `App.cleanup`에 `DELETE FROM best WHERE board LIKE 'time.d%' AND board < 'time.d<오늘 - 8일>'`을 더한다.
- `rebuild_best`는 `runs.daily`가 보관 기간 안인 판만 하루 보드에 넣는다.
- `set_run_hidden`은 지금처럼 `rebuild_best(user_id)`를 부르므로 하루 순위에서도 빠진다.

부정 방지의 범위:
- 서버가 확인하는 것: 표가 그날 발급됐고 그 사용자의 것이며 한 번만 쓰였다. 판 길이만큼 실제 시간이 흘렀다. 요약의 시드와 변형자가 서버 값과 같다. 통계가 bounds 안이다.
- 확인하지 못하는 것: 클라이언트가 실제로 그 시드와 변형자로 돌렸는지. 입력 기록을 받아 다시 돌려 보는 검증은 서버 1대, 비용 0 조건에서 하지 않는다. 지금의 `suspects`, `hide`, `ban`으로 다룬다.

### 3.6 클라이언트

새 파일:
- `js/data/daily.js`: `LW.DAILY = { mods: { id: { name, desc, 배율 칸들, kpmMul, on } }, order: [...] }`. 브라우저 전역을 쓰지 않는다(`gen-bounds.js`가 읽는다).
- `js/daily.js`: 서비스 모듈. `fetch()`(`GET /api/daily`), `state`(오늘 정보, 서버 시계와의 차이, 문구 캐시), `start()`(표 요청 뒤 판 시작), `leftStr()`(남은 시간 문자열, 초가 바뀔 때만 다시 만든다). 통신과 시계는 인자로 받는다(REFACTOR-ESM R4의 공장 함수로 바꾸기 쉽게).

`js/game.js`:
- `g.daily`(없으면 null, 있으면 `{ day, seed, mod, char }`)와 `g.mod`.
- `g.start(daily)`와 `g.newRun(daily)`. 도전 판이면 순서대로 `LW.seedRun(seed)`, `LW.meta.begin(null, true)`(맨몸), `g.diff = 'normal'`, 배율은 중간 값에 변형자를 곱한다.
- `g.end`: 도전 판은 `byDiff`를 올리지 않는다. 판 수, 승리 수, 통합 최고는 올린다.
- "다시 하기": 도전 판이었으면 `LW.daily.start()`로 새 표를 받아 다시 시작한다. 409 `daily_changed`면 DAILY 화면으로 보내고 "새 도전이 열렸어요"를 보인다.

`js/account.js`:
- `onRunStart`: 도전 판은 일반 표를 예약하지도 요청하지도 않는다. `LW.daily.start()`가 받은 표를 쓴다.
- `buildSummary`: `daily: { day, seed, mod }`를 더한다. `diff`는 `normal`이다.
- `lineOf`: `'오늘의 도전 3위'`, 보상이 있으면 뒤에 `', 불씨 +60'`.
- 보드: 보드 키 `time.d<날짜>`로 같은 `prepare`, `fetchBoard`를 쓴다. 저장본에는 오늘 것만 둔다.

화면(`js/ui.js`):
- 홈 카드: 시작 버튼 바로 아래에 높이 52, 폭 `colW`의 카드를 둔다. 왼쪽에 "오늘의 도전"과 변형자 이름, 오른쪽에 남은 시간과 화살표. 오늘 보상을 아직 안 받았으면 "불씨 +60" 칩을 붙인다. 버튼 id는 `daily`. 세로 화면은 대표 그림이 지금 식대로 줄어 자리를 낸다(최소 120). 가로 화면은 오른쪽 줄의 `blockH`에 64를 더한다.
  - `GET /api/daily`가 실패했거나 404면 카드를 그리지 않는다.
  - 오프라인이면 카드를 흐리게 그리고 "연결되면 열려요"를 보인다.
- DAILY 화면(새 상태 `DAILY`, 계정 화면과 같은 틀: 메뉴 배경, 왼쪽 위 뒤로 버튼):
  - 규칙 카드: 변형자 이름과 설명 두 줄, 고정 줄 "맨몸, 중간 난이도, 시도 무제한".
  - 남은 시간, 오늘 내 최고와 순위, 참가자 수.
  - 버튼: "도전 시작"(높이 56), "오늘 순위"(높이 48). 게스트면 "로그인하고 도전"으로 계정 화면에 보낸다.
  - 시작을 누르면 표를 기다린다(최대 5초, 버튼에 "준비 중"). 실패하면 "연결할 수 없어요"를 보이고 머문다.
  - `fixedchar`인 날은 캐릭터 이름과 그림을 규칙 카드에 보인다.
- 판 안: "맨몸" 꼬리표 자리에 "오늘의 도전" 꼬리표(문자열 고정).
- 결과 화면: 결과 줄 아래에 "오늘 순위 보기" 줄(높이 `max(MIN, 44)`, 누르면 순위 화면의 "오늘"). 난이도 줄은 그리지 않는다. 줄이 늘어도 `RES_SCALE` 맞춤이 그대로 돈다.
- 순위 화면: 첫 줄 맨 앞에 "오늘" 칸(5칸). "오늘"을 고르면 둘째 줄(생존 시간, 처치 수) 자리에 "오늘의 규칙: <이름>, 남은 <시간>" 한 줄을 그린다.
- 함께 고칠 상태 목록: `game.js` `setState`의 `onOverlayOpen` 목록, `render.js`의 메뉴 배경 조건, `ui.act`의 `back`. DESIGN-140-CODEX 5.2가 `CODEX`에 대해 적은 곳과 같다.
- 날짜가 바뀔 때: 남은 시간이 0이 되면 `LW.daily.fetch()`를 다시 부른다. 앱으로 돌아올 때(`g.onVisible`)도 부른다.

## 4. 구현 단계

공통 규칙:
- 커밋 하나는 한 가지 일만 한다. 표의 한 줄이 커밋 하나다.
- coder는 node와 python 검사까지 돌린다. Chrome을 쓰는 검사(smoke, snap, balance, bench, determinism)는 runner 한 명만 돌린다. Chrome은 헤드리스 포함 동시에 5개 이하다(`--jobs 4`).
- 공통 검사 묶음(이하 "기본 검사"): `python -m unittest discover -s server/tests`, `node tools/test-account.js`, `node tools/test-meta.js`.

### 4.1 1.3.2에 넣을 것

| 단계 | 할 일 | 파일 | 검사 |
|---|---|---|---|
| P0 | 2.1의 가드: 서버 `difficulty` 사유, 클라이언트 표 빼기와 문구, 테스트 기대값 수정 | `server/game_api.py`, `server/tests/test_difficulty.py`, `js/account.js` | 기본 검사 |
| P1 | 쉬움 `kpm` 측정(runner). 넘으면 `kpmMaxByDiff` 지원(A3)을 1.3.2로 당긴다 | 측정만 | 2.5의 명령, `check-bot-runs.py` 통과 |

### 4.2 A (1.3.3)

| 단계 | 할 일 | 파일 | 검사 |
|---|---|---|---|
| A1 | `SCHEMA_V5`, `INSERT`에 `diff`, `board_key`, `update_best`와 `user_ranks`와 `rank_of` 호출부, `rebuild_best`, P0 가드 삭제 | `server/game_api.py`, `server/tests/test_difficulty.py`, `test_server_basics.py`, `test_leaderboard.py`, `test_admin.py` | 5.1의 A 항목 1~7 |
| A2 | `h_leaderboard`의 `diff` 매개변수와 캐시 키, 판 결과의 `diff`, `find_suspects` 난이도별 | `server/game_api.py`, `test_leaderboard.py`, `test_admin.py` | 5.1의 A 항목 8~11 |
| A3 | `kpmMaxByDiff`: `Bounds.kpm_for`, `check_run`, `gen-bounds.js` `readManual` 보존, `bounds.json` 값(P1 측정값) | `server/game_api.py`, `tools/gen-bounds.js`, `server/bounds.json`, `test_bounds.py`, `tools/check-bot-runs.py`(난이도별 상한으로 안내) | 5.1의 A 항목 12~14, runner가 쉬움 봇 판을 `check-bot-runs.py`에 통과 |
| A4 | 보드 키 저장과 조회, `fetchBoard(board, diff)`, `lineOf`, 표 가드 삭제 | `js/account.js`, `tools/test-account.js` | `node tools/test-account.js`(옛 저장본 `time`, `kills`가 중간으로 읽힘, 난이도별 조회 주소) |
| A5 | 순위 화면 난이도 줄, 키, 들어올 때 기본 난이도 | `js/ui.js`, `js/autotest.js`(`rankdiff` 스냅 매개변수) | runner: `snapstate=RANKING` 스냅 360x640, 412x915, 915x412에서 두 줄이 겹치지 않음. `tools/e2e-account.py` 통과 |
| A6 | 로컬 난이도별 최고(`byDiff`), 홈 카드와 신기록 표시 | `js/storage.js`, `js/game.js`, `js/ui.js`, `tools/test-account.js` 또는 새 검사 | node 검사: 옛 저장본에서 `normal`이 채워짐, 쉬움 판이 `normal` 칸을 안 올림, 깨진 `byDiff` 복구 |
| A7 | 문서(DESIGN-ACCOUNT 5장과 6.3, DECISIONS)와 릴리스 | 문서, `tools/release.js` 실행 | 기본 검사, runner `tools/smoke.sh` |

- A1~A3은 서버, A4~A6은 클라이언트라 coder 두 명이 나눠 할 수 있다. A5는 난이도 작업의 `ui.js` 커밋 뒤에 시작한다.
- 배포 순서는 지금 스크립트 그대로다. 서버가 먼저 올라가고 옛 클라이언트는 `diff` 없이 조회해 중간 보드를 받는다.

### 4.3 B (1.5.0)

| 단계 | 할 일 | 파일 | 검사 |
|---|---|---|---|
| B1 | 변형자 데이터 10개와 검사 | 새 `js/data/daily.js`, 새 `tools/test-daily.js` | id가 겹치지 않음, 이름과 설명이 비어 있지 않고 가운뎃점과 긴 대시가 없음, 배율 칸이 정해진 목록 안 |
| B2 | `LW.seedRun`, `LW.randCard`, `levelup.js` 3곳 | `js/util.js`, `js/systems/levelup.js` | runner: 일반 판 봇 결과가 전과 같음(3.4) |
| B3 | `g.daily`, `g.mod`, `newRun(daily)`, 변형자 적용 지점, `&daily=` 매개변수, 자동 검사 결과 JSON에 `daily` | `js/game.js`, `js/config.js`, `js/entities/player.js`, `js/entities/enemies.js`, `js/entities/pickups.js`, `js/entities/braziers.js`, `js/systems/spawner.js`, `js/systems/levelup.js`, `js/data/characters.js`, `js/autotest.js`, `index.html`(태그 1개) | runner: 일반 판 결과가 B2와 같음. `&daily=<id>&seed=7`을 두 번 돌려 결과가 같음. 변형자 10개 각각 smoke 통과 |
| B4 | `SCHEMA_V6`, `bounds.daily` 읽기, 날짜 함수, `daily_days` 고정, `GET /api/daily`, 표 발급의 `daily` | `server/game_api.py`, `tools/gen-bounds.js`, `server/bounds.json`, 새 `server/tests/test_daily.py`, `test_bounds.py` | 5.1의 B 항목 1~8 |
| B5 | `parse_run`의 `daily`, `process_run` 가지, 하루 보드 키, 보상(`pay_run`, `rebuild_meta`), 순위 API의 `day`, `cleanup`, `rebuild_best` | `server/game_api.py`, `server/tests/test_daily.py`, `test_meta_api.py` | 5.1의 B 항목 9~22 |
| B6 | 서비스 모듈, 요약의 `daily`, 표 흐름, 결과 줄, 오늘 보드 | 새 `js/daily.js`, `js/account.js`, `tools/test-account.js`, `index.html` | node: 409 처리, 오프라인 시작 거부, 도전 판이 일반 표를 쓰지 않음, 날짜가 바뀌면 다시 받음 |
| B7a | 홈 카드 | `js/ui.js` | runner: 홈 스냅 3종 크기에서 겹치지 않음, `&noacct=1`에서 카드 없음 |
| B7b | DAILY 화면과 상태 | `js/ui.js`, `js/game.js`, `js/render.js`, `js/input.js`, `js/autotest.js`(`snapstate=DAILY`) | runner: 스냅 3종 크기, 버튼 높이 44 CSS px 이상 |
| B7c | 판 안 꼬리표, 결과 줄, 순위 화면 "오늘" 칸 | `js/ui.js` | runner: 스냅, `tools/e2e-account.py`에 도전 한 판 흐름 추가 |
| B8 | 측정: 변형자별 봇 3시드의 `kpmPeak`, 최고 레벨, `check-bot-runs.py`. `beacons`, `thieves`를 켤지 결정 | 측정, 필요하면 `js/data/daily.js`, `server/bounds.json` | 전부 통과. `kpmPeak`이 상한의 75%를 넘는 변형자는 `kpmMul`을 적거나 끈다 |
| B9 | 문서(DESIGN-ACCOUNT 5장, DECISIONS, PRIVACY.md, privacy.html)와 릴리스 | 문서, `tools/release.js` | 기본 검사, smoke, 실기기(iPhone 홈 화면 앱: 카드, 시작, 끊김 뒤 올리기, 자정 넘김) |

- B1~B3(판 로직)과 B4~B5(서버)는 파일이 겹치지 않아 동시에 할 수 있다. B6부터는 둘 다 끝난 뒤다.
- `tools/check-bot-runs.py`는 요약의 `daily`를 읽어 변형자의 `kpmMul`을 적용하게 B5에서 같이 고친다.

## 5. 테스트 항목

### 5.1 서버

A:
1. V4 DB(판과 `best` 행이 있음)를 열면 V5가 되고, 옛 판의 `diff`가 `normal`, `best` 행이 그대로다.
2. V5 이전이 실패하면 되돌아가고 `.v4.bak`가 남는다.
3. 난이도 4개 판이 각각 자기 보드 키에만 `best` 행을 만든다.
4. 쉬움의 좋은 기록이 중간 보드의 내 기록을 바꾸지 않는다.
5. `diff`가 없는 판은 `time`, `kills`에 오른다(옛 클라이언트).
6. `rebuild-best` 뒤의 `best`가 그 전과 같다(난이도 섞인 판 묶음으로).
7. `rebuild_best(user_id)`가 그 사용자의 모든 난이도 행을 다시 만든다(`hide`, `unhide`).
8. `GET /api/leaderboard`가 `diff` 없이 지금과 같은 응답을 준다(기존 테스트가 그대로 통과).
9. `diff=easy`는 쉬움 항목만, 모르는 `diff`는 400.
10. 난이도별 캐시가 따로다. `me`가 난이도별로 맞다.
11. 판 결과의 `rank`가 그 난이도 순위표와 같다. `duplicate`도 같다.
12. `kpmMaxByDiff.easy`가 있으면 쉬움 판은 그 값으로, 중간 판은 `kpmMax`로 검사한다.
13. `kpmMaxByDiff`가 없는 bounds는 지금과 같다.
14. `gen-bounds.js`를 다시 돌려도 `kpmMaxByDiff`가 남는다.

B:
1. V5 DB가 V6이 되고 옛 판의 `daily`가 빈 문자열이다.
2. `daily` 영역이 없는 bounds에서 `GET /api/daily`가 404다.
3. 날짜 계산: UTC 14:59:59와 15:00:00이 다른 날짜다.
4. 같은 날 여러 번 불러도 시드와 변형자가 같다. pepper가 같으면 서버를 다시 띄워도 같다.
5. 그날 행이 생긴 뒤 `bounds.daily.mods`를 바꿔도 오늘 값이 그대로다.
6. 연속 4일의 변형자가 서로 다르다(목록이 4개 이상일 때).
7. 표 발급: 오늘 날짜는 성공하고 시드가 온다. 어제 날짜는 409. 로그인 없이는 401.
8. 도전 표가 일반 표의 6장 상한에 들지 않는다. 도전 표 3장째에 가장 오래된 도전 표가 지워진다.
9. 정상 도전 판이 `ranked`이고 하루 보드에만 오른다. 난이도 보드는 그대로다.
10. 일반 표로 낸 도전 판은 `no_ticket`. 도전 표로 낸 일반 판도 `no_ticket`.
11. 어제 표로 낸 판은 그날 끝 + 6시간 전까지 어제 보드에 오르고, 그 뒤는 `ticket_expired`.
12. 시드나 변형자가 다르면 `rejected`, `daily`.
13. `fixedchar`인 날 다른 캐릭터는 `rejected`, `daily`.
14. `diff`가 `normal`이 아닌 도전 판은 `rejected`. `grow > 0`은 `grown`.
15. 버전이 `daily.minVersion` 미만이면 `old_version`.
16. 보상: 첫 `ranked` 60초 이상 판에만 `bonus`가 붙는다. 둘째 판, 59초 판, `unranked` 판에는 없다. 다음 날은 다시 받는다.
17. 보상이 `dailyCoinCap`에 걸리면 깎인다.
18. `rebuild-meta` 전후로 `runs.coins`, `meta.coins_total`이 같다(보상 포함). 두 번 돌려도 같다.
19. `GET /api/leaderboard?day=`: 오늘, 7일 전은 200. 8일 전, 내일, 형식 오류, `diff`와 같이는 400.
20. `cleanup`이 8일 지난 하루 보드 행만 지운다. 난이도 보드 행은 남는다.
21. `rebuild-best`가 보관 기간 안의 하루 보드를 되살린다.
22. `hide`한 판이 하루 순위에서 빠진다. 계정 삭제 뒤 그 사용자의 하루 행이 없다.

### 5.2 클라이언트(node)

- `tools/test-account.js`: 4.2 A4, A6과 4.3 B6의 검사.
- `tools/test-daily.js`: 변형자 데이터, `seedRun` 뒤 `rand`와 `randCard`의 처음 값들이 고정 값과 같음, `seedRun(null)` 뒤 원래 흐름으로 돌아옴.

## 6. 버전과 순서

| 순서 | 내용 | 버전 |
|---|---|---|
| 1 | 난이도 설정(진행 중) + P0, P1 | 1.3.2 |
| 2 | A: 난이도별 순위 | 1.3.3 |
| 3 | REFACTOR-ESM R0(결정론 안전망) | 릴리스 없음 |
| 4 | 도감(C3~C9). 같은 기간에 B의 서버(B4, B5)와 판 로직(B1~B3)을 가지에서 진행 | 1.4.0 |
| 5 | B의 클라이언트(B6~B9) | 1.5.0 |
| 6 | REFACTOR-ESM R1 이후 | 사용자 결정 |

판단 근거:
- A는 판 로직과 난수를 건드리지 않는다. R0을 기다릴 이유가 없고 `ui.js` 변경도 순위 화면에 한정된다. 1.3.2 직후가 가장 싸다.
- 도감은 1.4.0으로 이미 정해졌고 `feat/codex` 가지에 C2까지 있다. 번호를 그대로 둔다.
- B와 도감은 둘 다 `ui.js`의 홈, 상태 목록, 결과 화면을 고친다. 화면 작업은 차례로 한다. B의 서버와 판 로직은 도감과 파일이 겹치지 않아 먼저 해 둘 수 있다.
- B2, B3은 R0 뒤에 넣는다. 일반 판의 난수 순서가 그대로인지 `stateHash`, `rngProbe`로 확인한다. R0의 기준선은 다시 기록하지 않는다. 달라지면 버그다.
- B를 R1(이름 바꾸기, 약 2,000줄) 앞에 두는 이유는 도감과 같다. REFACTOR-ESM의 "기능 변경은 관문 사이에만" 규칙과 맞고, 리팩터링 전체(커밋 약 170개)를 기다리지 않는다.
- 리팩터링 뒤 자리: `js/data/daily.js`는 `js/data/`, `js/daily.js`는 `js/profile/daily.js`(`createDaily(deps)`), DAILY 화면은 `js/ui/screens/daily.js`.
- 서버의 `VERSION = "1.0.0"`은 서버 자체 번호라 그대로 둔다. `minRankedVersion`은 1.1.0 그대로다.

## 7. 개인정보 문서

- A: 수정할 필요 없다. 난이도는 지금 문서의 "게임 판 기록"에 든다. 순위표 공개 범위(닉네임, 기록, 달성일)도 같다.
- B: 필수는 아니고 권장이다. 새로 받는 개인 정보는 없지만, 참가한 날짜가 하루 순위에 드러난다. B9에서 `PRIVACY.md`와 `privacy.html`의 "저장하는 정보" 한 줄을 "생존 시간, 처치 수, 난이도, 오늘의 도전 참가 기록 같은 게임 판 기록"으로 고치고 시행일을 바꾼다. 영어 요약도 같이 고친다.
- 게임 안 안내문(`HELP_PRIVACY`)은 그대로 둔다.

## 8. 위험 요소

- **1.3.2가 P0 없이 나가는 것.** 쉬움 판이 중간 보드에 섞이고 나중에 가려낼 수 없다. 가장 먼저 처리한다.
- **쉬움의 `kpm` 초과.** 정상 판이 `rejected`가 되어 기록과 불씨를 잃는다. 측정 전에는 임시값 17100을 쓴다.
- **보드 키를 직접 이어 붙이는 코드.** `board_key`를 거치지 않으면 다른 구획을 읽는다. 서버와 클라이언트에 함수를 하나씩만 둔다. 리뷰 때 `"time"` 문자열 검색으로 확인한다.
- **보드가 비는 것.** 구획이 2개에서 8개(B 뒤 9개)가 된다. 사용자가 적으면 어려움, 지옥 보드가 빈다. 빈 보드 문구("아직 기록이 없어요")는 이미 있다.
- **캐시된 옛 클라이언트.** 1.5.0 전 클라이언트는 도전을 모른다. 서버는 `daily.minVersion`으로 거르고, 클라이언트는 모르는 변형자 id를 받으면 "업데이트가 필요해요"를 보이고 시작을 막는다.
- **자정 넘김.** 23:55에 시작한 판은 어제 표로 어제 보드에 오른다. 마감 뒤 6시간까지 어제 순위가 바뀔 수 있다. 화면에는 "마감 뒤 6시간까지 반영"을 적지 않고, 지난 날짜 보드에 "집계 끝" 표시도 두지 않는다.
- **같은 시드의 한계.** 카드 흐름만 따로 고정한다. 스폰과 무기 난수는 플레이에 따라 갈라진다. "완전히 같은 판"이라고 안내하지 않는다. 문구는 "같은 규칙, 같은 카드 흐름"이다.
- **`ui.js` 크기.** 지금 2,224줄에 도감 약 350줄, A 약 80줄, B 약 350줄이 더해진다. 화면별 함수(`layoutDaily`, `drawDaily`, `dailyAct`)로 묶어 R6에서 그대로 떼어 낼 수 있게 한다.
- **모바일.** 남은 시간 문자열은 초가 바뀔 때만 만든다. `g.mod`는 판 시작 때만 쓴다. 갱신 루프에 새 할당이 없다. 새 버튼은 모두 `max(MIN, 44)` 이상이다.
- **pepper를 바꾸면** 그날 이후의 시드 흐름이 달라진다. 이미 `daily_days`에 적힌 날짜는 그대로다.

## 9. 확인 필요

측정이나 코드 확인으로 풀 것:
1. 쉬움 난이도 봇의 `kpmPeak` 최댓값과 최고 레벨(캐릭터 4개, 시드 1~3). `kpmMaxByDiff.easy` 값을 정한다.
2. `beacons`, `thieves` 변형자의 `kpmPeak` 변화. 켤지와 `kpmMul` 값을 정한다.
3. `js/entities/player.js` `recomputeStats`에서 최대 불, 끌어오는 거리 배율을 곱할 자리(16~21행만 읽었다. 패시브 적용 뒤인지 확인).
4. `js/entities/braziers.js`의 타이머가 `LW.LANTERN.brazier.first`, `every`를 읽는 자리(파일을 읽지 않았다).
5. `server/tests/test_bounds.py`의 `test_committed_bounds_json_matches_current_game_data`가 파일 전체를 비교하는지. 그렇다면 `bounds.json`의 새 키와 `gen-bounds.js` 수정이 반드시 같은 커밋이어야 한다.
6. 난이도 작업의 남은 커밋에 P0에 해당하는 내용이 이미 계획돼 있는지(HEAD에는 없다).
7. 폭 360px 세로 화면에서 홈에 카드 52를 더했을 때 대표 그림이 최소 크기 120 아래로 내려가지 않는지(스냅으로 확인).

사용자에게 물을 것:
1. P0을 1.3.2에 넣는다(추천). 아니면 A 전체를 1.3.2에 합친다. 어느 쪽으로 할지.
2. 오늘의 도전 보상 불씨 60(하루 1회, 60초 이상)이 적당한지.
