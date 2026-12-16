/**
 * كشف «إعادة الإرسال الناجحة» (idempotent replay) في استجابات دوال الاعتماد.
 *
 * الخلفية: دوال الخادم المختلفة تُعلّم الردّ المكرر بأسماء حقول مختلفة:
 * - create_financial_bond        → idempotent_replay
 * - commit_purchase_invoice      → idempotent
 * - process_sales_return         → idempotent
 * - commit_expense_v2            → is_duplicate
 * وcommit_sales_invoice_v2 يعيد UUID فقط بلا علم، لذلك تكمله الواجهة عبر
 * استرجاع-بعد-المهلة في invoicesApi.commitInvoiceRPC ويُعلَّم بنفس العلم.
 */
export const isIdempotentReplay = (result: unknown): boolean => {
  if (result === null || typeof result !== 'object') return false;
  const o = result as Record<string, unknown>;
  return (
    o.idempotent_replay === true || o.idempotent === true || o.is_duplicate === true
  );
};

/** رسالة موحّدة عند اكتشاف أن الطلب الحالي أعاد معاملة سابقة بدل إنشاء جديدة. */
export const REPLAY_NOTICE_MESSAGE =
  'هذه المعاملة مسجّلة سابقاً بنفس المفتاح — لم تُنشأ نسخة مكررة';
