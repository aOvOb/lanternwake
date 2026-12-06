# Lanternwake(등불지기) 개인정보처리방침

시행일: 2026-12-07

Lanternwake는 https://game.aovob7.duckdns.org 에서 운영하는 개인 비영리 브라우저 게임입니다. 이 문서는 게임이 어떤 정보를 받고 저장하는지 설명합니다.

## 로그인 없이 플레이할 때

- 서버에 아무것도 저장하지 않습니다.
- 설정과 기록은 사용자의 브라우저(localStorage)에만 저장됩니다.

## Google 계정으로 로그인할 때

**받는 정보**
- Google 계정의 고유 식별자(`sub`) 하나만 받습니다.
- 요청 범위가 `openid`뿐이라 이메일, 이름, 프로필 사진은 받지 않습니다.

**저장하는 정보**
- 식별자를 서버 비밀값으로 해시(HMAC)한 값. 식별자 원본은 저장하지 않습니다.
- 사용자가 정한 닉네임
- 생존 시간, 처치 수 같은 게임 판 기록과 성장 상태(불씨, 강화, 재주, 유물). 오늘의 도전으로 한 판이면 그 도전의 날짜도 함께 저장합니다.
- 유물 장부. 어떤 유물을 언제 어떻게(상자, 오늘의 도전 보상 등) 얻었는지 기록하며 서버에 저장합니다. 순위표에는 공개되지 않습니다.
- 게임 설정 3가지
- 로그인 세션을 확인하는 값의 해시

**저장하지 않는 정보**
- IP 주소. 과도한 요청을 막는 데만 쓰고, 서버 메모리에만 잠시 두며 디스크에는 저장하지 않습니다.

## 이용 목적과 공개 범위

- 저장한 정보는 기기 사이의 기록 동기화와 순위표에만 씁니다.
- 순위표에는 닉네임, 기록, 달성일만 공개됩니다.
- 오늘의 도전 하루 순위에는 닉네임, 생존 시간, 처치 수, 레벨, 캐릭터, 달성 시각이 보입니다. 오늘부터 7일 전 날짜까지 볼 수 있고, 그보다 오래된 날짜의 순위는 서버가 지웁니다.
- 하루 순위에서 지워진 뒤에도 그 판의 기록(날짜 포함)은 서버에 남지만 다른 사람에게 보이지 않습니다. 계정을 삭제하면 함께 지워집니다.
- 광고, 분석 도구, 제3자 제공은 없습니다.

## 보관과 삭제

- 정보는 계정을 삭제할 때까지 보관합니다.
- 게임 안 ACCOUNT 화면의 "계정 삭제"로 서버의 계정과 기록을 모두 지울 수 있습니다. 성장 상태와 유물 장부도 계정과 함께 지워집니다.
- 서버 백업은 비공개 저장소에 최대 30일 보관된 뒤 자동으로 지워집니다.
- Google 쪽 연결은 https://myaccount.google.com/connections 에서 끊을 수 있습니다.

## 문의

https://github.com/aOvOb/lanternwake/issues

---

# Privacy Policy (English summary)

- Without login, nothing is stored on the server.
- With Google login, the game requests only the `openid` scope and receives only the account identifier (`sub`); no email, name or photo.
- The server stores a keyed hash (HMAC) of that identifier, your nickname, run records and progression (embers, upgrades, skills, relics) and three settings. The relic ledger (which relic you obtained, when and how) is stored on the server and is not shown on leaderboards; it is deleted with your account. IP addresses are kept in memory only, for rate limiting.
- Data is used only for syncing records and the leaderboard, which shows nickname, record and date. No ads, analytics or third-party sharing.
- Delete your account and all records with "계정 삭제" (Delete account) on the in-game ACCOUNT screen. Backups expire after 30 days.
- The daily challenge ranking also shows nickname, survival time, kills, level, character and time of the run. It is visible for today and the previous 7 days; older daily rankings are deleted from the server. The run record itself (with its challenge date) stays until you delete your account but is not shown to others.
- Contact: https://github.com/aOvOb/lanternwake/issues
