#!/bin/sh
set -eu
cat > /app/reward.py <<'PY'
def can_claim(now: int, start: int, end: int) -> bool:
    return start <= now < end
PY
