import io
import json
import tempfile
import unittest
from pathlib import Path
from urllib.parse import urlencode
from wsgiref.util import setup_testing_defaults

from sales_insights.app import DatasetError, create_app, load_sales, products, select_period, summarize


CSV = "date,order_id,product,quantity,unit_price,region\n2026-01-01,A,Tea,2,3.50,North\n2026-01-02,B,Coffee,1,5.00,South\n2026-01-02,C,Tea,1,3.50,North\n"


def request(app, path="/", query="", method="GET"):
    environ = {}
    setup_testing_defaults(environ)
    environ.update({"REQUEST_METHOD": method, "PATH_INFO": path, "QUERY_STRING": query, "wsgi.input": io.BytesIO(b"")})
    captured = {}
    def start_response(status, headers):
        captured["status"] = status
        captured["headers"] = dict(headers)
    body = b"".join(app(environ, start_response))
    return int(captured["status"].split()[0]), captured["headers"], body


class AnalyticsTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.path = Path(self.temp.name) / "sales.csv"
        self.path.write_text(CSV, encoding="utf-8")
        self.rows = load_sales(self.path)

    def tearDown(self):
        self.temp.cleanup()

    def test_aggregates_are_correct_and_rounded(self):
        self.assertEqual(summarize(self.rows)["transactionCount"], 3)
        self.assertEqual(summarize(self.rows)["unitsSold"], 4)
        self.assertEqual(summarize(self.rows)["revenue"], 15.5)
        self.assertEqual(summarize(self.rows)["averageOrderValue"], 5.17)
        self.assertEqual(products(self.rows)[0]["product"], "Tea")

    def test_date_window_is_inclusive_and_validated(self):
        selected = select_period(self.rows, "2026-01-02", "2026-01-02")
        self.assertEqual(len(selected), 2)
        with self.assertRaisesRegex(DatasetError, "YYYY-MM-DD"):
            select_period(self.rows, "yesterday", None)
        with self.assertRaisesRegex(DatasetError, "on or before"):
            select_period(self.rows, "2026-02-01", "2026-01-01")

    def test_dataset_rejects_bad_rows_with_line_number(self):
        self.path.write_text(CSV + "not-a-date,D,Tea,1,3,North\n", encoding="utf-8")
        with self.assertRaisesRegex(DatasetError, "line 5"):
            load_sales(self.path)

    def test_api_filters_and_returns_json(self):
        app = create_app(self.path)
        status, headers, body = request(app, "/api/summary", urlencode({"from": "2026-01-02"}))
        self.assertEqual(status, 200)
        self.assertEqual(headers["Content-Type"], "application/json; charset=utf-8")
        self.assertEqual(json.loads(body)["revenue"], 8.5)

    def test_api_returns_safe_client_error_and_health(self):
        app = create_app(self.path)
        status, _, body = request(app, "/api/summary", "from=not-a-date")
        self.assertEqual(status, 400)
        self.assertEqual(json.loads(body)["error"], "Dates must use YYYY-MM-DD format")
        self.assertEqual(json.loads(request(app, "/healthz")[2])["ok"], True)
        self.assertEqual(request(app, "/not-found")[0], 404)


if __name__ == "__main__":
    unittest.main()
