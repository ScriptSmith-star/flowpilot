"""A tiny configurable uptime monitor with a local dashboard and JSON API."""
from __future__ import annotations

import argparse
import json
import logging
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from socketserver import ThreadingMixIn
from urllib.parse import urlparse
from wsgiref.simple_server import WSGIServer, make_server

LOG = logging.getLogger("uptime-sentinel")
ROOT = Path(__file__).resolve().parent.parent
DEFAULT_CONFIG = ROOT / "config" / "targets.json"
MAX_BODY = 4096


class ThreadedWSGIServer(ThreadingMixIn, WSGIServer):
    daemon_threads = True


class ConfigError(ValueError):
    pass


def load_targets(path: Path) -> list[dict[str, str]]:
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise ConfigError("Could not read valid target configuration") from error
    if not isinstance(raw, list) or not raw:
        raise ConfigError("Configuration must be a non-empty JSON array")
    targets = []
    names = set()
    for index, item in enumerate(raw):
        if not isinstance(item, dict) or not isinstance(item.get("name"), str) or not isinstance(item.get("url"), str):
            raise ConfigError(f"Target {index + 1} needs string name and url fields")
        name, url = item["name"].strip(), item["url"].strip()
        parsed = urlparse(url)
        if not name or len(name) > 60 or name in names:
            raise ConfigError(f"Target {index + 1} has a missing, duplicate, or overlong name")
        if parsed.scheme not in {"http", "https"} or not parsed.hostname or parsed.username or parsed.password:
            raise ConfigError(f"Target {name!r} must be an http(s) URL without embedded credentials")
        names.add(name)
        targets.append({"name": name, "url": url})
    return targets


def probe_url(url: str, timeout: float = 3.0) -> tuple[int, str]:
    request = urllib.request.Request(url, headers={"User-Agent": "UptimeSentinel/1.0", "Accept": "*/*"}, method="GET")
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            response.read(1024)
            return response.status, ""
    except urllib.error.HTTPError as error:
        return error.code, f"HTTP {error.code}"
    except (urllib.error.URLError, TimeoutError, OSError) as error:
        reason = getattr(error, "reason", error)
        return 0, str(reason)[:160] or "Connection failed"


class Monitor:
    def __init__(self, targets: list[dict[str, str]], timeout: float = 3.0, probe=probe_url):
        if not 0.1 <= timeout <= 30:
            raise ValueError("timeout must be between 0.1 and 30 seconds")
        self.targets = targets
        self.timeout = timeout
        self.probe = probe
        self._results: dict[str, dict] = {}
        self._history: list[dict] = []
        self._lock = threading.Lock()

    def run_checks(self) -> list[dict]:
        def check(target: dict[str, str]) -> dict:
            started = time.monotonic()
            try:
                status_code, error = self.probe(target["url"], self.timeout)
                state = "up" if 200 <= status_code < 400 else "down"
            except Exception as exception:  # Probe failures must not crash other targets.
                status_code, error, state = 0, type(exception).__name__, "down"
            return {
                "name": target["name"],
                "url": target["url"],
                "status": state,
                "statusCode": status_code,
                "responseMs": round((time.monotonic() - started) * 1000, 1),
                "checkedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                "error": error[:160] if error else None,
            }

        with ThreadPoolExecutor(max_workers=min(8, len(self.targets))) as pool:
            checked = list(pool.map(check, self.targets))
        with self._lock:
            for result in checked:
                self._results[result["name"]] = result
            self._history = (checked + self._history)[:100]
        return checked

    def snapshot(self) -> dict:
        with self._lock:
            results = [self._results[target["name"]] for target in self.targets if target["name"] in self._results]
            history = list(self._history)
        return {
            "checkedAt": max((item["checkedAt"] for item in results), default=None),
            "summary": {"total": len(results), "up": sum(item["status"] == "up" for item in results), "down": sum(item["status"] == "down" for item in results)},
            "targets": results,
            "history": history,
        }


