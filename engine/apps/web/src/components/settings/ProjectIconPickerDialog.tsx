import { deriveProjectIdentity } from "../../projectIdentity";
import { ProjectMonogram } from "../ProjectMonogram";
import type { ProjectIconColor, ProjectIconOverride } from "@t3tools/contracts";
import { T, useGT, useMessages } from "gt-react";
import { createElement, useState } from "react";
import {
  filterProjectIconNames,
  firstEmoji,
  isValidProjectMonogram,
  PROJECT_EMOJIS,
  PROJECT_ICON_COLORS,
  projectIconColorClassName,
} from "../../projectIconOptions";
import { cn } from "~/lib/utils";
import { lucideIconByName } from "../../lib/lucideIconByName";
import { isArabic, nishDir } from "../nish/text";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { ScrollArea } from "../ui/scroll-area";
import { Toggle, ToggleGroup } from "../ui/toggle-group";

const DEFAULT_ICON = "folder-code";
const ar = (copy: string) => copy;

function PickerIcon({ name, className = "size-5" }: { name: string; className?: string }) {
  const icon = lucideIconByName(name);
  return icon ? createElement(icon, { className }) : null;
}

function iconLabel(name: string): string {
  return name
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function ProjectIconPickerDialog({
  current,
  projectName,
  open,
  onOpenChange,
  onSelect,
}: {
  readonly current: ProjectIconOverride | null;
  readonly projectName: string;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onSelect: (icon: ProjectIconOverride) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup
        dir={nishDir}
        className="w-full rounded-[22px] max-sm:rounded-t-[24px] max-sm:rounded-b-none sm:w-[32rem]"
      >
        {/* The popup mounts per open, so the draft below starts from `current` each time. */}
        <ProjectIconPickerBody
          current={current}
          projectName={projectName}
          onClose={() => onOpenChange(false)}
          onSelect={onSelect}
        />
      </DialogPopup>
    </Dialog>
  );
}

function ProjectIconPickerBody({
  current,
  projectName,
  onClose,
  onSelect,
}: {
  readonly current: ProjectIconOverride | null;
  readonly projectName: string;
  readonly onClose: () => void;
  readonly onSelect: (icon: ProjectIconOverride) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const automatic = deriveProjectIdentity(projectName);
  const [mode, setMode] = useState<ProjectIconOverride["kind"]>(current?.kind ?? "lucide");
  const [iconName, setIconName] = useState<string>(
    current?.kind === "lucide" ? current.name : DEFAULT_ICON,
  );
  const [color, setColor] = useState<ProjectIconColor>(
    current && current.kind !== "emoji" ? current.color : automatic.color,
  );
  const [letters, setLetters] = useState(
    current?.kind === "monogram" ? current.text : automatic.monogram,
  );
  const [emoji, setEmoji] = useState(current?.kind === "emoji" ? current.emoji : "💻");
  const [query, setQuery] = useState("");
  const [customEmoji, setCustomEmoji] = useState(
    current?.kind === "emoji" && !PROJECT_EMOJIS.some((option) => option.emoji === current.emoji)
      ? current.emoji
      : "",
  );

  const savedIcon = current?.kind === "lucide" ? current.name : null;
  const matches = filterProjectIconNames(query);
  const pinnedIcons = query.trim()
    ? []
    : [...new Set([iconName, savedIcon])].filter(
        (name): name is string => name !== null && !matches.includes(name),
      );
  const icons = [...pinnedIcons, ...matches];
  const selectedColorClassName = projectIconColorClassName(color);
  const monogram = letters.normalize("NFKC").trim().toUpperCase();
  const validMonogram = isValidProjectMonogram(monogram);
  const customEmojiEntered = customEmoji.trim() !== "";
  const invalidCustomEmoji = customEmojiEntered && firstEmoji(customEmoji) === null;
  const emojiChosen = customEmojiEntered
    ? !invalidCustomEmoji
    : PROJECT_EMOJIS.some((option) => option.emoji === emoji);
  const canSave = (mode !== "monogram" || validMonogram) && (mode !== "emoji" || emojiChosen);
  const save = () => {
    if (!canSave) return;
    onSelect(
      mode === "monogram"
        ? { kind: "monogram", text: monogram, color }
        : mode === "lucide"
          ? { kind: "lucide", name: iconName, color }
          : { kind: "emoji", emoji },
    );
    onClose();
  };

  return (
    <>
      <DialogHeader className="border-b border-border/65 bg-[var(--nish-surface)]/55 pb-4">
        <div className="flex items-center gap-3.5 pe-8">
          <span
            aria-hidden="true"
            className="grid size-12 shrink-0 place-items-center rounded-[18px] border border-border/75 bg-[var(--nish-surface)] shadow-xs/5"
          >
            {mode === "lucide" ? (
              <span className={cn("inline-flex items-center justify-center", selectedColorClassName)}>
                <PickerIcon name={iconName} className="size-6" />
              </span>
            ) : mode === "monogram" ? (
              <ProjectMonogram
                text={validMonogram ? monogram : automatic.monogram}
                color={color}
                className="size-7"
              />
            ) : (
              <span className="text-2xl leading-none">{emoji}</span>
            )}
          </span>
          <div className="min-w-0 flex-1 space-y-0.5">
            <DialogTitle className="text-lg">
              {isArabic ? ar("اختيار أيقونة المشروع") : <T>Choose project icon</T>}
            </DialogTitle>
            <DialogDescription className="text-[13px]">
              {isArabic ? (
                ar("اختر أيقونة أو رمزاً تعبيرياً أو حروفاً مختصرة.")
              ) : (
                <T>Choose an icon, emoji, or monogram.</T>
              )}
            </DialogDescription>
          </div>
        </div>
      </DialogHeader>
      <DialogPanel className="flex min-h-0 flex-col gap-3.5 pt-4">
        <ToggleGroup
          aria-label={isArabic ? ar("نوع الأيقونة") : gt`Icon type`}
          variant="segmented"
          className="grid w-full grid-cols-3 gap-1 rounded-[18px] bg-[var(--nish-surface)] p-1 ring-1 ring-inset ring-border/70"
          value={[mode]}
          onValueChange={(next) => {
            const value = next[0];
            if (value === "lucide" || value === "emoji" || value === "monogram") setMode(value);
          }}
        >
          <Toggle value="lucide" className="min-h-11 flex-1 rounded-[14px] text-[13.5px] font-medium sm:min-h-9">
            {isArabic ? ar("الأيقونات") : <T>Icons</T>}
          </Toggle>
          <Toggle value="emoji" className="min-h-11 flex-1 rounded-[14px] text-[13.5px] font-medium sm:min-h-9">
            {isArabic ? ar("إيموجي") : <T>Emoji</T>}
          </Toggle>
          <Toggle value="monogram" className="min-h-11 flex-1 rounded-[14px] text-[13.5px] font-medium sm:min-h-9">
            {isArabic ? ar("حروف") : <T>Monogram</T>}
          </Toggle>
        </ToggleGroup>

        {mode !== "emoji" ? (
          <div className="rounded-[18px] border border-border/70 bg-[var(--nish-surface)] p-3">
            <div className="mb-2 text-xs font-medium text-muted-foreground">
              {isArabic ? ar("اللون") : <T>Color</T>}
            </div>
            <div
              className="flex flex-wrap gap-1.5"
              role="group"
              aria-label={isArabic ? ar("لون الأيقونة") : gt`Icon color`}
            >
              {PROJECT_ICON_COLORS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-label={m(option.label)}
                  aria-pressed={color === option.value}
                  className={cn(
                    "flex size-9 items-center justify-center rounded-full border-2 border-transparent outline-none transition-[transform,border-color,box-shadow] duration-150 active:scale-95 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:size-7",
                    color === option.value &&
                      "border-foreground/75 bg-background/80 ring-2 ring-foreground/18",
                  )}
                  onClick={() => setColor(option.value)}
                >
                  <span className={cn("size-5 rounded-full sm:size-4", option.swatchClassName)} />
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {mode === "lucide" ? (
          <>
            {/* Native search inputs clear on Escape even during IME composition. */}
            <Input
              type="text"
              role="searchbox"
              dir="auto"
              value={query}
              aria-label={isArabic ? ar("ابحث في الأيقونات") : gt`Search Lucide icons`}
              placeholder={isArabic ? ar("ابحث في جميع الأيقونات…") : gt`Search all Lucide icons`}
              className="rounded-[16px] before:rounded-[inherit] bg-[var(--nish-surface)] [&_[data-slot=input]]:min-h-11 sm:[&_[data-slot=input]]:min-h-9"
              onChange={(event) => setQuery(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (
                  event.key !== "Escape" ||
                  event.nativeEvent.isComposing ||
                  event.keyCode === 229
                )
                  return;
                if (!query && !event.repeat) return;
                event.stopPropagation();
                setQuery("");
              }}
            />
            {/* A fixed height keeps the centered dialog still as results change; the wrapper
                sizes it because ScrollArea's own `size-full` beats a height class. */}
            <div className="h-64">
              <ScrollArea scrollFade>
                {icons.length === 0 ? (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    {isArabic ? ar("لم يتم العثور على أيقونات.") : <T>No icons found.</T>}
                  </p>
                ) : (
                  <div className="grid grid-cols-5 gap-1.5 p-1 sm:grid-cols-8">
                    {icons.map((name) => (
                      <button
                        key={name}
                        type="button"
                        aria-label={iconLabel(name)}
                        aria-pressed={iconName === name}
                        className={cn(
                          "flex aspect-square min-h-11 items-center justify-center rounded-[18px] border border-transparent bg-[var(--nish-surface)]/65 outline-none transition-[background-color,border-color,scale,box-shadow] duration-150 hover:bg-[var(--nish-surface)] active:scale-[0.95] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring forced-colors:aria-pressed:outline-2 forced-colors:aria-pressed:outline-solid forced-colors:aria-pressed:-outline-offset-2 forced-colors:focus-visible:outline-2 forced-colors:focus-visible:outline-dashed forced-colors:focus-visible:-outline-offset-2 forced-colors:aria-pressed:focus-visible:outline-4 forced-colors:aria-pressed:focus-visible:outline-double forced-colors:aria-pressed:focus-visible:-outline-offset-4",
                          iconName === name &&
                            "border-foreground/50 bg-[var(--nish-raised)] ring-2 ring-foreground/20 shadow-xs",
                          selectedColorClassName,
                        )}
                        onClick={() => setIconName(name)}
                      >
                        <PickerIcon name={name} />
                      </button>
                    ))}
                  </div>
                )}
              </ScrollArea>
            </div>
          </>
        ) : mode === "monogram" ? (
          <div className="flex items-center gap-4 rounded-[22px] border border-border/70 bg-[var(--nish-surface)] p-4">
            <ProjectMonogram
              text={validMonogram ? monogram : automatic.monogram}
              color={color}
              className="size-14 shrink-0"
            />
            <div className="flex-1 space-y-2">
              <label htmlFor="project-monogram" className="text-sm font-medium">
                {isArabic ? ar("الحروف") : <T>Letters</T>}
              </label>
              <Input
                id="project-monogram"
                dir="auto"
                value={letters}
                className="rounded-[14px] before:rounded-[inherit] [&_[data-slot=input]]:min-h-11 sm:[&_[data-slot=input]]:min-h-9"
                onChange={(event) => setLetters(event.currentTarget.value)}
                aria-describedby="project-monogram-hint"
                aria-invalid={!validMonogram}
                autoComplete="off"
              />
              <p id="project-monogram-hint" className="text-xs text-muted-foreground">
                {isArabic ? (
                  ar("حرف واحد أو حرفان أو أرقام.")
                ) : (
                  <T>One or two letters or numbers.</T>
                )}
              </p>
            </div>
          </div>
        ) : (
          <>
            <ScrollArea scrollFade className="max-h-64">
              <div className="grid grid-cols-5 gap-1.5 p-1 sm:grid-cols-8">
                {PROJECT_EMOJIS.map((option) => (
                  <button
                    key={option.emoji}
                    type="button"
                    aria-label={m(option.label)}
                    aria-pressed={emoji === option.emoji}
                    className={cn(
                      "flex aspect-square min-h-11 items-center justify-center rounded-[18px] border border-transparent bg-[var(--nish-surface)]/65 text-2xl outline-none transition-[background-color,border-color,scale,box-shadow] duration-150 hover:bg-[var(--nish-surface)] active:scale-[0.95] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:text-xl forced-colors:aria-pressed:outline-2 forced-colors:aria-pressed:outline-solid forced-colors:aria-pressed:-outline-offset-2 forced-colors:focus-visible:outline-2 forced-colors:focus-visible:outline-dashed forced-colors:focus-visible:-outline-offset-2 forced-colors:aria-pressed:focus-visible:outline-4 forced-colors:aria-pressed:focus-visible:outline-double forced-colors:aria-pressed:focus-visible:-outline-offset-4",
                      emoji === option.emoji &&
                        "border-foreground/50 bg-[var(--nish-raised)] ring-2 ring-foreground/20 shadow-xs",
                    )}
                    onClick={() => {
                      setEmoji(option.emoji);
                      setCustomEmoji("");
                    }}
                  >
                    {option.emoji}
                  </button>
                ))}
              </div>
            </ScrollArea>
            <div className="rounded-[18px] border border-border/70 bg-[var(--nish-surface)] p-3">
              <div className="mb-2 text-xs font-medium text-muted-foreground">
                {isArabic ? ar("أو الصق أي إيموجي") : <T>Or paste any emoji</T>}
              </div>
              <Input
                value={customEmoji}
                dir="auto"
                aria-label={isArabic ? ar("إيموجي مخصّص") : gt`Custom emoji`}
                placeholder={isArabic ? ar("الصق إيموجي هنا…") : gt`Paste an emoji`}
                aria-invalid={invalidCustomEmoji}
                className="rounded-[14px] before:rounded-[inherit] [&_[data-slot=input]]:min-h-11 sm:[&_[data-slot=input]]:min-h-9"
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  setCustomEmoji(value);
                  const nextEmoji = firstEmoji(value);
                  if (nextEmoji) setEmoji(nextEmoji);
                }}
              />
            </div>
          </>
        )}
      </DialogPanel>
      <DialogFooter className="border-border/70 bg-[var(--nish-surface)]/55">
        <Button
          variant="outline"
          className="min-h-11 rounded-full px-5 sm:min-h-9"
          onClick={onClose}
        >
          {isArabic ? ar("إلغاء") : <T>Cancel</T>}
        </Button>
        <Button
          className="min-h-11 rounded-full px-5 sm:min-h-9"
          onClick={save}
          disabled={!canSave}
        >
          {isArabic ? ar("حفظ الأيقونة") : <T>Save icon</T>}
        </Button>
      </DialogFooter>
    </>
  );
}
