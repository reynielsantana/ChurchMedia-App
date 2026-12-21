/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/renderer/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        cab: { 950: '#050b14', 900: '#0a1420', 800: '#101e30', 700: '#1b2c42', 600: '#2a3f5c' },
        accent: { 300: '#6ee7b7', 400: '#34d399', 500: '#22c58f', 600: '#17a374' }
      }
    }
  },
  plugins: []
}