PAGE = """<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Northstar · Uptime Sentinel</title><style>
:root{color-scheme:light;--ink:#1b2030;--muted:#737c91;--line:#e5e8f0;--purple:#6656d9;--bg:#f7f7fb}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 ui-sans-serif,system-ui,-apple-system,Segoe UI,sans-serif}main{max-width:980px;margin:auto;padding:40px 22px}.head{display:flex;align-items:center;justify-content:space-between;gap:14px}.brand{font-size:12px;letter-spacing:.15em;text-transform:uppercase;color:var(--purple);font-weight:800}.chip{border:1px solid var(--line);padding:7px 11px;border-radius:99px;font-size:12px;color:var(--muted);background:white}h1{font-size:clamp(32px,5vw,48px);letter-spacing:-.05em;margin:23px 0 4px}.sub{color:var(--muted);margin:0 0 24px}.summary{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px}.stat,.card{background:white;border:1px solid var(--line);border-radius:17px;box-shadow:0 6px 24px #27274208}.stat{padding:14px 18px;min-width:120px}.stat small{color:var(--muted)}.num{font-size:23px;font-weight:750}.toolbar{display:flex;align-items:center;justify-content:space-between;margin:15px 0}.toolbar button{background:var(--purple);color:white;border:0;border-radius:10px;padding:10px 14px;font-weight:700;cursor:pointer}.toolbar button:disabled{opacity:.6}.list{display:grid;gap:10px}.card{padding:17px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px 14px;align-items:center}.name{font-weight:700}.url{font:12px ui-monospace,monospace;color:var(--muted);overflow-wrap:anywhere}.badge{border-radius:99px;padding:5px 10px;font-size:12px;font-weight:750;text-transform:uppercase}.up{background:#e8f6ee;color:#167346}.down{background:#fff0ef;color:#b33d39}.meta{font-size:12px;color:var(--muted);grid-column:1/-1;display:flex;justify-content:space-between;gap:8px}.error{color:#b33d39}.foot{color:var(--muted);font-size:12px;margin-top:20px}@media(max-width:600px){main{padding:25px 15px}.card{grid-template-columns:1fr auto}}
</style></head><body><main><div class="head"><div class="brand">Northstar / reliability project</div><div id="fresh" class="chip">Waiting for first check</div></div><h1>Know before users do.</h1><p class="sub">A local uptime monitor with bounded parallel checks, a compact history, and a clean status API.</p><div class="summary"><div class="stat"><small>Monitored</small><div id="total" class="num">—</div></div><div class="stat"><small>Healthy</small><div id="up" class="num">—</div></div><div class="stat"><small>Needs attention</small><div id="down" class="num">—</div></div></div><div class="toolbar"><strong>Configured endpoints</strong><button id="check">Run checks now</button></div><div id="targets" class="list"></div><p class="foot">Checks run against your trusted local config only. API: <a id="status-link" href="/api/status">status JSON</a> · <a id="health-link" href="/healthz">health</a></p></main><script>
const base=location.pathname.endsWith('/')?location.pathname:location.pathname+'/';document.querySelector('#status-link').href=base+'api/status';document.querySelector('#health-link').href=base+'healthz';const el=s=>document.querySelector(s);async function load(){try{const r=await fetch(base+'api/status',{cache:'no-store'});const d=await r.json();el('#total').textContent=d.summary.total;el('#up').textContent=d.summary.up;el('#down').textContent=d.summary.down;el('#fresh').textContent=d.checkedAt?'Last checked '+new Date(d.checkedAt).toLocaleTimeString():'Waiting for first check';el('#targets').innerHTML=d.targets.map(t=>`<article class="card"><div><div class="name">${safe(t.name)}</div><div class="url">${safe(t.url)}</div></div><span class="badge ${t.status}">${t.status}</span><div class="meta"><span>${t.statusCode||'No response'} · ${t.responseMs} ms</span><span class="${t.error?'error':''}">${safe(t.error||'All good')}</span></div></article>`).join('')||'<p>No check results yet.</p>'}catch(e){el('#fresh').textContent='API unavailable'}}function safe(v){const n=document.createElement('span');n.textContent=v||'';return n.innerHTML}el('#check').onclick=async()=>{const b=el('#check');b.disabled=true;b.textContent='Checking…';try{await fetch(base+'api/check-now',{method:'POST'});await load()}finally{b.disabled=false;b.textContent='Run checks now'}};load();setInterval(load,10000);
</script></body></html>"""


