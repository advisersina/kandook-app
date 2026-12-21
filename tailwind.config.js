const rgb = (name) => `rgb(var(--color-${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        forest: rgb('forest'),
        night: rgb('night'),
        evergreen: {
          DEFAULT: rgb('evergreen'),
          soft: rgb('evergreen-soft'),
          strong: rgb('evergreen-strong'),
        },
        gold: {
          DEFAULT: rgb('gold'),
          soft: rgb('gold-soft'),
          ink: rgb('gold-ink'),
        },
        softgold: rgb('softgold'),
        warm: rgb('warm'),
        card: rgb('card'),
        ink: rgb('ink'),
        muted: rgb('muted'),
        line: {
          DEFAULT: rgb('line'),
          soft: rgb('line-soft'),
          strong: rgb('line-strong'),
        },
        success: rgb('success'),
        warning: rgb('warning'),
        error: rgb('error'),
        info: {
          DEFAULT: rgb('info'),
          soft: rgb('info-soft'),
        },
        inbox: {
          personal: rgb('inbox-personal'),
          'personal-soft': rgb('inbox-personal-soft'),
          org: rgb('inbox-org'),
          'org-soft': rgb('inbox-org-soft'),
          ads: rgb('inbox-ads'),
          'ads-soft': rgb('inbox-ads-soft'),
        },
        contacts: { DEFAULT: rgb('contacts'), soft: rgb('contacts-soft') },
        occasions: { DEFAULT: rgb('occasions'), soft: rgb('occasions-soft') },
        campaigns: { DEFAULT: rgb('campaigns'), soft: rgb('campaigns-soft') },
        reports: { DEFAULT: rgb('reports'), soft: rgb('reports-soft') },
        tools: { DEFAULT: rgb('tools'), soft: rgb('tools-soft') },
        settings: { DEFAULT: rgb('settings'), soft: rgb('settings-soft') },
      },
      fontSize: {
        xs: ['14px', { lineHeight: '1.65' }],
        sm: ['15px', { lineHeight: '1.65' }],
        base: ['16px', { lineHeight: '1.75' }],
        lg: ['18px', { lineHeight: '1.6' }],
        xl: ['20px', { lineHeight: '1.5' }],
        '2xl': ['24px', { lineHeight: '1.45' }],
        '3xl': ['28px', { lineHeight: '1.4' }],
      },
      fontFamily: {
        sans: ['Vazirmatn Variable', 'Vazirmatn', 'Noto Sans Arabic', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        card: '16px',
        btn: '14px',
        field: '12px',
      },
      boxShadow: {
        card: '0 1px 2px rgba(0,53,45,0.05), 0 10px 28px -22px rgba(0,53,45,0.35)',
        sheet: '0 -12px 40px -24px rgba(0,53,45,0.35)',
      },
      keyframes: {
        rise: { '0%': { opacity: '0', transform: 'translateY(8px)' }, '100%': { opacity: '1', transform: 'translateY(0)' } },
        fade: { '0%': { opacity: '0' }, '100%': { opacity: '1' } },
      },
      animation: {
        rise: 'rise .22s ease-out both',
        fade: 'fade .18s ease-out both',
      },
    },
  },
  plugins: [],
};
