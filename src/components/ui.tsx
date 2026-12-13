import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

/* ---------------------------------- Buttons --------------------------------- */

type ButtonVariant = 'primary' | 'secondary' | 'gold' | 'ghost' | 'danger' | 'outline';
type ButtonSize = 'sm' | 'md' | 'lg';

const buttonVariants: Record<ButtonVariant, string> = {
  primary: 'bg-forest text-white hover:bg-evergreen active:bg-night border border-transparent',
  secondary: 'bg-softgold/45 text-forest hover:bg-softgold/65 border border-softgold/70',
  gold: 'bg-gold text-night hover:bg-[#B9964F] border border-transparent',
  ghost: 'bg-transparent text-ink hover:bg-forest/5 border border-transparent',
  danger: 'bg-error text-white hover:bg-[#9E3C3C] border border-transparent',
  outline: 'bg-card text-forest border border-[#CFCBBB] hover:border-evergreen hover:bg-warm',
};

const buttonSizes: Record<ButtonSize, string> = {
  sm: 'h-10 px-3.5 text-[13px] gap-1.5 rounded-[11px]',
  md: 'h-12 px-5 text-[14.5px] gap-2 rounded-btn',
  lg: 'h-13 px-6 text-[15px] gap-2 rounded-btn min-h-[52px]',
};

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  loading,
  icon,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: React.ReactNode;
}) {
  return (
    <button
      {...rest}
      disabled={rest.disabled || loading}
      className={`inline-flex items-center justify-center font-medium transition select-none
        disabled:opacity-45 disabled:cursor-not-allowed ${buttonVariants[variant]} ${buttonSizes[size]} ${className}`}
    >
      {loading ? <Spinner /> : icon}
      <span className="truncate">{children}</span>
    </button>
  );
}

export function IconButton({
  className = '',
  children,
  label,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      {...rest}
      aria-label={label}
      title={label}
      className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] text-evergreen
        hover:bg-forest/6 active:bg-forest/10 transition ${className}`}
    >
      {children}
    </button>
  );
}

export function Spinner({ className = '' }: { className?: string }) {
  return (
    <span
      className={`inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent ${className}`}
      aria-hidden
    />
  );
}

/* ----------------------------------- Surfaces -------------------------------- */

export function Card({
  className = '',
  children,
  as: As = 'div',
  ...rest
}: React.HTMLAttributes<HTMLDivElement> & { as?: React.ElementType }) {
  return (
    <As {...rest} className={`card ${className}`}>
      {children}
    </As>
  );
}

export function SectionTitle({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3 mb-3">
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
        {subtitle && <p className="text-xs text-muted mt-0.5 leading-6">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

/* ----------------------------------- Badges ---------------------------------- */

type Tone = 'neutral' | 'success' | 'warning' | 'error' | 'info' | 'gold' | 'forest';

const tones: Record<Tone, string> = {
  neutral: 'bg-[#EFEDE4] text-ink/75 border-[#E2DED0]',
  success: 'bg-success/10 text-success border-success/25',
  warning: 'bg-warning/10 text-warning border-warning/25',
  error: 'bg-error/10 text-error border-error/25',
  info: 'bg-evergreen/8 text-evergreen border-evergreen/20',
  gold: 'bg-gold/12 text-[#8A6B2C] border-gold/30',
  forest: 'bg-forest text-white border-forest',
};

export function Badge({
  tone = 'neutral',
  children,
  icon,
  className = '',
}: {
  tone?: Tone;
  children: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-5 whitespace-nowrap ${tones[tone]} ${className}`}
    >
      {icon}
      {children}
    </span>
  );
}

export function Dot({ tone = 'neutral' }: { tone?: Tone }) {
  const map: Record<Tone, string> = {
    neutral: 'bg-muted',
    success: 'bg-success',
    warning: 'bg-warning',
    error: 'bg-error',
    info: 'bg-evergreen',
    gold: 'bg-gold',
    forest: 'bg-forest',
  };
  return <span className={`h-1.5 w-1.5 rounded-full ${map[tone]}`} aria-hidden />;
}

/* ----------------------------------- Forms ----------------------------------- */

