import { useCallback, useMemo, useState } from 'react';
import { useAuthStore } from '../../auth/store';
import { useBranchFilter } from '../../branches/hooks/useBranchFilter';
import { usePaymentAccounts, type PaymentAccount } from '../../accounting/hooks/usePaymentAccounts';
import { useFeedbackStore } from '../../feedback/store';
import { formatLocalDate } from '../../../core/utils/dateUtils';
import { parseError } from '../../../core/utils/errorUtils';
import { enableWorkbookRtl, loadXLSX, sanitizeFileName } from '../../../core/utils/excelExporterBase';
import {
  downloadExchangeTemplateExcel,
  parseExchangeStatementFile,
  type ParsedExchangeStatement,
} from './exchangeStatementParser';
import {
  reconcileExchangeStatement,
  type ReconciliationMatchStatus,
  type ReconciliationResult,
} from './exchangeReconciliationMatcher';
import {
  exchangeReconciliationApi,
  type ExchangeLedgerResult,
} from './exchangeReconciliationApi';

const getMonthStart = (): string => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
};

const STATUS_LABEL: Record<ReconciliationMatchStatus, string> = {
  matched_exact: 'مطابق تماماً',
  matched_fuzzy: 'مطابق (ضمن مهلة التاريخ)',
  duplicate_suspect: 'مشتبه بتكراره',
  exchange_only: 'بالصرافة فقط (غير مقيد)',
  system_only: 'بالنظام فقط',
};

export interface ExchangeReconciliationController {
  accounts: PaymentAccount[];
  accountsLoading: boolean;
  selectedAccountId: string;
  setSelectedAccountId: (id: string) => void;
  selectedAccount: PaymentAccount | null;
  fromDate: string;
  setFromDate: (date: string) => void;
  toDate: string;
  setToDate: (date: string) => void;
  dateToleranceDays: number;
  setDateToleranceDays: (days: number) => void;
  statusFilter: ReconciliationMatchStatus | 'all';
  setStatusFilter: (status: ReconciliationMatchStatus | 'all') => void;
  uploadedFileName: string;
  parsedStatement: ParsedExchangeStatement | null;
  ledgerData: ExchangeLedgerResult | null;
  reconciliation: ReconciliationResult | null;
  filteredRows: ReconciliationResult['rows'];
  isRunning: boolean;
  handleFileUpload: (file: File) => Promise<void>;
  handleRunComparison: () => Promise<void>;
  handleDownloadTemplate: () => Promise<void>;
  handleExportDiscrepancies: () => Promise<void>;
  handleReset: () => void;
}

