import type { Metadata } from 'next';
import './globals.css';
import './design.css';
import { cairo } from './components/auth/font';
import ThemeSwitch from './components/ui/theme';
export const metadata: Metadata = {
  title: 'ClinicOS | مساحة العمل الصحية',
  description: 'Arabic-first healthcare organization workspace',
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <body className={cairo.variable}>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{const t=localStorage.getItem('clinicos-theme')||'system';document.documentElement.dataset.theme=t==='system'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):t}catch{}`,
          }}
        />
        {children}
        <div className="global-theme">
          <ThemeSwitch />
        </div>
      </body>
    </html>
  );
}
