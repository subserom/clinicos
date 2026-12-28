import { WorkspaceIntro } from '../../login/system-intro';
import Link from 'next/link';
import SpecialistWorkspace from '../workspace';
import type { Identity } from '../../../../../packages/contracts/src';
import type { SpecialistData } from '../../../../../packages/contracts/src/specialist';
import { labWorkspaces } from '../../components/systems/workspace-path';
import { selectedLoginPath } from '../../components/systems/login-catalog';
import { redirect, notFound } from 'next/navigation';
import { systems, labLabels, labSpecialties } from '../../../../../packages/contracts/src/platform';
import { sessionGet, identity } from '../../components/ui/server-identity';
import { SystemIcon } from '../../components/ui/system-icon';
export default async function SystemPage({
  params,
  searchParams,
}: {
  params: Promise<{ system: string }>;
  searchParams: Promise<{ specialty?: string; branch?: string; view?: string }>;
}) {
  const { system: encodedSystem } = await params,
    query = await searchParams,
    specialty = labSpecialties.find((value) => value === query.specialty);
  if (query.specialty !== undefined && !specialty) notFound();
  let system: string;
  try {
    system = decodeURIComponent(encodedSystem);
  } catch {
    notFound();
  }
  const selected = systems.find((candidate) => candidate === system);
  if (!selected) notFound();
  if (selected === 'VetOS') {
    const next = new URLSearchParams();
    if (query.branch) next.set('branch', query.branch);
    if (query.view) next.set('view', query.view);
    redirect(next.size ? '/vet?' + next : '/vet');
  }
  const me: Identity | null = await identity();
  if (!me || me.user.mustChangePassword) redirect(selectedLoginPath(selected, specialty));
  if (me.user.platformAdmin) redirect('/owner');
  const labs = labWorkspaces(me.workspaces, query.branch);
  const choices = labSpecialties.filter((key) => labs.some((w) => w.labSpecialties?.includes(key)));
  const labLink = (key: string) => {
    const params = new URLSearchParams({ specialty: key });
    if (query.branch) params.set('branch', query.branch);
    if (query.view) params.set('view', query.view);
    return '/systems/LabOS?' + params;
  };
  const chooseLab = system === 'LabOS' && !specialty;
  if (chooseLab && choices.length === 1) redirect(labLink(choices[0]));
  const access = chooseLab
    ? null
    : await sessionGet<{ ready: boolean; system: string }>(
        '/api/auth/access?system=' +
          encodeURIComponent(system) +
          (specialty ? '&specialty=' + encodeURIComponent(specialty) : ''),
      );
  const allowed = access?.ok && access.data.ready === true && access.data.system === system;
  if (access && !access.ok && access.status >= 500)
    return (
      <main className="ui-card">
        <h1>تعذّر التحقق من صلاحية الدخول</h1>
        <p>حاول مجدداً بعد قليل.</p>
        <Link href="/">العودة لاختيار النظام</Link>
      </main>
    );
  if (allowed && system === 'ClinicOS+') redirect('/complex');
  if (allowed && system === 'ClinicOS') redirect('/clinic?system=' + encodeURIComponent(system));
  if (allowed && (system === 'PharmaOS' || system === 'LabOS')) {
    const workspaces =
      system === 'LabOS'
        ? labs.filter((w) => specialty && w.labSpecialties?.includes(specialty))
        : me.workspaces.filter((w) => w.system === system);
    const branch =
      workspaces.flatMap((w) => w.branches).find((b) => b.id === query.branch) ||
      (!query.branch ? workspaces.flatMap((w) => w.branches)[0] : undefined);
    if (branch) {
      const response = await sessionGet<SpecialistData>(
        '/api/specialist/' +
          system +
          '/' +
          branch.id +
          (specialty ? '?specialty=' + encodeURIComponent(specialty) : ''),
      );
      if (response.ok) {
        const initial = response.data;
        return (
          <>
            <WorkspaceIntro system={system} />
            <SpecialistWorkspace
              key={system + branch.id + specialty}
              identity={me}
              system={system}
              specialty={specialty}
              initial={initial}
              initialView={query.view || 'overview'}
            />
          </>
        );
      }
      if (response.status >= 500)
        return (
          <main className="ui-card">
            <h1>تعذّر تحميل مساحة العمل</h1>
            <p>تحقق من تشغيل قاعدة البيانات وتطبيق الترحيلات، ثم أعد المحاولة.</p>
            <Link href="/">العودة لاختيار النظام</Link>
          </main>
        );
    }
  }
  return (
    <main className="ui-card" style={{ maxWidth: 650, margin: '70px auto', padding: 32 }}>
      <SystemIcon />
      <h1>{system}</h1>
      <h2>{chooseLab && choices.length ? 'اختر اختصاص المختبر' : 'الاختيار غير متاح لحسابك'}</h2>
      <p>
        {chooseLab && choices.length
          ? 'اختر اختصاصًا للمتابعة. يتأكد النظام من صلاحية حسابك للاختصاص المختار.'
          : allowed
            ? 'الموقع المختار غير مصرح به لحسابك أو لا توجد مواقع متاحة. راجع مسؤول الحساب.'
            : 'الجهة أو الاختصاص غير مفعّل لحسابك، أو الوصول موقوف، أو الاشتراك غير سارٍ. يمكنك تغيير اختيارك أو التواصل مع المسؤول.'}
      </p>
      {specialty && <p>{labLabels[specialty]}</p>}
      <div className="actions">
        <Link className="ui-button" href="/">
          العودة لاختيار النظام
        </Link>
        {system === 'LabOS' &&
          choices.map((key) => (
            <Link className="ui-button secondary" key={key} href={labLink(key)}>
              {labLabels[key]}
            </Link>
          ))}
        {!me.workspaces.some((w) => w.system === selected) && (
          <Link className="ui-button secondary" href={selectedLoginPath(selected, specialty, true)}>
            تسجيل الدخول بحساب آخر
          </Link>
        )}
      </div>
    </main>
  );
}
