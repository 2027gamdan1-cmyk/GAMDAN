# معيار جلب البيانات من Supabase في مشروع النظاري ERP

يُوحّد هذا الدليل طريقة جلب البيانات وتخزينها المؤقت وإلغائها وإبطالها عبر جميع وحدات النظام.

## 1. الطبقات المعمارية (من الأسفل للأعلى)

1. **`src/lib/supabaseClient.ts`** — عميل Supabase واحد مُعرَّف نوعياً بـ `Database`:
   - مهلة افتراضية **`20s`** (بدل 45s) مع إمكانية التخصيص عبر ترويسة `x-request-timeout-ms` للرفع/التصدير.
   - دمج إشارات `AbortSignal` مع تنظيف مستمع الحدث (`removeEventListener`) لمنع تسريب الذاكرة.
   - **إعادة محاولة واحدة فقط (`MAX_RETRIES = 1`)** للقراءات الآمنة (`GET` / `HEAD` / RPCs القراءة فقط: `get_|report_|list_|calculate_|search_|fetch_|audit_|fn_canonical_`).
   - **يُمنع منعاً باتاً** إعادة محاولة طلبات `POST` المغيّرة للبيانات على مستوى الشبكة لمنع ازدواج القيود/الفواتير/السندات.
   - قاطع دائرة (`Circuit Breaker`) يفصل مؤقتاً بعد 3 إخفاقات شبكة متتالية.

2. **`src/core/lib/queryHelpers.ts`** — أدوات موحّدة لكل `useQuery`:
   - `QUERY_STALE_TIMES`: مستويات موحّدة لصلاحية الكاش:
     - `STATIC` (30 دقيقة): العملات، الضرائب، بيانات الشركة، الفروع.
     - `REFERENCE` (10 دقائق): المستودعات، التصنيفات، شجرة الحسابات، قوائم الاختيار.
     - `CATALOG` (دقيقتان): قوائم المنتجات واللوحات والتحليلات.
     - `OPERATIONAL` (دقيقة): الفواتير، السندات، المناقلات، الكشوفات، جداول البحث.
     - `REALTIME` (30 ثانية): جلسات الجرد النشطة، طلبات المناقلة الحية، التنبيهات.
   - `withAbortSignal(query, signal)`: يربط إشارة الإلغاء بأمان مع PostgREST/RPC ويبقى متوافقاً مع mocks الاختبارات.
   - `buildQueryScopeMeta` + `keepPreviousDataIfSameScope`: يمنع وميض بيانات شركة/فرع سابق عند التبديل.

3. **`src/core/utils/dataFetching.ts`** — جلب القوائم الكبيرة بلا بتر:
   - `fetchAllQueryPages` و`fetchAllRpcPages` يدعمان `signal?: AbortSignal` ويقسّمان الجلب إلى صفحات `1000` صف لتجنّب بتر PostgREST الصامت.

4. **`src/lib/queryClient.ts`** — إعدادات React Query v5 المركزية:
   - `refetchOnWindowFocus: false` (النظام يعتمد على Realtime + إبطال محدد).
   - `retry` محدود (`< 2`) ويتجاهل فوراً أخطاء الصلاحيات/المصادقة/عدم الوجود/المهل.
   - `mutations.retry: 0` + `networkMode: 'always'` ليعمل طابور العمل بدون اتصال (`syncStore`).

5. **`src/lib/invalidation.ts`** — الإبطال المركزي:
   - استخدام `invalidateByPreset(queryClient, preset)` مع `{ cancelRefetch: false }` حتى لا تقطع أحداث الإبطال طلبات المستخدم الجارية.
   - استخدام `primaryOnlyRefetch: true` مع Realtime حتى تُحدَّث الشاشة النشطة فقط وتُوسم البقية كـ stale.

## 2. القواعد الإلزامية لكل Hook/Service جديد

- تمرير `({ signal })` من `useQuery` إلى الدالة باستخدام `withAbortSignal(..., signal)`.
- استخدام مصفوفات مفاتيح موثوقة تتضمن `(companyId, branchId)` واستخدام `buildQueryScopeMeta` مع `keepPreviousDataIfSameScope`.
- تحديد الأعمدة صراحةً بدل `select('*')` في الجداول والقوائم التشغيلية.
- **يُمنع** استخدام `(supabase.rpc as any)` — يجب تطابق `src/core/database.types.ts` مع قاعدة البيانات المنشورة (يتحقق منه `npm run check:typed-rpcs`).
- **يُمنع** تجميع ذمم العملاء/الموردين في المتصفح من `invoices`/`payments`؛ يجب دائماً الاعتماد على `fn_canonical_party_balances` / `party_balances`.
- لكل عملية مالية تنشئ فاتورة/سنداً/قيداً يجب تمرير `p_idempotency_key`.
- تحميل الجداول بحجم افتراضي `50–80` صفاً من الخادم، وتأجيل الجلب المسبق (`prefetchQuery`) للصفحة التالية.
