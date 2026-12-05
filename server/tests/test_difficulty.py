"""난이도(diff) 필드: 없으면 중간과 같고, 허용 4값은 받고, 이상한 값은 거부한다. 순위 판정에는 아직 쓰지 않는다."""
import unittest

import game_api
from test_runs_api import RunsBase
from support_runs import make_run


class DifficultyTest(RunsBase):
    def test_missing_diff_is_ranked_as_before(self):
        run, _ = self.valid_ticket_run()
        self.assertNotIn("diff", run)
        self.assertEqual(self.p.submit_ok(run)[0]["status"], "ranked")

    def test_allowed_diffs_parse_and_rank_for_now(self):
        for d in game_api.DIFFS:
            run, _ = self.valid_ticket_run(diff=d)
            r, why = game_api.parse_run(run)
            self.assertEqual((r["diff"], r["bad"], why), (d, None, None))
            self.assertEqual(self.p.submit_ok(run)[0]["status"], "ranked", d)

    def test_missing_diff_parses_as_normal(self):
        r, _ = game_api.parse_run(make_run())
        self.assertEqual((r["diff"], r["bad"]), ("normal", None))

    def test_bounds_check_still_applies_to_other_diffs(self):
        res = self.p.submit_ok(make_run(300000, 99999999, diff="hell"))[0]      # 처치 수가 kpm 상한을 넘는다
        self.assertEqual(res["status"], "rejected")

    def test_bad_diff_is_rejected(self):
        for bad in ("EASY", "", "extreme", 1, None, True, ["hard"]):
            res = self.p.submit_ok(make_run(time_ms=180000, kills=100, diff=bad))[0]
            self.assertEqual((res["status"], res.get("reason")), ("rejected", "range"), repr(bad))


if __name__ == "__main__":
    unittest.main()
