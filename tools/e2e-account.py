#!/usr/bin/env python3
"""계정 종단 검사: 개발 서버(tools/devserver.py)와 실시간 헤드리스 Chrome으로
가짜 로그인 -> 판 제출 -> 닉네임 -> 순위표 -> 로그아웃 화면까지 돌리고 스냅샷을 저장한다.
시나리오는 맨몸 판, 성장 판(&meta=mid), 오늘의 도전 한 판(&dailyrun=1), 유물 판 둘(&relics=id)이다.
유물 판은 서버 CLI grant-relic으로 개발 계정에 유물을 준 판(unranked, 사유 relic)과 주지 않은 판(rejected, 사유 relic)이다.

사용법: python tools/e2e-account.py [스냅샷 폴더] [--port 8090] [--seconds 40]
- 서버의 경과 시간 검사(elapsed) 때문에 가상 시간이 아니라 실제 시간으로 돈다(약 1분).
- 통과하면 종료 코드 0. 스냅샷은 PNG로 저장한다(ACCOUNT, RANKING 화면 확인용).
"""
import argparse
import base64
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHROME = os.environ.get("CHROME", r"C:\Program Files\Google\Chrome\Application\chrome.exe")
MARK = "lw-e2e-profile-marker"


def kill_tree(p):
    if os.name == "nt":
        subprocess.run(["taskkill", "/T", "/F", "/PID", str(p.pid)], capture_output=True)
    else:
        p.terminate()


def kill_chrome():
    if os.name == "nt":
        ps = ("Get-CimInstance Win32_Process -Filter \"Name='chrome.exe'\" | Where-Object { $_.CommandLine -like '*%s*' }"
              " | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }" % MARK)
        subprocess.run(["powershell", "-NoProfile", "-Command", ps], capture_output=True)


