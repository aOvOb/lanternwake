# DESIGN-160-RELICS: 유물 (1.6.0)

- 작성 기준: main `80c5324`(난이도별 개인 최고까지 반영), 2026-12-05. 설계: architect(Fable).
- 읽은 것: `server/game_api.py` 전체, `server/bounds.json`, `tools/gen-bounds.js`, `js/meta.js`, `js/data/meta.js`, `js/account.js`, `js/storage.js`, `js/game.js`, `js/config.js`, `js/systems/levelup.js`, `js/entities/pickups.js`, `player.js`, `braziers.js`, `enemies.js`의 도둑 부분, `js/systems/collision.js`와 `spawner.js`의 도둑 부분, `js/weapons/behaviors.js`의 `killEnemy`, `js/ui.js`의 홈, 성장, 결과, HUD 부분, DESIGN-META 6장과 7.4, DESIGN-132-BOARDS, DESIGN-140-CODEX, REFACTOR-ESM 0, 2.2, 6장, DECISIONS.md 끝부분, PRIVACY.md.
- 측정하지 않았다. 확인하지 못한 것은 "확인 필요"로 적었다.

## 0. 요약

**결정:** 유물 18종을 서버 장부(`relics` 표)에 저장한다. 드롭은 서버가 판 제출 때 판정하고, 장착은 이 기기에만 저장하며, 유물을 낀 판은 `unranked`(사유 `relic`)로 처리한다. 1.6.0으로 낸다.

**근거:**
- 서버는 이미 엘리트와 보스 처치 수를 시간표와 대조한다(`check_run`의 `events`). 상자 수는 이 둘의 합이라 새 필드 없이 드롭을 판정할 수 있다. 클라이언트 난수(`LW.rand`)를 건드리지 않아 봇 결과가 그대로다.
- 유물 18종은 모두 처치 속도와 경험치를 직접 올리지 않는다. `check_run`과 `kpmMax`를 고치지 않는다. 서버는 효과 수치를 모르고 id, 확률, 상한만 안다(`bounds.meta`와 같은 방식).
- 드롭은 가지지 않은 유물에서만 고른다. 중복이 없어서 불씨 환산, `pay_run`, `rebuild_meta`, 하루 불씨 상한을 건드리지 않는다.
- 효과 13종은 기존 판 상수(`LW.meta.snap`, `LW.LANTERN`)에 더하는 값이다. 판 시작 때 한 번 정하고 갱신 루프에서는 숫자만 읽는다.

**구현 단계:** 7장. U0 문서, U1 데이터, U2 bounds, U3~U5 서버, U6 상태 모듈, U7 판 적용, U8 계정 연동, U9~U10 화면, U11 도감, U12 아이콘, U13 측정, U14 릴리스.

**위험 요소:** 9장. 가장 큰 것은 마이그레이션 번호가 오늘의 도전(V6) 병합 순서에 묶이는 것과, 표 없는 가짜 판으로 드롭을 노리는 것이다(하루 2개 상한으로 묶는다).

**용어:**

| 말 | 뜻 |
|---|---|
| 유물 | 판 시작 때 끼는 작은 효과 하나. 코드 이름은 `relic` |
| 장착 | 다음 판에 쓸 유물을 고르는 일. 최대 2개 |
| 드롭 | 판이 끝난 뒤 서버가 유물 하나를 주는 일 |
| 장부 | 누가 어떤 유물을 언제 어떻게 얻었는지 적는 서버 표 |
| 유물 판 | 유물을 1개 이상 끼고 한 판. 순위에 오르지 않는다 |

## 1. 유물 목록 (18종)

### 1.1 고른 기준

- 넣지 않는 효과: 피해, 쿨다운, 범위, 개수, 지속 시간(처치 속도, `kpm` 검사), 경험치 배율과 보석 값(`xp` 검사), 엘리트와 보스 추가와 판 시간(`events`, `win` 검사), 불씨 배율(`pay_run`).
- 제안에 있던 "첫 레벨업 카드 1장 더"는 "다시 뽑기 +1"(뼈 주사위)로 바꿨다. 카드 버퍼(`lu.cands`)와 카드 배치, 버튼 `c0`~`c2`가 3장 고정이라 유물 하나 때문에 화면을 고쳐야 한다. 다시 뽑기는 재주 c6의 코드를 그대로 쓴다.
- "심지 도둑이 1초 늦게 달아남"은 "불을 훔친 도둑이 1초 멈춘 뒤 달아난다"로 구현한다. 적의 `freezeT`가 AI를 멈추므로 한 줄이면 된다.

### 1.2 표

`fx`는 `js/data/relics.js`의 키다. 3.6의 스냅 칸과 이름이 같다.

| # | id | 이름 | 효과 | fx |
|---|---|---|---|---|
| 1 | `ashwick` | 재 묻은 심지 | 불 최대치 +6 | `hp: 6` |
| 2 | `warmstone` | 따뜻한 조약돌 | 재생 +0.04/초 | `regen: 0.04` |
| 3 | `oilvial` | 작은 기름병 | 등잔 기름 회복 +4 | `oil: 4` |
| 4 | `dawnfeather` | 새벽 깃 | 맞은 뒤 무적 +0.05초 | `invuln: 0.05` |
| 5 | `reedsandal` | 갈대 짚신 | 이동 속도 +2% | `speed: 0.02` |
| 6 | `hearthember` | 화로 불씨 | 봉화 불 +5 (20 → 25) | `brazierFire: 5` |
| 7 | `flint` | 부싯돌 | 봉화 밝히는 시간 2초 → 1.6초 | `lightTime: 1.6` |
| 8 | `longcoal` | 오래 타는 숯 | 켜진 봉화가 6초 더 탄다 (25 → 31초) | `brazierLife: 6` |
| 9 | `rattle` | 도둑 방울 | 불을 훔친 심지 도둑이 1초 멈춘 뒤 달아난다 | `thiefHold: 1` |
| 10 | `flamejar` | 불꽃 단지 | 떨어진 불꽃이 6초 더 남는다 (12 → 18초) | `flameLife: 6` |
| 11 | `kindling` | 마른 불쏘시개 | 불꽃을 주우면 불 +3 더 | `flameBonus: 3` |
| 12 | `lodestone` | 자석 조각 | 보석 끌어오는 거리 +8% | `magnet: 0.08` |
| 13 | `candlestub` | 몽당 초 | 촛대가 생기는 간격 -3초 | `candleEvery: -3` |
| 14 | `waxseal` | 밀랍 봉인 | 떨어진 기름, 자석종, 정화의 빛이 10초 더 남는다 (30 → 40초) | `itemLife: 10` |
| 15 | `oilkey` | 기름 묻은 열쇠 | 엘리트가 기름을 떨굴 확률 +10%p | `eliteOil: 0.10` |
| 16 | `bonedice` | 뼈 주사위 | 레벨업 카드 다시 뽑기 +1 | `rerolls: 1` |
| 17 | `guidecandle` | 길잡이 초 | 판을 시작하면 가까이에 촛대 하나가 서 있다 | `startCandle: 1` |
| 18 | `emberheart` | 품은 불씨 | 판마다 한 번, 불이 30% 아래로 내려가면 불 10을 되찾는다 | `heart: 10` |

### 1.3 이야기 한 줄 (도감용)

