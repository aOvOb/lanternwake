"""오늘의 도전 서버(DESIGN-132-BOARDS.md 5.1 B 1~22): V6 이전, 날짜와 규칙 고정, GET /api/daily, 도전 표.

테스트는 자기 고정본(fixtures/bounds-daily-design.json)을 쓴다. 날짜는 서버 시계를 바꿔 정한다."""
import calendar
import os
import shutil
import sqlite3
import tempfile
import time
import unittest

from support import FIXTURES, TestServer
from support_runs import Player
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
            self.assertEqual(db.version, 6)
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
            self.assertEqual(db.version, 6)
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


if __name__ == "__main__":
    unittest.main()
