# 계정 서버 구현 중 결정 (S16~S18)

DESIGN-ACCOUNT.md에서 모호했던 부분을 구현하면서 정한 내용이다. 메인 `DECISIONS.md`가 아니라 이 파일에 둔다.

## 구성과 실행

- 테스트는 설계의 `server/test_game_api.py` 대신 `server/tests/`에 둔다. 실행은 저장소 루트에서 `python -m unittest discover -s server/tests`다. 시험용 RSA 키는 `server/tests/fixtures/test_keys.json`(`gen_test_keys.py`가 표준 라이브러리만으로 생성)이다.
- `--dev`의 데이터 폴더 기본값은 `server/.devdata/`(git 제외)다. `DATA` 환경 변수가 있으면 그것을 쓴다.
- `bounds.json`의 기본 경로는 `game_api.py`와 같은 폴더다. 컨테이너에서는 `/app/bounds.json`과 같다.
- 개발 모드(`--dev`)의 로그인 상태 쿠키는 `SameSite` 속성을 생략한다. `http`에서는 `Secure`를 못 쓰고, `Secure` 없는 `SameSite=None`은 브라우저가 버리기 때문이다. 브라우저 기본값(Lax, 구글에서 오는 POST에 대한 2분 예외)에 기댄다. 실제 구글 로그인으로 확인이 필요하다.

## bounds.json (gen-bounds.js)

- 자동 영역은 `winMs`, `maxLevel`(200), `elites`([t초, 마릿수]), `bosses`, `lastBossT`, `xpToReach`(인덱스가 레벨, `xpToReach[L]`은 1에서 L까지 올리는 누적 경험치)다. 손으로 정하는 값은 `kpmMax`(분마다 1200 x 15개)와 `minRankedVersion`(처음엔 `LW.VERSION`)이다.
- `type`이 `elite`인 이벤트는 `n`(없으면 1)마리, `boss`는 1마리로 센다. 한 시각에 엘리트가 둘이면 이벤트 둘로 적어도 된다.
- S8 뒤에 `node tools/gen-bounds.js`를 다시 돌려 `server/bounds.json`의 `elites`(10건), `bosses`(300, 600, 840)를 채워 커밋했다(리뷰 2 B1). 이벤트를 바꾸고 다시 돌리지 않으면 `tests/test_bounds.py`의 `test_committed_bounds_json_matches_current_game_data`가 실패한다(커밋된 파일을 임시 복사본에 이어받아 생성 결과와 전체를 비교).
- 서버 시험은 DESIGN.md 5.4 표를 옮긴 `tests/fixtures/waves-design.js`에서 만든 `bounds-design.json`을 쓴다. 실제 게임 데이터가 바뀌어도 서버 시험이 흔들리지 않는다.
- `gen-bounds.js`는 `js/config.js`, `js/util.js`, waves 파일을 `vm`에서 순서대로 실행한다. 이 파일들이 브라우저 전용 API(`document` 등)를 최상위에서 부르면 sandbox에 같은 스텁을 더해야 한다.

## 판 검사

