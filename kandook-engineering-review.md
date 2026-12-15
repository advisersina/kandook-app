# گزارش ممیزی مهندسی نسخه اولیه اپلیکیشن کندوک (Kandook)

**نتیجه خلاصه:** این نسخه یک اپلیکیشن وب محلی-اول (local-first) است که در پوشش اندروید (Capacitor) بسته‌بندی شده، اما قابلیت ارسال واقعی پیامک از سیم‌کارت در بسته واریز نشده است. داده‌ها کاملاً روی دستگاه می‌مانند و ارسال به سرور ندارند. به‍روزرسایی‌ها تنها از یک فایل JSON راه‌اندازی می‌شوند.

---

## ۱. شناسایی ساختار واقعی پروژه

| مورد | وضعیت | شواهد |
|---|---|---|
| فریم‌ورک و پلتفرم | پیاده‌سازی شده و تأیید شده | `package.json` وابسته به Vite 5 + React 18 + React Router 6 + Tailwind 3 + IndexedDB اختصاصی؛ پوشش موبایل با `@capacitor/android ^9.2.0`، `capacitor.config.ts` (`appId: ir.kandook.app`, `webDir: dist`) |
| نوع اپلیکیشن | پیاده‌سازی شده و تأیید شده | پروژه لوکال یک Web App / PWA است؛ خروجی ساخت `dist/index.html` یک فایل واحد درون‌lined است (`vite-plugin-singlefile`). نسخه اندرویدی یک WebView (Capacitor) است؛ فایل‌های Kotlin/Java در `android/app/src` وجود ندارند |
| ساختار Frontend | پیاده‌سازی شده و تأیید شده | `src/App.tsx` (مر 부모 `/`، `/inbox`، `/contacts`، `/campaigns`، `/settings`، `/sims` و...)؛ کامپوننت‌های UI در `src/components/*.tsx`؛ صفحات در `src/pages/*.tsx`؛ مدیریت حالت محلی در `src/store/AppStore.tsx` |
| Backend و دیتابیس | پیاده‌implemented شده و تأیید شده | هیچ سرور بک‌اندی؛ پایگاه داده محلی IndexedDB با نام `kandook-local` (نسخه ۲) در `src/lib/db.ts`؛ ۱۰ استور: contacts، groups، conversations، campaigns، sims، policies، occasions، sends، settings، audit |
| ارتباطات شبکه | پیاده‌implmented شده و تأیید شده | تنها شبکه‌ای که در سورس وجود دارد، درگاه به‌روزرسانی است: `src/services/updateService.ts` با `DEFAULT_UPDATE_URL = 'https://kandook.ir/app/version.json'`؛ `fetch` فقط برای `version.json` |

### وابستگی‌های خارجی و سرویس‌های ثالث (مشخص شده)

- **رایانه‌ای:** `@capacitor/core ^9.2.0`، `@capacitor/android ^9.2.0`، `@capacitor/cli ^9.2.0`، `vite-plugin-singlefile ^2.3.4`، `xlsx ^0.18.5`، `lucide-react ^0.446.0`، `@fontsource-variable/vazirmatn ^5.0.0`، `vitest ^2.1.9` (تست)
- **دیتابیس:** IndexedDB مرجع است (هیچ SQLite / Realm / Room)
- **سرویس خارجی:** فقط `https://kandook.ir/app/version.json` (بررسی نسخه) — یک درخواست GET اختیاری، مشمول Exception Handling در `updateService.ts` و ربط به `SettingsPage` گفته می‌شود

---

## ۲. بررسی استقلال از سرور

### ۲.۱ درخواست‌های شبکه و APIها
- **تنها درخواست شبکه** در کد موجود: `fetch(url, { cache: 'no-store' })` در `src/services/updateService.ts` برای `version.json`. در غیر این صورت هیچ `fetch`، `axios` یا درخواست پشت‌زمینه‌ای در `src` نیست.
- **اثبات در بسته ساخته‌شده:** فایل `dist/index.html` حاوی کل کد یک‌فایل است و درون کد ساخته‌شده هیچ اشاره‌ای به API خارج از نسخه وجود ندارد.

