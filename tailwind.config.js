/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './index.tsx', './App.tsx', './components/**/*.tsx'],
  theme: {
    extend: {
      colors: {
        // Référence "indigo" remappée sur la palette bleue Pointage Pro
        indigo: {
          50: '#EFF4FE',
          100: '#DBE6FD',
          200: '#BFd3FC',
          300: '#93B8FA',
          400: '#6093F7',
          500: '#3B72F0',
          600: '#1D61E7',
          700: '#1A52C4',
          800: '#1E40AF',
          900: '#1E3A8A',
          950: '#172554',
        },
        pp: {
          sidebar: '#E9F0FE',
          sidebarAlt: '#EEF4FF',
          sidebarActive: '#DDE8FD',
          sidebarBorder: '#1D61E7',
          header: '#0A192F',
          actionbar: '#0F213D',
          scanBtn: '#0B192C',
          primaryBtn: '#1D61E7',
          primaryBtnHover: '#1A56C4',
          tableHeader: '#EAF1FC',
          exportGreen: '#10B981',
          exportGreenHover: '#0E9F6E',
          content: '#F4F7FB',
          // Tokens LogisticsSync Pro
          navy: '#0B192C',
          navyAlt: '#152338',
          accent: '#2563EB',
          canvas: '#F8FAFC',
          danger: '#DC2626',
          warning: '#F59E0B',
          success: '#10B981',
        },
      },
    },
  },
  plugins: [],
};
