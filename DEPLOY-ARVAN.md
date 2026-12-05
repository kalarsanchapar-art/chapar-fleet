# راه‌اندازی سامانه چاپار روی ابر آروان — دامنه chaparcheck.me

این فایل دقیقاً برای دامنه **chaparcheck.me** نوشته شده است. مخزن کد از قبل برای کانتینر آماده است:
`Dockerfile`، `.dockerignore`، `.env.example` و گردش‌کار بررسی ساخت تصویر در
`.github/workflows/docker-build.yml`.

> **چه چیزی آماده است و چه چیزی دست شماست:**
> ساخت فایل‌های کانتینر، تنظیمات دامنه در کد، بررسی ساخت تصویر و راهنمای زیر انجام‌شده است.
> اما من به پنل ابر آروان و DNS دامنه دسترسی ندارم؛ ساختن سرویس، وصل کردن دامنه و ثبت رکوردهای DNS
> باید توسط شما در پنل انجام شود. مراحل پایین همان ترتیبی است که باید طی کنید.

---

## ۰) پیش‌نیازها

- مخزن کد روی GitHub: `kalarsanchapar-art/chapar-fleet` (آخرین commit روی شاخه `main`).
- حساب ابر آروان.
- دامنه `chaparcheck.me` و دسترسی به تنظیمات DNS آن.

در GitHub، در تب **Actions** باید گردش‌کار «docker-build» سبز باشد. آن یعنی Dockerfile درست ساخته
می‌شود؛ همان تصویری که آروان خواهد ساخت.

---

## ۱) ساخت دیتابیس (DBaaS)

1. پنل ابر آروان → **دیتابیس‌ها / DBaaS** → ایجاد → **MySQL 8**، نام: `chapar`.
2. بعد از آماده شدن، این چهار مقدار را بردارید: **host**، **port**، **username**، **password**.
3. اگر سرویس کانتینر و دیتابیس در یک **شبکه خصوصی/هم‌منطقه** هستند، host خصوصی را بگذارید و
   `DB_SSL=0`. اگر از اینترنت وصل می‌شوید، host عمومی و `DB_SSL=1`.
4. دسترسی از اینترنت را (اگر عمومی گرفتید) به IPهای خودتان محدود کنید.

جدول‌ها را دستی نسازید؛ هنگام بالا آمدن کانتینر خودکار ساخته و به‌روز می‌شوند (`DB_AUTO_SCHEMA=1`).

---

## ۲) ساخت سرویس کانتینر

پنل → **ابر کانتینر / Container Service** → **ایجاد سرویس**:

| تنظیم | مقدار |
| --- | --- |
| منبع (Source) | GitHub → `kalarsanchapar-art/chapar-fleet` |
| شاخه (Branch) | `main` |
| روش ساخت | Dockerfile در ریشه مخزن |
| پورت (Port) | **8080** |
| مسیر بررسی سلامت | `/api/ping` |
| منطقه | تهران |
| منابع | حداقل ۰٫۵ vCPU / ۵۱۲MB — پیشنهاد ۱ vCPU / ۱GB |
| دیسک پایدار | یک Volume پایدار را با مسیر mount کانتینری **`/app/uploads`** وصل کنید؛ دسترسی نوشتن برای کاربر `node` کانتینر لازم است |

پورت سرویس باید با `PORT=8080` یکی باشد (در Dockerfile هم ۸۰۸۰ است).

اگر در پنل به‌جای ساخت از مخزن GitHub، Image آماده انتخاب می‌کنید، Registry مقصد **Docker Hub** است و نام کامل تصویر این است:

- تگ متغیر: `docker.io/chaparplus/chapar-fleet:latest`
- تگ ثابت هر نسخه: `docker.io/chaparplus/chapar-fleet:sha-<full-github-commit-sha>` (پس از موفق‌شدن Typecheck، تست‌ها و Push در GitHub Actions)

برای بازتولید نسخه‌ای مشخص، تگ `sha-...` همان کامیت را انتخاب کنید؛ به `latest` تکیه نکنید. این مخزن ایمیج را به رجیستری آروان Push نمی‌کند.

---

## ۳) متغیرهای محیطی

در بخش **Environment Variables** سرویس، این‌ها را اضافه کنید:

```
NODE_ENV=production
PORT=8080

DB_HOST=<host دیتابیس>
DB_PORT=3306
DB_USER=<user دیتابیس>
DB_PASSWORD=<password دیتابیس>
DB_NAME=chapar
DB_AUTO_SCHEMA=1
DB_SSL=0

APP_ORIGIN=https://chaparcheck.me
ALLOWED_ORIGINS=https://chaparcheck.me,https://www.chaparcheck.me
TRUST_PROXY=1

JWT_SECRET=<رشته تصادفی ۴۸ نویسه‌ای>
ADMIN_USERNAME=admin
ADMIN_PASSWORD=<گذرواژه قوی: حداقل ۸ نویسه، حرف و رقم>
ADMIN_EMAIL=admin@chaparcheck.me
ADMIN_NAME=مدیر سامانه
PRIMARY_ADMIN_ID=usr-admin
```

