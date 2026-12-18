# محاكي الاستهلاك

يقيس كم يصرف NISH في مهمة كاملة، دون أي حساب: Claude Code الرسمي يعمل على خادم وهمي في الجهاز نفسه، والخادم يرد بخطوات مكتوبة مسبقًا، وكل طلب يُسجَّل ويُسعَّر كما تسعّره Anthropic.

**محاكاة، لا قياس حقيقي.** تثبت أن الاستهلاك لم يزد، ولا تثبت أن الإجابات لم تسُؤ. الاختبار الحقيقي على الحساب للحالات الضرورية فقط، وبموافقة صاحبه.

| الملف | ما فيه |
| --- | --- |
| `lib/cost.mjs` | التسعير والذاكرة المؤقتة: العلامات، والنظر 20 كتلة للخلف، وانتهاء خمس دقائق وساعة، والحد الأدنى للحجم |
| `lib/mock.mjs` | الخادم الوهمي، بساعة يتحكم فيها السيناريو |
| `stub-mcp.mjs` | يقدّم أدوات NISH بتعريفاتها الحقيقية، فيؤجلها Claude Code أو يحمّلها كما في NISH |
| `lib/run.mjs` | يشغّل سيناريو، ويعيد الكلفة لكل طلب |
| `lib/compare.mjs` | يقارن تشغيلين: يرفض أي سيناريو زاد أكثر من 1%، وأي تغيير في النموذج أو التفكير |
| `scenarios/*.json` | السيناريوهات. أضف ملفًا لتضيف سيناريو، دون أي كود |
| `fixtures/` | المشاريع الصغيرة التي تعمل عليها السيناريوهات |

## التشغيل

```sh
node --test tools/simulator/test/*.test.mjs
node tools/simulator/bin/simulate.mjs --out /tmp/sim                        # Claude Code وحده
node tools/simulator/bin/simulate.mjs --context agent-context.json --out /tmp/sim   # بتعليمات NISH وأدواته
```

ملف السياق يكتبه المحرك نفسه، من القياس نفسه الذي يحرس ميزانية التعليمات:

```sh
cd engine/apps/server
NISH_AGENT_CONTEXT_OUT=/tmp/agent-context.json vp test run src/provider/AgentContextBudget.test.ts -t "consumption simulator"
```

## سيناريو جديد

```json
{ "id": "11-my-case", "title": "وصف بالعربية", "fixture": "app", "steps": [
  { "prompt": "...", "replies": [{ "tool": "Read", "input": { "file_path": "{work}/src/math.js" } }, { "text": "..." }] },
  { "wait": "2h" },
  { "account": "b" },
  { "newSession": true }
] }
```

`{work}` مجلد المشروع. الأدوات حقيقية: Read يقرأ، وEdit يعدّل، وBash يشغّل. فاكتبها بحيث تنجح.

## الدقة

- تشغيلان للكود نفسه يختلفان بأقل من 0.01%، من تفاصيل مثل مدة الأوامر. سماحية المقارنة 1%.
- إصدار Claude Code مثبت في `claude-version.txt`، لأن تغيّره يغيّر الأرقام. يُحدَّث عمدًا، ومعه تشغيل جديد للأساس.
- التفكير لا يُحاكى: الردود مكتوبة. لكن إعداد التفكير الذي يرسله Claude Code يُسجَّل، وأي تغيّر فيه يُرفض.
