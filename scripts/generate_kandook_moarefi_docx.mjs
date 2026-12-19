import {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  AlignmentType, Footer, PageNumber, WidthType,
} from 'docx';
import fs from 'node:fs';

const FONT = 'Tahoma';
const DEFAULT_SIZE = 22;

function rtlParagraph(text, options = {}) {
  const runs = Array.isArray(text)
    ? text.map((t) => new TextRun({ text: t, font: FONT, size: options.size ?? DEFAULT_SIZE, bold: options.bold, color: options.color }))
    : [new TextRun({ text, font: FONT, size: options.size ?? DEFAULT_SIZE, bold: options.bold, color: options.color })];
  return new Paragraph({
    bidirectional: true,
    alignment: AlignmentType.LEFT, // flipped to physical right in bidi
    spacing: { after: options.after ?? 120, line: options.line ?? 276 },
    children: runs,
  });
}

function heading(text, level = 1) {
  const sizes = { 1: 32, 2: 26, 3: 22 };
  return new Paragraph({
    bidirectional: true,
    alignment: AlignmentType.LEFT,
    spacing: { before: level === 1 ? 320 : 240, after: 120 },
    children: [new TextRun({ text, font: FONT, size: sizes[level] ?? 22, bold: true, color: level === 1 ? '1F3864' : '2E5496' })],
  });
}

function bullet(text) {
  return new Paragraph({
    bidirectional: true,
    alignment: AlignmentType.LEFT,
    spacing: { after: 80, line: 276 },
    indent: { right: 360 },
    children: [new TextRun({ text: '• ' + text, font: FONT, size: DEFAULT_SIZE })],
  });
}

function makeTable(headers, rows, widths) {
  const headerRow = new TableRow({
    children: headers.map((h, i) => new TableCell({
      children: [new Paragraph({ bidirectional: true, alignment: AlignmentType.LEFT, children: [new TextRun({ text: h, font: FONT, size: DEFAULT_SIZE, bold: true, color: 'FFFFFF' })] })],
      shading: { fill: '2E5496' },
      width: { size: widths?.[i] ?? 2000, type: WidthType.DXA },
    })),
  });
  const dataRows = rows.map((r) => new TableRow({
    children: r.map((c, i) => new TableCell({
      children: [new Paragraph({ bidirectional: true, alignment: AlignmentType.LEFT, children: [new TextRun({ text: String(c), font: FONT, size: DEFAULT_SIZE })] })],
      width: { size: widths?.[i] ?? 2000, type: WidthType.DXA },
    })),
  }));
  return new Table({
    rows: [headerRow, ...dataRows],
    width: { size: widths ? widths.reduce((a, b) => a + b, 0) : 9000, type: WidthType.DXA },
    layout: 'fixed',
  });
}

function footer() {
  return new Footer({
    children: [
      new Paragraph({
        bidirectional: true,
        alignment: AlignmentType.CENTER,
        children: [
          new TextRun({ text: 'صفحه ', font: FONT, size: 18 }),
          new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 18 }),
        ],
      }),
    ],
  });
}

