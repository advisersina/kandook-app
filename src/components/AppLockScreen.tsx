import { useRef, useState, type FormEvent } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { Button, Field, Input } from './ui';
import { YarmakMark } from './Brand';
import { normalizePin, verifyPin } from '../lib/appLock';

export function AppLockScreen({
  salt,
  expectedHash,
  onUnlocked,
}: {
  salt: string;
  expectedHash: string;
  onUnlocked: () => void;
}) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const clean = normalizePin(pin);
    if (!clean) {
      setError('رمز را وارد کنید.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const ok = await verifyPin(clean, salt, expectedHash);
      if (ok) {
        setPin('');
        onUnlocked();
      } else {
        setError('رمز اشتباه است. دوباره تلاش کنید.');
        setPin('');
        inputRef.current?.focus();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-gradient-to-br from-forest to-night px-4 py-8">
      <div className="w-full max-w-[360px] rounded-[22px] bg-warm p-5 shadow-[0_24px_60px_-30px_rgba(0,0,0,0.55)]">
        <div className="flex flex-col items-center text-center">
          <YarmakMark size={52} />
          <h1 className="mt-3 text-[22px] font-bold leading-8 text-ink sm:text-[22px]">برنامه قفل است</h1>
          <p className="mt-1 text-[14px] leading-6 text-ink/65 sm:text-[16px]">
            برای دیدن مخاطبان و پیام‌ها، رمز برنامه را وارد کنید.
          </p>
        </div>

        <form onSubmit={(e) => void submit(e)} className="mt-5">
          <Field label="رمز برنامه">
            <Input
              ref={inputRef}
              type="password"
              inputMode="numeric"
              autoComplete="off"
              autoFocus
              value={pin}
              onChange={(e) => {
                setPin(normalizePin(e.target.value));
                if (error) setError('');
              }}
              placeholder="••••"
              className="ltr h-14 text-center text-[22px] tracking-[0.4em]"
              aria-label="رمز برنامه"
              maxLength={6}
            />
          </Field>
          {error && (
            <p className="mt-2 flex items-center gap-1.5 text-[14px] text-error" role="alert">
              <Lock size={13} /> {error}
            </p>
          )}
          <Button type="submit" className="mt-4 h-12 w-full" loading={busy} icon={<ShieldCheck size={17} />}>
            باز کردن برنامه
          </Button>
        </form>

        <p className="mt-4 text-center text-[14px] leading-5 text-muted">
          رمز فقط روی همین دستگاه بررسی می‌شود. اگر رمز را فراموش کردید، رمز قابل بازیابی نیست.
        </p>
      </div>
    </div>
  );
}