| id | 문구 |
|---|---|
| `ashwick` | 재 구름 아래에서 주운 심지인데, 불을 붙이면 다른 심지보다 조금 더 오래 버틴다. |
| `warmstone` | 봉화 곁에 오래 놓여 있던 돌이라 품에 넣으면 숨이 천천히 돌아온다. |
| `oilvial` | 옛 등불지기가 허리에 차던 병으로, 바닥에 늘 한 모금이 남아 있다. |
| `dawnfeather` | 새벽을 본 올빼미가 떨군 깃이라 그림자가 잠깐 손을 대지 못한다. |
| `reedsandal` | 습지 갈대로 엮은 신이라 진흙이 발을 덜 붙잡는다. |
| `hearthember` | 꺼진 줄 알았던 화로 밑에서 찾은 불씨로, 봉화에 넣으면 불이 한 줌 더 붙는다. |
| `flint` | 한 번에 불꽃이 튀는 잘 닳은 돌이라 화로가 금방 눈을 뜬다. |
| `longcoal` | 습지 깊은 곳의 검은 나무로 구운 숯은 밤이 길수록 천천히 탄다. |
| `rattle` | 심지 도둑이 가장 싫어하는 소리가 나서, 불을 쥔 족제비가 깜짝 놀라 멈춘다. |
| `flamejar` | 떨어진 불을 덮어 두는 작은 단지라 불꽃이 쉽게 꺼지지 않는다. |
| `kindling` | 되찾은 불에 한 줌 얹으면 빼앗긴 것보다 조금 더 크게 돌아온다. |
| `lodestone` | 말굽 자석에서 떨어져 나온 조각인데도 보석은 여전히 이쪽을 본다. |
| `candlestub` | 다 탄 초를 길에 남겨 두면 다음 촛대가 조금 일찍 선다고들 한다. |
| `waxseal` | 떨어진 것에 밀랍을 한 방울 떨어뜨리면 그림자가 한동안 건드리지 못한다. |
| `oilkey` | 힘센 그림자의 상자에 맞는 열쇠로, 돌릴 때마다 기름 냄새가 난다. |
| `bonedice` | 늪에서 건진 뼈를 깎은 주사위는 마음에 안 드는 밤을 한 번 다시 굴려 준다. |
| `guidecandle` | 먼저 간 등불지기가 다음 밤을 위해 길머리에 세워 둔 초다. |
| `emberheart` | 깃 속 깊이 품어 둔 불씨는 등불이 가장 작아졌을 때 한 번 숨을 보탠다. |

- 잠긴 유물의 조건 문구(공통): "어려움 이상에서 상자를 열면 드물게 나온다. 오늘의 도전을 3일 채워도 얻는다."
- 문구 규칙은 도감과 같다. 한 문장, 60자 이하, 가운뎃점과 긴 대시 없음. 테스트로 고정한다.

### 1.4 아이콘

- 18개 모두 새 그림이 필요하다. `LW.ART.icons`에 `r_<id>` 이름으로 더한다(예: `icons.r_ashwick`). 기존 id(`ember`, `bell`, `seed`, `oil` 등)와 겹치지 않게 접두어를 붙인다.
- 그림이 생기기 전에는 색 원판에 이름 첫 글자를 그린다(성장 화면의 `UP_COLOR` 방식). 그림 없이도 U9까지 진행할 수 있다.
- 공통: 기존 아이콘과 같은 원판 위 그림. 따뜻한 금색(`#ffd34d` 계열)을 불에, 뼈색과 잿빛을 물건에 쓴다.

| id | 그림 설명 (Codex용) |
|---|---|
| `ashwick` | 끝이 그을린 짧은 흰 심지 한 가닥, 끝에 작은 주황 불티 |
| `warmstone` | 둥글납작한 회색 조약돌, 가운데에 은은한 주황 빛 무늬 |
| `oilvial` | 코르크 마개를 한 작은 유리병, 바닥에 금빛 기름 한 층 |
| `dawnfeather` | 끝이 살구빛으로 물든 흰 깃 하나, 비스듬히 |
| `reedsandal` | 갈대를 엮은 짚신 한 짝, 옆에서 본 모습 |
| `hearthember` | 검은 재 더미 위에 놓인 붉은 숯 한 알과 작은 불꽃 |
| `flint` | 모난 회색 돌과 쇳조각이 부딪치며 금빛 불똥 세 개 |
| `longcoal` | 길쭉한 검은 숯 토막, 한쪽 끝만 붉게 달아 있다 |
| `rattle` | 끈 달린 작은 놋쇠 방울, 양옆에 소리 줄 두 개 |
| `flamejar` | 뚜껑이 반쯤 열린 흙 단지, 안에서 주황 불꽃이 비친다 |
| `kindling` | 끈으로 묶은 마른 나뭇가지 다발 |
| `lodestone` | 부러진 말굽 자석의 한쪽 다리, 끝에 푸른 보석 조각 하나 |
| `candlestub` | 촛농이 흘러내린 아주 짧은 초, 작은 불꽃 |
| `waxseal` | 둥근 붉은 밀랍 도장 자국, 가운데에 등불 무늬 |
| `oilkey` | 낡은 놋쇠 열쇠, 머리에서 금빛 기름 한 방울이 떨어진다 |
| `bonedice` | 뼈색 주사위 하나, 보이는 면의 눈은 1과 3 |
| `guidecandle` | 가는 촛대에 꽂힌 긴 초, 불꽃 둘레에 옅은 빛 고리 |
| `emberheart` | 깃털 두 장이 감싼 작은 불씨, 가운데가 가장 밝다 |

## 2. 획득

### 2.1 판정을 어디서 하는가

| 선택지 | 장점 | 단점 |
|---|---|---|
| a. 클라이언트가 판 중에 판정 | 상자를 여는 순간에 나온다. 오프라인에서도 된다 | `LW.rand`를 쓰면 일반 판의 난수 순서가 바뀐다. 따로 난수를 둬도 클라이언트가 "얻었다"고 보내는 값을 서버가 믿어야 한다. 고친 클라이언트는 한 판에 전부 얻는다 |
| b. 서버가 판 제출 때 판정 (추천) | 판 로직과 난수를 건드리지 않는다. 확률과 상한을 서버가 지킨다. 지급 경로가 하나다(불씨와 같다) | 판 중에는 알 수 없다. 오프라인이면 연결된 뒤에 받는다 |
| c. 서버가 판 시작 때 미리 정해 표에 실어 보냄 | 판 중 연출이 된다 | 유물 판과 성장 판은 표를 쓰지 않는다. 표 발급을 모든 판으로 넓혀야 한다 |

결정: b. 사용자에게는 결과 화면에서 "상자 속에서 유물을 찾았다"로 보인다(5.4).

### 2.2 드롭 규칙 (서버, `process_run` 안)

조건(모두 만족):
- `bounds.relics`가 있다(없으면 기능이 꺼진 것이다. `meta`, `daily`와 같은 방식).
- 판이 `rejected`가 아니다. 사유가 `guest_limit`도 아니다.
- `ver >= relics.minVersion`(1.6.0).
- 난이도의 확률이 0보다 크다(어려움, 지옥).
- 상자 수 `n = elites + bosses`가 1 이상이다. `killEnemy`가 엘리트와 보스마다 상자를 하나씩 떨군다. 이 수는 `check_run`이 시간표로 상한을 확인한 값이다.
- 최근 24시간에 상자로 얻은 유물이 `dailyDropCap`(2)개 미만이다.
- 가지지 않은 유물이 1개 이상 남았다.

확률:
- 상자 하나당 확률 `p`: 어려움 3%, 지옥 5%. `bounds.relics.dropPermille = {"hard": 30, "hell": 50}`.
- 한 판에 최대 1개다. 판 전체 확률은 `1 - (1 - p)^n`이다.

| 난이도 | 5분에 꺼짐(상자 5개) | 완주(상자 15개) |
|---|---|---|
| 쉬움, 중간 | 0% | 0% |
| 어려움 | 14.1% | 36.7% |
| 지옥 | 22.6% | 53.7% |

- 맨몸 판, 성장 판, 유물 판 모두 드롭 대상이다. 순위를 노리는 맨몸 판에서도 모인다.
- 게스트 판(로그인 뒤 올라오는 `guest: true` 판)도 대상이다. 하루 2개 상한에 같이 센다. 불씨는 게스트 판을 하루 상한에서 빼지만, 유물은 빼지 않는다. 빼면 가짜 게스트 판 50개로 18종을 한 번에 얻는다.

굴림(서버 난수 없이 HMAC으로):
- `relic_key = HMAC-SHA256(pepper, "lw-relic-v1")`. 오늘의 도전의 `daily_key`와 같은 방식이고 새 비밀 파일이 없다.
- `h = HMAC-SHA256(relic_key, "<user_id>:<client_run_id>")`.
- `roll = h[0:4]`(부호 없는 32비트). 정수로만 비교한다: `roll * 1000^n < 2^32 * (1000^n - (1000 - permille)^n)`이면 드롭이다. 파이썬 큰 정수라 부동소수 오차가 없다.
- 줄 유물: 가지지 않은 것들(`bounds.relics.ids` 순서)의 `h[4:8] % 개수`번째.
- HMAC을 쓰는 이유: 클라이언트는 키를 몰라 `client_run_id`를 골라도 결과를 맞출 수 없다. 테스트는 pepper를 고정해 결과를 고정값과 비교한다. 시계와 난수 주입이 필요 없다.