- 시각 경계: 이벤트 시각 `t`가 `t x 1000 <= timeMs`이면 등장한 것으로 센다. 분별 `xp` 검사의 기준 시각은 `min((i+1) x 60000, timeMs)`다.
- 표 검사 해석: 6.2 표의 `ticket` 줄과 S18 완료 기준("같은 표 재사용은 두 번째 판이 unranked")이 충돌해서, 표가 없거나 남의 것이거나 이미 쓴 경우는 `unranked`(`no_ticket`), 만료는 `unranked`(`ticket_expired`)로 한다. 표가 유효할 때 `elapsed` 검사만 `rejected`다.
- 검사 순서: 형식(`range`, `ver`) -> `range` -> `win` -> `dawn` -> `events` -> `shape` -> `kpm` -> `xp` -> 버전(`old_version`) -> 30초 미만(`too_short`) -> 표 -> `elapsed`. 거부된 판과 `old_version`, `too_short` 판은 표를 쓰지 않는다.
- 설계에 없는 사유 코드를 더했다. `too_short`(30초 미만, unranked), `ver`(버전 형식 오류, rejected), `client_run_id`와 `shape`(항목이 객체가 아니거나 `clientRunId` 형식 오류. 저장하지 않고 결과만 돌려줌).
- `clientRunId`는 `[A-Za-z0-9-]` 8~64자다. `ver`는 `숫자.숫자.숫자`이고 버전은 숫자로 비교한다(`0.10.0 > 0.9.0`).
- 같은 `clientRunId`를 다시 보내면 `{"status":"duplicate","first":<처음 status>,"reason":<처음 reason>,"rank":<처음이 ranked면 현재 순위>}`를 돌려준다. 내용을 바꿔 보내도 처음 결과가 우선이다.
- `/api/runs`는 한 요청 전체가 하나의 트랜잭션이다. 서버 오류가 나면 일부만 저장되지 않는다(클라이언트가 같은 요청을 다시 보내도 안전).
- 하루 300판은 DB의 최근 24시간 제출 행 수로 센다(rejected 포함, 저장하지 않는 `client_run_id` 오류는 제외). 시간당 30회 요청은 메모리 버킷이다.
- `suspects`: `kpm_top`은 `ranked`, 숨기지 않음, 차단 아님 판의 분당 최대 처치 수가 99.9 백분위 이상인 판이다(100판 미만이면 최댓값 하나). `pre_ticket_rank1_<보드>`는 그 보드 1위이고 표를 받은 지 `판 길이 + 1시간`이 넘은 판이다.

## 순위표와 계정

- `achieved_at`은 서버가 받은 시각(초)이다. 기기 시각(`endedAt`)은 쓰지 않는다. 같은 값이면 먼저 제출한 쪽이 위이고, 그것도 같으면 사용자 번호가 작은 쪽이다.
- 같은 값의 판이 다시 들어와도 `best`는 바꾸지 않는다(먼저 달성한 시각 유지).
- 순위표 응답의 `entries`는 보드별 30초 캐시(상위 100)이고 `me`는 매번 새로 계산한다. 캐시는 닉네임 변경, 계정 삭제, 숨김, 차단, `rebuild-best` 때 서버 프로세스 안에서 비운다. CLI는 다른 프로세스라 실행 중인 서버의 캐시는 최대 30초 뒤에 반영된다.
- `limit`은 1~100(기본 50)이고 100을 넘으면 100으로 줄인다. 비어 있거나 숫자가 아니거나 0이면 400이다. `board`가 `time`, `kills`가 아니면 400이다.
- 닉네임: 지금 이름과 같으면(NFC 기준) 아무 일도 하지 않고 200이다(자동 닉네임을 그대로 두는 경우 포함, `nicknameSet`은 그대로). 검사에 실패하거나 중복인 시도는 24시간 쿨다운을 시작하지 않는다. 관리자 `rename`은 형식과 중복만 보고 예약어, 금칙어, 쿨다운은 건너뛴다. 금칙어는 짧은 목록(욕설 10개 안팎)이다.
- 설정: 저장된 것이 없고 받은 `rev`가 0이면 아무것도 저장하지 않고 기본값을 돌려준다. 3개 키 외의 값은 버린다.
- 가져오기: `bestTime`(초)은 ms로 바꾸고 900초로 줄인다. 처치 수 100만, 레벨 200, 횟수 100만을 넘는 값은 상한으로 줄인다. 필드가 빠지면 0이다. 숫자 형식이 틀리면 400이고, 실패한 요청은 `imported`를 켜지 않는다.

## 공통 처리

