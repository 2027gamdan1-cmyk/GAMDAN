import { type FC, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { CheckCircle2, Printer, X } from 'lucide-react';
import type { InterbranchFulfillmentOrder } from '../../hooks/useInterbranchFulfillmentOrders';

interface FulfillmentHandoverQrModalProps {
  order: InterbranchFulfillmentOrder | null;
  canDeliver: boolean;
  isPending: boolean;
  onClose: () => void;
  onConfirmDelivered: (orderId: string) => void;
}

const useOrderQrDataUrl = (order: InterbranchFulfillmentOrder | null): string => {
  const [qrUrl, setQrUrl] = useState('');

  useEffect(() => {
    if (order === null) {
      setQrUrl('');
      return;
    }
    const payload = JSON.stringify({
      type: 'fulfillment_handover',
      id: order.id,
      inv: order.invoice?.invoice_number ?? '',
      qty: order.quantity,
    });
    let active = true;
    void QRCode.toDataURL(payload, { width: 220, margin: 1 })
      .then(url => {
        if (active) setQrUrl(url);
      })
      .catch(() => {
        if (active) setQrUrl('');
      });
    return () => {
      active = false;
    };
  }, [order]);

  return qrUrl;
};

const DetailRow: FC<{ label: string; value: string; mono?: boolean; highlight?: boolean }> = ({
  label,
  value,
  mono = false,
  highlight = false,
}) => (
  <div className="flex justify-between gap-2">
    <span className="text-slate-500">{label}</span>
    <span
      className={`${mono ? 'font-mono' : ''} ${
        highlight ? 'text-sm font-black text-indigo-700 dark:text-indigo-300' : 'font-bold'
      }`}
    >
      {value}
    </span>
  </div>
);

const resolveRouteLabel = (order: InterbranchFulfillmentOrder): string => {
  const fromWh = order.fulfilling_warehouse?.name_ar;
  const fromBr = order.fulfilling_branch?.name;
  const fromLabel = fromWh ?? fromBr ?? '---';
  const toLabel = order.selling_branch?.name ?? '---';
  return `${fromLabel} ← ${toLabel}`;
};

const HandoverDetails: FC<{ order: InterbranchFulfillmentOrder }> = ({ order }) => (
  <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-800/60">
    <DetailRow label="رقم الفاتورة:" value={order.invoice?.invoice_number ?? '---'} mono />
    <DetailRow label="العميل:" value={order.invoice?.party?.name ?? 'عميل نقدي'} />
    <DetailRow label="الصنف:" value={order.product?.name_ar ?? '---'} />
    <DetailRow label="الكمية المصرّح بتسليمها:" value={String(order.quantity)} mono highlight />
    <DetailRow label="المسار:" value={resolveRouteLabel(order)} />
  </div>
);

const HandoverHeader: FC<{ shortCode: string; onClose: () => void }> = ({ shortCode, onClose }) => (
  <div className="flex items-center justify-between border-b border-slate-200 pb-2 dark:border-slate-800">
    <div>
      <h3 className="text-sm font-black text-slate-900 dark:text-white">
        بوليصة إثبات تسليم بيني (QR)
      </h3>
      <p className="font-mono text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
        رمز التحقق: {shortCode}
      </p>
    </div>
    <button
      type="button"
      onClick={onClose}
      aria-label="إغلاق"
      className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 no-print"
    >
      <X size={16} />
    </button>
  </div>
);

const HandoverFooter: FC<{
  canDeliver: boolean;
  isPending: boolean;
  onConfirm: () => void;
}> = ({ canDeliver, isPending, onConfirm }) => (
  <div className="no-print flex flex-wrap items-center justify-between gap-2 pt-1">
    <button
      type="button"
      onClick={() => {
        window.print();
      }}
      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-black text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
    >
      <Printer size={14} /> طباعة البوليصة
    </button>
    {canDeliver && (
      <button
        type="button"
        disabled={isPending}
        onClick={onConfirm}
        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-black text-white hover:bg-emerald-700 disabled:opacity-50"
      >
        <CheckCircle2 size={14} /> تأكيد التسليم الآن
      </button>
    )}
  </div>
);

/**
 * Printable QR Handover Slip proving authorization before releasing inter-branch goods.
 */
export const FulfillmentHandoverQrModal: FC<FulfillmentHandoverQrModalProps> = ({
  order,
  canDeliver,
  isPending,
  onClose,
  onConfirmDelivered,
}) => {
  const qrUrl = useOrderQrDataUrl(order);
  if (order === null) return null;

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[280] flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-sm"
    >
      <div
        id="qr-handover-printable"
        className="w-full max-w-md space-y-3 rounded-2xl border border-indigo-200 bg-white p-4 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        <HandoverHeader shortCode={order.id.slice(0, 8).toUpperCase()} onClose={onClose} />
        <div className="flex flex-col items-center gap-1.5 py-1">
          {qrUrl !== '' && (
            <img
              src={qrUrl}
              alt="رمز QR لتسليم البضاعة"
              className="h-44 w-44 rounded-xl border border-slate-200 bg-white p-2 shadow-sm"
            />
          )}
          <span className="text-[10px] font-bold text-slate-500">
            يُبرز للعميل أو أمين المخزن للتحقق ومنع التسليم المزدوج
          </span>
        </div>
        <HandoverDetails order={order} />
        <HandoverFooter
          canDeliver={canDeliver}
          isPending={isPending}
          onConfirm={() => {
            onConfirmDelivered(order.id);
          }}
        />
      </div>
    </div>
  );
};

export default FulfillmentHandoverQrModal;
