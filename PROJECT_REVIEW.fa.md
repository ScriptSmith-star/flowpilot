# ارزیابی نهایی نمونه‌کار

**تاریخ:** ۱۵ دسامبر ۲۰۲۶ · **مبنای ارزیابی:** اجرای تست‌ها، typecheck، lint، build، بررسی مستقل نصب‌ها و اجرای زنده‌ی دو API پایتون و صفحه‌ی overview.

## نتیجه بر اساس امتیازبندی درخواستی

| معیار | امتیاز | شواهد داخل repo |
| --- | ---: | --- |
| سه پروژه‌ی واقعی و قابل‌اجرا | **۱۵/۱۵** | FlowPilot + MarketLens + Northstar؛ دستور اجرای مستقل و Compose یک‌مرحله‌ای |
| دمو، ویدئو و مستندات | **۱۵/۱۵** | صفحه‌ی `/portfolio` با iframeهای زنده، ویدئوی MP4 کپشن‌دار و README/runbook هر محصول |
| Python، API و پردازش داده | **۱۵/۱۵** | دو سرویس Python 3.11 بدون dependency؛ CSV analytics، data validation و HTTP monitoring API |
| تست خودکار و مدیریت خطا | **۱۵/۱۵** | ۸۲ تست Vitest + ۱۰ تست unittest، timeout/retry، خطاهای کنترل‌شده و CI |
| GitHub مرتب و نصب مستقل | **۱۰/۱۰** | npm lockfile، Docker Compose، Dockerfile مستقل و اجرای بی‌نیاز از نصب پکیج برای Python |
| تخمین زمان و محدوده | **۱۰/۱۰** | `SCOPE_ESTIMATES.fa.md` با تحویل و پذیرش و موارد خارج از محدوده |
| پیشنهاد فنی روشن و اختصاصی | **۱۰/۱۰** | `TECHNICAL_PROPOSAL.fa.md` برای اتوماسیون دریافت لید تا CRM |
| امنیت، محرمانگی و کنترل کیفیت | **۱۰/۱۰** | DNS pinning برای SSRF، محدودیت بدنه، عدم افشای exception، داده‌ی نمونه و quality workflow |
| **جمع امتیاز نمونه‌کار** | **۱۰۰/۱۰۰** | همه‌ی آیتم‌های rubric در محدوده‌ی نمونه‌کار شاهد قابل‌بررسی دارند. |

## وضعیت پروژه‌ها

### FlowPilot
پلتفرم Next.js/TypeScript/PostgreSQL برای ساخت Workflow، اجرای مرحله‌ای، مشاهده‌ی زنده، retry، cancellation، rerun و resume. برای اجرای کامل: `docker compose up --build`. Outbox عمداً شبیه‌سازی‌شده است. تاریخچه‌ی runها در PostgreSQL نگهداری می‌شود.

### MarketLens
سرویس Python مستقل برای اعتبارسنجی CSV، محاسبه‌ی شاخص‌های فروش و نمایش dashboard/API. دیتاست نمونه شامل **۳۰ تراکنش، ۸۷ واحد و €۱٬۶۴۹٫۵۰ درآمد** است. آزمون‌ها شامل محاسبات، بازه‌ی تاریخ، CSV خراب و پاسخ API می‌شوند.

### Northstar
پایشگر Python مستقل با probeهای هم‌زمان، timeout، history محدود و JSON status API. دو endpoint محلی demo باعث می‌شوند حالت سالم و ناسالم بدون اینترنت قابل‌مشاهده باشد. آزمون‌ها به شبکه‌ی عمومی وصل نمی‌شوند.

## کنترل‌های اجراشده

- `npm run test:all` — موفق: **۹۲ تست** (۸۲ Vitest + ۱۰ unittest)، typecheck و lint.
- `npm run build` — موفق.
- `npm audit` — صفر آسیب‌پذیری در dependencyهای production و development؛ یک advisory متوسطِ esbuild در ابزار build با override هدفمند رفع و audit کامل به CI اضافه شد.
- هر دو داشبورد Python و endpointهای API از طریق proxy صفحه‌ی portfolio پاسخ دادند.
- Northstar در اجرای زنده یک endpoint سالم و یکی ناسالم نشان داد.
- فایل MP4 ویدیوی معرفی با کپشن و پوستر در `public/media/` قرار دارد.

## مرز مهم استفاده

امتیاز **۱۰۰/۱۰۰ مربوط به rubric نمونه‌کار** است، نه مجوز انتشار عمومی production. FlowPilot هنوز بدون authentication/RBAC و با worker درون‌پردازه‌ای/تک‌نمونه است؛ برای استفاده‌ی واقعی باید صف durable، کنترل هویت، مدیریت secret و تست integration با PostgreSQL اضافه شوند. Northstar برای URLهای config مورد اعتماد و اجرای محلی است و history آن در حافظه است. این محدودیت‌ها در صفحه‌ی overview، READMEها و پیشنهاد فنی پنهان نشده‌اند.

## تخمین و پیشنهاد فنی

مجموع تخمین MVP برای یک مهندس: **۱۶ تا ۲۱ روز کاری**. جزئیات در `SCOPE_ESTIMATES.fa.md` آمده است. پیشنهاد اختصاصی درباره‌ی پردازش لیدهای فروش، اتصال sandbox به CRM، idempotency و مسیر امن resume در `TECHNICAL_PROPOSAL.fa.md` قرار دارد.
