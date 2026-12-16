#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
export POSTGRES_PASSWORD="compose-test-db-password"
export BOOTSTRAP_ADMIN_EMAIL="compose-admin@example.test"
export BOOTSTRAP_ADMIN_PASSWORD="compose-test-password-24-characters"
export AUTH_COOKIE_SECURE="false"
AUTH_COOKIE="$(mktemp)"
CSRF_RESPONSE="$(mktemp)"
LOGIN_RESPONSE="$(mktemp)"
cleanup() {
  rm -f "$AUTH_COOKIE" "$CSRF_RESPONSE" "$LOGIN_RESPONSE"
  docker compose down --volumes --remove-orphans || true
}
trap cleanup EXIT

app_curl() {
  curl --resolve "localhost:3000:127.0.0.1" "$@"
}

wait_for() {
  local url="$1"
  local description="$2"
  for _ in $(seq 1 90); do
    if app_curl --fail --silent --show-error "$url" >/dev/null 2>&1; then
      echo "healthy: $description"
      return 0
    fi
    sleep 2
  done
  docker compose ps
  docker compose logs --tail=100
  echo "Timed out waiting for $description ($url)" >&2
  return 1
}

csrf_from_jar() {
  python3 - "$AUTH_COOKIE" <<'PY'
import sys
for line in open(sys.argv[1], encoding="utf-8"):
    if not line.strip() or line.startswith("#"):
        continue
    fields = line.rstrip("\n").split("\t")
    if len(fields) >= 7 and fields[5] in {"flowpilot_csrf", "__Host-flowpilot_csrf"}:
        print(fields[6])
PY
}

assert_seeded_workflows() {
  local count
  count="$(app_curl --fail --silent --cookie "$AUTH_COOKIE" http://localhost:3000/api/workflows | python3 -c 'import json,sys; data=json.load(sys.stdin); print(len(data["workflows"]))')"
  if [[ "$count" -lt 1 ]]; then
    echo "Expected persisted workflows, got $count" >&2
    return 1
  fi
  echo "$count"
}

docker compose up --build --detach
for mapping in "app 3000" "marketlens 8051" "northstar 8052"; do
  read -r service port <<<"$mapping"
  binding="$(docker compose port "$service" "$port")"
  if [[ "$binding" != 127.0.0.1:* ]]; then
    echo "Expected $service:$port to bind only to loopback, got $binding" >&2
    exit 1
  fi
done
wait_for http://localhost:3000/api/health "FlowPilot health endpoint"
wait_for http://localhost:3000/demo/marketlens/healthz "Next.js to MarketLens rewrite"
wait_for http://localhost:3000/demo/northstar/healthz "Next.js to Northstar rewrite"

for protected_path in /api/workflows /api/demo/echo; do
  unauth_status="$(app_curl --silent --output /dev/null --write-out '%{http_code}' "http://localhost:3000$protected_path")"
  if [[ "$unauth_status" != "401" ]]; then
    echo "Expected unauthenticated $protected_path to return 401, got $unauth_status" >&2
    exit 1
  fi
done

csrf_status="$(app_curl --silent --show-error --output "$CSRF_RESPONSE" --write-out '%{http_code}' --cookie-jar "$AUTH_COOKIE" --cookie "$AUTH_COOKIE" -H 'origin: http://localhost:3000' http://localhost:3000/api/auth/csrf)"
if [[ "$csrf_status" != "200" ]]; then
  echo "GET /api/auth/csrf returned HTTP $csrf_status" >&2
  cat "$CSRF_RESPONSE" >&2
  exit 1
fi
pre_auth_csrf="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["csrfToken"])' "$CSRF_RESPONSE")"
login_status="$(app_curl --silent --show-error --output "$LOGIN_RESPONSE" --write-out '%{http_code}' --cookie-jar "$AUTH_COOKIE" --cookie "$AUTH_COOKIE" \
  -H 'content-type: application/json' -H 'origin: http://localhost:3000' -H "x-csrf-token: $pre_auth_csrf" \
  --data "{\"email\":\"$BOOTSTRAP_ADMIN_EMAIL\",\"password\":\"$BOOTSTRAP_ADMIN_PASSWORD\"}" \
  http://localhost:3000/api/auth/login)"
if [[ "$login_status" != "200" ]]; then
  echo "POST /api/auth/login returned HTTP $login_status" >&2
  cat "$LOGIN_RESPONSE" >&2
  exit 1
fi
csrf_token="$(csrf_from_jar)"
if [[ -z "$csrf_token" ]]; then
  echo "Sign-in did not rotate the CSRF cookie" >&2
  exit 1
fi

before_count="$(assert_seeded_workflows)"
# A database restart should preserve persisted workflow data and reconnect the app.
docker compose restart db
wait_for http://localhost:3000/api/health "FlowPilot after PostgreSQL restart"
after_db_count="$(assert_seeded_workflows)"
if [[ "$before_count" != "$after_db_count" ]]; then
  echo "Workflow count changed after database restart: $before_count -> $after_db_count" >&2
  exit 1
fi

workflow_payload='{"name":"Restart recovery fixture","description":"CI only","icon":"workflow","inputs":[],"steps":[{"id":"hold","name":"Long delay","type":"delay","config":{"ms":30000}}],"output":{}}'
workflow_response="$(app_curl --fail --silent --show-error --cookie "$AUTH_COOKIE" -H 'content-type: application/json' -H 'origin: http://localhost:3000' -H "x-csrf-token: $csrf_token" --data "$workflow_payload" http://localhost:3000/api/workflows)"
workflow_id="$(printf '%s' "$workflow_response" | python3 -c 'import json,sys; print(json.load(sys.stdin)["workflow"]["id"])')"
run_response="$(app_curl --fail --silent --show-error --cookie "$AUTH_COOKIE" -H 'content-type: application/json' -H 'origin: http://localhost:3000' -H "x-csrf-token: $csrf_token" --data '{"input":{}}' "http://localhost:3000/api/workflows/$workflow_id/run")"
run_id="$(printf '%s' "$run_response" | python3 -c 'import json,sys; print(json.load(sys.stdin)["runId"])')"
run_status=""
for _ in $(seq 1 80); do
  run_status="$(app_curl --fail --silent --show-error --cookie "$AUTH_COOKIE" "http://localhost:3000/api/runs/$run_id" | python3 -c 'import json,sys; print(json.load(sys.stdin)["run"]["status"])')"
  [[ "$run_status" == "running" ]] && break
  sleep 0.25
done
if [[ "$run_status" != "running" ]]; then
  echo "Expected recovery fixture to be running before app restart, got $run_status" >&2
  exit 1
fi
before_app_count="$(assert_seeded_workflows)"
docker compose restart app
wait_for http://localhost:3000/api/health "FlowPilot after app restart"
after_app_count="$(assert_seeded_workflows)"
if [[ "$before_app_count" != "$after_app_count" ]]; then
  echo "Workflow count changed after app restart: $before_app_count -> $after_app_count" >&2
  exit 1
fi
recovered="$(app_curl --fail --silent --show-error --cookie "$AUTH_COOKIE" "http://localhost:3000/api/runs/$run_id" | python3 -c 'import json,sys; data=json.load(sys.stdin); print(data["run"]["status"], data["run"]["error"])')"
if [[ "$recovered" != "failed Server restarted during execution" ]]; then
  echo "Expected interrupted run recovery, got: $recovered" >&2
  exit 1
fi

echo "Compose smoke test passed; authenticated APIs, migration, Python routing, database persistence, and interrupted-run recovery were verified."
