/**
 * useDebtStatementExport — تصدير كشف الحساب من لوحة المتابعة (M-4).
 *
 * الفصل مقصود: المكوّن للعرض فقط، والـ Hook ينسّق (شركة → جلب الكشف →
 * توليد الملف) ويملك حالة التصدير ورسائل النجاح/الخطأ، أما بناء الحمولة
 * فمصدره خدمة نقية `services/debtStatementExport` (بلا partiesService هنا).
 */
import { useCallback, useState } from 'react';
import { useCompany } from '../../settings/hooks';
import { useFeedbackStore } from '../../feedback/store';
import { partiesService } from '../../parties/service';
import {
  exportStatementToExcel,
  generateStatementExcelBlob,
} from '../../parties/utils/statementExcelExporter';
import {
  buildCurrencyStatementFileName,
  splitStatementEntriesByCurrency,
} from '../../parties/utils/statementCurrencySplit';
import { parseError } from '../../../core/utils/errorUtils';
import {
  buildCompanyDoc,
  buildExportOptions,
  toStatementEntries,
  type StatementExportPartyTarget,
} from '../services/debtStatementExport';

export interface DebtStatementExport {
  /** يصدّر كشف حساب الطرف في صف المتابعة أو صندوق الرسائل (Excel) ويملك التنبيهات والخطأ. */
  exportStatement: (row: StatementExportPartyTarget) => Promise<void>;
  /** معرّف الطرف الجاري تصديره — يمنع النقر المزدوج على أزرار الصف. */
  exportingPartyId: string | null;
}

export const useDebtStatementExport = (): DebtStatementExport => {
  const { data: company } = useCompany();
  const { showToast } = useFeedbackStore();
  const [exportingPartyId, setExportingPartyId] = useState<string | null>(null);

  const exportStatement = useCallback(
    async (row: StatementExportPartyTarget): Promise<void> => {
      try {
        setExportingPartyId(row.party_id);
        showToast('جاري إنشاء وتنسيق كشف الحساب الاحترافي (Excel)...', 'info');

        // Fetch ALL currencies so debtors with both SAR & YER automatically receive 2 separate files
        const movements = await partiesService.getStatement(
          row.party_id,
          'customer',
          {},
          company?.id
        );

        const companyDoc = buildCompanyDoc(company ?? null);
        const split = splitStatementEntriesByCurrency(movements, 'customer');

        if (split.isDualOrMultiCurrency) {
          for (let i = 0; i < split.groups.length; i++) {
            const group = split.groups[i];
            if (!group) continue;
            const blob = await generateStatementExcelBlob(
              companyDoc,
              row.party_name,
              group.entries,
              {
                ...buildExportOptions(row),
                currencyCode: group.currency,
              }
            );
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = buildCurrencyStatementFileName(
              row.party_name,
              group.currency,
              'xlsx',
              true
            );
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 4000);
            if (i < split.groups.length - 1) {
              await new Promise<void>(resolve => setTimeout(resolve, 300));
            }
          }
          showToast('تم تحميل كشفين منفصلين Excel (لكل عملة كشف مستقل) بنجاح', 'success');
        } else {
          const singleGroup = split.groups[0];
          await exportStatementToExcel(
            companyDoc,
            row.party_name,
            singleGroup ? singleGroup.entries : toStatementEntries(movements),
            {
              ...buildExportOptions(row),
              ...(singleGroup ? { currencyCode: singleGroup.currency } : {}),
            }
          );
          showToast('تم تحميل كشف الحساب بصيغة Excel بنجاح', 'success');
        }
      } catch (err) {
        showToast(parseError(err).message, 'error');
      } finally {
        setExportingPartyId(null);
      }
    },
    [company, showToast]
  );

  return { exportStatement, exportingPartyId };
};
