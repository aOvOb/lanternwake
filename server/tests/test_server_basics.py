"""S16: 서버 뼈대, DB, 공통 처리, 요청 제한, 정리 작업."""
import os
import sqlite3
import tempfile
import unittest

from support import TestServer, raw_request
import game_api


class BasicsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = TestServer()

    @classmethod
    def tearDownClass(cls):
        cls.srv.close()

    def setUp(self):
        self.c = self.srv.client()

    def test_health(self):
        r = self.c.get("/api/health")
        self.assertEqual(r.status, 200)
        self.assertEqual(r.json, {"ok": True, "version": game_api.VERSION})
        self.assertEqual(r.header("cache-control"), "no-store")
        self.assertEqual(r.header("content-type"), "application/json; charset=utf-8")

    def test_unknown_route_and_method(self):
        r = self.c.get("/api/nope")
        self.assertEqual((r.status, r.json), (404, {"error": "not_found"}))
        r = self.c.post("/api/health")
        self.assertEqual(r.status, 405)

    def test_no_cors_headers(self):
        r = self.c.get("/api/health", headers={"Origin": "https://evil.example"})
        self.assertIsNone(r.header("access-control-allow-origin"))
        r = self.c.request("OPTIONS", "/api/health")
        self.assertEqual(r.status, 405)
        self.assertIsNone(r.header("access-control-allow-origin"))

    def test_post_without_origin_is_403(self):
        r = self.c.post("/api/anything", origin=False)
        self.assertEqual((r.status, r.json), (403, {"error": "forbidden"}))

    def test_post_with_other_origin_is_403(self):
        for o in ("https://evil.example", "null", self.srv.origin + ".evil.example", self.srv.origin + "/"):
            r = self.c.post("/api/anything", origin=o)
            self.assertEqual(r.status, 403, o)

    def test_put_and_delete_also_need_origin(self):
        self.assertEqual(self.c.put("/api/anything", origin=False).status, 403)
        self.assertEqual(self.c.delete("/api/anything", origin=False).status, 403)

    def test_correct_origin_reaches_router(self):
        self.assertEqual(self.c.post("/api/anything").status, 404)

    def test_body_over_32kb_is_413(self):
        body = b'{"a":"' + b"x" * (33 * 1024) + b'"}'
        r = self.c.post("/api/anything", raw_body=body)
        self.assertEqual((r.status, r.json), (413, {"error": "too_large"}))

    def test_body_32kb_is_accepted(self):
        body = b" " * (32 * 1024)
        r = self.c.post("/api/anything", raw_body=body)
        self.assertEqual(r.status, 404)

    def test_chunked_is_411(self):
        text = ("POST /api/anything HTTP/1.1\r\nHost: x\r\nOrigin: %s\r\n"
                "Content-Type: application/json\r\nTransfer-Encoding: chunked\r\n\r\n"
                "2\r\n{}\r\n0\r\n\r\n") % self.srv.origin
        status, _ = raw_request(self.srv.port, text)
        self.assertEqual(status, 411)

    def test_missing_content_length_is_411(self):
        text = ("POST /api/anything HTTP/1.1\r\nHost: x\r\nOrigin: %s\r\n"
                "Content-Type: application/json\r\n\r\n") % self.srv.origin
        status, _ = raw_request(self.srv.port, text)
        self.assertEqual(status, 411)

    def test_non_json_content_type_is_400(self):
        r = self.c.post("/api/anything", raw_body=b"a=b", ctype="text/plain")
        self.assertEqual((r.status, r.json), (400, {"error": "bad_request"}))
        r = self.c.post("/api/anything", raw_body=b"{}", ctype="application/json; charset=utf-8")
        self.assertEqual(r.status, 404)


