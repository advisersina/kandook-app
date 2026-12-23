# ساخت و نصب APK یارمک (اندروید)

نسخه فعلی: `2.0.0-beta.5` — `versionCode` ۱۰ — `applicationId` همچنان `ir.kandook.app`.
`versionCode` باید از نسخه نصب‌شده روی گوشی بزرگ‌تر باشد تا به‌روزرسانی مستقیم ممکن بماند.
`targetSdkVersion` برابر ۳۶ (اندروید ۱۶) و `compileSdkVersion` برابر ۳۷ است.

## پیش‌نیازها

- JDK 21
- Android SDK با `platforms;android-37.0` و `build-tools;37.0.0`
- Node.js و وابستگی‌های پروژه (`npm ci`)

## ساخت محلی (دیباگ)

**پیش از هر بار اجرای `./gradlew` باید `npx cap sync android` اجرا شود.** این دستور خروجی تازه `dist/` را داخل `android/app/src/main/assets/public` کپی می‌کند. بدون آن، assetهای قدیمی (مثلاً نسخه `2.0.0-beta.1`) داخل APK می‌روند.

```bash
npm run build
npx cap sync android
cd android
JAVA_HOME=/path/to/jdk-21 ANDROID_HOME=/path/to/android-sdk ./gradlew assembleDebug
```

خروجی: `android/app/build/outputs/apk/debug/app-debug.apk`. این APK با کلید دیباگ امضا می‌شود و برای تست است.

نسخه `2.0.0-beta.2` و بعد از آن مجوز `READ_SMS` یا `RECEIVE_SMS` ندارد. مرحله بررسی APK در workflow وجود این مجوزها را رد می‌کند. برای اضافه کردن پیام دریافتی، متن آن را از برنامه پیام‌رسان کپی کنید و در صندوق از دکمه «افزودن پیام» استفاده کنید.

## ساخت release

کلید امضا در `android/app/release.keystore` قرار دارد و رمزها فقط از متغیرهای محیطی خوانده می‌شوند:

پیش از ساخت release هم باید `npx cap sync android` اجرا شود تا آخرین خروجی `npm run build` داخل APK قرار بگیرد:

```bash
npm run build
npx cap sync android
cd android
KEYSTORE_PASSWORD=... KEY_ALIAS=... KEY_PASSWORD=... \
  JAVA_HOME=/path/to/jdk-21 ANDROID_HOME=/path/to/android-sdk ./gradlew assembleRelease
```

خروجی: `android/app/build/outputs/apk/release/app-release.apk`.
هرگز رمز یا خود فایل keystore را در مخزن عمومی commit نکنید.

## GitHub Actions

workflow با نام **Build Android APK** همین مراحل را اجرا می‌کند، امضای APK را بررسی می‌کند و فایل
`yarmak-<version>.apk` را می‌سازد. روی push معمولی به `main` یا `master` فقط artifact با نام
`kandook-release-apk` ساخته می‌شود. برای ساخت GitHub Release یکی از این دو کار را انجام دهید:

- در تب Actions، workflow **Build Android APK** را از شاخه `main` با دکمه **Run workflow** اجرا کنید.
- یا تگ نسخه را push کنید (مثلاً `git tag v2.0.0-beta.5` و سپس `git push origin v2.0.0-beta.5`).

فقط اجرای دستی از شاخه `main` یا push تگ `v*` در GitHub Release منتشر می‌شود. تگ باید دقیقاً برابر
`v<version>` با مقدار `version` در `package.json` باشد. workflow پیش از انتشار، بسته و نسخه داخل APK را هم
بررسی می‌کند.

در این حالت workflow Release را می‌سازد یا به‌روز می‌کند و فایل APK امضاشده را با نام `yarmak-<version>.apk`
برای دانلود مستقیم روی گوشی قرار می‌دهد. اگر Release همان تگ از قبل وجود داشته باشد، فایل APK آن جایگزین می‌شود.

### تنظیم Secretها

در GitHub به مسیر **Settings → Secrets and variables → Actions → New repository secret** بروید و
چهار Secret زیر را بسازید. مقدارها را فقط در GitHub وارد کنید و در فایل، commit یا گفت‌وگو قرار ندهید.

| نام Secret | مقدار |
|---|---|
| `KEYSTORE_BASE64` | خروجی base64 از فایل `android/app/release.keystore` |
| `KEYSTORE_PASSWORD` | رمز مخزن کلید (store password) |
| `KEY_ALIAS` | نام مستعار کلید امضا (key alias) |
| `KEY_PASSWORD` | رمز خود کلید امضا (key password) |

