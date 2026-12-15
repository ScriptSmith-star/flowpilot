# نمای کلی نمونه‌کار مهندسی

این repo سه محصول قابل اجرا دارد: یک اپ فول‌استک orchestration و دو ابزار مستقل Python. هر پروژه README، داده/config نمونه و تست خود را دارد. `npm run test:all` همه‌ی تست‌ها را یک‌جا اجرا می‌کند.

## ۱. FlowPilot — اتوماسیون workflow قابل‌بازیابی

- **Stack:** Next.js 16، TypeScript، PostgreSQL/Drizzle، React.
- **رفتار واقعی:** workflow JSON/form builder، step registry، HTTP امن، JSONata، timeout/retry، cancel، resume، run history و Outbox شبیه‌سازی‌شده.
- **اجرا:** `docker compose up --build` سپس `http://localhost:3000`.
- **تست:** `npm test`; در CI همراه typecheck/lint/build.
- **مرز:** تک‌مستاجری و worker درون‌پردازه‌ای؛ بدون auth و مناسب دمو/محیط قابل‌اعتماد، نه اینترنت عمومی.

## ۲. MarketLens — تحلیل فروش از CSV

- **Stack:** Python 3.11+، فقط standard library.
- **رفتار واقعی:** parsing و validation ردیفی، فیلتر بازه‌ی تاریخ، revenue aggregation و ranking محصول؛ dashboard و JSON API.
- **اجرا:** `cd projects/sales-insights && python3 -m sales_insights.app` سپس `http://localhost:8051`.
- **API:** `GET /healthz`, `/api/summary`, `/api/products`.
- **تست:** `python3 -m unittest discover -s tests -v`.

## ۳. Northstar — پایش سلامت endpointها

- **Stack:** Python 3.11+، فقط standard library.
- **رفتار واقعی:** endpointهای تعریف‌شده در JSON را به‌صورت concurrent و timeoutدار probe می‌کند؛ config نمونه از دو endpoint محلی برای نمایش قطعی وضعیت سالم/ناسالم استفاده می‌کند.
- **اجرا:** `cd projects/uptime-sentinel && python3 -m uptime_sentinel.app` سپس `http://localhost:8052`.
- **API:** `GET /healthz`, `/api/status`; `POST /api/check-now`.
- **تست:** `python3 -m unittest discover -s tests -v` با probe جعلی؛ بدون تماس اینترنتی.
- **مرز:** تاریخچه در حافظه است؛ فقط URLهای config مورد اعتماد را پایش کنید.

## چک‌لیست امتیازدهی

| معیار | وضعیت | شاهد |
| --- | --- | --- |
| سه پروژه‌ی واقعی و قابل اجرا (۱۵) | ✓ | FlowPilot + MarketLens + Northstar |
| دمو، ویدئو و مستندات کامل (۱۵) | ✓ | `/portfolio`، فیلم معرفی و README/runbook هر پروژه |
| Python، API و پردازش داده (۱۵) | ✓ | دو API مستقل Python؛ CSV analytics و endpoint monitoring |
| تست خودکار و مدیریت خطا (۱۵) | ✓ | Vitest، unittest، error policy، timeout/retry و CI |
| GitHub مرتب و نصب مستقل (۱۰) | ✓ | lockfile، Compose و setupهای بی‌وابستگی Python |
| تخمین زمان و محدوده (۱۰) | ✓ | `SCOPE_ESTIMATES.fa.md` |
| پیشنهاد فنی اختصاصی (۱۰) | ✓ | `TECHNICAL_PROPOSAL.fa.md` |
| امنیت، محرمانگی و کنترل کیفیت (۱۰) | ✓ | SSRF pinning، request caps، no secrets، CI و محدودیت‌های روشن |

> تیک‌ها به معنی پوشش قابل‌بررسی در محدوده‌ی نمونه‌کارند، نه گواهی Production عمومی. احراز هویت/authorization و صف durable هنوز خارج از محدوده‌اند.
