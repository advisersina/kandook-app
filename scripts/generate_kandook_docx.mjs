import {
  Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell,
  AlignmentType, BorderStyle, WidthType, Footer, PageNumber, NumberFormat,
} from 'docx';
import fs from 'node:fs';

const FONT = 'Tahoma';
const DEFAULT_SIZE = 22; // half-points (11pt)

function rtlParagraph(text, options = {}) {
  const runs = Array.isArray(text)
    ? text.map((t) => new TextRun({ text: t, font: FONT, size: options.size ?? DEFAULT_SIZE, bold: options.bold, color: options.color }))
    : [new TextRun({ text, font: FONT, size: options.size ?? DEFAULT_SIZE, bold: options.bold, color: options.color })];
  return new Paragraph({
    bidirectional: true,
    alignment: AlignmentType.LEFT,
    spacing: { after: options.after ?? 120, line: options.line ?? 276 },
    children: runs,
    ...options.extra,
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
    alignment: AlignmentType.LEFT,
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

export { rtlParagraph, heading, bullet, makeTable, footer, FONT, DEFAULT_SIZE };

// ---- Shenasnameh content ----
const doc = new Document({
  sections: [{
    properties: { page: { margin: { top: 1000, bottom: 1000, left: 900, right: 900 } } },
    footers: { default: footer() },
    children: [
      heading('شناسنامه نرم‌افزار کندوک', 1),
      rtlParagraph('نام محصول: کندوک (نام پیشین: مکدان)', { bold: true }),
      rtlParagraph('نام اپلیکیشن: یارمک (Yarmak)'),
      rtlParagraph('شناسه بسته (Application ID): ir.kandook.app'),
      rtlParagraph('نسخه فعلی: 2.0.0-beta.1 (versionCode 6)'),
      rtlParagraph('پلتفرم‌ها: اندروید (minSdk 26، targetSdk 35، compileSdk 37) و وب (Vite build)'),

      heading('تاریخچه نسخه‌ها', 2),
      makeTable(
        ['نسخه', 'versionCode', 'توضیح'],
        [
          ['2.0.0-beta.1', '6', 'ارتقای پلتفرم پیامک، صندوق هوشمند، کمپین و گزارش‌ها'],
          ['1.3.0', 'مشخص نشده', 'نسخه پایدار پیش از ارتقا (checkpoint)'],
          ['1.0.0', 'مشخص نشده', 'نسخه اولیه (package.json)'],
        ],
        [1800, 1800, 4900],
      ),

      heading('پشته فنی', 2),
      makeTable(
        ['بخش', 'فناوری'],
        [
          ['فرانت‌اند', 'Vite 5، React 18، TypeScript، React Router 6 (HashRouter)، Tailwind CSS 3، Lucide'],
          ['فونت', 'Vazirmatn (bundled)'],
          ['موبایل', 'Capacitor 9.2 (Android)'],
          ['ذخیره‌سازی', 'IndexedDB نسخه ۳ (نام kandook-local)'],
          ['Excel/CSV', 'SheetJS (xlsx)'],
          ['تست', 'Vitest 2.1 (14 فایل، 104 تست)'],
          ['ساخت', 'tsc --noEmit + vite build + strip-crossorigin'],
        ],
        [2200, 6300],
      ),

      heading('ساختار ماژول‌های اصلی', 2),
      makeTable(
        ['مسیر', 'توضیح'],
        [
          ['/ (خانه)', 'سه صندوق پیام، پیام‌های مهم، آخرین پیام‌ها، کمپین و سیم‌کارت'],
          ['/inbox', 'صندوق پیام با تب‌های همه، مهم، شخصی، سازمانی، تبلیغاتی و خدماتی، بایگانی'],
          ['/inbox/new', 'ارسال پیام شخصی'],
          ['/contacts', 'مخاطبان با گروه، برچسب، موردعلاقه، رضایت، فیلتر و خروجی'],
          ['/contacts/import', 'ورود گروهی CSV و XLSX'],
          ['/campaigns', 'کمپین‌ها و صف ماندگار'],
          ['/campaigns/new', 'ویزارد هشت‌مرحله‌ای کمپین'],
          ['/campaigns/:id', 'جزئیات کمپین، صف گیرندگان و رویدادها'],
          ['/archive', 'بایگانی نتایج ناموفق با خروجی XLSX/CSV/TXT و تلاش دوباره'],
          ['/reports', 'گزارش‌های واقعی از پایگاه داده و سهم روزانه سیم‌کارت'],
          ['/sims', 'سیم‌کارت‌های دستگاه، خط پیش‌فرض و سهم روزانه'],
          ['/compliance', 'قواعد اپراتور و فهرست سراسری عدم ارسال'],
          ['/settings', 'پشتیبان JSON و رمزگذاری‌شده، بازیابی، حذف داده'],
          ['/privacy', 'حریم خصوصی، تاریخچه فعالیت محلی و وضعیت داده'],
          ['/guide', 'راهنمای کاربر'],
        ],
        [2600, 5900],
      ),

      heading('ذخیره‌سازی داده', 2),
      bullet('همه داده‌ها در IndexedDB محلی با نام kandook-local (نسخه ۳) روی همان دستگاه می‌مانند.'),
      bullet('انبارهای نسخه ۳: campaignRecipients، sendAttempts، archiveEvents، suppression، senderRules، quotaLedger.'),
      bullet('پشتیبان ساده JSON و پشتیبان رمزگذاری‌شده AES-GCM با کلید مشتق‌شده از عبارت عبور.'),
      bullet('هیچ سرور، حساب کاربری، تحلیلگر یا همگام‌سازی ابری وجود ندارد.'),

      heading('مجوزهای اندروید', 2),
      makeTable(
        ['مجوز', 'کاربرد'],
        [
          ['INTERNET', 'دسترسی شبکه (در صورت نیاز)'],
          ['READ_PHONE_STATE', 'شناسایی سیم‌کارت‌ها'],
          ['READ_SMS', 'خواندن صندوق پیامک گوشی'],
          ['SEND_SMS', 'ارسال پیامک'],
        ],
        [2600, 5900],
      ),

      heading('وضعیت تست و ساخت', 2),
      bullet('typecheck: موفق (tsc --noEmit).'),
      bullet('تست: 14 فایل، 104 تست، همه موفق (Vitest).'),
      bullet('ساخت: موفق (vite build).'),
      bullet('APK دیباگ: android/app/build/outputs/apk/debug/app-debug.apk.'),

      heading('استقرار وب', 2),
      bullet('آدرس production: https://kandook-web-jmcbez.freebuff.site'),
      bullet('آدرس preview: https://kandook-web-jmcbez-preview.freebuff.site'),
      bullet('میزبان: Cloudflare Workers (static assets).'),
      bullet('بدون سرور یا سرویس بیرونی وابسته؛ داده‌ها در IndexedDB مرورگر.'),

      heading('محدودیت‌های شناخته‌شده', 2),
      bullet('پایگاه داده هنوز IndexedDB است، نه SQLite/Room.'),
      bullet('نقش «اپلیکیشن پیش‌فرض پیامک» و جریان Role Request پیاده‌سازی نشده است.'),
      bullet('تست ارسال و تحویل روی گوشی واقعی، دو سیم‌کارت، گزارش‌های OEM و بازیابی پس از ریست گوشی انجام نشده است.'),
      bullet('سیاست‌های گوگل‌پلی برای READ_SMS و نقش پیش‌فرض پیامک باید پیش از انتشار بررسی شود.'),
      bullet('خواندن صندوق پیامک گوشی به مجوز و API دستگاه وابسته است و در همه گوشی‌ها یکسان نیست.'),
      bullet('گزارش تحویل فقط وقتی ثبت می‌شود که گوشی یا اپراتور آن را برگرداند.'),
      bullet('در اندروید ۸ تا ۱۱ ارسال از سیم‌کارت غیرپیش‌فرض پشتیبانی نمی‌شود؛ اندروید ۱۲ یا بالاتر لازم است.'),
    ],
  }],
});

const out = '/workspace/chats/c0cc5f303ca37cf13ac2ca04/KANDOOK-SHENASNAMEH-FA.docx';
const buffer = await Packer.toBuffer(doc);
fs.writeFileSync(out, buffer);
console.log('DOCX written to', out);