이미 다 가진 경우: 드롭도 보상도 없다. 불씨로 바꿔 주지 않는다. 화면에는 "유물 18 / 18"만 보인다.

중복: 생기지 않는다(가지지 않은 것에서만 고르고, 장부의 기본 키가 막는다).

### 2.3 오늘의 도전 보상

- 규칙: 오늘의 도전 보상 조건(DESIGN-132-BOARDS 3.5: `ranked`, 60초 이상, 그날 첫 판)을 채운 날의 수가 3의 배수가 되는 판에 유물 1개를 준다. 연속일 필요는 없다. `bounds.relics.dailyEvery = 3`.
- 날 수는 `runs`에서 센다: `COUNT(DISTINCT daily) WHERE daily <> '' AND status = 'ranked' AND time_ms >= bonusMinMs`. 표나 열을 더하지 않는다.
- 고르는 방법은 2.2와 같다(같은 HMAC, 가지지 않은 것에서). 장부의 `src`는 `daily`다. 하루 2개 상한에 세지 않는다.
- 도전 판은 중간 난이도 고정이라 상자 드롭과 한 판에서 겹치지 않는다.
- 불씨 60 보상은 그대로다. 유물은 그 위에 더하는 보상이다.
- 어려움을 못 하는 사용자도 54일이면 18종을 모은다.
- `bounds.daily`가 없으면(오늘의 도전이 아직 없으면) 이 규칙은 꺼진다. 유물 본체는 오늘의 도전 없이도 돈다.

### 2.4 부정 방지

- 서버가 확인하는 것: 상자 수의 상한(시간표), 확률, 한 판 1개, 하루 2개, 가진 유물만 장착.
- 확인하지 못하는 것: 표 없는 판(성장 판, 유물 판, 30초 미만이 아닌 일반 `unranked` 판)은 실제 시간이 흘렀는지 보지 않는다. 가짜 지옥 판을 올려 드롭을 노릴 수 있다. 하루 2개 상한이 있어 전부 모으려면 9일이 걸린다. 유물 판은 순위에 오르지 않고 효과가 작아 얻는 이득이 작다. 불씨의 `dailyCoinCap`과 같은 수준의 방어다.
- 서버 판정을 추천하는 이유는 2.1의 표와 같다.

## 3. 서버 저장

### 3.1 구조 선택

| 선택지 | 장점 | 단점 |
|---|---|---|
| a. `meta`에 JSON 열 `relics` | 열 하나 | 언제 어떤 판에서 얻었는지 남지 않는다. 중복 방지를 코드가 해야 한다 |
| b. `runs.relic` 열만 두고 가진 목록은 `SELECT DISTINCT` | 따로 맞출 상태가 없다 | 판이 아닌 출처(운영자 지급, 뒤에 생길 보상)를 담을 수 없다 |
| c. 장부 표 `relics` (추천) | 기본 키 `(user_id, relic)`가 중복을 막는다. 출처와 판 번호가 남는다. 판이 아닌 출처도 담는다 | 표 하나가 는다 |

결정: c.

다시 계산할 수 있는가: 하지 않는다. 불씨는 식으로 계산한 값이라 `runs`에서 다시 만들 수 있다. 유물은 확률로 준 사실이다. 유물 목록이나 확률을 바꾼 뒤 다시 굴리면 이미 가진 유물이 사라질 수 있다. 그래서 장부가 원본이고 `rebuild-meta`, `rebuild-best`는 이 표를 건드리지 않는다. 굴림 자체는 HMAC이라 같은 입력에 같은 결과가 나오므로 감사할 때 다시 계산해 볼 수는 있다.

### 3.2 마이그레이션 V7

```sql
CREATE TABLE relics (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  relic   TEXT    NOT NULL,
  src     TEXT    NOT NULL,                                  -- chest, daily, admin
  run_id  INTEGER REFERENCES runs(id) ON DELETE SET NULL,
  got_at  INTEGER NOT NULL,
  PRIMARY KEY (user_id, relic)
);
ALTER TABLE runs ADD COLUMN relics TEXT NOT NULL DEFAULT '';   -- 그 판에 낀 유물 id(쉼표로 이음)
```

- 순서: V5(난이도, 작업 트리에 있음), V6(오늘의 도전), V7(유물). `MIGRATIONS`는 자리 번호라서 V6이 병합된 뒤에 더한다. 오늘의 도전보다 유물 서버 작업이 먼저 병합되면 유물이 V6이 되고 오늘의 도전이 V7이 된다. 먼저 병합되는 쪽이 앞 번호를 갖는다.
- 더하기만 한다. 옛 코드로 되돌려도 새 표와 열은 무시된다(`INSERT`가 `relics`를 안 넣어도 기본값).
- 백업: 장부는 `game.db` 안에 있다. `Db.backup_before_migrate`의 `game.db.v6.bak`, `install-game.sh`의 사본, `owl-backup`이 그대로 받는다. 배포 스크립트는 고치지 않는다.
- 계정 삭제: `ON DELETE CASCADE`로 장부 행이 지워진다. `h_me_delete`는 고치지 않는다.
- `runs.relics`는 판정에 쓰지 않는다. 뒤에 밸런스와 의심 기록을 볼 때 쓰는 기록이다.

### 3.3 bounds.json의 `relics` 영역

- 전부 자동 영역이다. `tools/gen-bounds.js`가 `js/data/relics.js`에서 만든다. `readManual`은 고치지 않는다.

```json
"relics": {"minVersion":"1.6.0","ids":["ashwick", "...18개"],"equipMax":2,"dropPermille":{"hard":30,"hell":50},"dailyDropCap":2,"dailyEvery":3}
```

- 서버에 `RelicRules` 클래스를 두고 `Bounds.relics`에 넣는다. 영역이 없으면 `None`이고 기능이 꺼진다. 옛 고정본으로 도는 테스트가 그대로 통과한다.
- 검사: id 형식 `^[a-z0-9_]{1,16}$`, 겹침 없음, `equipMax >= 1`, 확률 0~1000, 확률 키가 `DIFFS` 안.
- `minVersion`이 1.6.0이라 서버를 먼저 배포해도 1.5.x 이하 클라이언트의 판에는 드롭이 없다.

### 3.4 API

| 경로 | 변경 |
|---|---|
| `GET /api/me` | `relics: { have: [id...], dailyLeft: n }`를 더한다. `have`는 `bounds.relics.ids` 순서다. `dailyLeft`는 다음 도전 보상까지 남은 날 수(1~3)이고 오늘의 도전이 꺼져 있으면 뺀다. 기능이 꺼져 있으면 `relics` 키를 내지 않는다 |
| `POST /api/runs` 요청 | 판 요약에 `relics: [id, id]`(선택, 없으면 빈 목록) |
| `POST /api/runs` 응답 | 판 결과에 `relic: id`(그 판으로 유물을 얻었을 때만). 최상위에 `relics: { have, dailyLeft }`(`meta`와 같은 자리) |
| `duplicate` 결과 | 장부에서 `run_id`로 찾아 같은 `relic`을 다시 넣는다. 응답을 잃고 다시 보낸 클라이언트도 "새 유물"을 본다 |

- 목록 조회 전용 경로는 만들지 않는다. `account.js`가 이미 `/api/me`를 저장해 두고 쓴다.
- 장착 API는 없다(3.5).
- CLI: `relics <userId>`(목록), `grant-relic <userId> <id>`(운영자 지급, `src = admin`). 문의 대응용이다.

### 3.5 장착은 어디에 저장하는가

| 선택지 | 장점 | 단점 |
|---|---|---|
| 이 기기에만 (추천) | API, `rev`, 충돌 규칙이 없다. 캐릭터, 맨몸 도전, 난이도와 같은 방식이다. 오프라인에서도 바꾼다 | 기기를 바꾸면 다시 골라야 한다(2칸) |
| 서버에 | 기기 사이에 이어진다 | 경로, 요청 제한, 못 올린 변경 처리가 는다 |

