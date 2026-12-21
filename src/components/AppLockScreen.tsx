import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { Button, Field, Input } from './ui';
import { YarmakMark } from './Brand';
import { normalizePin, readLockout, recordFailedAttempt, resetLockout, verifyPinDetailed } from '../lib/appLock';

export function AppLockScreen({
  salt,
  expectedHash,
  onUnlocked,
  onUpgrade,
}: {
  salt: string;
  expectedHash: string;
  onUnlocked: () => void;
  onUpgrade?: (next: { salt: string; hash: string }) => void;
}) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [lockedUntil, setLockedUntil] = useState(() => {
    const state = readLockout();
    return state.lockedUntil > Date.now() ? state.lockedUntil : 0;
  });
  const [now, setNow] = useState(() => Date.now());
  const inputRef = useRef<HTMLInputElement>(null);
  const remainingSec = Math.ceil(Math.max(0, lockedUntil - now) / 1000);
  const locked = remainingSec > 0;

  useEffect(() => {
    if (!locked) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [locked, lockedUntil]);

  useEffect(() => {
    if (locked) inputRef.current?.blur();
    else inputRef.current?.focus();
  }, [locked]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || locked) return;
    const clean = normalizePin(pin);
    if (!clean) {
      setError('رمز را وارد کنید.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await verifyPinDetailed(clean, salt, expectedHash);
      if (result.ok) {
        resetLockout();
        setPin('');
        setLockedUntil(0);
        if (result.upgraded) onUpgrade?.(result.upgraded);
        onUnlocked();
      } else {
        const state = recordFailedAttempt();
        setLockedUntil(state.lockedUntil);
        setNow(Date.now());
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
              disabled={locked}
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
          {locked ? (
            <p className="mt-2 flex items-center gap-1.5 text-[14px] leading-6 text-error" role="alert">
              <Lock size={13} className="shrink-0" /> رمز اشتباه است. لطفاً{' '}
              {remainingSec.toLocaleString('fa-IR')} ثانیه صبر کنید و دوباره تلاش کنید.
            </p>
          ) : (
            error && (
              <p className="mt-2 flex items-center gap-1.5 text-[14px] text-error" role="alert">
                <Lock size={13} /> {error}
              </p>
            )
          )}
          <Button
            type="submit"
            className="mt-4 h-12 w-full"
            loading={busy}
            disabled={locked}
            icon={<ShieldCheck size={17} />}
          >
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