class RateLimitTest(unittest.TestCase):
    def setUp(self):
        self.srv = TestServer()
        self.c = self.srv.client()

    def tearDown(self):
        self.srv.close()

    def test_121st_request_in_a_minute_is_429(self):
        # 시계를 멈춰 두고 센다(오프셋만 쓰므로 실제 시간이 조금 흘러도 한도는 120이다)
        self.srv.app.clock = lambda: 1000.0
        for i in range(120):
            self.assertEqual(self.c.get("/api/health").status, 200, i)
        r = self.c.get("/api/health")
        self.assertEqual(r.status, 429)
        self.assertEqual(r.json, {"error": "rate_limited"})
        self.assertTrue(int(r.header("retry-after")) >= 1)

    def test_x_real_ip_is_used_for_limits(self):
        self.srv.app.clock = lambda: 1000.0
        a = self.srv.client("10.9.9.1")
        for _ in range(120):
            self.assertEqual(a.get("/api/health").status, 200)
        self.assertEqual(a.get("/api/health").status, 429)
        b = self.srv.client("10.9.9.2")
        self.assertEqual(b.get("/api/health").status, 200)

    def test_bucket_refills_over_time(self):
        t = [1000.0]
        self.srv.app.clock = lambda: t[0]
        for _ in range(120):
            self.c.get("/api/health")
        self.assertEqual(self.c.get("/api/health").status, 429)
        t[0] += 1.0     # 초당 2개 채움
        self.assertEqual(self.c.get("/api/health").status, 200)
        self.assertEqual(self.c.get("/api/health").status, 200)
        self.assertEqual(self.c.get("/api/health").status, 429)

    def test_auth_prefix_limit_is_10_per_minute(self):
        self.srv.app.clock = lambda: 1000.0
        codes = [self.c.get("/api/auth/unknown").status for _ in range(11)]
        self.assertEqual(codes[:10], [404] * 10)
        self.assertEqual(codes[10], 429)

    def test_leaderboard_limit_is_30_per_minute(self):
        self.srv.app.clock = lambda: 1000.0
        codes = [self.c.get("/api/leaderboard").status for _ in range(31)]
        self.assertEqual(codes[30], 429)
        self.assertNotIn(429, codes[:30])

    def test_purge_removes_full_buckets(self):
        t = [1000.0]
        self.srv.app.clock = lambda: t[0]
        self.c.get("/api/health")
        self.assertEqual(len(self.srv.app.buckets.items), 1)
        self.srv.app.buckets.purge()
        self.assertEqual(len(self.srv.app.buckets.items), 1)   # 아직 덜 찼다
        t[0] += 60
        self.srv.app.buckets.purge()
        self.assertEqual(len(self.srv.app.buckets.items), 0)