### ۲.۲ قابلیت‌های آفلاین
- **ذخیره‌سازی محلی:** تمام تغییرات در IndexedDB ذخیره می‌شوند (`dbPut` در `src/lib/db.ts`). `bootstrap` در `AppStore.tsx` با `loadAll()` داده‌ها را بار می‌دارد و کاربر بدون شبکه می‌تواند استفاده کند.
- **به‌روزرسایی به‌عنوان استثنا:** فقط راه‌اندازی نسخه جدید به یک فایل JSON وابسته است. در غیر این صورت برنامه کاملاً آفلاین کار می‌کند.

### ۲.۳ داده‌هایی که به سرور ارسال می‌شوند
- **یک 성향지 않음 (هیچ):** مخاطبان، شماره‌ها، متن پیام، کمپین‌ها، گزارش‌ها، تاریخچه‌ای که در IndexedDB است، به سرور ارسال نمی‌شوند.
- تنها استثنا: اگر کاربر دستی به‌روزرسایی را اجرا کند، تنها `version.json` با `fetch` خوانده می‌شود (بدون ارسال داده کاربر).

### ۲.۴ آیا اطلاعات مخاطبان، شماره‌ها، متن پیام و گزارش از دستگاه خارج می‌شوند؟
- **خروجی:** نه. در `PrivacyPage.tsx` صراحتاً می‌گوید: «چه چیزی ذخیره می‌شود و چه چیزی نمی‌شود» و «هیچ‌جا ارسال نمی‌شود» برای نام نمایشی مالک.
- **پشتیبان:** فقط کپی‌برداری محلی یا رمزگذاری‌شده با رمز کاربر (فایل `.json` یا `.knd`) که به سرور نمی‌رود.

### ۲.۵ آیا برنامه فقط برای دریافت به‌روزرسایی به سرور نیاز دارد؟
- **بله، فقط به این شکل.** آستانه وابستگی شبکه تنها `version.json` است؛ یک فایل static. اگر این آدرس دسترسی نباشد، برنامه کار می‌کند ولی به‌روزرسایی را نمی‌بیند.

---

## ۳. بررسی ارتباط با سیم‌کارت

### ۳.۱ وجود یا عدم وجود کد Native Android و SmsManager
- **واقعیت:** در `android/app/src` هیچ فایل `.kt` یا `.java` وجود ندارد. برنامه کاملاً یک پوشش Capacitor است.
- **پل بومی که مد نظر است:** `src/services/smsGateway.ts` یک رابط JavaScript تعریف می‌کند:
  - `registerPlugin('SmsSender')` — یک پلسم بومی فرضی با متدهای `getSimCards()`، `sendSms({ phoneNumber, message, subscriptionId })`، `listInbox()`، `requestPermissions()`، `checkPermissions()` و رویدادهای `smsSent`، `smsFailed`، `smsDelivered`.
  - توضیح کد: «ارسال با SmsManager و اشتراک انتخاب‌شده انجام می‌شود. هیچ سروری در میان نیست.»

### ۳.۲ مجوزهای Android موجود
- `android/app/src/main/AndroidManifest.xml`:
  - `android.permission.INTERNET`
  - `android.permission.SEND_SMS`
  - `android.permission.READ_PHONE_STATE`
  - `android.permission.READ_SMS` ← به خاطر خواندن پیامک‌ها از سیستم

### ۳.۳ امکان ارسال مستقیم SMS از سیم‌کارت
- **در حال حاضر پیاده‌implemented نشده.** با وجود مجوز `SEND_SMS` در manifest، هیچ کلاسی در APK که `SmsManager.sendTextMessage` یا `sendMultipartMessage` را صادر کند، در پروژه سورس موجود نیست.
- **اثبات فنی:** در APK `kandook-1.3.0-release.apk`:
  - `assets/capacitor.plugins.json` برابر `[]` است (هیچ پلسم بومی ثبت نشده).
  - `native-bridge.js` فقط پلک‌های پیش‌فرض Capacitor را دارد و اشاره‌ای به `SmsSender` داخل bridge ندارد.
  - بنابراین فراخوانی `SmsSender.sendSms(...)` در زمان اجرا در دستگاه باعث خطا می‌شود، زیرا پل بومی ارائه نشده است.