결정: 이 기기에만. 서버는 제출 때 "가진 유물인지"만 본다.

### 3.6 `parse_run`과 `process_run`

`parse_run`:
- `relics`가 없으면 `[]`. 있으면 목록이고, 길이 4 이하, 원소는 `^[a-z0-9_]{1,16}$`인 문자열, 겹침 없음. 아니면 `r["bad"] = "range"`. 개수 상한(`equipMax`)과 id는 bounds를 아는 `process_run`이 본다.
- 기능이 꺼져 있으면(`bounds.relics` 없음) `process_run`이 이 값을 빈 목록으로 본다.

`process_run`의 순서(더하는 줄만):

| 순서 | 조건 | 결과 |
|---|---|---|
| 1 | `r["bad"]` 또는 `check_run` 실패 | 지금과 같음 |
| 2 | 유물이 있고, 개수가 `equipMax` 초과, 모르는 id, 게스트 판, 장부에 없는 id 중 하나 | `rejected`, `relic` |
| 3 | 게스트, `old_version`, `too_short`, `grown` | 지금과 같음 |
| 4 | 유물이 1개 이상 | `unranked`, `relic`. 표를 쓰지 않는다 |
| 5 | 표 검사 | 지금과 같음 |
| 6 | `INSERT`에 `relics` 열 | 쉼표로 이은 문자열 |
| 7 | `rejected`가 아니면 드롭 판정(2.2), 도전 보상 판정(2.3) | 장부에 `INSERT OR IGNORE`, 결과에 `relic` |

- 2번을 `rejected`로 하는 이유: 정상 클라이언트는 서버가 준 목록에 있는 것만 낀다. 걸리는 것은 고친 클라이언트뿐이다.
- 유물 판도 개인 기록(`records`), 불씨, 빛을 그대로 받는다. 불씨 배율은 `grow`만 본다(지금 그대로).
- 오늘의 도전 판에 유물이 있으면 4번에서 `unranked`, `relic`이다. 도전은 맨몸 강제라 정상 클라이언트는 보내지 않는다.
- 한 묶음(최대 20판)은 제출 순서대로 처리한다. 앞 판에서 얻은 유물은 뒤 판의 "가진 것"에 든다.

### 3.7 게스트

- 로그인하지 않으면 유물을 가질 수 없고 낄 수 없다. 서버에 저장하기로 한 결정과 "로그인 없이 플레이하면 서버에 아무것도 저장하지 않는다"(PRIVACY.md)를 같이 지킨다.
- 게스트로 한 어려움, 지옥 판은 로그인 뒤 올라갈 때 드롭 대상이다(평생 50판 한도와 하루 2개 상한 안에서). "로그인하니 유물이 들어왔다"가 된다.
- 게스트 성장처럼 기기에 유물을 저장하는 길은 만들지 않는다. 클라이언트가 굴려야 해서 2.1의 a와 같은 문제가 생긴다.

## 4. bounds와 검증

### 4.1 `check_run` 영향

| 검사 | 영향 | 조치 |
|---|---|---|
| `range`, `win`, `dawn`, `shape`, `events` | 없음. 판 시간, 엘리트 수, 보스 수를 바꾸는 유물이 없다 | 없음 |
| `xp` | 없음. 보석 값과 경험치 요구량을 바꾸지 않는다. 자석 조각은 떨어진 보석을 더 줍게 할 뿐이라 처치당 상한 5 안이다 | 없음 |
| `kpm` | 직접 영향 없음. 간접 영향 3종: 부싯돌(빛 터짐이 조금 는다), 몽당 초와 길잡이 초(촛대가 늘어 정화의 빛이 조금 는다) | U13에서 측정. 아래 |
| 레벨 상한 200 | 없음 | 없음 |
| `elapsed` | 없음. 유물 판은 표를 쓰지 않는다 | 없음 |

`kpm` 측정 규칙(U13):
- 같은 시드(1, 2, 3)와 캐릭터 4개로 `&relics=flint,candlestub`, `&relics=guidecandle,hearthember`를 맨몸 판과 비교한다. 난이도는 중간과 쉬움.
- 유물 판의 `kpmPeak` 최댓값이 지금 기준값(중간 9191)을 넘으면 DESIGN-META 6.3의 식(`ceil(최댓값 x 1.3 / 100) x 100`)으로 `kpmMax`를 올린다. 올리는 방향이라 기존 판에 영향이 없다.
- 완료 기준: 유물 봇 판 전부가 `tools/check-bot-runs.py`를 통과한다.
- 유물별 `kpmMul`은 두지 않는다. 처치 속도를 직접 올리는 유물을 넣게 되면 DESIGN-132-BOARDS 3.3의 `kpmMul` 방식을 따른다.

### 4.2 순위 제외

- 서버: 유물이 1개 이상이면 `unranked`, 사유 `relic`. `grow > 0`이면 `grown`이 먼저다.
- 클라이언트: 유물 판은 표를 예약하지도 붙이지도 않는다(`onRunStart`, `onRunEnd`의 성장 판 조건에 더한다). `REASON.relic = '유물 판: 순위 제외'`.
- "맨몸 도전"을 켜면 성장과 유물이 같이 꺼진다. 스위치 하나로 "순위에 오르는 판"이 된다.
- `rebuild_best`는 `status = 'ranked'`만 읽으므로 고치지 않는다.
- 남는 허점: 고친 클라이언트가 유물 효과를 적용하고 `relics: []`로 보낼 수 있다. `grow: 0` 허점과 같은 종류이고 `suspects`, `hide`, `ban`으로 다룬다.

## 5. 클라이언트

### 5.1 파일과 모듈

- 새 `js/data/relics.js`: `LW.RELICS = { minVersion, equipMax, dropPermille, dailyDropCap, dailyEvery, LIST: [{ id, name, desc, lore, art, fx }], BY_ID }`. 브라우저 전역을 쓰지 않는다(`gen-bounds.js`가 읽는다).
- 새 `js/relics.js`: `LW.relics`.
  - `snap`: 판 값(6장).
  - `have()`: 서버가 준 목록의 사본(`LW.account.relicsHave()`). 로그아웃 상태면 빈 목록.
  - `equipped()`: 저장된 장착 목록에서 지금 가진 것만 남긴 것(최대 2개).
  - `toggle(id)`: 끼거나 뺀다. 2개가 찼으면 끼지 않는다.
  - `begin(pure, metaSnap, forced)`: 판 시작 때 스냅을 채운다.
  - `applyStats(P)`: 능력치 4종을 더한다.
  - 저장소, 계정, 데이터는 인자로 받는 꼴로 쓴다(REFACTOR-ESM R4의 `createRelics(deps)`로 바꾸기 쉽게). 로딩 때 부수 효과를 두지 않는다.
- `js/storage.js`: `DEF_SET.relicEq = ''`(쉼표로 이은 id, 이 기기에만, `syncSig`에 넣지 않는다). `DEF_ACC.relics = null`(서버 사본 `{ have, dailyLeft }`).
- `index.html`: `data/relics.js`는 `data/meta.js` 뒤, `relics.js`는 `meta.js` 뒤.

### 5.2 장착 화면 위치

| 선택지 | 장점 | 단점 |
|---|---|---|
| A. 성장 화면의 세 번째 구획 "유물" (추천) | 성장 화면은 "판을 맨몸이 아니게 만드는 것"을 모은 곳이다. 맨몸 도전 스위치가 같은 화면에 있다. 탭 화면 틀과 설명 칸(`drawGrowDesc`)을 그대로 쓴다 | 구획이 3칸이 된다 |
| B. 등불지기 선택 화면 | 판 시작 직전 | 카드 4장이 화면을 다 쓴다. 홈에서 바로 시작하면 지나친다 |
| C. 홈 | 한 번에 보인다 | 난이도 줄, 맨몸 줄, 오늘의 도전 카드(1.5.0)로 이미 찼다 |
| D. 시작 버튼 뒤에 고르는 창 | 판마다 고른다 | 매판 한 번 더 눌러야 한다. "다시 하기"와 맞지 않는다 |

