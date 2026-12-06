"""유물 서버(DESIGN-160-RELICS.md 8.1): V7 이전, 장부 조회, 운영자 지급, 계정 삭제.

테스트는 자기 고정본(fixtures/bounds-relics-design.json)을 쓴다. 유물 영역이 없는 고정본은 기능이 꺼진 서버로 쓴다."""
import os
import sqlite3
import tempfile
import unittest

from support import FIXTURES, TestServer
from support_runs import Player, make_run
import game_api

RELIC_BOUNDS = os.path.join(FIXTURES, "bounds-relics-design.json")
OFF_BOUNDS = os.path.join(FIXTURES, "bounds-design.json")
IDS = ["ashwick", "warmstone", "oilvial", "dawnfeather", "reedsandal", "hearthember", "flint", "longcoal", "rattle",
       "flamejar", "kindling", "lodestone", "candlestub", "waxseal", "oilkey", "bonedice", "guidecandle", "emberheart"]


def build_v6_db(path):
    """user_version 6까지만 올린 옛 DB. 사용자 1명, 판 1개."""
    conn = sqlite3.connect(path, isolation_level=None)
    for i, sql in enumerate(game_api.MIGRATIONS[:6]):
        conn.executescript("BEGIN;\n" + sql + "\nPRAGMA user_version=%d;\nCOMMIT;" % (i + 1))
    conn.execute("INSERT INTO users(id, sub_hash, nickname, nickname_key, created_at, last_seen_at)"
                 " VALUES(1,'hx','alpha','alpha',100,100)")
    conn.execute(
        "INSERT INTO runs(id, user_id, client_run_id, ver, time_ms, kills, level, won, full_dawn, elites,"
        " bosses, detail, status, reason, submitted_at) VALUES(1,1,'run-00000000','1.5.0',200000,200,5,0,0,0,0,"
        "'{}','ranked',NULL,100)")
    return conn