### ۳.۴ پشتیبانی از گوشی دو سیم‌کارته و انتخاب سیم‌کارت
- **طراحی:** رابط JavaScript `DeviceSim` شامل `slotIndex` و `subscriptionId` است؛ یعنی ناحیهً از دو سیم‌کارت و انتخاب اشتراک پشتیبانする設計 شده است.
- **پیاده‌سازی:** نه. چون پل بومی وجود ندارد، در دستگاه واقعی هیچ slot detection و هیچ subscription-based sending کار نمی‌کند.

### ۳.۵ مدیریت خطا، ارسال چندبخشی، گزارش ارسال و گزارش تحویل
- **مدیریت خطای ارسال (در کدوبند):** `AppStore.tsx` خطای `sendSms` را به‌عنوان `SendResult.error` برمی‌گرداند.
- **رسان multi-part:** در `smsGateway.ts` فقط یک رابط `sendSms({ phoneNumber, message, subscriptionId })` تعریف شده و چون پیاده‌سازی نشده، ارسال چندبخشی پیاده‌implemented نشده است.
- **گزارش تحویل:** در کدوبند گوشی رویداد `smsDelivered` و `smsFailed` را listeners می‌کند (در برنامه). در بسته، چون هرگز خبرنگاری broadcast نشود، این callbackها هرگز呼ば نمی‌شوند.
- **پیامک طولانی‌مدرج در برنامه simulated است:** به Zend مarked به‌صورت explicit simulation.

### ۳.۶ محدودیت‌های اجرای کمپین در پس‌زمینه
- **در کدوبند:** حلقه ارسال `AppStore.tsx` با `setInterval(tick, 3000)` کار می‌کند و فقط در stained ساعت `isWithinSendWindow(now)` اجرا می‌شود. بنابراین اجرای پس‌زمینه به پوسته WebView وابسته است و بدون Lifecycle مدیریت native نمی‌تواند ادامه یابد.

### ۳.۷ اگر قابلیت ارسال سیم‌کارتی هنوز پیاده‌implemented نشده — چه بخش‌هایی باید اضافه شوند؟
- **Minimum additions (exact):**
  1. یک پلسم بومی Capacitor (Kotlin) یا پلسم Community که `SmsManager`، `SubscriptionInfo` و `SmsManager` broadcastها را پوشش دهد، با متدهای منطبق بر رابط `SmsSenderPlugin` در `smsGateway.ts`.
  2. مکانیسم کد Kotlin برای:
     - `TelephonyManager.createForSubscriptionId(subscriptionId)` یا `SmsManager.getSmsManagerForSubscriptionId()` (API ۳۱ به‌بعد)
     - ارسال `sendTextMessage` و `sendMultipartTextMessage`
     - دریافت `SMS_SENT` و `SMS_DELIVERED` reels
  3. مکانیسم permission که `READ_SMS` و `READ_PHONE_STATE` را بپرسد و دکمه Permission در Android ۱۳ به‌بعد handle کند.
  4. fallback رفتار برای دستگاه‌های فاقد سیم‌کارت یا اتصال غیرفعال.
- **در کارت:** بدون این‌ها، صفحه `SimManagerPage.tsx`، `SmsSender.requestPermissions()`، `getDeviceSims()` و `sendSms()` قابلیت عملی ندارد.

---

## ۴. بررسی دیتابیس و امنیت

### ۴.۱ محل ذخیره اطلاعات
- IndexedDB مرجع: `kandook-local` (نسخه ۲) در مرورگر/وب‌ویو، بدون به‌علاوه سرور.

