import type { Identity } from '../../../../packages/contracts/src';
import { redirect } from 'next/navigation';
import { sessionGet, identity } from '../components/ui/server-identity';
import WaitingDisplay from './screen';
export const metadata = { title: 'شاشة الانتظار', robots: { index: false, follow: false } };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ org?: string; branch?: string }>;
}) {
  const me: Identity | null = await identity();
  const q = await searchParams;
  if (!me || me.user.mustChangePassword) redirect('/login');
  if (me.user.platformAdmin) redirect('/owner');
  const w = me.workspaces.find(
    (w) => w.id === q.org && ['ClinicOS', 'ClinicOS+'].includes(w.system || 'ClinicOS'),
  );
  if (!w || !q.org)
    return (
      <main className="ui-card">
        <h1>شاشة الانتظار غير متاحة لحسابك</h1>
        <a href="/">العودة للأنظمة</a>
      </main>
    );
  const url =
    '/api/organizations/' +
    w.id +
    '/waiting-display' +
    (q.branch ? '?branch=' + encodeURIComponent(q.branch) : '');
  const r = await sessionGet<React.ComponentProps<typeof WaitingDisplay>['initial']>(url);
  if (!r.ok)
    return (
      <main className="ui-card">
        <h1>تعذّر فتح شاشة الانتظار</h1>
        <p>تحقق من صلاحية الموقع وحالة الخدمة.</p>
      </main>
    );
  return (
    <WaitingDisplay
      initial={r.data}
      endpoint={url}
      back={
        w.system === 'ClinicOS+'
          ? '/complex?org=' + w.id
          : '/clinic?org=' + w.id + (q.branch ? '&branch=' + q.branch : '')
      }
      combined={!q.branch}
    />
  );
}
