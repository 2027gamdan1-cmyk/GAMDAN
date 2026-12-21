export interface SyncErrorDiagnosis {
  category: 'network' | 'duplicate' | 'stock' | 'currency' | 'permission' | 'validation' | 'unknown';
  labelAr: string;
  adviceAr: string;
  badgeClass: string;
}

interface DiagnosisRule {
  keywords: string[];
  diagnosis: SyncErrorDiagnosis;
}

// Ordered from most-specific (permission/duplicate/network) to broader (stock/currency/validation)
// so e.g. `42501 insufficient_privilege` never matches `stock` and `سند صرف` never matches `currency`.
const DIAGNOSIS_RULES: DiagnosisRule[] = [
  {
    keywords: ['42501', 'access_denied', 'insufficient_privilege', 'insufficient permission', 'permission', 'unauthorized', 'صلاحية'],
    diagnosis: {
      category: 'permission',
      labelAr: 'نقص صلاحية',
      adviceAr: 'حسابك لا يملك صلاحية تنفيذ هذه العملية أو انتهت الجلسة. سجّل الدخول مجدداً أو راجع المدير.',
      badgeClass: 'bg-rose-100 text-rose-900 dark:bg-rose-950/60 dark:text-rose-300',
    },
  },
  {
    keywords: ['network', 'fetch', 'timeout', 'econn', 'offline'],
    diagnosis: {
      category: 'network',
      labelAr: 'انقطاع اتصال',
      adviceAr: 'تحقق من الإنترنت ثم اضغط «إعادة المحاولة» — العملية محمية بمفتاح منع التكرار.',
      badgeClass: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
    },
  },
  {
    keywords: ['23505', 'duplicate', 'already exists'],
    diagnosis: {
      category: 'duplicate',
      labelAr: 'عملية مكررة',
      adviceAr: 'يبدو أن العملية مسجّلة مسبقاً على الخادم. تحقق من السجل قبل حذفها بأمان.',
      badgeClass: 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300',
    },
  },
  {
    keywords: ['stock', 'quantity', 'insufficient stock', 'insufficient_stock', 'مخزون', 'رصيد غير كاف'],
    diagnosis: {
      category: 'stock',
      labelAr: 'نقص مخزون',
      adviceAr: 'الكمية تغيّرت في المخزن. راجع الرصيد الحالي أو اطلب مناقلة ثم أعد تسجيل المستند.',
      badgeClass: 'bg-orange-100 text-orange-900 dark:bg-orange-950/60 dark:text-orange-300',
    },
  },
  {
    keywords: ['currency', 'exchange rate', 'exchange_rate', 'سعر صرف', 'عملة'],
    diagnosis: {
      category: 'currency',
      labelAr: 'خطأ عملة/صرف',
      adviceAr: 'تحقق من سعر الصرف والعملة المحددة للحساب ثم أعد المحاولة.',
      badgeClass: 'bg-violet-100 text-violet-900 dark:bg-violet-950/60 dark:text-violet-300',
    },
  },
  {
    keywords: ['check constraint', 'invalid', 'not-null', 'null value', 'required'],
    diagnosis: {
      category: 'validation',
      labelAr: 'بيانات ناقصة',
      adviceAr: 'توجد قيمة غير صالحة أو مفقودة داخل المستند. صدّر السجل وأعد إدخاله بشكل مكتمل.',
      badgeClass: 'bg-fuchsia-100 text-fuchsia-900 dark:bg-fuchsia-950/60 dark:text-fuchsia-300',
    },
  },
];

const FALLBACK_DIAGNOSIS: SyncErrorDiagnosis = {
  category: 'unknown',
  labelAr: 'خطأ غير مصنّف',
  adviceAr: 'صدّر ملف التشخيص JSON وشاركه مع الدعم الفني قبل حذف العملية.',
  badgeClass: 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-300',
};

/**
 * Classifies offline sync dead-letter error messages into actionable Arabic guidance.
 */
export const classifySyncError = (rawReason: string | null | undefined): SyncErrorDiagnosis => {
  const msg = (rawReason ?? '').toLowerCase();
  if (msg === '') return FALLBACK_DIAGNOSIS;
  const matched = DIAGNOSIS_RULES.find(rule => rule.keywords.some(kw => msg.includes(kw)));
  return matched?.diagnosis ?? FALLBACK_DIAGNOSIS;
};
