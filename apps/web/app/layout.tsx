import type { Metadata } from 'next';
import './globals.css';
import './design.css';
import './glass.css';
import { cairo } from './components/auth/font';
import WorkspaceBar from './components/ui/workspace-bar';
import './refinements.css';
import './workspaces.css';
import './workspace-desktop.css';
import './workspace-metrics.css';
export const metadata: Metadata = {
  title: 'OS | منصة الأنظمة الصحية',
  description: 'Arabic-first healthcare organization workspace',
  applicationName: 'OS',
  appleWebApp: { capable: true, title: 'OS', statusBarStyle: 'black-translucent' },
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <body className={cairo.variable}>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{const s=localStorage.getItem('clinicos-theme');const t=['light','dark','glass','glass-dark','system'].includes(s)?s:(['/','/join','/login'].includes(location.pathname)||location.pathname.startsWith('/login/')?'dark':'system');document.documentElement.dataset.theme=t==='system'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):t}catch{}`,
          }}
        />
        <WorkspaceBar />
        {children}
      </body>
    </html>
  );
}
