/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eff6ff', 100: '#dbeafe', 200: '#bfdbfe', 300: '#93c5fd', 400: '#60a5fa',
          500: '#3b82f6', 600: '#2563eb', 700: '#1d4ed8', 800: '#1e40af', 900: '#172554',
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
        neon: '0 0 18px rgba(59,130,246,.30)',
        'neon-lg': '0 0 32px rgba(59,130,246,.45)',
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
