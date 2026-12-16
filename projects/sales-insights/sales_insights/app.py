"""A dependency-free CSV sales analytics API and browser dashboard."""
from __future__ import annotations

import argparse
import csv
import json
import logging
import re
from collections import defaultdict
from datetime import date
from pathlib import Path
from typing import Iterable
from urllib.parse import parse_qs
from wsgiref.simple_server import make_server

LOG = logging.getLogger("sales-insights")
ROOT = Path(__file__).resolve().parent.parent
DEFAULT_CSV = ROOT / "data" / "sales.csv"
REQUIRED = {"date", "order_id", "product", "quantity", "unit_price", "region"}


class DatasetError(ValueError):
    """The source CSV could not be safely interpreted as sales data."""


def load_sales(path: Path) -> list[dict]:
    try:
        with path.open("r", encoding="utf-8-sig", newline="") as stream:
            reader = csv.DictReader(stream)
            columns = {name.strip().lower() for name in (reader.fieldnames or [])}
            if not REQUIRED.issubset(columns):
                missing = ", ".join(sorted(REQUIRED - columns))
                raise DatasetError(f"Missing required columns: {missing}")
            normalized = {name.strip().lower(): name for name in reader.fieldnames or []}
            rows = []
            for line, raw in enumerate(reader, start=2):
                try:
                    date_text = (raw[normalized["date"]] or "").strip()
                    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", date_text):
                        raise ValueError("date must use YYYY-MM-DD format")
                    day = date.fromisoformat(date_text)
                    order_id = (raw[normalized["order_id"]] or "").strip()
                    product = (raw[normalized["product"]] or "").strip()
                    region = (raw[normalized["region"]] or "").strip()
                    quantity = int(raw[normalized["quantity"]])
                    unit_price = float(raw[normalized["unit_price"]])
                    if not order_id or not product or not region or quantity <= 0 or unit_price < 0:
                        raise ValueError("order, product, region and positive quantity are required; price cannot be negative")
                    if not (unit_price < float("inf")):
                        raise ValueError("unit_price must be finite")
                except (TypeError, ValueError) as error:
                    raise DatasetError(f"Invalid data on CSV line {line}: {error}") from error
                rows.append({"date": day.isoformat(), "order_id": order_id, "product": product, "quantity": quantity, "unit_price": round(unit_price, 4), "revenue": round(quantity * unit_price, 2), "region": region})
            return rows
    except OSError as error:
        raise DatasetError(f"Could not read dataset: {error.strerror or 'file error'}") from error


def select_period(rows: Iterable[dict], start: str | None, end: str | None) -> list[dict]:
    try:
        if any(value is not None and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value) for value in (start, end)):
            raise ValueError("invalid date format")
        first = date.fromisoformat(start) if start else None
        last = date.fromisoformat(end) if end else None
    except ValueError as error:
        raise DatasetError("Dates must use YYYY-MM-DD format") from error
    if first and last and first > last:
        raise DatasetError("from must be on or before to")
    return [row for row in rows if (first is None or row["date"] >= first.isoformat()) and (last is None or row["date"] <= last.isoformat())]


def summarize(rows: list[dict]) -> dict:
    daily: dict[str, float] = defaultdict(float)
    for row in rows:
        daily[row["date"]] += row["revenue"]
    revenue = sum(row["revenue"] for row in rows)
    return {
        "transactionCount": len(rows),
        "unitsSold": sum(row["quantity"] for row in rows),
        "revenue": round(revenue, 2),
        "averageOrderValue": round(revenue / len(rows), 2) if rows else 0,
        "dailyRevenue": [{"date": day, "revenue": round(value, 2)} for day, value in sorted(daily.items())],
    }


def products(rows: list[dict]) -> list[dict]:
    grouped: dict[str, dict] = defaultdict(lambda: {"product": "", "units": 0, "revenue": 0.0, "orders": 0})
    for row in rows:
        item = grouped[row["product"]]
        item["product"] = row["product"]
        item["units"] += row["quantity"]
        item["revenue"] += row["revenue"]
        item["orders"] += 1
    return sorted(({**item, "revenue": round(item["revenue"], 2)} for item in grouped.values()), key=lambda item: (-item["revenue"], item["product"].casefold()))


