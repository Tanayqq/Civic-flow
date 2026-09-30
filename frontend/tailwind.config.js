/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        fluent: {
          brand: '#0078D4', // Fluent primary blue
          brandHover: '#106EBE',
          brandLight: '#EFF6FC',
          bg: '#F3F4F6',
          card: '#FFFFFF',
          text: '#242424',
          subtext: '#616161',
          border: '#E0E0E0',
          success: '#107C10',
          successBg: '#DFF6DD',
          warning: '#797673',
          warningBg: '#FFF4CE',
          danger: '#A80000',
          dangerBg: '#FDE7E9',
        },
      },
      boxShadow: {
        fluent: '0px 2px 4px rgba(0, 0, 0, 0.04), 0px 0px 2px rgba(0, 0, 0, 0.06)',
        fluentHover: '0px 4px 8px rgba(0, 0, 0, 0.08), 0px 0px 2px rgba(0, 0, 0, 0.08)',
        fluentFlyout: '0px 8px 16px rgba(0, 0, 0, 0.14), 0px 0px 2px rgba(0, 0, 0, 0.12)',
      },
      borderRadius: {
        fluentSm: '4px',
        fluentMd: '8px',
        fluentLg: '12px',
      },
    },
  },
  plugins: [],
};
