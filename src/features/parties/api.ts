/* eslint-disable complexity, max-lines-per-function, @typescript-eslint/strict-boolean-expressions, @typescript-eslint/prefer-optional-chain, @typescript-eslint/no-unnecessary-condition, @typescript-eslint/consistent-type-definitions, @typescript-eslint/no-explicit-any, @typescript-eslint/explicit-function-return-type */
import type { PostgrestError } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabaseClient';
import type { PartyFormData, PartyType } from './types';
import { mapToInsert, mapToUpdate } from '../../core/utils/supabaseMappers';
import { fetchAllRpcPages } from '../../core/utils/dataFetching';
import { edgeClient, shouldUseLocalFailover } from '@/core/offline/edgeClient';

async function fetchMirrorPartiesFallback(
  companyId: string,
  typeFilter: string[]
): Promise<{ data: Array<Record<string, unknown>>; error: null } | null> {
  try {
    const requestedType = typeFilter.length === 1 ? typeFilter[0] : undefined;
    const rows = await edgeClient.listParties('', requestedType, 2000);
    const mapped = rows
      .filter(r => !typeFilter.length || typeFilter.includes(typeof r.type === 'string' ? r.type : 'customer'))
      .map(r => {
        const balancesObj = (r.balances ?? {}) as Record<string, number>;
        const currencyList = Object.entries(balancesObj).map(([currency, balance]) => ({
          currency,
          balance: balance || 0,
        }));
        const sarBalance = balancesObj.SAR ?? 0;
        return {
          id: r.id,
          company_id: companyId,
          name: r.name,
          type: r.type,
          phone: r.phone ?? null,
          credit_limit: Number(r.credit_limit ?? 0),
          payment_terms_days: Number(r.payment_terms_days ?? 0),
          status: 'active',
          party_balances: [{ party_id: r.id, balance: sarBalance }],
          balances_by_currency: currencyList,
        };
      });
    return { data: mapped, error: null };
  } catch {
    return null;
  }
}

const toCleanStr = (val: unknown): string | null => {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
};

let partyCurrenciesBranchRpcUnavailable = false;

/**
 * واجهة التفاعل مع جدول العملاء والموردين
 * تتبع هيكلية قاعدة البيانات v2.0
 */
interface PartyCurrencyFetchResult {
  currencyMap: Map<string, Array<{ currency: string; balance: number; transaction_count?: number }>>;
  derivedBalancesMap: Map<string, Record<string, unknown>> | null;
}

