"""S1(DESIGN-META.md 10장): 성장 요소 서버. SCHEMA_V4 이전, 판 지급, grown과 guest 처리,
GET /api/me의 meta, PUT /api/me/meta, 요청 제한, rebuild-meta, meta 없는 bounds.json.

테스트는 자기 고정본(fixtures/bounds-meta-design.json)을 쓴다. 실제 server/bounds.json은 읽지 않고,
불씨와 빛의 식만 fixtures/meta-cases.json(Node 시험과 같은 파일)으로 실제 파일과 대조한다."""
import json
import os
import sqlite3
import subprocess
import sys
import tempfile
import unittest

from support import FIXTURES, SERVER_DIR, TestServer
from support_runs import Player, make_run
import game_api

META_BOUNDS = os.path.join(FIXTURES, "bounds-meta-design.json")
OFF_BOUNDS = os.path.join(FIXTURES, "bounds-design.json")
CLI = os.path.join(SERVER_DIR, "game_api.py")


def load_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


CASES = load_json(os.path.join(FIXTURES, "meta-cases.json"))

R3 = dict(time_ms=180000, kills=170, elites=1)            # 불씨 30, 빛 60
R5 = dict(time_ms=300000, kills=520, elites=3, bosses=1)  # 불씨 92, 빛 100


def summary_of(c):
    s = c["summary"]
    return {"time_ms": s["timeMs"], "kills": s["kills"], "elites": s["elites"], "bosses": s["bosses"],
            "won": s["won"], "full_dawn": s["fullDawn"]}


class MetaBase(unittest.TestCase):
    bounds = META_BOUNDS

    def setUp(self):
        self.srv = TestServer(bounds_path=self.bounds)
        self.p = Player(self.srv, "grower")
        self.c = self.p.c

    def tearDown(self):
        self.srv.close()

    def db(self, sql, args=()):
        with self.srv.app.db.read() as c:
            return [tuple(r) for r in c.execute(sql, args).fetchall()]

    def set_meta(self, uid=None, **cols):
        sets = ", ".join("%s=?" % k for k in cols)
        with self.srv.app.db.tx() as c:
            c.execute("UPDATE meta SET %s WHERE user_id=?" % sets, list(cols.values()) + [uid or self.p.id])

    def meta(self):
        return self.c.get("/api/me").json["meta"]

    def put(self, body, client=None):
        return (client or self.c).put("/api/me/meta", body)

    def submit(self, *runs):
        return self.p.submit_ok(*runs)

    def bounds_file(self, **meta_over):
        """고정본의 meta 값을 일부 바꾼 임시 bounds.json 경로."""
        d = load_json(META_BOUNDS)
        d["meta"].update(meta_over)
        tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(tmp.cleanup)
        path = os.path.join(tmp.name, "bounds.json")
        with open(path, "w", encoding="utf-8") as f:
            json.dump(d, f, ensure_ascii=False)
        return path


# ---------------------------------------------------------------- 이전