### ۴.۲ نوع و ساختار دیتابیس
- ۱۰ objectStore که در `src/lib/db.ts` و `src/lib/types.ts` تعریف شده‌اند:
  1. contacts
  2. groups
  3. conversations
  4. campaigns
  5. sims
  6. policies
  7. occasions
  8. sends
  9. settings (فقط رکورد `id='app'`)
  10. audit
- هر استور keyPath `id` دارد. فیلدها در `src/lib/types.ts` مشخص شده‌اند.

### ۴.۳ امنیت ذخیره‌سازی اطلاعات
- **IndexedDB Without Encryption at rest:** بدون رمزنگاری در خود پایگاه.
- **پشتیبان رمزگذاری:** `src/lib/encryptedBackup.ts` AES-GCM با PBKDF2 (salt ۱۶ بایت، IV ۱۲ بایت، ۱۰۰۰۰۰ تکرار SHA‑256، کلید ۲۵۶ بیت) پیاده شده. پسورد کاربر به‌صورت plain درنه نمی‌رود. این یک دسیگن استاندارد است.
- **پشتیبان معمولی:** فایل `kandook-backup-*.json` فایل متنی ساده/شده است و کوچک است.

### ۴.۴ رمزنگاری، پشتیبان‌گیری و بازیابی
- **رمزنگاری:** فقط در قالب پشتیبان رمزگذاری‌شده (AES-GCM).
- **نحوه پشتیبان‌گیری:** در `SettingsPage.tsx` دو دکمه: `داکی‌بکاپ` (JSON ساده) و `پشتیبان رمزگذاری‌شده` (AES-GCM + پسورد).
- **بازیابی:** `importBackup` ساختار `KANDOOK` با نسخه ۲ را بررسی می‌کند، حالا `replaceAll` که wipe می‌کند و دیتا را قرار می‌دهد.

### ۴.۵ ریسک حذف، تکرار یا ازدست‌رفتن اطلاعات
- **حذف:** `resetAll` / `deleteAllData` می‌توانند همه داده‌ها را پاک کنند.
- **تکرار:** `replaceAll` wipe می‌کند؛ اما اگر Import backup به‌عنوان Import یک فایل ambiguous باشد ممکن است نیاز به conflict resolution باشد (در کدوبند fallback نسخ وجود ندارد).
- **ازدست‌رفتن:** IndexedDB فقط در مرورگر/وب‌ویو؛ اگر کاربر داده‌ها را پاک کند یا مرورگر تغییر کند، داده‌ها از بین می‌روند. هیچ sink خارجی نه.

### ۴.۶ محافظت از اطلاعات در به‌روزرسایی
- IndexedDB خالص است و داده‌ها در across sessions باقی می‌مانند. یک بروزرسانی بسته‌بندی PDA (Capacitor) باید در نظر بگیرد:
  - نسخه IndexedDB باید با نسخه کد سازگار باشد (در `db.ts` `DB_VERSION = 2`).
  - حالا داده‌های schema migration صراحتاً پیاده نشده‌اند. اگر در نسخه آینده شمار Structure شود، خطر ازدست‌رفتن داده.

---

## ۵. بررسی کامل UI/UX

