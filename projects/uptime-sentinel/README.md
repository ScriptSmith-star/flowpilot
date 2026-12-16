# Northstar — Uptime Sentinel

An independently runnable, dependency-free uptime monitor. It checks an explicit trusted target list concurrently, records bounded in-memory history, exposes a JSON API, and includes a local dashboard. Requires **Python 3.11+** and the standard library only.

## Run it

```bash
cd projects/uptime-sentinel
python3 -m uptime_sentinel.app --port 8052
```

Open `http://127.0.0.1:8052`. Checks run immediately and then at a 60-second cadence. Configure your own endpoints in `config/targets.json`, or override settings:

```bash
python3 -m uptime_sentinel.app --config /absolute/path/targets.json --port 8052 --interval 30 --timeout 2
```

Interval must be 10–3600 seconds; per-target timeout must be 0.1–30 seconds. The standalone API binds to `127.0.0.1` by default. Docker overrides this with `--host 0.0.0.0` inside the private Compose network, while the published host port remains loopback-only. Checks call URLs from a local trusted config that is not editable through the API; do not publish the demo service publicly without authentication and egress policy.

## API

- `GET /healthz` — liveness.
- `GET /api/status` — current target status, counts, timestamps and the latest 100 results.
- `POST /api/check-now` — trigger an immediate check cycle; returns the updated summary.

A target is healthy for any 2xx or 3xx response. Probe exceptions are isolated per target, truncated before display, and do not stop other checks. The sample config uses the app's local `/demo/healthy` and `/demo/degraded` endpoints, so the dashboard deterministically shows both states without contacting the public internet. The threaded local server lets these self-checks complete without blocking manual triggers.

## Tests

```bash
python3 -m unittest discover -s tests -v
```

Tests use injected probes and never call the public internet.
