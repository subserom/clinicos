import type { StaticImageData } from 'next/image';
import type { LoginSystem } from '../systems/login-catalog';
import clinicScene from './clinic-scene.webp';
import complexScene from './complex-scene.webp';
import labScene from './lab-scene.webp';
import pharmaScene from './pharma-scene.webp';
import vetExam from './vet-exam.webp';

export const signInScenes: Record<LoginSystem, StaticImageData> = {
  ClinicOS: clinicScene,
  'ClinicOS+': complexScene,
  LabOS: labScene,
  PharmaOS: pharmaScene,
  VetOS: vetExam,
};