결정: A.

성장 화면 "유물" 구획:
- 구획 선택을 3칸으로 한다(`g_up`, `g_tree`, `g_relic`). `gr.segW`를 200에서 270으로 늘린다. 폭 360px 기기(450 단위)에서 칸 90 단위(72 CSS px)다.
- 위: 장착 칸 2개(원판 56)와 "장착 1 / 2", 오른쪽에 "유물 7 / 18".
- 가운데: 18칸 격자. 세로 화면은 6열 3줄(칸 68x76, 폭 410 단위 기준), 가로 화면은 왼쪽에 6열 3줄. 가진 유물은 원색, 없는 유물은 실루엣과 "???". 장착한 칸은 `cardSel` 표면.
- 아래(가로는 오른쪽): 설명 칸. 이름, 효과 한 줄, 버튼 하나("끼기" 또는 "빼기", 높이 `max(MIN, 44)`). 2개가 찼고 고른 것이 장착 전이면 버튼을 흐리게 하고 "먼저 하나를 빼요"를 보인다. 없는 유물을 고르면 조건 문구를 보인다.
- 맨몸 도전이 켜져 있으면 설명 칸 위에 한 줄: "맨몸 도전이 켜져 있어 유물이 꺼져요".
- 로그아웃 상태: 격자는 모두 잠김, 설명 칸 자리에 "로그인하면 유물을 모을 수 있어요"와 "로그인" 버튼(계정 화면으로).
- 서버가 `relics`를 주지 않으면(옛 서버, 기능 꺼짐) 구획 칸을 2개로 두고 "유물"을 숨긴다.
- 버튼 id: `g_relic`, `rl_0`~`rl_17`(로딩 때 배열로 만든다), `rl_s0`, `rl_s1`(장착 칸, 누르면 그 유물을 고른다), `rl_eq`.
- 새 유물이 있고 아직 안 봤으면 성장 탭과 "유물" 구획 칸에 점을 찍는다(성장 탭의 기존 점과 같은 그리기).
- 자동 검사: `growtab=relic`, `snaprelics=1`(가진 유물 7개와 장착 2개를 심는다).

### 5.3 홈과 판 중

- 홈: 맨몸 줄(`hm.pure`, 높이 22) 자리를 같이 쓴다. 맨몸이면 지금 문구, 아니고 장착한 유물이 있으면 "유물: 화로 불씨, 부싯돌". 둘은 함께 나오지 않으므로 높이가 늘지 않는다. 문자열은 `layoutHome`에서 장착이 바뀔 때만 다시 만든다(`hm.rowFor` 방식).
- HUD: "맨몸" 꼬리표 자리(시간 오른쪽)에 "유물 2"를 그린다. 문자 캐시 한 장이고 판 시작 때 정해진다. 맨몸 판에는 유물이 없으므로 겹치지 않는다.
- 일시정지 시트: 무기 칸 아래에 한 줄 "유물: 화로 불씨, 부싯돌"(13, muted). 문자열은 판 시작 때 `g.relicLine`에 만들어 둔다.
- 판 중 발동 안내: 품은 불씨가 발동하면 `g.toast('품은 불씨')`(재주 b6과 같은 방식). 나머지는 안내하지 않는다.

### 5.4 결과 화면 "새 유물"

- 서버 응답의 판 결과에 `relic`이 있고 그 판이 방금 끝난 판(`A.lastRunId`)이면 `A.relicNew = id`로 두고 `ui.buildResult`를 다시 부른다(`applyGain`과 같은 경로).
- 줄 위치: "새 등불지기" 줄 아래, 불씨와 빛 줄 위. 높이 36. 왼쪽에 아이콘 28, "상자 속에서 유물을 찾았다: 화로 불씨"(15, 금색, 600), 그 아래 효과 한 줄은 넣지 않는다(폭 360px에서 넘친다). `layoutResult`의 `y` 누적에 `if (res.relic) { rz.relicY = y + 14; y += 36; }`를 더한다. 기존 줄임 단계(`RES_SCALE`)가 넘침을 처리한다.
- 연출: 줄이 처음 나타날 때 0.6초 동안 금빛이 밝았다가 가라앉는다(`performance.now()`로 잰다). 소리는 `LW.audio.chest()` 한 번. 강한 효과 줄이기에서는 빛을 옅게 한다.
- 도전 보상으로 얻었으면 문구는 "오늘의 도전 보상: 화로 불씨".
- 응답이 결과 화면을 떠난 뒤에 오면: `say('새 유물: 화로 불씨')`(계정 안내 글)와 성장 탭의 점. 여러 판이 한꺼번에 올라가 2개 이상이면 "새 유물 2개".
- 판이 끝난 순간에는 아직 모른다. 지금의 "기록 올리는 중" 줄이 그 사이를 메운다. 따로 "유물 확인 중" 문구는 두지 않는다.

### 5.5 도감 연동 (DESIGN-140-CODEX)

- 구획을 6칸으로 한다: 조합, 장비, 유물, 그림자, 등불, 수첩. 버튼 id는 `cx_t0`~`cx_t5`. 폭 360px 기기에서 칸 68 단위(54 CSS px)라 44 이상이다.
- 항목 18개를 더한다(61개에서 79개). 칸 격자와 설명 칸은 장비 구획과 같다. 설명 칸: 이름, 효과 한 줄(금색), 이야기 한 줄.
- 해제 상태는 저장하지 않고 `LW.relics.have()`로 계산한다(등불지기 항목과 같은 방식). 서버가 원본이라 기기를 바꿔도 맞다.
- 비트 72~89(예비 영역의 앞 18개)를 유물에 준다. 이 비트는 "새" 표시와 `seen`에만 쓴다. 가진 목록이 들어올 때 `LW.codex.mark(bit)`를 부른다. 표시가 잠김인지 열림인지는 비트가 아니라 가진 목록이 정한다(계정을 바꾸면 비트는 남고 목록은 바뀐다).
- 도감의 진행 수(`23 / 61`)는 79가 분모가 된다.
- 로그아웃 상태에서는 유물 구획이 모두 잠김이고 조건 문구 아래에 "로그인하면 모을 수 있어요"를 보인다.
- 구획 6칸이 좁으면(폭 320px 기기, 확인 필요 4) 유물을 장비 구획의 세 번째 묶음으로 내린다. 데이터의 구획 값만 바꾸면 된다.

### 5.6 오프라인일 때

| 상황 | 동작 |
|---|---|
| 로그인 상태, 오프라인 | 저장된 목록(`acc.relics`)으로 장착하고 판을 한다. 판은 대기열에 남는다. 드롭은 연결된 뒤 판정된다 |
| 연결된 뒤 | 대기열이 올라가고 응답의 `relic`을 5.4의 "떠난 뒤" 방식으로 알린다 |
| 게스트 | 유물 구획은 잠김. 어려움 이상 판은 게스트 판 기록에 남아 로그인 뒤 판정된다 |
| 세션 만료(401) | `toGuest`가 `acc.relics`를 비운다. 장착 설정(`relicEq`)은 남기고, 다시 로그인하면 가진 것만 다시 적용된다 |
| 계정 전환 | `applyMe`가 새 계정의 목록으로 바꾼다. `equipped()`가 가진 것만 남긴다 |

### 5.7 `js/account.js`

- `applyMe`: `acc.relics = d.relics ? relicsOf(d.relics) : null`. `relicsOf`는 문자열 배열만 남기고 `LW.RELICS.BY_ID`에 있는 것만 받는다.
- `A.relicsHave()`: 로그인 상태이고 `acc.uid === A.uid`이면 `acc.relics.have`, 아니면 빈 배열. 바뀌지 않으면 같은 배열을 돌려준다.
- `buildSummary`: `relics`를 더한다. `LW.relics.snap`의 고정 칸에서 새 배열을 만든다(판이 끝난 뒤라 허용).
- `onRunStart`, `onRunEnd`: `growNow() > 0 || relicNow() > 0`이면 표를 쓰지 않는다.
- `flushQueue`, `flushGuestRuns`: 응답의 최상위 `relics`를 `acc.relics`에 넣고, 판 결과의 `relic`을 5.4대로 처리한다.
- `toGuest`: `acc.relics = null`.

