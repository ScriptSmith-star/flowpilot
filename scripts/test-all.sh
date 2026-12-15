#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
npm test
npm run typecheck
npm run lint
for project in projects/sales-insights projects/uptime-sentinel; do
  echo "== $project =="
  (cd "$project" && python3 -m unittest discover -s tests -v && python3 -m compileall -q .)
done
