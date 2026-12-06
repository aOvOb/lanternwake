"""오늘의 도전 서버(DESIGN-132-BOARDS.md 5.1 B 1~22): V6 이전, 날짜와 규칙 고정, GET /api/daily, 도전 표.

테스트는 자기 고정본(fixtures/bounds-daily-design.json)을 쓴다. 날짜는 서버 시계를 바꿔 정한다."""
import calendar
import json
import os
import shutil
import sqlite3
import tempfile
import time
import unittest

from support import FIXTURES, TestServer
from support_runs import Player, make_run
import game_api

DAILY_BOUNDS = os.path.join(FIXTURES, "bounds-daily-design.json")
OFF_BOUNDS = os.path.join(FIXTURES, "bounds-design.json")
KST = 9 * 3600


def kst(y, mo, d, h=12, mi=0, s=0):
    """한국 시각의 유닉스 초."""
    return calendar.timegm((y, mo, d, h, mi, s)) - KST


D1 = "2026-12-01"
T1 = kst(2026, 12, 1)           # D1 낮 12시(한국)
MODS = ["swift", "tough", "sharp", "oneblade", "fixedchar"]


def build_v5_db(path):
    """user_version 5까지만 올린 옛 DB. 사용자 1명, 판 1개, 표 1장, best 2행."""
    conn = sqlite3.connect(path, isolation_level=None)
    for i, sql in enumerate(game_api.MIGRATIONS[:5]):
        conn.executescript("BEGIN;\n" + sql + "\nPRAGMA user_version=%d;\nCOMMIT;" % (i + 1))
    conn.execute("INSERT INTO users(id, sub_hash, nickname, nickname_key, created_at, last_seen_at)"
                 " VALUES(1,'hx','alpha','alpha',100,100)")
    conn.execute(
        "INSERT INTO runs(id, user_id, client_run_id, ver, time_ms, kills, level, won, full_dawn, elites,"
        " bosses, detail, status, reason, submitted_at) VALUES(1,1,'run-00000000','1.1.0',200000,200,5,0,0,0,0,"
        "'{}','ranked',NULL,100)")
    conn.execute("INSERT INTO tickets(id, user_id, issued_at, expires_at) VALUES('tk1',1,100,999999)")
    for board, v1, v2 in (("time", 200000, 200), ("kills", 200, -200000)):
        conn.execute("INSERT INTO best(user_id, board, run_id, v1, v2, achieved_at) VALUES(1,?,1,?,?,100)",
                     (board, v1, v2))
    return conn


