"""tools/check-bot-runs.py: 봇 판 결과를 서버의 check_run에 넣는 도구."""
import json
import os
import subprocess
import sys
import tempfile
import unittest

from support import FIXTURES, SERVER_DIR
from support_runs import make_run

TOOL = os.path.join(os.path.dirname(SERVER_DIR), "tools", "check-bot-runs.py")
BOUNDS = os.path.join(FIXTURES, "bounds-meta-design.json")


class CheckBotRunsTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)

    def tearDown(self):
        self.tmp.cleanup()

    def write(self, name, doc):
        p = os.path.join(self.tmp.name, name)
        with open(p, "w", encoding="utf-8") as f:
            json.dump(doc, f)
        return p

    def run_tool(self, *files):
        r = subprocess.run([sys.executable, TOOL, "--bounds", BOUNDS] + list(files), capture_output=True,
                           text=True, encoding="utf-8", timeout=60)
        return r

    def bot(self, summary, coins=30, lux=60, **over):
        b = {"mode": "1", "seed": 1, "meta": "max", "grow": summary.get("grow", 0), "kpmPeak": 57,
             "coins": coins, "lux": lux, "summary": summary}
        b.update(over)
        return {"ok": True, "bot": b}

    def test_all_good_runs_pass_in_each_shape(self):
        good = make_run(180000, 170, elites=1, grow=70)
        a = self.write("a.json", self.bot(good))
        b = self.write("b.json", {"rows": [{"mode": "1", "seed": 2, "meta": "max", "summary": good,
                                             "coins": 33, "lux": 60}]})      # 알뜰한 손 1.1배도 허용
        c = self.write("c.json", [good, make_run(300000, 520, elites=3, bosses=1)])
        r = self.run_tool(a, b, c)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("총 4판, 실패 0판", r.stdout)
        self.assertIn("meta=max: 2판 중 2판 통과", r.stdout)

    def test_relics_key_in_summary_is_ignored(self):
        """유물 판 요약의 relics는 판 검사에 영향이 없다(DESIGN-160-RELICS.md 4.1)."""
        good = make_run(180000, 170, elites=1, relics=["flint", "ashwick"])
        r = self.run_tool(self.write("r.json", self.bot(good)))
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("총 1판, 실패 0판", r.stdout)

    def test_check_run_failure_exits_1_and_names_the_check(self):
        bad = make_run(300000, 520, elites=3, bosses=1)
        bad["kpm"][0] = 5000
        bad["kills"] = sum(bad["kpm"])
        r = self.run_tool(self.write("bad.json", self.bot(bad, coins=0, lux=0)))
        self.assertEqual(r.returncode, 1)
        self.assertIn("FAIL", r.stdout)
        self.assertIn("check_run:kpm", r.stdout)
        self.assertIn("안내: kpmPeak", r.stdout)

    def test_formula_mismatch_is_reported(self):
        good = make_run(180000, 170, elites=1)
        r = self.run_tool(self.write("m.json", self.bot(good, coins=31)))
        self.assertEqual(r.returncode, 1)
        self.assertIn("coins 불일치", r.stdout)

    def test_missing_summary_is_a_failure_and_empty_input_is_usage_error(self):
        r = self.run_tool(self.write("rows.json", {"rows": [{"mode": "1", "seed": 1, "coins": 1, "lux": 1}]}))
        self.assertEqual(r.returncode, 1)
        self.assertIn("요약 없음", r.stdout)
        r = self.run_tool(self.write("empty.json", {"rows": []}))
        self.assertEqual(r.returncode, 2)
        r = self.run_tool(os.path.join(self.tmp.name, "nope.json"))
        self.assertEqual(r.returncode, 2)


if __name__ == "__main__":
    unittest.main()