### ۵.۱ صفحات / جریان‌ها
- خانه `/` — کارت‌های خلاصه، گفتگوهای اخیر، کمپین بعدی، وضعیت سیم‌کارت، اقدام سریع
- Inbox `/inbox` — تب‌ها: همه / شخصی / کمپین / ارسال‌شده / دسته‌بندی‌نشده / بایگانی، جستجو، unread، دسته‌بندی دستی
- گفتگو `/inbox/:id` — رشته پیام، وضعیت‌ها، ارسال شبیه‌سازی‌شده، دسته‌بندی دستی، بایگانی، حذف
- Compose `/inbox/new` — انتخاب مخاطب، انتخاب سیم‌کارت، تخمین کدهای و segment، اعتبارسنجی
- مخاطبان `/contacts` — جستجو، فیلتر گروه/رضایت/مرتب‌سازی، انتخاب جمعی، کپی‌برداری، مسدود کردن، افزودن/حذف دسته
- ویرایشگر مخاطب `/contacts/new`, `/contacts/:id` — مدل کامل، رضایت، لغو عضویت، یادداشت‌ها، هشدار تکرار
- وارد کردن `/contacts/import` — CSV و XLSX، نگاشت ستون‌ها (با رضایت)، اعتبارسنجی سطری، تکرارها، پیش‌نمایش
- کمپین‌ها `/campaigns` — فیلتر وضعیت، پیشرفت، هشدار انطباق
- جادوگر کمپین `/campaigns/new`, `/campaigns/:id/edit` — ۸ مرحله با اعتبارسنجی و ذخیره مسافرت‌ای
- جزئیات کمپین `/campaigns/:id` — خلاصه، وضعیت صف، آمار، درگاه انطباق، رویدادهای قابل حسابرسی
- مدیریت سیم‌کارت `/sims` — دو سیم‌کارت شبیه‌سازی‌شده، انتخاب، اختصاص، یادآوری شبیه‌سازی
- انطباق اپراتور `/compliance` — سقف روزانه و پنجره ارسال، فقط destined
- تنظیمات `/settings` — پروفایل محلی، منطقه زمانی، سیم‌کارت پیش‌فرض، پشتیبان/بازیابی، پاک کردن، بررسی به‌روزرسایی
- مرکز حریم خصوصی `/privacy` — ذخیره، ارسال نشده‌ها، رویدادهای محلی، حذف
- سبد خروجی `/outbox` — وضعیت پیام‌های خروجی
- مناسبت‌ها `/occasions` — плани‌ها، شبیه‌سازی ارسال مناسبت

### ۵.۲ سادگی استفاده
- خوب برای نسخه اولیه: جریان کمپین ۸ مرحله‌ای است اما واضح است. در راه‌اندازی واقعی با کاربرlosses real مخاطب باید آزمایش شود.

### ۵.۳ طراحی موبایل و واکنش‌گرایی
- ریسپانسیو به‌صورت فارسی/متن‌باز، Bottom nav موبایل کوچک‌نشین، ساید‌بار دسکتوب.
- 문서 اشاره: README به‌روزرسایی‌های responsiveness برای ۳۶۰، ۳۹۰، ۴۱۲، ۱۴۴۰ پیکسل تست شده.

### ۵.۴ سازگاری RTL و فارسی
- اکنون RTL، dir=rtl، Vazirmatn متغیر mounted شده.
- اعداد و شناسه‌ها و شماره‌ها در قالب LTR isolated شده‌اند (مثلاً `formatPhone`).

### ۵.۵ مسیر 실행합니다 کمپین
- شروع → انتخاب سیم‌کارت → پیام → مخاطبان → زمان‌بندی → بررسی → پیام آزمایشی → تأیید نهایی.
- ارسال شبیه‌سازی‌شده، improv شده با `sendMessage` در `AppStore.tsx` که فقطстат‌های محلی را تغییر می‌دهد.

### ۵.۶ مدیریت مخاطبان
- Tags، رضایت، لغو،ीप، تکرارها با `normalizePhone`، گروه‌ها، جستجو.
- وارد کردن CSV/XLSX با اعتبارسنجی سطری و نگاشت ستون‌ها.
- رضایت، در صورتی که ستون رضایت وجود نداشته باشد، به‌صورت بیت pending="pending" است.

### ۵.۷ گزارش‌ها
- گزارش‌ها شبیه‌سازی‌شده هستند و آمار `stats` محلی در کمپین منتشر است.
- مناسبت‌ها در `/outbox` آمده و وضعیت‌های `sent/missed/blocked`.

### ۵.۸ پیام‌های خطا
- در UI، حبس‌های خطا به‌صورت Callout/Toast نمایش داده می‌شوند.
- در `sendMessage` خطا به‌صورت `SendResult.error` and also in campaign events.

### ۵.۹ دسترس‌پذیری
- در README، در دسترس‌پذیری아직 آزمایش نشده و مراجعه mobilize است.

