# NISH Canvas | سجل التنفيذ

المرجع هو [النص الأصلي](<nish/NISH Canvas Spec.md>) بأقسامه 00–37. تحدد الفقرة 35 **سبع مراحل**. يُقرأ القسم 00 لحسم التعارضات ويُعمل بآخر توجيه في الموضوع نفسه. نماذج الأهداف في 3.2 وأمثلة الجدولة في 24 حالات استخدام للمنتج. لا تُشغّل بناءً على وجودها في النص.

الأساس المحلي `bf8bae3c` فوق `design/nish-canvas@d1cd8cd8`. يتضمن [خريطة المسارات والقضايا وقرارات البنية](nish/CANVAS-PHASE-1.md). كل دفعة أدناه خمس نقاط ولها التزام Git مستقل. تُشغّل أوامر التحقق من مجلد `engine`.

## 1A | تدقيق الفروق والمزودين

1. حُفظ الملف الأصلي حرفيًا. نجحت مقارنة `cmp`، والحجم 59279 بايت وبصمة SHA-256 هي `85bef27d89ef48fd635f5e25880cf643f2b2f7ad74f17e6782a468b432a31eb3`.
2. روجعت الخريطة السابقة مع الأقسام 02 و29–32 و35. تغطي الخريطة المسارات الأصلية وبلاغات T3 الأحد عشر. الإضافات المطلوبة للأساس هي العقود المرجعية، والأدلة والقرارات، وملكية الجهاز، ودقة الحالات والسياسات. تظل إصلاحات تكامل المحركات والعرض مرتبطة ببوابات المراحل التي تستهلكها.
3. فُحص اكتشاف القدرات في `packages/contracts/src/server.ts` (ServerProvider وServerProviderModel) و`packages/contracts/src/orchestrationV2.ts` (OrchestrationV2ProviderCapabilities). يحدد instanceId النسخة المستخدمة. تُقرأ enabled وinstalled وversion وinstalledVersion وauth وcheckedAt وavailability وخيارات النموذج ثم قدرات الجلسة الفعلية. لا تُعتبر قائمة modelsRetained إثباتًا على صلاحية الحساب. يستخرج `apps/server/src/mcp/OrchestratorMcpService.ts` خيارات التفكير من optionDescriptors ويتحقق من نطاق المشروع عند التفويض. يظهر الجدول أدناه الفروق التي تمنع افتراض قدرة واحدة للجميع.
4. استُكمل فحص Codex. ‏`apps/server/src/provider/CodexProvider.ts` يقرأ model/list وaccount/read عبر app-server ويحوّل supportedReasoningEfforts. ‏`apps/server/src/provider/CodexCliAuth.ts` يترك تسجيل الدخول للـCLI. في `apps/server/src/orchestration-v2/Adapters/CodexAdapterV2.ts` تفصل إشعارات tokenUsage عن account/rateLimits/read، والموافقات الحية عن إجابة رسالة لاحقة للدور (56838). في `apps/server/src/peer/RemoteDelegation.ts` يستعلم resolveRemoteInstance عن قدرات الوجهة قبل التفويض. تُقرأ روابط PR عبر pullRequests.linkedThreads في `packages/contracts/src/rpc.ts` ومزود GitHub الأصلي، ولا يستنتج نجاح طلب سحب من نص نموذج. تضيف هذه المسارات مخاطر تغيّر الحساب ومحدودية القياس وفقد نسب الرابط البعيد إلى حالات الاستعادة في التدقيق السابق.
5. حُسمت الملكية عبر خادم واحد صاحب حالة المشروع. يتسلسل قبول طلبات الأجهزة في SQLite نفسها. هوية الجهاز منفصلة عن هوية الوكيل، ورمز الحيازة يتغير لكل محاولة. لا يستنتج الخادم توقف العمل البعيد من انقطاع الشبكة أو انتهاء الوقت وحده. يتطلب نقل الملكية حسم المحاولة السابقة وحماية تغييراتها أولًا. لا تشغيل دون اتصال ثم دمج نسختين متنافستين من الحقيقة.

| محول الجلسة في الشجرة الحالية | أطفال أصليون | تفريع محادثة الطفل | استئناف الدور الأصلي |
|---|---|---|---|
| CodexAdapterV2 | نعم | نعم | نعم |
| ClaudeAdapterV2 | نعم | لا | نعم |
| provider-opencode | نعم | نعم | نعم |
| provider-cursor | نعم | لا | نعم |
| provider-muse وprovider-pi | نعم | لا | لا |
| provider-acp الأساسي | لا | لا | لا |
| AntigravityAdapterV2 وprovider-fx وprovider-kiro | يفعّلون دعم الأطفال فوق ACP | لا يُستنتج من دعم الطفل | يُرجع إلى الجلسة |

المصادر هي `apps/server/src/orchestration-v2/Adapters/*AdapterV2.ts` و`packages/provider-*/src/server/adapter.ts`. القيم تخص التصريحات في الكود. على سبيل المثال، Cursor لا يعلن supportsStructuredQuestions، وClaude لا يعلن canCloseSubagents. يجب إعادة التحقق عند تبدّل الحساب أو الإصدار. غير مختبر على حسابات المستخدم أو هاتفه. إصدار codex-cli في حاسوب الفحص 0.172.0-alpha.2 ولا يثبت إصدار NISH على الجهاز.

نجحت 18 حالة في `vp test run apps/server/src/provider/CodexProvider.test.ts packages/contracts/src/modelSelection.test.ts apps/server/src/canvas/CanvasStore.test.ts`، ومنها توصيف النموذج والحصة وانتهاء الفحص. لا تتصل الاختبارات بحسابات حية.

## البوابات

- 1 قيد استكمال الفروق. لا واجهة فيها. تظل موافقة المستخدم مطلوبة قبل المرحلة 2.
- 2 المساحة البصرية والربط والسيناريو 2، ثم 3 المحادثات والتشغيل والسيناريو 1.
- 4 التعاون والتسليم والسيناريوهان 3 و4، ثم 5 مركز القيادة والمحرر والتحقق البصري.
- 6 الأتمتة والسيناريو 5، ثم 7 الأداء والسيناريوهان 6 و7 ومعرض القبول. جميعها غير منفذة هنا.
