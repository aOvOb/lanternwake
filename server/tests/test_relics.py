"""유물 서버(DESIGN-160-RELICS.md 8.1): V7 이전, 장부 조회, 운영자 지급, 계정 삭제.

테스트는 자기 고정본(fixtures/bounds-relics-design.json)을 쓴다. 유물 영역이 없는 고정본은 기능이 꺼진 서버로 쓴다."""
import json
import os
import sqlite3
import tempfile
import unittest
import uuid

from support import FIXTURES, TestServer
from support_runs import Player, make_run
from test_daily import DailyRunBase, T1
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
            self.assertEqual(db.version, 8)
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

    def test_fresh_db_is_latest_and_reopen_keeps_it(self):
        path = os.path.join(self.tmp.name, "new.db")
        for _ in range(2):
            db = game_api.Db(path)
            try:
                self.assertEqual(db.version, 8)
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
        self.assertEqual(p.c.get("/api/me").json["relics"], {"have": [], "dailyLeft": 3})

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
        self.assertEqual(r.json["relics"], {"have": ["flint"], "dailyLeft": 3})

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


# ---------------------------------------------------------------- 판 제출: 장착 검사, 순위 제외, 드롭(U4)

PEPPER = b"lanternwake-test-pepper-00000000"     # 굴림 결과를 고정한다
VER = "1.6.0"
FULL = dict(time_ms=900000, elites=12, bosses=3)  # 완주 판: 상자 15개(고정본의 시간표)
FIVE = dict(time_ms=300000, elites=3, bosses=1)   # 5분에 꺼진 판: 상자 4개


class DropBase(RelicsBase):
    def setUp(self):
        super().setUp()
        self.app.pepper = PEPPER
        self.p = Player(self.srv, "a", "Alpha")

    def run_of(self, cid, diff="hard", shape=FULL, **over):
        kw = dict(shape)
        kw.update(ver=VER, diff=diff, cid=cid)
        kw.update(over)
        return make_run(kills=200, **kw)

    def pool(self, p=None):
        have = set(self.have(p or self.p))
        return [i for i in IDS if i not in have]

    def find_cid(self, drop, diff="hard", n=15, p=None, start=0):
        """지금 굴림이 드롭(drop=True) 또는 꽝(False)인 client_run_id를 찾는다."""
        p = p or self.p
        permille = self.app.bounds.relics.drop_permille[diff]
        pool = self.pool(p)
        for i in range(start, start + 5000):
            cid = "find-%06d" % i
            if (game_api.relic_roll(self.app, p.id, cid, permille, n, pool) is not None) == drop:
                return cid
        raise AssertionError("굴림을 찾지 못함")

    def submit_one(self, run, p=None):
        return (p or self.p).submit_ok(run)[0]

    def run_id(self, cid):
        with self.app.db.read() as c:
            return c.execute("SELECT id FROM runs WHERE client_run_id=?", (cid,)).fetchone()[0]

    def count_rows(self, uid=None, src=None):
        q, a = "SELECT COUNT(*) FROM relics WHERE user_id=?", [uid or self.p.id]
        if src:
            q += " AND src=?"
            a.append(src)
        with self.app.db.read() as c:
            return c.execute(q, a).fetchone()[0]


