import localFont from 'next/font/local';

export const cairo = localFont({
  src: './fonts/cairo-arabic-variable.woff2',
  display: 'swap',
  weight: '200 1000',
  variable: '--signin-arabic',
  fallback: ['Arial', 'Tahoma'],
});
