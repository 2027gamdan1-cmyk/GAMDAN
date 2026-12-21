import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileText, Package, Users } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuthStore } from '@/features/auth/store';
import { ROUTES } from '@/core/routes/paths';
import { convertFromBaseCurrency } from '@/core/utils/currencyUtils';
import type { CommandAction } from './store';

const MIN_QUERY_LEN = 2;
const DEBOUNCE_MS = 260;

const sanitizePattern = (raw: string): string =>
  raw.replace(/[%_,()*\\:]/g, ' ').trim();

const fetchProductActions = async (
  companyId: string,
  term: string,
  go: (path: string) => void
): Promise<CommandAction[]> => {
  const like = `%${term}%`;
  const { data, error } = await supabase
    .from('products')
    .select('id, name_ar, part_number, sku, brand')
    .eq('company_id', companyId)
    .is('deleted_at', null)
    .or(`name_ar.ilike.${like},part_number.ilike.${like},sku.ilike.${like},brand.ilike.${like}`)
    .limit(5);
  if (error !== null) return [];

  return data.map(p => ({
    id: `live-prod-${p.id}`,
    title: `${p.name_ar}${p.part_number !== null && p.part_number !== '' ? ` — ${p.part_number}` : ''}`,
    section: 'الأصناف وقطع الغيار',
    icon: Package,
    keywords: [p.sku, p.part_number ?? '', p.brand ?? ''].join(' '),
    onSelect: () => {
      go(ROUTES.DASHBOARD.INVENTORY);
    },
  }));
};

const fetchPartyActions = async (
  companyId: string,
  term: string,
  go: (path: string) => void
): Promise<CommandAction[]> => {
  const like = `%${term}%`;
  const { data, error } = await supabase
    .from('parties')
    .select('id, name, phone, type')
    .eq('company_id', companyId)
    .is('deleted_at', null)
    .or(`name.ilike.${like},phone.ilike.${like}`)
    .limit(5);
  if (error !== null) return [];

  return data.map(pt => ({
    id: `live-party-${pt.id}`,
    title: `${pt.name}${pt.phone !== null && pt.phone !== '' ? ` (${pt.phone})` : ''}`,
    section: 'العملاء والموردون',
    icon: Users,
    keywords: pt.phone ?? '',
    onSelect: () => {
      go(pt.type === 'supplier' ? ROUTES.DASHBOARD.SUPPLIERS : ROUTES.DASHBOARD.CLIENTS);
    },
  }));
};

const resolveDisplayInvoiceTotal = (inv: {
  total_amount: number;
  total_document_amount: number | null;
  currency_code: string;
  exchange_rate: number | null;
}): number => {
  const curr = inv.currency_code.toUpperCase();
  if (curr === 'SAR') return inv.total_amount;
  if (inv.total_document_amount !== null && inv.total_document_amount > 0) {
    return inv.total_document_amount;
  }
  const rate = inv.exchange_rate ?? 0;
  if (rate > 0) {
    try {
      return convertFromBaseCurrency({ amount: inv.total_amount, currencyCode: curr, exchangeRate: rate });
    } catch {
      return inv.total_amount;
    }
  }
  return inv.total_amount;
};

const fetchInvoiceActions = async (
  companyId: string,
  term: string,
  go: (path: string) => void
): Promise<CommandAction[]> => {
  const { data, error } = await supabase
    .from('invoices')
    .select('id, invoice_number, type, total_amount, total_document_amount, exchange_rate, currency_code, status')
    .eq('company_id', companyId)
    .neq('status', 'void')
    .is('deleted_at', null)
    .ilike('invoice_number', `%${term}%`)
    .limit(5);
  if (error !== null) return [];

  return data.map(inv => {
    const isPurchase = inv.type === 'purchase' || inv.type === 'purchase_return';
    const docTotal = resolveDisplayInvoiceTotal(inv);
    const invNum = inv.invoice_number ?? inv.id.slice(0, 8);
    const hasDoc = inv.total_document_amount !== null && inv.total_document_amount > 0;
    const hasRate = inv.exchange_rate > 0;
    const currLabel =
      inv.currency_code.toUpperCase() !== 'SAR' && !hasDoc && !hasRate
        ? 'SAR'
        : inv.currency_code;
    return {
      id: `live-inv-${inv.id}`,
      title: `${invNum} — ${docTotal.toLocaleString('en-US')} ${currLabel}`,
      section: 'الفواتير والمستندات',
      icon: FileText,
      keywords: invNum,
      onSelect: () => {
        go(isPurchase ? ROUTES.DASHBOARD.PURCHASES : ROUTES.DASHBOARD.SALES);
      },
    };
  });
};

/**
 * Live debounced global entity search for CommandPalette (Ctrl+Shift+K).
 * Zero network cost when closed or query < 2 chars.
 */
export const useLiveCommandSearch = (
  isOpen: boolean,
  rawQuery: string,
  onAfterSelect: () => void
): { liveActions: CommandAction[]; isSearching: boolean } => {
  const navigate = useNavigate();
  const companyId = useAuthStore(s => s.user?.company_id ?? '');
  const [liveActions, setLiveActions] = useState<CommandAction[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  useEffect(() => {
    const term = sanitizePattern(rawQuery);
    setLiveActions([]);
    if (!isOpen || companyId === '' || term.length < MIN_QUERY_LEN) {
      setIsSearching(false);
      return;
    }

    let cancelled = false;
    setIsSearching(true);
    const go = (path: string): void => {
      void navigate(path);
      onAfterSelect();
    };

    const timer = window.setTimeout(() => {
      void Promise.all([
        fetchProductActions(companyId, term, go),
        fetchPartyActions(companyId, term, go),
        fetchInvoiceActions(companyId, term, go),
      ])
        .then(([products, parties, invoices]) => {
          if (!cancelled) setLiveActions([...products, ...parties, ...invoices]);
        })
        .catch(() => {
          if (!cancelled) setLiveActions([]);
        })
        .finally(() => {
          if (!cancelled) setIsSearching(false);
        });
    }, DEBOUNCE_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, rawQuery, companyId, navigate, onAfterSelect]);

  return { liveActions, isSearching };
};
