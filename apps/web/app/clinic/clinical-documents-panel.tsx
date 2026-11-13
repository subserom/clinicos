'use client';
import { useEffect, useState } from 'react';
import type { Api, Visit } from './shared';
import PrescriptionEditor from './prescription-editor';
import ClinicalOrders from './clinical-orders';
export default function ClinicalDocumentsPanel({
  api,
  visit,
  can,
  onPending,
}: {
  api: Api;
  visit: Visit;
  can: (p: string) => boolean;
  onPending?: (v: boolean) => void;
}) {
  const [rx, setRx] = useState(false),
    [orders, setOrders] = useState(false);
  useEffect(() => {
    onPending?.(rx || orders);
  }, [rx, orders, onPending]);
  useEffect(() => () => onPending?.(false), [onPending]);
  const canWrite = !visit.mentalHealth || can('clinical.mental.write');
  return (
    <>
      <PrescriptionEditor
        api={api}
        visitId={visit.id}
        completed={!!visit.completedAt}
        writable={canWrite && can('prescriptions.manage')}
        onPending={setRx}
      />
      <ClinicalOrders
        canDispatch={can('orders.dispatch')}
        patientId={visit.patient.id}
        api={api}
        visitId={visit.id}
        writable={canWrite && can('orders.manage')}
        onPending={setOrders}
      />
    </>
  );
}