class MigrationV7Test(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.path = os.path.join(self.tmp.name, "game.db")

    def tearDown(self):
        self.tmp.cleanup()

    def test_ids_in_bounds_fixture_match_test_list(self):
        self.assertEqual(game_api.load_bounds(RELIC_BOUNDS).relics.ids, IDS)

    def test_v6_upgrades_to_v7_keeping_data(self):          # 8.1의 3
        build_v6_db(self.path).close()
        db = game_api.Db(self.path)
        try:
            self.assertEqual(db.version, 7)
            self.assertEqual([tuple(r) for r in db.conn.execute("SELECT id, relics, daily FROM runs")], [(1, "", "")])
            self.assertEqual(db.conn.execute("SELECT COUNT(*) FROM relics").fetchone()[0], 0)
        finally:
            db.close()
        self.assertFalse(os.path.exists(self.path + ".v6.bak"))

    def test_failed_v7_rolls_back_and_keeps_v6_copy(self):
        conn = build_v6_db(self.path)
        conn.execute("CREATE TABLE relics(x)")               # V7의 CREATE TABLE이 실패하게 만든다
        conn.close()
        with self.assertRaises(sqlite3.OperationalError):
            game_api.Db(self.path)
        bak = self.path + ".v6.bak"
        self.assertTrue(os.path.exists(bak))
        old = sqlite3.connect(bak)
        try:
            self.assertEqual(old.execute("PRAGMA user_version").fetchone()[0], 6)
            self.assertEqual(old.execute("SELECT COUNT(*) FROM runs").fetchone()[0], 1)
        finally:
            old.close()
        conn = sqlite3.connect(self.path)
        try:
            self.assertEqual(conn.execute("PRAGMA user_version").fetchone()[0], 6)
            cols = [r[1] for r in conn.execute("PRAGMA table_info(runs)")]
            self.assertNotIn("relics", cols)                 # 순서와 상관없이 ALTER도 함께 되돌아갔다
        finally:
            conn.close()

    def test_fresh_db_is_v7_and_reopen_keeps_it(self):
        path = os.path.join(self.tmp.name, "new.db")
        for _ in range(2):
            db = game_api.Db(path)
            try:
                self.assertEqual(db.version, 7)
                self.assertEqual(db.version, len(game_api.MIGRATIONS))
            finally:
                db.close()


class RelicsBase(unittest.TestCase):
    bounds = RELIC_BOUNDS

    def setUp(self):
        self.srv = TestServer(bounds_path=self.bounds)
        self.app = self.srv.app

    def tearDown(self):
        self.srv.close()

    def have(self, p):
        return p.c.get("/api/me").json["relics"]["have"]

    def rows(self, uid):
        with self.app.db.read() as c:
            return [tuple(r) for r in c.execute(
                "SELECT relic, src, run_id FROM relics WHERE user_id=? ORDER BY relic", (uid,))]


class OffTest(RelicsBase):
    bounds = OFF_BOUNDS

    def test_bounds_without_relics_is_none(self):                # 8.1의 1
        self.assertIsNone(self.app.bounds.relics)

    def test_me_and_runs_have_no_relics_key_and_run_field_is_ignored(self):   # 8.1의 4
        p = Player(self.srv, "a", "Alpha")
        self.assertNotIn("relics", p.c.get("/api/me").json)
        t = p.tickets(1)[0]
        self.srv.clock.advance(301)
        r = p.submit(make_run(300000, 200, ticket=t["id"], relics=["ashwick"]))
        self.assertEqual(r.status, 200, r.body)
        self.assertNotIn("relics", r.json)
        self.assertEqual(r.json["results"][0]["status"], "ranked")
        self.assertNotIn("relic", r.json["results"][0])

    def test_grant_is_an_error_when_off(self):
        p = Player(self.srv, "a", "Alpha")
        with self.assertRaises(ValueError):
            game_api.grant_relic(self.app, p.id, "ashwick")


class LedgerTest(RelicsBase):
    def test_new_account_has_empty_list(self):                   # 8.1의 5
        p = Player(self.srv, "a", "Alpha")
        self.assertEqual(p.c.get("/api/me").json["relics"], {"have": []})

    def test_have_follows_bounds_order(self):
        p = Player(self.srv, "a", "Alpha")
        for rid in ("emberheart", "flint", "ashwick", "bonedice"):
            game_api.grant_relic(self.app, p.id, rid)
        self.assertEqual(self.have(p), ["ashwick", "flint", "bonedice", "emberheart"])

    def test_have_skips_ids_no_longer_in_bounds(self):
        p = Player(self.srv, "a", "Alpha")
        game_api.grant_relic(self.app, p.id, "flint")
        with self.app.db.tx() as c:
            c.execute("INSERT INTO relics(user_id, relic, src, got_at) VALUES(?,?,?,?)", (p.id, "retired", "admin", 1))
        self.assertEqual(self.have(p), ["flint"])

    def test_runs_response_has_top_level_relics(self):
        p = Player(self.srv, "a", "Alpha")
        game_api.grant_relic(self.app, p.id, "flint")
        t = p.tickets(1)[0]
        self.srv.clock.advance(301)
        r = p.submit(make_run(300000, 200, ticket=t["id"]))
        self.assertEqual(r.json["relics"], {"have": ["flint"]})

    def test_grant_adds_and_is_idempotent(self):                 # 8.1의 6
        p = Player(self.srv, "a", "Alpha")
        self.assertTrue(game_api.grant_relic(self.app, p.id, "lodestone"))
        self.assertFalse(game_api.grant_relic(self.app, p.id, "lodestone"))
        self.assertEqual(self.have(p), ["lodestone"])
        self.assertEqual(self.rows(p.id), [("lodestone", "admin", None)])

    def test_grant_rejects_unknown_id_and_unknown_user(self):
        p = Player(self.srv, "a", "Alpha")
        with self.assertRaises(ValueError):
            game_api.grant_relic(self.app, p.id, "nope")
        with self.assertRaises(KeyError):
            game_api.grant_relic(self.app, 9999, "flint")
        self.assertEqual(self.rows(p.id), [])

    def test_one_users_relics_do_not_leak_to_another(self):
        a = Player(self.srv, "a", "Alpha")
        b = Player(self.srv, "b", "Bravo")
        game_api.grant_relic(self.app, a.id, "flint")
        self.assertEqual(self.have(b), [])

    def test_account_delete_removes_ledger_rows(self):           # 8.1의 7
        a = Player(self.srv, "a", "Alpha")
        b = Player(self.srv, "b", "Bravo")
        game_api.grant_relic(self.app, a.id, "flint")
        game_api.grant_relic(self.app, a.id, "ashwick")
        game_api.grant_relic(self.app, b.id, "flint")
        self.assertEqual(a.c.delete("/api/me", {"confirm": "DELETE"}).status, 200)
        self.assertEqual(self.rows(a.id), [])
        self.assertEqual(self.rows(b.id), [("flint", "admin", None)])


if __name__ == "__main__":
    unittest.main()