## 6. 결정론과 성능

### 6.1 판 시작 때 상수로 정하기

`g.newRun`에서 `LW.meta.begin(...)` 바로 다음에 부른다.

```js
LW.relics.begin(g.pureRun, LW.meta.snap, LW.autotest.active ? LW.params.relics : null);
```

- 맨몸 도전이면 아무것도 켜지 않는다. 자동 검사는 `&relics=id,id`만 듣고 저장소를 읽지 않는다(`&meta=`와 같은 방식, cheat로 세지 않는다).
- `LW.relics.snap`은 고정 칸 객체 하나다. 값만 다시 채운다.

| 스냅 칸 | 기본값 | 읽는 곳 |
|---|---|---|
| `on`, `n`, `id0`, `id1` | false, 0, '', '' | 요약, HUD, 일시정지 줄 |
| `hp`, `regen`, `speed`, `magnet` | 0 | `LW.relics.applyStats(P)`: `player.js` `recomputeStats`에서 `LW.meta.applyStats(P)` 다음 줄. `on`이 거짓이면 바로 돌아간다 |
| `brazierFire`, `brazierLife` | 0 | `braziers.js` `light()`: `b.fire = B.fire + rs.brazierFire; b.life = B.life + rs.brazierLife` |
| `lightTime` | `LW.LANTERN.brazier.lightTime`(2.0) | `braziers.js` `update`: `b.prog += dt / rs.lightTime` |
| `thiefHold` | 0 | 도둑이 불을 쥐는 두 곳(`collision.js` 21행, `enemies.js` 62행 근처): `if (rs.thiefHold > 0) e.freezeT = rs.thiefHold` |
| `flameLife`, `flameBonus` | 0 | `pickups.js` `dropFlame`의 수명, `take`의 FLAME 회복량 |
| `itemLife` | 0 | `pickups.js`의 `ITEM_LIFE`를 쓰는 두 곳(`dropOil`, `breakCandle`) |
| `startCandle` | false | `game.js` `newRun`에서 `LW.spawner.reset()` 다음: `if (rs.startCandle) LW.spawnCandle(true)` |
| `heart`, `heartUsed` | 0, false | `player.js` `P.hurt`: 재주 b6 처리 뒤에 `if (rs.heart > 0 && !rs.heartUsed && P.hp > 0 && P.hp < P.maxHp * 0.3)`이면 회복하고 표시 |

기존 판 값에 더하는 5종(`oil`, `invuln`, `candleEvery`, `eliteOil`, `rerolls`)은 `begin`이 넘겨받은 `metaSnap`의 `oilHeal`, `invuln`, `candleEvery`, `eliteOil`, `rerolls`에 더한다. 이 값을 읽는 코드(`pickups.js`, `levelup.js`, `player.js`, `ui.js` 126행의 다시 뽑기 버튼 조건)는 고치지 않는다. `meta.begin`이 먼저 값을 처음으로 돌리므로 순서만 지키면 된다. `js/meta.js`의 스냅 주석에 "유물이 판 시작 때 더할 수 있다"를 적는다.

### 6.2 일반 판이 바뀌지 않는다는 근거

- 유물 코드는 `LW.rand`, `LW.fxRand`를 직접 부르지 않는다.
- 유물이 없는 판에서 더해지는 값은 0이고 나누는 값은 같은 2.0이다. `x + 0`과 `dt / 2.0`은 비트 단위로 지금과 같다.
- 유물 판에서만 난수 호출이 달라지는 곳: 길잡이 초(`spawnCandle`이 2번 더 부른다), 뼈 주사위(다시 뽑기), 기름 묻은 열쇠(비교 값만 바뀌고 호출 수는 같다). 유물 판은 일반 판과 다른 설정이므로 문제가 아니다.
- 서버 드롭은 클라이언트 난수와 무관하다.
- 확인(runner): U7 전후로 같은 시드의 일반 판 봇 결과가 같아야 한다. R0이 있으면 `tools/determinism.js check`(`stateHash`, `rngProbe`), 없으면 `tools/smoke.sh`의 결과 JSON(`kills`, `level`, `weapons`, `dmgBySlot`)을 시드 1, 2, 3으로 비교한다. `&relics=hearthember,flint&seed=7`을 두 번 돌려 결과가 같은지도 본다. R0의 기준선은 다시 기록하지 않는다. 달라지면 버그다.

### 6.3 핫 루프

| 곳 | 더해지는 일 | 할당 |
|---|---|---|
| `braziers.update` | 숫자 칸 읽기 1회 | 없음 |
| `P.hurt` | 비교 1회 | 없음 |
| 도둑이 불을 쥘 때, 불꽃과 아이템을 만들 때 | 숫자 칸 읽기와 덧셈 | 없음 |
| `recomputeStats` | 함수 호출 1회(레벨업과 상자 때만 불린다) | 없음 |
| HUD | 문자 캐시 한 장(판 시작 때 정해짐) | 없음 |
| 판 시작, 판 끝 | 스냅 채우기, 요약 배열 만들기 | 루프 밖 |

- 스냅은 모든 칸을 처음부터 가진 객체 하나다. 판 중에 칸을 더하거나 지우지 않는다.
- U13에서 `tools/bench.sh` 3회로 전과 같은 범위인지 확인한다.

## 7. 구현 단계

공통 규칙:
- 표의 한 줄이 커밋 하나다. coder(Sonnet)는 node와 python 검사까지 돌린다. Chrome을 쓰는 검사(smoke, snap, balance, bench, determinism)는 runner 한 명만 돌린다. Chrome은 헤드리스 포함 동시에 5개 이하다(`--jobs 4`).
- 기본 검사: `python -m unittest discover -s server/tests`, `node tools/test-account.js`, `node tools/test-meta.js`, `node tools/test-relics.js`. 도감이 들어온 뒤에는 `node tools/test-codex.js`도.

