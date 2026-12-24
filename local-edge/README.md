# خادم الحافة المحلي للفروع (`WA` / `GM` / `MO`)

معمارية **«السحابة كأصل رئيسي + مرآة محلية SQLite WAL + طابور إعادة تشغيل ذري + نسخ احتياطي مشفّر إلى Google Drive»** تعمل مباشرة على **Node.js 24** (`node:sqlite` + `FTS5`) باستهلاك ذاكرة **< 90 MB RAM** بدون Docker.

## تشغيل مرآة فرع غمدان (`GM`) على كمبيوتر المحل

1. **إعداد ملف البيئة:**
   انسخ `.env.edge.GM.example` إلى `.env.edge.GM` واملأ:
   - `SUPABASE_ANON_KEY` (مفتاح `anon` لمشروع غمدان `owiqubhnxeutnsinjsqd`)
   - `EDGE_SHARED_SECRET` (إلزامي عند التشغيل على `0.0.0.0` — ولّده بـ `openssl rand -hex 32`)
   - `EDGE_BACKUP_ENCRYPTION_KEY` (مطلوب لتشفير النسخ الاحتياطية `.json.gz.enc`)
   - **تنبيه أمني:** اترك `SUPABASE_SERVICE_ROLE_KEY` **فارغاً دائماً** على جهاز المحل.

2. **فحص الجاهزية وسلامة SQLite:**
   ```powershell
   cd local-edge
   npm run check-gm
   ```

3. **التشغيل أو التثبيت التلقائي مع إقلاع Windows:**
   - تشغيل مباشر لفرع غمدان: `.\start-edge-GM.cmd`
   - أو `npm start` (مع ضبط `EDGE_ENV_FILE=.env.edge.GM`)
   - تثبيت كخدمة خلفية تلقائية على Windows (بصلاحية Administrator):
     ```powershell
     powershell -ExecutionPolicy Bypass -File .\scripts\install-windows-service.ps1
     ```

4. **الاختبار والنسخ الاحتياطي الفوري:**
   - `npm test` — تشغيل اختبارات المرآة والطابور والحراس المحاسبيين والتشفير
   - `npm run backup-now` — إنشاء نسخة احتياطية + بصمة `SHA-256`
