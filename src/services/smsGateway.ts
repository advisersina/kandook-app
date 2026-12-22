import { Capacitor, registerPlugin } from '@capacitor/core';
import { normalizeDeviceSims } from '../lib/simSelection';

/**
 * پل بومی ارسال و خواندن پیامک.
 * ارسال با SmsManager و اشتراک انتخاب‌شده انجام می‌شود.
 * خواندن صندوق ورودی فقط وقتی انجام می‌شود که یارمک اپ پیش‌فرض پیامک باشد و مجوز READ_SMS داده شده باشد.
 */

export interface DeviceSim {
  id?: string;
  label?: string;
  slotIndex: number;
  carrierName: string;
  displayName: string;
  subscriptionId: number;
  number: string;
}

export interface DeviceSms {
  deviceId?: string;
  phoneNumber: string;
  body: string;
  date: number;
}

export interface SmsEvent {
  phoneNumber: string;
  subscriptionId: number;
  attemptId?: string | null;
  messageId?: string | null;
  recipientId?: string | null;
  campaignId?: string | null;
  partIndex?: number;
  totalParts?: number;
  resultCode?: number;
  error?: string;
}

export interface SmsSendMeta {
  attemptId?: string;
  messageId?: string;
  recipientId?: string;
  campaignId?: string;
}

export interface SmsSendResult {
  submitted: boolean;
  partCount: number;
}

export interface SmsReceivedEvent {
  received?: boolean;
}

interface SmsSenderPlugin {
  getSimCards(): Promise<{ sims: DeviceSim[]; fallbackDefault?: boolean }>;
  sendSms(options: {
    phoneNumber: string;
    message: string;
    subscriptionId?: number;
    attemptId?: string;
    messageId?: string;
    recipientId?: string;
    campaignId?: string;
  }): Promise<{ submitted: boolean; partCount?: number }>;
  isDefaultSmsApp(): Promise<{ isDefault: boolean; packageName?: string }>;
  openDefaultSmsSettings(): Promise<void>;
  listInbox(options: { limit: number }): Promise<{ messages: DeviceSms[] }>;
  drainPendingInbox(): Promise<{ messages: DeviceSms[] }>;
  requestPermissions(): Promise<{ sms?: string; phone?: string }>;
  checkPermissions(): Promise<{ sms?: string; phone?: string }>;
  addListener(
    eventName: 'smsSent' | 'smsFailed' | 'smsDelivered' | 'smsPartSent' | 'smsPartDelivered',
    cb: (data: SmsEvent) => void,
  ): Promise<{ remove: () => void }>;
  addListener(
    eventName: 'smsReceived',
    cb: (data: SmsReceivedEvent) => void,
  ): Promise<{ remove: () => void }>;
}

const SmsSender = registerPlugin<SmsSenderPlugin>('SmsSender');

export const isNativeApp = (): boolean => Capacitor.isNativePlatform();

const sentListeners = new Set<(data: SmsEvent) => void>();
const deliveryListeners = new Set<(data: SmsEvent) => void>();
const failureListeners = new Set<(data: SmsEvent) => void>();
const partSentListeners = new Set<(data: SmsEvent) => void>();
const partDeliveredListeners = new Set<(data: SmsEvent) => void>();
const smsReceivedListeners = new Set<(data: SmsReceivedEvent) => void>();
let listenersReady = false;

function emit<T>(set: Set<(data: T) => void>, data: T) {
  set.forEach((cb) => cb(data));
}

function initListeners() {
  if (listenersReady || !isNativeApp()) return;
  listenersReady = true;
  void SmsSender.addListener('smsSent', (d) => emit(sentListeners, d));
  void SmsSender.addListener('smsDelivered', (d) => emit(deliveryListeners, d));
  void SmsSender.addListener('smsFailed', (d) => emit(failureListeners, d));
  void SmsSender.addListener('smsPartSent', (d) => emit(partSentListeners, d));
  void SmsSender.addListener('smsPartDelivered', (d) => emit(partDeliveredListeners, d));
  void SmsSender.addListener('smsReceived', (d) => emit(smsReceivedListeners, d));
}

export function onSmsSent(cb: (data: SmsEvent) => void): () => void {
  initListeners();
  sentListeners.add(cb);
  return () => sentListeners.delete(cb);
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

/** Fires when the native receiver stored a new incoming SMS. */
export function onSmsReceived(cb: (data: SmsReceivedEvent) => void): () => void {
  initListeners();
  smsReceivedListeners.add(cb);
  return () => smsReceivedListeners.delete(cb);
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
  if (!isNativeApp()) return normalizeDeviceSims([], true);
  try {
    // Ask for permissions once; denial is not an error. The list falls back to «پیشفرض».
    try {
      await requestSmsPermissions();
    } catch {
      // Ignore permission errors; getSimCards returns the fallback option.
    }
    const res = await SmsSender.getSimCards();
    return normalizeDeviceSims(res?.sims ?? [], Boolean(res?.fallbackDefault));
  } catch {
    return normalizeDeviceSims([], true);
  }
}

export async function isDefaultSmsApp(): Promise<boolean> {
  if (!isNativeApp()) return false;
  try {
    const res = await SmsSender.isDefaultSmsApp();
    return Boolean(res?.isDefault);
  } catch {
    return false;
  }
}

export async function openDefaultSmsSettings(): Promise<void> {
  if (!isNativeApp()) throw new Error('این کار فقط در برنامه اندروید ممکن است.');
  await SmsSender.openDefaultSmsSettings();
}

export async function readDeviceInbox(limit = 200): Promise<DeviceSms[]> {
  if (!isNativeApp()) throw new Error('خواندن صندوق گوشی فقط در برنامه اندروید ممکن است.');
  const res = await SmsSender.listInbox({ limit });
  return res.messages ?? [];
}

/** Drains messages that the native receiver saved while the web view was closed. */
export async function drainPendingDeviceSms(): Promise<DeviceSms[]> {
  if (!isNativeApp()) return [];
  const res = await SmsSender.drainPendingInbox();
  return res.messages ?? [];
}

export async function sendSms(
  subscriptionId: number | null,
  phoneNumber: string,
  message: string,
  meta?: SmsSendMeta,
): Promise<SmsSendResult> {
  if (!isNativeApp()) {
    throw new Error('ارسال پیامک فقط در نسخه اندروید کار می‌کند.');
  }
  const granted = await requestSmsPermissions();
  if (!granted) throw new Error('دسترسی ارسال پیامک و خواندن وضعیت تلفن داده نشده است.');
  const payload: Parameters<SmsSenderPlugin['sendSms']>[0] = {
    phoneNumber,
    message,
    attemptId: meta?.attemptId,
    messageId: meta?.messageId,
    recipientId: meta?.recipientId,
    campaignId: meta?.campaignId,
  };
  if (subscriptionId != null && subscriptionId >= 0) payload.subscriptionId = subscriptionId;
  const res = await SmsSender.sendSms(payload);
  return { submitted: Boolean(res?.submitted), partCount: res?.partCount ?? 1 };
}

export function operatorFromCarrier(carrier: string): 'همراه اول' | 'ایرانسل' | 'سایر' {
  const c = carrier.toUpperCase();
  if (c.includes('MCI') || c.includes('همراه') || c.includes('TCI')) return 'همراه اول';
  if (c.includes('IRANCELL') || c.includes('ایرانسل') || c.includes('MTN')) return 'ایرانسل';
  return 'سایر';
}
