# فرآیند ساخت و نصب APK کندوک (اندروید)

این راهنما مراحل اجرای مسیر GitHub Actions را برای ساخت APK کندوک توضیح می‌دهد.

## پیش‌نیازها
- حساب GitHub با دسترسی به مخزن پروژه.
- اتصال Freebuff به GitHub (انجام شده).
- یک گوشی اندروید برای نصب و تست.

## مرحله ۱ — ثبت تغییرات در Git
1. در ترمینال پروژه، وضعیت را بررسی کنید:
   ```bash
   git status
   ```
2. فایل‌های جدید را اضافه کنید:
   ```bash
   git add .
   ```
3. یک commit با پیام واضح بسازید:
   ```bash
   git commit -m "Add Capacitor Android project, SMS bridge, update service"
   ```

## مرحله ۲ — ارسال به GitHub (Push)
1. اگر مخزن remote تنظیم نشده است:
   ```bash
   git remote add origin https://github.com/<username>/<repo>.git
   ```
2. شاخهٔ فعلی را push کنید:
   ```bash
   git push -u origin <branch-name>
   ```
   یا برای اجرای خودکار workflow، تغییرات را به شاخهٔ `main` یا `master` merge/push کنید.

## مرحله ۳ — اجرای Workflow
1. در GitHub، به تب **Actions** بروید.
2. workflow با نام **Build Android APK** را انتخاب کنید.
3. روی **Run workflow** کلیک کنید و شاخهٔ موردنظر را انتخاب کنید (یا منتظر push به main/master بمانید).
4. منتظر بمانید تا تمام مراحل (Checkout, Setup Node/Java, npm ci, build, cap sync, gradle) با موفقیت تمام شوند.

## مرحله ۴ — دانلود APK
1. پس از پایان موفق، روی اجرای workflow کلیک کنید.
2. در بخش **Artifacts**، فایل `kandook-debug-apk` را دانلود کنید.
3. فایل APK را از حالت فشرده خارج کنید.

## مرحله ۵ — نصب روی گوشی
1. فایل APK را به گوشی منتقل کنید (کابل، ایمیل یا ابر).
2. در تنظیمات اندروید، مجوز «نصب از منابع ناشناس» را برای مرورگر/فایل‌منیجر فعال کنید.
3. روی فایل APK بزنید و نصب را تأیید کنید.

## مرحله ۶ — تست روی دستگاه
- مجوزهای `SEND_SMS` و `READ_PHONE_STATE` را تأیید کنید (پیام‌ها به فارسی نمایش داده می‌شوند).
- در صفحهٔ تنظیمات، دکمهٔ «بررسی به‌روزرسانی» را بزنید و دیالوگ به‌روزرسانی را بررسی کنید.
- ارسال پیامک روی SIM انتخاب‌شده را تست کنید.

## نکات
- به دلیل نبود JDK/Android SDK در محیط توسعه، بیلد محلی امکان‌پذیر نیست؛ بیلد فقط در GitHub Actions انجام می‌شود.
- APK تولیدشده debug است؛ برای انتشار رسمی نیاز به keystore و build release دارید.
- موتور کمپین هنوز شبیه‌سازی است؛ اتصال آن به `nativeSmsService` اختیاری است.
- آدرس JSON به‌روزرسانی: `https://kandook.ir/app/version.json` با فیلدهای `latestVersion`, `apkUrl`, `forceUpdate`, `releaseNotes`.
"