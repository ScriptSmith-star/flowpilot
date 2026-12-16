# گزارش وضعیت و آمادگی FlowPilot

**تاریخ گزارش:** ۱۵ دسامبر ۲۰۲۶
**دامنه:** checkout محلی و تغییرات شاخه‌ی فعال؛ این گزارش تأیید CI یا گواهی امنیتی Production نیست.

## پیشرفت پیاده‌سازی

- احراز هویت با password hash مبتنی بر scrypt، session تصادفی و ذخیره‌ی digest در DB، cookieهای HttpOnly/SameSite و کنترل Origin برای درخواست‌های تغییردهنده افزوده شد.
- bootstrap administrator فقط زمانی membership مدیریتی می‌گیرد که شناسه‌ی reserved، ایمیل و رمز موجود همگی با credentialهای bootstrap منطبق باشند؛ ایمیل متعلق به حساب دیگر باعث توقف امن startup می‌شود.
- migration idempotent `drizzle/0001_auth_tenants.sql` هم برای دیتابیس تازه و هم برای جداول قبلی طراحی شده است؛ ستون tenant با مقدار `tenant_default` به داده‌های قبلی تخصیص می‌یابد و داده‌ی کسب‌وکار حذف/بازنویسی نمی‌شود. Docker پیش از اجرای Next migration را اجرا می‌کند.
- APIهای workflow/run/outbox و صفحات workspace به session متصل‌اند؛ queryهای ذخیره‌شده با tenant جاری محدود شده‌اند. نقش admin برای مدیریت workflow، workspace و اعضا لازم است. UI ورود، خروج، ساخت/تعویض workspace و ایجاد اعضا افزوده شد.
- وضعیت اجرا، seed و queryهای engine نیز tenant-aware شدند. indexهای ترکیبی برای فیلتر tenant اضافه شده‌اند.

## شواهد تست محلی

آخرین اجرای کامل `npm run test:all` موفق بود: **۹۳ تست Vitest + ۱۰ unittest Python**، به‌علاوه‌ی TypeScript check، ESLint و Python compileall. `npm run build` نیز پس از تکمیل صفحات/APIهای auth و workspace موفق شد.

محیط sandbox روی Node **22.22.3** است، اما پروژه Node **24** را هدف می‌گیرد؛ اجرای محلی روی نسخه‌ی هدف نیازمند CI است. Docker/Compose و PostgreSQL در sandbox حاضر نیستند، بنابراین SQL migration، رفتار واقعی DB و smoke test Compose در این محیط اجرا نشده‌اند. CI برای Compose اکنون تست login/401، routeهای Python و بازیابی پس از restart را تعریف می‌کند؛ نتیجه‌ی CI هنوز باید تأیید شود.

## محدودیت‌ها و ریسک‌های باقی‌مانده

| حوزه | وضعیت فعلی | اقدام لازم پیش از استقرار حساس |
| --- | --- | --- |
| PostgreSQL migration و tenant isolation | SQL idempotent و query scoping پیاده‌سازی شده | اجرای migration روی دیتابیس خالی و نسخه‌ی موجود؛ آزمون منفی دسترسی میان tenantها روی PostgreSQL واقعی |
| احراز هویت | login/logout، session و محافظت CSRF پایه، bootstrap امن و rate limit درون‌پردازه‌ای | بازبینی امنیتی، سیاست بازیابی/چرخش رمز و rate limiting پایدار در چند replica |
| نقش‌ها و اعضا | نقش‌های admin/user؛ ساخت workspace و حساب عضو | حذف/تعلیق عضو و سیاست invite/تغییر نقش هنوز UI/API کامل ندارد؛ ارسال دعوت ایمیلی وجود ندارد |
| Workerهای اجرا | workflowها در همان process اجرا می‌شوند | برای چند replica یا اجرای پایدار، queue/worker durable و idempotency عملیاتی لازم است |
| Secrets و Outbox | Outbox صرفاً نمایشی است؛ credential manager وجود ندارد | secret encryption/redaction و اتصال واقعی provider فقط با طراحی و آزمون مستقل |
| Expression sandbox | Worker محدود به زمان/حافظه و cancellation | Worker معادل sandbox سیستم‌عامل نیست؛ workload خصمانه بدون محدودسازی زیرساختی و بازبینی پذیرفته نشود |
| Compose | Dockerfile اکنون migration را اجرا می‌کند؛ تست Compose به CI اضافه شده | اجرای موفق CI روی Node 24 و Docker، شامل داده‌ی قدیمی و restart، هنوز ثبت نشده |

## نتیجه

تغییرات این شاخه authentication و جداسازی tenant پایه را به برنامه وصل کرده‌اند و migration داده‌محافظ به مسیر اجرا اضافه شده است؛ بنابراین دیگر وضعیت قبلیِ «APIها بدون auth و scoping» صدق نمی‌کند. بااین‌حال تا وقتی migration روی PostgreSQL واقعی (هم دیتابیس خالی و هم داده‌ی قبلی)، آزمون cross-tenant و Compose smoke در CI موفق نشده، آمادگی Production یا امنیت کامل را ادعا نمی‌کنیم. FlowPilot همچنان single-instance/in-process است و برای workloadهای غیرقابل‌اعتماد یا استقرار چند replica آماده نیست.
