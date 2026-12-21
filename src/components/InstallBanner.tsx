import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Download, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function InstallBanner() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    if (Capacitor.isNativePlatform()) return;
    const dismissed = localStorage.getItem('kandook-install-dismissed') === '1';
    if (dismissed) return;

    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) return;

    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    setIsIOS(ios);
    setVisible(true);

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  if (!visible) return null;

  const dismiss = () => {
    localStorage.setItem('kandook-install-dismissed', '1');
    setVisible(false);
  };

  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    const choice = await deferred.userChoice;
    if (choice.outcome === 'accepted') {
      setVisible(false);
    }
    setDeferred(null);
  };

  return (
    <div
      dir="rtl"
      className="mb-5 w-full"
      role="region"
      aria-label="نصب اپلیکیشن"
    >
      <div className="flex items-start gap-3 rounded-[15px] border border-evergreen/20 bg-card px-4 py-3 shadow-card">
        <Download size={18} className="mt-0.5 shrink-0 text-evergreen" />
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold text-ink">نصب اپلیکیشن یارمک روی گوشی</p>
          {isIOS ? (
            <p className="mt-1 text-[14px] leading-6 text-muted">
              در Safari دکمه Share را بزنید و سپس Add to Home Screen را انتخاب کنید.
            </p>
          ) : deferred ? (
            <p className="mt-1 text-[14px] leading-6 text-muted">
              برای دسترسی سریع‌تر، یارمک را روی صفحهٔ اصلی نصب کنید.
            </p>
          ) : (
            <p className="mt-1 text-[14px] leading-6 text-muted">
              اگر گزینهٔ نصب نمایش داده نشد، از منوی مرورگر Add to Home Screen را انتخاب کنید.
            </p>
          )}
          {!isIOS && deferred && (
            <button
              type="button"
              onClick={install}
              className="mt-2 inline-flex min-h-[44px] items-center justify-center rounded-[12px] bg-forest px-4 py-2 text-[14px] font-medium text-white"
            >
              نصب
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="بستن"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-[12px] text-muted hover:bg-warm hover:text-ink"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}