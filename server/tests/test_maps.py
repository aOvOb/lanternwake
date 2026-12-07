"""새 맵 서버(DESIGN-170-MAPS.md 7장): V8 이전, parse_run의 map 검사, map 판은 순위 제외이고 불씨와 빛은 준다.

불씨와 빛, 상자 드롭을 보려고 유물 고정본(fixtures/bounds-relics-design.json, meta와 relics 영역이 모두 있다)을 쓴다."""
import os
import sqlite3
import tempfile
import unittest

from support import FIXTURES, TestServer
from support_runs import Player, make_run
from test_daily import DailyRunBase
import game_api

BOUNDS = os.path.join(FIXTURES, "bounds-relics-design.json")


def build_v7_db(path):
    """user_version 7까지만 올린 옛 DB. 사용자 1명, 판 1개."""
    conn = sqlite3.connect(path, isolation_level=None)
    for i, sql in enumerate(game_api.MIGRATIONS[:7]):
        conn.executescript("BEGIN;\n" + sql + "\nPRAGMA user_version=%d;\nCOMMIT;" % (i + 1))
    conn.execute("INSERT INTO users(id, sub_hash, nickname, nickname_key, created_at, last_seen_at)"
                 " VALUES(1,'hx','alpha','alpha',100,100)")
    conn.execute(
        "INSERT INTO runs(id, user_id, client_run_id, ver, time_ms, kills, level, won, full_dawn, elites,"
        " bosses, detail, status, reason, submitted_at) VALUES(1,1,'run-00000000','1.6.2',200000,200,5,0,0,0,0,"
        "'{}','ranked',NULL,100)")
    return conn