async function fetchPartyCurrenciesAndBalances(
  companyId: string,
  branchId?: string | null
): Promise<PartyCurrencyFetchResult> {
  // Single-call JSONB RPC returns BOTH currency breakdown AND base_balance (Wave 80),
  // cutting party-load DB CPU & network calls in HALF (1 RPC instead of 2 parallel 2.25GB scans).
  let rows: Array<Record<string, unknown>> | null = null;
  let hasBaseBalance = false;

  if (!partyCurrenciesBranchRpcUnavailable) {
    const { data: branchData, error: branchError } = await supabase.rpc(
      'get_party_currencies_by_branch_json',
      {
        p_company_id: companyId,
        ...(branchId ? { p_branch_id: branchId } : {}),
      }
    );
    if (!branchError && Array.isArray(branchData)) {
      rows = branchData as Array<Record<string, unknown>>;
      hasBaseBalance =
        rows.length === 0 ||
        (rows[0] !== undefined && Object.prototype.hasOwnProperty.call(rows[0], 'base_balance'));
    } else if (branchError?.code === 'PGRST202' || branchError?.code === '42883') {
      partyCurrenciesBranchRpcUnavailable = true;
    } else if (branchError && branchId) {
      throw branchError;
    }
  }

  if (rows === null) {
    const { data: canonRows, error: canonError } = await fetchAllRpcPages<{
      party_id: string;
      currency_code: string;
      currency_balance: number;
      base_balance?: number;
      transaction_count: number;
      last_activity_date?: string | null;
    }>(
      supabase,
      'fn_canonical_party_currency_balances',
      {
        p_company_id: companyId,
        p_branch_id: branchId ?? null,
      },
      ['party_id', 'currency_code']
    );

    if (!canonError) {
      hasBaseBalance = true;
      rows = canonRows.map(r => ({
        party_id: r.party_id,
        currency_code: r.currency_code,
        balance: r.currency_balance,
        base_balance: r.base_balance ?? 0,
        transaction_count: r.transaction_count,
        last_activity_date: r.last_activity_date ?? null,
      }));
    } else if (branchId) {
      throw new Error(canonError.message);
    } else {
      const { data: jsonData, error: jsonError } = await supabase.rpc(
        'get_party_currencies_by_company_json',
        {
          p_company_id: companyId,
          ...(branchId ? { p_branch_id: branchId } : {}),
        }
      );

      if (!jsonError && Array.isArray(jsonData)) {
        rows = jsonData as Array<Record<string, unknown>>;
      } else {
        const { data } = await fetchAllRpcPages(
          supabase,
          'get_party_currencies_by_company',
          { p_company_id: companyId },
          ['party_id', 'currency_code']
        );
        rows = data;
      }
    }
  }

  type CurrencyRow = {
    party_id?: string;
    currency_code?: string;
    balance?: number;
    base_balance?: number;
    transaction_count?: number;
    last_activity_date?: string | null;
  };

  const currencyMap = new Map<
    string,
    Array<{ currency: string; balance: number; transaction_count?: number }>
  >();
  const derivedBalancesMap = hasBaseBalance
    ? new Map<string, Record<string, unknown>>()
    : null;

  if (rows !== null && Array.isArray(rows)) {
    (rows as CurrencyRow[]).forEach(c => {
      if (typeof c.party_id === 'string' && typeof c.currency_code === 'string') {
        const list = currencyMap.get(c.party_id) ?? [];
        const item: { currency: string; balance: number; transaction_count?: number } = {
          currency: c.currency_code,
          balance: Number(c.balance) || 0,
        };
        if (typeof c.transaction_count === 'number') {
          item.transaction_count = c.transaction_count;
        }
        list.push(item);
        currencyMap.set(c.party_id, list);

        if (derivedBalancesMap !== null) {
          const prev = derivedBalancesMap.get(c.party_id);
          const nextBal = Math.round(((Number(prev?.balance) || 0) + (Number(c.base_balance) || 0)) * 100) / 100;
          const nextTx = (Number(prev?.transaction_count) || 0) + (Number(c.transaction_count) || 0);
          const prevDate = typeof prev?.last_activity_date === 'string' ? prev.last_activity_date : null;
          const curDate = typeof c.last_activity_date === 'string' ? c.last_activity_date : null;
          const maxDate =
            prevDate && curDate ? (curDate > prevDate ? curDate : prevDate) : (curDate ?? prevDate);
          derivedBalancesMap.set(c.party_id, {
            party_id: c.party_id,
            balance: nextBal,
            transaction_count: nextTx,
            last_activity_date: maxDate,
          });
        }
      }
    });
  }
  return { currencyMap, derivedBalancesMap };
}

const PARTIES_PAGE_SIZE = 1000;