def seed(port, n):
    """개발 서버에 가짜 플레이어 n명을 만들고 30초짜리 판을 올린다(표를 먼저 받고 32초 기다려 elapsed 검사를 통과시킨다)."""
    import http.client

    def call(method, path, cookie, body=None, ip="10.7.0.1"):
        c = http.client.HTTPConnection("127.0.0.1", port, timeout=20)
        h = {"Origin": "http://localhost:%d" % port, "Content-Type": "application/json", "X-Real-IP": ip}
        if cookie:
            h["Cookie"] = cookie
        c.request(method, path, body=json.dumps(body).encode() if body is not None else (b"{}" if method != "GET" else None), headers=h)
        r = c.getresponse()
        data = r.read()
        return r, (json.loads(data) if data and data[:1] in b"{[" else None)

    players = []
    for i in range(n):
        ip = "10.7.%d.%d" % (i // 200, i % 200 + 1)       # 요청 제한(IP별)에 걸리지 않게 사용자마다 다른 주소로 보낸다
        r, _ = call("GET", "/api/dev/login?name=seed%d" % i, None, ip=ip)
        cookie = r.getheader("Set-Cookie").split(";")[0]
        r, t = call("POST", "/api/runs/tickets", cookie, {"count": 1}, ip=ip)
        call("PUT", "/api/me/nickname", cookie, {"nickname": "Seed%02d" % i}, ip=ip)
        players.append((cookie, t["tickets"][0]["id"], i, ip))
    print("시드: 표 %d장을 받았다. 32초 기다린다" % len(players), flush=True)
    time.sleep(32)
    for cookie, tid, i, ip in players:
        kills = 20 + (i * 37) % 90
        run = {"clientRunId": "seed-run-%04d" % i, "ticket": tid, "ver": "0.2.0", "timeMs": 30000 + (i % 7) * 1000, "kills": kills,
               "level": 1, "won": False, "fullDawn": False, "elites": 0, "bosses": 0,
               "kpm": [kills], "lvm": [1], "endedAt": int(time.time())}
        r, d = call("POST", "/api/runs", cookie, {"runs": [run]}, ip=ip)
        if not d or d["results"][0]["status"] not in ("ranked", "unranked"):
            print("시드 실패:", i, d)


def parse():
    ap = argparse.ArgumentParser()
    ap.add_argument("out", nargs="?", default=os.path.join(tempfile.gettempdir(), "lw-e2e-snaps"))
    ap.add_argument("--port", type=int, default=8090)
    ap.add_argument("--seconds", type=int, default=40, help="판을 이 시각에 사망시킨다(30초 미만은 순위 제외)")
    ap.add_argument("--window", default="412,915", help="창 크기. 가로 화면은 915,412")
    ap.add_argument("--seed", type=int, default=0, help="먼저 가짜 플레이어 N명의 판을 서버에 올려 순위표를 채운다(약 35초 더 걸림)")
    ap.add_argument("--offline", action="store_true", help="계정 서버 없이 띄운다(오프라인 표시와 게임 정상 동작 검사)")
    ap.add_argument("--query", default="", help="주소 매개변수를 더한다(예: &debug=1)")
    ap.add_argument("--only", choices=["both", "bare", "grown", "daily", "relic", "relicbad", "gloom"], default="both",
                    help="맨몸 판(순위 반영), 성장 판(&meta=mid, 순위 제외), 오늘의 도전 판(&dailyrun=1), 유물 판(relic: 가진 유물, relicbad: 안 가진 유물), 그믐 숲 판(&map=gloom, 순위 제외) 시나리오 중 무엇을 돌릴지. 기본은 모두(차례로, Chrome 1개씩)")
    return ap.parse_args()


def daily_bounds(work):
    """도전 판 시나리오용 bounds: 이 저장소의 게임 버전이 daily.minVersion(릴리스 전이라 더 높다) 미만이어도 순위에 오르게 낮춘다. 커밋된 bounds는 건드리지 않는다."""
    with open(os.path.join(ROOT, "server", "bounds.json"), encoding="utf-8") as f:
        b = json.load(f)
    ver = re.search(r"LW\.VERSION = '([0-9.]+)'", open(os.path.join(ROOT, "js", "config.js"), encoding="utf-8").read()).group(1)
    b["daily"]["minVersion"] = ver
    path = os.path.join(work, "bounds-daily.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(b, f)
    return path


RELIC_ID = "ashwick"


def relic_setup(port):
    """유물 판 시나리오의 준비: 개발 로그인으로 계정(e2e)을 먼저 만들어 id를 알아내고, 서버 CLI(grant-relic)로 유물을 준다.
    페이지의 devlogin=e2e는 같은 이름이라 같은 계정으로 로그인한다. 계정 id를 돌려준다."""
    import http.client
    c = http.client.HTTPConnection("127.0.0.1", port, timeout=20)
    c.request("GET", "/api/dev/login?name=e2e", headers={"Origin": "http://localhost:%d" % port, "X-Real-IP": "10.7.9.1"})
    r = c.getresponse()
    r.read()
    cookie = r.getheader("Set-Cookie").split(";")[0]
    c = http.client.HTTPConnection("127.0.0.1", port, timeout=20)
    c.request("GET", "/api/me", headers={"Origin": "http://localhost:%d" % port, "Cookie": cookie, "X-Real-IP": "10.7.9.1"})
    uid = json.loads(c.getresponse().read())["user"]["id"]
    return uid


def grant_relic(data, uid):
    env = dict(os.environ, DATA=data)
    out = subprocess.run([sys.executable, os.path.join(ROOT, "server", "game_api.py"), "grant-relic", str(uid), RELIC_ID],
                         env=env, capture_output=True, text=True, encoding="utf-8")
    print("grant-relic:", (out.stdout + out.stderr).strip())
    return out.returncode == 0


def scenario(a, mode):
    """판 하나를 끝까지 돌리고 검사한다. mode: bare(맨몸 판), grown(성장 프리셋 &meta=mid로 grown 판이 순위에서 빠지는지), daily(서버가 정한 오늘의 도전 한 판), gloom(&map=gloom 판이 map으로 순위에서 빠지는지)."""
    grown = mode == "grown"
    daily = mode == "daily"
    relic = mode in ("relic", "relicbad")
    gloom = mode == "gloom"
    query = a.query + ("&map=gloom" if gloom else "") + ("&meta=mid" if grown else "") + ("&dailyrun=1" if daily else "") + ("&relics=" + RELIC_ID if relic else "")
    out = os.path.join(a.out, mode) if mode != "bare" else a.out
    seconds = max(a.seconds, 70) if daily else a.seconds         # 보상(불씨 +60)은 60초 이상 판에만 붙는다
    os.makedirs(out, exist_ok=True)
    work = tempfile.mkdtemp(prefix="lw-e2e-")
    data, sink, profile = (os.path.join(work, n) for n in ("data", "sink", "profile"))
    env = dict(os.environ, BOUNDS=daily_bounds(work)) if daily else None
    srv = subprocess.Popen([sys.executable, os.path.join(ROOT, "tools", "devserver.py"), "--port", str(a.port),
                            "--api-port", str(a.port + 1), "--data", data, "--sink", sink] + (["--no-api"] if a.offline else []),
                           stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", env=env)
    chrome = None
    ok = False
    try:
        line = ""
        for _ in range(10):            # 계정 서버의 시작 줄이 먼저 나올 수 있다
            line = srv.stdout.readline()
            if line.startswith("ready") or not line:
                break
        if not line.startswith("ready"):
            print("개발 서버가 뜨지 않음:", line)
            return 1
        if a.seed:
            seed(a.port, a.seed)
        uid = None
        if relic:
            uid = relic_setup(a.port)
            if mode == "relic" and not grant_relic(data, uid):
                print("grant-relic 실패")
                return 1
        url = ("http://localhost:%d/index.html?autotest=%d&rt=1&acct=1&sink=1&devlogin=e2e&god=1&dieat=%d&flow=acct&guestrec=1&nosw=1%s"
               % (a.port, seconds + 30, seconds, query))
        if a.offline:
            url = ("http://localhost:%d/index.html?autotest=%d&rt=1&acct=1&sink=1&devlogin=e2e&god=1&dieat=%d&flow=acct&nosw=1%s"
                   % (a.port, seconds + 30, seconds, query))
        chrome = subprocess.Popen([CHROME, "--headless=new", "--disable-gpu", "--user-data-dir=" + profile, "--window-size=" + a.window,
                                   "--disable-renderer-backgrounding", "--disable-background-timer-throttling",
                                   "--disable-backgrounding-occluded-windows", "--no-first-run", "--" + MARK, url],
                                  stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        res = os.path.join(sink, "result.json")
        end = time.time() + seconds * 2 + 120
        while time.time() < end and not os.path.exists(res):
            time.sleep(1)
        if not os.path.exists(res):
            print("결과가 오지 않음")
            return 1
        time.sleep(2)           # 스냅샷 업로드가 끝나기를 기다린다
        d = json.load(open(res, encoding="utf-8"))
        for name in sorted(os.listdir(sink)):
            if name.endswith(".b64"):
                png = os.path.join(out, name[:-4] + ".png")
                with open(png, "wb") as f:
                    f.write(base64.b64decode(open(os.path.join(sink, name)).read()))
                print("snap:", png)
        acc = d.get("account", {})
        if a.offline:
            print("오류:", d.get("errors"))
            print("판: gameTime=%s kills=%s" % (d.get("gameTime"), d.get("kills")))
            print("계정:", json.dumps(acc, ensure_ascii=False))
            checks = [
                ("자동 검사 오류 없음(서버가 없어도 게임은 정상)", d.get("ok")),
                ("판이 끝까지 진행됨", (d.get("gameTime") or 0) >= seconds - 1),
                ("계정 상태가 offline", acc.get("status") == "offline" and acc.get("netUp") is False),
                ("로그인되지 않은 게스트", acc.get("loggedIn") is False),
                ("결과 줄은 로그인 안내", any("로그인하면 순위에" in x for x in acc.get("flow", [])) or "로그인하면" in str(acc.get("resultLine"))),
                ("순위표는 비어 있음(저장본 없음)", acc.get("boards", {}).get("time", {}).get("rows") == 0 and acc.get("boards", {}).get("time", {}).get("stale") is True),
            ]
            ok = True
            for name, passed in checks:
                print(("통과  " if passed else "실패  ") + name)
                ok = ok and bool(passed)
            return 0 if ok else 1
        con = sqlite3.connect("file:%s?mode=ro" % os.path.join(data, "game.db").replace("\\", "/"), uri=True)
        # 시드 플레이어가 있어도 이 검사의 사용자(닉네임을 AutoOwl로 바꾼 계정)만 본다
        runs = con.execute("SELECT r.status, r.reason, r.time_ms, r.kills, r.level, r.char FROM runs r JOIN users u ON u.id = r.user_id"
                           " WHERE u.nickname = 'AutoOwl'").fetchall()
        users = con.execute("SELECT nickname, nickname_set FROM users WHERE nickname = 'AutoOwl'").fetchall()
        total = con.execute("SELECT COUNT(*) FROM runs").fetchone()[0]
        rec = con.execute("SELECT r.best_time_ms, r.best_kills, r.best_level, r.runs FROM records r JOIN users u ON u.id = r.user_id"
                          " WHERE u.nickname = 'AutoOwl'").fetchone()
        st = con.execute("SELECT s.json FROM settings s JOIN users u ON u.id = s.user_id WHERE u.nickname = 'AutoOwl'").fetchone()
        best = con.execute("SELECT b.board, b.v1 FROM best b JOIN users u ON u.id = b.user_id WHERE u.nickname = 'AutoOwl' ORDER BY b.board").fetchall()
        mrow = con.execute("SELECT m.coins, m.coins_total, m.xp FROM meta m JOIN users u ON u.id = m.user_id WHERE u.nickname = 'AutoOwl'").fetchone()
        dly = con.execute("SELECT day, seed, mod FROM daily_days").fetchall()
        druns = con.execute("SELECT r.status, r.reason, r.time_ms, r.daily, r.coins FROM runs r JOIN users u ON u.id = r.user_id"
                            " WHERE u.nickname = 'AutoOwl' ORDER BY r.id").fetchall() if daily else []
        tks = con.execute("SELECT t.daily, t.used_at IS NOT NULL FROM tickets t JOIN users u ON u.id = t.user_id WHERE u.nickname = 'AutoOwl'").fetchall() if daily else []
        con.close()
        # 결과 화면 시점(서버가 판을 받은 뒤)의 화면 불씨: 자동 검사의 flow 기록 "coins=N"
        screen = None
        for x in acc.get("flow", []):
            mm = re.search(r"coins=(\d+)", x)
            if x.startswith("result:") and mm:
                screen = int(mm.group(1))
        # 제출한 판의 캐릭터가 순위표 응답에도 나오는지 본다(주소에 char=가 있으면 그 값, 없으면 oren)
        want_char = (re.search(r"[&?]char=([a-z0-9_-]+)", query) or [None, "oren"])[1]
        board_chars = []
        for board in ("time", "kills"):
            try:
                with urllib.request.urlopen("http://127.0.0.1:%d/api/leaderboard?board=%s" % (a.port, board), timeout=10) as resp:
                    ents = json.load(resp).get("entries", [])
                board_chars.append(sorted({e.get("char") for e in ents if e.get("nickname") == "AutoOwl"}))
            except Exception as e:
                board_chars.append(["오류: %r" % (e,)])
        if gloom:
            con = sqlite3.connect("file:%s?mode=ro" % os.path.join(data, "game.db").replace("\\", "/"), uri=True)
            gruns = con.execute("SELECT r.status, r.reason, r.map, r.time_ms, r.coins FROM runs r JOIN users u ON u.id = r.user_id"
                                " WHERE u.nickname = 'AutoOwl'").fetchall()
            con.close()
            print("오류:", d.get("errors"), "맵:", d.get("map"), "mapRule:", d.get("mapRule"))
            print("계정:", json.dumps(acc, ensure_ascii=False))
            print("서버 runs(status, reason, map, time_ms, coins):", gruns, "best:", best, "meta:", mrow, "화면 불씨:", screen)
            checks = [
                ("자동 검사 오류 없음", d.get("ok")),
                ("서버가 확인됨", acc.get("status") == "online" and acc.get("netUp") is True),
                ("판 1개가 unranked, map으로 저장되고 runs.map이 gloom", len(gruns) == 1 and gruns[0][:3] == ("unranked", "map", "gloom")),
                ("순위표(best)에 안 오름", best == [] and board_chars == [[], []]),
                ("결과 줄이 그믐 숲: 순위 제외", any("그믐 숲: 순위 제외" in x for x in acc.get("flow", []))),
                ("불씨를 줌(DB의 meta.coins가 화면 불씨와 같고 0보다 큼)", mrow is not None and screen is not None and mrow[0] == screen and screen > 0 and gruns[0][4] > 0),
                ("결과 JSON에 map이 gloom", d.get("map") == "gloom"),
                ("제출 뒤 대기열이 비었음", any("queue=0" in x for x in acc.get("flow", []))),
            ]
            ok = True
            for name, passed in checks:
                print(("통과  " if passed else "실패  ") + name)
                ok = ok and bool(passed)
            return 0 if ok else 1
        if relic:
            con = sqlite3.connect("file:%s?mode=ro" % os.path.join(data, "game.db").replace("\\", "/"), uri=True)
            rruns = con.execute("SELECT status, reason, relics, time_ms FROM runs WHERE user_id = ?", (uid,)).fetchall()
            rbest = con.execute("SELECT board FROM best WHERE user_id = ?", (uid,)).fetchall()
            ledger = con.execute("SELECT relic, src FROM relics WHERE user_id = ?", (uid,)).fetchall()
            con.close()
            print("오류:", d.get("errors"))
            print("계정:", json.dumps(acc, ensure_ascii=False))
            print("서버 runs(status, reason, relics, time_ms):", rruns, "best:", rbest, "장부:", ledger)
            want = ("unranked", "relic") if mode == "relic" else ("rejected", "relic")
            checks = [
                ("자동 검사 오류 없음", d.get("ok")),
                ("서버가 확인됨", acc.get("status") == "online" and acc.get("netUp") is True),
                ("장부: " + ("CLI로 준 유물만 있음(src=admin)" if mode == "relic" else "비어 있음"),
                 ledger == ([(RELIC_ID, "admin")] if mode == "relic" else [])),
                ("판 1개가 %s(%s)로 저장" % want, len(rruns) == 1 and (rruns[0][0], rruns[0][1]) == want),
                ("저장된 판이 낀 유물 %s를 기록" % RELIC_ID, len(rruns) == 1 and rruns[0][2] == RELIC_ID),
                ("순위표(best)에 안 오름", rbest == []),
                ("제출 뒤 대기열이 비었음", any("queue=0" in x for x in acc.get("flow", []))),
            ]
            ok = True
            for name, passed in checks:
                print(("통과  " if passed else "실패  ") + name)
                ok = ok and bool(passed)
            return 0 if ok else 1
        if daily:
            print("오류:", d.get("errors"))
            print("계정:", json.dumps(acc, ensure_ascii=False))
            print("서버 daily_days:", dly, "runs(day, status, reason, time_ms, daily, coins):", druns)
            print("서버 best:", best, "meta:", mrow, "표(daily, 사용):", tks, "화면 불씨:", screen)
            day = dly[0][0] if dly else ""
            day_entries = []
            try:
                with urllib.request.urlopen("http://127.0.0.1:%d/api/leaderboard?day=%s" % (a.port, day), timeout=10) as resp:
                    day_entries = [e.get("nickname") for e in json.load(resp).get("entries", [])]
            except Exception as e:
                day_entries = ["오류: %r" % (e,)]
            print("하루 순위 항목:", day_entries)
            line = next((x for x in acc.get("flow", []) if "오늘의 도전" in x), "")
            checks = [
                ("자동 검사 오류 없음", d.get("ok")),
                ("서버가 확인됨", acc.get("status") == "online" and acc.get("netUp") is True),
                ("서버가 오늘의 도전 날짜 하나를 정해 둠", len(dly) == 1),
                ("도전 판이 ranked이고 runs.daily가 그 날짜", len(druns) == 1 and druns[0][0] == "ranked" and druns[0][3] == day and druns[0][2] >= 60000),
                ("best에는 하루 보드 행만 있음(난이도 보드 없음)", len(best) == 1 and best[0][0] == "time.d" + day.replace("-", "")),
                ("하루 순위 응답에 내 닉네임", "AutoOwl" in day_entries),
                ("중간 난이도 보드(생존, 처치)에는 안 오름", board_chars == [[], []]),
                ("결과 줄이 오늘의 도전 순위와 불씨 +60", ("불씨 +60" in line) and ("오늘의 도전 1위" in line)),
                ("DB의 meta.coins가 화면 불씨와 같고 보상 60 이상", mrow is not None and screen is not None and mrow[0] == screen and druns and druns[0][4] >= 60),
                ("도전 표 한 장만 쓰였고 일반 표는 안 씀", sum(1 for t in tks if t[1]) == 1 and all(t[0] == day for t in tks if t[1])),
                ("제출 뒤 대기열이 비었음", any("queue=0" in x for x in acc.get("flow", []))),
            ]
            ok = True
            for name, passed in checks:
                print(("통과  " if passed else "실패  ") + name)
                ok = ok and bool(passed)
            return 0 if ok else 1
        print("순위표 char(AutoOwl):", board_chars)
        print("오류:", d.get("errors"))
        print("판: died=%s gameTime=%s kills=%s level=%s" % (d.get("died"), d.get("gameTime"), d.get("kills"), d.get("level")))
        print("계정:", json.dumps(acc, ensure_ascii=False))
        print("서버 runs(이 사용자):", runs, "전체", total)
        print("서버 users(이 사용자):", users)
        print("서버 records:", rec, "settings:", st and st[0], "best:", best)
        print("서버 meta(coins, coins_total, xp):", mrow, "화면 불씨:", screen)
        checks = [
            ("자동 검사 오류 없음", d.get("ok")),
            ("서버가 확인됨", acc.get("status") == "online" and acc.get("netUp") is True),
            ("성장 판이 grown 으로 순위 제외" if grown else "맨몸 판이 제출되어 ranked",
             len(runs) == 1 and ((runs[0][0], runs[0][1]) == ("unranked", "grown") if grown else runs[0][0] == "ranked")),
            ("제출한 판의 char가 DB에 저장(%s)" % want_char, len(runs) == 1 and runs[0][5] == want_char),
            ("성장 판은 순위표에 안 오름" if grown else "순위표 두 보드의 항목에 char가 나옴",
             board_chars == [[], []] if grown else board_chars == [[want_char], [want_char]]),
            ("결과 줄에 성장 판: 순위 제외" if grown else "결과 줄에 순위 반영",
             any(("성장 판: 순위 제외" if grown else "순위 반영") in x for x in acc.get("flow", []))),
            ("DB의 meta.coins가 화면 불씨와 같고 0보다 큼(화면 %s)" % screen, mrow is not None and screen is not None and mrow[0] == screen and screen > 0),
            ("DB의 meta.xp가 0보다 큼(빛 지급)", mrow is not None and mrow[2] > 0),
            ("닉네임이 서버에 저장", users == [("AutoOwl", 1)]),
            ("게스트 기록이 한 번 합쳐짐(최고 120초, 횟수 3+1)", rec is not None and rec[0] == 120000 and rec[3] == 4),
            ("성장 판은 best 에 안 들어감" if grown else "게스트 기록은 순위표에 안 들어감(순위표 값은 이번 판)",
             best == [] if grown else (best == [("kills", d.get("kills")), ("time", 40017)] or (len(best) == 2 and dict(best).get("time") == runs[0][2]))),
            ("소리 꺼짐 설정이 서버에 올라감", st is not None and json.loads(st[0]).get("sound") is False),
            ("순위표 두 보드에 기록(성장 판은 비어도 됨)", grown or (acc.get("boards", {}).get("time", {}).get("rows", 0) >= 1 and acc.get("boards", {}).get("kills", {}).get("rows", 0) >= 1)),
            ("마지막은 로그아웃된 게스트", acc.get("loggedIn") is False),
            ("제출 뒤 대기열이 비었음", any("queue=0" in x for x in acc.get("flow", []))),
        ]
        ok = True
        for name, passed in checks:
            print(("통과  " if passed else "실패  ") + name)
            ok = ok and bool(passed)
    finally:
        if chrome:
            kill_chrome()
            try:
                chrome.kill()
            except OSError:
                pass
        kill_tree(srv)
        time.sleep(1)
        shutil.rmtree(work, ignore_errors=True)
    return 0 if ok else 1


def main():
    a = parse()
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")
    if a.offline:
        return scenario(a, "bare")
    code = 0
    names = {"bare": "맨몸 판", "grown": "성장 판(&meta=mid)", "daily": "오늘의 도전 한 판(&dailyrun=1)",
             "relic": "유물 판(가진 유물, unranked relic)", "relicbad": "유물 판(안 가진 유물, rejected relic)",
             "gloom": "그믐 숲 판(&map=gloom, unranked map)"}
    for mode in (["bare", "grown", "daily", "relic", "relicbad", "gloom"] if a.only == "both" else [a.only]):
        print("== 시나리오: %s" % names[mode], flush=True)
        code |= scenario(a, mode)
    return code


if __name__ == "__main__":
    sys.exit(main())