`PRIMARY_ADMIN_ID` باید شناسه داخلی حساب مدیر اصلی فعال با نقش `admin` باشد. مدیر اولیه سامانه `usr-admin` است؛ اگر مدیر اصلی در دیتابیس موجود شناسه دیگری دارد، مقدار را در Environment Variables به همان شناسه تغییر دهید و سرویس را Redeploy کنید. دسترسی به تاریخچه محرمانه و فایل‌های پشتیبان فقط برای این حساب برقرار است.

ساخت `JWT_SECRET` روی سیستم خودتان:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

اگر صندوق اوت‌لوک را می‌خواهید، این‌ها را هم اضافه کنید (بخش ۶):

```
MICROSOFT_CLIENT_ID=...
MICROSOFT_CLIENT_SECRET=...
MICROSOFT_TENANT_ID=common
MICROSOFT_REDIRECT_URI=https://chaparcheck.me/api/mail/callback
MAIL_ENCRYPTION_KEY=<رشته تصادفی دیگر>
```

> در `NODE_ENV=production` اگر `JWT_SECRET` کوتاه یا پیش‌فرض باشد، سرور عمداً بالا نمی‌آید.
> این محافظت است، نه خطا.

---

## ۴) اولین Deploy و ورود

1. سرویس را Deploy کنید. در لاگ باید ببینید: `[chapar-db] …` و بعد
   `✔ ساختار دیتابیس بررسی و آماده شد.`
2. اگر دیتابیس خالی باشد، کاربر مدیر با `ADMIN_USERNAME` / `ADMIN_PASSWORD` ساخته می‌شود.
   (اگر خالی نیست، دست نمی‌خورد.)
3. آدرس موقت سرویس (چیزی مثل `https://xxxx.arvancontainer.ir`) را باز کنید و با همان کاربر وارد شوید.
4. **همان‌جا گذرواژه را از بخش «کاربران» عوض کنید.**

---

## ۵) وصل کردن دامنه chaparcheck.me

### ۵-۱) افزودن دامنه در آروان

سرویس کانتینر → بخش **دامنه‌ها / Domains** → افزودن:

- `chaparcheck.me`
- `www.chaparcheck.me`

بعد از افزودن، آروان برای هر کدام یک **رکورد DNS** نشان می‌دهد (معمولاً CNAME به یک hostname
مثل `xxxx.arvancontainer.ir`). همان مقداری که پنل نمایش می‌دهد مرجع است؛ آن را کپی کنید.

### ۵-۲) ثبت رکوردهای DNS

در پنل DNS دامنه (رجیسترار یا DNS ابر آروان):

| نام | نوع | مقدار |
| --- | --- | --- |
| `www` | CNAME | `<hostname ای که پنل آروان داده>` |
| `@` (دامنه اصلی) | CNAME / A / ALIAS | طبق آنچه پنل آروان نشان می‌دهد |

**نکته دامنه اصلی:** رکورد CNAME روی دامنه اصلی (`@`) در همه رجیسترارها مجاز نیست. اگر رجیسترار
شما ALIAS/ANAME ندارد، یکی از این دو کار:

1. **پیشنهادشده:** نیم‌سرورهای دامنه را به ابر آروان بدهید (`ns1.arvancloud.ir` و `ns2.arvancloud.ir`
   — مقدار دقیق را از پنل آروان کپی کنید). بعد از آن، دامنه اصلی را هم مثل `www` با CNAME مدیریت
   می‌کنید و SSL و CDN یک‌جا انجام می‌شود.
2. یا رکورد **A** با IP نمایش‌داده‌شده در پنل بسازید.

### ۵-۳) SSL

در بخش دامنه‌های سرویس، **SSL/TLS** را فعال کنید تا گواهی رایگان صادر شود، و «هدایت HTTP به HTTPS» را
روشن بگذارید. بعد از فعال شدن، `https://chaparcheck.me` باید باز شود.

### ۵-۴) به‌روزرسانی دو متغیر

`APP_ORIGIN` و `ALLOWED_ORIGINS` را روی دامنه بگذارید (بدون `/` در آخر) و سرویس را دوباره Deploy کنید:

```
APP_ORIGIN=https://chaparcheck.me
ALLOWED_ORIGINS=https://chaparcheck.me,https://www.chaparcheck.me
```

### ۵-۵) بررسی نهایی

در مرورگر:

- `https://chaparcheck.me/api/ping` → `{"ok":true}` یعنی کانتینر زنده است.
- `https://chaparcheck.me/api/health` → `{"ok":true,"database":true,"schema":true}` یعنی دیتابیس و
  ساختار آماده‌اند؛ اگر `false` بود، فیلد `message` علت را می‌گوید.
- باز کردن `https://chaparcheck.me` و ورود با کاربر مدیر.

