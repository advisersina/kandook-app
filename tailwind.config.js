/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        forest: '#0B3D32',
        night: '#062C26',
        evergreen: '#155447',
        gold: '#C6A15B',
        softgold: '#E1C98E',
        warm: '#F5F3EC',
        card: '#FFFEFB',
        ink: '#182823',
        muted: '#64736D',
        success: '#247A52',
        warning: '#A86C14',
        error: '#B54747',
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
        card: '0 1px 2px rgba(6,44,38,0.05), 0 8px 24px -18px rgba(6,44,38,0.28)',
        sheet: '0 -12px 40px -24px rgba(6,44,38,0.35)',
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
