#!/usr/bin/env python3
"""봇 판 결과를 서버의 실제 판 검사(server/game_api.py의 check_run)에 넣어 본다. Chrome을 쓰지 않는다.

DESIGN-META.md 6.3, 9.3의 MM6 단계: 성장 max 봇 판이 전부 통과해야 한다.

사용법: python tools/check-bot-runs.py [--bounds server/bounds.json] <결과 JSON>...
입력으로 읽는 모양(파일마다 섞여도 된다):
- 자동 검사 한 판의 결과: {"bot": {"summary": {...}, "coins": 128, "lux": 124, ...}}
- tools/balance.js 결과: {"rows": [{"mode", "seed", "summary", "coins", "lux", ...}]}  (rows에 summary가 있어야 한다)
- 판 요약의 목록, 또는 판 요약 하나(clientRunId가 있는 객체)
- 오늘의 도전 판: 요약에 daily({day, seed, mod})가 있으면 서버와 같이 그 변형자의 kpmMul을 처치 속도 상한에 곱한다.
  자동 검사 결과의 daily(&daily=변형자 id로 연 판)는 요약에 없으므로 검사용 날짜를 붙여 같은 규칙으로 본다.
검사:
- 요약을 parse_run과 check_run에 넣는다. 하나라도 거부되면 실패다(사유는 검사 이름).
- 결과에 coins, lux가 있고 bounds의 meta 영역이 있으면 서버 식의 값과 같은지 본다(알뜰한 손 x1.1도 허용).
- 분당 처치 최댓값(kpmPeak)을 모아 kpmMax의 75%(900)를 넘으면 안내한다(6.3의 3번 조치).
종료 코드: 0 전부 통과, 1 실패가 있음, 2 사용법 오류나 검사할 판이 없음.
"""
import argparse
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "server"))

import game_api  # noqa: E402


def with_daily(summary, daily):
    """자동 검사 결과의 daily 항목을 요약에 붙인다(요약에 이미 있으면 그대로). 날짜는 서버 형식을 맞추는 검사용 값이다."""
    if not isinstance(summary, dict) or "daily" in summary or not isinstance(daily, dict):
        return summary
    seed = daily.get("seed")
    out = dict(summary)
    out["daily"] = {"day": "2026-01-01", "seed": seed if isinstance(seed, int) and seed >= 0 else 1, "mod": daily.get("mod", "")}
    return out


def collect(path):
    """파일 하나에서 (이름, 요약, 결과 항목) 목록을 꺼낸다. 요약이 없는 항목은 요약 자리에 None."""
    with open(path, encoding="utf-8") as f:
        doc = json.load(f)
    base = os.path.basename(path)
    out = []
    if isinstance(doc, dict) and isinstance(doc.get("rows"), list):
        for i, row in enumerate(doc["rows"]):
            if not isinstance(row, dict):
                continue
            label = "%s %s:%s" % (base, row.get("mode", "?"), row.get("seed", i))
            out.append((label, with_daily(row.get("summary"), row.get("daily")), row))
    elif isinstance(doc, dict) and isinstance(doc.get("bot"), dict):
        bot = doc["bot"]
        label = "%s %s:%s" % (base, bot.get("mode", "?"), bot.get("seed", "?"))
        out.append((label, with_daily(bot.get("summary"), doc.get("daily")), bot))
    elif isinstance(doc, list):
        for i, s in enumerate(doc):
            out.append(("%s #%d" % (base, i), s, {}))
    elif isinstance(doc, dict) and "clientRunId" in doc:
        out.append((base, doc, {}))
    return out


def check_one(bounds, summary, item):
    """실패 사유 목록(비어 있으면 통과)과 분당 처치 최댓값을 돌려준다."""
    if not isinstance(summary, dict):
        return ["요약 없음"], 0
    r, why = game_api.parse_run(summary)
    if r is None:
        return ["형식(%s)" % why], 0
    fails = []
    if r["bad"]:
        fails.append("형식(%s)" % r["bad"])
    else:
        name = game_api.check_run(bounds, r)
        if name:
            fails.append("check_run:" + name)
    kpm = summary.get("kpm")
    peak = max(kpm) if isinstance(kpm, list) and kpm and all(game_api.is_int(v) for v in kpm) else 0
    m = bounds.meta
    if m is not None and not fails and "coins" in item and "lux" in item:
        if m.lux_of(r) != item["lux"]:
            fails.append("lux 불일치(서버 %d, 게임 %s)" % (m.lux_of(r), item["lux"]))
        if item["coins"] not in (m.coins_of(r, 100), m.coins_of(r, 110)):
            fails.append("coins 불일치(서버 %d 또는 %d, 게임 %s)" % (m.coins_of(r, 100), m.coins_of(r, 110), item["coins"]))
    return fails, peak


def main(argv=None):
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description="봇 판 결과를 서버 판 검사에 넣어 본다")
    ap.add_argument("files", nargs="+", help="결과 JSON")
    ap.add_argument("--bounds", default=os.path.join(ROOT, "server", "bounds.json"))
    args = ap.parse_args(argv)
    try:
        bounds = game_api.load_bounds(args.bounds)
    except (OSError, ValueError) as e:
        print("bounds를 읽지 못함: %s" % e, file=sys.stderr)
        return 2
    items = []
    for p in args.files:
        try:
            items.extend(collect(p))
        except (OSError, ValueError) as e:
            print("읽지 못함 %s: %s" % (p, e), file=sys.stderr)
            return 2
    if not items:
        print("검사할 판이 없다", file=sys.stderr)
        return 2
    failed = 0
    peak_all = 0
    by_meta = {}
    for label, summary, item in items:
        fails, peak = check_one(bounds, summary, item)
        peak_all = max(peak_all, peak)
        key = str(item.get("meta", "?"))
        stat = by_meta.setdefault(key, [0, 0, 0])
        stat[0] += 1
        stat[1] += 0 if fails else 1
        stat[2] = max(stat[2], peak)
        print("%s  %s  kpmPeak=%d  grow=%s" % ("FAIL" if fails else "ok  ", label, peak,
                                               summary.get("grow", 0) if isinstance(summary, dict) else "?"
                                               ) + ("  " + ", ".join(fails) if fails else ""))
        failed += 1 if fails else 0
    for key in sorted(by_meta):
        n, ok, peak = by_meta[key]
        print("meta=%s: %d판 중 %d판 통과, kpmPeak 최댓값 %d" % (key, n, ok, peak))
    cap = max(bounds.kpm_max)
    if peak_all > cap * 3 // 4:
        print("안내: kpmPeak 최댓값 %d가 kpmMax(%d)의 75%%를 넘는다. DESIGN-META.md 6.3의 3번 조치로 "
              "kpmMax를 ceil(최댓값 x 1.3 / 100) x 100 = %d 이상으로 올릴지 정한다." % (
                  peak_all, cap, -(-peak_all * 13 // 1000) * 100))
    print("총 %d판, 실패 %d판" % (len(items), failed))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