برای ساختن مقدار `KEYSTORE_BASE64` از همان keystore پروژه، یکی از دستورهای زیر را اجرا کنید و
خروجی را کامل کپی کنید:

```bash
# Linux
base64 -w0 android/app/release.keystore

# macOS
base64 -i android/app/release.keystore | tr -d '\n'
```

```powershell
# Windows PowerShell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("android\app\release.keystore"))
```

اگر نام alias را به خاطر ندارید، با دستور زیر و رمز مخزن کلید آن را ببینید:

```bash
keytool -list -keystore android/app/release.keystore
```

نکته‌ها:

- برای نسخه بعدی، `version` در `package.json` و همین مقدار را در `versionName` و همچنین `versionCode` را
  در `android/app/build.gradle` بزرگ‌تر کنید و سپس workflow را از `main` اجرا کنید یا تگ `v<version>` را
  push کنید.
- همین keystore و رمزها را برای نسخه‌های بعدی نگه دارید. امضای متفاوت باعث خطای
  `INSTALL_FAILED_UPDATE_INCOMPATIBLE` روی گوشی می‌شود.
- اگر مرحله ساخت Release با خطای دسترسی (403) متوقف شد، در **Settings → Actions → General →
  Workflow permissions** گزینه **Read and write permissions** را فعال کنید.
- بعد از پایان workflow، لینک Release در خلاصه اجرا چاپ می‌شود. فایل APK را از همان صفحه Release
  در گوشی دانلود و نصب کنید.

## نصب روی گوشی

1. فایل APK را به گوشی منتقل کنید.
2. اگر قبلاً نسخه‌ای با امضای دیگر نصب است، ابتدا آن را حذف کنید؛ در غیر این صورت
   `INSTALL_FAILED_UPDATE_INCOMPATIBLE` می‌گیرید.
3. «نصب از منابع ناشناس» را برای فایل‌منیجر یا مرورگر فعال کنید.
4. روی فایل APK بزنید و نصب را تأیید کنید.
5. مجوزهای `SEND_SMS` و `READ_PHONE_STATE` را بررسی کنید. نسخه `2.0.0-beta.2` و بعد از آن مجوز `READ_SMS` ندارد.

## بررسی پس از نصب

- نام برنامه باید «یارمک» و آیکون جدید باشد.
- در صفحه «مدیریت سیم‌کارت»، سیم‌کارت‌های واقعی دستگاه خوانده شوند و سهم روزانه قابل ویرایش باشد.
- ارسال با سیم‌کارت پیش‌فرض و (در اندروید ۱۲+) سیم‌کارت دوم را جداگانه تست کنید.
- گزارش «ارسال‌شده» را با «تحویل تأییدشده» مقایسه کنید؛ نبود گزارش تحویل به‌معنای تحویل‌شده نیست.
- یک کمپین با فایل آزمایشی بسازید، برنامه را ببندید و دوباره باز کنید تا صف ماندگار بررسی شود.
- در فهرست «عدم ارسال» یک شماره اضافه کنید و مطمئن شوید در پیش‌نمایش کمپین حذف می‌شود.

## عیب‌یابی

- `INSTALL_FAILED_UPDATE_INCOMPATIBLE`: امضای APK با نسخه نصب‌شده فرق دارد؛ نسخه قبلی را حذف کنید.
- `INSTALL_FAILED_VERSION_DOWNGRADE`: نسخه نصب‌شده جدیدتر است؛ نسخه قدیمی را حذف کنید.
- پیام Play Protect با مضمون «app may be harmful»: نسخه `2.0.0-beta.1` مجوز `READ_SMS` داشت و Google Play Protect اپ‌های نصب مستقیم با مجوز `READ_SMS` یا `RECEIVE_SMS` را به‌صورت خودکار مسدود می‌کند. نسخه `2.0.0-beta.2` و بعد از آن این مجوز را ندارد. اگر پیام «Play Protect hasn't seen this app before» دیدید، این بررسی عمومی اپ ناشناخته است و با گزینه Scan app ادامه دهید.
- ارسال از سیم‌کارت دوم در اندروید ۸ تا ۱۱: پشتیبانی نمی‌شود و یارمک سیم‌کارت را جایگزین نمی‌کند.
- نبود گزارش تحویل: به پشتیبانی اپراتور و گوشی وابسته است.

آدرس نسخه: `https://kandook.ir/app/version.json` با فیلدهای `latestVersion`, `apkUrl`, `forceUpdate`, `releaseNotes`.