### ۵.۱۰ یکپارچگی طراحی
- تم Tailwind با tokens مشخص شده در `tailwind.config.js`: مرده، شب، سبز، طلایی، حریر، کارت، 행성، خاکستری، سبز، زرد، قرمز.
- یکپارچگی بصری در بسته فارسی عالی.

---

## ۶. آزمون و ضمان کیفیت

### سناریوهای آزمون (برخی فاقد دستگاه واقعی)

| سناریو | وضعیت آزمون در این مرور | توضیح |
|---|---|---|
| قطع اینترنت | شبیه‌سازی شده در کد | ذخیره محلی، صف ارسال در `tick` فقط `isWithinSendWindow` بستگی دارد، بدون شبکه. but `startConversation` is simulated. |
| قطع آنتن / نبود سیم‌کارت | به‌عنوان کد | در مدلسازی سیم‌کارت `check.connection` و `active` بررسی می‌شود، اما پیاده‌سازی ناست. در غیر این صورت fallback می‌شود به stacked `connection: 'inactive'`? در فایل types تعریف شده، but no runtime network check. |
| گوشی دو سیم‌کارته | فاقد دستگاه واقعی | رابط JavaScript با slot/subId آماده، اما اجرایی نیست. در دستگاه real، Titanium کد نیاز دارد. |
| بسته‌شدن ناگهانی برنامه / راه‌اندازی مجدد | فاقد آزمون دستگاه | WebViewوقف شده bolอี؛یه کیegan appropriate و داده‌ها باقی می‌مانند (IndexedDB). اما اجرای کمپین در پس‌زمینه وابسته به WebView lifecycle است و بدون management 연결 می‌شود. |
| پیامک طولانی فارسی | پیاده‌implemented شده اما آزمایش نشده | `smsEstimate` و segment counts را در ComposePage and CampaignWizard دارد، but multi-part send not implemented. |
| ارسال تکراری | پیاده‌implemented شده | `sendMessage` 단순한; فراهم‌سازی duplicate اندازه‌گیری در campaign ومناسبت‌ها. |
| پر بودن حافظه | فاقد آزمون | IndexedDB supports large amounts, pero no pressure test in the project. |
| لغو مجوزها | پیاده‌implemented شده اما آزمایش نشده | `requestSmsPermissions()` در `smsGateway.ts`، `checkPermissions` تعریف شده، اما بدون پل اصلی اجرا نمی‌شود. |
| به‌روزرسایی نسخه برنامه | پیاده‌implemented شده | فقط `checkForUpdate` از `version.json` است.nomraly آپدیت‌ها به‌صورت push نیستند. |

---

## ۷. ارزیابی انتشار

### ۷.۱ خروجی APK و AAB
- **APK:** باطافة_signature شده: `kandook-1.3.0-release.apk` در ریشه پروژه؛ versionCode 5 / versionName "1.3.0".
- **AAB:** در پروژه keine AAB generation config پیدا نشد (فقط Build APK در `build.gradle` و `.github/workflows/build-android-apk.yml`).
- **نام файла:** release APK baseband `apksigner` and `zipalign` valid (build log شما نشان داد).

### ۷.۲ روش امضای اپلیکیشن
- Keystore `android/app/release.keystore`، password‌ها از Environment: `KEYSTORE_PASSWORD`، `KEY_ALIAS`، `KEY_PASSWORD`.
- `android/app/build.gradle` signingConfigs.release: `enableV2Signing true` و `enableV3Signing true` و `minSdk` برای در دسترس بودن v2/v3.

### ۷.۳ مالکیت و نحوه نگهداری کلید امضا
- در کارت پروژ키트، کلیدها در Secrets GitHub Actions و یا در `.github/workflows/build-android-apk.yml` مخفی نگهداری می‌شوند.
- **ریسک:** اگر کلید هرگز ذخیره نشود، امکان انتشار به‌روزرسایی با همان signature وجود ندارد (برای انتشار definite به Keystore دسترسی باقی می‌ماند).
- **پیشنهاد:** حداقل یک copy secure از release keystore (یا مکاندی new key) داشته باشید.