- 쓰기 요청의 검사 순서는 요청 제한 -> `Origin` -> 411 -> 413 -> `Content-Type` -> 라우트다. 없는 경로도 먼저 403, 411, 413을 받는다. 본문 없는 쓰기 요청도 `Content-Length: 0`이 있어야 한다.
- 연결은 요청마다 닫는다(HTTP/1.0). 거부한 요청의 본문은 64KB까지 읽어 버려서, 클라이언트가 응답 전에 연결 재설정을 받지 않게 한다. 소켓 시간 제한은 15초다.
- 로그인 콜백의 요청 제한 초과는 JSON 429가 아니라 `303 /?login=fail&r=rate`로 돌려준다(브라우저 이동이라서).
- 차단된 사용자도 로그인(세션 발급)은 된다. 이후 로그인 필요 API는 403 `banned`를 돌려준다. 예외는 로그아웃(`POST /api/auth/logout`)과 계정 삭제(`DELETE /api/me`)다. 자기 세션과 데이터를 지울 수 있어야 하므로 라우트의 `allow_banned` 옵션을 켰다(리뷰 2 B3).
- `X-Real-IP`가 없으면 소켓 상대 주소를 쓴다(로컬 시험용).
- JWKS를 못 받으면 남아 있는 옛 키로 계속 검증한다. 다시 받기는 5분에 한 번이다. `max-age`는 60초에서 24시간 사이로 맞추고, 헤더가 없으면 1시간이다.

## 작업 이력

- S16 파일(`server/game_api.py` 뼈대, `server/tests/support.py`, `test_server_basics.py`)은 같은 작업 트리의 다른 coder가 만든 커밋 `1e9e2f7`(S5)에 함께 들어갔다. 이미 푸시된 이력이라 고치지 않았다.

## 리뷰 2 반영 (B2, B4, B5)

- 숫자 검사는 `is_uint`(ASCII 숫자만, 길이 제한)로 한다. `str.isdigit()`는 위 첨자 같은 유니코드 숫자도 통과시켜 `int()`에서 ValueError가 났다. 질의 필드가 20개를 넘으면 400이다. 연결 끊김과 시간 초과(OSError)만 조용히 넘기고, 그 밖의 ValueError는 500 응답과 로그를 남긴다.
- 동시 연결은 64개(`MAX_CONNS`)까지다. 넘으면 스레드를 만들지 않고 바로 503을 돌려준다. 요청 본문은 전체 마감 10초(`BODY_DEADLINE`) 안에 받아야 하고, 넘으면 408(`request_timeout`)이다. 마감 뒤에는 본문을 더 읽지 않는다.
- Caddy 쪽 권장(OwL-server 레포의 Caddyfile에서 적용, 이 저장소에서는 못 고침): game 사이트에 `request_body { max_size 64KB }`와 `reverse_proxy` 안에 `transport http { read_timeout 20s }`를 둔다. 적용 여부는 확인 필요.
- JWKS 캐시에 키가 하나도 없으면 다시 받는 간격이 30초(`JWKS_RETRY_EMPTY_SEC`)다. 키가 있을 때는 그대로 5분이다.
- B6(승리 판의 `timeMs`는 정확히 900000이어야 한다): 서버는 바꾸지 않는다. 클라이언트(S22)가 승리 판의 `timeMs`를 `LW.WIN_TIME * 1000`으로 고정해 보내야 한다.

## 개발 전용 가짜 로그인 (S20~S23 클라이언트 검사용)

- `GET /api/dev/login?name=이름`(이름은 영문, 숫자, `_`, `-` 1~32자, 기본 `tester`)은 `--dev`에서만 동작한다. 이름마다 계정 하나를 만들고(`sub`는 `dev:이름`) 세션 쿠키를 내린 뒤 `303 /?login=ok`로 보낸다. 새 계정 IP 제한(`new_account`)은 걸지 않는다.
- `--dev`가 아니면 이 경로는 없는 경로와 같은 `404 not_found`이고, 쿠키도 사용자도 만들지 않는다. 환경 변수(`DEV` 등)로 켤 수 없다. `tests/test_dev_login.py`가 보장한다.
- `--dev`의 기본 host는 `127.0.0.1`이다(`--host`로 바꿀 수 있다). `--dev`이면서 `PUBLIC_ORIGIN`이 `https://`로 시작하면 종료한다(운영 설정에 `--dev`가 잘못 들어가는 것을 막는 이중 방어, 리뷰 3 R7).
- `serve --dev`는 `GOOGLE_CLIENT_ID`가 없으면 자리표시 값(`DEV_CLIENT_ID`)으로 뜬다. 운영 모드는 그대로 종료한다. `game_api.py --dev`처럼 첫 인자가 `--`로 시작하면 `serve`로 본다.