class DbTest(unittest.TestCase):
    def test_schema_and_user_version(self):
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as d:
            app = game_api.App(game_api.Config(data=d, client_id="x"))
            try:
                self.assertEqual(app.db.version, len(game_api.MIGRATIONS))
                with app.db.read() as c:
                    names = {r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table'")}
                    self.assertTrue({"users", "sessions", "settings", "records", "tickets", "runs", "best"} <= names)
                    self.assertEqual(c.execute("PRAGMA foreign_keys").fetchone()[0], 1)
                    self.assertEqual(c.execute("PRAGMA journal_mode").fetchone()[0], "wal")
            finally:
                app.close()
            # 다시 열어도 버전이 그대로이고 오류가 없다
            app = game_api.App(game_api.Config(data=d, client_id="x"))
            self.assertEqual(app.db.version, len(game_api.MIGRATIONS))
            app.close()

    def make_v2_db(self, d):
        """V2까지 올라간 DB에 사용자 둘과 기록 행을 넣는다(운영 DB처럼 행이 있는 상태)."""
        con = sqlite3.connect(d + "/game.db")
        con.executescript(game_api.SCHEMA_V1 + game_api.SCHEMA_V2 + "PRAGMA user_version=2;")
        for uid in (1, 2):
            con.execute("INSERT INTO users(id, sub_hash, nickname, nickname_key, created_at, last_seen_at)"
                        " VALUES(?,?,?,?,1,1)", (uid, "h%d" % uid, "N%d" % uid, "n%d" % uid))
        con.execute("INSERT INTO records(user_id, best_time_ms, best_kills, best_level, wins, runs, updated_at)"
                    " VALUES(1,900000,4121,52,3,10,1)")
        con.execute("INSERT INTO records(user_id, best_time_ms, best_kills, best_level, wins, runs, updated_at)"
                    " VALUES(2,300001,7,9,0,2,1)")
        con.commit()
        con.close()

    def test_v2_to_v3_halves_records_and_keeps_originals(self):
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as d:
            self.make_v2_db(d)
            app = game_api.App(game_api.Config(data=d, client_id="x"))
            try:
                self.assertEqual(app.db.version, len(game_api.MIGRATIONS))
                with app.db.read() as c:
                    rows = [tuple(r) for r in c.execute(
                        "SELECT user_id, best_time_ms, best_kills, v1_best_time_ms, v1_best_kills,"
                        " best_level, wins, runs FROM records ORDER BY user_id")]
                self.assertEqual(rows, [(1, 600000, 2747, 900000, 4121, 52, 3, 10),
                                        (2, 200000, 4, 300001, 7, 9, 0, 2)])
            finally:
                app.close()
            # 다시 열어도 한 번 더 줄지 않는다
            app = game_api.App(game_api.Config(data=d, client_id="x"))
            try:
                with app.db.read() as c:
                    self.assertEqual(c.execute("SELECT best_time_ms FROM records WHERE user_id=1").fetchone()[0], 600000)
            finally:
                app.close()

    def test_v2_to_v3_clears_best_and_new_runs_stack_again(self):
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as d:
            self.make_v2_db(d)
            con = sqlite3.connect(d + "/game.db")
            con.execute("INSERT INTO runs(id, user_id, client_run_id, ver, time_ms, kills, level, won, full_dawn,"
                        " elites, bosses, detail, status, submitted_at) VALUES(1,1,'old','1.0.3',900000,4121,52,1,0,0,0,'{}','ranked',1)")
            for board, v1, v2 in (("time", 900000, 4121), ("kills", 4121, -900000)):
                con.execute("INSERT INTO best(user_id, board, run_id, v1, v2, achieved_at) VALUES(1,?,1,?,?,1)", (board, v1, v2))
            con.commit()
            con.close()
            app = game_api.App(game_api.Config(data=d, client_id="x"))
            try:
                with app.db.read() as c:
                    self.assertEqual(c.execute("SELECT COUNT(*) FROM best").fetchone()[0], 0)
                    self.assertEqual(c.execute("SELECT COUNT(*) FROM runs").fetchone()[0], 1)   # 판 원본은 남는다
                # 1.1.0 판(상한 600000ms)이 옛 900000 기록에 막히지 않고 쌓인다
                with app.db.tx() as c:
                    c.execute("INSERT INTO runs(id, user_id, client_run_id, ver, time_ms, kills, level, won, full_dawn,"
                              " elites, bosses, detail, status, submitted_at) VALUES(2,1,'new','1.1.0',600000,2747,40,1,0,0,0,'{}','ranked',2)")
                    game_api.update_best(c, 1, 2, 600000, 2747, 2)
                with app.db.read() as c:
                    rows = [tuple(r) for r in c.execute("SELECT board, run_id, v1, v2 FROM best ORDER BY board")]
                self.assertEqual(rows, [("kills", 2, 2747, -600000), ("time", 2, 600000, 2747)])
            finally:
                app.close()

    def test_failed_v3_migration_rolls_back(self):
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as d:
            self.make_v2_db(d)
            good = game_api.MIGRATIONS[:]
            # 열 추가 뒤 값 변경에서 실패하는 이전. 앞의 ALTER도 함께 되돌려져야 한다.
            game_api.MIGRATIONS[2] = game_api.SCHEMA_V3.replace("UPDATE records SET", "UPDATE no_such_table SET")
            try:
                with self.assertRaises(sqlite3.OperationalError):
                    game_api.App(game_api.Config(data=d, client_id="x"))
            finally:
                game_api.MIGRATIONS[:] = good
            con = sqlite3.connect(d + "/game.db")
            try:
                self.assertEqual(con.execute("PRAGMA user_version").fetchone()[0], 2)
                cols = [r[1] for r in con.execute("PRAGMA table_info(records)")]
                self.assertNotIn("v1_best_time_ms", cols)
                self.assertEqual(con.execute("SELECT best_time_ms FROM records WHERE user_id=1").fetchone()[0], 900000)
            finally:
                con.close()
            # 고친 뒤 다시 열면 정상적으로 올라간다
            app = game_api.App(game_api.Config(data=d, client_id="x"))
            try:
                self.assertEqual(app.db.version, len(game_api.MIGRATIONS))
            finally:
                app.close()

    def test_cleanup_removes_expired_rows(self):
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as d:
            now = [10_000_000.0]
            app = game_api.App(game_api.Config(data=d, client_id="x"), clock=lambda: now[0])
            try:
                n = app.now()
                with app.db.tx() as c:
                    c.execute("INSERT INTO users(id,sub_hash,nickname,nickname_key,created_at,last_seen_at)"
                              " VALUES(1,'h','n','n',?,?)", (n, n))
                    c.execute("INSERT INTO sessions VALUES('old',1,?,?,?)", (n, n, n - 1))
                    c.execute("INSERT INTO sessions VALUES('new',1,?,?,?)", (n, n, n + 100))
                    c.execute("INSERT INTO tickets(id, user_id, issued_at, expires_at, used_at) VALUES('t-old',1,?,?,NULL)", (n - 99, n - 1))
                    c.execute("INSERT INTO tickets(id, user_id, issued_at, expires_at, used_at) VALUES('t-new',1,?,?,NULL)", (n, n + 100))
                    for rid, status, age in (("r1", "rejected", 31), ("r2", "rejected", 29), ("r3", "unranked", 99)):
                        c.execute("INSERT INTO runs(user_id,client_run_id,ver,time_ms,kills,level,won,full_dawn,"
                                  "elites,bosses,detail,status,submitted_at) VALUES(1,?,?,1,0,1,0,0,0,0,'{}',?,?)",
                                  (rid, "1.0.0", status, n - age * 86400))
                app.cleanup()
                with app.db.read() as c:
                    self.assertEqual([r[0] for r in c.execute("SELECT token_hash FROM sessions")], ["new"])
                    self.assertEqual([r[0] for r in c.execute("SELECT id FROM tickets")], ["t-new"])
                    self.assertEqual(sorted(r[0] for r in c.execute("SELECT client_run_id FROM runs")), ["r2", "r3"])
            finally:
                app.close()


class StaticTest(unittest.TestCase):
    def test_static_serving_and_traversal(self):
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as root:
            with open(os.path.join(root, "index.html"), "w", encoding="utf-8") as f:
                f.write("<h1>hi</h1>")
            secret = os.path.join(os.path.dirname(root), "secret-lw-test.txt")
            with open(secret, "w") as f:
                f.write("x")
            srv = TestServer(static=root)
            try:
                c = srv.client()
                r = c.get("/")
                self.assertEqual((r.status, r.body), (200, b"<h1>hi</h1>"))
                self.assertTrue(r.header("content-type").startswith("text/html"))
                self.assertEqual(c.get("/index.html").status, 200)
                self.assertEqual(c.get("/missing.js").status, 404)
                self.assertEqual(c.get("/../secret-lw-test.txt").status, 404)
                self.assertEqual(c.get("/%2e%2e/secret-lw-test.txt").status, 404)
                self.assertEqual(c.get("/api/health").status, 200)
            finally:
                srv.close()
                os.remove(secret)

    def test_no_static_by_default(self):
        srv = TestServer()
        try:
            self.assertEqual(srv.client().get("/").status, 404)
        finally:
            srv.close()


class ConfigTest(unittest.TestCase):
    def test_dev_cookie_names(self):
        self.assertEqual(game_api.Config(dev=True).session_cookie, "lw_s")
        self.assertEqual(game_api.Config().session_cookie, "__Host-lw_s")
        self.assertEqual(game_api.Config().login_cookie, "__Host-lw_login")

    def test_cookie_attributes(self):
        prod = game_api.make_cookie(game_api.Config(), "__Host-lw_s", "v", 5, "Lax")[1]
        self.assertEqual(prod, "__Host-lw_s=v; Path=/; Max-Age=5; HttpOnly; Secure; SameSite=Lax")
        dev = game_api.make_cookie(game_api.Config(dev=True), "lw_s", "v", 5, "Lax")[1]
        self.assertNotIn("Secure", dev)


if __name__ == "__main__":
    unittest.main()
