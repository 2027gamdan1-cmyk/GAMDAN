import { useCallback, useMemo } from 'react';
import type { Bond } from '../types';
import { toBaseCurrency } from '../../../core/utils';
import { useDeleteBond } from '../hooks';
import { useCompany } from '../../settings/hooks';
import { useInvoiceSettings } from '../../settings/settingsStore';
import { useAuthStore } from '../../auth/store';
import { bondsService } from '../service';
import { shareTextViaWhatsApp } from '../../../core/utils/shareUtils';
import {
  buildBondWhatsAppText,
  deriveBondVoucherMeta,
} from '../components/voucher/bondVoucherHelpers';
import { logger } from '../../../core/utils/logger';

export interface BondsPageTotals {
  receipts: number;
  payments: number;
  transfers: number;
  net: number;
  count: number;
}

export interface UseBondActionsReturn {
  filteredBonds: Bond[];
  pageTotals: BondsPageTotals;
  handleDelete: (id: string, number: string) => void;
  handleWhatsAppShare: (bond: Bond) => Promise<void>;
  handleExport: (bond: Bond) => Promise<void>;
}

function resolveBondBaseAmount(bond: Bond): number {
  if (bond.base_amount !== undefined) return bond.base_amount;
  try {
    return toBaseCurrency({
      amount: bond.amount,
      currency_code: bond.currency_code || 'SAR',
      exchange_rate: bond.exchange_rate ?? 1,
    });
  } catch {
    return bond.amount;
  }
}

function computePageTotals(bonds: Bond[]): BondsPageTotals {
  let receipts = 0;
  let payments = 0;
  let transfers = 0;
  for (const b of bonds) {
    const amt = resolveBondBaseAmount(b);
    if (b.type === 'receipt') receipts += amt;
    else if (b.type === 'payment') payments += amt;
    else transfers += amt;
  }
  return {
    receipts,
    payments,
    transfers,
    net: receipts - payments,
    count: bonds.length,
  };
}

const firstNonEmpty = (a?: string | null, b?: string | null, fallback = ''): string => {
  if (a != null && a !== '') return a;
  if (b != null && b !== '') return b;
  return fallback;
};

async function sendBondToWhatsApp(
  bond: Bond,
  companyId: string | undefined,
  companyNameAr: string
): Promise<void> {
  let phone = (bond.party_phone ?? '').trim();
  const partyId = bond.party_id ?? '';
  const cid = companyId ?? '';
  if (phone === '' && partyId !== '' && cid !== '') {
    phone = ((await bondsService.getPartyPhone(cid, partyId)) ?? '').trim();
  }
  const meta = deriveBondVoucherMeta(bond);
  const text = buildBondWhatsAppText({
    bond,
    meta,
    waHeader: companyNameAr,
    voucherBalance: null,
  });
  shareTextViaWhatsApp(text, phone !== '' ? phone : undefined);
}

function filterBondsByTerm(bonds: Bond[], searchTerm: string): Bond[] {
  const term = searchTerm.trim().toLowerCase();
  if (term === '') return bonds;
  return bonds.filter(
    b =>
      b.description.toLowerCase().includes(term) ||
      b.account_name.toLowerCase().includes(term) ||
      (b.counterparty_account_name ?? '').toLowerCase().includes(term) ||
      (b.party_name ?? '').toLowerCase().includes(term) ||
      b.payment_number.toLowerCase().includes(term)
  );
}

/**
 * Filters bonds, computes aggregate SAR totals, and handles delete / Excel export /
 * direct customer WhatsApp share cleanly outside presentation views.
 */
export const useBondActions = (bonds: Bond[], searchTerm: string): UseBondActionsReturn => {
  const { mutate: deleteBond } = useDeleteBond();
  const { data: settingsCompany } = useCompany();
  const invoiceSettings = useInvoiceSettings();
  const companyId = useAuthStore(s => s.user?.company_id);

  const filteredBonds = useMemo(() => filterBondsByTerm(bonds, searchTerm), [bonds, searchTerm]);
  const pageTotals = useMemo(() => computePageTotals(filteredBonds), [filteredBonds]);

  const companyMeta = useMemo(
    () => ({
      name_ar: firstNonEmpty(invoiceSettings.company_name_ar, settingsCompany?.name_ar, 'اسم الشركة'),
      address: firstNonEmpty(invoiceSettings.company_address, settingsCompany?.address),
      phone: firstNonEmpty(invoiceSettings.company_phone, settingsCompany?.phone),
      tax_number: firstNonEmpty(settingsCompany?.tax_number, undefined, '---'),
    }),
    [invoiceSettings, settingsCompany]
  );

  const handleDelete = useCallback(
    (id: string, number: string) => {
      if (window.confirm(`هل أنت متأكد من حذف السند رقم (${number})؟`)) deleteBond(id);
    },
    [deleteBond]
  );

  const handleWhatsAppShare = useCallback(
    async (bond: Bond) => {
      try {
        await sendBondToWhatsApp(bond, companyId, companyMeta.name_ar);
      } catch (err) {
        logger.error('BondsList', 'WhatsApp share failed', err);
      }
    },
    [companyId, companyMeta.name_ar]
  );

  const handleExport = useCallback(
    async (bond: Bond) => {
      const { exportSingleBondToExcel } = await import('../../../core/utils/bondExcelExporter');
      await exportSingleBondToExcel(companyMeta, bond);
    },
    [companyMeta]
  );

  return { filteredBonds, pageTotals, handleDelete, handleWhatsAppShare, handleExport };
};
