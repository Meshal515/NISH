import { useNavigate } from "@tanstack/react-router";
import type { ProviderInteractionMode } from "@t3tools/contracts";
import { useState, type ReactNode } from "react";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Sheet, SheetPopup, SheetTitle } from "../ui/sheet";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

import { useComposerDraftStore, type ComposerThreadTarget } from "../../composerDraftStore";
import { useComposerMenuProps } from "../chat/composerEventScope";
import { NishIcon, type NishIconName } from "./icons";
import { isArabic, nishDir } from "./text";
import { shellText as t } from "./textShell";

export type AttachSource = "photos" | "camera" | "files";

/** Points the composer's one file input at the phone's photos, camera or files, then opens it. */
export function openAttachSource(input: HTMLInputElement | null, source: AttachSource) {
  if (!input) return;
  input.accept = source === "files" ? "*/*" : "image/*";
  if (source === "camera") input.setAttribute("capture", "environment");
  else input.removeAttribute("capture");
  input.click();
}

const ATTACH = [
  ["photos", "image", t.photos],
  ["camera", "camera", t.camera],
  ["files", "archive", t.files],
] as const;

const TILE =
  "nish-plus-tile flex h-20 flex-1 flex-col items-center justify-center gap-2 rounded-2xl bg-[var(--nish-surface)] text-[13px] outline-none transition-[scale] duration-150 active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-foreground/30 motion-reduce:transition-none";

/**
 * The composer's + : what to attach, and the few things worth reaching while writing. A sheet under the
 * thumb on the phone; on the PC the same contents stand on the button that opened them (nish.css).
 */
export function NishPlusButton(props: {
  readonly layout: "sheet" | "popover";
  /** The PC's native folder chooser. */
  readonly onPickFolder?: (() => void) | undefined;
  readonly onCanvasAction?: ((action: "assign" | "project" | "chat") => void) | undefined;
  readonly onAttach: ((source: AttachSource) => void) | null;
  readonly planTarget: ComposerThreadTarget | null;
  readonly threadMode: ProviderInteractionMode | undefined;
  readonly onInsert: (text: string) => void;
  /** Starts a spoken conversation in this chat; absent where the app offers no microphone, or one is on. */
  readonly onCall?: (() => void) | undefined;
}) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const layer = useComposerMenuProps();
  const run = (action: () => void) => () => {
    action();
    setOpen(false);
  };
  const pc = props.layout === "popover";
  const contents = (
    <>
                {props.onAttach && <div className="flex gap-2.5">
                  {ATTACH.filter(([source]) => !pc || source !== "camera").map(([source, icon, label]) => (
                    <button
                      key={source}
                      type="button"
                      className={TILE}
                      // the file chooser only opens inside the tap itself
                      onClick={run(() => props.onAttach?.(source))}
                    >
                      <NishIcon name={icon} className="size-6" />
                      {label}
                    </button>
                  ))}
                  {props.onPickFolder && (
                    <button type="button" className={TILE} onClick={run(props.onPickFolder)}>
                      <NishIcon name="folder" className="size-6" />
                      {isArabic ? "مجلد" : "Folder"}
                    </button>
                  )}
                </div>}
                <div className="mt-2">
                  {props.onCall && <Row icon="call" label={isArabic ? "مكالمة صوتية" : "Voice call"} onClick={run(props.onCall)} />}
                  {props.onCanvasAction && <>
                    <Row icon="flow" label={isArabic ? "كلّفني" : "Assign work"} onClick={run(() => props.onCanvasAction?.("assign"))} />
                    {props.onAttach && <>
                      <Row icon="folder" label={isArabic ? "ملفات المشروع" : "Project files"} onClick={run(() => props.onCanvasAction?.("project"))} />
                      <Row icon="archive" label={isArabic ? "مرفقات الفريق" : "Team attachments"} onClick={run(() => props.onCanvasAction?.("chat"))} />
                    </>}
                  </>}
                  {props.planTarget ? (
                    <PlanRow target={props.planTarget} threadMode={props.threadMode} />
                  ) : null}
                  <Row icon="plugins" label={t.skills} onClick={run(() => props.onInsert("$"))} />
                  <Row icon="menu" label={t.commands} onClick={run(() => props.onInsert("/"))} />
                  <Row icon="folder" label={t.mentionFile} onClick={run(() => props.onInsert("@"))} />
                  <Row
                    icon="server"
                    label={t.tools}
                    onClick={run(() => void navigate({ to: "/settings/tools" }))}
                  />
                </div>
    </>
  );
  if (pc)
    return (
      <Popover open={open} onOpenChange={setOpen}>
        <Tooltip>
          <TooltipTrigger
            render={
              <PopoverTrigger
                data-nish-plus=""
                aria-label={t.add}
                className="grid size-8 shrink-0 place-items-center rounded-full outline-none hover:bg-[var(--nish-raised)] focus-visible:ring-2 focus-visible:ring-foreground/30 aria-expanded:bg-[var(--nish-raised)]"
              />
            }
          >
            <NishIcon name="plus" className="size-5" />
          </TooltipTrigger>
          <TooltipPopup side="top">{t.add}</TooltipPopup>
        </Tooltip>
        <PopoverPopup
          {...layer}
          side="top"
          align="start"
          sideOffset={10}
          padding="none"
          dir={nishDir}
          aria-label={t.add}
          className="nish-plus-panel"
        >
          <div className="nish-plus-body">{contents}</div>
        </PopoverPopup>
      </Popover>
    );
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={t.add}
        onPointerDown={(event) => event.preventDefault()}
        onClick={() => {
          // the sheet, not the keyboard: a focused draft would bring the keyboard back over it
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
          setOpen(true);
        }}
        className="grid size-9 shrink-0 place-items-center rounded-full outline-none active:bg-[var(--nish-raised)] focus-visible:ring-2 focus-visible:ring-foreground/30"
      >
        <NishIcon name="plus" className="size-5" />
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetPopup
          {...layer}
          side="bottom"
          dir={nishDir}
          showCloseButton={false}
          className="max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-[28px] border-border bg-background px-4 pt-2.5 pb-[max(env(safe-area-inset-bottom),1rem)] text-foreground"
        >
          <SheetTitle className="sr-only">{t.add}</SheetTitle>
                <div aria-hidden className="mx-auto mb-3.5 h-1 w-10 rounded-full bg-border" />
          {contents}
        </SheetPopup>
      </Sheet>
    </>
  );
}

