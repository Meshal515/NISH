import { type MouseEvent, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Circle,
  Heading2,
  List,
  ListChecks,
  Paperclip,
  Plus,
  Quote,
  Square,
  Code2,
  Link2,
  Trash2,
  Type,
} from "lucide-react";
import type { CanvasRestore, EnvironmentId } from "@t3tools/contracts";
import { setMarkdownTaskChecked } from "@t3tools/shared/markdownTaskEdits";
import ChatMarkdown from "../../ChatMarkdown";
import { MediaPicker } from "./MediaPicker";
import { AssetCard } from "./Assets";
import { tr, uid } from "./client";
import {
  enterAt,
  linkPages,
  moveBlock,
  pageQueryAt,
  scopedPageIdFromHref,
  sourceTaskOffset,
  splitBlocks,
  wikiPageContext,
  wikiPageLink,
  type LinkablePage,
} from "./blocks.logic";
const formats = [
  [Type, tr("فقرة", "Paragraph"), ""],
  [Heading2, tr("عنوان", "Heading"), "## "],
  [List, tr("قائمة", "List"), "- "],
  [ListChecks, tr("قائمة مهام", "Checklist"), "- [ ] "],
  [Link2, tr("رابط", "Link"), "[](https://)"],
  [Quote, tr("اقتباس", "Quote"), "> "],
  [Code2, tr("كود", "Code block"), "~~~\n\n~~~"],
] as const;
type Block = { id: string; value: string };
const icon =
  "grid size-10 shrink-0 place-items-center rounded-xl hover:bg-muted disabled:opacity-30";
