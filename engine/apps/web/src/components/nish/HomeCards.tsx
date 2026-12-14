import type { DraftId } from "../../composerDraftStore";
import { useComposerDraftStore } from "../../composerDraftStore";
import { NishIcon } from "./icons";
import { isArabic, nishDir } from "./text";

const IDEAS = isArabic
  ? [
      ["code", "ابنِ تطبيقاً", "صِف فكرتك ونبدأ", "أريد أن أبني تطبيقاً: "],
      ["gear", "أصلِح خطأً", "الصق رسالة الخطأ", "أصلِح هذا الخطأ: "],
      [
        "search",
        "راجِع الكود",
        "اكتشف المشاكل",
        "راجِع كود المشروع واذكر المشاكل مرتبة حسب خطورتها.",
      ],
      ["folder", "اشرح المشروع", "جولة في ملفاته", "اشرح لي بنية هذا المشروع باختصار."],
    ]
  : [
      ["code", "Build an app", "Describe the idea", "I want to build an app: "],
      ["gear", "Fix an error", "Paste the message", "Fix this error: "],
      [
        "search",
        "Review the code",
        "Find problems",
        "Review this project's code and list the problems by severity.",
      ],
      ["folder", "Explain the project", "A tour of the files", "Explain how this project is built."],
    ];

/** Optional starting points under the mark: a tap writes the request, the person sends it. */
export function NishHomeCards(props: { readonly draftId: DraftId | null }) {
  const setPrompt = useComposerDraftStore((store) => store.setPrompt);
  const draftId = props.draftId;
  if (!draftId) return null;
  return (
    <div
      data-nish-cards
      dir={nishDir}
      className="pointer-events-auto mt-6 grid w-full max-w-sm grid-cols-2 gap-2.5 px-4 sm:hidden"
    >
      {IDEAS.map(([icon, title, hint, prompt]) => (
        <button
          key={title}
          type="button"
          onClick={() => setPrompt(draftId, prompt!)}
          className="flex flex-col items-start rounded-2xl border border-[var(--nish-edge)] bg-[var(--nish-surface)] p-3.5 text-start outline-none transition-[scale] duration-150 active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-foreground/30 motion-reduce:transition-none"
        >
          <NishIcon name={icon as "code"} className="mb-3 size-5 text-muted-foreground" />
          <span className="text-[14px] font-medium">{title}</span>
          <span className="mt-0.5 text-xs text-muted-foreground">{hint}</span>
        </button>
      ))}
    </div>
  );
}
