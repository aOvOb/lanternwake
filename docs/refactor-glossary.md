# 리팩터링 용어표

REFACTOR-ESM.md 3.2와 R1a(공유 필드 전수 조사)의 결과다. 코드에서 줄인 이름을 풀어 쓴 이름으로 바꾼 기록과, 바꾸지 않고 둔 이름의 뜻을 적는다.

## 1. 파일 안 별칭과 지역 이름

별칭은 `var g = LW.game`처럼 파일이나 함수 안에서 전역 객체를 짧게 부르는 변수다. 이름 바꾸기는 스코프 분석으로 하고(같은 이름의 다른 변수를 건드리지 않는다), 새 이름이 이미 쓰이는 곳은 건너뛴다.

| 옛 이름 | 새 이름 | 대상 |
|---|---|---|
| `g` | `run` | `LW.game`(한 판의 상태). 함수 인자로 받는 판 상태도 같다 |
| `P` | `player` | `LW.player` |
| `P` | `params` | `LW.params`(주소 매개변수) |
| `S` | `skill` | `LW.skill` |
| `S` | `stats` | `player.stats`(패시브와 성장이 만든 배율) |
| `w` | `weapon` | 무기 인스턴스(`LW.makeWeapon`이 만든 칸) |
| `L` | `row` | 무기 레벨 표의 한 줄(`LW.weaponLevel`, `LW.weaponRow`) |
| `L` | `LANTERN` | `LW.LANTERN` |
| `b` | `base` | 무기 정의의 `base` 표 |
| `e` | `enemy` | 적 풀의 칸 |
| `v` | `view` | `LW.view`(화면 크기) |
| `R` | `renderState` | `LW.render` |
| `R` | `orbitRadius`, `radius` | 무기 반지름 계산값 |
| `FXI` | `FX_ID` | `LW.FX.ID` |
| `fxe` | `effects` | `LW.effects` |
| `B` | `BEHAVIORS` | `LW.WEAPON_BEHAVIORS` |
| `B` | `BRAZIER` | `LW.LANTERN.brazier` |
| `K` | `AREA` | `LW.AREA` |
| `K` | `PICKUP` | `LW.PK` |
| `A` | `account` | `LW.account` |
| `A` | `audio` | `LW.audio` |
| `M` | `RULES` | `LW.META`(성장 규칙 표) |
| `UIK` | `kit` | `LW.UI`(ui-kit.js) |
| `lu` | `levelup` | `LW.levelup` |
| `pk` | `pickups`, `pickup` | `LW.pickups`(풀), 풀의 칸 |
| `sp` | `spawner` | `LW.spawner`(속도 `sp`는 그대로) |
| `inp` | `input` | `LW.input` |
| `at` | `autotest` | `LW.autotest` |
| `q` | `quality` | `LW.quality` |
| `mn`, `hm`, `rz`, `pz`, `ac`, `gr`, `gi`, `tl` | `menuLayout`, `homeLayout`, `resultLayout`, `pauseLayout`, `accountLayout`, `growthLayout`, `growthInfo`, `titleFlame` | `ui.js`의 화면별 배치 객체. `gi`는 성장 탭 표시 캐시, `tl`은 타이틀 등불 깜빡임 상태다 |

바꾸지 않은 것: `effects.js`의 `P`(파티클 프리셋, `preset`이 이미 있다)와 `account.js` `buildSummary`의 `g`(`run` 지역 변수가 이미 있다)는 충돌이라 그대로다. 같은 글자가 다른 뜻으로 쓰인 곳(`w`가 너비, `e`가 이벤트나 `catch`의 오류, `g`가 그라디언트나 오디오 게인, `q`가 주소 매개변수 읽기 도구, `sp`가 속도, `K`가 비율 계수)은 그대로 둔다.

## 2. 풀

| 옛 이름 | 새 이름 | 비고 |
|---|---|---|
| `pool.n` | `pool.count` | 활성 칸 수. `LW.makePool`이 돌려주는 객체와 그 별칭에만 적용한다 |
| `pool.size` | `pool.capacity` | 풀의 칸 수 |

`ui.js`의 `hm.size`, `rz.size`는 풀이 아니라 배치 필드라 그대로다.

## 3. 공유 필드 전수 조사(R1a)

조사 방법: 필드 이름을 `grep -w`로 모두 찾아 객체 종류별로 나눴다. 데이터 표의 키(`dmg`, `cd`, `n`, `r`, `dur`, `kbRes` 등)와 바깥과 약속된 이름(서버 JSON, 저장소 키, 자동 검사 결과 JSON 키, 주소 매개변수)은 바꾸지 않는다.

### 3.1 바꾼 필드

| 옛 이름 | 새 이름 | 객체 | 뜻 | 사용처 |
|---|---|---|---|---|
| `cdT` | `cdLeft` | 무기 인스턴스, 스킬 | 남은 쿨다운(초) | `behaviors.js`, `levelup.js`, `skill.js`, `ui.js`, `autotest.js` |
| `stT` | `phaseLeft` | 무기 인스턴스 | 광륜(후광)이 켜짐과 꺼짐을 바꾸기까지 남은 시간 | `behaviors.js`, `levelup.js` |
| `hfx` | `hitFxTier` | 무기 인스턴스 | 지금 적용된 명중 이펙트 단계(1 기본, 2 진화) | `behaviors.js` |
| `tgt` | `targetBrazier` | 적(심지 도둑) | 노리는 봉화 칸. -1이면 플레이어 | `enemies.js`, `spawner.js`, `autotest.js` |
| `chestN` | `chestsNormal` | 판 상태 | 열지 않은 일반 상자 수 | `game.js` |
| `chestB` | `chestsBoss` | 판 상태 | 열지 않은 보스 상자 수 | `game.js` |

