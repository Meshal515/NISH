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
    <details data-nish-ideas="" className="pointer-events-auto mt-3 w-full max-w-sm sm:hidden">
      <summary className="mx-auto flex min-h-11 w-fit cursor-pointer items-center gap-1.5 rounded-full px-4 text-sm text-muted-foreground">
        {isArabic ? "أفكار للبدء" : "Starting points"}
        <NishIcon name="fwd" className="size-3 rotate-90" />
      </summary>
    <div
      data-nish-cards
      dir={nishDir}
      className="pointer-events-auto grid w-full grid-cols-2 gap-1 px-2 sm:hidden"
    >
      {IDEAS.map(([icon, title, hint, prompt]) => (
        <button
          key={title}
          type="button"
          onClick={(event) => {
            const current = useComposerDraftStore.getState().getComposerDraft(draftId)?.prompt ?? "";
            setPrompt(draftId, current ? current + "\n" + prompt! : prompt!);
            event.currentTarget.closest("details")?.removeAttribute("open");
          }}
          className="flex flex-col items-start rounded-xl bg-[var(--nish-surface)] p-2.5 text-start outline-none transition-[scale] duration-150 active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-foreground/30 motion-reduce:transition-none"
        >
          <NishIcon name={icon as "code"} className="mb-3 size-5 text-muted-foreground" />
          <span className="text-[14px] font-medium">{title}</span>
          <span className="mt-0.5 text-xs text-muted-foreground">{hint}</span>
        </button>
      ))}
    </div>
    </details>
  );
}