def build_v3_db(path):
    """user_version 3까지만 올린 옛 DB 파일과 사용자 2명, 판 3개."""
    conn = sqlite3.connect(path, isolation_level=None)
    for i, sql in enumerate(game_api.MIGRATIONS[:3]):
        conn.executescript("BEGIN;\n" + sql + "\nPRAGMA user_version=%d;\nCOMMIT;" % (i + 1))
    for uid, name in ((1, "alpha"), (2, "bravo")):
        conn.execute("INSERT INTO users(id, sub_hash, nickname, nickname_key, created_at, last_seen_at)"
                     " VALUES(?,?,?,?,100,100)", (uid, "h" + name, name, name))
        conn.execute("INSERT INTO records(user_id, best_time_ms, best_kills, best_level, wins, runs, full_dawns,"
                     " updated_at) VALUES(?,?,?,?,?,?,?,100)", (uid, 123000 * uid, 50 * uid, 7, 0, 2, 0))
    for i, (uid, ms) in enumerate(((1, 100000), (1, 200000), (2, 300000))):
        conn.execute(
            "INSERT INTO runs(id, user_id, client_run_id, ver, time_ms, kills, level, won, full_dawn, elites,"
            " bosses, detail, status, reason, submitted_at) VALUES(?,?,?,?,?,?,?,0,0,0,0,'{}','ranked',NULL,100)",
            (i + 1, uid, "run-%08d" % i, "1.1.0", ms, ms // 1000, 5))
    return conn


class MigrationTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.path = os.path.join(self.tmp.name, "game.db")

    def tearDown(self):
        self.tmp.cleanup()

    def test_v3_copy_upgrades_to_latest_keeping_data(self):
        build_v3_db(self.path).close()
        db = game_api.Db(self.path)
        try:
            self.assertEqual(db.version, len(game_api.MIGRATIONS))
            c = db.conn
            self.assertEqual([r[0] for r in c.execute("SELECT user_id FROM meta ORDER BY user_id")], [1, 2])
            m = c.execute("SELECT * FROM meta WHERE user_id=1").fetchone()
            self.assertEqual((m["coins"], m["coins_total"], m["xp"], m["up"], m["tree"], m["tree_rev"],
                              m["guest_runs"]), (0, 0, 0, "{}", "[]", 0, 0))
            rows = c.execute("SELECT id, user_id, time_ms, ver, status, grow, coins, lux FROM runs ORDER BY id").fetchall()
            self.assertEqual([tuple(r) for r in rows], [
                (1, 1, 100000, "1.1.0", "ranked", 0, 0, 0), (2, 1, 200000, "1.1.0", "ranked", 0, 0, 0),
                (3, 2, 300000, "1.1.0", "ranked", 0, 0, 0)])
            rec = c.execute("SELECT best_time_ms, best_kills, runs FROM records ORDER BY user_id").fetchall()
            self.assertEqual([tuple(r) for r in rec], [(123000, 50, 2), (246000, 100, 2)])
        finally:
            db.close()

    def test_safety_copy_is_removed_after_successful_upgrade(self):
        build_v3_db(self.path).close()
        db = game_api.Db(self.path)
        try:
            self.assertEqual(db.version, len(game_api.MIGRATIONS))
        finally:
            db.close()
        self.assertFalse(os.path.exists(self.path + ".v3.bak"))

    def test_failed_upgrade_keeps_a_safety_copy_at_the_old_version(self):
        conn = build_v3_db(self.path)
        conn.execute("CREATE TABLE meta(x)")          # V4의 CREATE TABLE meta가 실패하게 만든다
        conn.close()
        with self.assertRaises(sqlite3.OperationalError):
            game_api.Db(self.path)
        bak = self.path + ".v3.bak"
        self.assertTrue(os.path.exists(bak))
        old = sqlite3.connect(bak)
        try:
            self.assertEqual(old.execute("PRAGMA user_version").fetchone()[0], 3)
            self.assertEqual(old.execute("SELECT COUNT(*) FROM runs").fetchone()[0], 3)
            self.assertNotIn("grow", [r[1] for r in old.execute("PRAGMA table_info(runs)")])
        finally:
            old.close()

    def test_second_open_changes_nothing(self):
        build_v3_db(self.path).close()
        game_api.Db(self.path).close()
        db = game_api.Db(self.path)
        try:
            self.assertEqual(db.version, len(game_api.MIGRATIONS))
            self.assertEqual(db.conn.execute("SELECT COUNT(*) FROM meta").fetchone()[0], 2)
        finally:
            db.close()

    def test_failed_upgrade_rolls_back_and_keeps_old_data(self):
        conn = build_v3_db(self.path)
        conn.execute("CREATE TABLE meta(x)")          # V4의 CREATE TABLE meta가 실패하게 만든다
        conn.close()
        with self.assertRaises(sqlite3.OperationalError):
            game_api.Db(self.path)
        conn = sqlite3.connect(self.path)
        try:
            self.assertEqual(conn.execute("PRAGMA user_version").fetchone()[0], 3)
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM runs").fetchone()[0], 3)
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM users").fetchone()[0], 2)
            cols = [r[1] for r in conn.execute("PRAGMA table_info(runs)")]
            self.assertNotIn("grow", cols)
        finally:
            conn.close()

    def test_fresh_db_reaches_latest_without_backup(self):
        db = game_api.Db(self.path)
        try:
            self.assertEqual(db.version, len(game_api.MIGRATIONS))
        finally:
            db.close()
        self.assertFalse(os.path.exists(self.path + ".v0.bak"))


# ---------------------------------------------------------------- 공식과 고정 사례


class FormulaTest(unittest.TestCase):
    def test_fixture_cases_on_real_bounds_json(self):
        """실제 server/bounds.json의 meta 영역이 Node 시험과 같은 고정 사례를 낸다."""
        m = game_api.load_bounds(os.path.join(SERVER_DIR, "bounds.json")).meta
        self.assertIsNotNone(m)
        for c in CASES["earn"]:
            s = summary_of(c)
            self.assertEqual(m.coins_of(s, int(round(c["mul"] * 100))), c["coins"], c["name"])
            self.assertEqual(m.lux_of(s), c["lux"], c["name"])
        for c in CASES["levels"]:
            self.assertEqual(m.level_of(c["xp"]), c["level"], "xp %d" % c["xp"])

    def test_fixture_bounds_meta_gives_same_numbers(self):
        m = game_api.load_bounds(META_BOUNDS).meta
        for c in CASES["earn"]:
            s = summary_of(c)
            self.assertEqual(m.coins_of(s, int(round(c["mul"] * 100))), c["coins"], c["name"])
            self.assertEqual(m.lux_of(s), c["lux"], c["name"])
        self.assertEqual(m.xp_to_level(30), 9280)
        self.assertEqual(sum(sum(v) for v in m.up.values()), 10000)
        self.assertEqual(len(m.tree), 30)

    def test_broken_meta_area_is_rejected(self):
        d = load_json(META_BOUNDS)
        d["meta"]["tree"]["a2"] = "zz"                   # 없는 앞 칸
        with self.assertRaises(ValueError):
            game_api.Bounds(d)
        d = load_json(META_BOUNDS)
        del d["meta"]["earn"]
        with self.assertRaises(ValueError):
            game_api.Bounds(d)

    def test_meta_area_missing_means_feature_off(self):
        self.assertIsNone(game_api.load_bounds(OFF_BOUNDS).meta)


# ---------------------------------------------------------------- 판 지급


class PayoutTest(MetaBase):
    def test_new_user_me_has_empty_meta(self):
        self.assertEqual(self.meta(), {"coins": 0, "coinsTotal": 0, "xp": 0, "up": {}, "tree": [],
                                       "treeRev": 0, "guestLeft": 50})
        self.assertEqual(self.db("SELECT COUNT(*) FROM meta WHERE user_id=?", (self.p.id,)), [(1,)])

    def test_payout_equals_fixture_cases_through_the_api(self):
        """검사를 통과하는 고정 사례는 서버를 거쳐도 같은 불씨와 빛을 준다. 통과하지 못하는 사례는 지급이 없다."""
        matched = 0
        for c in CASES["earn"]:
            s = c["summary"]
            if c["mul"] != 1 or s["timeMs"] <= 0:
                continue
            res = self.submit(make_run(s["timeMs"], s["kills"], elites=s["elites"], bosses=s["bosses"],
                                       won=s["won"], full_dawn=s["fullDawn"]))[0]
            if res["status"] == "rejected":
                self.assertNotIn("coins", res, c["name"])
                continue
            matched += 1
            self.assertEqual((res["coins"], res["lux"]), (c["coins"], c["lux"]), c["name"])
        self.assertGreaterEqual(matched, 3)
        m = self.meta()
        self.assertEqual(m["coinsTotal"], m["coins"])
        self.assertEqual(self.db("SELECT SUM(coins), SUM(lux) FROM runs WHERE user_id=?", (self.p.id,)),
                         [(m["coins"], m["xp"])])

    def test_response_carries_server_meta_and_run_columns(self):
        r = self.p.submit(make_run(**R3))
        self.assertEqual(r.status, 200)
        res = r.json["results"][0]
        self.assertEqual((res["coins"], res["lux"]), (30, 60))
        self.assertEqual(r.json["meta"]["coins"], 30)
        self.assertEqual(r.json["meta"]["xp"], 60)
        self.assertEqual(self.db("SELECT coins, lux, grow FROM runs"), [(30, 60, 0)])

    def test_grown_run_is_unranked_and_does_not_touch_board_or_ticket(self):
        t = self.p.tickets(1)[0]
        self.srv.clock.advance(400)
        run = make_run(300000, 300, ticket=t["id"], grow=3)
        res = self.submit(run)[0]
        self.assertEqual((res["status"], res["reason"]), ("unranked", "grown"))
        self.assertEqual(self.db("SELECT COUNT(*) FROM best"), [(0,)])
        self.assertEqual(self.db("SELECT used_at FROM tickets WHERE id=?", (t["id"],)), [(None,)])
        self.assertEqual(self.db("SELECT status, reason, grow FROM runs"), [("unranked", "grown", 3)])
        # 개인 기록과 불씨는 그대로 준다
        me = self.c.get("/api/me").json
        self.assertEqual(me["records"]["runs"], 1)
        self.assertEqual(me["records"]["bestKills"], 300)
        self.assertGreater(res["coins"], 0)
        # 표는 다음 맨몸 판에 쓸 수 있다
        res2 = self.submit(make_run(300000, 300, ticket=t["id"]))[0]
        self.assertEqual(res2["status"], "ranked")

    def test_run_without_grow_is_ranked_as_before(self):
        t = self.p.tickets(1)[0]
        self.srv.clock.advance(400)
        run = make_run(300000, 300, ticket=t["id"])
        self.assertNotIn("grow", run)
        res = self.submit(run)[0]
        self.assertEqual(res["status"], "ranked")
        self.assertNotIn("reason", res)
        self.assertEqual(self.db("SELECT COUNT(*) FROM best"), [(2,)])

    def test_grow_zero_is_ranked(self):
        t = self.p.tickets(1)[0]
        self.srv.clock.advance(400)
        res = self.submit(make_run(300000, 300, ticket=t["id"], grow=0))[0]
        self.assertEqual(res["status"], "ranked")

    def test_invalid_grow_is_rejected(self):
        for bad in (-1, 71, 1.5, "1", True, None, [1]):
            res = self.submit(make_run(**R3, grow=bad))[0]
            self.assertEqual((res["status"], res.get("reason")), ("rejected", "range"), repr(bad))
            self.assertNotIn("coins", res)
        self.assertEqual(self.meta()["coins"], 0)
        res = self.submit(make_run(**R3, grow=70))[0]
        self.assertEqual((res["status"], res["reason"]), ("unranked", "grown"))

    def test_rejected_run_pays_nothing(self):
        res = self.submit(make_run(300000, 99999999))[0]          # 처치 수가 kpm 상한을 넘는다
        self.assertEqual(res["status"], "rejected")
        self.assertNotIn("coins", res)
        self.assertEqual(self.meta()["coins"], 0)
        self.assertEqual(self.meta()["xp"], 0)

    def test_duplicate_pays_once(self):
        run = make_run(**R3)
        first = self.submit(run)[0]
        again = self.submit(run)[0]
        self.assertEqual(again["status"], "duplicate")
        self.assertNotIn("coins", again)
        self.assertEqual(first["coins"], 30)
        m = self.meta()
        self.assertEqual((m["coins"], m["coinsTotal"], m["xp"]), (30, 30, 60))
        # 내용을 바꿔 다시 보내도 처음 것만 센다
        self.submit(dict(run, kills=171, kpm=[57, 57, 57]))
        self.assertEqual(self.meta()["coins"], 30)

    def test_old_version_does_not_pay_below_meta_min_version(self):
        res = self.submit(make_run(**R3, ver="0.0.9"))[0]
        self.assertEqual((res["status"], res["reason"]), ("unranked", "old_version"))
        self.assertNotIn("coins", res)
        self.assertEqual(self.meta()["coins"], 0)
        # 같은 판이 meta.minVersion 이상이면 지급한다
        res = self.submit(make_run(**R3, ver="0.1.0"))[0]
        self.assertEqual(res["coins"], 30)

    def test_too_short_run_still_pays(self):
        res = self.submit(make_run(time_ms=29999, kills=79))[0]
        self.assertEqual((res["status"], res["reason"]), ("unranked", "too_short"))
        self.assertEqual((res["coins"], res["lux"]), (3, 9))

    def test_lucky_hand_multiplier_uses_server_tree_at_submit(self):
        self.set_meta(xp=100)
        r = self.put({"tree": ["c1", "c2"], "treeRev": 10})
        self.assertEqual(r.json["meta"]["tree"], ["c1", "c2"])
        res = self.submit(make_run(**R3, grow=2))[0]
        self.assertEqual(res["coins"], 33)                        # 30 x 1.1 = 33
        self.assertEqual(res["lux"], 60)

    def test_bare_run_ignores_lucky_hand_multiplier(self):
        """맨몸 도전 판(grow == 0)은 알뜰한 손이 있어도 배율 1이다(클라 js/meta.js coinMul과 같다)."""
        self.set_meta(xp=100)
        self.put({"tree": ["c1", "c2"], "treeRev": 10})
        for bare in (make_run(**R3), make_run(**R3, grow=0)):
            self.assertEqual(self.submit(bare)[0]["coins"], 30)
        self.assertEqual(self.submit(make_run(**R3, grow=1))[0]["coins"], 33)

    def test_daily_cap_clips_and_resets_after_24_hours(self):
        self.srv.close()
        self.srv = TestServer(bounds_path=self.bounds_file(dailyCoinCap=100))
        self.p = Player(self.srv, "capper")
        self.c = self.p.c
        runs = [make_run(**R3) for _ in range(5)]
        res = self.submit(*runs)
        self.assertEqual([r["coins"] for r in res], [30, 30, 30, 10, 0])
        self.assertEqual([r["lux"] for r in res], [60] * 5)       # 빛은 상한이 없다
        self.assertEqual(self.meta()["coins"], 100)
        self.assertEqual(self.db("SELECT coins FROM runs ORDER BY id"), [(30,), (30,), (30,), (10,), (0,)])
        self.srv.clock.advance(86400 + 5)
        self.assertEqual(self.submit(make_run(**R3))[0]["coins"], 30)
        self.assertEqual(self.meta()["coins"], 130)

    def test_response_without_runs_does_not_pay_or_change(self):
        before = self.meta()
        self.assertEqual(self.p.submit().status, 400)
        self.assertEqual(self.meta(), before)


# ---------------------------------------------------------------- 게스트 판


class GuestTest(MetaBase):
    def guest_runs(self, n, **over):
        return [make_run(**R3, guest=True, **over) for _ in range(n)]

    def test_guest_run_pays_but_does_not_raise_records_or_board(self):
        t = self.p.tickets(1)[0]
        res = self.submit(make_run(300000, 300, ticket=t["id"], guest=True))[0]
        self.assertEqual((res["status"], res["reason"]), ("unranked", "guest"))
        self.assertGreater(res["coins"], 0)
        me = self.c.get("/api/me").json
        self.assertEqual(me["records"], {"bestTimeMs": 0, "bestKills": 0, "bestLevel": 0, "wins": 0,
                                         "runs": 0, "fullDawns": 0})
        self.assertEqual(self.db("SELECT COUNT(*) FROM best"), [(0,)])
        self.assertEqual(self.db("SELECT used_at FROM tickets WHERE id=?", (t["id"],)), [(None,)])
        self.assertEqual(me["meta"]["guestLeft"], 49)
        self.assertEqual(me["meta"]["coins"], res["coins"])

    def test_guest_runs_stop_at_fifty(self):
        results = []
        for _ in range(3):
            results += self.submit(*self.guest_runs(20))
        self.assertEqual(len(results), 60)
        paid = [r for r in results if r["reason"] == "guest"]
        limited = [r for r in results if r["reason"] == "guest_limit"]
        self.assertEqual((len(paid), len(limited)), (50, 10))
        self.assertTrue(all(r["status"] == "unranked" for r in results))
        self.assertTrue(all(r["coins"] == 30 for r in paid))
        self.assertTrue(all("coins" not in r for r in limited))
        m = self.meta()
        self.assertEqual((m["coins"], m["xp"], m["guestLeft"]), (1500, 3000, 0))
        self.assertEqual(self.c.get("/api/me").json["records"]["runs"], 0)
        # 50판을 채운 뒤 보낸 판을 다시 보내도 같은 결과(멱등)
        again = self.submit(*self.guest_runs(1))[0]
        self.assertEqual(again["reason"], "guest_limit")

    def test_guest_limit_run_is_stored_once_and_duplicates_do_not_count(self):
        runs = self.guest_runs(50)
        self.submit(*runs[:20])
        self.submit(*runs[20:40])
        self.submit(*runs[40:])
        self.assertEqual(self.meta()["guestLeft"], 0)
        res = self.submit(runs[0])[0]
        self.assertEqual((res["status"], res["first"]), ("duplicate", "unranked"))
        self.assertEqual(self.meta()["guestLeft"], 0)

    def test_guest_run_below_meta_min_version_does_not_use_a_slot(self):
        res = self.submit(make_run(**R3, guest=True, ver="0.0.9"))[0]
        self.assertEqual((res["status"], res["reason"]), ("unranked", "guest"))
        self.assertNotIn("coins", res)
        self.assertEqual(self.meta()["guestLeft"], 50)
        self.assertEqual(self.db("SELECT guest_runs FROM meta"), [(0,)])
        res = self.submit(make_run(**R3, guest=True, ver="0.1.0"))[0]
        self.assertEqual(res["coins"], 30)
        self.assertEqual(self.meta()["guestLeft"], 49)
        game_api.rebuild_meta(self.srv.app)                 # 다시 계산해도 같은 칸 수
        self.assertEqual(self.db("SELECT guest_runs FROM meta"), [(1,)])

    def test_rejected_guest_run_does_not_use_a_slot(self):
        res = self.submit(make_run(300000, 99999999, guest=True))[0]
        self.assertEqual(res["status"], "rejected")
        self.assertEqual(self.meta()["guestLeft"], 50)

    def test_guest_runs_are_outside_the_daily_cap(self):
        self.srv.close()
        self.srv = TestServer(bounds_path=self.bounds_file(dailyCoinCap=40))
        self.p = Player(self.srv, "guestcap")
        self.c = self.p.c
        res = self.submit(*self.guest_runs(3))
        self.assertEqual([r["coins"] for r in res], [30, 30, 30])           # 상한 40을 넘어도 전부 준다
        res = self.submit(make_run(**R3), make_run(**R3))                   # 게스트 판은 합에 들어가지 않는다
        self.assertEqual([r["coins"] for r in res], [30, 10])
        self.assertEqual(self.meta()["coins"], 130)

    def test_guest_flag_must_be_literal_true(self):
        res = self.submit(make_run(**R3, guest="true"), make_run(**R3, guest=1))
        for r in res:
            self.assertNotEqual(r.get("reason"), "guest")
        self.assertEqual(self.c.get("/api/me").json["records"]["runs"], 2)


# ---------------------------------------------------------------- PUT /api/me/meta


class PutMetaTest(MetaBase):
    def test_not_enough_coins_buys_what_it_can_in_server_order(self):
        self.set_meta(coins=100, coins_total=100)
        r = self.put({"up": {"hp": 3, "might": 1, "oil": 1}})
        self.assertEqual(r.status, 200, r.body)
        m = r.json["meta"]
        # hp 1단계 50, 2단계 110은 모자라 멈춤, might 80은 모자람, oil 20은 삼
        self.assertEqual(m["up"], {"hp": 1, "oil": 1})
        self.assertEqual(m["coins"], 30)
        self.assertEqual(m["coinsTotal"], 100)

    def test_server_ignores_any_client_currency(self):
        self.set_meta(coins=10, coins_total=10)
        r = self.put({"up": {"hp": 1}, "coins": 99999, "xp": 99999, "coinsTotal": 99999})
        self.assertEqual(r.json["meta"]["coins"], 10)
        self.assertEqual(r.json["meta"]["up"], {})
        self.assertEqual(r.json["meta"]["xp"], 0)

    def test_repeating_the_same_request_gives_the_same_result(self):
        self.set_meta(coins=500, coins_total=500, xp=100)
        body = {"up": {"hp": 2, "speed": 1}, "tree": ["a1", "a2"], "treeRev": 7}
        first = self.put(body).json
        for _ in range(3):
            self.assertEqual(self.put(body).json, first)
        self.assertEqual(first["meta"]["coins"], 500 - 50 - 110 - 50)
        self.assertEqual(self.meta(), first["meta"])

    def test_repeat_after_partial_purchase_is_stable(self):
        self.set_meta(coins=100, coins_total=100)
        body = {"up": {"hp": 3, "might": 1, "oil": 1}}
        first = self.put(body).json
        self.assertEqual(self.put(body).json, first)

    def test_merge_takes_the_larger_level_and_ignores_downgrades(self):
        self.set_meta(coins=300, coins_total=300, up=json.dumps({"hp": 3}))
        r = self.put({"up": {"hp": 1, "might": 2}})
        self.assertEqual(r.json["meta"]["up"], {"hp": 3, "might": 2})
        self.assertEqual(r.json["meta"]["coins"], 300 - 80 - 170)
        r = self.put({"up": {"hp": 0, "might": 0}})
        self.assertEqual(r.json["meta"]["up"], {"hp": 3, "might": 2})
        self.assertEqual(r.json["meta"]["coins"], 50)

    def test_unknown_ids_and_out_of_range_levels(self):
        self.set_meta(coins=20000, coins_total=20000)
        r = self.put({"up": {"hp": 99, "ghost": 3, "might": -2}})
        m = r.json["meta"]
        self.assertEqual(m["up"], {"hp": 5})                    # 99는 5단계로 줄고 모르는 id, 음수는 무시
        self.assertEqual(m["coins"], 20000 - 1200)

    def test_all_upgrades_cost_10000(self):
        self.set_meta(coins=10000, coins_total=10000)
        r = self.put({"up": {k: 5 for k in ("hp", "might", "cool", "speed", "area", "regen", "magnet", "oil")}})
        self.assertEqual(r.json["meta"]["coins"], 0)
        self.assertEqual(sum(r.json["meta"]["up"].values()), 40)

    def test_buying_after_earning_through_runs(self):
        self.submit(make_run(**R5))                              # 불씨 92
        r = self.put({"up": {"hp": 1, "oil": 2}})       # 50 + 20을 사고 나면 22가 남아 oil 2단계(60)는 못 산다
        self.assertEqual(r.json["meta"]["up"], {"hp": 1, "oil": 1})
        self.assertEqual(r.json["meta"]["coins"], 92 - 50 - 20)

    def test_tree_rules(self):
        self.set_meta(xp=100)                                    # 밝기 3, 깃털 3개
        m = self.put({"tree": ["a2", "a1"], "treeRev": 5}).json["meta"]
        self.assertEqual((m["tree"], m["treeRev"]), (["a1", "a2"], 5))
        # 깃털보다 많음: 재주만 서버 값을 유지하고 rev도 그대로
        m = self.put({"tree": ["a1", "a2", "a3", "a4"], "treeRev": 6}).json["meta"]
        self.assertEqual((m["tree"], m["treeRev"]), (["a1", "a2"], 5))
        # 앞 칸 없음, 모르는 id, 중복
        for bad in (["a2"], ["zz"], ["a1", "a1"], ["a1", "c2"]):
            m = self.put({"tree": bad, "treeRev": 7}).json["meta"]
            self.assertEqual((m["tree"], m["treeRev"]), (["a1", "a2"], 5), repr(bad))
        # 같거나 낮은 rev는 무시
        for rev in (5, 4, 0):
            m = self.put({"tree": ["b1"], "treeRev": rev}).json["meta"]
            self.assertEqual((m["tree"], m["treeRev"]), (["a1", "a2"], 5), rev)
        # 더 큰 rev의 정상 요청은 바뀜(모두 되돌리기 포함)
        m = self.put({"tree": ["b1", "c1", "o1"], "treeRev": 8}).json["meta"]
        self.assertEqual((m["tree"], m["treeRev"]), (["b1", "c1", "o1"], 8))
        m = self.put({"tree": [], "treeRev": 9}).json["meta"]
        self.assertEqual((m["tree"], m["treeRev"]), ([], 9))

    def test_tree_request_without_tree_keeps_tree(self):
        self.set_meta(xp=100)
        self.put({"tree": ["a1"], "treeRev": 3})
        m = self.put({"up": {}}).json["meta"]
        self.assertEqual((m["tree"], m["treeRev"]), (["a1"], 3))

    def test_bad_bodies(self):
        cases = [
            {"up": [1]}, {"up": {"hp": "3"}}, {"up": {"hp": 1.5}}, {"up": {"hp": True}},
            {"tree": "a1", "treeRev": 1}, {"tree": ["a1"]}, {"tree": ["a1"], "treeRev": "1"},
            {"tree": [1], "treeRev": 1}, {"tree": ["a1"], "treeRev": -1}, {"tree": ["a1"], "treeRev": 2 ** 60},
            {"tree": ["a%d" % i for i in range(70)], "treeRev": 1},
            {"up": {"k%d" % i: 1 for i in range(70)}},
        ]
        for body in cases:
            r = self.put(body)
            self.assertEqual((r.status, r.json), (400, {"error": "bad_request"}), repr(body)[:60])
        r = self.c.request("PUT", "/api/me/meta", raw_body=b"{nope", ctype="application/json")
        self.assertEqual(r.status, 400)
        self.assertEqual(self.meta()["up"], {})

    def test_empty_body_just_reads_state(self):
        r = self.put({})
        self.assertEqual(r.status, 200)
        self.assertEqual(r.json["meta"], self.meta())

    def test_auth_origin_and_content_type(self):
        anon = self.srv.client()
        self.assertEqual(anon.put("/api/me/meta", {"up": {}}).status, 401)
        self.assertEqual(self.c.put("/api/me/meta", {"up": {}}, origin="https://evil.example").status, 403)
        self.assertEqual(self.c.put("/api/me/meta", {"up": {}}, origin=False).status, 403)
        r = self.c.request("PUT", "/api/me/meta", raw_body=b'{"up":{}}', ctype="text/plain")
        self.assertEqual(r.status, 400)
        self.assertEqual(self.c.get("/api/me/meta").status, 405)

    def test_rate_limit_20_per_minute(self):
        self.srv.clock.freeze()
        codes = [self.put({}).status for _ in range(21)]
        self.assertEqual(codes[:20], [200] * 20)
        self.assertEqual(codes[20], 429)
        r = self.put({})
        self.assertEqual(r.json, {"error": "rate_limited"})
        self.assertIsNotNone(r.header("retry-after"))
        # 다른 사용자는 영향이 없다
        other = Player(self.srv, "other")
        self.assertEqual(other.c.put("/api/me/meta", {}).status, 200)

    def test_invalid_body_does_not_use_up_rate_limit(self):
        self.srv.clock.freeze()
        for _ in range(30):
            self.assertEqual(self.put({"up": [1]}).status, 400)
        self.assertEqual(self.put({}).status, 200)

    def test_meta_row_is_created_for_users_without_one(self):
        with self.srv.app.db.tx() as c:
            c.execute("DELETE FROM meta")
        self.assertEqual(self.meta()["coins"], 0)                 # 행이 없어도 GET은 빈 상태
        self.assertEqual(self.put({}).status, 200)
        self.assertEqual(self.db("SELECT COUNT(*) FROM meta"), [(1,)])

    def test_damaged_stored_values_are_cleaned(self):
        self.set_meta(coins=100, coins_total=100, up='{"hp":99,"ghost":2,"might":"x"}',
                      tree='["a2","a1","zz","a1"]')
        m = self.meta()
        self.assertEqual(m["up"], {"hp": 5})
        self.assertEqual(m["tree"], ["a1", "a2"])
        self.set_meta(up="not json", tree="{}")
        m = self.meta()
        self.assertEqual((m["up"], m["tree"]), ({}, []))

    def test_banned_user_is_refused_and_delete_cascades(self):
        game_api.set_user_banned(self.srv.app, self.p.id, True)
        self.assertEqual(self.put({}).status, 403)
        game_api.set_user_banned(self.srv.app, self.p.id, False)
        self.assertEqual(self.c.delete("/api/me", {"confirm": "DELETE"}).status, 200)
        self.assertEqual(self.db("SELECT COUNT(*) FROM meta"), [(0,)])


# ---------------------------------------------------------------- rebuild-meta


class RebuildMetaTest(MetaBase):
    def state(self):
        return {"meta": self.db("SELECT * FROM meta ORDER BY user_id"),
                "runs": self.db("SELECT id, coins, lux FROM runs ORDER BY id")}

    def play_mixed(self):
        """지급, 게스트, 구버전, 거부, 성장 판이 섞인 이력과 강화 구매."""
        self.submit(make_run(**R3), make_run(**R5))
        self.submit(make_run(**R3, guest=True), make_run(**R3, ver="0.0.9"), make_run(300000, 99999999))
        self.submit(make_run(**R3, grow=2))
        self.put({"up": {"hp": 2, "oil": 1}})

    def test_rebuild_matches_live_state(self):
        self.play_mixed()
        live = self.state()
        self.assertEqual(game_api.rebuild_meta(self.srv.app), 1)
        self.assertEqual(self.state(), live)

    def test_rebuild_twice_gives_the_same_result_after_tampering(self):
        self.play_mixed()
        live = self.state()
        with self.srv.app.db.tx() as c:
            c.execute("UPDATE meta SET coins=999, coins_total=5, xp=7, guest_runs=9")
            c.execute("UPDATE runs SET coins=0, lux=0")
        game_api.rebuild_meta(self.srv.app)
        once = self.state()
        game_api.rebuild_meta(self.srv.app)
        twice = self.state()
        self.assertEqual(once, twice)
        self.assertEqual(once, live)

    def test_rebuild_pays_retroactively_for_old_runs_and_subtracts_purchases(self):
        """V4 이전만 거친 DB: 판의 coins, lux가 0이고 meta가 비어 있다. rebuild-meta가 소급 지급한다."""
        self.submit(make_run(**R3), make_run(**R5))
        with self.srv.app.db.tx() as c:
            c.execute("UPDATE runs SET coins=0, lux=0")
            c.execute("UPDATE meta SET coins=0, coins_total=0, xp=0, up='{\"hp\":2}'")
        game_api.rebuild_meta(self.srv.app)
        m = self.meta()
        self.assertEqual((m["coinsTotal"], m["xp"]), (30 + 92, 60 + 100))
        self.assertEqual(m["coins"], 0)                       # 산 강화 160이 총량 122보다 커서 0
        self.assertEqual(m["up"], {"hp": 2})

    def test_rebuild_coins_is_total_minus_spent(self):
        self.submit(make_run(**R5), make_run(**R5))
        self.put({"up": {"hp": 1, "oil": 1}})
        game_api.rebuild_meta(self.srv.app)
        self.assertEqual(self.meta()["coins"], 184 - 70)

    def test_rebuild_uses_current_lucky_hand_and_daily_cap(self):
        self.srv.close()
        self.srv = TestServer(bounds_path=self.bounds_file(dailyCoinCap=100))
        self.p = Player(self.srv, "rebuilder")
        self.c = self.p.c
        self.submit(*[make_run(**R3, grow=2) for _ in range(5)])
        live = self.state()
        game_api.rebuild_meta(self.srv.app)
        self.assertEqual(self.state(), live)
        self.assertEqual(self.meta()["coins"], 100)
        self.set_meta(xp=100)
        self.put({"tree": ["c1", "c2"], "treeRev": 1})
        game_api.rebuild_meta(self.srv.app)                 # 배율 110%: 33, 33, 33, 1, 0 (상한 100)
        self.assertEqual(self.db("SELECT coins FROM runs ORDER BY id"), [(33,), (33,), (33,), (1,), (0,)])
        self.assertEqual(self.meta()["coinsTotal"], 100)

    def test_rebuild_bare_runs_use_multiplier_one(self):
        self.set_meta(xp=100)
        self.put({"tree": ["c1", "c2"], "treeRev": 1})
        self.submit(make_run(**R3), make_run(**R3, grow=2))
        game_api.rebuild_meta(self.srv.app)                 # set_meta로 넣은 xp는 판에서 다시 계산되므로 판만 비교한다
        self.assertEqual(self.db("SELECT coins FROM runs ORDER BY id"), [(30,), (33,)])
        self.assertEqual(self.meta()["coinsTotal"], 63)

    def test_rebuild_single_user_leaves_others_alone(self):
        other = Player(self.srv, "other")
        self.submit(make_run(**R3))
        other.submit_ok(make_run(**R3))
        with self.srv.app.db.tx() as c:
            c.execute("UPDATE meta SET coins=0, coins_total=0, xp=0")
        game_api.rebuild_meta(self.srv.app, other.id)
        rows = dict((r[0], r[1:]) for r in self.db("SELECT user_id, coins, xp FROM meta"))
        self.assertEqual(rows[other.id], (30, 60))
        self.assertEqual(rows[self.p.id], (0, 0))
        with self.assertRaises(KeyError):
            game_api.rebuild_meta(self.srv.app, 9999)

    def test_rebuild_creates_missing_meta_rows_and_floors_coins_at_zero(self):
        with self.srv.app.db.tx() as c:
            c.execute("DELETE FROM meta")
        game_api.rebuild_meta(self.srv.app)
        self.assertEqual(self.db("SELECT COUNT(*) FROM meta"), [(1,)])
        self.set_meta(up='{"hp":5}')
        game_api.rebuild_meta(self.srv.app)
        self.assertEqual(self.meta()["coins"], 0)

    def test_rebuild_keeps_up_tree_and_rev(self):
        self.set_meta(coins=500, coins_total=500, xp=100)
        self.put({"up": {"hp": 1}, "tree": ["a1"], "treeRev": 4})
        before = self.db("SELECT up, tree, tree_rev, updated_at FROM meta")
        game_api.rebuild_meta(self.srv.app)
        self.assertEqual(self.db("SELECT up, tree, tree_rev, updated_at FROM meta"), before)

    def test_cli_runs_twice_with_same_result(self):
        self.play_mixed()
        live = self.state()
        with self.srv.app.db.tx() as c:
            c.execute("UPDATE meta SET coins=1, coins_total=1, xp=1")
            c.execute("UPDATE runs SET coins=0, lux=0")
        env = dict(os.environ, DATA=self.srv.cfg.data, BOUNDS=META_BOUNDS)
        env.pop("GOOGLE_CLIENT_ID", None)
        outs = []
        for _ in range(2):
            r = subprocess.run([sys.executable, CLI, "rebuild-meta"], capture_output=True, text=True,
                               encoding="utf-8", env=env, timeout=60)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertIn("사용자 1명", r.stdout)
            outs.append(self.state())
        self.assertEqual(outs[0], outs[1])
        self.assertEqual(outs[0], live)
        r = subprocess.run([sys.executable, CLI, "rebuild-meta", "abc"], capture_output=True, text=True,
                           encoding="utf-8", env=env, timeout=60)
        self.assertNotEqual(r.returncode, 0)

    def test_cli_refuses_when_meta_is_off(self):
        env = dict(os.environ, DATA=self.srv.cfg.data, BOUNDS=OFF_BOUNDS)
        env.pop("GOOGLE_CLIENT_ID", None)
        r = subprocess.run([sys.executable, CLI, "rebuild-meta"], capture_output=True, text=True,
                           encoding="utf-8", env=env, timeout=60)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("meta", r.stderr)


# ---------------------------------------------------------------- meta 없는 bounds.json


class MetaOffTest(MetaBase):
    bounds = OFF_BOUNDS

    def test_me_has_no_meta_and_put_is_not_found(self):
        me = self.c.get("/api/me").json
        self.assertNotIn("meta", me)
        r = self.put({"up": {"hp": 1}})
        self.assertEqual((r.status, r.json), (404, {"error": "not_found"}))

    def test_runs_pay_nothing_and_response_has_no_meta(self):
        r = self.p.submit(make_run(**R3))
        self.assertEqual(r.status, 200)
        self.assertNotIn("meta", r.json)
        self.assertNotIn("coins", r.json["results"][0])
        self.assertNotIn("lux", r.json["results"][0])
        self.assertEqual(self.db("SELECT coins, lux FROM runs"), [(0, 0)])
        self.assertEqual(self.db("SELECT coins, xp FROM meta"), [(0, 0)])

    def test_grown_and_guest_policy_still_applies(self):
        """성장 보상은 꺼져도 순위표 보호(grown)와 게스트 판의 개인 기록 제외는 유지한다."""
        t = self.p.tickets(1)[0]
        self.srv.clock.advance(400)
        res = self.submit(make_run(300000, 300, ticket=t["id"], grow=1))[0]
        self.assertEqual((res["status"], res["reason"]), ("unranked", "grown"))
        res = self.submit(make_run(**R3, guest=True))[0]
        self.assertEqual((res["status"], res["reason"]), ("unranked", "guest"))
        self.assertNotIn("coins", res)
        self.assertEqual(self.c.get("/api/me").json["records"]["runs"], 1)

    def test_rebuild_meta_refuses(self):
        with self.assertRaises(ValueError):
            game_api.rebuild_meta(self.srv.app)


if __name__ == "__main__":
    unittest.main()