export function Field({
  label,
  hint,
  error,
  required,
  children,
  htmlFor,
  className = '',
}: {
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
  htmlFor?: string;
  className?: string;
}) {
  return (
    <div className={`mb-4 ${className}`}>
      <label htmlFor={htmlFor} className="label">
        {label}
        {required && <span className="text-error mr-1">*</span>}
      </label>
      {children}
      {error ? (
        <p className="mt-1.5 text-xs text-error leading-5">{error}</p>
      ) : hint ? (
        <p className="mt-1.5 text-xs text-muted leading-6">{hint}</p>
      ) : null}
    </div>
  );
}

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(
  function Input({ className = '', invalid, ...rest }, ref) {
    return <input ref={ref} {...rest} className={`field ${invalid ? 'border-error' : ''} ${className}`} />;
  },
);

export const TextArea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }
>(function TextArea({ className = '', invalid, rows = 4, ...rest }, ref) {
  return <textarea ref={ref} rows={rows} {...rest} className={`field-area ${invalid ? 'border-error' : ''} ${className}`} />;
});

export function Select({ className = '', children, ...rest }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...rest} className={`field pl-2 pl-8 appearance-none bg-no-repeat ${className}`} style={{ backgroundImage: 'none' }}>
      {children}
    </select>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder = 'جستجو…',
  className = '',
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <div className={`relative ${className}`}>
      <svg
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      >
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.2-3.2" />
      </svg>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="field pr-10 pl-3 text-[14px]"
      />
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-start justify-between gap-4 py-2 text-right"
    >
      <span className="min-w-0">
        <span className="block text-[14px] font-medium text-ink">{label}</span>
        {description && <span className="block text-xs text-muted leading-6 mt-0.5">{description}</span>}
      </span>
      <span
        className={`mt-1 relative h-6 w-11 shrink-0 rounded-full transition ${checked ? 'bg-evergreen' : 'bg-[#D4D0C2]'}`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-all ${checked ? 'right-0.5' : 'right-[22px]'}`}
        />
      </span>
    </button>
  );
}

export function Checkbox({
  checked,
  onChange,
  label,
  className = '',
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={`flex cursor-pointer items-start gap-2.5 ${className}`}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 h-[18px] w-[18px] shrink-0 appearance-none rounded-[5px] border border-[#C9C4B4] bg-card
                   checked:border-forest checked:bg-forest relative
                   after:absolute after:inset-0 after:m-auto after:h-[9px] after:w-[5px] after:rotate-45
                   after:border-b-2 after:border-l-2 after:border-white after:opacity-0 checked:after:opacity-100"
      />
      <span className="text-[13px] leading-6 text-ink/90">{label}</span>
    </label>
  );
}

/* ---------------------------------- Feedback -------------------------------- */

export function Callout({
  tone = 'info',
  title,
  children,
  icon,
  className = '',
}: {
  tone?: Tone;
  title?: string;
  children?: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}) {
  const map = {
    info: 'bg-evergreen/[0.055] border-evergreen/15 text-ink',
    warning: 'bg-warning/[0.07] border-warning/25 text-ink',
    success: 'bg-success/[0.07] border-success/25 text-ink',
    error: 'bg-error/[0.07] border-error/25 text-ink',
    neutral: 'bg-warm border-[#E4E0D2] text-ink',
    gold: 'bg-gold/10 border-gold/25 text-ink',
    forest: 'bg-forest text-white border-forest',
  } as const;
  const iconColor = {
    info: 'text-evergreen',
    warning: 'text-warning',
    success: 'text-success',
    error: 'text-error',
    neutral: 'text-muted',
    gold: 'text-[#8A6B2C]',
    forest: 'text-softgold',
  } as const;
  return (
    <div className={`rounded-[14px] border p-3.5 ${map[tone]} ${className}`}>
      <div className="flex gap-2.5">
        <span className={`mt-0.5 shrink-0 ${iconColor[tone]}`}>
          {icon ?? <Info size={17} strokeWidth={1.9} />}
        </span>
        <div className="min-w-0 flex-1">
          {title && <p className="text-[13.5px] font-semibold mb-0.5">{title}</p>}
          {children && <div className="text-[12.5px] leading-6 opacity-90">{children}</div>}
        </div>
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-forest/[0.06] text-evergreen">
        {icon ?? <Info size={24} strokeWidth={1.6} />}
      </div>
      <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
      {description && <p className="mt-1.5 max-w-sm text-[13px] leading-7 text-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="card p-6 text-center">
      <AlertTriangle className="mx-auto mb-3 text-error" size={26} strokeWidth={1.7} />
      <p className="text-[14px] font-medium">خطایی رخ داد</p>
      <p className="mt-1 text-[13px] text-muted leading-6">{message}</p>
      {onRetry && (
        <Button variant="outline" size="sm" className="mt-4" onClick={onRetry}>
          تلاش دوباره
        </Button>
      )}
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-xl bg-[#E9E5D8] ${className}`} />;
}