자동 검사 결과 JSON의 키(`skillCd` 등)는 그대로 두었다.

### 3.2 바꾸지 않은 필드와 뜻

| 필드 | 객체 | 뜻 | 바꾸지 않은 이유 |
|---|---|---|---|
| `tickT` | 무기 인스턴스, 장판 | 다음 피해 판정까지 남은 시간 | 무기와 장판에서 뜻은 같지만 `render.js`가 장판 쪽을 읽고 있어 한 커밋에 묶으면 범위가 넓다 |
| `kbX`, `kbY` | 적 | 넉백 속도 | 읽기 쉬운 약어. 넉백 계열 이름(`kbRes`)과 한 벌이다 |
| `kbRes` | 적, 적 데이터 표 | 넉백 저항 0~1 | 데이터 표의 키라 그대로 둔다 |
| `aiT`, `aiT2`, `aiState`, `ax`, `ay` | 적 | AI 상태 번호, 상태 타이머, 고정한 방향 | 적 AI 함수 안에서만 쓰이고 주석이 뜻을 설명한다 |
| `burstLeft`, `burstT`, `volley` | 무기 인스턴스 | 연발 남은 수, 연발 간격 타이머, 일제 사격 횟수 | 이미 읽을 수 있는 이름 |
| `swOn`, `swT`, `swD`, `swC`, `swN`, `swR`, `swSpan`, `swCirc`, `swFlip` | 무기 인스턴스(낫) | 휘두름 상태 | 낫 전용 필드 묶음. R6에서 `scythe.js`로 나눌 때 함께 정리한다 |
| `px`, `py`, `pn` | 무기 인스턴스(광륜) | 궤적 기록 버퍼와 개수 | 그리기와 갱신이 같은 배열을 공유한다. R6에서 정리한다 |
| `curR`, `pulse`, `fxAcc`, `regenT`, `ang`, `on` | 무기 인스턴스 | 현재 반지름, 맥박, 이펙트 누적, 재생 타이머, 각도, 켜짐 | 무기 종류마다 쓰는 곳이 달라 R6에서 파일을 나눌 때 정리한다 |
| `hitCd`, `hitIds`, `hitT`, `hitN` | 적, 투사체 | 같은 대상을 다시 때리기까지의 기록 | 풀 칸의 버퍼 이름. 뜻이 분명하다 |

## 4. R3 상수(`js/config.js`)

| 이름 | 값 | 뜻 | 쓰는 곳 |
|---|---|---|---|
| `LW.POLICY.OIL_DROP_CHANCE` | 0.003 | 일반 적 처치 때 기름이 떨어질 확률 | `weapons/behaviors.js` |
| `LW.POLICY.SPORE_BLAST` | `{ r: 55, dmg: 14, warn: 0.6 }` | 부푼 포자 폭발의 반경, 플레이어 피해, 예고 시간(초) | `weapons/behaviors.js` |
| `LW.POLICY.COOLDOWN_FLOOR` | 0.4 | 쿨다운 배율의 하한 | `weapons/behaviors.js` |
| `LW.POLICY.KILL_BURST_PIECES` | `[6, 4, 2]` | 처치 때 튀는 조각 수, 화질 단계 순 | `weapons/behaviors.js` |
| `LW.POLICY.MIN_DIR_LEN` | 0.01 | 방향 벡터를 정규화하는 최소 길이 | `entities/enemies.js`, `pickups.js`, `projectiles.js` |
| `LW.STATE` | 상태 이름 13개(값은 같은 문자열) | 게임 상태 이름 | `js/` 전체(파일마다 `const STATE = LW.STATE;`) |
| `LW.OVERLAY_STATES` | 상태 이름 10개를 키로 가진 표 | 입력을 놓아야 하는 덮개 상태 | `game.js` `setState` |
| `LW.AUTOTEST` | `LW.params.autotest > 0` | 자동 검사 중인지. 판단은 `config.js`에서 한 번만 한다 | `js/` 전체. `LW.autotest.active`는 같은 값을 복사해 둔 것 |

바꾸지 않은 것:

- `effects.js`의 `life > 0.01`과 `enemies.js`의 밀어내기 `0.01`은 방향 정규화가 아니라 다른 뜻이라 `MIN_DIR_LEN`으로 묶지 않았다.
- `render.js`의 메뉴 배경 상태 목록은 `CODEX`, `SETTINGS`가 출발 화면에 따라 갈려 표 하나로 만들 수 없어 그대로 두었다.
- `autotest.js`의 "플레이 중이 아닌 화면" 거름 목록은 쓰는 곳이 하나라 표로 만들지 않았다.

## 5. 다음 단계에 남기는 것

- 필드 이름 바꾸기는 객체 종류를 구분하지 못하는 정규식으로는 하지 않았다. 3.2의 필드는 R6에서 무기 파일을 나눌 때 같이 본다.
- `sig.stat` 문자열과 레벨업 카드 문구가 데이터 표의 키 이름으로 찾기 때문에 표의 키는 R6 이후에도 바꾸지 않는다.
