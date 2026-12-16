# نمای کلی نمونه‌کار مهندسی

این مخزن شامل سه پروژه‌ی قابل اجراست: FlowPilot و دو ابزار مستقل Python به نام‌های MarketLens و Northstar. درون **یک محصول FlowPilot** سه Workflow نمایشی seed شده‌اند (پردازش لید، گزارش روزانه‌ی ارز و دمو‌ی API مقاوم)؛ این‌ها سه محصول جداگانه نیستند. این مستند وضعیت قابل مشاهده‌ی repo را گزارش می‌کند و ادعای آمادگی Production ندارد.

## ۱. FlowPilot — دمو‌ی اتوماسیون workflow

- **Stack:** Next.js 16، TypeScript، PostgreSQL/Drizzle؛ نسخه‌ی Node هدف 24 در `.nvmrc`، CI و Dockerfile.
- **قابلیت‌های موجود:** workflow JSON و form builder، اجرای stepها، HTTP، JSONata، timeout/retry، cancel، resume، run history و Outbox نمایشی.
- **اجرای محلی:** ابتدا `.env.example` را به `.env` کپی و credentials bootstrap را تنظیم کنید؛ سپس `docker compose up --build`. آدرس‌های منتشرشده روی loopback میزبان‌اند.
- **شواهد تست فعلی:** ۹۳ تست Vitest و ۱۰ unittest پایتون، typecheck و lint موفق؛ `npm run build` نیز موفق شده است. این sandbox روی Node 22.22.3 است، درحالی‌که نسخه‌ی هدف Node 24 است.
- **محدودیت‌های امنیتی:** login/session، نقش پایه‌ی admin/user، ایجاد workspace و عضو، کنترل CSRF و tenant scoping در مسیرهای workflow/run/outbox/dashboard پیاده‌سازی شده‌اند. تست‌های DB و Compose در sandbox بدون Docker اجرا نشده‌اند و cross-tenant integration باید از CI تأیید شود. JSONata در Worker دارای deadline/resource limits است، نه sandbox سیستم‌عامل. Secret Manager وجود ندارد و Outbox پیام واقعی ارسال نمی‌کند؛ اجرای workload غیرقابل‌اعتماد نیازمند بازبینی امنیتی و کنترل عملیاتی است.
- **Compose/CI:** پورت‌های منتشرشده به `127.0.0.1` محدود شده‌اند. CI اکنون build و smoke test Compose شامل healthcheck، مسیردهی Next.js به دو سرویس Python و بقای داده پس از restart دیتابیس و اپ را تعریف می‌کند؛ اجرای این gate روی CI پس از تغییرات هنوز باید تأیید شود.

## ۲. MarketLens — تحلیل فروش از CSV

- **Stack:** Python 3.11+، فقط standard library.
- **رفتار:** parsing و validation ردیفی، فیلتر بازه‌ی تاریخ، revenue aggregation و ranking محصول؛ dashboard و JSON API.
- **تست اخیر:** ۵ unittest؛ در آخرین `npm run test:all` محلی موفق.
- **مرز:** سرویس نمونه/محلی؛ احراز هویت یا سخت‌سازی برای انتشار عمومی در این پروژه ارزیابی نشده است.

## ۳. Northstar — پایش سلامت endpointها

- **Stack:** Python 3.11+، فقط standard library.
- **رفتار:** probe هم‌زمان و timeoutدار برای endpointهای config، به‌همراه dashboard و JSON API. نمونه‌ها برای اجرای محلی‌اند.
- **تست اخیر:** ۵ unittest؛ در آخرین `npm run test:all` محلی موفق.
- **مرز:** history در حافظه است؛ فقط URLهای config مورد اعتماد را پایش کنید. این ابزار جایگزین سرویس پایش Production نیست.

## معیارهای مبتنی بر شواهد و کارهای باقیمانده

| حوزه | وضعیت قابل اثبات در repo | موردی که هنوز اثبات/پیاده‌سازی نشده |
| --- | --- | --- |
| تست‌های واحد | آخرین اجرای محلی: ۹۳ Vitest + ۱۰ unittest موفق؛ typecheck/lint هم پاس | نتیجه‌ی CI روی Node 24 و integration DB |
| نوع‌سنجی و lint | `npm run typecheck` و `npm run lint` در `test:all` موفق | — |
| نسخه‌ی Node | نسخه‌ی هدف 24 در `.nvmrc`، CI و Dockerfile تنظیم شده | اجرای محلی build روی Node 24؛ sandbox فعلی Node 22 دارد |
| ساخت و استقرار Compose | smoke test به CI افزوده شده؛ پورت‌های host loopback-only هستند | نتیجه‌ی CI، ارتباط runtime، و آزمون recovery هنوز باید اجرا و ثبت شود |
| احراز هویت و tenant isolation | login/session و scoping در API/page/query؛ مدیریت workspace و عضو با نقش پایه | اجرای migration و آزمون end-to-end روی PostgreSQL/Compose و بازبینی امنیتی در CI |
| ایزوله‌سازی Expression | Worker، deadline پنج‌ثانیه‌ای، V8 resource limits، سقف ۲ MiB context؛ تست سنگین و cancellation افزوده شده | تأیید محدودیت‌ها در Node 24/CI و بازبینی امنیتیِ sandbox کامل |
| Secret Manager و delivery | Outbox صرفاً نمایشی است | ذخیره‌ی رمز‌شده‌ی credential، redaction، اتصال واقعی، retry و status tracking |
| scheduler و webhook trigger | در این تغییرات پیاده‌سازی/آزمون نشده | تصمیم محصول، طراحی و آزمون integration |

این گزارش نمره‌ی کلی یا «۱۰۰/۱۰۰» نمی‌دهد. تست‌های واحد موفق، به‌تنهایی معادل تست امنیتی، integration کامل با PostgreSQL، recovery اثبات‌شده یا مجوز انتشار عمومی نیستند.
