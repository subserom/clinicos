import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = {
  title: 'ClinicOS | مساحة العمل الصحية',
  description: 'Arabic-first healthcare organization workspace',
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
