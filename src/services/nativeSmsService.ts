import { Capacitor, registerPlugin } from '@capacitor/core';

export interface NativeSim {
  slotIndex: number;
  carrierName: string;
  displayName: string;
  subscriptionId: number;
  number: string;
}

export interface SendSmsResult {
  submitted: boolean;
}

export interface SmsSenderPlugin {
  getSimCards(): Promise<{ sims: NativeSim[] }>;
  sendSms(options: { phoneNumber: string; message: string; subscriptionId: number }): Promise<SendSmsResult>;
  requestPermissions(): Promise<{ sms?: string; phone?: string }>;
  checkPermissions(): Promise<{ sms?: string; phone?: string }>;
  addListener(
    eventName: 'smsSent' | 'smsFailed' | 'smsDelivered',
    listenerFunc: (data: { phoneNumber: string; subscriptionId: number; error?: string }) => void,
  ): Promise<{ remove: () => void }>;
}

const SmsSender = registerPlugin<SmsSenderPlugin>('SmsSender');

export const isNative = (): boolean => Capacitor.isNativePlatform();

export async function requestSmsPermissions(): Promise<boolean> {
  if (!isNative()) return true;
  try {
    const res = await SmsSender.requestPermissions();
    return res?.sms === 'granted' || res?.sms === 'prompt-with-rationale' ? true : (res?.sms === 'granted');
  } catch {
    return false;
  }
}

export async function getNativeSims(): Promise<NativeSim[]> {
  if (!isNative()) {
    // Mock fallback for desktop browser
    return [
      { slotIndex: 0, carrierName: 'شبیه‌ساز', displayName: 'SIM 1', subscriptionId: 1, number: '' },
      { slotIndex: 1, carrierName: 'شبیه‌ساز', displayName: 'SIM 2', subscriptionId: 2, number: '' },
    ];
  }
  const res = await SmsSender.getSimCards();
  return res.sims ?? [];
}

export async function sendNativeSms(phoneNumber: string, message: string, subscriptionId: number): Promise<SendSmsResult> {
  if (!isNative()) {
    // Mock: simulate success after short delay
    await new Promise((r) => setTimeout(r, 300));
    if (Math.random() < 0.05) throw new Error('mock_send_failed');
    return { submitted: true };
  }
  return SmsSender.sendSms({ phoneNumber, message, subscriptionId });
}

export function onSmsEvent(
  event: 'smsSent' | 'smsFailed' | 'smsDelivered',
  cb: (data: { phoneNumber: string; subscriptionId: number; error?: string }) => void,
): () => void {
  if (!isNative()) return () => {};
  let handle: { remove: () => void } | null = null;
  void SmsSender.addListener(event, cb).then((h) => {
    handle = h;
  });
  return () => {
    void handle?.remove();
  };
}

export { SmsSender };