# NISH Canvas · أساس المشروع الدائم

المراجعة على `Meshal515/nish`، فرع `design/nish-canvas` عند `d1cd8cd89e683b9f464c138383589c431f02868a`، وهو رأس `redesign` أيضًا. فرع `ui-shots` لقطات لهذا الرأس. هذه القرارات تحل محل افتراضات مسودة `docs/nish/CANVAS.md` عند التعارض، خصوصًا حقن السياق والخلط بين رقم المحادثة وهوية الوكيل.

## 1.1 · خريطة إعادة الاستخدام

في الجدول، W = `engine/apps/web/src`، S = `engine/apps/server/src`، O = `engine/apps/server/src/orchestration-v2`، P = `engine/packages`، A = `app/src/main/java/app/buddy/assistant`. كل اسم بعد بادئة يُقرأ بالنسبة إليها.

| المجال | الدليل المحلي وما يُعاد استخدامه |
|---|---|
| نقطة الدخول | W/routes/_chat.nish.canvas.tsx يعرض NishCanvasPage من W/components/nish/VaultPage.tsx، وفيها روابط محادثات تنتظر تدخل المستخدم ثم النشطة. نحتفظ بالمسار وأولوية طلبات المستخدم. W/components/chat/ChatCanvas.tsx وW/components/chat/canvasStore.ts يقيسان تخطيط المحادثة فقط. |
| المشروع والمحادثة | P/contracts/src/project.ts وP/contracts/src/orchestrationV2.ts وS/ws.ts وO/Orchestrator.ts تملك مشاريع المجلدات وأوامر thread.create وتاريخ الأدوار. يمكن أن يبدأ Canvas بلا مستودع ويربط عدة مشاريع T3 ببيئاتها. |
| الدردشة | W/components/ChatView.tsx يركّب W/components/chat/ChatComposer.tsx، مع W/components/chat/ProviderModelPicker.tsx وW/components/nish/MicButton.tsx. يضاف اختيار المستلم والإشارات عند الربط فقط. |
| التفويض والنسب | S/mcp/OrchestratorMcpService.ts ‏delegateTask وS/peer/RemoteDelegation.ts وO/NativeChildWorkQuery.ts وP/provider-core/src/server/subagentProjection.ts وP/contracts/src/orchestrationV2.ts ‏lineage وW/components/chat/ThreadSubagentsPanel.tsx. يظل الطفل الأصلي تحت مستدعيه. |
| الجلسات | O/ProviderSessionManager.ts وO/ProviderSessionTransitionPolicy.ts وO/ContextHandoffService.ts وO/NotificationMailbox.ts تدير الفتح والتبديل والتسليم والتوجيه. سجل Canvas يحفظ الربط التاريخي فقط. |
| Git والبيئات | S/git/GitManager.ts ‏createWorktree وS/git/GitWorkflowService.ts وS/checkpointing/CheckpointStore.ts وO/CheckpointRollbackService.ts وW/components/settings/LinkedEnvironmentsSettings.tsx وS/peer/RemoteDelegation.ts. تظل عمليات الملفات على الخادم المالك. |
| GitHub | P/source-control-github/src/server/GitHubAppSignIn.ts وGitHubCredentials.ts وGitHubPullRequestApi.ts في المجلد نفسه، وA/GitHub.java لأدوات gh على الهاتف وA/NishOAuth.java لتكامل OAuth الحالي. لا يخزن Canvas أسرارًا. |
| الملفات | S/attachmentStore.ts يوفر planAttachmentClaim وresolveAttachmentPathById وينظف pending. يلزم مرجع دائم بعد التثبيت ومراعاة مراجع اللوحة عند التنظيف. W/components/files/FilePreviewPanel.tsx وW/components/files/AttachmentFilePreview.tsx وW/components/DiffPanel.tsx للعرض. التقرير مرجع لمنشور Markdown، وVault مرجع فقط. |
| الاستهلاك والطلبات | S/usage/UsageService.ts وO/UsageLimitRecoveryWorker.ts وO/DelegatedTaskQuestionReactor.ts وW/components/chat/ComposerPendingUserInputPanel.tsx وW/components/chat/ComposerPendingApprovalActions.tsx. تتم الإجابة في مسار الطلب الأصلي. |
| الخدمات اللاحقة | S/scheduledTasks/ScheduledTaskService.ts وS/textGeneration/TextGenerators.ts. لا ربط أو تشغيل هنا. |
| الاستعادة والموارد | O/ProviderRuntimeRecoveryService.ts وA/NishEngineService.java وA/NishGovernor.java وA/NishPolicy.java. يتحكم Governor في ضغط الجهاز ومنع بدء العمل، ويحتاج ربطًا لاحقًا بميزانية المهام والأطفال. |
| البث | P/contracts/src/rpc.ts ‏subscribeThread وS/ws.ts وO/Orchestrator.ts ‏streamDomainEvents وP/client-runtime/src/state/orchestration.ts. أحداث المحادثة تظل في T3. تُقرأ أحداث اللوحة بترتيب مستقل من خادمها. |

