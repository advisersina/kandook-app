/** MAKDAN brand mark: emerald hexagon, gold message lines and a shield-like frame. */
export function MakdanMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" fill="none" aria-hidden focusable="false">
      <rect width="96" height="96" rx="24" fill="#004D40" />
      <path d="M48 12 L77 28 V64 L48 80 L19 64 V28 Z" stroke="#D4AF37" strokeWidth="3" strokeLinejoin="round" />
      <path d="M33 34 H63 V52 H45 L36 60 V52 H33 Z" fill="#FFFFFF" fillOpacity="0.96" />
      <path d="M40 41 H56" stroke="#004D40" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M40 47 H51" stroke="#167A68" strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="64" cy="64" r="7" fill="#D4AF37" />
      <path d="M60.5 64 L63 66.5 L67.5 61.5" stroke="#00352D" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Backward-compatible export name used by older screens. */
export const KandookMark = MakdanMark;

export function BrandLockup({ compact = false, dark = false }: { compact?: boolean; dark?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <MakdanMark size={compact ? 30 : 38} />
      {!compact && (
        <div className="min-w-0">
          <div className={`text-[19px] font-extrabold leading-6 tracking-[-0.01em] ${dark ? 'text-white' : 'text-forest'}`}>
            مکدان
          </div>
          <div className={`text-[10.5px] leading-4 ${dark ? 'text-softgold/85' : 'text-muted'}`}>
            مدیریت هوشمند پیامک
          </div>
        </div>
      )}
    </div>
  );
}