function Row(props: { icon: NishIconName; label: string; end?: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      className="nish-plus-row flex h-12 w-full items-center gap-3.5 rounded-xl px-1 text-start text-[15px] outline-none active:bg-[var(--nish-surface)] focus-visible:ring-2 focus-visible:ring-foreground/30"
    >
      <NishIcon name={props.icon} className="size-5 shrink-0" />
      <span className="min-w-0 flex-1 truncate">{props.label}</span>
      {props.end}
    </button>
  );
}

/** Planning stays on until switched off, so it is a switch and the sheet stays open. */
function PlanRow(props: {
  target: ComposerThreadTarget;
  threadMode: ProviderInteractionMode | undefined;
}) {
  const draftMode = useComposerDraftStore(
    (store) => store.getComposerDraft(props.target)?.interactionMode ?? null,
  );
  const setMode = useComposerDraftStore((store) => store.setInteractionMode);
  const planning = (draftMode ?? props.threadMode) === "plan";
  return (
    <Row
      icon="flow"
      label={t.planFirst}
      onClick={() => setMode(props.target, planning ? "default" : "plan")}
      end={
        <span
          role="switch"
          aria-checked={planning}
          className="flex h-6 w-10 items-center rounded-full bg-[var(--nish-raised)] p-0.5 transition-colors aria-checked:bg-foreground"
        >
          <span
            className={`size-5 rounded-full transition-[translate,background-color] duration-200 motion-reduce:transition-none ${planning ? "-translate-x-4 bg-background ltr:translate-x-4" : "bg-foreground/70"}`}
          />
        </span>
      }
    />
  );
}