class MigrationV8Test(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.path = os.path.join(self.tmp.name, "game.db")

    def tearDown(self):
        self.tmp.cleanup()

    def test_v7_upgrades_to_v8_keeping_data(self):
        build_v7_db(self.path).close()
        db = game_api.Db(self.path)
        try:
            self.assertEqual(db.version, 8)
            self.assertEqual([tuple(r) for r in db.conn.execute("SELECT id, map, status FROM runs")], [(1, "", "ranked")])
        finally:
            db.close()
        self.assertFalse(os.path.exists(self.path + ".v7.bak"))

    def test_failed_v8_rolls_back_and_keeps_v7_copy(self):
        conn = build_v7_db(self.path)
        conn.execute("ALTER TABLE runs ADD COLUMN map TEXT")        # V8의 ALTER가 실패하게 만든다(같은 열이 이미 있다)
        conn.close()
        with self.assertRaises(sqlite3.OperationalError):
            game_api.Db(self.path)
        bak = self.path + ".v7.bak"
        self.assertTrue(os.path.exists(bak))
        old = sqlite3.connect(bak)
        try:
            self.assertEqual(old.execute("PRAGMA user_version").fetchone()[0], 7)
            self.assertEqual(old.execute("SELECT COUNT(*) FROM runs").fetchone()[0], 1)
        finally:
            old.close()
        conn = sqlite3.connect(self.path)
        try:
            self.assertEqual(conn.execute("PRAGMA user_version").fetchone()[0], 7)
        finally:
            conn.close()

    def test_fresh_db_is_v8_and_old_rows_default_to_empty_map(self):
        db = game_api.Db(os.path.join(self.tmp.name, "new.db"))
        try:
            self.assertEqual(db.version, len(game_api.MIGRATIONS))
            self.assertEqual(db.version, 8)
            cols = {r[1]: r for r in db.conn.execute("PRAGMA table_info(runs)")}
            self.assertEqual((cols["map"][2], cols["map"][3], cols["map"][4]), ("TEXT", 1, "''"))
        finally:
            db.close()


class ParseMapTest(unittest.TestCase):
    def test_missing_and_empty_map_are_default(self):
        for raw in (make_run(), make_run(map="")):
            r, why = game_api.parse_run(raw)
            self.assertEqual((r["map"], r["bad"], why), ("", None, None))

    def test_valid_map_ids_parse(self):
        for mp in ("gloom", "a", "map_2", "0123456789abcdef"):
            r, _ = game_api.parse_run(make_run(map=mp))
            self.assertEqual((r["map"], r["bad"]), (mp, None), mp)

    def test_bad_map_ids_are_range_errors(self):
        for bad in ("Gloom", "gloom!", "그믐", "0123456789abcdefg", " ", None, 1, True, ["gloom"], {"a": 1}):
            r, _ = game_api.parse_run(make_run(map=bad))
            self.assertEqual((r["bad"], r["map"]), ("range", ""), repr(bad))


class MapRunTest(unittest.TestCase):
    def setUp(self):
        self.srv = TestServer(bounds_path=BOUNDS)
        self.p = Player(self.srv, "walker", "Walker")

    def tearDown(self):
        self.srv.close()

    def db(self, sql, args=()):
        with self.srv.app.db.read() as c:
            return [tuple(r) for r in c.execute(sql, args).fetchall()]

    def records(self):
        return self.p.c.get("/api/me").json["records"]

    def ticket_run(self, time_ms=300000, kills=300, **over):
        t = self.p.tickets(1)[0]
        self.srv.clock.advance(time_ms / 1000.0 + 1)
        return make_run(time_ms, kills, ticket=t["id"], **over), t["id"]

    def test_map_run_is_unranked_map_and_keeps_board_and_ticket(self):
        run, tid = self.ticket_run(map="gloom")
        res = self.p.submit_ok(run)[0]
        self.assertEqual((res["status"], res["reason"]), ("unranked", "map"))
        self.assertNotIn("rank", res)
        self.assertEqual(self.db("SELECT COUNT(*) FROM best"), [(0,)])
        self.assertEqual(self.db("SELECT used_at FROM tickets WHERE id=?", (tid,)), [(None,)])
        self.assertEqual(self.db("SELECT status, reason, map FROM runs"), [("unranked", "map", "gloom")])
        # 표는 다음 기본 맵 판에 쓸 수 있다
        res2 = self.p.submit_ok(make_run(300000, 300, ticket=tid))[0]
        self.assertEqual(res2["status"], "ranked")
        self.assertEqual(self.db("SELECT map FROM runs ORDER BY id"), [("gloom",), ("",)])

    def test_map_run_pays_embers_and_light_but_not_best_time_or_kills(self):
        run, _ = self.ticket_run(300000, 520, elites=3, bosses=1, map="gloom")
        res = self.p.submit_ok(run)[0]
        self.assertEqual((res["status"], res["reason"]), ("unranked", "map"))
        self.assertGreater(res["coins"], 0)
        self.assertGreater(res["lux"], 0)
        rec = self.records()
        self.assertEqual((rec["runs"], rec["bestTimeMs"], rec["bestKills"]), (1, 0, 0))
        self.assertGreater(rec["bestLevel"], 0)         # 레벨은 old_version 판과 같이 올라간다
        self.assertEqual(self.db("SELECT coins > 0, lux > 0 FROM runs"), [(1, 1)])

    def test_default_map_run_is_ranked_as_before(self):
        run, _ = self.ticket_run()
        self.assertNotIn("map", run)
        res = self.p.submit_ok(run)[0]
        self.assertEqual(res["status"], "ranked")
        rec = self.records()
        self.assertEqual((rec["bestTimeMs"], rec["bestKills"]), (300000, 300))
        self.assertEqual(self.db("SELECT map FROM runs"), [("",)])

    def test_empty_map_string_is_ranked(self):
        run, _ = self.ticket_run(map="")
        self.assertEqual(self.p.submit_ok(run)[0]["status"], "ranked")

    def test_unknown_map_id_is_also_unranked_map(self):
        run, _ = self.ticket_run(map="swamp2")
        res = self.p.submit_ok(run)[0]
        self.assertEqual((res["status"], res["reason"]), ("unranked", "map"))

    def test_duplicate_map_run_keeps_first_status(self):
        run, _ = self.ticket_run(map="gloom")
        self.p.submit_ok(run)
        again = self.p.submit_ok(run)[0]
        self.assertEqual((again["status"], again["first"], again["reason"]), ("duplicate", "unranked", "map"))
        self.assertEqual(self.records()["runs"], 1)

    def test_bad_map_is_rejected_range(self):
        for bad in ("Gloom", "0123456789abcdefg", 1, None):
            res = self.p.submit_ok(make_run(300000, 300, map=bad))[0]
            self.assertEqual((res["status"], res.get("reason")), ("rejected", "range"), repr(bad))
        self.assertEqual(self.db("SELECT COUNT(*) FROM best"), [(0,)])

    def test_stat_checks_still_apply_to_map_runs(self):
        res = self.p.submit_ok(make_run(300000, 20000, map="gloom"))[0]      # 분당 4000처치는 kpm 상한을 넘는다
        self.assertEqual((res["status"], res["reason"]), ("rejected", "kpm"))
        res = self.p.submit_ok(make_run(300000, 300, elites=99, map="gloom"))[0]      # 엘리트 수가 시간표 상한을 넘는다
        self.assertEqual((res["status"], res["reason"]), ("rejected", "events"))

    def test_too_short_map_run_is_too_short(self):
        res = self.p.submit_ok(make_run(20000, 10, map="gloom"))[0]
        self.assertEqual((res["status"], res["reason"]), ("unranked", "too_short"))
        rec = self.records()
        self.assertEqual((rec["bestTimeMs"], rec["bestKills"]), (0, 0))     # 30초 미만 맵 판도 기본 맵 최고를 올리지 않는다

    def test_map_run_with_grow_is_still_unranked_map(self):
        run, _ = self.ticket_run(map="gloom", grow=3)
        res = self.p.submit_ok(run)[0]
        self.assertEqual((res["status"], res["reason"]), ("unranked", "map"))

    def test_map_run_can_drop_a_relic(self):
        # 상자 드롭은 rejected와 guest_limit이 아닌 모든 판에서 일어난다(unranked map 판 포함, DESIGN-170-MAPS.md 12장의 2번).
        # 드롭은 어려움 이상에서만 있으므로 그 난이도로, 굴림이 드롭인 판 번호를 미리 찾아 낸다.
        rules = self.srv.app.bounds.relics
        cid = next(c for c in ("find-%06d" % i for i in range(5000))
                   if game_api.relic_roll(self.srv.app, self.p.id, c, rules.drop_permille["hard"], 4, rules.ids) is not None)
        res = self.p.submit_ok(make_run(300000, 300, elites=3, bosses=1, cid=cid, ver="1.6.0", diff="hard", map="gloom"))[0]
        self.assertEqual((res["status"], res["reason"]), ("unranked", "map"))
        self.assertIn(res["relic"], rules.ids)


class MapDailyTest(DailyRunBase):
    def test_map_with_daily_is_range_error(self):
        res, _ = self.play(300000, 200, map="gloom")
        self.assertEqual((res["status"], res.get("reason")), ("rejected", "range"))
        self.assertEqual(self.boards(), [])


if __name__ == "__main__":
    unittest.main()
