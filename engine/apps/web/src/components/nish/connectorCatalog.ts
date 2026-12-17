/* oxlint-disable t3code/no-untranslated-copy */
/**
 * Services with their own hosted MCP server, checked by hand: each address answered an MCP
 * `initialize` (2026-12-14). `oauth`: it advertises OAuth sign-in, so one tap and an approval in the
 * browser connect it. `open`: it needs no sign-in. `token`: it only takes a pasted access token.
 */
export type ConnectorAuth = "oauth" | "open" | "token" | "github";

export type ConnectorCategory =
  | "build"
  | "data"
  | "observe"
  | "work"
  | "design"
  | "money"
  | "knowledge";

export interface Connector {
  readonly id: string;
  readonly label: string;
  readonly site: string;
  readonly url: string;
  readonly auth: ConnectorAuth;
  readonly category: ConnectorCategory;
  readonly en: string;
  readonly ar: string;
}

export const CATEGORIES: ReadonlyArray<{
  readonly id: ConnectorCategory;
  readonly en: string;
  readonly ar: string;
}> = [
  { id: "build", en: "Build & ship", ar: "البناء والنشر" },
  { id: "data", en: "Databases", ar: "قواعد البيانات" },
  { id: "observe", en: "Monitoring", ar: "المراقبة والتحليلات" },
  { id: "work", en: "Work", ar: "العمل والفرق" },
  { id: "design", en: "Design & content", ar: "التصميم والمحتوى" },
  { id: "money", en: "Payments", ar: "المدفوعات" },
  { id: "knowledge", en: "Docs & search", ar: "التوثيق والبحث" },
];

const c = (
  id: string,
  label: string,
  site: string,
  url: string,
  category: ConnectorCategory,
  en: string,
  ar: string,
  auth: ConnectorAuth = "oauth",
): Connector => ({ id, label, site, url, auth, category, en, ar });