async function fetchAllParties(
  companyId: string,
  typeFilter: string[],
  branchId?: string | null,
  requestedType: PartyType = 'customer',
  includeAllBranches = false
): Promise<{ data: Array<Record<string, unknown>>; error: PostgrestError | null }> {
  const buildPageQuery = (from: number, includeCount = false) => {
    let query = supabase
      .from('parties')
      .select(
        '*, party_categories(id, name)',
        includeCount ? { count: 'exact' } : undefined
      )
      .eq('company_id', companyId)
      .in('type', typeFilter)
      .is('deleted_at', null);

    // Strict per-branch isolation by default: prevents Ghamdan/Mohammed/Wael customers from
    // mixing or appearing duplicated across branches. Callers may opt in to includeAllBranches
    // for cross-branch lookup while AR/AP balances remain strictly scoped to branchId.
    if (branchId && !includeAllBranches) {
      if (requestedType === 'customer' || requestedType === 'employee') {
        query = query.eq('branch_id', branchId);
      } else {
        query = query.or(`branch_id.eq.${branchId},branch_id.is.null`);
      }
    }

    return query
      .order('name', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + PARTIES_PAGE_SIZE - 1);
  };

  // الصفحة الأولى مع count لتحديد عدد الصفحات المتبقية وجلبها بالتوازي بدل الانتظار المتسلسل
  const firstRes = await buildPageQuery(0, true);
  if (firstRes.error !== null) return { data: [], error: firstRes.error };
  const firstBatch = (firstRes.data || []) as Array<Record<string, unknown>>;
  if (firstBatch.length < PARTIES_PAGE_SIZE) {
    return { data: firstBatch, error: null };
  }

  const totalCount = firstRes.count ?? 0;
  if (totalCount > PARTIES_PAGE_SIZE) {
    const offsets: number[] = [];
    for (let off = PARTIES_PAGE_SIZE; off < totalCount; off += PARTIES_PAGE_SIZE) {
      offsets.push(off);
    }
    const restResults = await Promise.all(offsets.map(off => buildPageQuery(off, false)));
    const allRows = [...firstBatch];
    for (const res of restResults) {
      if (res.error !== null) return { data: [], error: res.error };
      if (Array.isArray(res.data)) allRows.push(...(res.data as Array<Record<string, unknown>>));
    }
    return { data: allRows, error: null };
  }

  // Fallback إذا لم يرجع count
  const allRows = [...firstBatch];
  let from = PARTIES_PAGE_SIZE;
  while (true) {
    const { data, error } = await buildPageQuery(from, false);
    if (error !== null) return { data: [], error };
    const batch = (data || []) as Array<Record<string, unknown>>;
    allRows.push(...batch);
    if (batch.length < PARTIES_PAGE_SIZE) break;
    from += PARTIES_PAGE_SIZE;
  }

  return { data: allRows, error: null };
}

let partyBalancesBranchRpcUnavailable = false;
let partyBalancesJsonRpcUnavailable = false;

