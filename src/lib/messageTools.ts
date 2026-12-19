import type { AppSettings, MessageSnippet } from './types';

export const DEFAULT_MESSAGE_TEMPLATES: MessageSnippet[] = [
  {
    id: 'tpl_reminder',
    title: 'یادآوری',
    text: 'سلام، یادآوری کوتاه: لطفاً در زمان هماهنگ‌شده با ما در تماس باشید. سپاس.',
  },
  {
    id: 'tpl_thanks',
    title: 'تشکر',
    text: 'سلام، از همراهی و اعتماد شما سپاسگزاریم.',
  },
  {
    id: 'tpl_followup',
    title: 'پیگیری',
    text: 'سلام، درباره درخواست قبلی‌تان پیگیری می‌کنم. اگر اطلاعات بیشتری لازم است بفرمایید.',
  },
];

export const DEFAULT_QUICK_REPLIES: MessageSnippet[] = [
  { id: 'qr_yes', title: 'بله', text: 'بله' },
  { id: 'qr_checking', title: 'در حال بررسی', text: 'در حال بررسی هستم و به‌زودی پاسخ می‌دهم.' },
  { id: 'qr_later', title: 'یک ساعت دیگر', text: 'تا یک ساعت دیگر پاسخ می‌دهم.' },
  { id: 'qr_thanks', title: 'سپاس', text: 'سپاس از پیام شما.' },
];

export function resolveMessageTools(settings: AppSettings): {
  templates: MessageSnippet[];
  quickReplies: MessageSnippet[];
  autoSignature: boolean;
} {
  return {
    templates: settings.messageTemplates ?? DEFAULT_MESSAGE_TEMPLATES,
    quickReplies: settings.quickReplies ?? DEFAULT_QUICK_REPLIES,
    autoSignature: settings.autoSignature ?? true,
  };
}

/** Builds the exact text that will be sent. The signature is appended only once. */
export function buildFinalMessage(body: string, signature: string, autoSignature: boolean): string {
  const core = body.trim();
  if (!core) return '';
  const sign = signature.trim();
  if (!autoSignature || !sign) return core;
  if (core === sign || core.endsWith(`\n${sign}`)) return core;
  return `${core}\n${sign}`;
}

/** Inserts a template or quick reply at the cursor and returns the next caret position. */
export function insertTextAtCursor(
  text: string,
  snippet: string,
  start?: number | null,
  end?: number | null,
): { text: string; caret: number } {
  const clean = snippet.trim();
  const length = text.length;
  const from = Math.max(0, Math.min(start ?? length, length));
  const to = Math.max(from, Math.min(end ?? from, length));
  if (!clean) return { text, caret: to };
  const before = text.slice(0, from);
  const after = text.slice(to);
  const prefix = before && !/\s$/.test(before) ? ' ' : '';
  const suffix = after && !/^\s/.test(after) ? ' ' : '';
  const inserted = `${prefix}${clean}${suffix}`;
  return { text: `${before}${inserted}${after}`, caret: (before + inserted).length };
}
