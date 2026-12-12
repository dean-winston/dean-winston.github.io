#!/bin/sh
set -eu
python3 -I - <<'PY'
import json
from pathlib import Path
from runpy import run_path

out = Path("/logs/verifier")
cases = [
    (99, 100, 200, False),
    (100, 100, 200, True),
    (150, 100, 200, True),
    (199, 100, 200, True),
    (200, 100, 200, False),
    (201, 100, 200, False),
    (7200, 7200, 7201, True),
    (7201, 7200, 7201, False),
]
results = []
try:
    can_claim = run_path("/app/reward.py")["can_claim"]
except Exception as error:
    results.append({"load_error": repr(error), "passed": False})
else:
    for now, start, end, expected in cases:
        row = dict(now=now, start=start, end=end, expected=expected)
        try:
            actual = can_claim(now, start, end)
            row.update(actual=repr(actual), passed=actual is expected)
        except Exception as error:
            row.update(error=repr(error), passed=False)
        results.append(row)

passed = sum(row["passed"] for row in results)
print(f"{passed}/{len(cases)} checks passed")
for row in results:
    if not row["passed"]:
        print(row)
(out / "checks.json").write_text(json.dumps(results, indent=2) + "\n")
(out / "reward.txt").write_text("1\n" if passed == len(cases) else "0\n")
PY
