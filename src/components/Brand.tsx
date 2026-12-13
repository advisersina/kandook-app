export function KandookMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" fill="none" aria-hidden focusable="false">
      <rect width="96" height="96" rx="22" fill="#0B3D32" />
      <path d="M48 14 L75.7 30 V62 L48 78 L20.3 62 V30 Z" stroke="#C6A15B" strokeWidth="3.2" strokeLinejoin="round" />
      <path d="M33 38 H63" stroke="#E1C98E" strokeWidth="4" strokeLinecap="round" />
      <path d="M33 49 H56" stroke="#C6A15B" strokeWidth="4" strokeLinecap="round" />
      <path d="M39 58 L50 58 L50 66 L57 58" stroke="#E1C98E" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export function BrandLockup({ compact = false, dark = false }: { compact?: boolean; dark?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <KandookMark size={compact ? 30 : 36} />
      {!compact && (
        <div className="min-w-0">
          <div className={`text-[17px] font-bold leading-5 tracking-[0.06em] ${dark ? 'text-white' : 'text-forest'}`}>
            KANDOOK
          </div>
          <div className={`text-[10.5px] leading-4 ${dark ? 'text-softgold/80' : 'text-muted'}`}>مدیریت پیامک و کمپین</div>
        </div>
      )}
    </div>
  );
}
