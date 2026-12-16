# MarketLens — local sales analytics

A self-contained Python CSV analytics product: data validation, date-window filtering, revenue aggregation, product ranking, JSON API, and a responsive browser dashboard. Uses **Python 3.11+ standard library only**.

## Run it

```bash
cd projects/sales-insights
python3 -m sales_insights.app --port 8051
```

Open `http://127.0.0.1:8051`. To analyze your own file:

```bash
python3 -m sales_insights.app --csv /absolute/path/to/sales.csv --port 8051
```

The required CSV columns are `date,order_id,product,quantity,unit_price,region`; dates must be `YYYY-MM-DD`, quantities positive integers, and prices non-negative. The standalone server binds to `127.0.0.1` by default. Docker overrides this with `--host 0.0.0.0` inside its private Compose network, while the published host port remains loopback-only. Do not publish the development server with private data.

## API

- `GET /healthz` — liveness response.
- `GET /api/summary?from=2026-11-01&to=2026-11-15` — transaction count, units, revenue, average order value, and daily totals. Both dates are optional and inclusive.
- `GET /api/products?from=...&to=...` — product units, transaction count, and revenue ranked by revenue.

Invalid input returns a concise JSON 400; unexpected errors are logged server-side and return a generic 500. No row-level customer data or external services are used.

## Tests

```bash
python3 -m unittest discover -s tests -v
```

The test suite checks parsing, validation, inclusive date filters, aggregation math, API response shape, and error behavior. No installation step or API key is needed.