DASHBOARD = """<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MarketLens · Sales Insights</title>
<style>
:root{color-scheme:light;--ink:#17211d;--muted:#718078;--line:#e2eae5;--green:#197b58;--mint:#e9f5ed;--paper:#f7faf7}*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.5 ui-sans-serif,system-ui,-apple-system,Segoe UI,sans-serif}main{max-width:1060px;margin:auto;padding:38px 24px 56px}.top{display:flex;align-items:center;justify-content:space-between;gap:16px}.brand{font-size:13px;letter-spacing:.14em;text-transform:uppercase;color:var(--green);font-weight:800}.live{font-size:12px;color:var(--green);background:var(--mint);padding:6px 10px;border-radius:999px}h1{font-size:clamp(30px,5vw,48px);letter-spacing:-.045em;line-height:1.1;margin:18px 0 8px}.sub{color:var(--muted);margin:0 0 26px}.filters,.panel,.metric{background:white;border:1px solid var(--line);border-radius:18px;box-shadow:0 6px 24px #1b38240a}.filters{padding:14px;display:flex;align-items:end;gap:12px;flex-wrap:wrap}.field{display:grid;gap:5px;color:var(--muted);font-size:12px}input,button{font:inherit}input{border:1px solid var(--line);border-radius:9px;padding:8px 10px;color:var(--ink)}button{border:0;border-radius:10px;padding:10px 15px;background:var(--green);color:white;font-weight:700;cursor:pointer}.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:14px 0}.metric{padding:17px}.metric small{color:var(--muted)}.value{font-size:27px;font-weight:760;letter-spacing:-.04em;margin-top:5px}.lower{display:grid;grid-template-columns:1.15fr .85fr;gap:14px}.panel{padding:19px;min-width:0}.panel h2{font-size:16px;margin:0 0 15px}.bars{height:190px;display:flex;align-items:end;gap:8px;border-bottom:1px solid var(--line);padding:12px 4px 0}.bar{flex:1;min-width:14px;background:linear-gradient(180deg,#3fa77a,#197b58);border-radius:7px 7px 0 0;position:relative}.bar span{position:absolute;bottom:-24px;left:50%;transform:translateX(-50%);font-size:10px;color:var(--muted)}table{width:100%;border-collapse:collapse;font-size:13px}th,td{text-align:left;padding:10px 6px;border-bottom:1px solid var(--line)}th{font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:var(--muted)}td:last-child,th:last-child{text-align:right}.error{color:#a53d31;background:#fff2ef;border-radius:10px;padding:12px;display:none}.foot{font-size:12px;color:var(--muted);margin-top:18px}@media(max-width:760px){main{padding:25px 16px}.grid{grid-template-columns:repeat(2,1fr)}.lower{grid-template-columns:1fr}.filters{align-items:stretch}.field{flex:1}}
</style></head><body><main><div class="top"><div class="brand">MarketLens / independent data project</div><div class="live">● Local API connected</div></div><h1>Sales, in focus.</h1><p class="sub">A small, transparent analytics engine. Upload a CSV by replacing the sample file, then inspect the real aggregation API.</p>
<div id="error" class="error"></div><form class="filters" id="filters"><label class="field">From date<input type="date" name="from"></label><label class="field">To date<input type="date" name="to"></label><button>Refresh analysis</button><span class="foot">Dataset: sales.csv · Sample EUR values</span></form>
<section class="grid"><article class="metric"><small>Gross revenue</small><div id="revenue" class="value">—</div></article><article class="metric"><small>Transactions</small><div id="orders" class="value">—</div></article><article class="metric"><small>Units sold</small><div id="units" class="value">—</div></article><article class="metric"><small>Average order</small><div id="average" class="value">—</div></article></section>
<div class="lower"><section class="panel"><h2>Daily revenue</h2><div id="bars" class="bars"></div><p class="foot">Each bar is calculated directly from the filtered source rows.</p></section><section class="panel"><h2>Product performance</h2><table><thead><tr><th>Product</th><th>Units</th><th>Revenue</th></tr></thead><tbody id="products"></tbody></table></section></div><p class="foot">MarketLens runs locally with Python's standard library. JSON endpoints: <a id="summary-link" href="/api/summary">summary</a> · <a id="products-link" href="/api/products">products</a> · <a id="health-link" href="/healthz">health</a></p></main>
<script>
const base=location.pathname.endsWith('/')?location.pathname:location.pathname+'/';for(const [id,path] of [['summary-link','api/summary'],['products-link','api/products'],['health-link','healthz']])document.querySelector('#'+id).href=base+path;const money=n=>new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR',maximumFractionDigits:2}).format(n);async function refresh(e){if(e)e.preventDefault();const form=new FormData(document.querySelector('#filters'));const query=new URLSearchParams();for(const k of ['from','to'])if(form.get(k))query.set(k,form.get(k));try{const [s,p]=await Promise.all([fetch(base+'api/summary?'+query).then(r=>r.json().then(x=>{if(!r.ok)throw Error(x.error)})),fetch(base+'api/products?'+query).then(r=>r.json())]);document.querySelector('#error').style.display='none';document.querySelector('#revenue').textContent=money(s.revenue);document.querySelector('#orders').textContent=s.transactionCount;document.querySelector('#units').textContent=s.unitsSold;document.querySelector('#average').textContent=money(s.averageOrderValue);const max=Math.max(1,...s.dailyRevenue.map(x=>x.revenue));document.querySelector('#bars').innerHTML=s.dailyRevenue.map(x=>`<div class="bar" title="${x.date}: ${money(x.revenue)}" style="height:${Math.max(5,x.revenue/max*100)}%"><span>${x.date.slice(5)}</span></div>`).join('')||'<span class="foot">No sales in this date range.</span>';document.querySelector('#products').innerHTML=p.map(x=>`<tr><td>${safe(x.product)}</td><td>${x.units}</td><td>${money(x.revenue)}</td></tr>`).join('')||'<tr><td colspan="3">No matching products.</td></tr>'}catch(error){const box=document.querySelector('#error');box.textContent=error.message;box.style.display='block'}}function safe(v){const d=document.createElement('div');d.textContent=v;return d.innerHTML}document.querySelector('#filters').addEventListener('submit',refresh);refresh();
</script></body></html>"""


