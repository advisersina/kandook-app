import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * پل بومی ارسال و خواندن پیامک.
 * ارسال با SmsManager و اشتراک انتخاب‌شده انجام می‌شود.
 * هیچ سروری در میان نیست.
 */

export interface DeviceSim {
  slotIndex: number;
  carrierName: string;
  displayName: string;
  subscriptionId: number;
  number: string;
}

export interface DeviceSms {
  phoneNumber: string;
  body: string;
  date: number;
}

export interface SmsEvent {
  phoneNumber: string;
  subscriptionId: number;
  attemptId?: string | null;
  recipientId?: string | null;
  campaignId?: string | null;
  partIndex?: number;
  totalParts?: number;
  resultCode?: number;
  error?: string;
}

export interface SmsSendMeta {
  attemptId?: string;
  recipientId?: string;
  campaignId?: string;
}

export interface SmsSendResult {
  submitted: boolean;
  partCount: number;
}

interface SmsSenderPlugin {
  getSimCards(): Promise<{ sims: DeviceSim[] }>;
  sendSms(options: {
    phoneNumber: string;
    message: string;
    subscriptionId: number;
    attemptId?: string;
    recipientId?: string;
    campaignId?: string;
  }): Promise<{ submitted: boolean; partCount?: number }>;
  listInbox(options: { limit: number }): Promise<{ messages: DeviceSms[] }>;
  requestPermissions(): Promise<{ sms?: string; phone?: string }>;
  checkPermissions(): Promise<{ sms?: string; phone?: string }>;
  addListener(
    eventName: 'smsSent' | 'smsFailed' | 'smsDelivered' | 'smsPartSent' | 'smsPartDelivered',
    cb: (data: SmsEvent) => void,
  ): Promise<{ remove: () => void }>;
}

const SmsSender = registerPlugin<SmsSenderPlugin>('SmsSender');

export const isNativeApp = (): boolean => Capacitor.isNativePlatform();

const deliveryListeners = new Set<(data: SmsEvent) => void>();
const failureListeners = new Set<(data: SmsEvent) => void>();
const partSentListeners = new Set<(data: SmsEvent) => void>();
const partDeliveredListeners = new Set<(data: SmsEvent) => void>();
let listenersReady = false;

function emit(set: Set<(data: SmsEvent) => void>, data: SmsEvent) {
  set.forEach((cb) => cb(data));
}

function initListeners() {
  if (listenersReady || !isNativeApp()) return;
  listenersReady = true;
  void SmsSender.addListener('smsDelivered', (d) => emit(deliveryListeners, d));
  void SmsSender.addListener('smsFailed', (d) => emit(failureListeners, d));
  void SmsSender.addListener('smsPartSent', (d) => emit(partSentListeners, d));
  void SmsSender.addListener('smsPartDelivered', (d) => emit(partDeliveredListeners, d));
}

export function onSmsDelivered(cb: (data: SmsEvent) => void): () => void {
  initListeners();
  deliveryListeners.add(cb);
  return () => deliveryListeners.delete(cb);
}

export function onSmsFailed(cb: (data: SmsEvent) => void): () => void {
  initListeners();
  failureListeners.add(cb);
  return () => failureListeners.delete(cb);
}

export function onSmsPartSent(cb: (data: SmsEvent) => void): () => void {
  initListeners();
  partSentListeners.add(cb);
  return () => partSentListeners.delete(cb);
}

export function onSmsPartDelivered(cb: (data: SmsEvent) => void): () => void {
  initListeners();
  partDeliveredListeners.add(cb);
  return () => partDeliveredListeners.delete(cb);
}

export async function requestSmsPermissions(): Promise<boolean> {
  if (!isNativeApp()) return false;
  try {
    const res = await SmsSender.requestPermissions();
    return res?.sms === 'granted' && res?.phone === 'granted';
  } catch {
    return false;
  }
}

export async function checkSmsPermissions(): Promise<{ sms: boolean; phone: boolean }> {
  if (!isNativeApp()) return { sms: false, phone: false };
  try {
    const res = await SmsSender.checkPermissions();
    return { sms: res?.sms === 'granted', phone: res?.phone === 'granted' };
  } catch {
    return { sms: false, phone: false };
  }
}

export async function getDeviceSims(): Promise<DeviceSim[]> {
  if (!isNativeApp()) return [];
  const granted = await requestSmsPermissions();
  if (!granted) return [];
  const res = await SmsSender.getSimCards();
  return res.sims ?? [];
}

export async function readDeviceInbox(limit = 100): Promise<DeviceSms[]> {
  if (!isNativeApp()) return [];
  const granted = await requestSmsPermissions();
  if (!granted) return [];
  const res = await SmsSender.listInbox({ limit });
  return res.messages ?? [];
}

export async function sendSms(
  subscriptionId: number,
  phoneNumber: string,
  message: string,
  meta?: SmsSendMeta,
): Promise<SmsSendResult> {
  if (!isNativeApp()) {
    throw new Error('ارسال پیامک فقط در نسخه اندروید کار می‌کند.');
  }
  const granted = await requestSmsPermissions();
  if (!granted) throw new Error('دسترسی ارسال پیامک و خواندن وضعیت تلفن داده نشده است.');
  const res = await SmsSender.sendSms({
    phoneNumber,
    message,
    subscriptionId,
    attemptId: meta?.attemptId,
    recipientId: meta?.recipientId,
    campaignId: meta?.campaignId,
  });
  return { submitted: Boolean(res?.submitted), partCount: res?.partCount ?? 1 };
}

export function operatorFromCarrier(carrier: string): 'همراه اول' | 'ایرانسل' | 'سایر' {
  const c = carrier.toUpperCase();
  if (c.includes('MCI') || c.includes('همراه') || c.includes('TCI')) return 'همراه اول';
  if (c.includes('IRANCELL') || c.includes('ایرانسل') || c.includes('MTN')) return 'ایرانسل';
  return 'سایر';
}