| 단계 | 할 일 | 파일 | 검사 |
|---|---|---|---|
| U0 | 이 문서 저장, DECISIONS.md에 결정 한 줄 | `DESIGN-160-RELICS.md`, `DECISIONS.md` | 없음 |
| U1 데이터 | 유물 18개(id, 이름, 효과 문구, 이야기, 그림 설명, `fx`), 확률과 상한 상수 | 새 `js/data/relics.js`, 새 `tools/test-relics.js` | 8.2의 1~3 |
| U2 bounds | `gen-bounds.js`가 `relics` 영역을 만든다(`--relics` 인자 포함). `bounds.json` 다시 만들기. 서버 `RelicRules`와 `Bounds.relics`(없으면 `None`). 세 파일을 같은 커밋에 넣는다(`test_committed_bounds_json_matches_current_game_data` 때문) | `tools/gen-bounds.js`, `server/bounds.json`, `server/game_api.py`, `server/tests/test_bounds.py` | 8.1의 1~2, 기존 `test_bounds.py` 통과 |
| U3 서버 저장과 조회 | `SCHEMA_V7`, `relics_json(c, rules, uid)`, `GET /api/me`와 `POST /api/runs` 응답의 `relics`, CLI `relics`, `grant-relic` | `server/game_api.py`, 새 `server/tests/test_relics.py`, `test_admin.py` | 8.1의 3~7 |
| U4 서버 판정 | `parse_run`의 `relics`, 가진 것 확인(`rejected`, `relic`), 순위 제외(`unranked`, `relic`), `INSERT`의 `relics` 열, 드롭 굴림과 하루 상한, 결과의 `relic`, `duplicate`의 `relic` | `server/game_api.py`, `server/tests/test_relics.py`, `tools/check-bot-runs.py`(요약의 `relics`를 무시하는지 확인만) | 8.1의 8~22 |
| U5 서버 도전 보상 | 2.3의 규칙, `dailyLeft`. 오늘의 도전 서버(B5)가 병합된 뒤에 한다 | `server/game_api.py`, `server/tests/test_relics.py` | 8.1의 23~26 |
| U6 상태 모듈 | `LW.relics`(5.1), 저장 칸 2개, `index.html` 태그 2개. 아직 `begin`을 부르는 곳이 없어 게임은 그대로다 | 새 `js/relics.js`, `js/storage.js`, `index.html`, `tools/test-relics.js` | 8.2의 4~9 |
| U7 판 적용 | 6.1의 훅 전부, `&relics=` 매개변수, 자동 검사 결과 JSON에 `relics` | `js/game.js`, `js/config.js`, `js/meta.js`(주석), `js/entities/player.js`, `braziers.js`, `pickups.js`, `enemies.js`, `js/systems/collision.js`, `js/autotest.js`, `tools/balance.js`(`--query`로 충분하면 안 고친다) | runner: 6.2의 확인 전부. 유물 18개 각각 `&relics=<id>` smoke 통과 |
| U8 계정 연동 | 5.7 전부 | `js/account.js`, `tools/test-account.js` | 8.2의 10~15 |
| U9 장착 화면 | 성장 화면 "유물" 구획(5.2), 아이콘 대체 그림, `UI.itemIcon`의 `relic` 종류, 자동 검사 `growtab=relic`, `snaprelics=1` | `js/ui.js`, `js/ui-kit.js`, `js/autotest.js` | runner: 스냅 360x640, 412x915, 915x412에서 구획 3칸, 격자, 설명 칸이 겹치지 않음. 버튼 높이 44 CSS px 이상. `&noacct=1`에서 구획 2칸 |
| U10 홈, 판 중, 결과 | 5.3, 5.4 | `js/ui.js`, `js/game.js`(`g.relicLine`) | runner: 홈과 HUD와 일시정지 스냅. `snaprelics=1&rounds=2&dieat=20` 결과 화면에 "새 유물" 줄이 버튼과 겹치지 않음. `tools/e2e-account.py`에 유물 판 한 판 추가(사유 `relic`) |
| U11 도감 | 5.5. 항목 18개, 비트 72~89, 구획 6칸. 도감(1.4.0)이 main에 있은 뒤에 한다 | `js/data/codex.js`, `js/codex.js`, `js/ui.js`, `tools/test-codex.js` | `node tools/test-codex.js`(항목 79개, 비트 표). runner: 도감 스냅 3종 크기에서 6칸이 겹치지 않음 |
| U12 아이콘 | 1.4의 그림 18개(`r_<id>`). 한 커밋에 6개씩 3커밋 | `js/art/icons.js`, `tools/art-check.js` | `node tools/art-check.js`. runner: `tools/art-preview.html` 스냅 |
| U13 측정 | 4.1의 `kpm` 측정, `check-bot-runs.py`, bench 3회. 필요하면 `kpmMax` 조정 | 측정, 필요하면 `server/bounds.json` | 전부 통과 |
| U14 문서와 릴리스 | DESIGN-ACCOUNT 5장과 8장, DESIGN-META 6.1에 한 줄, DECISIONS.md, PRIVACY.md와 privacy.html(8.4), `tools/release.js`로 1.6.0 | 문서, `js/config.js`, `sw.js` | 기본 검사, smoke, 실기기(iPhone 홈 화면 앱: 장착, 유물 판, 결과 줄, 오프라인 뒤 올리기) |

- U1~U5(데이터와 서버)와 U6~U8(클라이언트 모듈)은 파일이 겹치지 않아 coder 두 명이 나눠 할 수 있다. U9부터는 `ui.js`를 한 명이 차례로 한다.
- U3, U4는 1.6.0 릴리스 전에 서버만 먼저 배포해도 된다. `minVersion`이 막는다.

## 8. 테스트, 버전, 문서

### 8.1 서버 (`server/tests/test_relics.py`)

1. `relics` 영역이 없는 bounds가 읽히고 `Bounds.relics`가 `None`이다.
2. 깨진 영역(id 겹침, 확률 범위 밖, 모르는 난이도 키)은 오류다. `gen-bounds.js`를 두 번 돌려도 파일이 같다.
3. 이전 판 DB가 V7이 되고 옛 판의 `runs.relics`가 빈 문자열이다. 이전이 실패하면 되돌아가고 사본이 남는다.
4. 기능이 꺼진 bounds에서 `/api/me`에 `relics` 키가 없고, 판의 `relics` 필드는 무시된다.
5. `/api/me`의 `have`가 bounds 순서다. 새 계정은 빈 목록이다.
6. `grant-relic` 뒤 목록에 든다. 모르는 id와 없는 사용자는 오류다. 두 번 줘도 한 행이다.
7. 계정 삭제 뒤 그 사용자의 장부 행이 없다.
8. `relics` 형식 오류(목록 아님, 5개, 겹침, 문자열 아님)는 `rejected`, `range`.
9. 모르는 id, 가지지 않은 id, `equipMax` 초과, 게스트 판의 유물은 `rejected`, `relic`이고 불씨가 없다.
10. 가진 유물을 낀 판은 `unranked`, `relic`이다. 표가 그대로 남고(`used_at` 없음) `best` 행이 없다. 불씨, 빛, `records`는 받는다.
11. `grow > 0`이고 유물도 있으면 사유는 `grown`이다.
12. `runs.relics`에 낀 id가 저장된다.
13. 드롭 고정값: pepper를 고정하고 어려움 완주 판을 `client_run_id` 200개로 올린 결과(드롭 수, 처음 5개의 id)가 기대값과 같다.
14. 쉬움, 중간 판은 드롭이 없다.
15. 엘리트와 보스가 0인 판, `ver < minVersion` 판, `rejected` 판, `guest_limit` 판은 드롭이 없다.
16. 드롭은 가지지 않은 것에서만 나온다. 17개를 가진 사용자는 남은 1개만 받는다. 18개면 없다.
17. 한 판에 최대 1개다.
18. 24시간 안에 상자 드롭 2개를 받으면 셋째는 없다. 24시간 뒤에는 다시 받는다. `grant-relic`으로 준 것은 세지 않는다.
19. 한 묶음에서 앞 판이 준 유물을 뒤 판이 낄 수 있다.
20. `duplicate` 결과에 처음과 같은 `relic`이 있다.
21. 게스트 어려움 판은 드롭 대상이고 하루 상한에 든다.
22. `rebuild-meta`, `rebuild-best` 전후로 장부와 `runs.coins`가 같다.
23. 도전 보상: 조건을 채운 3번째, 6번째 날의 판에 `src = daily` 유물이 붙는다. 같은 날 둘째 판, 59초 판, `unranked` 판에는 없다.
24. 도전 보상은 하루 2개 상한에 세지 않는다. 다 가졌으면 없다.
25. `dailyLeft`가 3, 2, 1, 3 순서로 바뀐다.
26. `bounds.daily`가 없으면 `dailyLeft` 키가 없고 도전 보상이 없다.

### 8.2 클라이언트 (node)

`tools/test-relics.js`:
1. 유물 18개, id 형식과 겹침 없음, `fx` 키가 6.1의 목록 안, 한 유물에 `fx` 키 하나.
2. 이름, 효과 문구, 이야기가 비어 있지 않고 이야기는 60자 이하이며 가운뎃점과 긴 대시가 없다.
3. `dropPermille`의 키가 난이도 표 안이고 `equipMax`가 2다.
4. `begin(true, ...)`(맨몸)과 장착 없는 `begin`의 스냅이 기본값과 같다. `metaSnap`이 바뀌지 않는다.
5. 유물 2개로 `begin`하면 해당 칸만 바뀐다. `metaSnap`에 더하는 5종이 재주 값 위에 더해진다(예: c4의 36에서 33).
6. 가지지 않은 id, 모르는 id, 3번째 id는 걸러진다.
7. `begin`을 두 번 불러도 값이 쌓이지 않는다.
8. `applyStats`: `on`이 거짓이면 아무것도 바꾸지 않는다. 참이면 4종만 더한다.
9. `toggle`: 끼기, 빼기, 2개가 찼을 때 거부, 저장 왕복, 깨진 저장 값.

`tools/test-account.js` 추가:
10. `/api/me`의 `relics`가 저장되고 `relicsHave()`가 돌려준다. 키가 없으면 빈 목록이다.
11. 유물 판의 요약에 `relics`가 있고 표가 붙지 않는다. 미리 받은 표가 풀에 남는다.
12. 판 결과의 `relic`이 방금 끝난 판이면 `relicNew`가 서고, 아니면 안내 글이 선다.
13. 로그아웃과 401 뒤 `relicsHave()`가 빈 목록이다. 계정을 바꾸면 새 계정의 목록이다.
14. 옛 저장본(`relics` 칸 없음)이 그대로 읽힌다.
15. 사유 `relic`의 결과 문구.

