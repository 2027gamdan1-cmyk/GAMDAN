import { convertToBaseCurrency } from '@/core/utils/currencyUtils';

export type MarginStatus = 'none' | 'zero_cost' | 'loss' | 'thin' | 'healthy';

export interface MarginAssessment {
  status: MarginStatus;
  marginPercent: number;
  unitProfitBase: number;
  badgeText: string;
  badgeClass: string;
  tooltip: string;
}

interface MarginInput {
  productId: string;
  quantity: number;
  price: number;
  discount: number;
  costPrice: number;
  currency: string;
  exchangeRate: number;
  exchangeOperator: 'multiply' | 'divide';
  showDiscount: boolean;
}

const THIN_MARGIN_THRESHOLD_PCT = 5;

const toBaseUnitPrice = (input: MarginInput): number | null => {
  const qty = input.quantity > 0 ? input.quantity : 1;
  const lineDiscount = input.showDiscount ? Math.max(0, input.discount) : 0;
  const effectiveDocUnit = Math.max(0, input.price - lineDiscount / qty);
  const curr = input.currency.trim().toUpperCase();
  if (curr === '' || curr === 'SAR') {
    return effectiveDocUnit;
  }
  if (input.exchangeRate <= 0) {
    return null;
  }
  try {
    return convertToBaseCurrency({
      amount: effectiveDocUnit,
      currencyCode: curr,
      exchangeRate: input.exchangeRate,
      exchangeOperator: input.exchangeOperator,
    });
  } catch {
    return null;
  }
};

const NONE_MARGIN: MarginAssessment = {
  status: 'none',
  marginPercent: 0,
  unitProfitBase: 0,
  badgeText: '',
  badgeClass: '',
  tooltip: '',
};

/**
 * Evaluates a sales invoice row's real-time margin against WAC cost (always in base SAR).
 */
export const assessRowMargin = (input: MarginInput): MarginAssessment => {
  if (input.productId === '') return NONE_MARGIN;
  if (input.costPrice <= 0) {
    if (input.price <= 0) return NONE_MARGIN;
    return {
      status: 'zero_cost',
      marginPercent: 0,
      unitProfitBase: 0,
      badgeText: 'بدون تكلفة',
      badgeClass: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
      tooltip: 'تكلفة الصنف (WAC) تساوي صفراً — يرجى مراجعة تكلفة الشراء لضمان دقة تقارير الأرباح',
    };
  }
  const unitBase = toBaseUnitPrice(input);
  if (unitBase === null) return NONE_MARGIN;
  const unitProfitBase = unitBase - input.costPrice;
  const marginPercent = unitBase > 0 ? (unitProfitBase / unitBase) * 100 : -100;
  if (unitProfitBase < -0.005) {
    return {
      status: 'loss',
      marginPercent,
      unitProfitBase,
      badgeText: `خسارة ${marginPercent.toFixed(0)}%`,
      badgeClass: 'bg-rose-100 text-rose-800 ring-1 ring-rose-300 dark:bg-rose-950/70 dark:text-rose-200 dark:ring-rose-800',
      tooltip: `تنبيه بيع بأقل من التكلفة (${input.costPrice.toFixed(2)} SAR) — صافي الوحدة: ${unitProfitBase.toFixed(2)} SAR`,
    };
  }
  if (marginPercent < THIN_MARGIN_THRESHOLD_PCT) {
    return {
      status: 'thin',
      marginPercent,
      unitProfitBase,
      badgeText: `هامش ${marginPercent.toFixed(1)}%`,
      badgeClass: 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200',
      tooltip: `هامش ربح منخفض — التكلفة: ${input.costPrice.toFixed(2)} SAR | الربح/وحدة: ${unitProfitBase.toFixed(2)} SAR`,
    };
  }
  return {
    status: 'healthy',
    marginPercent,
    unitProfitBase,
    badgeText: `+${marginPercent.toFixed(0)}%`,
    badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
    tooltip: `هامش سليم — التكلفة: ${input.costPrice.toFixed(2)} SAR | الربح/وحدة: ${unitProfitBase.toFixed(2)} SAR`,
  };
};