## 성장 요소 서버 (S1, DESIGN-META.md 7장, 10장)

- 시험은 자기 고정본 `tests/fixtures/bounds-meta-design.json`(`bounds-design.json`에 `meta` 영역을 더한 것)을 쓴다. `meta` 값은 `server/bounds.json`에서 한 번 옮겼고 자동으로 다시 만들지 않는다. 시험 판의 `ver`가 0.1.0이라 `minVersion`만 0.1.0으로 바꿨다. `server/bounds.json`은 이 단계에서 고치지 않는다. 식은 `fixtures/meta-cases.json`(Node 시험과 같은 파일)으로 실제 `server/bounds.json`과도 대조한다(`test_meta_api.py`의 `FormulaTest`).
- `bounds.json`에 `meta`가 없으면 `Bounds.meta`가 `None`이다. 이때 `GET /api/me`는 `meta` 키를 내지 않고, `POST /api/runs`는 `coins`, `lux`, `meta`를 내지 않고 지급하지 않으며, `PUT /api/me/meta`는 404 `not_found`, `rebuild-meta`는 오류로 끝난다. 순위표를 지키는 `grown`과 개인 기록을 지키는 `guest` 처리는 `meta`가 없어도 유지한다(성장을 켠 판이 순위에 오르면 안 되기 때문이다). 형식이 깨진 `meta`(앞 칸이 없는 재주 등)는 서버 시작 때 `bounds.json 형식 오류`로 멈춘다.
- 검사 순서가 이렇게 바뀐다: 형식, `range` ... `xp`(`rejected`) -> `guest` -> `old_version` -> `too_short` -> `grown` -> 표. `guest` 판은 `old_version`, `too_short`보다 먼저 보고 사유를 `guest`로 둔다(이 판들은 기록과 순위에 쓰이지 않으므로 버전과 길이는 지급 조건에서만 본다).
- `grow`는 0~70 정수가 아니면(음수, 71 이상, 실수, 문자열, 불리언, null) `rejected`(`range`)다. 없으면 0이다. `guest`는 JSON `true`일 때만 게스트 판이다(`"true"`, `1`은 일반 판).
- 게스트 판: `unranked`(`guest`)로 저장하고 `records`를 올리지 않으며 표를 쓰지 않는다. `meta.guest_runs`가 `guestRunCap`(50)에 닿은 뒤의 판은 `unranked`(`guest_limit`)로 저장만 하고 지급하지 않으며 `guest_runs`도 올리지 않는다. 저장하므로 같은 `clientRunId`를 다시 보내면 `duplicate`다. `rejected` 판은 칸을 쓰지 않는다. 하루 지급 상한의 합에서는 `reason = 'guest'`인 행을 뺀다(별도 열을 만들지 않았다).
- 지급 조건: `rejected`가 아니고, `guest_limit`이 아니고, `ver >= meta.minVersion`인 판. `too_short`와 `grown`, `guest` 판도 준다. 지급액은 `runs.coins`, `runs.lux`에 적고 결과 항목에 `coins`, `lux`로 돌려준다. 하루 상한은 `submitted_at > 지금 - 86400`인 행의 `SUM(coins)`로 센다. 같은 요청 안의 앞선 판도 합에 들어간다.
- 맨몸 도전 판(`grow == 0`)은 "알뜰한 손"이 있어도 배율 1(100)이다. 클라이언트 `coinMul`이 성장이 꺼진 판에서 1이라 서버를 맞췄다.
- 게스트 판의 평생 50판 칸(`meta.guest_runs`)은 `ver >= meta.minVersion`일 때만 쓴다. 미만이면 불씨를 안 주므로 칸도 아낀다.
- 불씨 배율은 100분율 정수(`round(배율 x 100)`)로 곱하고 `// 100`으로 내린다. JS의 `Math.floor(base x pct / 100)`과 같다.
- `PUT /api/me/meta`: 본문 검사에 실패하면(`up`이 객체가 아님, 값이 정수가 아님, `tree`가 문자열 목록이 아님, `tree`가 있는데 `treeRev`가 0~2^53 정수가 아님, 항목 64개 초과) 400이고 요청 제한을 쓰지 않는다. 모르는 강화 id와 0 이하 단계는 무시하고 5단계 초과는 5로 줄인다. 구매는 `bounds.json`의 강화 순서(`hp`, `might`, ...)대로, id 안에서는 낮은 단계부터 하며, 한 id에서 불씨가 모자라 멈춰도 다음 id의 더 싼 단계는 계속 산다. 불씨는 줄기만 하므로 같은 요청을 되풀이해도 결과가 같다. `tree`가 없으면 재주는 그대로다. 재주 검사에 실패하면 `treeRev`도 올리지 않는다. 캐릭터 가지의 해금은 서버가 확인하지 않는다(클라이언트만, 설계 4.1).
- DB에 깨진 JSON이나 규칙 밖 값이 들어 있어도 읽을 때 `clean_up`, `clean_tree`로 걸러 낸다. `meta` 행이 없는 계정은 `GET /api/me`에서 빈 상태로 보이고, 쓰기 요청(`POST /api/runs`, `PUT /api/me/meta`, `rebuild-meta`)이 행을 만든다.
- 스키마 이전: 단계 하나를 `BEGIN IMMEDIATE`로 통째로 한 트랜잭션에 넣어, 실패하면 되돌려서 `user_version`과 데이터가 그대로 남는다(시험: 일부러 실패시킨 이전 뒤에도 옛 DB가 온전함). 기존 데이터가 있는 DB(`user_version >= 1`)를 올리기 전에 SQLite `backup` API로 `<game.db>.v<옛 버전>.bak`을 한 번 남기고 이미 있으면 덮어쓰지 않는다. 배포 스크립트의 백업(`install-game.sh`)과 별개의 두 번째 안전장치이고, 사본을 못 남기면 이전하지 않고 멈춘다. 컨테이너의 쓰기 가능한 곳은 `/data`뿐이라 사본도 `/data`에 생긴다(`owl-backup`이 이 파일까지 가져가는지는 확인 필요, 용량은 DB와 같다).
- 이전이 모두 성공해 커밋된 뒤에는 `<game.db>.v<옛 버전>.bak`을 지운다(`install-game.sh`가 이전 전에 `/srv/stack/backups/`로 SQLite 사본을 따로 만든다). 이전이 실패하면 `.bak`을 남긴다.
- `rebuild-meta [userId]`: 판을 `submitted_at, id` 순으로 다시 계산한다. 배율은 지금 가진 재주로 정하고(제출 시점의 재주는 남아 있지 않다, 맨몸 판 `grow = 0`은 배율 1), 하루 상한은 같은 순서로 24시간 창을 다시 세어 적용한다. 그래서 알뜰한 손을 배운 뒤에 돌리면 성장 판(`grow > 0`)이 1.1배로 다시 계산된다. `meta.guest_runs`는 `reason = 'guest'`이고 `ver >= meta.minVersion`인 행 수다. 강화, 재주, `tree_rev`, `updated_at`은 건드리지 않아 두 번 돌려도 같다. 정상 운영 중 쌓인 상태에 돌리면 원래 상태와 같아지는 것을 시험으로 확인했다(알뜰한 손이 없을 때).
- 확인 필요: `tools/balance.js`의 `rows`에는 `summary`가 없다(`bot.summary`는 한 판짜리 결과에만 있다). `tools/check-bot-runs.py`는 한 판 결과 파일과 `rows[].summary`를 모두 읽지만, MM6에서 `balance.js` 출력을 그대로 넣으려면 `rows`에 `summary`를 싣도록 `tools/balance.js`를 고쳐야 한다(G1 담당 파일이라 이 단계에서 고치지 않았다).
