/**
 * What the phone's recognizer hears when the person says a name it was never taught. Arabic recognizers write
 * "GitHub" as «جيت اب», «قيت هب» or «قتهب»; anyone reading the sentence knows what was said, so the draft should too.
 * Plain rules, no model: they run on every partial result, while the person is still talking.
 */

/** Letters recognizers swap for each other when they spell a foreign word. */
const G = "[جقكغ]ي";
/** A name, how it is heard, and whether the article stays («الكانفاس») or goes («GitHub», never «الGitHub»). */
const NAMES: ReadonlyArray<readonly [name: string, heard: string, arabic?: true]> = [
  ["GitSola", `${G}ت ?سو?لا|[جقكغ]تسو?لا`],
  ["GitHub", `${G}ت ?ه[او]?ب+|${G}ت [اأ]و?ب|[جقكغ]ته[او]?ب+`],
  ["DeepWiki", "ديب ?ويكي"],
  ["Obsidian", "[اأ]و?بسي?دي?س?[اي]?ان"],
  ["Cloudflare", "كلاود ?فلي?ر"],
  ["Claude", "كلا?ود"],
  ["Codex", "كودي?كس|كود [اإ]?كس"],
  ["Gemini", "جي?مي?ناي|جيميني"],
  ["Antigravity", "[اأ]نتي ?[جقغ]را?فيتي"],
  ["NISH", "نيش"],
  ["Pull Request", "بو?ل ?ري?كوي?ست"],
  ["Commit", "كومي?ت"],
  ["Roblox", "روبلوكس"],
  ["MCP", "[اأإ]م سي بي"],
  ["API", "[اأإ]يه? بي [اأإ]ي"],
  ["APK", "[اأإ]يه? بي كيه?"],
  ["HTML", "[اأإ]تش تي [اأإ]م [اأإ]ل"],
  ["SVG", "[اأإ]س في جي"],
  ["README", "ريد ?مي"],
  ["كانفاس", "كا?[نم][فب]ا?س", true],
  ["بلوبرنت", "بلو ?بري?[نت]+", true],
  ["ريليس", "ريلي[سز]", true],
];

const LETTER = "\\u0621-\\u065F\\u0670-\\u06D3a-zA-Z0-9_";
const START = `(^|[^${LETTER}])`;
const END = `(?![${LETTER}])`;
/** «و», «ف», «ب», «ل», «ك» and the article, as they are written onto the word after them. */
const PREFIX = "([وف]?)(بال|لل|كال|فال|ال|ب|ل)?";

const RULES = NAMES.map(([name, heard, arabic]) => ({
  name,
  arabic: arabic === true,
  // a stretched last letter is still the same word: «قيتهببب»
  pattern: new RegExp(`${START}${PREFIX}(?:${heard})${END}`, "gu"),
}));

/** «كتاب» is a real word. It is GitHub only in a sentence about code. */
const BOOK = new RegExp(`${START}${PREFIX}كتاب${END}`, "gu");
const CODE_TALK =
  /(?:مستودع|ريبو|[اأ]رفع|يرفع|ترفع|نرفع|الفرع|فروع|[اأ]نشره? (?:في|على)|commit|pull request|كومي?ت|ريلي[سز]|النجوم|نجمه|push|بوش|سورس)/iu;
const BOOK_TALK = /(?:[اأ]قر[اأ]|قري?ت|قراءة|صفح[ةه]|مؤلف|رواي[ةه]|فصل|مدرس|[اأ]ذاكر|مكتب)/u;

const joined = (and: string, prefix: string | undefined, name: string, arabic: boolean) => {
  if (arabic) return `${and}${prefix ?? ""}${name}`;
  if (prefix === "بال" || prefix === "ب" || prefix === "فال")
    return `${and}${prefix === "فال" ? "في " : "بـ"}${name}`;
  if (prefix === "لل" || prefix === "ل") return `${and}لـ${name}`;
  if (prefix === "كال") return `${and}مثل ${name}`;
  return `${and}${name}`;
};

/** The words as they were meant. Words it does not know are left exactly as they were heard. */
export function asMeant(said: string): string {
  if (!/[\u0600-\u06FF]/u.test(said)) return said;
  let text = said;
  for (const { name, arabic, pattern } of RULES)
    text = text.replace(
      pattern,
      (_, before: string, and: string, prefix: string | undefined) =>
        `${before}${joined(and, prefix, name, arabic)}`,
    );
  if (CODE_TALK.test(text) && !BOOK_TALK.test(text))
    text = text.replace(
      BOOK,
      (_, before: string, and: string, prefix: string | undefined) =>
        `${before}${joined(and, prefix, "GitHub", false)}`,
    );
  return text;
}
