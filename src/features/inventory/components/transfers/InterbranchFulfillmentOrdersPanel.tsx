import React, { useState } from 'react';
import { Truck, CheckCircle2, Clock, XCircle, PackageCheck, Building2, QrCode } from 'lucide-react';
import {
  useInterbranchFulfillmentOrders,
  useUpdateInterbranchFulfillmentStatus,
  type InterbranchFulfillmentOrder,
} from '../../hooks/useInterbranchFulfillmentOrders';
import { FulfillmentHandoverQrModal } from './FulfillmentHandoverQrModal';
import { useBranchFilter } from '@/features/branches/hooks/useBranchFilter';
import Button from '@/ui/base/Button';

const STATUS_BADGES: Record<string, { label: string; cls: string }> = {
  pending_pickup: {
    label: 'بانتظار التسليم',
    cls: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
  },
  dispatched: {
    label: 'تم التجهيز / بالطريق',
    cls: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200',
  },
  delivered: {
    label: 'تم التسليم',
    cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200',
  },
  cancelled: {
    label: 'ملغي (فاتورة ملغاة)',
    cls: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200',
  },
};

export const InterbranchFulfillmentOrdersPanel: React.FC = () => {
  const { branchId } = useBranchFilter();
  const { data: orders = [], isLoading } = useInterbranchFulfillmentOrders(branchId);
  const { mutate: updateStatus, isPending } = useUpdateInterbranchFulfillmentStatus();
  const [qrOrder, setQrOrder] = useState<InterbranchFulfillmentOrder | null>(null);

  if (isLoading || orders.length === 0) return null;

  const pendingCount = orders.filter(
    o => o.status === 'pending_pickup' && (!branchId || o.fulfilling_branch_id === branchId)
  ).length;

  return (
    <div className="mb-4 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3 dark:border-indigo-900/60 dark:bg-indigo-950/20">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Truck size={16} className="text-indigo-600 dark:text-indigo-400" />
          <h3 className="text-xs font-black text-indigo-950 dark:text-indigo-100">
            أذون التسليم البيني للفواتير (Cross-Branch Fulfillment)
          </h3>
          {pendingCount > 0 && (
            <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-black text-white">
              {pendingCount} بانتظار التسليم
            </span>
          )}
        </div>
        <span className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
          التسوية المحاسبية بالتكلفة عبر 3300 جاري الفروع
        </span>
      </div>

      <div className="overflow-x-auto rounded-lg border border-indigo-100 bg-white dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full text-right text-xs">
          <thead className="border-b bg-slate-50 text-[10px] font-black text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
            <tr>
              <th className="px-2.5 py-2">الفاتورة والعميل</th>
              <th className="px-2.5 py-2">الصنف والكمية</th>
              <th className="px-2.5 py-2">من مخزن ← لفرع</th>
              <th className="px-2.5 py-2 text-center">الحالة</th>
              <th className="px-2.5 py-2 text-center">الإجراء</th>
            </tr>
          </thead>
          <tbody className="divide-y dark:divide-slate-800">
            {orders.slice(0, 20).map(order => {
              const badge = STATUS_BADGES[order.status] ?? STATUS_BADGES.pending_pickup;
              const isFulfillingBranch = !branchId || order.fulfilling_branch_id === branchId;
              const canAct =
                isFulfillingBranch &&
                (order.status === 'pending_pickup' || order.status === 'dispatched');

              return (
                <tr key={order.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-2.5 py-2">
                    <div className="font-mono text-[11px] font-black text-slate-900 dark:text-white">
                      {order.invoice?.invoice_number || '---'}
                    </div>
                    <div className="text-[10px] font-bold text-slate-500">
                      {order.invoice?.party?.name || 'عميل نقدي'}
                    </div>
                  </td>
                  <td className="px-2.5 py-2">
                    <div className="font-bold text-slate-800 dark:text-slate-100">
                      {order.product?.name_ar || '---'}
                    </div>
                    <div className="text-[10px] font-bold text-slate-500">
                      الكمية: <span className="font-mono text-indigo-600">{order.quantity}</span>
                      {order.product?.part_number ? ` | رقم: ${order.product.part_number}` : ''}
                    </div>
                  </td>
                  <td className="px-2.5 py-2 text-[11px] font-bold text-slate-700 dark:text-slate-300">
                    <span className="inline-flex items-center gap-1">
                      <Building2 size={12} className="text-indigo-500" />
                      {order.fulfilling_warehouse?.name_ar || order.fulfilling_branch?.name_ar || '---'}
                    </span>
                    <span className="mx-1 text-slate-400">←</span>
                    <span>{order.selling_branch?.name_ar || '---'}</span>
                  </td>
                  <td className="px-2.5 py-2 text-center">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black ${badge.cls}`}
                    >
                      {order.status === 'delivered' && <CheckCircle2 size={11} />}
                      {order.status === 'pending_pickup' && <Clock size={11} />}
                      {order.status === 'cancelled' && <XCircle size={11} />}
                      {order.status === 'dispatched' && <PackageCheck size={11} />}
                      {badge.label}
                    </span>
                  </td>
                  <td className="px-2.5 py-2 text-center">
                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setQrOrder(order);
                        }}
                        title="عرض وطباعة بوليصة التسليم QR"
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 text-[10px] font-black text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300"
                      >
                        <QrCode size={12} /> QR
                      </button>
                      {canAct && order.status === 'pending_pickup' && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isPending}
                          onClick={() => updateStatus({ orderId: order.id, status: 'dispatched' })}
                          className="h-7 px-2 text-[10px]"
                        >
                          تم التجهيز
                        </Button>
                      )}
                      {canAct && (
                        <Button
                          size="sm"
                          disabled={isPending}
                          onClick={() => updateStatus({ orderId: order.id, status: 'delivered' })}
                          className="h-7 bg-emerald-600 px-2 text-[10px] text-white hover:bg-emerald-700"
                        >
                          تأكيد التسليم
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <FulfillmentHandoverQrModal
        order={qrOrder}
        canDeliver={
          qrOrder !== null &&
          (!branchId || qrOrder.fulfilling_branch_id === branchId) &&
          (qrOrder.status === 'pending_pickup' || qrOrder.status === 'dispatched')
        }
        isPending={isPending}
        onClose={() => {
          setQrOrder(null);
        }}
        onConfirmDelivered={orderId => {
          updateStatus({ orderId, status: 'delivered' });
        }}
      />
    </div>
  );
};
