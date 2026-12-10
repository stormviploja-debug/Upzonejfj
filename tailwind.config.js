/** @type {import('tailwindcss').Config} */
// Cores da marca usam variáveis CSS (canais RGB) para a cor principal poder ser trocada em
// Painel → Configurações sem editar arquivos. Os valores abaixo são o azul padrão.
const v = (name) => `rgb(var(${name}) / <alpha-value>)`;
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eff6ff', 100: '#dbeafe', 200: '#bfdbfe', 300: '#93c5fd',
          400: v('--b400'), 500: v('--b500'), 600: v('--b600'),
          700: '#1d4ed8', 800: '#1e40af', 900: '#172554',
        },
        ink: { 950: '#040813', 900: '#080f1f', 800: '#0d1730', 700: '#14213f' },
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
