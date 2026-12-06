/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#f5f3ff', 100: '#ede9fe', 200: '#ddd6fe', 300: '#c4b5fd', 400: '#a78bfa',
          500: '#8b5cf6', 600: '#7c3aed', 700: '#6d28d9', 800: '#5b21b6', 900: '#2e1065',
        },
        ink: { 950: '#05050a', 900: '#0a0a14', 800: '#10101e', 700: '#181830' },
        silver: {
          100: '#f3f4f6', 200: '#d9dce3', 300: '#bfc4ce', 400: '#9aa1b0', 500: '#6b7280',
        },
      },
      fontFamily: {
        display: ['"Chakra Petch"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        sans: ['Manrope', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        neon: '0 0 18px rgba(139,92,246,.30)',
        'neon-lg': '0 0 32px rgba(139,92,246,.45)',
      },
      keyframes: {
        ascend: {
          '0%, 100%': { opacity: '.18', transform: 'translateY(6px)' },
          '40%': { opacity: '1', transform: 'translateY(0)' },
        },
        enter: {
          from: { opacity: '0', transform: 'translateY(14px)' },
          to: { opacity: '1', transform: 'none' },
        },
        glow: { '0%, 100%': { opacity: '.5' }, '50%': { opacity: '.9' } },
      },
      animation: {
        ascend: 'ascend 3.2s ease-in-out infinite',
        enter: 'enter .8s ease-out both',
        glow: 'glow 5s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