const doc = new Document({
  sections: [{
    properties: { page: { margin: { top: 1000, bottom: 1000, left: 900, right: 900 } } },
    footers: { default: footer() },
    children: [
      heading('معرفی کامل محصول کندوک', 1),
      rtlParagraph('کندوک (نام پیشین: مکدان) یک اپلیکیشن اندروید برای مدیریت حرفه‌ای پیامک، مخاطبان و کمپین‌های پیامکی است. رابط کاربری کاملاً فارسی و راست‌به‌چپ است. همه داده‌ها به صورت محلی در IndexedDB دستگاه ذخیره می‌شوند و هیچ سرور یا حساب کاربری لازم نیست.'),

      heading('مقدمه و هدف محصول', 2),
      rtlParagraph('هدف کندوک این است که یک فرد یا تیم بتواند پیامک‌ها، مخاطبان و کمپین‌های پیامکی خود را به صورت محلی و ایمن مدیریت کند. ارسال واقعی پیامک فقط در نسخه اندروید ممکن است؛ نسخه وب برای مدیریت، تست و پشتیبان‌گیری استفاده می‌شود.'),

      heading('برای چه کسی است', 2),
      bullet('کاربرانی که می‌خواهند پیامک‌های شخصی و کاری را جدا و مرتب نگه دارند.'),
      bullet('کسب‌وکارهای کوچک برای ارسال کمپین‌های پیامکی با کنترل هزینه و رضایت.'),
      bullet('کسانی که به حریم خصوصی و ذخیره محلی داده اهمیت می‌دهند.'),

      heading('نمای کلی رابط و صفحات', 2),
      rtlParagraph('ناوبری اصلی ثابت و پنج‌تبی است: خانه، مخاطبان، کمپین‌ها، گزارش‌ها، تنظیمات. در دسکتاپ نوار کناری تاشو همان پنج مورد و ابزارهای کنترل را نشان می‌دهد.'),
      makeTable(
        ['مسیر', 'توضیح'],
        [
          ['/ (خانه)', 'سه صندوق پیام، پیام‌های مهم، آخرین پیام‌ها، کمپین و سیم‌کارت'],
          ['/inbox', 'صندوق پیام با تب‌های همه، مهم، شخصی، سازمانی، تبلیغاتی و خدماتی، بایگانی‌شده'],
          ['/inbox/new', 'ارسال پیام شخصی (فقط در اندروید ارسال واقعی)'],
          ['/contacts', 'مخاطبان با گروه، برچسب، موردعلاقه، رضایت، فیلتر و خروجی'],
          ['/contacts/import', 'ورود گروهی CSV و XLSX'],
          ['/campaigns', 'کمپین‌ها و صف ماندگار'],
          ['/campaigns/new', 'ویزارد هشت‌مرحله‌ای کمپین (وارد کردن فایل، بازه ردیف، سقف روزانه، رضایت، تست)'],
          ['/campaigns/:id', 'جزئیات کمپین، صف گیرندگان و رویدادها'],
          ['/archive', 'بایگانی نتایج ناموفق با خروجی XLSX/CSV/TXT و تلاش دوباره کنترل‌شده'],
          ['/reports', 'گزارش‌های واقعی از پایگاه داده و سهم روزانه سیم‌کارت'],
          ['/sims', 'سیم‌کارت‌های دستگاه، خط پیش‌فرض و سهم روزانه بخش پیامک'],
          ['/compliance', 'قواعد اپراتور و فهرست سراسری عدم ارسال'],
          ['/settings', 'پشتیبان JSON و رمزگذاری‌شده، بازیابی، حذف داده'],
          ['/privacy', 'حریم خصوصی، تاریخچه فعالیت محلی و وضعیت داده'],
          ['/guide', 'راهنمای کاربر'],
        ],
        [2600, 5900],
      ),

      heading('مدیریت صندوق پیامک', 2),
      rtlParagraph('صندوق پیامک با سه دسته اصلی کار می‌کند: شخصی، سازمانی، تبلیغاتی و خدماتی. دسته «پیام‌های مهم» یک نمای جداگانه روی هر سه صندوق است، نه دسته چهارم.'),
      bullet('تب «همه»: همه گفتگوها بدون بایگانی.'),
      bullet('تب «مهم»: گفتگوهایی که نشانه‌های متن آن‌ها را مهم پیشنهاد کرده‌اند.'),
      bullet('تب‌های «شخصی»، «سازمانی»، «تبلیغاتی و خدماتی»: سه صندوق اصلی.'),
      bullet('تب «بایگانی‌شده»: گفتگوهای بایگانی‌شده.'),

      heading('قواعد دسته‌بندی و فیلتر زیرنوع', 2),
      rtlParagraph('ترتیب دسته‌بندی: قاعده دستی کاربر، مخاطب ذخیره‌شده، شماره موبایل شخصی، نام تجاری یا خط سرویسی، سایر فرستنده‌ها.'),
      bullet('همه شماره‌های موبایل ایران حتی با متن تبلیغاتی یا کد تأیید در صندوق شخصی می‌مانند.'),
      bullet('فرستنده با نام تجاری با متن تبلیغاتی به صندوق تبلیغاتی و خدماتی می‌رود؛ با متن خدماتی یا نامشخص به سازمانی می‌رود.'),
      bullet('خطوط ۱۰۰۰، ۲۰۰۰، ۳۰۰۰، ۵۰۰۰، ۰۲۱ و کدهای کوتاه بر پایه متن به سازمانی یا صندوق تبلیغاتی و خدماتی با زیرنوع خدماتی/تبلیغاتی/نامشخص می‌روند.'),
      bullet('«لغو ۱۱» نشانه تبلیغاتی بودن نیست و فقط نشانه ارسال انبوه ثبت می‌شود.'),
      rtlParagraph('در تب «تبلیغاتی و خدماتی» فیلتر خدماتی/تبلیغاتی/نامشخص موجود است. هر گفتگو برچسب زیرنوع دارد.'),

      heading('انتقال به سازمانی، بازگردانی و انتقال گروهی', 2),
      bullet('دکمه «انتقال به سازمانی» روی هر گفتگوی تبلیغاتی موجود است.'),
      bullet('به‌طور پیش‌فرض قاعده‌ای برای همین فرستنده ذخیره می‌شود تا پیام‌های بعدی هم سازمانی شوند.'),
      bullet('انتقال گروهی با «انتخاب چندتایی» و دکمه «انتقال انتخاب‌شده‌ها به سازمانی» امکان‌پذیر است.'),
      bullet('بازگردانی انتقال آخر با دکمه «بازگردانی» انجام می‌شود (undoMove).'),
      bullet('دلیل دسته‌بندی هر گفتگو در رابط نمایش داده می‌شود.'),

      heading('مدیریت قواعد فرستنده', 2),
      rtlParagraph('قواعده فرستنده در مودال «قواعد فرستنده» مدیریت می‌شوند. قواعده دستی کاربر در مهاجرت حفظ می‌شوند. قواعد به کلیدهای بدون تداخل (m:، s:num:، s:brand:، s:raw:) منتقل می‌شوند.'),
      bullet('افزودن قاعده جدید برای یک فرستنده.'),
      bullet('ویرایش یا حذف قاعده موجود.'),
      bullet('انتقال به سازمانی به‌طور پیش‌فرض قاعده «از این پس» ذخیره می‌کند.'),

      heading('جست‌وجو و گفتگو', 2),
      bullet('جستجوی نام، شماره، دسته یا متن پیام در صندوق.'),
      bullet('نمای گفتگو برای هر فرستنده با پیام‌های مرتبط.'),
      bullet('نوشتن پیام شخصی (فقط در اندروید ارسال واقعی).'),
      bullet('پیگیری شخصی و یادآوری.'),

      heading('پشتیبان‌گیری و مهاجرت داده', 2),
      bullet('پشتیبان ساده JSON و پشتیبان رمزگذاری‌شده AES-GCM با کلید مشتق‌شده از عبارت عبور.'),
      bullet('بازیابی پشتیبان و حذف داده در تنظیمات.'),
      bullet('مهاجرت قواعد قدیمی به کلیدهای جدید بدون تداخل.'),
      bullet('قواعده دستی کاربر حفظ می‌شوند؛ نام نمایشی فرستنده ذخیره می‌شود.'),
      bullet('گفتگوهای قبلی بدون دست‌زدن به قواعد دستی دوباره دسته‌بندی می‌شوند.'),
      bullet('پشتیبان‌های قبلی سازگار می‌مانند.'),

      heading('بخش پیامک‌های گوشی', 2),
      rtlParagraph('در نسخه اندروید دکمه «پیامک‌های گوشی» صندوق گوشی را می‌خواند و به صندوق کندوک اضافه می‌کند. در نسخه وب این دکمه با داده نمونه (۸ پیامک با فرستنده‌های مختلف) کار می‌کند تا تست کامل ممکن باشد.'),
      bullet('نیاز به مجوزهای READ_SMS و READ_PHONE_STATE در اندروید.'),
      bullet('در وب داده نمونه است، نه پیامک واقعی.'),

      heading('امنیت و حریم خصوصی', 2),
      bullet('همه داده‌ها محلی و روی همان دستگاه (IndexedDB).'),
      bullet('هیچ سرور، حساب کاربری، تحلیلگر یا همگام‌سازی ابری.'),
      bullet('پشتیبان رمزگذاری‌شده AES-GCM با کلید مشتق‌شده از عبارت عبور.'),
      bullet('قفل اپ با PIN (فقط هش ذخیره می‌شود).'),
      bullet('صفحه حریم خصوصی و تاریخچه فعالیت محلی.'),

      heading('نصب و استفاده', 2),
      bullet('نسخه وب: https://kandook-web-jmcbez.freebuff.site (بدون نصب، در مرورگر).'),
      bullet('نسخه اندروید: APK دیباگ با minSdk 26 (اندروید ۸+).'),
      bullet('ساخت: npm run build، npx cap sync android، gradle assembleDebug.'),
      bullet('در مرورگر ارسال واقعی پیامک ممکن نیست؛ کمپین‌های در حال اجرا متوقف (pause) می‌شوند و ناموفق علامت نمی‌خورند.'),

      heading('محدودیت‌ها و کارهای آینده', 2),
      bullet('پایگاه داده هنوز IndexedDB است، نه SQLite/Room.'),
      bullet('نقش «اپلیکیشن پیش‌فرض پیامک» و جریان Role Request پیاده‌سازی نشده است.'),
      bullet('تست ارسال و تحویل روی گوشی واقعی، دو سیم‌کارت، گزارش‌های OEM و بازیابی پس از ریست گوشی انجام نشده است.'),
      bullet('سیاست‌های گوگل‌پلی برای READ_SMS و نقش پیش‌فرض پیامک باید پیش از انتشار بررسی شود.'),
      bullet('خواندن صندوق پیامک گوشی به مجوز و API دستگاه وابسته است و در همه گوشی‌ها یکسان نیست.'),
      bullet('گزارش تحویل فقط وقتی ثبت می‌شود که گوشی یا اپراتور آن را برگرداند.'),
      bullet('در اندروید ۸ تا ۱۱ ارسال از سیم‌کارت غیرپیش‌فرض پشتیبانی نمی‌شود؛ اندروید ۱۲ یا بالاتر لازم است.'),
      bullet('سقف روزانه سیم‌کارت یک تخمین قابل ویرایش بر حسب بخش پیامک است، نه سقف تأییدشده اپراتور.'),
    ],
  }],
});

const out = '/workspace/chats/c0cc5f303ca37cf13ac2ca04/KANDOOK-MOAREFI-FA.docx';
const buffer = await Packer.toBuffer(doc);
fs.writeFileSync(out, buffer);
console.log('DOCX written to', out);
