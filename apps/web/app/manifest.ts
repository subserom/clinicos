import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'OS | منصة الأنظمة الصحية',
    short_name: 'OS',
    description: 'العيادة والصيدلية والمختبر والعيادة البيطرية والمجمع الطبي في تطبيق واحد',
    lang: 'ar',
    dir: 'rtl',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#061824',
    theme_color: '#061824',
    icons: [
      { src: '/app-icon/192', sizes: '192x192', type: 'image/png' },
      { src: '/app-icon/512', sizes: '512x512', type: 'image/png' },
    ],
  };
}