پروپاگیشن DNS معمولاً بین چند دقیقه تا چند ساعت طول می‌کشد.

---

## ۶) اتصال صندوق اوت‌لوک

1. در `https://portal.azure.com` → **Microsoft Entra ID** → **App registrations** → New registration.
2. نوع حساب: Accounts in any organizational directory and personal Microsoft accounts.
3. **Redirect URI** نوع **Web**:

   ```
   https://chaparcheck.me/api/mail/callback
   ```

   همین آدرس در صفحه «ایمیل سازمانی» داخل سامانه هم نوشته و با یک دکمه کپی می‌شود.
4. **API permissions** → Microsoft Graph → Delegated → `Mail.Read` و `User.Read` → **Grant admin consent**.
5. **Certificates & secrets** → New client secret → مقدار **Value** را کپی کنید.
6. همان چهار مقدار را در Environment سرویس بگذارید و سرویس را Redeploy کنید.

---

## ۷) به‌روزرسانی نسخه‌های بعدی

```bash
git push        # از سیستم خودتان
```

بعد در سرویس کانتینر **Redeploy** بزنید (یا Deploy خودکار را روشن کنید تا با هر push خودش بسازد).
داده‌های اصلی در MySQL هستند. تصاویر خودرو و بسته‌های پشتیبان در Volume پایدار mountشده روی `/app/uploads` نگهداری می‌شوند؛ بدون اتصال این Volume، فایل‌ها با بازسازی کانتینر ماندگار نیستند.

---

## ۸) عیب‌یابی

| نشانه | معنی | کار |
| --- | --- | --- |
| صفحه «سامانه به دیتابیس وصل نشد» | پیام زیرش علت دقیق را می‌گوید | همان پیام را بخوانید |
| «MySQL در حال اجرا نیست…» | `DB_HOST` / `DB_PORT` یا شبکه خصوصی | مقادیر را از پنل دیتابیس بردارید |
| «نام کاربری یا گذرواژه MySQL…» | `DB_USER` / `DB_PASSWORD` | دوباره کپی کنید |
| «ساختار دیتابیس به‌روز نیست» | `DB_AUTO_SCHEMA=0` یا دسترسی ALTER نیست | `DB_AUTO_SCHEMA=1` یا `npm run db:setup` |
| صفحه سفید، کانتینر سالم | فایل‌های build سرو نشده‌اند | لاگ را ببینید؛ Dockerfile خودش `dist` می‌سازد |
| «این دامنه اجازه دسترسی به API را ندارد» | `ALLOWED_ORIGINS` دامنه را ندارد | دامنه را با `https://` اضافه و Redeploy کنید |
| `ImagePullBackOff` یا `manifest unknown` | رجیستری/نام Image/تگ اشتباه است یا تگ هنوز Push نشده | رجیستری را Docker Hub و Image را `docker.io/chaparplus/chapar-fleet:sha-<commit>` بگذارید؛ سبزشدن Build و Push را در Actions تأیید کنید |
| `Multi-Attach` برای Volume | دیسک هنوز به Pod/Node قبلی متصل است | Podها و رویدادها را بررسی کنید؛ همان دیسک را از بخش «دیسک» جدا و دوباره متصل کنید. دیسک/PVC را حذف یا جایگزین نکنید؛ این عملیات برنامه را راه‌اندازی مجدد می‌کند |
| خطای `AADSTS…` در اوت‌لوک | تنظیم Azure | کد را در صفحه ایمیل ترجمه می‌کند |
| گواهی SSL صادر نمی‌شود | رکورد DNS هنوز منتشر نشده | با `nslookup` رکورد را چک کنید |

---

## ۹) پشتیبان‌گیری

از صفحه «پشتیبان‌گیری» در سامانه، فقط مدیر اصلی پیکربندی‌شده (`PRIMARY_ADMIN_ID`) می‌تواند آرشیو `.tar.gz` شامل خروجی جدول‌های MySQL (از جمله تاریخچه محرمانه) و تصاویر خودرو را بسازد و دریافت کند. نسخه‌های ساخته‌شده روی همان Volume پایدار در `/app/uploads/backups` می‌مانند؛ برای بازیابی پس از خرابی Volume، فایل آرشیو را در مقصدی امن و جداگانه هم نگهداری کنید. فایل پشتیبان شامل اطلاعات حساس است.

برای پشتیبان مستقل از MySQL نیز می‌توانید snapshot دیتابیس آروان بگیرید یا از سیستم خودتان:

```bash
mysqldump -h <DB_HOST> -P <DB_PORT> -u <DB_USER> -p chapar > chapar-backup.sql
```

---

## ۱۰) اجرای آزمایشی روی سیستم خودتان با Docker (اختیاری)

```bash
docker compose up --build
# http://localhost:8080  —  admin / admin1234
```

این فایل برای ابر آروان لازم نیست؛ سرویس کانتینر خودش تصویر را از Dockerfile می‌سازد.
