import { describe, expect, it } from 'vitest';
import {
  classify,
  effectiveInbox,
  senderKey,
  legacySenderKey,
  normalizeSenderAddress,
} from './inboxClassifier';
import { migrateConversations, migrateSenderRules } from './inboxMigration';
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

describe('inbox phase 4 scenarios', () => {
  it('keeps every Iranian mobile in personal even with promo or OTP text', () => {
    const promo = classify({ phone: '09129999999', messages: [msg('تخفیف ویژه فروشگاه فقط امروز')] });
    const otp = classify({ phone: '09129999999', messages: [msg('کد تایید شما: ۱۲۳۴۵')] });
    expect(promo.bucket).toBe('personal');
    expect(otp.bucket).toBe('personal');
    expect(otp.priority).toBe(true);
  });

  it('routes a brand sender with promo text to advertising promotional', () => {
    const meta = classify({ phone: 'MyBrand', messages: [msg('تخفیف ویژه جشنواره پایان فصل')] });
    expect(meta.bucket).toBe('advertising');
    expect(meta.advertisingKind).toBe('promotional');
  });

  it('routes a brand sender with service or unknown text to organizational', () => {
    const service = classify({ phone: 'MyBrand', messages: [msg('کد تایید شما: ۱۲۳۴')] });
    const unknown = classify({ phone: 'MyBrand', messages: [msg('سلام')] });
    expect(service.bucket).toBe('organizational');
    expect(unknown.bucket).toBe('organizational');
  });

  it('routes service lines by message content', () => {
    const tx = classify({ phone: '10009999', messages: [msg('کد تایید شما: ۱۲۳۴')] });
    const promo = classify({ phone: '10009999', messages: [msg('تخفیف ویژه جشنواره')] });
    const service = classify({ phone: '10009999', messages: [msg('اطلاعیه قطعی برق فردا')] });
    const unknown = classify({ phone: '10009999', messages: [msg('سلام')] });
    expect(tx.bucket).toBe('organizational');
    expect(promo.bucket).toBe('advertising');
    expect(promo.advertisingKind).toBe('promotional');
    expect(service.bucket).toBe('advertising');
    expect(service.advertisingKind).toBe('service');
    expect(unknown.bucket).toBe('advertising');
    expect(unknown.advertisingKind).toBe('unknown');
  });

  it('treats opt-out footer as bulk marker only', () => {
    const meta = classify({ phone: '10009999', messages: [msg('سلام لغو 11')] });
    expect(meta.signals.join(' ')).toContain('لغو11');
    // bucket decision is not forced to promotional by footer alone
    expect(meta.bucket).toBe('advertising');
  });

  it('gives manual user rules precedence over content', () => {
    const key = senderKey('100060');
    const rules: SenderRule[] = [{ id: 'r1', senderKey: key, bucket: 'personal', createdAt: new Date().toISOString() }];
    const meta = classify({ phone: '100060', messages: [msg('تخفیف ویژه جشنواره')], rules });
    expect(meta.bucket).toBe('personal');
    expect(meta.manual).toBe(true);
    expect(meta.classificationSource).toBe('manual');
  });

  it('uses contact book before prefix heuristics', () => {
    const meta = classify({ phone: '100060', messages: [msg('تخفیف ویژه')], contact: contact({ phone: '100060' }) });
    expect(meta.bucket).toBe('personal');
    expect(meta.classificationSource).toBe('contact');
  });

  it('senderKey uses collision-free prefixes', () => {
    expect(senderKey('09120000101')).toBe('m:09120000101');
    expect(senderKey('MyBrand')).toBe('s:brand:mybrand');
    expect(senderKey('100060')).toBe('s:num:100060');
    expect(senderKey('abc!')).toBe('s:brand:abc!');
  });

  it('normalizes brand sender display name', () => {
    const res = normalizeSenderAddress('MyBrand');
    expect(res?.phone).toBe('MyBrand');
    expect(res?.displayName).toBe('MyBrand');
  });

  it('effectiveInbox fills metadata for legacy conversations', () => {
    const c = conversation('09120000101', 'سلام');
    const meta = effectiveInbox(c, [contact()]);
    expect(meta.bucket).toBe('personal');
    expect(meta.signals.length).toBeGreaterThan(0);
  });

  it('migrates legacy sender rules to new keys and keeps bucket', () => {
    const conv = conversation('MyBrand', 'سلام', { senderDisplayName: 'MyBrand' });
    const oldRule: SenderRule = { id: 'r_old', senderKey: legacySenderKey('MyBrand'), bucket: 'personal', createdAt: new Date().toISOString() };
    const mig = migrateSenderRules([conv], [oldRule]);
    expect(mig.changed).toBe(true);
    expect(mig.rules.length).toBe(1);
    expect(mig.rules[0].senderKey).toBe(senderKey('MyBrand'));
    expect(mig.rules[0].bucket).toBe('personal');
    expect(mig.rules[0].senderName).toBeTruthy();
  });

  it('migrates conversations and preserves manual bucket', () => {
    const conv = conversation('100060', 'کد تایید: ۱۲۳۴', {
      inbox: {
        bucket: 'personal',
        classificationSource: 'manual',
        confidence: 1,
        signals: ['دسته‌بندی دستی کاربر'],
        manual: true,
        advertisingKind: null,
        priority: false,
        priorityManual: null,
        priorityReasons: [],
      },
    });
    const oldRule: SenderRule = { id: 'r_old', senderKey: legacySenderKey('100060'), bucket: 'personal', createdAt: new Date().toISOString() };
    const rules = migrateSenderRules([conv], [oldRule]).rules;
    const out = migrateConversations([conv], [], rules);
    expect(out.conversations[0].inbox?.bucket).toBe('personal');
    expect(out.conversations[0].inbox?.manual).toBe(true);
    expect(out.conversations[0].senderDisplayName).toBeNull();
  });

  it('migrates brand sender display name', () => {
    const conv = conversation('MyBrand', 'سلام', { senderDisplayName: 'MyBrand' });
    const out = migrateConversations([conv], [], []);
    expect(out.conversations[0].phone).toBe('MyBrand');
    expect(out.conversations[0].senderDisplayName).toBe('MyBrand');
  });
});