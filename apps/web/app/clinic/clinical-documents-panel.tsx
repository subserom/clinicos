'use client';
import { useEffect, useState } from 'react';
import type { Api, Visit } from './shared';
import PrescriptionEditor from './prescription-editor';
import ClinicalOrders from './clinical-orders';
import ConnectedTransfers from './connected-transfers';
export default function ClinicalDocumentsPanel({
  api,
  visit,
  can,
  onPending,
  blockWhileLoading = true,
}: {
  api: Api;
  visit: Visit;
  can: (p: string) => boolean;
  onPending?: (v: boolean) => void;
  blockWhileLoading?: boolean;
}) {
  const [rx, setRx] = useState(false),
    [orders, setOrders] = useState(false),
    [transfers, setTransfers] = useState(false);
  useEffect(() => {
    onPending?.(rx || orders || transfers);
  }, [rx, orders, transfers, onPending]);
  useEffect(() => () => onPending?.(false), [onPending]);
  const canWrite = !visit.mentalHealth || can('clinical.mental.write');
  return (
    <>
      <PrescriptionEditor
        api={api}
        blockWhileLoading={blockWhileLoading}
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
      <ConnectedTransfers api={api} visit={visit} can={can} onPending={setTransfers} />
    </>
  );
}
