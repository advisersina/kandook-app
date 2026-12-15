/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        forest: '#004D40',
        night: '#00352D',
        evergreen: '#167A68',
        gold: '#D4AF37',
        softgold: '#EAD28A',
        warm: '#F6F8F7',
        card: '#FFFFFF',
        ink: '#202A28',
        muted: '#697773',
        line: '#E2E9E6',
        success: '#1F7A55',
        warning: '#9A6512',
        error: '#B23A3A',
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
