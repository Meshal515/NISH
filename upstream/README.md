# روبوت التحديثات

يجلب تحديثات T3 Code وBuddy إلى فرع عزل، ويختبرها، ويحكم عليها بـ[دستور NISH](../docs/nish/CONSTITUTION.md). لا يدمج ولا ينشر.

| الملف | ما فيه |
| --- | --- |
| `constitution.json` | القواعد كما ينفذها الروبوت |
| `sources.json` | المصادر: الرابط، والمجلد الذي تنزل فيه، وما يُستثنى منها |
| `state/<source>.json` | آخر نسخة من المصدر أخذتها NISH، لكل ملف عُزل نسخته القديمة |
| `lib/merge.mjs` | الدمج الثلاثي لكل ملف، والعزل بالملفات المشتركة |
| `lib/guard.mjs` | الحَكَم: يعيد حساب كل شيء بنفسه، ولا يصدّق المزامنة |
| `lib/checks.mjs` | الفحوص |
| `bin/sync.mjs`، `bin/guard.mjs` | التشغيل من سطر الأوامر |
| `test/` | اختبارات الروبوت، ومنها محاولات كسر الحَكَم |

## التشغيل على جهازك

```sh
node --test upstream/test/*.test.mjs
node upstream/bin/sync.mjs --source t3 --out /tmp/t3-out    # يكتب report.md وledger.json وguard.json
```

لا يحتاج الروبوت أي حزمة: Node وgit فقط. هذا مقصود، فلا تتغير أدواته من تحت قدميه.
