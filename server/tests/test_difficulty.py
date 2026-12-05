"""난이도(diff) 필드: 없으면 중간과 같고, 허용 4값은 받고, 이상한 값은 거부한다. 중간이 아니면 순위에 오르지 않는다(1.3.2)."""
import unittest

import game_api
from test_runs_api import RunsBase
from support_runs import make_run


class DifficultyTest(RunsBase):
    def test_missing_diff_is_ranked_as_before(self):
        run, _ = self.valid_ticket_run()
        self.assertNotIn("diff", run)
        self.assertEqual(self.p.submit_ok(run)[0]["status"], "ranked")

    def test_allowed_diffs_parse(self):
        for d in game_api.DIFFS:
            r, why = game_api.parse_run(make_run(diff=d))
            self.assertEqual((r["diff"], r["bad"], why), (d, None, None))

    def test_normal_diff_is_ranked(self):
        run, _ = self.valid_ticket_run(diff="normal")
        self.assertEqual(self.p.submit_ok(run)[0]["status"], "ranked")

    def test_other_diffs_are_unranked_and_keep_ticket(self):
        for d in ("easy", "hard", "hell"):
            run, tid = self.valid_ticket_run(diff=d)
            res = self.p.submit_ok(run)[0]
            self.assertEqual((res["status"], res["reason"]), ("unranked", "difficulty"), d)
            self.assertEqual(self.db("SELECT used_at FROM tickets WHERE id=?", (tid,)), [(None,)])
        self.assertEqual(self.db("SELECT COUNT(*) FROM best"), [(0,)])
        self.assertEqual(self.records()["runs"], 3)      # 개인 기록(판 수)은 올라간다

    def test_missing_diff_parses_as_normal(self):
        r, _ = game_api.parse_run(make_run())
        self.assertEqual((r["diff"], r["bad"]), ("normal", None))

    def test_bounds_check_still_applies_to_other_diffs(self):
        res = self.p.submit_ok(make_run(300000, 99999999, diff="hell"))[0]      # 처치 수가 kpm 상한을 넘는다
        self.assertEqual(res["status"], "rejected")

    def test_easy_uses_its_own_kpm_cap(self):
        """커밋된 bounds.json: 쉬움만 kpmMaxByDiff 상한을 쓰고 나머지는 kpmMax를 쓴다."""
        import json, os
        path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "bounds.json")
        with open(path, encoding="utf-8") as f:
            b = game_api.Bounds(json.load(f))
        for d in ("normal", "hard", "hell"):
            self.assertEqual(b.kpm_for(d), b.kpm_max)
        self.assertTrue(all(e > n for e, n in zip(b.kpm_for("easy"), b.kpm_max)))
        r = {"diff": "easy"}
        self.assertIs(b.kpm_for(r.get("diff", "normal")), b.kpm_by_diff["easy"])

    def test_bad_diff_is_rejected(self):
        for bad in ("EASY", "", "extreme", 1, None, True, ["hard"]):
            res = self.p.submit_ok(make_run(time_ms=180000, kills=100, diff=bad))[0]
            self.assertEqual((res["status"], res.get("reason")), ("rejected", "range"), repr(bad))


if __name__ == "__main__":
    unittest.main()
