import io
import json
import tempfile
import unittest
from pathlib import Path
from wsgiref.util import setup_testing_defaults

from uptime_sentinel.app import ConfigError, Monitor, create_app, load_targets


def request(app, path="/", method="GET", body=b"", content_length=None):
    environ = {}
    setup_testing_defaults(environ)
    environ.update({"REQUEST_METHOD": method, "PATH_INFO": path, "QUERY_STRING": "", "wsgi.input": io.BytesIO(body)})
    if content_length is not None:
        environ["CONTENT_LENGTH"] = str(content_length)
    captured = {}
    def start_response(status, headers):
        captured["status"] = status
        captured["headers"] = dict(headers)
    response = b"".join(app(environ, start_response))
    return int(captured["status"].split()[0]), captured["headers"], response


class MonitorTests(unittest.TestCase):
    def setUp(self):
        self.targets = [
            {"name": "Shop", "url": "https://shop.example"},
            {"name": "API", "url": "https://api.example"},
        ]
        self.monitor = Monitor(self.targets, probe=lambda url, timeout: (200, "") if "shop" in url else (503, "HTTP 503"))

    def test_concurrent_cycle_tracks_up_and_down_with_bounded_history(self):
        results = self.monitor.run_checks()
        self.assertEqual([item["status"] for item in results], ["up", "down"])
        self.assertEqual(self.monitor.snapshot()["summary"], {"total": 2, "up": 1, "down": 1})
        self.assertEqual(len(self.monitor.snapshot()["history"]), 2)
        self.assertIn("checkedAt", results[0])

    def test_one_probe_exception_does_not_cancel_other_targets(self):
        def flaky(url, timeout):
            if "shop" in url:
                raise TimeoutError("slow")
            return 204, ""
        monitor = Monitor(self.targets, probe=flaky)
        self.assertEqual([x["status"] for x in monitor.run_checks()], ["down", "up"])
        self.assertEqual(monitor.snapshot()["targets"][0]["error"], "TimeoutError")

    def test_config_rejects_duplicate_names_and_non_http_urls(self):
        with tempfile.TemporaryDirectory() as folder:
            file = Path(folder) / "targets.json"
            file.write_text(json.dumps([{"name": "x", "url": "https://x.test"}, {"name": "x", "url": "https://y.test"}]))
            with self.assertRaisesRegex(ConfigError, "duplicate"):
                load_targets(file)
            file.write_text(json.dumps([{"name": "file", "url": "file:///etc/passwd"}]))
            with self.assertRaisesRegex(ConfigError, "http\(s\)"):
                load_targets(file)

    def test_api_exposes_live_state_and_manual_check(self):
        app = create_app(self.monitor)
        status, headers, body = request(app, "/api/status")
        self.assertEqual(status, 200)
        self.assertEqual(headers["Cache-Control"], "no-store")
        self.assertEqual(json.loads(body)["summary"]["total"], 0)
        status, _, body = request(app, "/api/check-now", method="POST")
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body)["summary"], {"total": 2, "up": 1, "down": 1})

    def test_api_rejects_oversized_manual_trigger_and_serves_dashboard(self):
        app = create_app(self.monitor)
        self.assertEqual(request(app, "/api/check-now", method="POST", content_length=5000)[0], 413)
        status, headers, body = request(app, "/")
        self.assertEqual(status, 200)
        self.assertIn("text/html", headers["Content-Type"])
        self.assertIn(b"Know before users do", body)
        self.assertEqual(request(app, "/missing")[0], 404)
        self.assertEqual(request(app, "/demo/healthy")[0], 200)
        self.assertEqual(request(app, "/demo/degraded")[0], 503)


if __name__ == "__main__":
    unittest.main()