def json_response(start_response, status: str, payload: dict) -> list[bytes]:
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    start_response(status, [("Content-Type", "application/json; charset=utf-8"), ("Content-Length", str(len(body))), ("Cache-Control", "no-store")])
    return [body]


def create_app(csv_path: Path = DEFAULT_CSV):
    def app(environ, start_response):
        method, path = environ.get("REQUEST_METHOD", "GET"), environ.get("PATH_INFO", "/")
        if method == "GET" and path == "/":
            body = DASHBOARD.encode("utf-8")
            start_response("200 OK", [("Content-Type", "text/html; charset=utf-8"), ("Content-Length", str(len(body))), ("X-Content-Type-Options", "nosniff")])
            return [body]
        if method == "GET" and path == "/healthz":
            return json_response(start_response, "200 OK", {"ok": True, "service": "marketlens"})
        if method == "GET" and path in {"/api/summary", "/api/products"}:
            query = parse_qs(environ.get("QUERY_STRING", ""), strict_parsing=False)
            try:
                rows = select_period(load_sales(csv_path), query.get("from", [None])[0], query.get("to", [None])[0])
                return json_response(start_response, "200 OK", summarize(rows) if path.endswith("summary") else {"products": products(rows)})
            except DatasetError as error:
                return json_response(start_response, "400 Bad Request", {"error": str(error)})
            except Exception:
                LOG.exception("Unexpected analytics request failure")
                return json_response(start_response, "500 Internal Server Error", {"error": "Analytics request failed"})
        return json_response(start_response, "404 Not Found", {"error": "Not found"})
    return app


def main() -> None:
    parser = argparse.ArgumentParser(description="Run the MarketLens local sales insights dashboard and API.")
    parser.add_argument("--csv", type=Path, default=DEFAULT_CSV, help="Source CSV file (default: data/sales.csv)")
    parser.add_argument("--port", type=int, default=8051)
    parser.add_argument("--host", default="127.0.0.1", help="Bind address (default: loopback only)")
    args = parser.parse_args()
    try:
        load_sales(args.csv)
    except DatasetError as error:
        parser.error(str(error))
    LOG.info("MarketLens ready at http://127.0.0.1:%s (CSV: %s)", args.port, args.csv)
    with make_server(args.host, args.port, create_app(args.csv)) as server:
        server.serve_forever()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    main()
