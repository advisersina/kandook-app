import { describe, expect, it } from 'vitest';
import { classify, effectiveInbox, senderKey } from './inboxClassifier';
import type { Contact, Conversation, SenderRule, SmsMessage } from './types';

const msg = (body: string, direction: 'in' | 'out' = 'in'): SmsMessage => ({
  id: 'm1',
  direction,
  body,
  at: new Date().toISOString(),
  status: direction === 'in' ? 'received' : 'submitted',
  simId: null,
  campaignId: null,
});

const contact = (patch: Partial<Contact> = {}): Contact => ({
  id: 'ct_1',
  firstName: 'سارا',
  lastName: 'احمدی',
  phone: '09120000101',
  city: '',
  business: '',
  groupId: null,
  createdAt: new Date().toISOString(),
  source: 'manual',
  consent: 'granted',
  consentDate: null,
  unsubscribed: false,
  unsubscribedAt: null,
  notes: '',
  ...patch,
});

const conversation = (phone: string, body: string, patch: Partial<Conversation> = {}): Conversation => ({
  id: 'cnv_1',
  phone,
  name: phone,
  contactId: null,
  category: 'uncategorized',
  archived: false,
  unread: 1,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  messages: [msg(body)],
  ...patch,
});

describe('inbox classifier', () => {
  it('uses the contact book before prefix heuristics', () => {
    const meta = classify({
      phone: '09120000101',
      messages: [msg('تخفیف ویژه فروشگاه فقط امروز')],
      contact: contact({ favorite: true }),
    });
    expect(meta.bucket).toBe('personal');
    expect(meta.classificationSource).toBe('contact');
    expect(meta.priority).toBe(true);
    expect(meta.priorityReasons).toContain('مخاطب موردعلاقه');
  });

  it('does not classify a short code as organizational from the prefix alone', () => {
    const meta = classify({ phone: '10009999', messages: [msg('پیام اطلاع‌رسانی عمومی')] });
    expect(meta.bucket).toBe('advertising');
    expect(meta.signals.join(' ')).toContain('شماره کوتاه');
  });

  it('keeps Iranian mobile numbers in personal and marks OTP text as priority', () => {
    const meta = classify({ phone: '09129999999', messages: [msg('کد تایید شما: ۱۲۳۴۵')] });
    expect(meta.bucket).toBe('personal');
    expect(meta.priority).toBe(true);
    expect(meta.priorityReasons.join(' ')).toContain('اعتبار فرستنده تأیید نشده');
  });

  it('keeps a campaign-style promo from being priority by default', () => {
    const meta = classify({ phone: '10009999', messages: [msg('تخفیف ویژه جشنواره پایان فصل')] });
    expect(meta.bucket).toBe('advertising');
    expect(meta.priority).toBe(false);
  });

  it('applies a stored user correction over content heuristics', () => {
    const rules: SenderRule[] = [
      { id: 'r1', senderKey: senderKey('100060'), bucket: 'personal', createdAt: new Date().toISOString() },
    ];
    const meta = classify({ phone: '100060', messages: [msg('کد تایید: ۱۲۳۴')], rules });
    expect(meta.bucket).toBe('personal');
    expect(meta.classificationSource).toBe('manual');
    expect(meta.manual).toBe(true);
  });

  it('keeps advertising out of priority when the user removes it manually', () => {
    const meta = classify({
      phone: '10009999',
      messages: [msg('تخفیف ویژه جشنواره')],
      priorityManual: false,
    });
    expect(meta.priority).toBe(false);
  });

  it('fills metadata for legacy conversations on read', () => {
    const c = conversation('09120000101', 'سلام');
    const meta = effectiveInbox(c, [contact()]);
    expect(meta.bucket).toBe('personal');
    expect(meta.signals.length).toBeGreaterThan(0);
  });
});
