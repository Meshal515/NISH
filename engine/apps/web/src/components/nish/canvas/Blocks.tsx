import { useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Heading2,
  List,
  ListChecks,
  Paperclip,
  Plus,
  Quote,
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
import { enterAt, moveBlock, splitBlocks } from "./blocks.logic";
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
}: {
  text: string;
  files: CanvasRestore["files"];
  environmentId: EnvironmentId;
  reading: boolean;
  update: (value: string) => void;
  blur: () => void;
  attach: (file: File) => Promise<string | undefined>;
}) {
  const [blocks, set] = useState(() => splitBlocks(text).map((value) => ({ value, id: uid() })));
  const [active, focus] = useState(0);
  // Live preview: every block reads as formatted text except the one being written.
  const [editing, edit] = useState<string | null>(null);
  const [menu, toggle] = useState(false);
  const [busy, wait] = useState(false);
  const [picker, showPicker] = useState(false);
  const [failed, retry] = useState<File[]>([]);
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
            <ChatMarkdown
              key={block.id}
              text={block.value}
              cwd={undefined}
              environmentId={environmentId}
            />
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
            >
              <ChatMarkdown
                text={block.value}
                cwd={undefined}
                environmentId={environmentId}
                onTaskListChange={({ markerOffset, checked }) =>
                  change(setMarkdownTaskChecked(block.value, markerOffset, checked))
                }
              />
            </div>
          );
        return (
          <textarea
            key={block.id}
            dir="auto"
            rows={1}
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
            onChange={(e) => change(e.target.value)}
            onBlur={() => {
              edit((current) => (current === block.id ? null : current));
              blur();
            }}
            onKeyDown={(e) => {
              const el = e.currentTarget;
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
        );
      })}
    </div>
  );
}
