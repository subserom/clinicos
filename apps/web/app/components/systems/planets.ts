import { Hospital, Microscope, PawPrint, Pill, Stethoscope } from 'lucide-react';
import type { LoginSystem } from './login-catalog';
import type { CSSProperties } from 'react';

const catalog = {
  ClinicOS: { name: 'العيادة', icon: Stethoscope, dark: '#76caff', light: '#126eae' },
  'ClinicOS+': { name: 'المجمّع الطبي', icon: Hospital, dark: '#bda6ff', light: '#7553b9' },
  PharmaOS: { name: 'الصيدلية', icon: Pill, dark: '#46e3c6', light: '#007967' },
  LabOS: { name: 'المختبر', icon: Microscope, dark: '#ffbf7b', light: '#9f540a' },
  VetOS: { name: 'العيادة البيطرية', icon: PawPrint, dark: '#ffacc3', light: '#ae3961' },
} satisfies Record<LoginSystem, { name: string; icon: typeof Pill; dark: string; light: string }>;

// Clockwise from the top. The links stay in screen coordinates as the scenery moves.
const clockwise: LoginSystem[] = ['PharmaOS', 'ClinicOS', 'ClinicOS+', 'LabOS', 'VetOS'];
export function orbitPoint(degrees: number, rx = 387, ry = 363) {
  const angle = (degrees * Math.PI) / 180;
  return [500 + rx * Math.cos(angle), 485 + ry * Math.sin(angle)].map((n) => Number(n.toFixed(2)));
}

export const planets = clockwise.map((system, i) => {
  const degrees = i * 72 - 90;
  const [x, y] = orbitPoint(degrees);
  const angle = (degrees * Math.PI) / 180;
  const { dark, light, ...details } = catalog[system];
  return {
    system,
    ...details,
    degrees,
    dark,
    style: {
      '--x': x / 10 + '%',
      '--y': y / 10 + '%',
      '--cd': dark,
      '--cl': light,
    } as CSSProperties,
    ray: `M500 510 Q${((500 + x) / 2 + Math.sin(angle) * 36).toFixed(2)} ${((510 + y) / 2 - Math.cos(angle) * 61).toFixed(2)} ${x} ${y}`,
  };
});
