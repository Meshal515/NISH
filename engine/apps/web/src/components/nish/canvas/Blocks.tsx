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
import ChatMarkdown from "../../ChatMarkdown";
import { MediaPicker } from "./MediaPicker";
import { AssetCard } from "./Assets";
import { tr, uid } from "./client";
import { moveBlock, splitBlocks } from "./blocks.logic";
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
  const [menu, toggle] = useState(false);
  const [busy, wait] = useState(false);
  const [picker, showPicker] = useState(false);
  const [failed, retry] = useState<File[]>([]);
  const pending = useRef("");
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
    pending.current = id;
    focus(index);
    commit(next);
    toggle(false);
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
        return reading ? (
          <ChatMarkdown
            key={block.id}
            text={block.value}
            cwd={undefined}
            environmentId={environmentId}
          />
        ) : (
          <textarea
            key={block.id}
            dir="auto"
            rows={1}
            aria-label={
              index ? tr("بلوك", "Block") + " " + (index + 1) : tr("نص الملاحظة", "Note body")
            }
            ref={(el) => {
              if (el && pending.current === block.id) {
                pending.current = "";
                el.focus();
                const point =
                  block.value === "[](https://)"
                    ? 1
                    : block.value === "~~~\n\n~~~"
                      ? 4
                      : block.value.length;
                el.setSelectionRange(point, point);
              }
            }}
            className={
              "min-h-11 w-full resize-none border-s-2 bg-transparent px-3 py-2 leading-7 outline-none [field-sizing:content] " +
              (index === active ? "border-foreground/30 " : "border-transparent ") +
              (/^#{1,3} /.test(block.value) ? "text-xl font-semibold" : "text-base")
            }
            placeholder={tr("ابدأ الكتابة…", "Start writing…")}
            value={block.value}
            onFocus={() => focus(index)}
            onChange={(e) => change(e.target.value)}
            onBlur={blur}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                add("");
              }
            }}
          />
        );
      })}
    </div>
  );
}
