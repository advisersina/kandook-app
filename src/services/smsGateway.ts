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
  error?: string;
}

interface SmsSenderPlugin {
  getSimCards(): Promise<{ sims: DeviceSim[] }>;
  sendSms(options: { phoneNumber: string; message: string; subscriptionId: number }): Promise<{ submitted: boolean }>;
  listInbox(options: { limit: number }): Promise<{ messages: DeviceSms[] }>;
  requestPermissions(): Promise<{ sms?: string; phone?: string }>;
  checkPermissions(): Promise<{ sms?: string; phone?: string }>;
  addListener(eventName: 'smsSent' | 'smsFailed' | 'smsDelivered', cb: (data: SmsEvent) => void): Promise<{ remove: () => void }>;
}

const SmsSender = registerPlugin<SmsSenderPlugin>('SmsSender');

export const isNativeApp = (): boolean => Capacitor.isNativePlatform();

const deliveryListeners = new Set<(data: SmsEvent) => void>();
const failureListeners = new Set<(data: SmsEvent) => void>();
let listenersReady = false;

function initListeners() {
  if (listenersReady || !isNativeApp()) return;
  listenersReady = true;
  void SmsSender.addListener('smsDelivered', (d) => deliveryListeners.forEach((cb) => cb(d)));
  void SmsSender.addListener('smsFailed', (d) => failureListeners.forEach((cb) => cb(d)));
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

export async function requestSmsPermissions(): Promise<boolean> {
  if (!isNativeApp()) return false;
  try {
    const res = await SmsSender.requestPermissions();
    return res?.sms === 'granted';
  } catch {
    return false;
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

export async function sendSms(subscriptionId: number, phoneNumber: string, message: string): Promise<void> {
  if (!isNativeApp()) {
    throw new Error('ارسال پیامک فقط در نسخه اندروید کار می‌کند.');
  }
  const granted = await requestSmsPermissions();
  if (!granted) throw new Error('دسترسی ارسال پیامک داده نشده است.');
  await SmsSender.sendSms({ phoneNumber, message, subscriptionId });
}

export function operatorFromCarrier(carrier: string): 'همراه اول' | 'ایرانسل' | 'سایر' {
  const c = carrier.toUpperCase();
  if (c.includes('MCI') || c.includes('همراه') || c.includes('TCI')) return 'همراه اول';
  if (c.includes('IRANCELL') || c.includes('ایرانسل') || c.includes('MTN')) return 'ایرانسل';
  return 'سایر';
}
