import type { SpecialistData } from '../../../../../../packages/contracts/src/specialist';
import type { PharmacyOperationsData } from '../../../../../../packages/contracts/src/pharmacy-operations';
export type OpsProps = {
  data: SpecialistData;
  ops: PharmacyOperationsData;
  busy: boolean;
  can: (permission: string) => boolean;
  run: (
    path: string,
    body: Record<string, unknown>,
    method?: 'POST' | 'PATCH',
    keyed?: boolean,
  ) => Promise<boolean>;
  reload: () => Promise<void>;
};
