import type { Metadata } from 'next';
import SystemsHome from './components/systems/home';

export const metadata: Metadata = {
  title: 'الأنظمة | ClinicOS',
  description: 'أنظمة لإدارة العيادات والمجمعات الطبية والصيدليات والمختبرات والعيادات البيطرية.',
};

export default function Page() {
  return <SystemsHome />;
}