export function Blocks({
  text,
  files,
  environmentId,
  reading,
  update,
  blur,
  attach,
  pages = [],
  openPage,
}: {
  text: string;
  files: CanvasRestore["files"];
  environmentId: EnvironmentId;
  reading: boolean;
  update: (value: string) => void;
  blur: () => void;
  attach: (file: File) => Promise<string | undefined>;
  /** The vault's pages, for `[[links]]`. */
  pages?: readonly LinkablePage[] | undefined;
  openPage?: (projectId: string) => void;
}) {
  const [blocks, set] = useState(() => splitBlocks(text).map((value) => ({ value, id: uid() })));
  const [active, focus] = useState(0);
  // Live preview: every block reads as formatted text except the one being written.
  const [editing, edit] = useState<string | null>(null);
  const [menu, toggle] = useState(false);
  const [busy, wait] = useState(false);
  const [picker, showPicker] = useState(false);
  const [failed, retry] = useState<File[]>([]);
  const [suggest, propose] = useState<{
    id: string;
    start: number;
    end: number;
    query: string;
    pick: number;
  } | null>(null);
  const linkable = pages.filter((p) => p.pageKind === "note" || p.pageKind === "blueprint");
  const options = suggest
    ? linkable
        .filter((p) =>
          p.title.toLocaleLowerCase().includes(suggest.query.trim().toLocaleLowerCase()),
        )
        .slice(0, 6)
    : [];
  function look(id: string, value: string, caret: number) {
    const found = linkable.length ? pageQueryAt(value, caret) : null;
    propose((was) =>
      found
        ? {
            id,
            start: found.start,
            end: caret,
            query: found.query,
            pick: was?.id === id && was.query === found.query ? was.pick : 0,
          }
        : null,
    );
  }
  // A link inside formatted text opens its page instead of leaving the app.
  function follow(e: MouseEvent) {
    const link = (e.target as Element).closest('a[href^="#nish-page="]');
    if (!link || !openPage) return;
    e.preventDefault();
    e.stopPropagation();
    const target = scopedPageIdFromHref(link.getAttribute("href") ?? "", pages);
    if (target !== undefined) openPage(target);
  }
  const pending = useRef<{ id: string; caret: number | "end" }>({ id: "", caret: "end" });
  const latest = useRef(blocks);
  function commit(next: Block[]) {
    latest.current = next;
    set(next);
    update(next.map((b) => b.value).join("\n\n"));
  }
  function add(value: string) {
    const id = uid();
    const rows = latest.current;
    const index = Math.min(active + (!rows[active]?.value ? 0 : 1), rows.length);
    const next = rows.toSpliced(index, rows[index]?.value === "" ? 1 : 0, { id, value });
    pending.current = {
      id,
      caret: value === "[](https://)" ? 1 : value === "~~~\n\n~~~" ? 4 : "end",
    };
    edit(id);
    focus(index);
    commit(next);
    toggle(false);
  }
  function open(index: number, caret: number | "end") {
    const block = latest.current[index];
    if (!block) return;
    pending.current = { id: block.id, caret };
    edit(block.id);
    focus(index);
  }
  async function upload(batch: File[]) {
    wait(true);
    const added: Block[] = [],
      missed: File[] = [];
    for (const file of batch) {
      const ref = await attach(file).catch(() => undefined);
      if (ref)
        added.push({
          id: uid(),
          value: "![" + file.name.replace(/[\]\n]/g, "") + "](nish-attachment:" + ref + ")",
        });
      else missed.push(file);
    }
    if (added.length) {
      const rows = latest.current;
      const index = Math.min(active + (!rows[active]?.value ? 0 : 1), rows.length);
      commit(rows.toSpliced(index, rows[index]?.value === "" ? 1 : 0, ...added));
      focus(index + added.length - 1);
      toggle(false);
    }
    retry(missed);
    wait(false);
  }
  return (
    <div
      data-nish-note=""
      className="flex flex-1 flex-col gap-3"
      onPaste={(e) => {
        const f = e.clipboardData.files[0];
        if (f && !busy && !reading) {
          e.preventDefault();
          void upload(Array.from(e.clipboardData.files));
        }
      }}
    >
      {!reading && (
        <div className="sticky top-0 z-10 flex flex-wrap items-center border-b border-border bg-background py-1">
          <button
            type="button"
            className="me-auto flex h-10 items-center gap-1 text-sm"
            aria-expanded={menu}
            onClick={() => toggle(!menu)}
          >
            <Plus size={16} />
            {tr("بلوك", "Block")}
            <ChevronDown size={14} />
          </button>
          <button
            type="button"
            className={icon}
            disabled={busy}
            aria-label={tr("صورة أو ملف", "Image or file")}
            onClick={() => showPicker(true)}
          >
            <Paperclip size={17} />
          </button>
          {picker && (
            <MediaPicker
              environmentId={environmentId}
              close={() => showPicker(false)}
              add={(files) => {
                showPicker(false);
                void upload(files);
              }}
            />
          )}
          {failed.length > 0 && (
            <button type="button" disabled={busy} onClick={() => void upload(failed)}>
              {tr("إعادة المحاولة", "Retry")} · {failed.length}
            </button>
          )}
          {([-1, 1] as const).map((d) => (
            <button
              type="button"
              key={d}
              className={icon}
              aria-label={d === 1 ? tr("لأسفل", "Move down") : tr("لأعلى", "Move up")}
              disabled={!blocks[active + d]}
              onClick={() => {
                commit(moveBlock(blocks, active, d));
                focus(active + d);
              }}
            >
              {d === 1 ? <ArrowDown size={17} /> : <ArrowUp size={17} />}
            </button>
          ))}
          <button
            type="button"
            className={icon}
            aria-label={tr("حذف البلوك", "Remove block")}
            disabled={blocks.length === 1}
            onClick={() => {
              commit(blocks.toSpliced(active, 1));
              focus(Math.max(0, active - 1));
            }}
          >
            <Trash2 size={16} />
          </button>
          {menu && (
            <div className="grid w-full grid-cols-2 gap-1 py-2">
              {formats.map(([Icon, label, prefix]) => (
                <button
                  key={label}
                  type="button"
                  className="flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm hover:bg-muted"
                  onClick={() => add(prefix)}
                >
                  <Icon size={16} />
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {blocks.map((block, index) => {
        const asset = /^!\[([^\n]*)\]\(nish-attachment:([a-zA-Z0-9_-]+)\)(?:\n([\s\S]*))?$/.exec(
          block.value,
        );
        const file = files?.find((f) => f.refId === asset?.[2]);
        const change = (value: string) => commit(blocks.with(index, { ...block, value }));
        if (file && asset)
          return (
            <div
              key={block.id}
              className="flex min-h-36 flex-col rounded-xl border border-border px-4 py-2"
              onFocus={() => focus(index)}
            >
              <AssetCard
                key={String(reading)}
                file={file.attachment}
                environmentId={environmentId}
                title={asset[1]}
                comment={asset[3] ?? ""}
                update={(v, t) =>
                  change(
                    "![" +
                      (t ?? asset[1]) +
                      "](nish-attachment:" +
                      file.refId +
                      ")" +
                      (v ? "\n" + v : ""),
                  )
                }
                locked={reading}
              />
            </div>
          );
        if (reading)
          return (
            <div key={block.id} onClickCapture={follow}>
              <ChatMarkdown
                text={linkPages(block.value, pages)}
                cwd={undefined}
                environmentId={environmentId}
              />
            </div>
          );
        if (editing !== block.id && block.value.trim())
          return (
            // Tapping a block writes in it; its links and check boxes still answer on their own.
            <div
              key={block.id}
              tabIndex={0}
              data-nish-live-block=""
              aria-label={tr("تحرير", "Edit") + " · " + (index + 1)}
              className="min-h-11 cursor-text rounded-sm border-s-2 border-transparent px-3 py-2 text-base leading-7 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-foreground/30"
              onFocus={(e) => {
                if (e.target === e.currentTarget) open(index, "end");
              }}
              onClickCapture={follow}
            >
              <ChatMarkdown
                text={linkPages(block.value, pages)}
                cwd={undefined}
                environmentId={environmentId}
                onTaskListChange={({ markerOffset, checked }) => {
                  const shown = linkPages(block.value, pages);
                  const at = sourceTaskOffset(block.value, shown, markerOffset);
                  if (at !== null) change(setMarkdownTaskChecked(block.value, at, checked));
                }}
              />
            </div>
          );
        const listing = suggest?.id === block.id && editing === block.id && options.length > 0;
        const listId = "nish-pages-" + block.id;
        const choose = (page: LinkablePage) => {
          if (!suggest) return;
          const rest = block.value.slice(suggest.end).replace(/^\]\]/, "");
          const reference = wikiPageLink(page);
          const value = block.value.slice(0, suggest.start) + reference + rest;
          pending.current = { id: block.id, caret: suggest.start + reference.length };
          propose(null);
          change(value);
        };
        return (
          <div key={block.id} className="relative">
            <textarea
              dir="auto"
              rows={1}
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={listing}
              aria-controls={listing ? listId : undefined}
              aria-activedescendant={listing ? listId + "-" + (suggest?.pick ?? 0) : undefined}
              aria-label={
                index ? tr("بلوك", "Block") + " " + (index + 1) : tr("نص الملاحظة", "Note body")
              }
              ref={(el) => {
                if (el && pending.current.id === block.id) {
                  const { caret } = pending.current;
                  pending.current = { id: "", caret: "end" };
                  el.focus();
                  const point = caret === "end" ? block.value.length : caret;
                  el.setSelectionRange(point, point);
                }
              }}
              className={
                "min-h-11 w-full resize-none border-s-2 bg-transparent px-3 py-2 leading-7 outline-none [field-sizing:content] " +
                (index === active ? "border-foreground/30 " : "border-transparent ") +
                (/^#{1,3} /.test(block.value) ? "text-xl font-semibold" : "text-base")
              }
              placeholder={blocks.length === 1 ? tr("ابدأ الكتابة…", "Start writing…") : undefined}
              value={block.value}
              onFocus={() => {
                focus(index);
                edit(block.id);
              }}
              onChange={(e) => {
                change(e.target.value);
                look(block.id, e.target.value, e.target.selectionStart);
              }}
              onSelect={(e) => {
                const el = e.currentTarget;
                if (el.selectionStart === el.selectionEnd)
                  look(block.id, el.value, el.selectionStart);
                else propose(null);
              }}
              onBlur={() => {
                edit((current) => (current === block.id ? null : current));
                propose(null);
                blur();
              }}
              onKeyDown={(e) => {
                const el = e.currentTarget;
                if (listing && suggest) {
                  const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
                  if (step) {
                    e.preventDefault();
                    const pick = (suggest.pick + step + options.length) % options.length;
                    propose({ ...suggest, pick });
                    return;
                  }
                  const page = options[suggest.pick];
                  if ((e.key === "Enter" || e.key === "Tab") && page) {
                    e.preventDefault();
                    choose(page);
                    return;
                  }
                  if (e.key === "Escape") {
                    e.preventDefault();
                    propose(null);
                    return;
                  }
                }
                const at = el.selectionStart;
                const collapsed = at === el.selectionEnd;
                const rows = latest.current;
                const prev = rows[index - 1];
                const textBlock = (b: Block | undefined) =>
                  b !== undefined && !b.value.startsWith("![");
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  add("");
                  return;
                }
                if (e.nativeEvent.isComposing || !collapsed) return;
                if (e.key === "Enter" && !e.shiftKey && !e.altKey) {
                  const step = enterAt(block.value, at);
                  if (!step) return;
                  e.preventDefault();
                  if (step.kind === "insert") {
                    pending.current = { id: block.id, caret: step.caret };
                    commit(rows.with(index, { ...block, value: step.value }));
                    return;
                  }
                  const id = uid();
                  commit(
                    rows.toSpliced(
                      index,
                      1,
                      { ...block, value: step.before },
                      { id, value: step.after },
                    ),
                  );
                  pending.current = { id, caret: 0 };
                  edit(id);
                  focus(index + 1);
                } else if (
                  e.key === "Backspace" &&
                  at === 0 &&
                  index > 0 &&
                  textBlock(prev) &&
                  prev
                ) {
                  e.preventDefault();
                  const joined = block.value ? prev.value + "\n" + block.value : prev.value;
                  commit(rows.toSpliced(index - 1, 2, { ...prev, value: joined }));
                  pending.current = { id: prev.id, caret: prev.value.length };
                  edit(prev.id);
                  focus(index - 1);
                } else if (e.key === "ArrowUp" && at === 0 && textBlock(prev)) {
                  e.preventDefault();
                  open(index - 1, "end");
                } else if (
                  e.key === "ArrowDown" &&
                  at === block.value.length &&
                  textBlock(rows[index + 1])
                ) {
                  e.preventDefault();
                  open(index + 1, 0);
                }
              }}
            />
            {listing ? (
              <div
                id={listId}
                role="listbox"
                aria-label={tr("الصفحات", "Pages")}
                data-nish-page-links=""
                className="absolute inset-x-3 top-full z-20 mt-1 flex flex-col rounded-xl p-1"
              >
                {options.map((page, i) => {
                  const context = wikiPageContext(page, pages);
                  return (
                    <div
                      key={page.projectId}
                      id={listId + "-" + i}
                      role="option"
                      aria-selected={i === suggest?.pick}
                      className="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-sm"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        choose(page);
                      }}
                    >
                      {page.pageKind === "note" ? (
                        <Circle size={15} strokeWidth={1.8} className="shrink-0" />
                      ) : (
                        <Square size={15} strokeWidth={1.8} className="shrink-0" />
                      )}
                      <span className="min-w-0 flex-1 truncate">
                        <bdi>{page.title}</bdi>
                        {context && (
                          <bdi className="block truncate text-xs text-muted-foreground">
                            {context}
                          </bdi>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
