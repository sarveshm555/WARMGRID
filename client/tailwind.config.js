/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#f0f7ff',
          100: '#e0efff',
          200: '#baddff',
          300: '#7cc0ff',
          400: '#369eff',
          500: '#0c7ee8',
          600: '#0262c5',
          700: '#044ea0',
          800: '#0a4384',
          900: '#0e396d',
          950: '#092348',
        },
        ember: {
          50: '#fff8eb',
          100: '#ffedc6',
          200: '#ffd888',
          400: '#fcae33',
          500: '#f58f0b',
          600: '#d96b06',
          700: '#b44909',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
    },
  },
  plugins: [],
};