class MigrationV6Test(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.path = os.path.join(self.tmp.name, "game.db")

    def tearDown(self):
        self.tmp.cleanup()

    def test_v5_upgrades_to_v6_keeping_data(self):          # B1
        build_v5_db(self.path).close()
        db = game_api.Db(self.path)
        try:
            self.assertEqual(db.version, 7)            # V7(유물)까지 올라간다
            self.assertEqual([tuple(r) for r in db.conn.execute("SELECT id, daily, diff FROM runs")],
                             [(1, "", "normal")])
            self.assertEqual([tuple(r) for r in db.conn.execute("SELECT id, daily FROM tickets")], [("tk1", "")])
            self.assertEqual([tuple(r) for r in db.conn.execute("SELECT board, run_id FROM best ORDER BY board")],
                             [("kills", 1), ("time", 1)])
            self.assertEqual(db.conn.execute("SELECT COUNT(*) FROM daily_days").fetchone()[0], 0)
            idx = [r[0] for r in db.conn.execute("SELECT name FROM sqlite_master WHERE type='index'")]
            self.assertIn("runs_daily", idx)
        finally:
            db.close()
        self.assertFalse(os.path.exists(self.path + ".v5.bak"))

    def test_failed_v6_rolls_back_and_keeps_v5_copy(self):
        conn = build_v5_db(self.path)
        conn.execute("CREATE TABLE daily_days(x)")           # V6의 CREATE TABLE이 실패하게 만든다
        conn.close()
        with self.assertRaises(sqlite3.OperationalError):
            game_api.Db(self.path)
        bak = self.path + ".v5.bak"
        self.assertTrue(os.path.exists(bak))
        old = sqlite3.connect(bak)
        try:
            self.assertEqual(old.execute("PRAGMA user_version").fetchone()[0], 5)
            self.assertEqual(old.execute("SELECT COUNT(*) FROM runs").fetchone()[0], 1)
        finally:
            old.close()
        conn = sqlite3.connect(self.path)
        try:
            self.assertEqual(conn.execute("PRAGMA user_version").fetchone()[0], 5)
            cols = [r[1] for r in conn.execute("PRAGMA table_info(runs)")]
            self.assertNotIn("daily", cols)          # ALTER도 함께 되돌아갔다
        finally:
            conn.close()

    def test_fresh_db_is_v6(self):
        db = game_api.Db(os.path.join(self.tmp.name, "new.db"))
        try:
            self.assertEqual(db.version, 7)            # V7(유물)까지 올라간다
        finally:
            db.close()


class DailyBase(unittest.TestCase):
    bounds = DAILY_BOUNDS

    def setUp(self):
        self.srv = TestServer(bounds_path=self.bounds)
        self.app = self.srv.app
        self.set_now(T1)
        self.p = Player(self.srv, "daily-player")
        self.c = self.p.c

    def tearDown(self):
        self.srv.close()

    def set_now(self, t):
        """서버 시계를 t(유닉스 초)로 옮긴다. 이후에는 실제 시간이 그대로 흐른다."""
        self.srv.clock.frozen = None
        self.srv.clock.offset = t - time.time()

    def db(self, sql, args=()):
        with self.app.db.read() as c:
            return [tuple(r) for r in c.execute(sql, args).fetchall()]

    def daily(self, client=None):
        r = (client or self.c).get("/api/daily")
        self.assertEqual(r.status, 200, r.body)
        return r.json

    def daily_ticket(self, day=D1, client=None):
        r = (client or self.c).post("/api/runs/tickets", {"count": 1, "daily": day})
        self.assertEqual(r.status, 200, r.body)
        return r.json


class DateTest(DailyBase):
    def test_day_changes_at_kst_midnight(self):             # B3
        base = calendar.timegm((2026, 12, 1, 14, 59, 59))
        self.assertEqual(game_api.kst_day(base), "2026-12-01")
        self.assertEqual(game_api.kst_day(base + 1), "2026-12-02")
        self.assertEqual(game_api.kst_day(base + 1 - 86400), "2026-12-01")
        self.assertEqual(game_api.day_end("2026-12-01"), base + 1)

    def test_api_day_follows_server_clock(self):
        self.srv.clock.frozen = calendar.timegm((2026, 12, 1, 14, 59, 59))
        self.assertEqual(self.daily()["day"], "2026-12-01")
        self.srv.clock.frozen = calendar.timegm((2026, 12, 1, 15, 0, 0))
        d = self.daily()
        self.assertEqual(d["day"], "2026-12-02")
        self.assertEqual(d["endsAt"], calendar.timegm((2026, 12, 2, 15, 0, 0)))

    def test_parse_day(self):
        for ok in ("2026-12-01", "2028-02-29"):
            self.assertEqual(game_api.parse_day(ok), ok)
        for bad in ("2026-13-01", "2026-02-30", "20261201", "2026-1-1", "", None, 20261201, "2026-12-01 ",
                    "٢026-12-01"):
            self.assertIsNone(game_api.parse_day(bad), repr(bad))


class DailyApiTest(DailyBase):
    def test_off_without_daily_bounds_is_404(self):         # B2
        self.srv.close()
        self.srv = TestServer(bounds_path=OFF_BOUNDS)
        self.app = self.srv.app
        p = Player(self.srv, "x")
        r = p.c.get("/api/daily")
        self.assertEqual((r.status, r.json), (404, {"error": "not_found"}))
        r = p.c.post("/api/runs/tickets", {"count": 1, "daily": D1})
        self.assertEqual(r.status, 404)
        self.assertEqual(len(p.tickets(1)), 1)               # 일반 표는 그대로 나온다
        self.assertIsNone(self.app.bounds.daily)

    def test_shape_for_guest_and_member(self):
        g = self.daily(self.srv.client())
        self.assertEqual(sorted(g), ["bonus", "char", "day", "endsAt", "mod", "now", "total"])
        self.assertEqual((g["day"], g["bonus"], g["total"]), (D1, 60, 0))
        self.assertEqual(g["endsAt"], game_api.day_end(D1))
        self.assertAlmostEqual(g["now"], T1, delta=5)
        self.assertIn(g["mod"], MODS)
        self.assertNotIn("seed", g)
        m = self.daily()
        self.assertNotIn("me", m)                             # 오늘 기록이 없으면 me가 없다
        self.assertEqual({k: m[k] for k in ("day", "mod", "char", "endsAt", "bonus", "total")},
                         {k: g[k] for k in ("day", "mod", "char", "endsAt", "bonus", "total")})

    def test_same_day_same_rule_even_after_restart(self):   # B4
        a = self.daily()
        b = self.daily()
        self.assertEqual({k: b[k] for k in ("day", "mod", "char")}, {k: a[k] for k in ("day", "mod", "char")})
        t1 = self.daily_ticket()["daily"]
        t2 = self.daily_ticket()["daily"]
        self.assertEqual(t1, t2)
        self.assertEqual((t1["day"], t1["mod"], t1["char"]), (D1, a["mod"], a["char"]))
        self.assertTrue(1 <= t1["seed"] < 2 ** 32)
        self.assertEqual(self.db("SELECT COUNT(*) FROM daily_days"), [(1,)])
        # 같은 pepper의 새 서버(빈 DB)도 같은 값을 정한다
        tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(tmp.cleanup)
        shutil.copy(os.path.join(self.srv.tmp.name, "pepper"), os.path.join(tmp.name, "pepper"))
        cfg = game_api.Config(client_id="x", data=tmp.name, bounds_path=DAILY_BOUNDS)
        other = game_api.App(cfg, clock=lambda: T1)
        try:
            with other.db.tx() as c:
                row = game_api.daily_row(other, c, D1)
            self.assertEqual((row["seed"], row["mod"], row["char"]), (t1["seed"], t1["mod"], t1["char"]))
        finally:
            other.close()

    def test_other_pepper_gives_other_seed(self):
        t1 = self.daily_ticket()["daily"]
        tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(tmp.cleanup)
        cfg = game_api.Config(client_id="x", data=tmp.name, bounds_path=DAILY_BOUNDS)
        other = game_api.App(cfg, clock=lambda: T1)
        try:
            with other.db.tx() as c:
                self.assertNotEqual(game_api.daily_row(other, c, D1)["seed"], t1["seed"])
        finally:
            other.close()

    def test_changing_mods_does_not_change_today(self):     # B5
        before = self.daily_ticket()["daily"]
        self.app.bounds.daily.mods = ["swift"] if before["mod"] != "swift" else ["sharp"]
        self.assertEqual(self.daily()["mod"], before["mod"])
        self.assertEqual(self.daily_ticket()["daily"], before)

    def test_four_consecutive_days_differ(self):            # B6
        mods = []
        for i in range(8):
            self.set_now(T1 + i * 86400)
            mods.append(self.daily()["mod"])
        for i in range(len(mods) - 3):
            self.assertEqual(len(set(mods[i:i + 4])), 4, mods)

    def test_fixedchar_day_has_char_and_others_do_not(self):
        seen = set()
        for i in range(40):
            self.set_now(T1 + i * 86400)
            d = self.daily()
            seen.add(d["mod"])
            self.assertEqual(d["char"] in ("oren", "hanui", "sol", "miru"), d["mod"] == "fixedchar", d)
        self.assertIn("fixedchar", seen)

    def test_full_pool_when_every_mod_was_recent(self):
        self.app.bounds.daily.mods = ["swift", "tough"]       # 최근 3일에 모두 썼으면 전체 목록에서 고른다
        for i in range(6):
            self.set_now(T1 + i * 86400)
            self.assertIn(self.daily()["mod"], ("swift", "tough"))

    def test_daily_endpoint_uses_board_rate_bucket(self):
        c = self.srv.client()
        for _ in range(30):
            self.assertEqual(c.get("/api/daily").status, 200)
        self.assertEqual(c.get("/api/daily").status, 429)


class DailyTicketTest(DailyBase):
    def test_issue_today_returns_seed_and_expiry(self):     # B7
        r = self.daily_ticket()
        (t,) = r["tickets"]
        self.assertEqual(len(t["id"]), 22)
        self.assertEqual(t["expiresAt"], game_api.day_end(D1) + 21600)
        self.assertEqual(sorted(r["daily"]), ["char", "day", "mod", "seed"])
        self.assertEqual(self.db("SELECT daily FROM tickets WHERE id=?", (t["id"],)), [(D1,)])

    def test_yesterday_and_tomorrow_are_409(self):
        for day in ("2026-11-30", "2026-12-02"):
            r = self.c.post("/api/runs/tickets", {"count": 1, "daily": day})
            self.assertEqual((r.status, r.json), (409, {"error": "daily_changed"}), day)
        self.assertEqual(self.db("SELECT COUNT(*) FROM tickets"), [(0,)])

    def test_login_required(self):
        r = self.srv.client().post("/api/runs/tickets", {"count": 1, "daily": D1})
        self.assertEqual((r.status, r.json), (401, {"error": "no_session"}))

    def test_bad_requests(self):
        for body in ({"count": 1, "daily": 5}, {"count": 1, "daily": "x"}, {"count": 1, "daily": "2026-02-30"},
                     {"count": 2, "daily": D1}, {"daily": [D1]}, {"count": 1, "daily": {"day": D1}}):
            r = self.c.post("/api/runs/tickets", body)
            self.assertEqual((r.status, r.json), (400, {"error": "bad_request"}), body)

    def test_missing_daily_key_is_plain_ticket(self):
        r = self.c.post("/api/runs/tickets", {"count": 1})
        self.assertNotIn("daily", r.json)
        self.assertEqual(self.db("SELECT daily FROM tickets"), [("",)])

    def test_daily_tickets_do_not_count_toward_plain_cap(self):     # B8
        plain = self.p.tickets(5)
        self.daily_ticket()
        self.daily_ticket()
        more = self.p.tickets(1)                       # 일반 6장째. 도전 표 때문에 밀려 지워지지 않는다
        left = {r[0] for r in self.db("SELECT id FROM tickets WHERE daily='' AND used_at IS NULL")}
        self.assertEqual(len(left), 6)
        for t in plain + more:
            self.assertIn(t["id"], left)

    def test_plain_cap_does_not_delete_daily_tickets(self):
        a = self.daily_ticket()["tickets"][0]["id"]
        for _ in range(3):
            self.p.tickets(5)
        self.assertEqual(self.db("SELECT COUNT(*) FROM tickets WHERE id=?", (a,)), [(1,)])

    def test_third_daily_ticket_deletes_the_oldest(self):
        ids = []
        for _ in range(3):
            self.srv.clock.advance(5)
            ids.append(self.daily_ticket()["tickets"][0]["id"])
        left = {r[0] for r in self.db("SELECT id FROM tickets WHERE daily<>''")}
        self.assertEqual(left, set(ids[1:]))

    def test_used_daily_ticket_is_not_deleted(self):
        ids = [self.daily_ticket()["tickets"][0]["id"]]
        with self.app.db.tx() as c:
            c.execute("UPDATE tickets SET used_at=? WHERE id=?", (self.app.now(), ids[0]))
        for _ in range(3):
            self.srv.clock.advance(5)
            ids.append(self.daily_ticket()["tickets"][0]["id"])
        self.assertEqual(self.db("SELECT COUNT(*) FROM tickets WHERE id=?", (ids[0],)), [(1,)])
        self.assertEqual(self.db("SELECT COUNT(*) FROM tickets WHERE daily<>'' AND used_at IS NULL"), [(2,)])


class DailyRunBase(DailyBase):
    """도전 판을 내는 도구. 표를 받고, 판 길이만큼 시계를 돌린 뒤 제출한다."""

    def goto_mod(self, mod):
        """오늘이 그 변형자의 날이 될 때까지 날짜를 넘긴다(각 날짜의 행이 만들어진다)."""
        for i in range(120):
            self.set_now(T1 + i * 86400)
            if self.daily()["mod"] == mod:
                return self.daily()["day"]
        self.fail("변형자가 나오지 않음: " + mod)

    def ticket(self, day=None):
        r = self.daily_ticket(day or game_api.kst_day(self.app.now()))
        return r["tickets"][0]["id"], r["daily"]

    def ticket_of(self, player):
        r = self.daily_ticket(client=player.c)
        return r["tickets"][0]["id"], r["daily"]

    def run_for(self, tid, info, time_ms=300000, kills=200, **over):
        daily = {"day": info["day"], "seed": info["seed"], "mod": info["mod"]}
        fields = dict(ticket=tid, daily=daily, ver="0.1.0")
        if info["char"]:
            fields["char"] = info["char"]
        fields.update(over)
        return make_run(time_ms, kills, **fields)

    def play(self, time_ms=300000, kills=200, wait=True, **over):
        """오늘의 도전 한 판. (결과, 판 요약)을 돌려준다."""
        tid, info = self.ticket()
        if wait:
            self.srv.clock.advance(time_ms / 1000.0 + 1)
        run = self.run_for(tid, info, time_ms, kills, **over)
        return self.p.submit_ok(run)[0], run

    def boards(self):
        return [r[0] for r in self.db("SELECT board FROM best ORDER BY board")]

    def coins(self):
        return self.c.get("/api/me").json["meta"]["coinsTotal"]


class DailyRunTest(DailyRunBase):
    def test_valid_daily_run_is_ranked_on_the_day_board_only(self):          # B9
        res, run = self.play()
        self.assertEqual(res["status"], "ranked")
        self.assertEqual(res["rank"], {"time": 1})
        self.assertEqual(res["daily"], D1)
        self.assertNotIn("diff", res)
        self.assertEqual(self.boards(), ["time.d20261201"])
        self.assertEqual(self.db("SELECT daily, diff, status FROM runs"), [(D1, "normal", "ranked")])
        self.assertEqual(self.records()["runs"], 1)                         # 서버 records는 일반 판처럼 오른다
        self.assertEqual(self.records()["bestTimeMs"], 300000)

    def records(self):
        return self.c.get("/api/me").json["records"]

    def test_normal_boards_are_untouched_by_daily_runs(self):
        plain = self.p.play(200000, 100)
        self.assertEqual(plain["rank"], {"time": 1, "kills": 1})
        self.play(500000, 100)
        board = self.c.get("/api/leaderboard?board=time").json
        self.assertEqual([e["timeMs"] for e in board["entries"]], [200000])
        self.assertEqual(self.boards(), ["kills", "time", "time.d20261201"])

    def test_better_second_run_replaces_day_best_and_worse_does_not(self):
        self.play(300000, 100)
        res, _ = self.play(200000, 100)                                     # 더 짧은 판은 최고 기록을 바꾸지 못한다
        self.assertEqual(res["rank"], {"time": 1})
        self.assertEqual(self.db("SELECT v1 FROM best WHERE board='time.d20261201'"), [(300000,)])
        res, _ = self.play(400000, 100)
        self.assertEqual(self.db("SELECT v1 FROM best WHERE board='time.d20261201'"), [(400000,)])

    def test_plain_ticket_with_daily_summary_is_no_ticket(self):             # B10
        info = self.daily_ticket()["daily"]
        plain = self.p.tickets(1)[0]["id"]
        self.srv.clock.advance(301)
        res = self.p.submit_ok(self.run_for(plain, info))[0]
        self.assertEqual((res["status"], res["reason"]), ("unranked", "no_ticket"))
        self.assertNotIn("rank", res)
        self.assertEqual(self.boards(), [])
        self.assertEqual(self.db("SELECT COUNT(*) FROM tickets WHERE used_at IS NOT NULL"), [(0,)])

    def test_daily_ticket_with_plain_summary_is_no_ticket(self):
        tid, _ = self.ticket()
        self.srv.clock.advance(301)
        res = self.p.submit_ok(make_run(300000, 200, ticket=tid))[0]
        self.assertEqual((res["status"], res["reason"]), ("unranked", "no_ticket"))
        self.assertEqual(self.boards(), [])
        # 표는 그대로 남아 도전 판에 쓸 수 있다
        self.assertEqual(self.db("SELECT COUNT(*) FROM tickets WHERE id=? AND used_at IS NULL", (tid,)), [(1,)])

    def test_ticket_works_once(self):
        tid, info = self.ticket()
        self.srv.clock.advance(301)
        self.assertEqual(self.p.submit_ok(self.run_for(tid, info))[0]["status"], "ranked")
        res = self.p.submit_ok(self.run_for(tid, info, cid="second-run-0001"))[0]
        self.assertEqual((res["status"], res["reason"]), ("unranked", "no_ticket"))

    def test_missing_ticket_and_other_users_ticket_are_no_ticket(self):
        _, info = self.ticket()
        res = self.p.submit_ok(self.run_for(None, info))[0]
        self.assertEqual((res["status"], res["reason"]), ("unranked", "no_ticket"))
        other = Player(self.srv, "someone-else")
        theirs, _ = self.ticket_of(other)
        self.srv.clock.advance(301)
        res = self.p.submit_ok(self.run_for(theirs, info))[0]
        self.assertEqual((res["status"], res["reason"]), ("unranked", "no_ticket"))

    def test_yesterdays_ticket_ranks_on_yesterdays_board_until_grace_ends(self):   # B11
        tid, info = self.ticket()
        end = game_api.day_end(D1)
        self.srv.clock.offset += (end + 5 * 3600) - self.app.now()          # 어제 끝 + 5시간
        res = self.p.submit_ok(self.run_for(tid, info))[0]
        self.assertEqual((res["status"], res["daily"], res["rank"]), ("ranked", D1, {"time": 1}))
        self.assertEqual(self.boards(), ["time.d20261201"])
        self.assertEqual(self.daily()["day"], "2026-12-02")

    def test_ticket_expires_six_hours_after_the_day_ends(self):
        tid, info = self.ticket()
        end = game_api.day_end(D1)
        self.srv.clock.offset += (end + 6 * 3600 + 1) - self.app.now()
        res = self.p.submit_ok(self.run_for(tid, info))[0]
        self.assertEqual((res["status"], res["reason"]), ("unranked", "ticket_expired"))
        self.assertEqual(self.boards(), [])
        self.assertEqual(self.db("SELECT daily FROM runs"), [(D1,)])        # 순위 밖이어도 날짜는 남는다

    def test_wrong_seed_or_mod_is_rejected(self):                           # B12
        tid, info = self.ticket()
        self.srv.clock.advance(301)
        other_mod = next(m for m in MODS if m != info["mod"])
        for bad in (dict(info, seed=info["seed"] + 1), dict(info, mod=other_mod), dict(info, day="2026-12-02"),
                    dict(info, day="2026-11-30")):
            res = self.p.submit_ok(self.run_for(tid, bad))[0]
            self.assertEqual((res["status"], res["reason"]), ("rejected", "daily"), bad)
        self.assertEqual(self.boards(), [])
        self.assertEqual(self.db("SELECT COUNT(*) FROM tickets WHERE used_at IS NOT NULL"), [(0,)])
        self.assertEqual(self.db("SELECT DISTINCT daily FROM runs"), [("",)])
        res = self.p.submit_ok(self.run_for(tid, info))[0]                  # 맞는 값으로는 그 표가 아직 통한다
        self.assertEqual(res["status"], "ranked")

    def test_fixedchar_day_requires_the_fixed_char(self):                   # B13
        self.goto_mod("fixedchar")
        tid, info = self.ticket()
        self.assertTrue(info["char"])
        self.srv.clock.advance(301)
        other = next(c for c in ("oren", "hanui", "sol", "miru") if c != info["char"])
        res = self.p.submit_ok(self.run_for(tid, info, char=other))[0]
        self.assertEqual((res["status"], res["reason"]), ("rejected", "daily"))
        res = self.p.submit_ok(self.run_for(tid, info, char=None))[0]
        self.assertEqual((res["status"], res["reason"]), ("rejected", "daily"))
        res = self.p.submit_ok(self.run_for(tid, info))[0]
        self.assertEqual(res["status"], "ranked")

    def test_other_days_accept_any_char(self):
        self.goto_mod("swift")
        for ch in ("hanui", "miru"):
            res, _ = self.play(60000, 10, char=ch)
            self.assertEqual(res["status"], "ranked", ch)

    def test_non_normal_diff_and_bad_daily_are_rejected_range(self):        # B14
        tid, info = self.ticket()
        self.srv.clock.advance(301)
        res = self.p.submit_ok(self.run_for(tid, info, diff="hard"))[0]
        self.assertEqual((res["status"], res["reason"]), ("rejected", "range"))
        good = {"day": info["day"], "seed": info["seed"], "mod": info["mod"]}
        for bad in ("x", 5, [], {}, dict(good, day="2026-02-30"), dict(good, seed="1"), dict(good, seed=-1),
                    dict(good, seed=2 ** 32), dict(good, seed=True), dict(good, mod=7), dict(good, mod="Bad Mod")):
            res = self.p.submit_ok(self.run_for(tid, info, daily=bad))[0]
            self.assertEqual((res["status"], res["reason"]), ("rejected", "range"), repr(bad))
        self.assertEqual(self.boards(), [])

    def test_grown_daily_run_is_unranked_grown(self):
        res, _ = self.play(300000, 200, grow=3)
        self.assertEqual((res["status"], res["reason"]), ("unranked", "grown"))
        self.assertEqual(self.boards(), [])
        self.assertNotIn("bonus", res)

    def test_stats_check_still_applies(self):
        res, _ = self.play(300000, 20000)                                   # 분당 4000처치는 어느 변형자도 넘는다
        self.assertEqual((res["status"], res["reason"]), ("rejected", "kpm"))

    def test_too_short_and_guest_daily_runs_are_unranked(self):
        res, _ = self.play(20000, 5)
        self.assertEqual((res["status"], res["reason"]), ("unranked", "too_short"))
        res, _ = self.play(300000, 100, guest=True)
        self.assertEqual((res["status"], res["reason"]), ("unranked", "guest"))
        self.assertNotIn("bonus", res)
        self.assertEqual(self.boards(), [])

    def test_old_version_is_unranked(self):                                 # B15
        self.app.bounds.daily.min_version = (1, 5, 0)
        res, _ = self.play()
        self.assertEqual((res["status"], res["reason"]), ("unranked", "old_version"))
        self.assertEqual(self.boards(), [])
        plain = self.p.play(200000, 100)                                    # 일반 판은 daily.minVersion과 상관없다
        self.assertEqual(plain["status"], "ranked")

    def test_daily_run_without_daily_feature_is_rejected(self):
        tid, info = self.ticket()
        run = self.run_for(tid, info)
        self.app.bounds.daily = None
        self.srv.clock.advance(301)
        res = self.p.submit_ok(run)[0]
        self.assertEqual((res["status"], res["reason"]), ("rejected", "daily"))

    def test_duplicate_returns_day_rank(self):
        res, run = self.play()
        again = self.p.submit_ok(run)[0]
        self.assertEqual((again["status"], again["first"], again["daily"], again["rank"]),
                         ("duplicate", "ranked", D1, {"time": 1}))
        self.assertNotIn("diff", again)
        self.assertNotIn("bonus", again)

    def test_daily_endpoint_me_after_a_run(self):
        self.play(300000, 150)
        d = self.daily()
        self.assertEqual(d["total"], 1)
        self.assertEqual(d["me"], {"rank": 1, "timeMs": 300000, "kills": 150, "bonusPaid": True})
        self.assertEqual(self.daily(self.srv.client())["total"], 1)
        self.assertNotIn("me", self.daily(self.srv.client()))

    def test_daily_endpoint_me_bonus_not_paid_under_a_minute(self):
        self.play(50000, 10)
        self.assertEqual(self.daily()["me"]["bonusPaid"], False)

    def test_kpm_limit_uses_the_mods_kpm_mul(self):
        for mod, ok in (("tough", True), ("swift", False)):
            info = {"day": D1, "seed": 1, "mod": mod}
            r, why = game_api.parse_run(make_run(60000, 2000, daily=info, ver="0.1.0"))
            self.assertIsNone(why)
            self.assertEqual(game_api.check_run(self.app.bounds, r), None if ok else "kpm", mod)
        r, _ = game_api.parse_run(make_run(60000, 2500, daily={"day": D1, "seed": 1, "mod": "tough"}, ver="0.1.0"))
        self.assertEqual(game_api.check_run(self.app.bounds, r), "kpm")


class DailyBonusTest(DailyRunBase):
    BASE = 35                   # 300초 200처치의 식 값: 30 + 5

    def test_only_the_first_qualifying_ranked_run_gets_the_bonus(self):      # B16
        first, _ = self.play()
        self.assertEqual((first["bonus"], first["coins"]), (60, self.BASE + 60))
        second, _ = self.play()
        self.assertNotIn("bonus", second)
        self.assertEqual(second["coins"], self.BASE)
        self.assertEqual(self.db("SELECT coins FROM runs ORDER BY id"), [(self.BASE + 60,), (self.BASE,)])
        self.assertEqual(self.coins(), 2 * self.BASE + 60)

    def test_short_run_does_not_use_up_the_bonus(self):
        short, _ = self.play(59000, 20)
        self.assertEqual(short["status"], "ranked")
        self.assertNotIn("bonus", short)
        full, _ = self.play(60000, 20)
        self.assertEqual(full["bonus"], 60)

    def test_unranked_run_never_gets_the_bonus(self):
        for over in (dict(grow=2), dict(guest=True)):
            res, _ = self.play(300000, 200, **over)
            self.assertEqual(res["status"], "unranked")
            self.assertNotIn("bonus", res)
        self.assertEqual(self.play()[0]["bonus"], 60)                       # 순위 밖 판은 보상 칸을 쓰지 않는다

    def test_next_day_pays_again(self):
        self.assertEqual(self.play()[0]["bonus"], 60)
        self.set_now(T1 + 86400)
        res, _ = self.play()
        self.assertEqual((res["daily"], res["bonus"]), ("2026-12-02", 60))
        self.assertEqual(self.daily()["me"]["bonusPaid"], True)

    def test_each_user_gets_their_own_bonus(self):
        self.assertEqual(self.play()[0]["bonus"], 60)
        other = Player(self.srv, "other-player")
        tid, info = self.ticket_of(other)
        self.srv.clock.advance(301)
        res = other.submit_ok(self.run_for(tid, info))[0]
        self.assertEqual(res["bonus"], 60)

    def test_bonus_follows_the_configured_amount(self):
        self.app.bounds.daily.bonus = 10
        self.assertEqual(self.play()[0]["bonus"], 10)

    def test_no_bonus_when_zero_configured(self):
        self.app.bounds.daily.bonus = 0
        res, _ = self.play()
        self.assertNotIn("bonus", res)
        self.assertEqual(res["coins"], self.BASE)

    def with_cap(self, cap):
        d = load_json(DAILY_BOUNDS)
        d["meta"]["dailyCoinCap"] = cap
        tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(tmp.cleanup)
        path = os.path.join(tmp.name, "bounds.json")
        with open(path, "w", encoding="utf-8") as f:
            json.dump(d, f, ensure_ascii=False)
        self.srv.close()
        self.srv = TestServer(bounds_path=path)
        self.app = self.srv.app
        self.set_now(T1)
        self.p = Player(self.srv, "capped")
        self.c = self.p.c

    def test_cap_clips_the_bonus_first(self):                               # B17
        self.with_cap(70)
        res, _ = self.play()
        self.assertEqual((res["coins"], res["bonus"]), (70, 35))
        self.assertEqual(self.coins(), 70)

    def test_cap_reached_by_the_formula_leaves_no_bonus(self):
        self.with_cap(30)
        res, _ = self.play()
        self.assertEqual(res["coins"], 30)
        self.assertNotIn("bonus", res)
        self.assertEqual(self.coins(), 30)

    def test_cap_window_counts_earlier_bonus(self):
        self.with_cap(100)
        self.assertEqual(self.play()[0]["coins"], 95)
        second, _ = self.play()
        self.assertEqual(second["coins"], 5)                                # 24시간 합이 상한 100에 닿는다
        self.srv.clock.advance(86400)                                       # 24시간이 지나면 창이 비고 새 날의 보상도 받는다
        third, _ = self.play(300000, 200)
        self.assertEqual((third["coins"], third["bonus"]), (self.BASE + 60, 60))


class DayBoardTest(DailyRunBase):
    def board(self, client=None, **query):
        qs = "&".join("%s=%s" % kv for kv in query.items())
        return (client or self.c).get("/api/leaderboard?" + qs)

    def test_today_board_shape(self):
        self.p2 = Player(self.srv, "second-player", nickname="Second")
        self.play(300000, 100)
        tid, info = self.ticket_of(self.p2)
        self.srv.clock.advance(401)
        self.p2.submit_ok(self.run_for(tid, info, 400000, 100))
        r = self.board(day=D1)
        self.assertEqual(r.status, 200, r.body)
        b = r.json
        self.assertEqual((b["board"], b["day"], b["total"], b["diff"]), ("time", D1, 2, "normal"))
        self.assertEqual(b["mod"], self.daily()["mod"])
        self.assertEqual([e["timeMs"] for e in b["entries"]], [400000, 300000])
        self.assertEqual([e["nickname"] for e in b["entries"]][0], "Second")
        self.assertEqual(b["me"], {"rank": 2, "timeMs": 300000, "kills": 100})
        self.assertNotIn("me", self.board(self.srv.client(), day=D1).json)
        self.assertEqual(self.board(day=D1, limit=1).json["total"], 2)
        self.assertEqual(len(self.board(day=D1, limit=1).json["entries"]), 1)

    def test_day_range(self):                                                # B19
        self.play()
        self.set_now(T1 + 8 * 86400)                                         # 오늘은 D1 + 8일
        for back, status in ((0, 200), (1, 200), (7, 200), (8, 400)):
            day = game_api.day_shift(game_api.kst_day(self.app.now()), -back)
            self.assertEqual(self.board(day=day).status, status, back)
        self.assertEqual(self.board(day=D1).status, 400)                     # D1은 8일 전
        self.assertEqual(self.board(day=game_api.day_shift(D1, 1)).status, 200)    # 7일 전
        tomorrow = game_api.day_shift(game_api.kst_day(self.app.now()), 1)
        self.assertEqual(self.board(day=tomorrow).status, 400)

    def test_bad_day_queries_are_400(self):
        for q in (dict(day="x"), dict(day=""), dict(day="2026-02-30"), dict(day="20261201"), dict(day=D1, diff="easy"),
                  dict(day=D1, diff="normal"), dict(day=D1, board="kills")):
            r = self.board(**q)
            self.assertEqual((r.status, r.json), (400, {"error": "bad_request"}), q)

    def test_day_board_without_daily_feature_is_404(self):
        self.app.bounds.daily = None
        self.assertEqual(self.board(day=D1).status, 404)

    def test_day_board_is_cached_separately_from_difficulty_boards(self):
        self.play()
        self.p.play(200000, 100)
        self.assertEqual(len(self.board(day=D1).json["entries"]), 1)
        self.assertEqual(self.board(board="time").json["entries"][0]["timeMs"], 200000)
        self.assertEqual(sorted(self.app.boards), ["time", "time.d20261201"])

    def test_no_row_for_the_day_gives_null_mod_and_empty_board(self):
        self.set_now(T1 + 3 * 86400)
        b = self.board(day=D1).json
        self.assertEqual((b["entries"], b["total"], b["mod"]), ([], 0, None))

    def test_day_param_does_not_change_the_plain_response(self):
        self.p.play(200000, 100)
        b = self.board(board="time").json
        self.assertEqual(sorted(b), ["board", "diff", "entries", "me", "updatedAt"])


class KeepTest(DailyRunBase):
    def day_rows(self):
        return [r[0] for r in self.db("SELECT board FROM best WHERE board LIKE 'time.d%' ORDER BY board")]

    def test_cleanup_deletes_only_day_rows_older_than_eight_days(self):      # B20
        self.p.play(200000, 100)                                             # 난이도 보드 행
        self.play()
        self.set_now(T1 + 8 * 86400)
        self.app.cleanup()
        self.assertEqual(self.day_rows(), ["time.d20261201"])                # 8일 전 행은 아직 남는다
        self.set_now(T1 + 9 * 86400)
        self.app.cleanup()
        self.assertEqual(self.day_rows(), [])
        self.assertEqual(self.boards(), ["kills", "time"])                   # 난이도 보드 행은 남는다
        self.assertEqual(self.db("SELECT COUNT(*) FROM runs WHERE daily=?", (D1,)), [(1,)])
        self.assertEqual(self.db("SELECT COUNT(*) FROM daily_days WHERE day=?", (D1,)), [(1,)])

    def test_cleanup_keeps_newer_day_rows_and_uses_keep_days(self):
        self.play()
        self.set_now(T1 + 86400)
        self.play(200000, 50)
        self.set_now(T1 + 9 * 86400)
        self.app.cleanup()
        self.assertEqual(self.day_rows(), ["time.d20261202"])
        self.app.bounds.daily.keep_days = 1
        self.app.cleanup()
        self.assertEqual(self.day_rows(), [])

    def test_cleanup_without_daily_area_leaves_day_rows(self):
        self.play()
        self.app.bounds.daily = None
        self.set_now(T1 + 30 * 86400)
        self.app.cleanup()
        self.assertEqual(self.day_rows(), ["time.d20261201"])

    def test_rebuild_best_restores_day_boards_inside_the_keep_period(self):  # B21
        self.p.play(200000, 100)
        self.play()
        before = self.db("SELECT user_id, board, run_id, v1, v2 FROM best ORDER BY board")
        with self.app.db.tx() as c:
            c.execute("DELETE FROM best")
        game_api.rebuild_best(self.app)
        self.assertEqual(self.db("SELECT user_id, board, run_id, v1, v2 FROM best ORDER BY board"), before)
        self.assertEqual(self.board_total(), 1)

    def test_rebuild_best_skips_days_older_than_the_keep_period(self):
        self.p.play(200000, 100)
        self.play()
        self.set_now(T1 + 9 * 86400)
        game_api.rebuild_best(self.app)
        self.assertEqual(self.boards(), ["kills", "time"])
        self.set_now(T1 + 8 * 86400)
        game_api.rebuild_best(self.app)
        self.assertEqual(self.boards(), ["kills", "time", "time.d20261201"])

    def test_rebuild_best_for_one_user_touches_only_that_user(self):
        other = Player(self.srv, "someone-else")
        self.play(300000, 100)
        tid, info = self.ticket_of(other)
        self.srv.clock.advance(401)
        other.submit_ok(self.run_for(tid, info, 400000, 100))
        game_api.rebuild_best(self.app, self.p.id)
        self.assertEqual(self.db("SELECT COUNT(*) FROM best WHERE board='time.d20261201'"), [(2,)])

    def test_daily_runs_never_enter_difficulty_boards_on_rebuild(self):
        self.play()
        game_api.rebuild_best(self.app)
        self.assertEqual(self.boards(), ["time.d20261201"])

    def board_total(self):
        return self.daily()["total"]

    def test_hidden_run_leaves_the_day_board(self):                          # B22
        res, run = self.play()
        rid = self.db("SELECT id FROM runs")[0][0]
        self.assertEqual(self.board_total(), 1)
        game_api.set_run_hidden(self.app, rid, True)
        self.assertEqual(self.boards(), [])
        self.assertEqual(self.board_total(), 0)
        game_api.set_run_hidden(self.app, rid, False)
        self.assertEqual(self.boards(), ["time.d20261201"])

    def test_deleting_the_account_removes_day_rows(self):
        self.play()
        r = self.c.delete("/api/me", {"confirm": "DELETE"})
        self.assertEqual(r.status, 200)
        self.assertEqual(self.db("SELECT COUNT(*) FROM best"), [(0,)])
        self.assertEqual(self.daily(self.srv.client())["total"], 0)
        self.assertEqual(self.db("SELECT COUNT(*) FROM daily_days"), [(1,)])  # 그날의 규칙은 남는다


class RebuildMetaTest(DailyRunBase):
    def snapshot(self):
        return (self.db("SELECT id, coins, lux FROM runs ORDER BY id"),
                self.db("SELECT coins, coins_total, xp FROM meta WHERE user_id=?", (self.p.id,)))

    def mixed_history(self):
        self.play()                                    # 첫 판: 보상
        self.play(300000, 100)                         # 같은 날 둘째 판: 보상 없음
        self.play(59000, 20)                           # 59초: 보상 조건 밖
        self.play(300000, 200, grow=2)                 # 순위 밖
        self.p.play(200000, 100)                       # 일반 판
        self.set_now(T1 + 86400)
        self.play(120000, 50)                          # 다음 날 첫 판: 보상
        self.play(120000, 50)

    def test_rebuild_matches_live_values_and_is_repeatable(self):               # B18
        self.mixed_history()
        live = self.snapshot()
        self.assertEqual(sum(r[1] for r in live[0]), live[1][0][1])
        self.assertEqual(self.db("SELECT COUNT(*) FROM runs WHERE coins>=60 AND daily<>''")[0][0], 2)
        for _ in range(2):
            game_api.rebuild_meta(self.app)
            self.assertEqual(self.snapshot(), live)

    def test_rebuild_restores_tampered_values_including_the_bonus(self):
        self.mixed_history()
        live = self.snapshot()
        with self.app.db.tx() as c:
            c.execute("UPDATE runs SET coins=0, lux=0")
            c.execute("UPDATE meta SET coins=999, coins_total=999, xp=999")
        game_api.rebuild_meta(self.app)
        self.assertEqual(self.snapshot(), live)

    def test_rebuild_pays_the_bonus_to_the_first_run_by_submission_order(self):
        self.play(100000, 50)
        self.play(300000, 200)
        game_api.rebuild_meta(self.app)
        first, second = [r[0] for r in self.db("SELECT coins FROM runs ORDER BY id")]
        self.assertEqual((first, second), (100000 // 1000 // 10 + 50 // 40 + 60, 35))

    def test_rebuild_respects_the_cap(self):
        d = load_json(DAILY_BOUNDS)
        d["meta"]["dailyCoinCap"] = 70
        tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(tmp.cleanup)
        path = os.path.join(tmp.name, "bounds.json")
        with open(path, "w", encoding="utf-8") as f:
            json.dump(d, f, ensure_ascii=False)
        self.srv.close()
        self.srv = TestServer(bounds_path=path)
        self.app = self.srv.app
        self.set_now(T1)
        self.p = Player(self.srv, "capped")
        self.c = self.p.c
        self.play()
        self.play()
        live = self.snapshot()
        self.assertEqual([r[1] for r in live[0]], [70, 0])
        game_api.rebuild_meta(self.app)
        self.assertEqual(self.snapshot(), live)

    def test_rebuild_without_daily_area_gives_no_bonus(self):
        self.play()
        self.app.bounds.daily = None
        game_api.rebuild_meta(self.app)
        self.assertEqual(self.db("SELECT coins FROM runs"), [(35,)])


def load_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


if __name__ == "__main__":
    unittest.main()