export const CONNECTORS: ReadonlyArray<Connector> = [
  // Build & ship
  c("github", "GitHub", "github.com", "https://api.githubcopilot.com/mcp/", "build", "Repos, issues and pull requests", "المستودعات والمشكلات وطلبات الدمج", "github"),
  c("gitlab", "GitLab", "gitlab.com", "https://gitlab.com/api/v4/mcp", "build", "Projects, merge requests and pipelines", "المشاريع وطلبات الدمج وخطوط التشغيل"),
  c("vercel", "Vercel", "vercel.com", "https://mcp.vercel.com", "build", "Deployments, logs and projects", "النشر والسجلات والمشاريع"),
  c("netlify", "Netlify", "www.netlify.com", "https://netlify-mcp.netlify.app/mcp", "build", "Sites, deploys and forms", "المواقع والنشر والنماذج"),
  c("cloudflare", "Cloudflare", "www.cloudflare.com", "https://bindings.mcp.cloudflare.com/mcp", "build", "Workers, KV, R2 and D1", "Workers وKV وR2 وD1"),
  c("render", "Render", "render.com", "https://mcp.render.com/mcp", "build", "Services, deploys and logs", "الخدمات والنشر والسجلات"),
  c("railway", "Railway", "railway.com", "https://mcp.railway.com/mcp", "build", "Projects, services and variables", "المشاريع والخدمات والمتغيرات"),
  c("expo", "Expo", "expo.dev", "https://mcp.expo.dev/mcp", "build", "Builds and updates for mobile apps", "بناء تطبيقات الجوال وتحديثاتها"),
  c("sentry", "Sentry", "sentry.io", "https://mcp.sentry.dev/mcp", "build", "Errors, issues and releases", "الأعطال والمشاكل والإصدارات"),
  c("buildkite", "Buildkite", "buildkite.com", "https://mcp.buildkite.com/mcp", "build", "Pipelines and builds", "خطوط التشغيل والبناء"),
  c("postman", "Postman", "www.postman.com", "https://mcp.postman.com/mcp", "build", "API collections and environments", "مجموعات الـAPI وبيئاتها"),
  c("semgrep", "Semgrep", "semgrep.dev", "https://mcp.semgrep.ai/mcp", "build", "Security scans for your code", "فحص أمان الكود"),
  c("launchdarkly", "LaunchDarkly", "launchdarkly.com", "https://mcp.launchdarkly.com/mcp", "build", "Feature flags", "مفاتيح الميزات"),
  c("jam", "Jam", "jam.dev", "https://mcp.jam.dev/mcp", "build", "Bug reports with recordings", "بلاغات الأخطاء مع التسجيل"),
  c("lovable", "Lovable", "lovable.dev", "https://mcp.lovable.dev/mcp", "build", "Your Lovable projects", "مشاريعك في Lovable"),
  // Databases
  c("supabase", "Supabase", "supabase.com", "https://mcp.supabase.com/mcp", "data", "Database, auth and storage", "قاعدة البيانات والمصادقة والتخزين"),
  c("neon", "Neon", "neon.tech", "https://mcp.neon.tech/mcp", "data", "Serverless Postgres", "Postgres بلا خوادم"),
  c("prisma", "Prisma", "www.prisma.io", "https://mcp.prisma.io/mcp", "data", "Prisma Postgres and migrations", "Prisma Postgres والترحيلات"),
  c("mongodb", "MongoDB", "www.mongodb.com", "https://mcp.mongodb.com/mcp", "data", "Atlas clusters and data", "عناقيد Atlas وبياناتها"),
  c("airtable", "Airtable", "airtable.com", "https://mcp.airtable.com/mcp", "data", "Bases, tables and records", "القواعد والجداول والسجلات"),
  // Monitoring
  c("posthog", "PostHog", "posthog.com", "https://mcp.posthog.com/mcp", "observe", "Product analytics and flags", "تحليلات المنتج والمفاتيح"),
  c("amplitude", "Amplitude", "amplitude.com", "https://mcp.amplitude.com/mcp", "observe", "Charts, cohorts and events", "الرسوم والشرائح والأحداث"),
  c("datadog", "Datadog", "www.datadoghq.com", "https://mcp.datadoghq.com/api/unstable/mcp-server/mcp", "observe", "Metrics, logs and traces", "المقاييس والسجلات والتتبع"),
  c("grafana", "Grafana", "grafana.com", "https://mcp.grafana.com/mcp", "observe", "Dashboards and alerts", "اللوحات والتنبيهات"),
  c("honeycomb", "Honeycomb", "www.honeycomb.io", "https://mcp.honeycomb.io/mcp", "observe", "Queries over your traces", "استعلامات على التتبع"),
  c("pagerduty", "PagerDuty", "www.pagerduty.com", "https://mcp.pagerduty.com/mcp", "observe", "Incidents and on-call", "الحوادث والمناوبات"),
  // Work
  c("notion", "Notion", "www.notion.com", "https://mcp.notion.com/mcp", "work", "Pages, notes and databases", "الصفحات والملاحظات والقواعد"),
  c("linear", "Linear", "linear.app", "https://mcp.linear.app/mcp", "work", "Issues, projects and cycles", "المهام والمشاريع والدورات"),
  c("atlassian", "Jira & Confluence", "www.atlassian.com", "https://mcp.atlassian.com/v2/mcp", "work", "Tickets and team pages", "التذاكر وصفحات الفريق"),
  c("asana", "Asana", "asana.com", "https://mcp.asana.com/v2/mcp", "work", "Tasks and projects", "المهام والمشاريع"),
  c("monday", "monday.com", "monday.com", "https://mcp.monday.com/mcp", "work", "Boards and items", "اللوحات والعناصر"),
  c("clickup", "ClickUp", "clickup.com", "https://mcp.clickup.com/mcp", "work", "Tasks, docs and goals", "المهام والمستندات والأهداف"),
  c("slack", "Slack", "slack.com", "https://mcp.slack.com/mcp", "work", "Channels and messages", "القنوات والرسائل"),
  c("todoist", "Todoist", "www.todoist.com", "https://ai.todoist.net/mcp", "work", "Your to-dos", "مهامك اليومية"),
  c("miro", "Miro", "miro.com", "https://mcp.miro.com/", "work", "Boards and diagrams", "اللوحات والمخططات"),
  c("box", "Box", "www.box.com", "https://mcp.box.com", "work", "Files and folders", "الملفات والمجلدات"),
  c("dropbox", "Dropbox", "www.dropbox.com", "https://mcp.dropbox.com/mcp", "work", "Files and folders", "الملفات والمجلدات"),
  c("granola", "Granola", "www.granola.ai", "https://mcp.granola.ai/mcp", "work", "Meeting notes", "ملاحظات الاجتماعات"),
  c("fireflies", "Fireflies", "fireflies.ai", "https://mcp.fireflies.ai/mcp", "work", "Meeting transcripts", "نصوص الاجتماعات"),
  c("krisp", "Krisp", "krisp.ai", "https://mcp.krisp.ai/mcp", "work", "Meeting notes and actions", "ملاحظات الاجتماعات ومهامها"),
  c("intercom", "Intercom", "www.intercom.com", "https://mcp.intercom.com/mcp", "work", "Customer conversations", "محادثات العملاء"),
  c("attio", "Attio", "attio.com", "https://mcp.attio.com/mcp", "work", "CRM records and lists", "سجلات العملاء وقوائمهم"),
  c("close", "Close", "close.com", "https://mcp.close.com/mcp", "work", "Leads and deals", "العملاء المحتملون والصفقات"),
  // Design & content
  c("figma", "Figma", "www.figma.com", "https://mcp.figma.com/mcp", "design", "Designs, frames and variables", "التصاميم والإطارات والمتغيرات"),
  c("canva", "Canva", "www.canva.com", "https://mcp.canva.com/mcp", "design", "Designs and brand kits", "التصاميم وهوية العلامة"),
  c("gamma", "Gamma", "gamma.app", "https://mcp.gamma.app/mcp", "design", "Decks and documents", "العروض والمستندات"),
  c("webflow", "Webflow", "webflow.com", "https://mcp.webflow.com/mcp", "design", "Sites and CMS", "المواقع ونظام المحتوى"),
  c("wix", "Wix", "www.wix.com", "https://mcp.wix.com/mcp", "design", "Sites and stores", "المواقع والمتاجر"),
  // Payments
  c("stripe", "Stripe", "stripe.com", "https://mcp.stripe.com", "money", "Payments, customers and invoices", "المدفوعات والعملاء والفواتير"),
  c("paypal", "PayPal", "www.paypal.com", "https://mcp.paypal.com/mcp", "money", "Orders, invoices and disputes", "الطلبات والفواتير والنزاعات"),
  c("square", "Square", "squareup.com", "https://mcp.squareup.com/mcp", "money", "Payments, catalog and orders", "المدفوعات والكتالوج والطلبات"),
  c("plaid", "Plaid", "plaid.com", "https://mcp.plaid.com/mcp", "money", "Your Plaid integration", "تكامل Plaid الخاص بك"),
  c("mercury", "Mercury", "mercury.com", "https://mcp.mercury.com/mcp", "money", "Business banking", "الحسابات البنكية للأعمال"),
  c("ramp", "Ramp", "ramp.com", "https://mcp.ramp.com/mcp", "money", "Cards, bills and spend", "البطاقات والفواتير والمصروفات"),
  // Docs & search
  c("context7", "Context7", "context7.com", "https://mcp.context7.com/mcp", "knowledge", "Current docs for any library", "توثيق محدّث لأي مكتبة", "open"),
  c("deepwiki", "DeepWiki", "deepwiki.com", "https://mcp.deepwiki.com/mcp", "knowledge", "Ask about any public repo", "اسأل عن أي مستودع عام", "open"),
  c("exa", "Exa", "exa.ai", "https://mcp.exa.ai/mcp", "knowledge", "Web search for agents", "بحث في الويب للوكلاء", "open"),
  c("huggingface", "Hugging Face", "huggingface.co", "https://huggingface.co/mcp", "knowledge", "Models, datasets and Spaces", "النماذج والبيانات وSpaces", "open"),
  c("cloudflare-docs", "Cloudflare Docs", "developers.cloudflare.com", "https://docs.mcp.cloudflare.com/mcp", "knowledge", "Cloudflare's documentation", "توثيق Cloudflare", "open"),
  c("microsoft-learn", "Microsoft Learn", "learn.microsoft.com", "https://learn.microsoft.com/api/mcp", "knowledge", "Microsoft and Azure docs", "توثيق Microsoft وAzure", "open"),
  c("aws-knowledge", "AWS Knowledge", "aws.amazon.com", "https://knowledge-mcp.global.api.aws", "knowledge", "AWS docs and guidance", "توثيق AWS وإرشاداتها", "open"),
  c("tavily", "Tavily", "tavily.com", "https://mcp.tavily.com/mcp", "knowledge", "Search and extract the web", "البحث في الويب واستخراج محتواه"),
];
