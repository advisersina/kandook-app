/** Yarmak brand mark: simple speech bubble inside the shared emerald/gold frame. */
export function YarmakMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" fill="none" aria-hidden focusable="false">
      <rect width="96" height="96" rx="26" fill="#004D40" />
      <path d="M25 31 a10 10 0 0 1 10 -10 h26 a10 10 0 0 1 10 10 v18 a10 10 0 0 1 -10 10 h-11 l-11 10 v-10 h-4 a10 10 0 0 1 -10 -10 z" fill="#FFFFFF" />
      <path d="M37 39 H59" stroke="#004D40" strokeWidth="3.4" strokeLinecap="round" />
      <path d="M37 47 H51" stroke="#167A68" strokeWidth="3.4" strokeLinecap="round" />
      <circle cx="68" cy="68" r="9" fill="#D4AF37" />
      <path d="M64 68 L66.8 70.8 L72 65.4" stroke="#00352D" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function BrandLockup({ compact = false, dark = false }: { compact?: boolean; dark?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <YarmakMark size={compact ? 30 : 38} />
      {!compact && (
        <div className="min-w-0">
          <div className={`text-[18px] font-extrabold leading-6 tracking-[-0.01em] ${dark ? 'text-white' : 'text-forest'}`}>
            یارمک
          </div>
          <div className={`text-[14px] leading-4 ${dark ? 'text-softgold/85' : 'text-muted'}`}>
            پیامک ساده و شخصی
          </div>
        </div>
      )}
    </div>
  );
}