### 8.3 버전과 순서

| 순서 | 내용 | 버전 |
|---|---|---|
| 1 | 난이도별 순위(진행 중) | 1.3.3 |
| 2 | REFACTOR-ESM R0 | 릴리스 없음 |
| 3 | 도감 | 1.4.0 |
| 4 | 오늘의 도전 | 1.5.0 |
| 5 | 유물. U1~U4, U6은 3, 4와 같은 기간에 가지에서 먼저 할 수 있다 | 1.6.0 |
| 6 | REFACTOR-ESM R1 이후 | 사용자 결정 |

판단:
- 1.6.0이 맞다. 유물은 도감 구획(1.4.0)과 오늘의 도전 보상(1.5.0)에 얹히고, 마이그레이션도 V6 다음이다. 앞에 두면 U5와 U11을 나중에 따로 내야 한다.
- 먼저 해 둘 수 있는 것: U1, U2(데이터와 bounds), U3, U4(서버, V6 병합 뒤), U6(모듈). 판 로직이나 화면을 건드리지 않는다.
- U7(판 적용)은 R0 뒤에 넣는다. 일반 판이 그대로인지 `stateHash`로 확인한다.
- 리팩터링과의 관계: 도감, 오늘의 도전과 같은 이유로 R1 앞에 둔다. 판 로직의 접점은 8곳의 한두 줄이고, 새 모듈은 처음부터 인자를 받는 꼴로 쓴다. 다만 R1 앞에 넣는 기능이 세 번째다. `ui.js`가 약 3,300줄이 된다. 1.6.0을 R1 전의 마지막 기능으로 두는 것을 추천한다.
- 리팩터링 뒤 자리:

| 지금 파일 | R6 뒤 자리 | 층 |
|---|---|---|
| `js/data/relics.js` | `js/data/relics.js` | 1 |
| `js/relics.js` | `js/profile/relics.js`(`createRelics(deps)`) | 3 |
| `ui.js`의 유물 구획 | `js/ui/screens/growth.js` 안, 300줄을 넘으면 `screens/relics.js` | 6 |
| 판 로직의 훅 | 각 `sim/` 파일이 `profile`의 스냅을 읽는다(성장 스냅과 같은 방향) | 4 → 3 |

- 서버의 `VERSION = "1.0.0"`과 `minRankedVersion`은 그대로 둔다.

### 8.4 개인정보 문서

- 수정을 권장한다(필수는 아니다). 새로 받는 개인 정보는 없다. 다만 서버에 저장하는 게임 데이터가 는다. 유물 목록은 순위표에 공개되지 않는다.
- U14에서 `PRIVACY.md`와 `privacy.html`의 "저장하는 정보" 한 줄을 고친다: "생존 시간, 처치 수 같은 게임 판 기록과 성장 상태(불씨, 강화, 재주, 유물)". 지금 문서에는 1.2.0의 성장 상태도 적혀 있지 않아 같이 맞춘다. 시행일을 바꾸고 영어 요약의 `run records`를 `run records and progression`으로 고친다.
- "로그인 없이 플레이할 때 서버에 아무것도 저장하지 않습니다"는 그대로 맞다(3.7).
- 게임 안 안내문(`HELP_PRIVACY`)은 그대로 둔다.

## 9. 위험 요소

- **마이그레이션 번호.** `MIGRATIONS`는 자리 번호다. 유물과 오늘의 도전이 다른 가지에서 각각 "V6"을 더하면 병합 때 충돌한다. 먼저 병합된 쪽이 V6, 뒤가 V7이다. U3은 V6 병합 뒤에 시작한다.
- **가짜 판으로 드롭 노리기.** 표 없는 판은 실제 시간을 확인하지 않는다. 하루 2개 상한으로 묶었다. 순위와 불씨에는 영향이 없다.
- **체감 확률.** 어려움을 5분 버티는 사용자는 판당 약 14%다. 너무 느리면 `js/data/relics.js`의 숫자 두 개만 바꾸고 bounds를 다시 만든다. 이미 준 유물은 장부에 있어 영향이 없다.
- **결과 화면의 늦은 응답.** 드롭은 응답이 와야 보인다. 느린 통신에서는 결과 화면을 떠난 뒤에 안내 글로 뜬다. 판 중 연출은 없다.
- **`ui.js` 크기.** 유물 구획 약 250줄, 결과와 홈 약 50줄이 는다. `// ===== 유물 =====` 한 구역에 모은다.
- **`metaSnap`에 더하는 방식.** `relics.begin`이 `meta.begin`보다 먼저 불리면 값이 지워진다. `newRun`의 두 줄을 붙여 두고 테스트 5번이 순서를 지킨다.
- **도둑 방울의 그림.** `freezeT`를 쓰면 한울의 빙결 그림(`render.js` 1501행)이 도둑에 1초 보인다. 어색하면 `slowEnemy`(감속 0.05배, 1초)로 바꾼다. 판정 차이는 작다.
- **캐시된 옛 클라이언트.** 1.5.x 이하는 유물을 모른다. 서버는 `minVersion`으로 드롭을 막고, 옛 클라이언트는 응답의 `relics` 키를 무시한다.
- **유물과 성장이 겹친 판.** 둘 다 켠 판은 맨몸보다 꽤 쉽다. 순위에 오르지 않아 공정성 문제는 없다. 봇 완주율은 U13에서 같이 적어 둔다.
- **pepper 교체.** 굴림 결과의 흐름이 달라질 뿐이다. 이미 준 유물은 장부에 있다.
- **아이콘 18개.** 그림이 늦어도 대체 그림(색 원판과 글자)으로 릴리스할 수 있다. 권장은 그림을 넣고 내는 것이다.

## 10. 확인 필요

측정이나 코드 확인으로 풀 것(사용자에게 묻지 않는다):
1. 유물 판 봇의 `kpmPeak`(부싯돌, 몽당 초, 길잡이 초). 4.1의 규칙으로 `kpmMax`를 올릴지 정한다.
2. `freezeT`로 멈춘 도둑의 모습(9장). `slowEnemy`로 바꿀지 정한다.
3. 성장 화면 구획 3칸과 6열 격자가 360x640 세로에서 탭 바 위에 다 들어가는지(스냅).
4. 도감 구획 6칸이 폭 320px 기기에서 글자가 넘치지 않는지. 넘치면 5.5의 대안으로 간다.
5. `ui.js`의 `btns` 배열 칸 수가 유물 구획의 버튼 수(탭 5, 구획 3, 격자 18, 장착 칸 2, 버튼 1)보다 큰지.
6. `storage.js`의 `load`가 `DEF_ACC.relics = null`을 `meta`와 같은 방식으로 읽는지(`typeof null`이 `object`라 될 것으로 보이나 테스트 14번으로 확인).
7. 오늘의 도전 B5가 끝났을 때 보상 조건의 최종 모양. 2.3의 날 수 세기가 그 조건과 같은 식을 써야 한다.
8. `tools/check-bot-runs.py`가 요약의 모르는 키(`relics`)를 그냥 지나가는지.
9. 뼈 주사위만 낀 맨몸 판에서 다시 뽑기 버튼이 뜨는지(`ui.js` 126행이 `LW.meta.snap.rerolls`를 읽으므로 될 것으로 보인다).
10. 길잡이 초의 `LW.spawnCandle(true)`가 `LW.player.reset()` 뒤의 위치(0, 0)를 쓰는지.

사용자에게 물을 것(답이 없으면 적힌 대로 진행한다):
1. 확률과 속도: 상자당 어려움 3%, 지옥 5%, 하루 2개 상한, 오늘의 도전 3일마다 1개. 이대로 갈지.
2. "첫 레벨업 카드 1장 더"를 "다시 뽑기 +1"로 바꾼 것(1.1). 카드 4장을 원하면 레벨업 화면 작업이 따로 필요하다.
3. 1.6.0을 R1 앞에 넣고, 그 뒤에 리팩터링 R1을 시작하는 순서(8.3).
