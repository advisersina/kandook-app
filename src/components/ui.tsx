import React, { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, ChevronDown, Info, X } from 'lucide-react';
import { JALALI_MONTHS, dateToJalaali } from '../lib/jalali';
import { captureFocus, getFocusableElements, hideBackgroundElements, wrapFocusTarget } from '../lib/focusTrap';
import { progressAria } from '../lib/progress';
import { TabFadeOverlay, useTabFadeSides } from './ScrollFades';
import { TONE_STYLE, type SectionTone } from './tones';

/* ---------------------------------- Buttons --------------------------------- */

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
type ButtonSize = 'sm' | 'md' | 'lg';

const buttonVariants: Record<ButtonVariant, string> = {
  primary: 'bg-forest text-white hover:bg-evergreen active:bg-night border border-transparent',
  secondary: 'bg-evergreen-soft text-forest hover:bg-evergreen/15 border border-evergreen/20',
  ghost: 'bg-transparent text-ink hover:bg-forest/5 border border-transparent',
  danger: 'bg-error text-white hover:bg-[#9E3C3C] border border-transparent',
  outline: 'bg-card text-forest border border-line-strong hover:border-evergreen hover:bg-warm',
};

const buttonSizes: Record<ButtonSize, string> = {
  sm: 'min-h-[44px] px-4 py-2 text-[16px] gap-1.5 rounded-[16px]',
  md: 'min-h-[48px] px-5 py-2.5 text-[16px] gap-2 rounded-btn',
  lg: 'min-h-[52px] px-6 py-3 text-[16px] gap-2 rounded-btn',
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
      className={`inline-flex items-center justify-center text-center font-medium leading-6 transition select-none
        disabled:opacity-45 disabled:cursor-not-allowed ${buttonVariants[variant]} ${buttonSizes[size]} ${className}`}
    >
      {loading ? <Spinner /> : icon}
      <span className="min-w-0">{children}</span>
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
      className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[16px] text-evergreen
        hover:bg-forest/5 active:bg-forest/10 transition ${className}`}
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

export function PreviewRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0 break-words text-left font-medium">{children}</dd>
    </div>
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
    <div className="mb-3 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-[18px] font-bold text-ink">{title}</h2>
        {subtitle && <p className="mt-0.5 text-[16px] leading-7 text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

/* ----------------------------------- Badges ---------------------------------- */

type Tone = 'neutral' | 'success' | 'warning' | 'error' | 'info' | 'gold' | 'forest' | 'personal' | 'org' | 'ads';

const tones: Record<Tone, string> = {
  neutral: 'bg-warm text-muted border-line-strong',
  success: 'bg-success/10 text-success border-success/25',
  warning: 'bg-warning/[0.07] text-warning border-warning/30',
  error: 'bg-error/10 text-error border-error/25',
  info: 'bg-info-soft text-info border-info/20',
  gold: 'bg-gold-soft text-gold-ink border-gold/50',
  forest: 'bg-forest text-white border-forest',
  personal: 'bg-inbox-personal-soft text-inbox-personal border-inbox-personal/25',
  org: 'bg-inbox-org-soft text-inbox-org border-inbox-org/25',
  ads: 'bg-inbox-ads-soft text-inbox-ads border-inbox-ads/30',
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
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[12px] font-medium leading-5 whitespace-nowrap ${tones[tone]} ${className}`}
    >
      {icon}
      {children}
    </span>
  );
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
  const autoId = useId();
  let inputId = htmlFor;
  let control = children;
  if (!inputId && React.isValidElement(children)) {
    const child = children as React.ReactElement<{ id?: string }>;
    inputId = child.props.id ?? autoId;
    if (!child.props.id) control = React.cloneElement(child, { id: inputId });
  }
  return (
    <div className={`mb-4 ${className}`}>
      <label htmlFor={inputId} className="label">
        {label}
        {required && <span className="text-error mr-1">*</span>}
      </label>
      {control}
      {error ? (
        <p className="mt-1.5 text-[14px] leading-6 text-error" role="alert">{error}</p>
      ) : hint ? (
        <p className="mt-1.5 text-[14px] leading-7 text-muted">{hint}</p>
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
    <div className="relative min-w-0">
      <select {...rest} className={`field min-w-0 appearance-none pl-10 ${className}`}>
        {children}
      </select>
      <ChevronDown
        size={18}
        strokeWidth={2}
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
        aria-hidden
      />
    </div>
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
        className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-muted"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        aria-hidden
      >
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.2-3.2" />
      </svg>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="field pr-11 pl-3 text-[16px]"
      />
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled = false,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-disabled={disabled}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex min-h-[44px] w-full items-start justify-between gap-4 py-2.5 text-right disabled:cursor-not-allowed disabled:opacity-60"
    >
      <span className="min-w-0">
        <span className="block text-[16px] font-medium leading-7 text-ink">{label}</span>
        {description && <span className="mt-0.5 block text-[16px] leading-7 text-muted">{description}</span>}
      </span>
      <span
        className={`relative mt-1 h-7 w-12 shrink-0 rounded-full transition ${checked ? 'bg-evergreen' : 'bg-line-strong'}`}
      >
        <span
          className={`absolute top-1 h-5 w-5 rounded-full bg-card shadow-sm transition-all ${checked ? 'right-1' : 'right-[24px]'}`}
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
    <label className={`flex min-h-[44px] min-w-[44px] cursor-pointer items-center gap-3 py-1.5 ${className}`}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="relative h-[44px] w-[44px] shrink-0 cursor-pointer appearance-none rounded-[6px] bg-transparent
                   before:absolute before:inset-0 before:m-auto before:h-[22px] before:w-[22px] before:rounded-[6px]
                   before:border before:border-line-strong before:bg-card before:transition
                   checked:before:border-forest checked:before:bg-forest
                   after:absolute after:inset-0 after:m-auto after:h-[16px] after:w-[6px] after:rotate-45
                   after:border-b-2 after:border-l-2 after:border-white after:opacity-0 checked:after:opacity-100"
      />
      {label ? <span className="text-[16px] leading-7 text-ink">{label}</span> : null}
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
  tone?: 'info' | 'warning' | 'success' | 'error' | 'neutral' | 'forest';
  title?: string;
  children?: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}) {
  const map = {
    info: 'bg-info-soft border-info/25 text-ink',
    warning: 'bg-warning/[0.07] border-warning/30 text-ink',
    success: 'bg-success/[0.07] border-success/25 text-ink',
    error: 'bg-error/[0.07] border-error/25 text-ink',
    neutral: 'bg-warm border-line text-ink',
    forest: 'bg-forest text-white border-forest',
  } as const;
  const iconColor = {
    info: 'text-info',
    warning: 'text-warning',
    success: 'text-success',
    error: 'text-error',
    neutral: 'text-muted',
    forest: 'text-white/85',
  } as const;
  return (
    <div className={`rounded-[16px] border p-4 ${map[tone]} ${className}`}>
      <div className="flex gap-3">
        <span className={`mt-1 shrink-0 ${iconColor[tone]}`}>
          {icon ?? <Info size={19} strokeWidth={1.9} />}
        </span>
        <div className="min-w-0 flex-1">
          {title && <p className="mb-0.5 text-[16px] font-semibold leading-7">{title}</p>}
          {children && <div className="text-[16px] leading-7">{children}</div>}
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
  tone = 'home',
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  /** Section accent for the illustration. */
  tone?: SectionTone;
}) {
  const style = TONE_STYLE[tone];
  return (
    <div className="relative flex flex-col items-center justify-center overflow-hidden px-6 py-10 text-center">
      <SectionPattern
        className={`pointer-events-none absolute -top-12 left-1/2 h-48 w-48 -translate-x-1/2 ${style.icon} opacity-[0.07]`}
      />
      <div
        className={`relative mb-4 grid h-20 w-20 place-items-center rounded-[24px] border shadow-sm ${style.border} ${style.soft}`}
        aria-hidden
      >
        <span className={`grid h-11 w-11 place-items-center rounded-[14px] text-white ${style.tile}`}>
          {icon ?? <Info size={22} strokeWidth={1.8} />}
        </span>
        <span className={`absolute -left-2 top-2 h-2.5 w-2.5 rounded-full opacity-70 ${style.rail}`} />
        <span className={`absolute -bottom-1 right-1 h-1.5 w-1.5 rounded-full opacity-50 ${style.rail}`} />
      </div>
      <h3 className="relative text-[18px] font-bold text-ink">{title}</h3>
      {description && <p className="relative mt-2 max-w-sm text-[14px] leading-7 text-muted">{description}</p>}
      {action && <div className="relative mt-5">{action}</div>}
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-xl bg-line-soft ${className}`} />;
}

export function Progress({
  value,
  tone = 'forest',
  label = 'میزان پیشرفت',
}: {
  value: number;
  label?: string;
  tone?: 'forest' | 'success' | 'warning' | 'campaigns' | 'reports' | 'gold' | 'tools';
}) {
  const aria = progressAria(value, label);
  const bg =
    tone === 'warning'
      ? 'bg-warning'
      : tone === 'success'
        ? 'bg-success'
        : tone === 'campaigns'
          ? 'bg-campaigns'
          : tone === 'reports'
            ? 'bg-reports'
            : tone === 'gold'
              ? 'bg-gold'
              : tone === 'tools'
                ? 'bg-tools'
                : 'bg-evergreen';
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-line" {...aria}>
      <div className={`h-full rounded-full ${bg} transition-all duration-500`} style={{ width: `${aria['aria-valuenow']}%` }} />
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
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusTimer = window.setTimeout(() => closeRef.current?.focus(), 0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab' || !dialogRef.current) return;
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === dialogRef.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
      previousFocus?.focus();
    };
  }, [open]);

  if (!open) return null;
  const width = size === 'sm' ? 'sm:max-w-sm' : size === 'lg' ? 'sm:max-w-2xl' : 'sm:max-w-lg';
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button
        type="button"
        className="absolute inset-0 bg-night/50 animate-fade backdrop-blur-[2px]"
        aria-label="بستن"
        tabIndex={-1}
        onClick={onClose}
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`relative flex max-h-[92dvh] w-full flex-col rounded-t-[22px] border-t border-line bg-card shadow-sheet
          animate-rise outline-none sm:rounded-card sm:border sm:shadow-card ${width}`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-line-soft px-4 py-3.5 sm:px-5">
          <h2 id={titleId} className="text-[18px] font-semibold leading-7">{title}</h2>
          <button
            ref={closeRef}
            type="button"
            aria-label="بستن"
            onClick={onClose}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[16px] text-muted hover:bg-warm hover:text-ink"
          >
            <X size={20} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">{children}</div>
        {footer && <div className="border-t border-line-soft px-4 py-3.5 safe-bottom sm:px-5">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function BottomSheet({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const dragRef = useRef({ startY: 0, dy: 0 });
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDragY(0);
    setDragging(false);
    dragRef.current = { startY: 0, dy: 0 };
    const focusReturn = captureFocus(document.activeElement instanceof HTMLElement ? document.activeElement : null);
    const focusTimer = window.setTimeout(() => closeRef.current?.focus(), 0);
    const panel = panelRef.current;
    const portalRoot = panel?.parentElement ?? null;
    const restoreBackground = portalRoot
      ? hideBackgroundElements(
          Array.from(document.body.children).filter((el): el is HTMLElement => el instanceof HTMLElement && el !== portalRoot),
        )
      : () => undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab' || !panel) return;
      const focusable = getFocusableElements(panel);
      const target = wrapFocusTarget({
        focusable,
        active: document.activeElement instanceof HTMLElement ? document.activeElement : null,
        shiftKey: e.shiftKey,
        container: panel,
      });
      if (target) {
        e.preventDefault();
        target.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKey);
      restoreBackground();
      document.body.style.overflow = prevOverflow;
      focusReturn.restore();
    };
  }, [open]);

  if (!open) return null;

  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    dragRef.current = { startY: e.clientY, dy: 0 };
    setDragging(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const moveDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    const dy = Math.max(0, e.clientY - dragRef.current.startY);
    dragRef.current.dy = dy;
    setDragY(dy);
  };
  const endDrag = () => {
    if (!dragging) return;
    const dy = dragRef.current.dy;
    setDragging(false);
    setDragY(0);
    if (dy >= 80) onCloseRef.current();
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <button
        type="button"
        className="absolute inset-0 bg-night/50 backdrop-blur-[2px]"
        aria-label="بستن"
        tabIndex={-1}
        onClick={onClose}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        style={{ transform: `translateY(${dragY}px)`, transition: dragging ? 'none' : 'transform 180ms ease' }}
        className="relative flex max-h-[90dvh] w-full max-w-lg flex-col rounded-t-[24px] border-t border-line bg-card shadow-sheet outline-none"
      >
        <div
          data-sheet-handle="true"
          title="برای بستن به پایین بکشید"
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          className="flex h-11 shrink-0 cursor-grab touch-none select-none items-center justify-center active:cursor-grabbing"
        >
          <span className="h-1.5 w-12 rounded-full bg-line-strong" aria-hidden />
        </div>
        <div className="flex items-center justify-between gap-3 border-b border-line-soft px-4 pb-3">
          <h2 id={titleId} className="min-w-0 text-[18px] font-semibold leading-7">
            {title}
          </h2>
          <button
            ref={closeRef}
            type="button"
            aria-label="بستن"
            onClick={onClose}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[16px] text-muted hover:bg-warm hover:text-ink"
          >
            <X size={20} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">{children}</div>
        {footer && <div className="border-t border-line-soft px-4 py-3.5 safe-bottom">{footer}</div>}
      </div>
    </div>,
    document.body,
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
      <p className="text-[16px] leading-8 text-ink">{description}</p>
    </Modal>
  );
}

/* ----------------------------------- Toast ---------------------------------- */

type ToastKind = 'success' | 'error' | 'info';
export interface ToastAction {
  label: string;
  onClick: () => void;
}
interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
  action?: ToastAction;
}
const ToastCtx = createContext<{
  notify: (message: string, kind?: ToastKind, action?: ToastAction) => void;
}>({ notify: () => {} });
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const notify = useCallback((message: string, kind: ToastKind = 'success', action?: ToastAction) => {
    const id = Date.now() + Math.random();
    setItems((prev) => [...prev, { id, kind, message, action }]);
    const duration = action ? 9000 : kind === 'error' ? 7500 : 5000;
    setTimeout(() => setItems((prev) => prev.filter((t) => t.id !== id)), duration);
  }, []);
  const value = useMemo(() => ({ notify }), [notify]);
  return (
    <ToastCtx.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex flex-col items-center gap-2 px-4 sm:bottom-6">
        {items.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-[16px] bg-night px-4 py-3 text-white shadow-lg animate-rise"
            role={t.kind === 'error' ? 'alert' : 'status'}
          >
            {t.kind === 'success' ? (
              <CheckCircle2 size={20} className="shrink-0 text-white" />
            ) : t.kind === 'error' ? (
              <AlertTriangle size={20} className="shrink-0 text-[#F6B4B4]" />
            ) : (
              <Info size={20} className="shrink-0 text-white" />
            )}
            <span className="flex-1 text-[16px] leading-7">{t.message}</span>
            {t.action && (
              <button
                type="button"
                className="shrink-0 rounded-[10px] border border-white/30 px-3 py-1.5 text-[14px] font-semibold text-white hover:bg-white/15"
                onClick={() => {
                  t.action!.onClick();
                  setItems((prev) => prev.filter((x) => x.id !== t.id));
                }}
              >
                {t.action.label}
              </button>
            )}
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
  centerActive = false,
}: {
  tabs: { key: string; label: string; count?: number; activeClass?: string }[];
  value: string;
  onChange: (key: string) => void;
  scrollable?: boolean;
  centerActive?: boolean;
}) {
  const stripRef = useRef<HTMLDivElement>(null);
  const fadeSides = useTabFadeSides(stripRef, [value, tabs.length, scrollable, centerActive]);

  useEffect(() => {
    if (!centerActive || !stripRef.current) return;
    const activeEl = stripRef.current.querySelector<HTMLElement>('[data-tab-active="true"]');
    activeEl?.scrollIntoView({ behavior: 'auto', inline: 'center', block: 'nearest' });
  }, [centerActive, value]);

  return (
    <div className="relative">
      <div
        ref={stripRef}
        className={`no-scrollbar ${scrollable ? 'overflow-x-auto pb-1' : ''} ${centerActive ? 'snap-x snap-mandatory' : ''}`}
        role="tablist"
      >
      <div className={`flex gap-1.5 ${centerActive ? 'w-max px-[calc(50%_-_3.1rem)]' : ''}`}>
        {tabs.map((t) => {
          const active = t.key === value;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={active}
              data-tab-active={active ? 'true' : 'false'}
              onClick={() => onChange(t.key)}
              className={`flex min-h-[44px] shrink-0 snap-center items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-2 text-[14px] font-medium transition
                ${active ? (t.activeClass ?? 'bg-forest text-white') : 'border border-line bg-card text-ink hover:border-evergreen/50'}`}
            >
              {t.label}
              {typeof t.count === 'number' && (
                <span className={`ltr text-[12px] ${active ? 'text-white' : 'text-muted'}`}>
                  {t.count.toLocaleString('fa-IR')}
                </span>
              )}
            </button>
            );
          })}
        </div>
      </div>
      <TabFadeOverlay sides={scrollable ? fadeSides : { showLeft: false, showRight: false }} />
    </div>
  );
}

/* ------------------------------ Decorative bits ----------------------------- */

/** Soft geometric tile pattern for heroes and page headers. */
export function SectionPattern({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 160" fill="none" aria-hidden focusable="false" className={className}>
      <g stroke="currentColor" strokeWidth="1.3">
        <rect x="38" y="38" width="84" height="84" rx="12" />
        <rect x="38" y="38" width="84" height="84" rx="12" transform="rotate(45 80 80)" />
        <circle cx="80" cy="80" r="46" />
        <circle cx="80" cy="80" r="18" />
        <path d="M80 2v156M2 80h156" />
      </g>
      <g fill="currentColor">
        <circle cx="80" cy="24" r="3" />
        <circle cx="80" cy="136" r="3" />
        <circle cx="24" cy="80" r="3" />
        <circle cx="136" cy="80" r="3" />
      </g>
    </svg>
  );
}

function DateTileShell({
  jm,
  jd,
  tone,
  size,
  className,
}: {
  jm: number;
  jd: number;
  tone: SectionTone;
  size: 'sm' | 'md';
  className: string;
}) {
  const style = TONE_STYLE[tone];
  const dims = size === 'sm' ? 'min-h-10 min-w-10 rounded-[12px] px-1' : 'min-h-12 min-w-12 rounded-[14px] px-1.5';
  return (
    <span
      aria-hidden
      className={`flex shrink-0 flex-col items-center justify-center ${dims} ${style.soft} ${style.text} ${className}`}
    >
      <span className={`${size === 'sm' ? 'text-[16px]' : 'text-[18px]'} font-extrabold leading-5`}>
        {jd.toLocaleString('fa-IR')}
      </span>
      <span className="w-full truncate whitespace-nowrap text-center text-[12px] font-medium leading-4">
        {JALALI_MONTHS[jm - 1]}
      </span>
    </span>
  );
}

/** Jalali date tile fed by an ISO date (YYYY-MM-DD). */
export function DateTile({
  date,
  tone = 'occasions',
  size = 'md',
  className = '',
}: {
  date: string;
  tone?: SectionTone;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const parsed = new Date(`${date}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  const { jm, jd } = dateToJalaali(parsed);
  return <DateTileShell jm={jm} jd={jd} tone={tone} size={size} className={className} />;
}

/** Jalali date tile fed by month and day numbers (1-based month). */
export function JalaliTile({
  jm,
  jd,
  tone = 'occasions',
  size = 'md',
  className = '',
}: {
  jm: number;
  jd: number;
  tone?: SectionTone;
  size?: 'sm' | 'md';
  className?: string;
}) {
  return <DateTileShell jm={jm} jd={jd} tone={tone} size={size} className={className} />;
}

/* -------------------------------- Page header ------------------------------- */

export function PageHeader({
  title,
  subtitle,
  back,
  actions,
  tone,
  icon,
}: {
  title: string;
  subtitle?: string;
  back?: { label?: string; to: string } | (() => void);
  actions?: React.ReactNode;
  /** Section accent. When set, the header becomes a tinted card. */
  tone?: SectionTone;
  icon?: React.ReactNode;
}) {
  void back;
  if (!tone) {
    return (
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-bold leading-8 text-ink sm:text-[22px]">{title}</h1>
          {subtitle && <p className="mt-1 text-[14px] leading-6 text-ink/80 sm:text-[16px]">{subtitle}</p>}
        </div>
        {actions && (
          <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto sm:shrink-0">{actions}</div>
        )}
      </div>
    );
  }
  const style = TONE_STYLE[tone];
  return (
    <div
      className={`relative mb-5 rounded-[24px] border ${style.border} ${style.page} px-4 py-4 sm:px-5 sm:py-5`}
    >
      <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[24px]" aria-hidden>
        <SectionPattern
          className={`absolute -left-10 -top-12 h-44 w-44 ${style.icon} opacity-[0.08]`}
        />
      </div>
      <div className="relative flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          {icon && (
            <span
              className={`grid h-12 w-12 shrink-0 place-items-center rounded-[16px] shadow-sm ${style.tile}`}
              aria-hidden
            >
              {icon}
            </span>
          )}
          <div className="min-w-0">
            <h1 className="text-[22px] font-bold leading-8 text-ink sm:text-[22px]">{title}</h1>
            {subtitle && <p className="mt-1 text-[14px] leading-6 text-ink/80 sm:text-[16px]">{subtitle}</p>}
          </div>
        </div>
        {actions && (
          <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto sm:shrink-0">{actions}</div>
        )}
      </div>
    </div>
  );
}
