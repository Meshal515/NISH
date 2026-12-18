# سجل ترحيلات NISH: تسليم للوكيل الثاني

المالك: الوكيل الأول. الحالة: **جاهز ومختبر** (63 من 63 اختبارًا في GitHub، منها 4 خاصة بالسجل).

## الخلاصة

- ترحيلات NISH لها جدول خاص بها: `nish_sql_migrations`، وأرقام خاصة بها تبدأ من 1.
- `Migrations.ts` نسخة T3 حرفيًا، ولا يُضاف إليه شيء من NISH أبدًا.
- الهواتف التي عليها Beta 54 تُصحَّح وحدها عند أول تشغيل: صفوف Canvas وVault تنتقل من سجل T3 إلى سجل NISH، والجداول والبيانات كما هي.

## كيف تأخذه إلى فرعك

من فرعك المبني على `design/canvas-aware`:

```sh
git fetch origin claude/inspiring-fermi-q99evb
git checkout origin/claude/inspiring-fermi-q99evb -- \
  engine/apps/server/src/persistence/NishMigrations.ts \
  engine/apps/server/src/persistence/NishMigrations.test.ts \
  engine/apps/server/src/persistence/NishMigrations \
  engine/apps/server/src/persistence/Sqlite.ts \
  engine/apps/server/src/persistence/Migrations.ts \
  engine/apps/server/src/canvas/CanvasStore.test.ts \
  engine/apps/server/src/vault/Memory.test.ts
git rm -q engine/apps/server/src/persistence/Migrations/137_Canvas.ts \
  engine/apps/server/src/persistence/Migrations/138_CanvasRecords.ts \
  engine/apps/server/src/persistence/Migrations/139_Vault.ts
```

الالتزامات الأصلية للمراجعة: `98ad2aea` و`120032c4`، وتصحيح اختبارات Canvas وVault بعدهما.

**تنبيه: اختبارا Canvas وVault في ملفاتك.** كانا يبنيان القاعدة بـ`runMigrations()` وحده، ويختبران الترحيلين 136 و137 بأرقامهما. بعد النقل صارا يستخدمان `runMigrationsWithNish()`، والأرقام صارت أرقام NISH (`nishThrough: 0` قبل Canvas، و`nishThrough: 1` بعده). التغيير في سطور الإعداد فقط، والاختبارات نفسها كما هي. أي اختبار جديد يحتاج جداول NISH يستخدم `runMigrationsWithNish()`.

## كيف تضيف ترحيلًا لـCanvas أو Vault

**المستخدم حاليًا:** 1 Canvas، 2 CanvasRecords، 3 Vault، 4 ExecutionLedger (الوكيل الأول: ملكية المهام بين الأجهزة).

1. ملف جديد في `engine/apps/server/src/persistence/NishMigrations/` بالرقم التالي: `005_<Name>.ts`، بالشكل نفسه للملفات الموجودة.
2. سطر في آخر `nishMigrationEntries` داخل `NishMigrations.ts`: `[5, "<Name>", <Import>]`.
3. اختبار يثبت أن الترحيل يعمل على قاعدة فيها بيانات قديمة.

## قواعد لا تُكسر

- **لا ترحيل لـNISH في `Migrations.ts` أو في مجلد `Migrations/`.** الروبوت يرفض أي رقم مكرر، ويعرض أي تعديل على هذا الملف.
- **الرقم المنشور لا يتغير معناه، والترحيل المنشور لا يُعدَّل.** للتصحيح ترحيل جديد.
- **ترحيلات NISH تعمل بعد ترحيلات T3:** يجوز أن تبني جداولنا على جداول T3، لا العكس.
- **الخادم وحده يشغّلها.** أوامر سطر الأوامر لا تلمس جداول NISH.
- أي ترحيل جديد يحتاج اختبار ترقية على قاعدة من Beta 54 قبل النشر. اطلبه من الأول عبر ملف في `docs/nish/contracts/requests/`.
