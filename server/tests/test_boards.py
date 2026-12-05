"""난이도별 순위(DESIGN-132-BOARDS.md 5.1 A 1~11): V5 이전, 보드 키, best, 순위표 API, 판 결과, suspects."""
import os
import sqlite3
import tempfile
import unittest

from support import TestServer
from support_runs import Player, make_run
import game_api


def build_v4_db(path):
    """user_version 4까지만 올린 옛 DB. 사용자 1명, 판 2개, best 2행(중간 난이도)."""
    conn = sqlite3.connect(path, isolation_level=None)
    for i, sql in enumerate(game_api.MIGRATIONS[:4]):
        conn.executescript("BEGIN;\n" + sql + "\nPRAGMA user_version=%d;\nCOMMIT;" % (i + 1))
    conn.execute("INSERT INTO users(id, sub_hash, nickname, nickname_key, created_at, last_seen_at)"
                 " VALUES(1,'hx','alpha','alpha',100,100)")
    for i, ms in enumerate((100000, 200000)):
        conn.execute(
            "INSERT INTO runs(id, user_id, client_run_id, ver, time_ms, kills, level, won, full_dawn, elites,"
            " bosses, detail, status, reason, submitted_at) VALUES(?,1,?,?,?,?,5,0,0,0,0,'{}','ranked',NULL,100)",
            (i + 1, "run-%08d" % i, "1.1.0", ms, ms // 1000))
    for board, rid, v1, v2 in (("time", 2, 200000, 200), ("kills", 2, 200, -200000)):
        conn.execute("INSERT INTO best(user_id, board, run_id, v1, v2, achieved_at) VALUES(1,?,?,?,?,100)",
                     (board, rid, v1, v2))
    return conn


class MigrationV5Test(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.path = os.path.join(self.tmp.name, "game.db")

    def tearDown(self):
        self.tmp.cleanup()

    def test_v4_upgrades_to_v5_keeping_runs_and_best(self):     # A1
        build_v4_db(self.path).close()
        db = game_api.Db(self.path)
        try:
            self.assertEqual(db.version, len(game_api.MIGRATIONS))
            self.assertEqual([tuple(r) for r in db.conn.execute("SELECT id, diff FROM runs ORDER BY id")],
                             [(1, "normal"), (2, "normal")])
            self.assertEqual([tuple(r) for r in db.conn.execute("SELECT board, run_id, v1, v2 FROM best ORDER BY board")],
                             [("kills", 2, 200, -200000), ("time", 2, 200000, 200)])
        finally:
            db.close()
        self.assertFalse(os.path.exists(self.path + ".v4.bak"))

    def test_failed_v5_rolls_back_and_keeps_v4_copy(self):      # A2
        conn = build_v4_db(self.path)
        conn.execute("ALTER TABLE runs ADD COLUMN diff TEXT")       # V5의 ALTER가 실패하게 만든다
        conn.close()
        with self.assertRaises(sqlite3.OperationalError):
            game_api.Db(self.path)
        bak = self.path + ".v4.bak"
        self.assertTrue(os.path.exists(bak))
        old = sqlite3.connect(bak)
        try:
            self.assertEqual(old.execute("PRAGMA user_version").fetchone()[0], 4)
            self.assertEqual(old.execute("SELECT COUNT(*) FROM runs").fetchone()[0], 2)
        finally:
            old.close()
        conn = sqlite3.connect(self.path)
        try:
            self.assertEqual(conn.execute("PRAGMA user_version").fetchone()[0], 4)
        finally:
            conn.close()


class BoardsBase(unittest.TestCase):
    def setUp(self):
        self.srv = TestServer()
        self.app = self.srv.app
        self.guest = self.srv.client()

    def tearDown(self):
        self.srv.close()

    def best(self):
        with self.app.db.read() as c:
            return [tuple(r) for r in c.execute("SELECT user_id, board, run_id, v1, v2, achieved_at FROM best"
                                                " ORDER BY user_id, board")]

    def run_id(self, cid):
        with self.app.db.read() as c:
            return c.execute("SELECT id FROM runs WHERE client_run_id=?", (cid,)).fetchone()[0]

    def board(self, name="time", client=None, **q):
        self.srv.clock.advance(31)      # 30초 캐시를 넘긴다
        qs = "".join("&%s=%s" % kv for kv in q.items())
        r = (client or self.guest).get("/api/leaderboard?board=%s%s" % (name, qs))
        self.assertEqual(r.status, 200, r.body)
        return r.json

    def names(self, name="time", **q):
        return [e["nickname"] for e in self.board(name, **q)["entries"]]


class BestPerDiffTest(BoardsBase):
    def test_board_key_is_the_only_naming_rule(self):
        self.assertEqual([game_api.board_key("time", d) for d in game_api.DIFFS],
                         ["time.easy", "time", "time.hard", "time.hell"])
        self.assertEqual(game_api.board_key("kills"), "kills")

    def test_each_diff_makes_rows_only_on_its_own_board(self):      # A3
        players = {d: Player(self.srv, "p-" + d) for d in game_api.DIFFS}
        for d, p in players.items():
            p.play(300000, 200, diff=d)
        expect = {"easy": {"kills.easy", "time.easy"}, "normal": {"kills", "time"},
                  "hard": {"kills.hard", "time.hard"}, "hell": {"kills.hell", "time.hell"}}
        rows = self.best()
        for d, p in players.items():
            self.assertEqual({r[1] for r in rows if r[0] == p.id}, expect[d], d)

    def test_easy_record_does_not_change_normal_board_record(self):     # A4
        p = Player(self.srv, "a", "Alpha")
        p.play(240000, 100)
        before = [r for r in self.best() if r[1] in ("time", "kills")]
        p.play(600000, 900, diff="easy")
        after = [r for r in self.best() if r[1] in ("time", "kills")]
        self.assertEqual(before, after)
        self.assertEqual({r[1] for r in self.best()}, {"time", "kills", "time.easy", "kills.easy"})
        self.assertEqual(self.board("time", diff="easy")["entries"][0]["timeMs"], 600000)
        self.assertEqual(self.board("time")["entries"][0]["timeMs"], 240000)

    def test_missing_diff_goes_to_time_and_kills(self):        # A5
        p = Player(self.srv, "a", "Alpha")
        t = p.tickets(1)[0]
        self.srv.clock.advance(301)
        run = make_run(300000, 200, ticket=t["id"])
        self.assertNotIn("diff", run)
        self.assertEqual(p.submit_ok(run)[0]["status"], "ranked")
        self.assertEqual([r[1] for r in self.best()], ["kills", "time"])


class RebuildTest(BoardsBase):
    def mixed(self):
        a = Player(self.srv, "a", "Alpha")
        b = Player(self.srv, "b", "Bravo")
        ra = [a.play(240000, 100), a.play(300000, 200, diff="easy"), a.play(120000, 300, diff="hard")]
        b.play(180000, 150)
        b.play(200000, 250, diff="hell")
        b.play(280000, 120, diff="easy")
        return a, b, ra

    def test_rebuild_best_matches_before(self):        # A6
        self.mixed()
        before = self.best()
        self.assertEqual(len(before), 12)
        game_api.rebuild_best(self.app)
        self.assertEqual(self.best(), before)

    def test_rebuild_for_one_user_rebuilds_all_diffs(self):     # A7
        a, b, ra = self.mixed()
        before = self.best()
        rid_easy = self.run_id(ra[1]["clientRunId"])
        game_api.set_run_hidden(self.app, rid_easy, True)       # a의 쉬움 판을 숨기면 쉬움 행만 빠진다
        self.assertEqual({r[1] for r in self.best() if r[0] == a.id}, {"time", "kills", "time.hard", "kills.hard"})
        self.assertEqual([r for r in self.best() if r[0] == b.id], [r for r in before if r[0] == b.id])
        game_api.set_run_hidden(self.app, rid_easy, False)
        self.assertEqual(self.best(), before)


class LeaderboardApiTest(BoardsBase):
    def test_no_diff_param_is_normal(self):      # A8
        Player(self.srv, "a", "Alpha").play(300000, 200)
        j = self.board("time")
        self.assertEqual((j["diff"], [e["nickname"] for e in j["entries"]]), ("normal", ["Alpha"]))
        self.assertEqual(self.board("time", diff="normal")["entries"], j["entries"])

    def test_diff_param_filters_and_rejects_unknown(self):     # A9
        Player(self.srv, "a", "Alpha").play(300000, 200, diff="easy")
        Player(self.srv, "b", "Bravo").play(300000, 200, diff="hard")
        self.assertEqual(self.names("time", diff="easy"), ["Alpha"])
        self.assertEqual(self.names("kills", diff="hard"), ["Bravo"])
        self.assertEqual(self.names("time", diff="hell"), [])
        self.assertEqual(self.names("time"), [])
        for bad in ("EASY", "", "extreme", "time"):
            self.srv.clock.advance(31)
            r = self.guest.get("/api/leaderboard?board=time&diff=" + bad)
            self.assertEqual((r.status, r.json), (400, {"error": "bad_request"}), bad)

    def test_caches_and_me_are_per_diff(self):     # A10
        a = Player(self.srv, "a", "Alpha")
        b = Player(self.srv, "b", "Bravo")
        a.play(300000, 200, diff="easy")
        b.play(240000, 100, diff="easy")
        b.play(300000, 200)
        self.srv.clock.advance(31)
        ja = a.c.get("/api/leaderboard?board=time&diff=easy").json
        jb = b.c.get("/api/leaderboard?board=time&diff=easy").json
        jn = a.c.get("/api/leaderboard?board=time").json
        self.assertEqual((ja["me"]["rank"], jb["me"]["rank"], jb["me"]["timeMs"]), (1, 2, 240000))
        self.assertNotIn("me", jn)
        self.assertEqual([e["nickname"] for e in jn["entries"]], ["Bravo"])
        self.assertEqual(sorted(self.app.boards), ["time", "time.easy"])

    def test_run_result_rank_and_duplicate_use_the_runs_diff(self):     # A11
        a = Player(self.srv, "a", "Alpha")
        b = Player(self.srv, "b", "Bravo")
        a.play(300000, 200, diff="hard")
        t = b.tickets(1)[0]
        self.srv.clock.advance(241)
        run = make_run(240000, 100, ticket=t["id"], diff="hard")
        res = b.submit_ok(run)[0]
        self.assertEqual((res["status"], res["diff"], res["rank"]), ("ranked", "hard", {"time": 2, "kills": 2}))
        self.assertEqual(self.names("time", diff="hard"), ["Alpha", "Bravo"])
        self.assertEqual(self.board("time")["entries"], [])
        dup = b.submit_ok(run)[0]
        self.assertEqual((dup["status"], dup["first"], dup["diff"], dup["rank"]),
                         ("duplicate", "ranked", "hard", {"time": 2, "kills": 2}))
        self.assertEqual(b.play(300000, 200)["diff"], "normal")


class SuspectsPerDiffTest(BoardsBase):
    def test_kpm_cutoff_is_per_diff(self):
        Player(self.srv, "a", "Alpha").play(300000, 200)            # 중간, 분당 40
        Player(self.srv, "b", "Bravo").play(300000, 1000)           # 중간, 분당 200
        Player(self.srv, "c", "Charlie").play(300000, 100, diff="easy")     # 쉬움 안에서 혼자
        s = game_api.find_suspects(self.app)
        # 난이도를 섞으면 Charlie(분당 20)는 걸리지 않는다. 난이도별이면 각 난이도의 맨 위가 걸린다.
        self.assertEqual(sorted(x["nickname"] for x in s), ["Bravo", "Charlie"])

    def test_pre_ticket_rank1_names_the_diff_board(self):
        c = Player(self.srv, "c", "Charlie")
        t = c.tickets(1)[0]
        self.srv.clock.advance(2 * 3600 + 400)
        self.assertEqual(c.submit_ok(make_run(300000, 200, ticket=t["id"], diff="hard"))[0]["status"], "ranked")
        (x,) = game_api.find_suspects(self.app)
        self.assertIn("pre_ticket_rank1_time.hard", x["why"])
        self.assertIn("pre_ticket_rank1_kills.hard", x["why"])
        self.assertNotIn("pre_ticket_rank1_time", x["why"])


if __name__ == "__main__":
    unittest.main()
