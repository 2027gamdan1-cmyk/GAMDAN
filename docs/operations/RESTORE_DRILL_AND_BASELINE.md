# دليل اختبار استعادة النسخ الاحتياطي وضغط الهجرات
**(Monthly Restore Drill & Migration Baseline Playbook — ALNDARI / Al-Zahra ERP)**

## 1. تجربة استعادة النسخ الاحتياطي الشهرية (Restore Drill)
تُنفَّذ مرة واحدة شهرياً على بيئة تجريبية معزولة (Staging) — **ممنوع** اختبارها على قاعدة الإنتاج `dagfjncoullstrhbjssr`.

1. **التصدير / اللقطة**: اخذ أحدث نسخة احتياطية يومية من لوحة Supabase (`Database → Backups`).
2. **الاستعادة على مشروع Staging**: إنشاء مشروع مؤقت أو فرع Supabase واستعادة النسخة.
3. **التحقق المحاسبي الآلي** (يجب أن تتطابق جميع النتائج حرفياً):
   ```sql
   SELECT public.audit_accounting_consistency('7f3a9c21-5b4e-4d8a-9e12-6c0d3b8a5f47', NULL);
   SELECT public.fn_run_accounting_watchdog('7f3a9c21-5b4e-4d8a-9e12-6c0d3b8a5f47', 'manual');
   ```
   - `is_consistent = true`
   - `receivables.max_variance = 0`
   - `payables.max_variance = 0`
   - `net_3300 = 0`
   - `unbalanced_journals = 0`
4. **التحقق الأمني**: التأكد من `0` دوال `SECURITY DEFINER` قابلة للتنفيذ من `anon`.
5. **توثيق النتيجة**: تسجيل التاريخ، زمن الاستعادة الفعلي (`RTO`)، وأي ملاحظات، ثم حذف مشروع الاختبار المؤقت.

## 2. خطة ضغط الهجرات (Baseline من 442+ هجرة)
- لا تُحذف أي هجرة تاريخية من `git`.
- عند بدء بيئة Staging نظيفة:
  1. تصدير المخطط النهائي (`supabase db dump --schema public -f baseline.sql`).
  2. أرشفة ملفات الهجرات القديمة في `supabase/migrations_archive/`.
  3. تشغيل `npm run check:sql-overloads` للتأكد من `0` تضاربات في التوقيعات.
  4. تطبيق الهجرات الجديدة على Staging أولاً قبل الإنتاج دائماً.

## 3. مراقبة الـ Dead-Letter Queue
- مراجعة تبويب **`أخطاء المزامنة (Dead-Letter)`** داخل `/daily-reconciliation` أسبوعياً.
- تصنيف الأسباب الشائعة:
  - `WRITER_REJECT` (تعارض مفتاح أجنبي في SQL Server) → التحقق من مطابقة `sync_party_map` و`sync_item_map`.
  - `VALIDATION: الطرف غير مربوط` → ربط العميل/المورد في جدول الربط ثم إعادة الدفع من الجسر.