export const useExchangeReconciliation = (): ExchangeReconciliationController => {
  const companyId = useAuthStore(s => s.user?.company_id);
  const { branchId } = useBranchFilter();
  const { showToast } = useFeedbackStore();
  const { data: accounts, isLoading: accountsLoading } = usePaymentAccounts();

  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [fromDate, setFromDate] = useState<string>(() => getMonthStart());
  const [toDate, setToDate] = useState<string>(() => formatLocalDate());
  const [dateToleranceDays, setDateToleranceDays] = useState(2);
  const [statusFilter, setStatusFilter] = useState<ReconciliationMatchStatus | 'all'>('all');
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [parsedStatement, setParsedStatement] = useState<ParsedExchangeStatement | null>(null);
  const [ledgerData, setLedgerData] = useState<ExchangeLedgerResult | null>(null);
  const [isRunning, setIsRunning] = useState(false);

  // Clear stale ledger results whenever scope changes so Account A data never shows under Account B.
  const wrappedSetSelectedAccountId = useCallback((id: string) => {
    setSelectedAccountId(id);
    setLedgerData(null);
  }, []);
  const wrappedSetFromDate = useCallback((val: string) => {
    setFromDate(val);
    setLedgerData(null);
  }, []);
  const wrappedSetToDate = useCallback((val: string) => {
    setToDate(val);
    setLedgerData(null);
  }, []);

  const selectedAccount = useMemo(
    () => accounts.find(a => a.id === selectedAccountId) ?? null,
    [accounts, selectedAccountId]
  );

  const reconciliation = useMemo<ReconciliationResult | null>(() => {
    if (!parsedStatement || !ledgerData) return null;
    return reconcileExchangeStatement(ledgerData.movements, parsedStatement.entries, {
      dateToleranceDays,
      amountTolerance: 0.5,
    });
  }, [parsedStatement, ledgerData, dateToleranceDays]);

  const filteredRows = useMemo(() => {
    if (!reconciliation) return [];
    if (statusFilter === 'all') return reconciliation.rows;
    if (statusFilter === 'matched_exact') {
      return reconciliation.rows.filter(
        r => r.status === 'matched_exact' || r.status === 'matched_fuzzy'
      );
    }
    return reconciliation.rows.filter(r => r.status === statusFilter);
  }, [reconciliation, statusFilter]);

  const handleFileUpload = useCallback(
    async (file: File) => {
      try {
        const parsed = await parseExchangeStatementFile(file);
        setParsedStatement(parsed);
        setUploadedFileName(file.name);
        showToast(`تمت قراءة ${parsed.entries.length} حركة من كشف الصرافة بنجاح`, 'success');
      } catch (error) {
        showToast(parseError(error).message, 'error');
      }
    },
    [showToast]
  );

  const handleRunComparison = useCallback(async () => {
    if (!companyId) {
      showToast('جلسة العمل غير صالحة', 'error');
      return;
    }
    if (!selectedAccountId) {
      showToast('يرجى اختيار حساب الصرافة أو البنك أولاً', 'warning');
      return;
    }
    if (!parsedStatement) {
      showToast('يرجى رفع ملف كشف الصرافة (Excel / CSV) أولاً', 'warning');
      return;
    }
    try {
      setIsRunning(true);
      const ledger = await exchangeReconciliationApi.getAccountMovements({
        companyId,
        accountId: selectedAccountId,
        from: fromDate,
        to: toDate,
        branchId,
      });
      setLedgerData(ledger);
      showToast(`تم جلب ${ledger.movements.length} حركة من النظام وإتمام المطابقة`, 'success');
    } catch (error) {
      showToast(parseError(error).message, 'error');
    } finally {
      setIsRunning(false);
    }
  }, [companyId, selectedAccountId, parsedStatement, fromDate, toDate, branchId, showToast]);

  const handleDownloadTemplate = useCallback(async () => {
    try {
      await downloadExchangeTemplateExcel();
      showToast('تم تحميل نموذج كشف الصرافة (Excel)', 'success');
    } catch (error) {
      showToast(parseError(error).message, 'error');
    }
  }, [showToast]);

  const handleExportDiscrepancies = useCallback(async () => {
    if (!reconciliation || !selectedAccount) return;
    try {
      const XLSX = await loadXLSX();
      const dataRows = [
        ['الحالة', 'التاريخ', 'الاتجاه', 'المبلغ', 'بيان الصرافة', 'مرجع الصرافة', 'بيان النظام', 'مرجع النظام', 'فرق الأيام'],
        ...filteredRows.map(row => [
          STATUS_LABEL[row.status],
          row.date,
          row.direction === 'debit' ? 'مدين / وارد' : 'دائن / صادر',
          row.amount,
          row.exchange?.description ?? '—',
          row.exchange?.reference ?? '—',
          row.system?.description ?? '—',
          row.system?.reference ?? '—',
          row.dateDiffDays ?? '—',
        ]),
      ];
      const sheet = XLSX.utils.aoa_to_sheet(dataRows);
      sheet['!cols'] = [
        { wch: 24 },
        { wch: 12 },
        { wch: 14 },
        { wch: 14 },
        { wch: 30 },
        { wch: 14 },
        { wch: 30 },
        { wch: 14 },
        { wch: 10 },
      ];
      const wb = XLSX.utils.book_new();
      enableWorkbookRtl(wb);
      XLSX.utils.book_append_sheet(wb, sheet, 'تقرير المطابقة');
      XLSX.writeFile(wb, `${sanitizeFileName(`مطابقة_${selectedAccount.name_ar}_${toDate}`)}.xlsx`);
      showToast('تم تصدير تقرير فروقات المطابقة (Excel)', 'success');
    } catch (error) {
      showToast(parseError(error).message, 'error');
    }
  }, [reconciliation, selectedAccount, filteredRows, toDate, showToast]);

  const handleReset = useCallback(() => {
    setParsedStatement(null);
    setLedgerData(null);
    setUploadedFileName('');
    setStatusFilter('all');
  }, []);

  return {
    accounts,
    accountsLoading,
    selectedAccountId,
    setSelectedAccountId: wrappedSetSelectedAccountId,
    selectedAccount,
    fromDate,
    setFromDate: wrappedSetFromDate,
    toDate,
    setToDate: wrappedSetToDate,
    dateToleranceDays,
    setDateToleranceDays,
    statusFilter,
    setStatusFilter,
    uploadedFileName,
    parsedStatement,
    ledgerData,
    reconciliation,
    filteredRows,
    isRunning,
    handleFileUpload,
    handleRunComparison,
    handleDownloadTemplate,
    handleExportDiscrepancies,
    handleReset,
  };
};
