/* eslint-disable max-lines-per-function, complexity, @typescript-eslint/strict-boolean-expressions, @typescript-eslint/prefer-nullish-coalescing, @typescript-eslint/no-unnecessary-condition, @typescript-eslint/no-unnecessary-type-assertion */
import { useEffect, useRef, useCallback } from 'react';
import { useAuthStore } from '@/features/auth/store';
import { useBranchFilter } from './useBranchFilter';
import { useFeedbackStore } from '@/features/feedback/store';
import { useNotificationStore } from '@/features/notifications/store';
import { useLiveAlertsStore } from '@/features/notifications/liveAlertsStore';
import { useBranches } from '@/features/settings/hooks';
import type { Branch } from '@/features/settings/types';
import {
  subscribeToCrossBranchActivity,
  type CrossBranchActivityPayload,
} from '../services/crossBranchActivityService';

export const useBranchNotifications = (): void => {
  const { user } = useAuthStore();
  const { branchId: activeBranchId, canSwitchBranches } = useBranchFilter();
  const { showToast } = useFeedbackStore();
  const { addNotification } = useNotificationStore();
  const pushLiveAlert = useLiveAlertsStore(s => s.pushAlert);
  const { data: branches = [] } = useBranches();

  // Ref to hold the latest branches list for realtime callback resolution
  const branchesRef = useRef<Branch[]>([]);
  useEffect(() => {
    branchesRef.current = (branches as Branch[]) || [];
  }, [branches]);

  const resolveBranchName = useCallback((bId?: string | null): string => {
    if (!bId) return 'الفرع الرئيسي';
    const found = branchesRef.current.find(b => b.id === bId);
    return found?.name || 'أحد الفروع';
  }, []);

  const handleActivity = useCallback(
    (payload: CrossBranchActivityPayload) => {
      if (!user?.company_id) return;

      // العزل الصارم بين الفروع: المستخدم المقيد بفرع لا يتلقى إشعارات عمليات الفروع الأخرى
      if (!canSwitchBranches) {
        const isTransferOrInternal =
          payload.type === 'transfer_request' ||
          payload.type === 'transfer_approved' ||
          payload.type === 'transfer_rejected' ||
          payload.type === 'internal_sale' ||
          payload.type === 'interbranch_fulfillment';

        if (!activeBranchId) return;

        if (isTransferOrInternal) {
          const involvesMyBranch =
            payload.branch_id === activeBranchId || payload.target_branch_id === activeBranchId;
          if (!involvesMyBranch) return;
        } else if (payload.type === 'approval_request') {
          const isCompanyWide = payload.branch_id === null || payload.branch_id === undefined;
          if (!isCompanyWide && payload.branch_id !== activeBranchId) return;
        } else if (payload.branch_id !== activeBranchId) {
          return;
        }
      }

      const branchName = payload.branch_name || resolveBranchName(payload.branch_id);
      const targetBranchName =
        payload.target_branch_name || (payload.target_branch_id ? resolveBranchName(payload.target_branch_id) : undefined);

      const amountFormatted =
        typeof payload.amount === 'number' && payload.amount > 0
          ? `${payload.amount.toLocaleString()} ${payload.currency_code || 'ر.ي'}`
          : '';

      const docNumberText = payload.document_number ? `(${payload.document_number})` : '';

      switch (payload.type) {
        // ── 1. طلبات المناقلة بين الفروع ────────────────────────────────────
        case 'transfer_request': {
          const isTarget = activeBranchId === null || payload.target_branch_id === activeBranchId;
          if (isTarget) {
            pushLiveAlert({
              dedupKey: `transfer_in_${payload.id}`,
              kind: 'transfer_request',
              urgency: 'urgent',
              badgeLabel: 'طلب مناقلة عاجل',
              title: `🚨 طلب مناقلة وارد من ${branchName}`,
              message: payload.message || `قام ${branchName} بطلب مناقلة قطع غيار من فرعك — يرجى المراجعة والاعتماد.`,
              metaTags: [
                ...(targetBranchName ? [`${branchName} ← ${targetBranchName}`] : [branchName]),
                ...(payload.item_count ? [`الكمية: ${String(payload.item_count)}`] : []),
              ],
              sticky: true,
              primaryAction: {
                label: 'مراجعة والاعتماد',
                link: '#/inventory',
              },
            });

            addNotification({
              companyId: user.company_id,
              title: `🚨 طلب مناقلة وارد من ${branchName}`,
              message: payload.message || `قام ${branchName} بطلب مناقلة قطع غيار من فرعك`,
              type: 'warning',
              category: 'inventory',
              priority: 'urgent',
              link: '/inventory',
              tag: `transfer_in_${payload.id}`,
              silent: true,
            });
          } else {
            pushLiveAlert({
              dedupKey: `transfer_peer_${payload.id}`,
              kind: 'transfer_request',
              urgency: 'normal',
              badgeLabel: 'حركة مناقلة',
              title: '🔄 طلب مناقلة بين الفروع',
              message: `طلب مناقلة بين ${branchName} و ${targetBranchName || 'فرع شقيق'}`,
              metaTags: [`${branchName} ← ${targetBranchName || 'فرع'}`],
              sticky: false,
              autoDismissMs: 8000,
              primaryAction: {
                label: 'عرض المناقلات',
                link: '#/inventory',
              },
            });

            addNotification({
              companyId: user.company_id,
              title: '🔄 طلب مناقلة بين الفروع',
              message: `طلب مناقلة بين ${branchName} و ${targetBranchName || 'فرع شقيق'}`,
              type: 'info',
              category: 'inventory',
              priority: 'normal',
              link: '/inventory',
              tag: `transfer_peer_${payload.id}`,
            });
          }
          break;
        }

        case 'transfer_approved': {
          const isRequester = activeBranchId === null || payload.target_branch_id === activeBranchId;
          pushLiveAlert({
            dedupKey: `transfer_app_${payload.id}`,
            kind: 'transfer_approved',
            urgency: isRequester ? 'high' : 'normal',
            badgeLabel: 'اعتماد وشحن مناقلة',
            title: isRequester ? `✅ تم اعتماد وشحن طلب المناقلة من [${branchName}]` : `📦 شحن مناقلة من [${branchName}]`,
            message: payload.message || `تم اعتماد وشحن طلب المناقلة بنجاح`,
            metaTags: targetBranchName ? [`${branchName} → ${targetBranchName}`] : [branchName],
            sticky: false,
            autoDismissMs: 10000,
            primaryAction: {
              label: 'عرض المناقلات',
              link: '#/inventory',
            },
          });

          addNotification({
            companyId: user.company_id,
            title: isRequester ? '✅ اعتماد وشحن طلب المناقلة' : '📦 شحن مناقلة مخزون',
            message: payload.message || `تم اعتماد وشحن المناقلة من ${branchName}`,
            type: 'success',
            category: 'inventory',
            priority: isRequester ? 'high' : 'normal',
            link: '/inventory',
            tag: `transfer_app_${payload.id}`,
            silent: true,
          });
          break;
        }

        case 'transfer_rejected': {
          const isRequester = activeBranchId === null || payload.target_branch_id === activeBranchId;
          pushLiveAlert({
            dedupKey: `transfer_rej_${payload.id}`,
            kind: 'transfer_rejected',
            urgency: isRequester ? 'high' : 'normal',
            badgeLabel: 'رفض مناقلة',
            title: isRequester ? `❌ تم رفض طلب المناقلة من [${branchName}]` : `رفض مناقلة في [${branchName}]`,
            message: payload.message || `تم رفض طلب المناقلة من قبل ${branchName}`,
            metaTags: targetBranchName ? [`${branchName} ↔ ${targetBranchName}`] : [branchName],
            sticky: false,
            autoDismissMs: 11000,
            primaryAction: {
              label: 'عرض التفاصيل',
              link: '#/inventory',
            },
          });

          addNotification({
            companyId: user.company_id,
            title: '❌ رفض طلب مناقلة',
            message: payload.message || `تم رفض طلب المناقلة من قبل ${branchName}`,
            type: 'error',
            category: 'inventory',
            priority: 'normal',
            link: '/inventory',
            tag: `transfer_rej_${payload.id}`,
            silent: true,
          });
          break;
        }

        // ── 2. مبيعات الفروع ───────────────────────────────────────────────
        case 'sale_created': {
          pushLiveAlert({
            dedupKey: `sale_${payload.id}`,
            kind: 'sale',
            urgency: 'normal',
            badgeLabel: 'مبيعات مباشرة',
            title: `${payload.title} — ${branchName}`,
            message: `${payload.message} ${docNumberText} ${amountFormatted ? `بقيمة ${amountFormatted}` : ''}`.trim(),
            metaTags: [branchName, ...(amountFormatted ? [amountFormatted] : [])],
            sticky: false,
            autoDismissMs: 6500,
            primaryAction: {
              label: 'عرض المبيعات',
              link: '#/sales',
            },
          });

          addNotification({
            companyId: user.company_id,
            title: `${payload.title} - ${branchName}`,
            message: `${payload.message} ${docNumberText} ${amountFormatted ? `بقيمة ${amountFormatted}` : ''}`,
            type: 'info',
            category: 'sales',
            priority: 'normal',
            link: '/sales',
            tag: `sale_${payload.id}`,
            silent: true,
          });
          break;
        }

        // ── 3. مشتريات الفروع ──────────────────────────────────────────────
        case 'purchase_created': {
          pushLiveAlert({
            dedupKey: `purchase_${payload.id}`,
            kind: 'purchase',
            urgency: 'normal',
            badgeLabel: 'مشتريات',
            title: `${payload.title} — ${branchName}`,
            message: `${payload.message} ${docNumberText} ${amountFormatted ? `بقيمة ${amountFormatted}` : ''}`.trim(),
            metaTags: [branchName, ...(amountFormatted ? [amountFormatted] : [])],
            sticky: false,
            autoDismissMs: 6500,
            primaryAction: {
              label: 'عرض المشتريات',
              link: '#/purchases',
            },
          });

          addNotification({
            companyId: user.company_id,
            title: `${payload.title} - ${branchName}`,
            message: `${payload.message} ${docNumberText} ${amountFormatted ? `بقيمة ${amountFormatted}` : ''}`,
            type: 'info',
            category: 'sales',
            priority: 'normal',
            link: '/purchases',
            tag: `purchase_${payload.id}`,
            silent: true,
          });
          break;
        }

        // ── 4. السندات المالية (قبض / صرف) ──────────────────────────────────
        case 'bond_created': {
          pushLiveAlert({
            dedupKey: `bond_${payload.id}`,
            kind: 'bond',
            urgency: 'normal',
            badgeLabel: 'سند مالي',
            title: `${payload.title} — ${branchName}`,
            message: `${payload.message} ${docNumberText} ${amountFormatted ? `بمبلغ ${amountFormatted}` : ''}`.trim(),
            metaTags: [branchName, ...(amountFormatted ? [amountFormatted] : [])],
            sticky: false,
            autoDismissMs: 6500,
            primaryAction: {
              label: 'عرض السندات',
              link: '#/bonds',
            },
          });

          addNotification({
            companyId: user.company_id,
            title: `${payload.title} - ${branchName}`,
            message: `${payload.message} ${docNumberText} ${amountFormatted ? `بمبلغ ${amountFormatted}` : ''}`,
            type: 'info',
            category: 'finance',
            priority: 'normal',
            link: '/bonds',
            tag: `bond_${payload.id}`,
            silent: true,
          });
          break;
        }

        // ── 5. عروض الأسعار ───────────────────────────────────────────────
        case 'quotation_created': {
          showToast(
            `📑 عرض أسعار جديد في [${branchName}] ${docNumberText} ${amountFormatted}`,
            'info',
            undefined,
            {
              label: 'عرض الأسعار',
              onClick: () => {
                window.location.hash = '#/sales';
              },
            }
          );

          addNotification({
            companyId: user.company_id,
            title: `عرض أسعار - ${branchName}`,
            message: `${payload.message} ${docNumberText} ${amountFormatted ? `بقيمة ${amountFormatted}` : ''}`,
            type: 'info',
            category: 'sales',
            priority: 'normal',
            link: '/sales',
            tag: `quote_${payload.id}`,
          });
          break;
        }

        // ── 6. المنتجات المطلوبة (المطلوبات) ──────────────────────────────
        case 'requisition_created': {
          showToast(
            `📋 طلب منتجات مطلوبة جديد في [${branchName}] ${docNumberText}`,
            'info',
            undefined,
            {
              label: 'عرض المطلوبات',
              onClick: () => {
                window.location.hash = '#/sales';
              },
            }
          );

          addNotification({
            companyId: user.company_id,
            title: `طلب منتجات مطلوبة - ${branchName}`,
            message: `${payload.message} ${docNumberText}`,
            type: 'info',
            category: 'inventory',
            priority: 'normal',
            link: '/sales',
            tag: `req_${payload.id}`,
          });
          break;
        }

        // ── 7. مبيعات داخلية مسجلة في جدول branch_notifications ───────────
        case 'internal_sale': {
          if (activeBranchId === null || payload.target_branch_id === activeBranchId) {
            pushLiveAlert({
              dedupKey: `internal_sale_${payload.id}`,
              kind: 'internal_sale',
              urgency: 'high',
              badgeLabel: 'مبيعات بينية',
              title: '🔄 تنبيه مبيعات داخلية بين الفروع',
              message: payload.message,
              metaTags: targetBranchName ? [targetBranchName] : [],
              sticky: true,
              primaryAction: {
                label: 'عرض المبيعات',
                link: '#/sales',
              },
            });

            addNotification({
              companyId: user.company_id,
              title: 'تنبيه مبيعات داخلية بين الفروع',
              message: payload.message,
              type: 'info',
              category: 'sales',
              priority: 'high',
              link: '/sales',
              tag: `internal_sale_${payload.id}`,
              silent: true,
            });
          }
          break;
        }

        // ── 8. أذون التسليم البيني (بيع في فرع واستلام العميل من فرعك!) ──
        case 'interbranch_fulfillment': {
          const isFulfilling = activeBranchId === null || payload.target_branch_id === activeBranchId;
          if (isFulfilling) {
            pushLiveAlert({
              dedupKey: `ful_${payload.id}`,
              kind: 'fulfillment',
              urgency: 'urgent',
              badgeLabel: 'تسليم عميل في فرعك',
              title: `🚚 فاتورة بيع من [${branchName}] — الاستلام من فرعك!`,
              message: payload.message || `تم بيع فاتورة وطلب تسليم البضاعة من مخزن ${targetBranchName || 'فرعك'}`,
              metaTags: [
                `${branchName} ← ${targetBranchName || 'فرعك'}`,
                ...(payload.item_count ? [`الكمية: ${String(payload.item_count)}`] : []),
              ],
              sticky: true,
              primaryAction: {
                label: 'فتح أذون التسليم',
                link: '#/inventory',
              },
            });

            addNotification({
              companyId: user.company_id,
              title: `🚚 إذن تسليم عميل وارد من ${branchName}`,
              message: payload.message || `عميل قادم لاستلام بضاعة فاتورة مبيعة من ${branchName}`,
              type: 'warning',
              category: 'inventory',
              priority: 'urgent',
              link: '/inventory',
              tag: `ful_${payload.id}`,
              silent: true,
            });
          }
          break;
        }

        // ── 9. طلبات الاعتماد المزدوج (Maker-Checker) ──
        case 'approval_request': {
          const userRole = (user.role ?? '').toLowerCase();
          const isApprover = ['owner', 'admin', 'manager'].includes(userRole) || canSwitchBranches;
          if (isApprover) {
            pushLiveAlert({
              dedupKey: `apr_${payload.id}`,
              kind: 'transfer_request',
              urgency: 'urgent',
              badgeLabel: 'طلب اعتماد مزدوج',
              title: `🛡️ ${payload.title}`,
              message: payload.message || 'يوجد طلب عملية حساسة بانتظار اعتماد الإدارة',
              metaTags: [
                branchName,
                ...(payload.amount !== undefined
                  ? [`${payload.amount.toLocaleString('en-US')} ${payload.currency_code ?? 'SAR'}`]
                  : []),
              ],
              sticky: true,
              primaryAction: {
                label: 'مراجعة والقرار',
                link: '#/daily-reconciliation',
              },
            });

            addNotification({
              companyId: user.company_id,
              title: `🛡️ ${payload.title}`,
              message: payload.message || 'طلب اعتماد حساس بانتظار المراجعة',
              type: 'warning',
              category: 'system',
              priority: 'urgent',
              link: '/daily-reconciliation',
              tag: `apr_${payload.id}`,
              silent: true,
            });
          }
          break;
        }

        default:
          break;
      }
    },
    [
      user?.company_id,
      user?.role,
      activeBranchId,
      canSwitchBranches,
      pushLiveAlert,
      showToast,
      addNotification,
      resolveBranchName,
    ]
  );

  const handleActivityRef = useRef(handleActivity);
  useEffect(() => {
    handleActivityRef.current = handleActivity;
  }, [handleActivity]);

  useEffect(() => {
    if (!user?.company_id) return;

    const unsubscribe = subscribeToCrossBranchActivity(
      user.company_id,
      user.id,
      activity => {
        handleActivityRef.current(activity);
      }
    );

    return () => {
      unsubscribe();
    };
  }, [user?.company_id, user?.id]);
};