class EquipCheckTest(DropBase):
    def test_bad_format_is_rejected_range(self):                 # 8.1의 8
        for bad in ("ashwick", 5, None, ["a", "b", "c", "d", "e"], ["flint", "flint"], ["flint", 3], [None], ["Flint"],
                    ["x" * 17], [""], {"flint": 1}):
            res = self.submit_one(self.run_of(str(uuid.uuid4()), "normal", relics=bad))
            self.assertEqual((res["status"], res.get("reason")), ("rejected", "range"), bad)

    def test_missing_relics_field_is_an_empty_list(self):
        run = self.run_of(str(uuid.uuid4()), "normal")
        self.assertNotIn("relics", run)
        self.assertEqual(self.submit_one(run)["status"], "unranked")      # 표가 없어 no_ticket
        with self.app.db.read() as c:
            self.assertEqual(c.execute("SELECT relics FROM runs").fetchone()[0], "")

    def test_unknown_unowned_overlimit_are_rejected_relic_without_coins(self):    # 8.1의 9
        game_api.grant_relic(self.app, self.p.id, "flint")
        game_api.grant_relic(self.app, self.p.id, "ashwick")
        game_api.grant_relic(self.app, self.p.id, "bonedice")
        for relics in (["nope"], ["lodestone"], ["flint", "lodestone"], ["flint", "ashwick", "bonedice"]):
            res = self.submit_one(self.run_of(str(uuid.uuid4()), "normal", FIVE, relics=relics))
            self.assertEqual((res["status"], res["reason"]), ("rejected", "relic"), relics)
            self.assertNotIn("coins", res)
        with self.app.db.read() as c:
            self.assertEqual(c.execute("SELECT COALESCE(SUM(coins),0) FROM runs").fetchone()[0], 0)
            self.assertEqual(c.execute("SELECT runs FROM records WHERE user_id=?", (self.p.id,)).fetchone()[0], 0)

    def test_guest_run_with_relics_is_rejected(self):
        game_api.grant_relic(self.app, self.p.id, "flint")
        res = self.submit_one(self.run_of(str(uuid.uuid4()), "normal", FIVE, relics=["flint"], guest=True))
        self.assertEqual((res["status"], res["reason"]), ("rejected", "relic"))

    def test_owned_relic_run_is_unranked_relic_and_keeps_ticket(self):     # 8.1의 10
        game_api.grant_relic(self.app, self.p.id, "flint")
        t = self.p.tickets(1)[0]
        self.srv.clock.advance(301)
        res = self.submit_one(make_run(300000, 200, ticket=t["id"], ver=VER, relics=["flint"], cid="eq-run-0001"))
        self.assertEqual((res["status"], res["reason"]), ("unranked", "relic"))
        self.assertGreater(res["coins"], 0)                       # 불씨와 빛은 받는다
        self.assertGreater(res["lux"], 0)
        with self.app.db.read() as c:
            self.assertIsNone(c.execute("SELECT used_at FROM tickets WHERE id=?", (t["id"],)).fetchone()[0])
            self.assertEqual(c.execute("SELECT COUNT(*) FROM best").fetchone()[0], 0)
            rec = c.execute("SELECT best_time_ms, best_kills, runs FROM records WHERE user_id=?", (self.p.id,)).fetchone()
            self.assertEqual(tuple(rec), (300000, 200, 1))
        me = self.p.c.get("/api/me").json
        self.assertEqual(me["meta"]["coins"], res["coins"])
        # 표가 남아 있어 같은 표로 맨몸 판을 올리면 순위에 오른다
        res2 = self.submit_one(make_run(300000, 200, ticket=t["id"], ver=VER, cid="eq-run-0002"))
        self.assertEqual(res2["status"], "ranked")

    def test_grown_run_beats_relic_reason(self):                 # 8.1의 11
        game_api.grant_relic(self.app, self.p.id, "flint")
        res = self.submit_one(self.run_of(str(uuid.uuid4()), "normal", FIVE, relics=["flint"], grow=3))
        self.assertEqual((res["status"], res["reason"]), ("unranked", "grown"))

    def test_run_stores_equipped_ids(self):                      # 8.1의 12
        game_api.grant_relic(self.app, self.p.id, "flint")
        game_api.grant_relic(self.app, self.p.id, "ashwick")
        self.submit_one(self.run_of("store-run-0001", "normal", FIVE, relics=["flint", "ashwick"]))
        self.submit_one(self.run_of("store-run-0002", "normal", FIVE))
        with self.app.db.read() as c:
            rows = {r[0]: r[1] for r in c.execute("SELECT client_run_id, relics FROM runs")}
        self.assertEqual(rows, {"store-run-0001": "flint,ashwick", "store-run-0002": ""})

    def test_too_short_beats_relic_reason(self):
        game_api.grant_relic(self.app, self.p.id, "flint")
        res = self.submit_one(make_run(20000, 10, ver=VER, relics=["flint"]))
        self.assertEqual((res["status"], res["reason"]), ("unranked", "too_short"))

    def test_batch_run_can_equip_relic_won_earlier_in_the_batch(self):    # 8.1의 19
        cid1 = self.find_cid(True)
        expect = game_api.relic_roll(self.app, self.p.id, cid1, 30, 15, self.pool())
        res = self.p.submit_ok(self.run_of(cid1), self.run_of("batch-run-0002", "normal", FIVE, relics=[expect]))
        self.assertEqual(res[0]["relic"], expect)
        self.assertEqual((res[1]["status"], res[1]["reason"]), ("unranked", "relic"))


