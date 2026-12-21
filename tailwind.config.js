/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/renderer/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        cab: {
          950: '#141518',
          900: '#1a1c1f',
          850: '#202226',
          800: '#26292e',
          700: '#33363c',
          600: '#454a53',
        },
        accent: {
          400: '#57b5ff',
          500: '#2f9cf4',
          600: '#1d7fd0',
        },
      },
      fontFamily: {
        ui: ['Inter', 'Segoe UI', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
