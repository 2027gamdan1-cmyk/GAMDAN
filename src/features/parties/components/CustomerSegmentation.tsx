import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Users, UserCheck, Crown } from 'lucide-react';
import { supabase } from '../../../lib/supabaseClient';
import { useAuthStore } from '../../auth/store';

interface CustomerSegmentationProps {
  companyId?: string;
}

export const CustomerSegmentation: React.FC<CustomerSegmentationProps> = ({ companyId: propCompanyId }) => {
  const authCompanyId = useAuthStore(s => s.user?.company_id);
  const companyId = propCompanyId || authCompanyId;

  const { data: counts, isLoading } = useQuery({
    queryKey: ['customer_segmentation_counts', companyId],
    queryFn: async () => {
      if (!companyId) return { total: 0, active: 0, vip: 0 };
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
      return {
        total: totalRes.count ?? 0,
        active: activeRes.count ?? 0,
        vip: vipRes.count ?? 0,
      };
    },
    enabled: Boolean(companyId),
    staleTime: 2 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });

  if (isLoading) {
    return <div className="h-28 animate-pulse rounded-xl bg-[var(--app-surface)]" />;
  }

  const totalCustomers = counts?.total ?? 0;
  const activeCustomers = counts?.active ?? 0;
  const vipCustomers = counts?.vip ?? 0;

  return (
    <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-4 transition-colors">
      <div className="mb-3 flex items-center gap-2">
        <div className="rounded-lg bg-[var(--app-surface-hover)] p-1.5 text-[var(--accent)]">
          <Users size={16} />
        </div>
        <h3 className="text-xs font-bold text-[var(--app-text)]">تصنيف العملاء</h3>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-hover)] p-2.5 text-center">
          <div className="font-mono text-lg font-bold leading-tight text-[var(--app-text)]">
            {totalCustomers}
          </div>
          <div className="mt-1 flex items-center justify-center gap-1 text-[10px] text-[var(--app-text-secondary)]">
            <Users size={10} />
            إجمالي
          </div>
        </div>
        <div className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-hover)] p-2.5 text-center">
          <div className="font-mono text-lg font-bold leading-tight text-emerald-600 dark:text-emerald-400">
            {activeCustomers}
          </div>
          <div className="mt-1 flex items-center justify-center gap-1 text-[10px] text-[var(--app-text-secondary)]">
            <UserCheck size={10} />
            نشطون
          </div>
        </div>
        <div className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-hover)] p-2.5 text-center">
          <div className="font-mono text-lg font-bold leading-tight text-[var(--accent)]">
            {vipCustomers}
          </div>
          <div className="mt-1 flex items-center justify-center gap-1 text-[10px] text-[var(--app-text-secondary)]">
            <Crown size={10} />
            مميزون
          </div>
        </div>
      </div>
    </div>
  );
};

export default CustomerSegmentation;