class DropTest(DropBase):
    def test_fixed_rolls_with_fixed_pepper(self):                # 8.1의 13
        permille = self.app.bounds.relics.drop_permille["hard"]
        drops = []
        for i in range(200):
            got = game_api.relic_roll(self.app, 1, "run-%08d" % i, permille, 15, IDS)
            if got:
                drops.append((i, got))
        self.assertEqual(len(drops), 69)
        self.assertEqual(drops[:5], [(6, "bonedice"), (10, "candlestub"), (13, "dawnfeather"), (14, "candlestub"),
                                     (22, "reedsandal")])
        self.assertEqual(sum(1 for i in range(200) if game_api.relic_roll(self.app, 1, "run-%08d" % i, 50, 5, IDS)), 43)

    def test_roll_is_exact_at_the_edges(self):
        self.assertIsNone(game_api.relic_roll(self.app, 1, "x" * 8, 0, 15, IDS))
        self.assertIsNone(game_api.relic_roll(self.app, 1, "x" * 8, 30, 0, IDS))
        self.assertIsNone(game_api.relic_roll(self.app, 1, "x" * 8, 30, 15, []))
        for i in range(50):                                         # 확률 1000이면 항상 드롭
            self.assertIn(game_api.relic_roll(self.app, 1, "edge-%04d" % i, 1000, 1, IDS), IDS)

    def test_roll_depends_on_user_and_pepper(self):
        a = [game_api.relic_roll(self.app, 1, "run-%08d" % i, 50, 5, IDS) for i in range(100)]
        b = [game_api.relic_roll(self.app, 2, "run-%08d" % i, 50, 5, IDS) for i in range(100)]
        self.assertNotEqual(a, b)
        self.app.pepper = b"another-pepper-0000000000000000"
        c = [game_api.relic_roll(self.app, 1, "run-%08d" % i, 50, 5, IDS) for i in range(100)]
        self.assertNotEqual(a, c)

    def test_hard_run_drops_and_lands_in_ledger(self):
        cid = self.find_cid(True)
        res = self.submit_one(self.run_of(cid))
        self.assertIn(res["relic"], IDS)
        self.assertEqual(self.have(self.p), [res["relic"]])
        self.assertEqual(self.rows(self.p.id), [(res["relic"], "chest", self.run_id(cid))])
        self.assertEqual(res["status"], "unranked")           # 표가 없는 판이라도 드롭은 된다

    def test_drop_response_top_level_relics_has_new_relic(self):
        cid = self.find_cid(True)
        r = self.p.submit(self.run_of(cid))
        got = r.json["results"][0]["relic"]
        self.assertEqual(r.json["relics"], {"have": [got], "dailyLeft": 3})

    def test_miss_gives_nothing(self):
        res = self.submit_one(self.run_of(self.find_cid(False)))
        self.assertNotIn("relic", res)
        self.assertEqual(self.have(self.p), [])

    def test_easy_and_normal_never_drop(self):                    # 8.1의 14
        cid = self.find_cid(True)                                  # 어려움이면 드롭인 굴림
        for diff in ("easy", "normal"):
            res = self.submit_one(self.run_of(cid + diff, diff))
            self.assertNotIn("relic", res, diff)
            self.assertEqual(self.app.bounds.relics.drop_permille.get(diff, 0), 0)
        self.assertEqual(self.count_rows(), 0)

    def test_hell_uses_its_own_probability(self):
        cid = self.find_cid(True, "hell", 15)
        res = self.submit_one(self.run_of(cid, "hell"))
        self.assertIn("relic", res)

    def test_no_chests_no_drop(self):                             # 8.1의 15
        none = dict(time_ms=900000, elites=0, bosses=0)
        cid = self.find_cid(True, "hell", 1)
        self.assertNotIn("relic", self.submit_one(self.run_of(cid, "hell", none)))

    def test_one_chest_is_enough_to_roll(self):
        cid = self.find_cid(True, "hell", 1)
        res = self.submit_one(self.run_of(cid, "hell", dict(time_ms=130000, elites=1, bosses=0)))
        self.assertIn("relic", res)

    def test_old_client_version_has_no_drop(self):
        cid = self.find_cid(True)
        res = self.submit_one(self.run_of(cid, ver="1.5.0"))
        self.assertNotIn("relic", res)
        self.assertEqual(self.count_rows(), 0)

    def test_rejected_run_has_no_drop(self):
        cid = self.find_cid(True)
        res = self.submit_one(self.run_of(cid, kpm=[1] * 15))      # 합이 kills와 달라 shape
        self.assertEqual((res["status"], res["reason"]), ("rejected", "shape"))
        self.assertEqual(self.count_rows(), 0)

    def test_guest_limit_run_has_no_drop(self):
        for n in (20, 20, 10):
            runs = [self.run_of(str(uuid.uuid4()), "easy", dict(time_ms=300000, elites=0, bosses=0), guest=True)
                    for _ in range(n)]
            self.p.submit_ok(*runs)
        cid = self.find_cid(True)
        res = self.submit_one(self.run_of(cid, guest=True))
        self.assertEqual((res["status"], res["reason"]), ("unranked", "guest_limit"))
        self.assertNotIn("relic", res)
        self.assertEqual(self.count_rows(), 0)

    def test_guest_run_drops_and_counts_toward_daily_cap(self):     # 8.1의 21
        got = []
        for k in range(3):
            cid = self.find_cid(True, start=k * 1000)
            res = self.submit_one(self.run_of(cid, guest=True))
            self.assertEqual((res["status"], res["reason"]), ("unranked", "guest"))
            got.append(res.get("relic"))
        self.assertIsNotNone(got[0])
        self.assertIsNotNone(got[1])
        self.assertIsNone(got[2])                                   # 하루 2개 상한

    def test_only_unowned_relics_drop(self):                      # 8.1의 16
        for rid in IDS[:17]:
            game_api.grant_relic(self.app, self.p.id, rid)
        cid = self.find_cid(True, "hell", 15)
        res = self.submit_one(self.run_of(cid, "hell"))
        self.assertEqual(res["relic"], IDS[17])
        self.assertEqual(len(self.have(self.p)), 18)
        # 18개를 다 가졌으면 드롭도 보상도 없다
        for k in range(20):
            res = self.submit_one(self.run_of("full-run-%04d" % k, "hell"))
            self.assertNotIn("relic", res)
        self.assertEqual(self.count_rows(), 18)

    def test_at_most_one_per_run(self):                           # 8.1의 17
        cid = self.find_cid(True, "hell", 15)
        res = self.submit_one(self.run_of(cid, "hell"))
        self.assertIsInstance(res["relic"], str)
        run_id = self.run_id(cid)
        with self.app.db.read() as c:
            self.assertEqual(c.execute("SELECT COUNT(*) FROM relics WHERE run_id=?", (run_id,)).fetchone()[0], 1)

    def test_daily_cap_two_per_24_hours(self):                    # 8.1의 18
        res = []
        for k in range(3):
            res.append(self.submit_one(self.run_of(self.find_cid(True, start=k * 1000))))
        self.assertEqual([("relic" in r) for r in res], [True, True, False])
        self.assertEqual(self.count_rows(src="chest"), 2)
        self.srv.clock.advance(86400 - 100)
        self.assertNotIn("relic", self.submit_one(self.run_of(self.find_cid(True, start=5000))))
        self.srv.clock.advance(200)                                 # 처음 드롭에서 24시간이 지났다
        self.assertIn("relic", self.submit_one(self.run_of(self.find_cid(True, start=6000))))

    def test_admin_grants_do_not_count_toward_the_cap(self):
        game_api.grant_relic(self.app, self.p.id, "flint")
        game_api.grant_relic(self.app, self.p.id, "ashwick")
        res = [self.submit_one(self.run_of(self.find_cid(True, start=k * 1000))) for k in range(3)]
        self.assertEqual([("relic" in r) for r in res], [True, True, False])
        self.assertEqual(self.count_rows(), 4)

    def test_cap_is_per_user(self):
        b = Player(self.srv, "b", "Bravo")
        for k in range(2):
            self.submit_one(self.run_of(self.find_cid(True, start=k * 1000)))
        res = self.submit_one(self.run_of(self.find_cid(True, p=b)), p=b)
        self.assertIn("relic", res)

    def test_duplicate_returns_the_same_relic(self):              # 8.1의 20
        cid = self.find_cid(True)
        run = self.run_of(cid)
        first = self.submit_one(run)
        again = self.submit_one(run)
        self.assertEqual(again["status"], "duplicate")
        self.assertEqual(again["relic"], first["relic"])
        self.assertEqual(self.count_rows(), 1)
        # 드롭이 없던 판의 duplicate에는 relic이 없다
        miss = self.run_of(self.find_cid(False, start=3000))
        self.submit_one(miss)
        self.assertNotIn("relic", self.submit_one(miss))

    def test_duplicate_of_plain_ranked_run_is_unchanged(self):
        t = self.p.tickets(1)[0]
        self.srv.clock.advance(301)
        run = make_run(300000, 200, ticket=t["id"], ver=VER, cid="plain-run-0001")
        self.assertEqual(self.submit_one(run)["status"], "ranked")
        again = self.submit_one(run)
        self.assertEqual((again["status"], again["first"]), ("duplicate", "ranked"))
        self.assertNotIn("relic", again)

    def test_rebuild_keeps_ledger_and_coins(self):                # 8.1의 22
        for k in range(2):
            self.submit_one(self.run_of(self.find_cid(True, start=k * 1000)))
        game_api.grant_relic(self.app, self.p.id, "flint")
        q = ("SELECT * FROM relics ORDER BY relic", "SELECT id, coins, lux FROM runs ORDER BY id")
        with self.app.db.read() as c:
            before = [[tuple(r) for r in c.execute(sql)] for sql in q]
        game_api.rebuild_meta(self.app)
        game_api.rebuild_best(self.app)
        with self.app.db.read() as c:
            after = [[tuple(r) for r in c.execute(sql)] for sql in q]
        self.assertEqual(before, after)
        self.assertEqual(len(before[0]), 3)