def json_response(start_response, status: str, payload: dict) -> list[bytes]:
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    start_response(status, [("Content-Type", "application/json; charset=utf-8"), ("Content-Length", str(len(body))), ("Cache-Control", "no-store"), ("X-Content-Type-Options", "nosniff")])
    return [body]


def create_app(monitor: Monitor):
    def app(environ, start_response):
        method, path = environ.get("REQUEST_METHOD", "GET"), environ.get("PATH_INFO", "/")
        if method == "GET" and path == "/":
            body = PAGE.encode("utf-8")
            start_response("200 OK", [("Content-Type", "text/html; charset=utf-8"), ("Content-Length", str(len(body))), ("X-Content-Type-Options", "nosniff")])
            return [body]
        if method == "GET" and path == "/healthz":
            return json_response(start_response, "200 OK", {"ok": True, "service": "northstar-sentinel"})
        if method == "GET" and path == "/demo/healthy":
            return json_response(start_response, "200 OK", {"ok": True, "demo": "healthy"})
        if method == "GET" and path == "/demo/degraded":
            return json_response(start_response, "503 Service Unavailable", {"ok": False, "demo": "degraded"})
        if method == "GET" and path == "/api/status":
            return json_response(start_response, "200 OK", monitor.snapshot())
        if method == "POST" and path == "/api/check-now":
            length = environ.get("CONTENT_LENGTH", "0")
            try:
                if length and int(length) > MAX_BODY:
                    return json_response(start_response, "413 Payload Too Large", {"error": "Request body too large"})
            except ValueError:
                return json_response(start_response, "400 Bad Request", {"error": "Invalid content length"})
            results = monitor.run_checks()
            return json_response(start_response, "200 OK", {"checked": len(results), "summary": monitor.snapshot()["summary"]})
        return json_response(start_response, "404 Not Found", {"error": "Not found"})
    return app


def background_checks(monitor: Monitor, interval: int, stop: threading.Event) -> None:
    while not stop.is_set():
        try:
            monitor.run_checks()
        except Exception:
            LOG.exception("Scheduled check cycle failed")
        stop.wait(interval)


def main() -> None:
    parser = argparse.ArgumentParser(description="Run the Northstar local uptime dashboard and API.")
    parser.add_argument("--config", type=Path, default=DEFAULT_CONFIG, help="JSON target file (default: config/targets.json)")
    parser.add_argument("--port", type=int, default=8052)
    parser.add_argument("--host", default="127.0.0.1", help="Bind address (default: loopback only)")
    parser.add_argument("--interval", type=int, default=60, help="Background check cadence in seconds (10-3600)")
    parser.add_argument("--timeout", type=float, default=3.0, help="Per-target timeout in seconds (0.1-30)")
    args = parser.parse_args()
    if not 10 <= args.interval <= 3600:
        parser.error("--interval must be between 10 and 3600 seconds")
    try:
        monitor = Monitor(load_targets(args.config), timeout=args.timeout)
    except (ConfigError, ValueError) as error:
        parser.error(str(error))
    stop = threading.Event()
    thread = threading.Thread(target=background_checks, args=(monitor, args.interval, stop), daemon=True)
    server = make_server(args.host, args.port, create_app(monitor), server_class=ThreadedWSGIServer)
    thread.start()
    LOG.info("Northstar ready at http://127.0.0.1:%s (targets: %s)", args.port, args.config)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        LOG.info("Shutting down")
    finally:
        server.shutdown()
        server.server_close()
        stop.set()
        thread.join(timeout=2)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    main()