export const partiesApi = {
  getParties: async (
    companyId: string,
    type: PartyType,
    branchId?: string | null,
    includeAllBranches = false
  ) => {
    // 'all' → جلب جميع الأطراف بغض النظر عن النوع (عملاء وموردين وموظفين)
    const typeFilter =
      type === 'all'
        ? ['customer', 'supplier', 'both', 'employee']
        : type === 'employee'
          ? ['employee']
          : [type, 'both'];

    if (shouldUseLocalFailover()) {
      const mirrorRes = await fetchMirrorPartiesFallback(companyId, typeFilter);
      if (mirrorRes) return mirrorRes;
    }

    // جلب متزامن للأطراف والأرصدة والعملات — استخدام دالة JSONB بطلب واحد بدل 3 مسوحات متتالية
    const fetchBalances = async (): Promise<{
      data: Array<Record<string, unknown>> | null;
      error: unknown;
    }> => {
      try {
        if (!partyBalancesBranchRpcUnavailable) {
          const { data: branchData, error: branchError } = await supabase.rpc(
            'get_party_balances_by_branch_json',
            {
              p_company_id: companyId,
              ...(branchId ? { p_branch_id: branchId } : {}),
            }
          );
          if (!branchError && Array.isArray(branchData)) {
            return { data: branchData as Array<Record<string, unknown>>, error: null };
          }
          if (branchError?.code === 'PGRST202' || branchError?.code === '42883') {
            partyBalancesBranchRpcUnavailable = true;
          } else if (branchError && branchId) {
            return { data: null, error: branchError };
          }
        }

        if (!partyBalancesJsonRpcUnavailable) {
          const { data: jsonData, error: jsonError } = await supabase.rpc(
            'get_party_balances_by_company_json',
            { p_company_id: companyId }
          );

          if (!jsonError && Array.isArray(jsonData)) {
            return { data: jsonData as Array<Record<string, unknown>>, error: null };
          }
          if (jsonError?.code === 'PGRST202' || jsonError?.code === '42883') {
            partyBalancesJsonRpcUnavailable = true;
          }
        }

        return await fetchAllRpcPages(
          supabase,
          'get_party_balances_by_company',
          { p_company_id: companyId },
          ['party_id']
        );
      } catch (error) {
        return { data: null, error };
      }
    };

    const fetchCurrenciesSafe = async (): Promise<PartyCurrencyFetchResult> => {
      try {
        return await fetchPartyCurrenciesAndBalances(companyId, branchId);
      } catch {
        return {
          currencyMap: new Map<
            string,
            Array<{ currency: string; balance: number; transaction_count?: number }>
          >(),
          derivedBalancesMap: null,
        };
      }
    };

    // ⚡ Wave 80: Single RPC call returns BOTH currency breakdown & base balances
    // (fallback to fetchBalances() ONLY if legacy backend doesn't include base_balance).
    const [partiesRes, currencyResult] = await Promise.all([
      fetchAllParties(companyId, typeFilter, branchId, type, includeAllBranches),
      fetchCurrenciesSafe(),
    ]);

    if (partiesRes.error !== null) {
      if (shouldUseLocalFailover(partiesRes.error)) {
        const mirrorRes = await fetchMirrorPartiesFallback(companyId, typeFilter);
        if (mirrorRes) return mirrorRes;
      }
      return { data: null, error: partiesRes.error };
    }
    const partiesData = partiesRes.data || [];
    if (partiesData.length === 0) return { data: [], error: null };

    const { currencyMap } = currencyResult;
    let balancesMap = currencyResult.derivedBalancesMap;

    if (balancesMap === null) {
      balancesMap = new Map<string, Record<string, unknown>>();
      const balancesRes = await fetchBalances();
      if (balancesRes && !balancesRes.error && Array.isArray(balancesRes.data)) {
        balancesRes.data.forEach(b => {
          if (typeof b.party_id === 'string' && b.party_id.length > 0) {
            balancesMap!.set(b.party_id, b);
          }
        });
      }
    }

    const mergedData = partiesData.map(p => {
      const partyId = typeof p.id === 'string' ? p.id : '';
      return {
        ...p,
        party_balances: balancesMap.has(partyId) ? [balancesMap.get(partyId)] : [],
        balances_by_currency: currencyMap.get(partyId) ?? [],
      };
    });

    return { data: mergedData, error: null };
  },

  createParty: async (data: PartyFormData, companyId: string, branchId?: string | null) => {
    const extended = data as unknown as Record<string, unknown>;
    const effectiveBranchId =
      branchId ?? data.branch_id ?? (extended.branch_id as string | undefined) ?? null;

    if ((data.type || 'customer') === 'customer' && !effectiveBranchId) {
      throw new Error('يجب تحديد الفرع عند إضافة عميل جديد');
    }

    const insertPayload = mapToInsert<'parties'>({
      company_id: companyId,
      branch_id: effectiveBranchId,
      type: data.type,
      name: data.name,
      phone: toCleanStr(data.phone),
      email: toCleanStr(extended.email),
      tax_number: toCleanStr(extended.tax_number),
      address: toCleanStr(extended.address),
      status: toCleanStr(extended.status) ?? 'active',
      category_id: toCleanStr(extended.category_id),
    });
    return await supabase.from('parties').insert(insertPayload).select().single();
  },

  updateParty: async (id: string, data: PartyFormData) => {
    const extended = data as unknown as Record<string, unknown>;
    const effectiveBranchId = toCleanStr(data.branch_id ?? extended.branch_id);

    const updatePayload = mapToUpdate<'parties'>({
      type: data.type,
      name: data.name,
      phone: toCleanStr(data.phone),
      email: toCleanStr(extended.email),
      tax_number: toCleanStr(extended.tax_number),
      address: toCleanStr(extended.address),
      status: toCleanStr(extended.status) ?? 'active',
      category_id: toCleanStr(extended.category_id),
      ...(effectiveBranchId ? { branch_id: effectiveBranchId } : {}),
    });
    return await supabase.from('parties').update(updatePayload).eq('id', id).select().single();
  },

  deleteParty: async (id: string) => {
    // Safety check across all financial tables: invoices, payments, journal lines, and opening balances
    const [invRes, payRes, jelRes, obRes] = await Promise.all([
      supabase.from('invoices').select('id', { count: 'exact', head: true }).eq('party_id', id).is('deleted_at', null),
      supabase.from('payments').select('id', { count: 'exact', head: true }).eq('party_id', id).is('deleted_at', null),
      supabase.from('journal_entry_lines').select('id', { count: 'exact', head: true }).eq('party_id', id).is('deleted_at', null),
      supabase.from('party_opening_balances').select('id', { count: 'exact', head: true }).eq('party_id', id),
    ]);

    const checkError = invRes.error ?? payRes.error ?? jelRes.error ?? obRes.error;
    if (checkError !== null) throw checkError;

    const totalLinked =
      (invRes.count ?? 0) + (payRes.count ?? 0) + (jelRes.count ?? 0) + (obRes.count ?? 0);
    if (totalLinked > 0) {
      throw new Error(
        'لا يمكن حذف طرف له حركات مالية مرتبطة (فواتير أو سندات أو قيود أو رصيد افتتاحي). قم بتعطيله بدلاً من حذفه.'
      );
    }

    return await supabase
      .from('parties')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id);
  },

  search: async (
    companyId: string,
    type: PartyType,
    query: string,
    branchId?: string | null,
    includeAllBranches = false
  ) => {
    const sanitized = query.replace(/[%_\\*()]/g, '');
    if (!sanitized.trim()) return { data: [], error: null };
    // 'all' → البحث في جميع الأطراف؛ غير ذلك نشمل 'both' أيضاً
    const typeFilter = type === 'all' ? ['customer', 'supplier', 'both'] : [type, 'both'];
    let req = supabase
      .from('parties')
      .select('*')
      .eq('company_id', companyId)
      .in('type', typeFilter)
      .is('deleted_at', null);

    if (branchId && !includeAllBranches) {
      if (type === 'customer' || type === 'employee') {
        req = req.eq('branch_id', branchId);
      } else {
        req = req.or(`branch_id.eq.${branchId},branch_id.is.null`);
      }
    }

    return await req
      .textSearch('search_vector', sanitized, {
        config: 'simple',
        type: 'plain',
      })
      .limit(10);
  },

  getTransactionDetails: async (partyId: string) => {
    const [invRes, payRes, journalRes] = await Promise.all([
      supabase
        .from('invoices')
        .select(
          'id, invoice_number, issue_date, total_amount, type, status, payment_method, currency_code, exchange_rate'
        )
        .eq('party_id', partyId)
        .order('issue_date', { ascending: true }),
      supabase
        .from('payments')
        .select(
          'id, payment_number, payment_date, amount, type, notes, currency_code, exchange_rate, payment_method'
        )
        .eq('party_id', partyId)
        .neq('status', 'void')
        .is('deleted_at', null)
        .order('payment_date', { ascending: true }),
      supabase
        .from('journal_entry_lines')
        .select(
          `
        id, description, debit_amount, credit_amount, currency_code, exchange_rate,
        journal_entries(id, entry_date, entry_number, reference_type, reference_id),
        account:accounts(id, code, type)
      `
        )
        .eq('party_id', partyId)
        .is('deleted_at', null),
    ]);

    if (invRes.error) throw invRes.error;
    if (payRes.error) throw payRes.error;
    if (journalRes.error) throw journalRes.error;

    return {
      invoices: invRes.data,
      payments: payRes.data,
      journalLines: journalRes.data,
    };
  },

  // دمج طرفين مكررين ذرياً ونقل كافة الفواتير والقيود للطرف الأساسي
  mergePartiesRPC: async (companyId: string, sourcePartyId: string, targetPartyId: string) => {
    return await supabase.rpc('merge_duplicate_parties', {
      p_company_id: companyId,
      p_source_id: sourcePartyId,
      p_target_id: targetPartyId,
    });
  },

  getCustomerSegmentationCounts: async (companyId: string) => {
    const [totalRes, activeRes, vipRes] = await Promise.all([
      supabase
        .from('parties')
        .select('id', { count: 'exact', head: true })
        .eq('company_id', companyId)
        .in('type', ['customer', 'both'])
        .is('deleted_at', null),
      supabase
        .from('parties')
        .select('id', { count: 'exact', head: true })
        .eq('company_id', companyId)
        .in('type', ['customer', 'both'])
        .is('deleted_at', null)
        .or('status.eq.active,status.is.null'),
      supabase
        .from('party_balances')
        .select('party_id', { count: 'exact', head: true })
        .eq('company_id', companyId)
        .in('type', ['customer', 'both'])
        .gt('balance', 10000),
    ]);
    if (totalRes.error) throw totalRes.error;
    if (activeRes.error) throw activeRes.error;
    if (vipRes.error) throw vipRes.error;
    return {
      total: totalRes.count ?? 0,
      active: activeRes.count ?? 0,
      vip: vipRes.count ?? 0,
    };
  },
};

export { customerApi } from './api/enhanced/customerApi';
