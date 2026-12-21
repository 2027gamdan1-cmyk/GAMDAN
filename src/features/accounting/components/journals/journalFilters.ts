import type { UIJournalEntry, UIJournalLine } from '../../types/models';

export const getJournalEntryTotal = (j: UIJournalEntry): number =>
  (j.journal_entry_lines || []).reduce(
    (sum: number, l: UIJournalLine) => sum + (l.debit_amount || 0),
    0
  );

export const matchesJournalTypeFilter = (
  referenceType: string | null | undefined,
  typeFilter: string
): boolean => {
  if (typeFilter === 'all') return true;
  const t = referenceType || '';
  switch (typeFilter) {
    case 'sale':
      return (
        t === 'sale' ||
        t === 'sales_invoice' ||
        t === 'invoice' ||
        t === 'sale_return' ||
        t === 'sales_return'
      );
    case 'purchase':
      return (
        t === 'purchase' ||
        t === 'purchase_invoice' ||
        t === 'bill' ||
        t === 'purchase_return'
      );
    case 'receipt':
      return (
        t === 'receipt' ||
        t === 'receipt_voucher' ||
        t === 'receipt_bond' ||
        t === 'receipt_bond_void'
      );
    case 'payment':
      return (
        t === 'payment' ||
        t === 'payment_voucher' ||
        t === 'payment_bond' ||
        t === 'payment_bond_void'
      );
    case 'expense':
      return t === 'expense' || t === 'expenses' || t === 'expense_void';
    case 'manual':
      return t === 'manual' || t === 'journal' || !t;
    default:
      return t === typeFilter;
  }
};

export interface FilterJournalsParams {
  searchTerm: string;
  typeFilter: string;
  dateFrom?: string | undefined;
  dateTo?: string | undefined;
  sortBy: 'date' | 'amount' | 'number';
  sortOrder: 'asc' | 'desc';
}

export const filterAndSortJournals = (
  journals: UIJournalEntry[],
  params: FilterJournalsParams
): UIJournalEntry[] => {
  if (!journals.length) return [];
  const { searchTerm, typeFilter, dateFrom, dateTo, sortBy, sortOrder } = params;
  let result = [...journals];

  if (searchTerm.trim() !== '') {
    const lowerTerm = searchTerm.toLowerCase();
    result = result.filter(
      j =>
        j.description?.toLowerCase().includes(lowerTerm) ||
        j.party_name?.toLowerCase().includes(lowerTerm) ||
        j.entry_number?.toString().includes(lowerTerm) ||
        j.journal_entry_lines?.some(
          (l: UIJournalLine) =>
            l.description?.toLowerCase().includes(lowerTerm) ||
            l.party?.name?.toLowerCase().includes(lowerTerm) ||
            l.account?.name?.toLowerCase().includes(lowerTerm) ||
            l.account?.name_ar?.toLowerCase().includes(lowerTerm) ||
            l.account?.code?.toLowerCase().includes(lowerTerm)
        )
    );
  }

  if (typeFilter !== 'all') {
    result = result.filter(j => matchesJournalTypeFilter(j.reference_type, typeFilter));
  }

  if (dateFrom) {
    result = result.filter(j => (j.entry_date || '') >= dateFrom);
  }
  if (dateTo) {
    result = result.filter(j => (j.entry_date || '') <= dateTo);
  }

  result.sort((a, b) => {
    let cmp = 0;
    if (sortBy === 'amount') {
      cmp = getJournalEntryTotal(a) - getJournalEntryTotal(b);
    } else if (sortBy === 'number') {
      const numA = String(a.entry_number || '');
      const numB = String(b.entry_number || '');
      cmp = numA.localeCompare(numB, undefined, { numeric: true });
    } else {
      const dateA = new Date(a.entry_date).getTime() || 0;
      const dateB = new Date(b.entry_date).getTime() || 0;
      cmp = dateA - dateB;
    }
    return sortOrder === 'desc' ? -cmp : cmp;
  });

  return result;
};