### ۷.۴ امکان به‌روزرسایی امن و حفظ اطلاعات کاربران
- **به‌روزرسایی APK:** با همان keystore ممکن است.
- **حفظ IndexedDB:** با رعایت همان domain/package و WebView URL، داده‌ها باقی می‌مانند (شما در manifestРе할지 않음) 첨부되지 않는다.
- **ریسک:** schema migration نیاز به attention دارد؛ اگر `DB_VERSION` تغییر کند، `onupgradeneeded` باید نوشته شود یا داده‌های قدیمی از بین می‌روند.

### ۷.۵ محدودیت‌های انتشار در مارکت اندروید
- **Marcus Play:** انتشار نیاز به AAB و keystore and policy compliance دارد. با توجه به quyền `READ_SMS`، برنامه ممکن است under review خاص قرار بگیرد (Special SMS permission).
- **قوانین SMA:** با توجه به حقوق ارسال پیامک ممکن است نیاز به تاییدیه‌ها باشد.
- **منبع:** README، به محدودیت‌های مارکتری اشاره نمی‌کند که بهتر است در آستانه انتشار اضافه شود.

---

## وضعیت کلی هر قابلیت

| قابلیت | وضعیت |
|---|---|
| رابط توسعه وب محلی پایدار | پیاده‌implemented شده و تأیید شده |
| ذخیره محلی IndexedDB + bootstrap | پیاده‌implmented شده و تأیید شده |
| مخاطبان، گروه‌ها، رضایت، وارد کردن CSV/XLSX | پیاده‌implmented شده و تأیید شده |
| جادوگر کمپین ۸ مرحله‌ای + درگاه انطباق | پیاده‌implmented شده و تأیید شده |
| ارسال شبیه‌سازی‌شده ( Submitted → Delivered/Failed ) | پیاده‌implmented شده اما آزمایش نشده و فقط شبیه‌سازی |
| رویدادهای smsDelivered / smsFailed (لازم برای native) | پیاده‌implmented شده اما بدون پل اصلی کار نمی‌کند |
| پشتیبان رمزگذاری‌شده AES-GCM | پیاده‌implmented شده و تأیید شده |
| رمزنگاری IndexedDB در REST | پیاده‌implmented نشده (فهمان)(system) |
| ارسال واقعی از سیم‌کارت (SmsManager) | پیاده‌implmented نشده |
| iki سیم‌کارت real + انتخاب اشتراک | پیاده‌implmented نشده |
| اجرای پس‌زمینه reliable + broadcast nhận | پیاده‌implmented نشده |
| به‌روزرسایی from `version.json` | پیاده‌implmented شده |
| آزمایش‌ها (کد) | در `src/lib/campaign.test.ts` و `src/lib/occasions.test.ts` جزئی؛ README ۱۸ تست مرورگر را گزارش داده که ما simulate کرده‌ایم |

---

## گزارش مدیریتی وضعیت فعلی
- پروژه یک demonstrator local-first است که قابلیت‌های 증언یِار (Contacts, Groups, Inbox, Campaign Wizard, Outbox, Settings) را دارد.
- فاقد native SMS implementation است؛ با اینکه در Manifest و کد JavaScript قابلیت مد نظر مشخص است، در بسته واریز نشده است.
- داده‌ها کاملاً در دستگاه remain می‌کنند؛ تنها in-network request یک fetch برای `version.json` است.
- با توجه به این، برای منتشر کردن باید رابطة native SMS پیاده شود.

---

## نقشه معماری فعلی
```
[Browser / WebView Capacitor]
        │
        ├─ React SPA (Vite, single-file)
        │     ├─ IndexedDB (kandook-local, 10 stores)
        │     ├─ AppStore (state + send loop)
        │     ├─ smsGateway.ts (interface only)
        │     ├─ operatorRules.ts (baked rules)
        │     └─ updateService.ts (version.json fetch)
        │
        └─ Android shell (Capacitor)
              ├─ INTERNET, SEND_SMS, READ_PHONE_STATE, READ_SMS
              └─ (no native SMS plugin)
```