# ---------------------------------------------------------------- 오늘의 도전 보상(U5)

class DailyRewardTest(DailyRunBase):
    """조건(ranked, 60초 이상, 그날 첫 판)을 채운 날이 3의 배수가 되는 판에 유물을 준다(8.1의 23~26)."""
    bounds = RELIC_BOUNDS

    def day(self, i):
        self.set_now(T1 + i * 86400)

    def play_day(self, i, **kw):
        self.day(i)
        return self.play(**kw)[0]

    def left(self):
        return self.c.get("/api/me").json["relics"]["dailyLeft"]

    def ledger(self):
        return self.db("SELECT relic, src FROM relics ORDER BY got_at, relic")

    def test_third_and_sixth_day_give_a_relic(self):             # 8.1의 23
        res = [self.play_day(i) for i in range(7)]
        self.assertEqual([("relic" in r) for r in res], [False, False, True, False, False, True, False])
        self.assertEqual([src for _, src in self.ledger()], ["daily", "daily"])
        got = [r["relic"] for r in res if "relic" in r]
        self.assertEqual(len(set(got)), 2)
        self.assertEqual(sorted(r for r, _ in self.ledger()), sorted(got))
        run_ids = {r[0] for r in self.db("SELECT run_id FROM relics")}
        self.assertEqual(len(run_ids), 2)
        self.assertIn(self.db("SELECT id FROM runs WHERE daily='2026-12-03'")[0][0], run_ids)

    def test_days_need_not_be_consecutive(self):
        res = [self.play_day(i) for i in (0, 2, 5)]
        self.assertEqual([("relic" in r) for r in res], [False, False, True])

    def test_second_run_of_the_same_day_gets_none(self):
        self.play_day(0)
        self.play_day(1)
        first = self.play_day(2)
        self.assertIn("relic", first)
        second, _ = self.play()
        self.assertEqual(second["status"], "ranked")
        self.assertNotIn("relic", second)
        self.assertEqual(len(self.ledger()), 1)

    def test_short_run_does_not_count_and_does_not_use_up_the_day(self):
        self.play_day(0)
        self.play_day(1)
        short = self.play_day(2, time_ms=59000, kills=20)
        self.assertEqual(short["status"], "ranked")
        self.assertNotIn("relic", short)
        self.assertEqual(self.left(), 1)                         # 3일째가 아직 채워지지 않았다
        full, _ = self.play(60000, 20)
        self.assertIn("relic", full)

    def test_unranked_run_does_not_count(self):
        self.play_day(0)
        self.play_day(1)
        self.day(2)
        for over in (dict(grow=2), dict(guest=True)):
            res, _ = self.play(300000, 200, **over)
            self.assertEqual(res["status"], "unranked")
            self.assertNotIn("relic", res)
        self.assertEqual(self.left(), 1)
        res, _ = self.play()
        self.assertIn("relic", res)

    def test_run_with_relics_equipped_is_unranked_and_does_not_count(self):
        game_api.grant_relic(self.app, self.p.id, "flint")
        self.play_day(0)
        self.play_day(1)
        self.day(2)
        res, _ = self.play(300000, 200, relics=["flint"])
        self.assertEqual((res["status"], res["reason"]), ("unranked", "relic"))
        self.assertNotIn("relic", res)
        self.assertEqual(self.left(), 1)

    def test_daily_reward_does_not_count_toward_the_chest_cap(self):    # 8.1의 24
        for i in range(3):
            res = self.play_day(i)
        self.assertIn("relic", res)
        with self.app.db.tx() as c:                             # 상자 드롭 상한을 이미 채운 사용자
            for rid in ("flint", "ashwick"):
                c.execute("INSERT INTO relics(user_id, relic, src, got_at) VALUES(?,?,'chest',?)",
                          (self.p.id, rid, int(self.app.now())))
        for i in range(3, 6):
            res = self.play_day(i)
        self.assertIn("relic", res)
        self.assertEqual(len(self.ledger()), 4)
        self.assertEqual(self.db("SELECT COUNT(*) FROM relics WHERE src='daily'"), [(2,)])

    def test_nothing_when_all_relics_are_owned(self):
        for rid in IDS:
            game_api.grant_relic(self.app, self.p.id, rid)
        for i in range(3):
            res = self.play_day(i)
        self.assertNotIn("relic", res)
        self.assertEqual(len(self.ledger()), 18)

    def test_daily_left_cycles_3_2_1_3(self):                    # 8.1의 25
        seen = [self.left()]
        for i in range(4):
            self.play_day(i)
            seen.append(self.left())
        self.assertEqual(seen, [3, 2, 1, 3, 2])

    def test_daily_left_comes_with_runs_response(self):
        self.day(0)
        tid, info = self.ticket()
        self.srv.clock.advance(301)
        r = self.p.submit(self.run_for(tid, info))
        self.assertEqual(r.json["relics"], {"have": [], "dailyLeft": 2})

    def test_second_submission_of_the_same_run_is_a_duplicate_with_the_relic(self):
        self.play_day(0)
        self.play_day(1)
        self.day(2)
        res, run = self.play()
        again = self.p.submit_ok(run)[0]
        self.assertEqual((again["status"], again["relic"]), ("duplicate", res["relic"]))
        self.assertEqual(len(self.ledger()), 1)

    def test_rebuild_meta_keeps_the_ledger(self):
        for i in range(3):
            self.play_day(i)
        before = self.ledger()
        game_api.rebuild_meta(self.app)
        self.assertEqual(self.ledger(), before)

    def test_bonus_coin_is_unchanged_by_the_relic(self):
        res = [self.play_day(i) for i in range(3)]
        self.assertEqual([r["bonus"] for r in res], [60, 60, 60])
        self.assertEqual(res[2]["coins"], 35 + 60)

    def test_off_without_daily_bounds(self):                     # 8.1의 26
        with open(RELIC_BOUNDS, encoding="utf-8") as f:
            d = json.load(f)
        del d["daily"]
        tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(tmp.cleanup)
        path = os.path.join(tmp.name, "bounds.json")
        with open(path, "w", encoding="utf-8") as f:
            json.dump(d, f, ensure_ascii=False)
        self.srv.close()
        self.srv = TestServer(bounds_path=path)
        self.app = self.srv.app
        p = Player(self.srv, "no-daily")
        self.assertEqual(p.c.get("/api/me").json["relics"], {"have": []})
        self.assertNotIn("dailyLeft", p.c.post("/api/runs", {"runs": [make_run(300000, 200)]}).json["relics"])
        self.assertEqual(p.c.get("/api/daily").status, 404)


if __name__ == "__main__":
    unittest.main()