export function Progress({ value, tone = 'forest' }: { value: number; tone?: 'forest' | 'gold' | 'success' }) {
  const bg = tone === 'gold' ? 'bg-gold' : tone === 'success' ? 'bg-success' : 'bg-evergreen';
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E4E0D2]" role="progressbar" aria-valuenow={value}>
      <div className={`h-full rounded-full ${bg} transition-all duration-500`} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

/* ----------------------------------- Modal ---------------------------------- */

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  size = 'md',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;
  const width = size === 'sm' ? 'sm:max-w-sm' : size === 'lg' ? 'sm:max-w-2xl' : 'sm:max-w-lg';
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true">
      <button className="absolute inset-0 bg-night/45 animate-fade backdrop-blur-[2px]" aria-label="بستن" onClick={onClose} />
      <div
        className={`relative flex max-h-[92dvh] w-full flex-col rounded-t-[22px] border-t border-[#E4E0D2] bg-card shadow-sheet
          animate-rise sm:rounded-card sm:border sm:shadow-card ${width}`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[#EDE9DC] px-4 py-3.5">
          <h3 className="text-[15px] font-semibold">{title}</h3>
          <IconButton label="بستن" onClick={onClose} className="-ml-2">
            <X size={18} />
          </IconButton>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">{children}</div>
        {footer && <div className="border-t border-[#EDE9DC] px-4 py-3 safe-bottom">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'تأیید',
  tone = 'danger',
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  tone?: 'danger' | 'primary';
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClose}>
            انصراف
          </Button>
          <Button
            variant={tone === 'danger' ? 'danger' : 'primary'}
            className="flex-1"
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirmLabel}
          </Button>
        </div>
      }
    >
      <p className="text-[13.5px] leading-7 text-ink/85">{description}</p>
    </Modal>
  );
}

/* ----------------------------------- Toast ---------------------------------- */

type ToastKind = 'success' | 'error' | 'info';
interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}
const ToastCtx = createContext<{ notify: (message: string, kind?: ToastKind) => void }>({ notify: () => {} });
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const notify = useCallback((message: string, kind: ToastKind = 'success') => {
    const id = Date.now() + Math.random();
    setItems((prev) => [...prev, { id, kind, message }]);
    setTimeout(() => setItems((prev) => prev.filter((t) => t.id !== id)), 3600);
  }, []);
  const value = useMemo(() => ({ notify }), [notify]);
  return (
    <ToastCtx.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex flex-col items-center gap-2 px-4 sm:bottom-6">
        {items.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto flex w-full max-w-sm items-center gap-2.5 rounded-[14px] bg-night px-4 py-3 text-white shadow-lg animate-rise"
            role="status"
          >
            {t.kind === 'success' ? (
              <CheckCircle2 size={17} className="text-softgold shrink-0" />
            ) : t.kind === 'error' ? (
              <AlertTriangle size={17} className="text-[#F0A5A5] shrink-0" />
            ) : (
              <Info size={17} className="text-softgold shrink-0" />
            )}
            <span className="text-[13px] leading-6">{t.message}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------------------------------- Tabs ------------------------------------ */

export function SegmentedTabs({
  tabs,
  value,
  onChange,
  scrollable = true,
}: {
  tabs: { key: string; label: string; count?: number }[];
  value: string;
  onChange: (key: string) => void;
  scrollable?: boolean;
}) {
  return (
    <div className={`flex gap-1.5 ${scrollable ? 'overflow-x-auto no-scrollbar' : ''}`} role="tablist">
      {tabs.map((t) => {
        const active = t.key === value;
        return (
          <button
            key={t.key}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.key)}
            className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-medium transition
              ${active ? 'bg-forest text-white' : 'bg-card text-ink/75 border border-[#E4E0D2] hover:border-evergreen/40'}`}
          >
            {t.label}
            {typeof t.count === 'number' && (
              <span className={`ltr text-[10.5px] ${active ? 'text-softgold' : 'text-muted'}`}>{t.count.toLocaleString('fa-IR')}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------- Page header ------------------------------- */

export function PageHeader({
  title,
  subtitle,
  back,
  actions,
}: {
  title: string;
  subtitle?: string;
  back?: { label?: string; to: string } | (() => void);
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-[21px] font-bold leading-8 text-ink sm:text-[23px]">{title}</h1>
        {subtitle && <p className="mt-1 text-[12.5px] leading-6 text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
    </div>
  );
}