---

## نقاط قوت
- local-first، بدون سرور، بدون ارسال داده کاربر به خارج
- پشتیبان رمزنگاری AES-GCM قوی
- UI فارسی RTL با هماهنگی پایین داده شده
- architecturallyโลก，在 قالب یک پوشش Capacitor که به‌روز شود

## ایرادات و ریسک‌های بحرانی
1. **SMS native نه می‌شود:** رابط JavaScript مد نظر است اما بدون Kotlin plugin کار نمی‌کند؛ ارسال واقعی ممکن نیست.
2. ** اجرای پس‌زمینه کمپین:** وابسته به WebView lifecycle، بدون Broadcast Receiver یا WorkManager قابل اعتماد نیست.
3. **permission READ_SMS:** 케미 Permission risk است و ممکن است Play Store under review قرار بگیرد.
4. **کلید امضا:** اگر داده‌های release keystore از بین برود، انتشار به‌روزرسایی با همان signature محال می‌شود.
5. **ساختار دیتابیس بدون migration:** اگر schema تغییر کند ممکن است داده‌های کاربر از بین بروند.
6. **artifact AAB:** فاقد توضیح؛ انتشار official ترجیحاً از AAB باشد.

---

## پیشنهادهای اصلاحی با اولویت‌بندی
1. **P0:** پیاده‌سازی یک پلسم بومی Capacitor به زبان Kotlin با د.githubusercontent `SmsManager`连接ه `TelephonyManager`، `SubscriptionInfo` و برواردهای `SMS_SENT` / `SMS_DELIVERED`.
2. **P0:** ارتباط ارسال با چند-part message و fallback چون کوتاه، در گوشی دو سیم‌کارته.
3. **P1:** ارسال Reliable با WorkManager یا AlarmManager + BroadcastReceiver برای ادامه در حالت پس‌زمینه + مدیریت permission Android ۱۳ به‌بعد.
4. **P1:** schema migration برای IndexedDB (در `db.ts` با `onupgradeneeded`).
5. **P1:** ذخیره 보안 که keystore release در جای امن صیان شود و AAB داشته باشید.
6. **P2:** ذخیره ‌های privacy policy، mechanism توضیح 권한 READ_SMS برای کاربر.
7. **P2:** لینک به料 docs for rules andQs operator limit و دلیل READ_SMS در PR/main.

---

## معماری هدف پیشنهادی
```
[任何 Android]  ← Capacitor shell
   │
   ├─ Kotlin native SMS plugin (SmsSender):
   │     getSimCards(), sendSms(), listInbox(),
   │     requestPermissions()/checkPermissions(),
   │     smsSent / smsFailed / smsDelivered broadcasts
   │
   ├─ WorkManager 기반 캠페인 전송 Queue:
   │     retry, delay, per-SIM throttling, delivery sync
   │
   ├─ Android Keystore Encrypted DB (또는 준)
   │     (IndexedDB ⇒ encrypted local storage on device)
   │
   └─ WebView (React SPA) unchanged as UX layer
        (앞으로도 IndexedDB 사용할 수 있으나 DB 마이그레이션 계획)
```

---

## فهرست اقامه‌های لازم برای نسخه پایدار و قابل انتشار
1. بنا کردن پلاگین بومی Kotlin SMS (P0)
2. پیاده‌سازی ارسال reliabel + پس‌زمینه + permission handling (P0/P1)
3. اداره migration IndexedDB (P1)
4. تأمین keystore + ساخت AAB + Play Store readiness (P1)
5. تست‌های دستگاه واقعی: دو سیم‌کارت، قطع شبکه، قطع آنتن، بسته‌شدن، راه‌اندازی مجدد، پیامک طولانی، ارسال تکراری، لغو مجوز (P2)
6. آزمایش دسترس‌پذیری و رٹل روی دستگاه (P2)
7. مستندات انتشار و توجیه READ_SMS (P2)