مرجع التصميم `engine/apps/web/nish-lab/canvas/index.html`، خصوصًا curve وwires وapply وzoom وaddMenu وshowEvent. نحتفظ بالبطاقات المستديرة والمنافذ والشعار والاسم والدور والمهمة والمنحنيات والتقريب الدلالي وإتاحة قراءة الحدث. نستبعد robot والبيانات agents وnodes المعدة مسبقًا وschedule والحركة المصطنعة وحسابات الاستهلاك التجريبية. الهوية من المزود والأحمر للأخطاء. للمرحلة البصرية فقط، نرتب عناصر الإضافة المتجاورة أعلى اللوحة في صف أفقي بفواصل واضحة، مع الخيارات الخمسة المحددة وإنشاء فوري. تبقى الحركة تابعة لحدث محفوظ ولا تتحكم في التسليم.

الفجوة الفعلية هي سجل مستقل لعمر المشروع والوكيل، وخريطة المراجع والاعتماديات، وملكية مؤقتة للعمل وحجوزاته، وسجل أحداث قابل للاسترجاع، وعرض شخصي منفصل. تُؤجل وصلات المحركات والرسائل والاستعلام عند الطلب والدمج والميزانية الفعلية. لا حقن لتاريخ الفريق أو المحادثات.

## 1.2 · التدقيق الموجّه

