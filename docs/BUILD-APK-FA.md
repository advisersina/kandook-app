# ساخت و نصب APK مکدان (اندروید)

نسخه فعلی: `2.0.0-beta.1` — `versionCode` ۶ — `applicationId` همچنان `ir.kandook.app`.
`versionCode` باید از نسخه نصب‌شده روی گوشی بزرگ‌تر باشد تا به‌روزرسانی مستقیم ممکن بماند.

## پیش‌نیازها

- JDK 21
- Android SDK با `platforms;android-37.0` و `build-tools;37.0.0`
- Node.js و وابستگی‌های پروژه (`npm ci`)

## ساخت محلی (دیباگ)

```bash
npm run build
npx cap sync android
cd android
JAVA_HOME=/path/to/jdk-21 ANDROID_HOME=/path/to/android-sdk ./gradlew assembleDebug
```

خروجی: `android/app/build/outputs/apk/debug/app-debug.apk`. این APK با کلید دیباگ امضا می‌شود و برای تست است.

## ساخت release

کلید امضا در `android/app/release.keystore` قرار دارد و رمزها فقط از متغیرهای محیطی خوانده می‌شوند:

```bash
cd android
KEYSTORE_PASSWORD=... KEY_ALIAS=... KEY_PASSWORD=... \
  JAVA_HOME=/path/to/jdk-21 ANDROID_HOME=/path/to/android-sdk ./gradlew assembleRelease
```

خروجی: `android/app/build/outputs/apk/release/app-release.apk`.
هرگز رمز یا خود فایل keystore را در مخزن عمومی commit نکنید.

## GitHub Actions

workflow با نام **Build Android APK** همین مراحل را اجرا می‌کند و artifact را با نام `kandook-release-apk`
می‌سازد (نام فنی artifact برای سازگاری با workflow فعلی حفظ شده است). کلید امضا فقط در GitHub Secrets نگه داشته می‌شود.

## نصب روی گوشی

1. فایل APK را به گوشی منتقل کنید.
2. اگر قبلاً نسخه‌ای با امضای دیگر نصب است، ابتدا آن را حذف کنید؛ در غیر این صورت
   `INSTALL_FAILED_UPDATE_INCOMPATIBLE` می‌گیرید.
3. «نصب از منابع ناشناس» را برای فایل‌منیجر یا مرورگر فعال کنید.
4. روی فایل APK بزنید و نصب را تأیید کنید.
5. مجوزهای `SEND_SMS`، `READ_PHONE_STATE` و در صورت نیاز `READ_SMS` را بررسی کنید.

## بررسی پس از نصب

- نام برنامه باید «مکدان» و آیکون جدید باشد.
- در صفحه «مدیریت سیم‌کارت»، سیم‌کارت‌های واقعی دستگاه خوانده شوند و سهم روزانه قابل ویرایش باشد.
- ارسال با سیم‌کارت پیش‌فرض و (در اندروید ۱۲+) سیم‌کارت دوم را جداگانه تست کنید.
- گزارش «ارسال‌شده» را با «تحویل تأییدشده» مقایسه کنید؛ نبود گزارش تحویل به‌معنای تحویل‌شده نیست.
- یک کمپین با فایل آزمایشی بسازید، برنامه را ببندید و دوباره باز کنید تا صف ماندگار بررسی شود.
- در فهرست «عدم ارسال» یک شماره اضافه کنید و مطمئن شوید در پیش‌نمایش کمپین حذف می‌شود.

## عیب‌یابی

- `INSTALL_FAILED_UPDATE_INCOMPATIBLE`: امضای APK با نسخه نصب‌شده فرق دارد؛ نسخه قبلی را حذف کنید.
- `INSTALL_FAILED_VERSION_DOWNGRADE`: نسخه نصب‌شده جدیدتر است؛ نسخه قدیمی را حذف کنید.
- ارسال از سیم‌کارت دوم در اندروید ۸ تا ۱۱: پشتیبانی نمی‌شود و مکدان سیم‌کارت را جایگزین نمی‌کند.
- نبود گزارش تحویل: به پشتیبانی اپراتور و گوشی وابسته است.

آدرس نسخه: `https://kandook.ir/app/version.json` با فیلدهای `latestVersion`, `apkUrl`, `forceUpdate`, `releaseNotes`.
