import { describe, expect, it } from 'vitest';
import type { Contact, Conversation, SmsMessage } from './types';
import { filterNewInboxMessages, mapDeviceInboxMessages } from './deviceInbox';
import { isOptOutMessage } from './inboxClassifier';
import { planOptOut } from './optOut';

const at = '2026-12-22T10:00:00.000Z';
const msg = (body: string): SmsMessage => ({
  id: 'm1',
  direction: 'in',
  body,
  at,
  status: 'received',
  simId: null,
  campaignId: null,
});

const conversation = (phone: string, messages: SmsMessage[]): Conversation => ({
  id: 'c1',
  phone,
  name: phone,
  contactId: null,
  category: 'uncategorized',
  archived: false,
  unread: messages.length,
  createdAt: at,
  updatedAt: at,
  messages,
});

describe('mapDeviceInboxMessages', () => {
  it('keeps valid messages and preserves brand sender names', () => {
    const mapped = mapDeviceInboxMessages([
      { phoneNumber: ' 09121234567 ', body: '  سلام  ', date: 1000 },
      { phoneNumber: 'بانک ملت', body: 'موجودی حساب', date: 2000 },
      { phoneNumber: '', body: 'بدون فرستنده', date: 3000 },
      { phoneNumber: '09351234567', body: '   ', date: 4000 },
    ]);
    expect(mapped).toEqual([
      { phoneNumber: '09121234567', body: 'سلام', date: 1000 },
      { phoneNumber: 'بانک ملت', body: 'موجودی حساب', date: 2000 },
    ]);
  });

  it('normalizes international mobile numbers to the local format', () => {
    const mapped = mapDeviceInboxMessages([
      { phoneNumber: '+98 912 123 4567', body: 'کد ورود', date: 1000 },
      { phoneNumber: '00989121234567', body: 'کد ورود', date: 1001 },
    ]);
    expect(mapped.map((m) => m.phoneNumber)).toEqual(['09121234567', '09121234567']);
  });

  it('routes a received «لغو ۱۱» message to the opt-out path', () => {
    const [row] = mapDeviceInboxMessages([{ phoneNumber: '+989121234567', body: ' لطفاً لغو ۱۱ ', date: 1000 }]);
    expect(row.phoneNumber).toBe('09121234567');
    expect(row.body).toBe('لطفاً لغو ۱۱');
    expect(isOptOutMessage(row.body)).toBe(true);

    const contact: Contact = {
      id: 'ct_1',
      firstName: 'سارا',
      lastName: 'احمدی',
      phone: '09121234567',
      city: '',
      business: '',
      groupId: null,
      createdAt: at,
      source: 'manual',
      consent: 'granted',
      consentDate: null,
      unsubscribed: false,
      unsubscribedAt: null,
      notes: '',
    };
    const plan = planOptOut({
      sender: row.phoneNumber,
      text: row.body,
      contacts: [contact],
      suppression: [],
      now: new Date(row.date),
    });
    expect(plan?.changed).toBe(true);
    expect(plan?.changedContact?.unsubscribed).toBe(true);
    expect(plan?.addedSuppression?.source).toBe('opt_out');
  });

  it('does not add the same device message twice in one batch', () => {
    const mapped = mapDeviceInboxMessages([
      { phoneNumber: '09121234567', body: 'کد تأیید: ۱۲۳۴', date: 1000 },
      { phoneNumber: '+989121234567', body: 'کد تأیید: ۱۲۳۴', date: 1000 },
      { phoneNumber: '09121234567', body: 'کد تأیید: ۱۲۳۴', date: 1001 },
    ]);
    expect(mapped).toHaveLength(2);
  });
});

describe('filterNewInboxMessages', () => {
  it('skips messages that already exist in a conversation', () => {
    const messages = mapDeviceInboxMessages([
      { phoneNumber: '09121234567', body: 'پیام تکراری', date: Date.parse(at) },
      { phoneNumber: '09121234567', body: 'پیام تازه', date: Date.parse(at) + 5000 },
      { phoneNumber: 'بانک ملت', body: 'موجودی حساب', date: 2000 },
    ]);
    const fresh = filterNewInboxMessages(messages, [conversation('09121234567', [msg('پیام تکراری')])]);
    expect(fresh.map((m) => m.body)).toEqual(['پیام تازه', 'موجودی حساب']);
  });
});