قُرئت البلاغات الأصلية في [pingdotgg/t3code](https://github.com/pingdotgg/t3code/issues) وقورنت بمسارات التنفيذ المحلية. التصنيف بتحليل الكود، دون تشغيل مزودين أو توليد حمل. «عائق» يعني قبل تفعيل المسار المتأثر. الإصلاحات المقترحة خارج تنفيذ هذه المرحلة.

| القضية | التصنيف | الدليل المحلي والحد الأدنى |
|---|---|---|
| [56845](https://github.com/pingdotgg/t3code/issues/56845) | عائق رغم إغلاقها أعلى المنبع | S/peer/RemoteDelegation.ts:376 يضع delegatedFrom، وS/mcp/toolkits/project/handlers.ts:647 يضع senderThreadId عند وجود caller محلي فقط. P/contracts/src/orchestrationV2.ts:759 لا يقرأ delegatedFrom. مرّر linkedSender من هوية الرابط المتحقق منها لأول رسالة. |
| [56843](https://github.com/pingdotgg/t3code/issues/56843) | قائمة المتابعة، تنقل المحادثة | P/shared/src/keybindings.ts:109,127 يغير معنى الاختصار عند زوال turnRunning. W/composer-logic.ts:103 وW/components/ChatView.tsx:3257 يعتمدان حالة الدور. افصل التنقل عن التوجيه عند إعادة استخدام المحرر. |
| [56838](https://github.com/pingdotgg/t3code/issues/56838) | عائق رغم إغلاقها أعلى المنبع | W/components/chat/usePendingThreadRequests.ts:486 يرسل الإجابة بلا اختيار المزود. O/Orchestrator.ts:13219 يبني async-answer بلا modelSelection. احمل الاختيار المعلق إلى الدور الجديد عند الخمول وأكّد الانتقال بعد قبوله. |
| [56833](https://github.com/pingdotgg/t3code/issues/56833) | عائق للأسئلة الإلزامية | S/provider/CodexMcpElicitation.ts:202–222 لا يطابق apply، فتبقى قيمة مطلوبة فارغة. O/Adapters/CodexAdapterV2.ts:7133 يلغي قبل العرض. اعرض الخيارات الأصلية في مدخل المستخدم ولا تفترض قبولًا. |
| [56791](https://github.com/pingdotgg/t3code/issues/56791) | عائق عند استخدام Muse | P/provider-muse/src/server/adapter.ts:1043 يتجاوز inProgress عند اكتمال الأب القابل لإعادة الاستخدام دون شرط childSessionId، وobservedChildren يبقيه مشغولًا. صالح الفشل المؤكد مع وجود الطفل قبل عدّه نشطًا. |
| [56787](https://github.com/pingdotgg/t3code/issues/56787) | عائق موارد جزئي | P/provider-acp/src/server/adapter.ts:1352 ينشئ جسرًا لكل خادم موجّه ولكل جلسة. S/binMain.ts:37 يختصر التحميل بالفعل. لا دليل محلي على حجم الذاكرة المذكور أو تحميل CLI الكامل. فضّل HTTP عند دعمه واحسب الجسور ضمن الميزانية. |
| [56719](https://github.com/pingdotgg/t3code/issues/56719) | قائمة المتابعة، Claude | O/Adapters/ClaudeAdapterV2.ts:16888,17054,17189 يقرأ الملف كاملاً أثناء الضغط والتحقق. عالج JSONL تدريجيًا في المحول. |
| [49823](https://github.com/pingdotgg/t3code/issues/49823) | عائق استمرارية | S/provider/ProviderInstanceRegistryHydration.ts يطلق reconcile وS/provider/ProviderInstanceRegistry.ts:83,472,486 يقارن الإعدادات ويغلق نطاق النسخة المستبدلة. أجّل الإغلاق إلى نهاية الأدوار أو سجّل الانقطاع وصالحها دون إعادة إرسال. |
| [30329](https://github.com/pingdotgg/t3code/issues/30329) | عائق عبر المشاريع المحلية | S/mcp/OrchestratorMcpService.ts:3273 يرفض مشروعًا محليًا مختلفًا وO/Orchestrator.ts:4509 يشترط linkOrigin لحفظ delegatedFrom. استخدم التفويض المحلي داخل المشروع فقط، واربط المشاريع الأخرى صراحة مع تحقق الصلاحية والنسب. |
| [27004](https://github.com/pingdotgg/t3code/issues/27004) | عائق للنسب البعيد | S/mcp/toolkits/project/tools.ts:206 يكشف delegatedFrom. ‏P/client-runtime/src/state/threadShell.ts:1058 يخفي الطفل مع الأب المدرج وW/components/chat/ThreadRelationshipsControl.tsx:709 ينتظر remoteChild. استخدم RemoteDelegation.ts:403–422 الذي يسجل جانبي العلاقة وحصر حقل النسب به. |
| [26227](https://github.com/pingdotgg/t3code/issues/26227) | عائق جزئي للأدلة | S/vcs/GitVcsDriver.ts:1800 يمرر add دون مهلة خاصة، وS/vcs/VcsProcess.ts:66,281 يطبق 30 ثانية. عزل الكائنات والتنظيف موجودان عند GitVcsDriver.ts:1434، فلا نعمم تسرب المجلدات. اطلب مرجعًا مؤكدًا قبل اعتبار اللقطة دليلاً وأوقف إعادة المحاولة غير المحدودة. |

### Codex

المقارنة مع [بروتوكول app-server](https://github.com/openai/codex/blob/main/codex-rs/app-server-protocol/src/protocol/common.rs) (بصمة الملف c9cd1280) و[توثيقه](https://github.com/openai/codex/blob/main/codex-rs/app-server/README.md) (7a1526a4). ‏A/Account.java:1019 يطلب latest، لذا تُفحص الإمكانات عند الربط ولا يُفترض إصدار مثبت بعينه. C = O/Adapters/CodexAdapterV2.ts.

- النسب والأطفال مدعومان محليًا في C:1703–1737 عبر parentContext وsubagentNodeId وP/provider-core/src/server/subagentProjection.ts. ‏O/NativeChildWorkQuery.ts:57 يخصص مسار الاستعلام هناك لـAntigravity. لا تشتق هوية وكيل دائم من طفل Codex. تبقى قيود التفويض أعلاه.
- التسليم بين المزودين مسؤولية O/ContextHandoffService.ts مع P/provider-core/src/server/handoffBudget.ts وC:14. يبقى عائق الإجابة 56838.
- الضغط مدعوم في C:9630 عبر thread/compact/start. لا ينطبق مسار JSONL الخاص بـClaude على هذا الطلب. تأكيد الإنجاز منفصل عن قبول الطلب.
- إعادة الاتصال مدعومة عبر thread/resume في C:8710,8844 وO/ProviderRuntimeRecoveryService.ts:183,297. الطلب الحي المفقود يحتاج مصالحة. لا تعتبر إعادة تحميل المحادثة دليلاً على استمرار الدور.
- أعمال الخلفية لها قائمة وإنهاء في C:349–365، والأطفال قد يتجاوزون نهاية الأب في C:10656–10716. إجراءات backgroundTerminals تجريبية في البروتوكول، فغياب الدعم يعني حالة غير مؤكدة. لا دليل من هذه القراءة على انطباق عطل Muse على Codex.

## 1.3 · القرارات المعتمدة للتنفيذ

1. **الرسم لاحقًا**. نعتمد React DOM بطبقة واحدة ذات transform مشترك مع SVG، وإحداثيات عالمية مستقلة عن اتجاه النص. تدعمها حزم `engine/apps/web/package.json` والنموذج الحالي، ولا توجد تبعية XYFlow هناك. تتغير تفاصيل البطاقة عند عتبات التكبير فقط، مع إخفاء العناصر خارج الإطار وتجميع إيماءات المؤشر في requestAnimationFrame، ومحرر ثابت خارج التحويل يراعي visualViewport ولوحة المفاتيح وRTL/LTR. اختبار 60 إطارًا في الثانية على هاتف حقيقي شرط قبول مؤجل. الأولوية لفرق 1–4 و5–8، و50+ سقف توسع فقط على الأجهزة القوية والخوادم.
2. **التخزين**. خادم مالك واحد داخل statev2.sqlite عبر S/persistence/Sqlite.ts وMigrations.ts وP/shared/src/nodeSqliteClient.ts. نضيف ترحيلًا متسلسلًا فقط. لقطة مشتركة صغيرة للمشروع ومراجعه وحالة العمل، ورسائل منفصلة حتى لا نعيد كتابة المحادثات المتنامية. الأحداث سجل مرتب يحمل مراجع التغيير. هوية الجهاز والمستخدم والمشروع تفصل الكاميرا والتحديد وإصدار العرض عن إصدار العمل. الترقيات التالية تضيف ترحيلًا واختبار فتح من النسخة السابقة، مع تحويل صريح قبل تغيير صيغة اللقطة والإبقاء على قارئ للأحداث السابقة. تُرفض الصيغ المجهولة. لا مساس بجداول T3 أو الملفات. لا عملية عند حفظ بطاقة أو وكيل. الهاتف يبدأ بوكيلين رئيسيين، والكمبيوتر متكيف. يحسب Governor الأطفال ضمن الموارد ويملك خفض العدد. التفريع يتطلب موافقة أو سياسة معتمدة مسبقًا.
3. **التزامن والدمج**. محاولة واحدة جارية لكل مهمة، بمالك ورمز حيازة ومحاولة ووقت انتهاء من ساعة الخادم. لا يُقبل إكمال من حيازة قديمة. الحجز مسار نسبي موحّد مع جذر مستودع معلوم، وتداخل مجلد مع ملف أو مسار مطابق ضمن المستودع نفسه يمنع البدء. تنتهي الحجوزات بانتهاء الحيازة وتزال عند التسوية أو المصالحة. يظل فحص التغييرات الفعلية بما فيها الروابط الرمزية وحساسية حالة الأحرف ومسارات الكتابة غير المعلنة لازمًا قبل الدمج. لكل مستودع قابل للكتابة فرع مستقل اسمه `canvas/<projectId>/integration` داخل ذلك المستودع. لاحقًا تُقارن نقطة الأساس والتغييرات ونتائج الاختبار والمراجعة قبل طلب سحب مستقل. لا دمج تلقائي في main ولا افتراض ذرية بين مستودعين.
4. **المصالحة**. يسلسل BEGIN IMMEDIATE الكتابة. كل أمر يحمل version متوقعًا وidempotencyKey، وتُحفظ الحالة والحدث بإصدار تالٍ في معاملة واحدة. التكرار المطابق يعيد الإيصال، وإعادة المفتاح بمحتوى مختلف تُرفض. يقرأ المستهلك بعد آخر sequence متصل ويحذف المكررات ويطلب الفجوات ثم يعيد قراءة اللقطة عند الحاجة. لا يُعتمد Running المخزن كإثبات حياة. بعد انقطاع الشبكة يعيد العميل الاشتراك، وعند استعادة الخادم يقارن مسار الاستعادة المحاولة والحيازة والدور مع بيانات المحرك المؤكدة. المفقود أو المنتهي ينتقل إلى انتظار الاستعادة مع حفظ نقطة الاستئناف ودون إعادة تشغيل. قبل إعادة المحاولة يجب حسم نتيجة الدور السابق. لا تضمن قاعدة البيانات تنفيذ أثر خارجي مرة واحدة. يجب أن تستخدم أي وصلة مستقبلية هوية المحاولة نفسها وتتحقق من أثرها أولاً.

### سلطة الانتقال وفق المواصفات الموحدة

الهوية ودور المستخدم وصحة مراجع الإثبات من مسؤولية الخادم المالك عند ربط النقل. «الإدارة» تعني المستخدم أو الوكيل المخول المعيّن منسقًا. يعين المستخدم المنسق ويعزله ويغير سياسة المشروع. كل انتقال غير مذكور مرفوض. تغيير البيانات مع ثبات الحالة لا يشغل محركًا.

| الكيان | صاحب الأمر | الانتقالات المسموحة |
|---|---|---|
| المشروع | المستخدم | الإنشاء في Created. من Planning أو Starting أو Active أو Waiting أو Recovering إلى Paused. من Active أو Paused إلى Recovering. من Recovering أو Paused أو Completed إلى Active. الأرشفة من أي حالة مفتوحة والاسترجاع من Archived إلى Paused. |
| المشروع | الإدارة | من Created إلى Planning أو Starting أو Active. من Planning إلى Starting أو Active. من Starting إلى Active أو Waiting. التبديل بين Active وWaiting والانتقال منهما إلى Completed بعد اكتمال المهام أو إلغائها. |
| الوكيل | المستخدم | الإنشاء في Created. من Ready أو Queued أو Starting إلى Paused والعودة منه إلى Ready. من Needs Intervention إلى Ready. الأرشفة دون حيازة أو استعادة معلقة وبعد نقل التنسيق، ومن Archived إلى Sleeping. |
| الوكيل | الإدارة | من Created أو Sleeping أو Waiting أو Failed أو Completed أو Cancelled إلى Ready. من Ready إلى Sleeping أو Queued. من Queued إلى Ready أو Starting. من Starting إلى Ready أو Failed. |
| المهمة | الإدارة | الإنشاء في Draft أو Created. من أي منهما إلى Ready. من Ready إلى Assigned أو Queued أو Waiting أو Waiting for Dependency أو Deferred والعودة من كل منها. من Assigned إلى Queued. من Failed أو Needs Fix إلى Ready. من Needs Review إلى Needs Fix، أو إلى Completed بأمر approveReview من المستخدم أو المنسق غير المسند إليه العمل. الإلغاء من كل حالة غير تشغيلية مفتوحة، باستثناء Needs Intervention التي يحسمها المستخدم وحده بالإلغاء أو العودة إلى Ready. |
| المهمة والوكيل | المحرك | start من مهمة Ready أو Assigned أو Queued ووكيل Ready أو Queued أو Starting إلى Running معًا. يتطلب ذلك مشروعًا Active يستقبل العمل. ضمن الحيازة فقط ينتقل الوكيل عبر activity بين Running وDisconnected وRecovering وانتظار أداة أو وكيل أو اعتماد أو موافقة أو موارد أو حصة. تظل المهمة محجوزة. |
| التسوية | المحرك | من مهمة جارية وحيازة صالحة إلى Completed أو Failed أو Waiting أو Cancelled أو Needs Intervention للاثنين، أو Needs Review للمهمة مع Ready للوكيل. يتطلب الاكتمال أو طلب المراجعة أدلة. تجاوز الحدود ينقل الاثنين إلى Needs Intervention. عند فقد التشغيل ينقل reconcile الاثنين إلى Waiting ويمنع الإسناد والاستئناف حتى confirmStopped. |
| الرسالة | المحرك | من Recorded إلى Sent ثم Delivered. يجوز الانتقال إلى Failed قبل الوصول ثم Sent عند إعادة الإرسال. من Delivered إلى ContextAvailable مباشرة أو عبر Read. من ContextAvailable إلى Processed أو NeedsReply مع إمكانية الانتقال بينهما. لا يعني وصول الرسالة معالجتها. |

يضبط المستخدم pauseMode لمنع البدء أو استكمال الجاري أو التوقف الآمن أو الإلغاء. تمنع كل الأوضاع حيازة جديدة. يمنع التوقف الآمن والإلغاء كذلك تسجيل رسالة جديدة أو إرسالها. لا يغادر المشروع Active مع مهمة جارية. تُنفذ آثار التوقف الفعلية لاحقًا عبر المحرك. لا تسمح حالة Completed أو Archived بتعديلات العناصر قبل إعادة فتح المشروع.

## 1.4 · ما يمكن اختباره الآن

- العقود في `engine/packages/contracts/src/canvas.ts` ومصدّرة من `index.ts` في الحزمة نفسها. قرار التعديل في `engine/apps/server/src/canvas/decide.ts` والتحقق في `invariants.ts`. عند الإنشاء لا يحتاج المشروع مستودعًا ولا جلسة. تختبر الخدمة وجود محادثة الوكيل في إسقاط الخادم المالك عند التسجيل. ربط محادثة على خادم آخر مؤجل حتى يمكن إثبات هويتها عبر الرابط.
- يُستخدم `engine/apps/server/src/canvas/CanvasStore.ts` كطبقة Effect مع SqlClient وServerEnvironmentIdentity. الترحيلان `engine/apps/server/src/persistence/Migrations/137_Canvas.ts` و`138_CanvasRecords.ts` مسجلان في Migrations.ts. لم يسجل أي معالج شبكي أو مهمة خلفية. يحفظ commit الإصدار التالي وسجل الانتقالات ومراجع العناصر المتأثرة. eventsAfter يعيد صفحات مرتبة، وconsume يحفظ تقدم المستهلك وكتابات إسقاطه المحلية معًا. messagesAfter يعيد الحالة الأخيرة للرسائل حسب إصدار آخر تغيير. استخدم سجل الأحداث لتاريخ الانتقالات.
- تعيد restore لقطة تبين آخر حالة مسجلة وتضع كل وكيل كان يعمل في unverifiedAgentIds. على مسار الاستعادة تمرير قائمة المحاولات المثبتة إلى reconcile بعد التحقق من المحرك. لا تُعاد جدولة العمل ضمن التخزين. الطلب القديم يفشل حتى إن استُخدم على الوكيل ذاته. العقدة والرسالة تخزنان معرّفات المرفقات دون ملفات. التخزين لا يرفع ملفًا ولا يثبت ملكية مرفق خارجي.
- اتجاه dependency من المهمة التابعة إلى متطلبها. التحقق يجمع روابط التنفيذ مع قائمة اعتماديات المهمة ويعامل بطاقتين للمصدر نفسه كمصدر واحد. يفحص قيد الحجز التداخل داخل المشروع بحسب repoId. المحرك مسؤول لاحقًا عن تحديد المستودع الفعلي والمسارات القانونية قبل طلب الحجز.
- قيم بداية قابلة للمراجعة في newCanvasProject هي 64 دورة و32 رسالة و3 تكرارات لكل مهمة، وتسليم بعد الموافقة. تجاوز أي حد يغلق المحاولة ويحرر الحجوزات ويسجل Needs Intervention دون حفظ الرسالة الزائدة. العدادات تراكمية، ولا يصفرها تبديل المزود أو بدء محاولة أخرى. تنفيذ الإيقاف الفعلي يقع على وصلة المحرك لاحقًا.
- للتحقق من داخل `engine` شغّل `vp test run apps/server/src/canvas/CanvasStore.test.ts apps/server/src/persistence/Migrations.test.ts`. الاختبارات تستخدم قاعدة مؤقتة على القرص وذاكرة معزولة. لم تُجرَ اختبارات ضغط أو قياسات عرض أو عمليات Git على مشاريع المستخدم.
