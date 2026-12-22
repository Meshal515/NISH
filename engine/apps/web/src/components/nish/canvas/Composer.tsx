/* oxlint-disable shadcn/no-unknown-classes -- Scoped styles live in canvas.css. */
import type { AgentRecord, CanvasRestore } from "@t3tools/contracts";
import { ArrowUp, ChevronDown } from "lucide-react";
import { useState } from "react";

import { useMediaQuery } from "../../../hooks/useMediaQuery";
import { tr } from "./client";
import { Pick } from "../Pick";

/** What was being written on each board, kept while the app is open. */
const drafts = new Map<string, string>();

/** One line to the team, from the board itself: to the selected member, or to the lead. */
export function Composer({
  record,
  selected,
  talk,
  notify,
}: {
  record: CanvasRestore;
  selected: AgentRecord | undefined;
  talk: (agent: AgentRecord, text: string) => Promise<boolean>;
  notify: (text: string) => void;
}) {
  const { projectId, coordinatorId } = record.project;
  const [text, setText] = useState(() => drafts.get(projectId) ?? "");
  const [picked, pick] = useState("");
  const [busy, setBusy] = useState(false);
  const phone = useMediaQuery({ pointer: "coarse" });
  const members = record.agents.filter((a) => a.state !== "Archived");
  const target =
    selected ??
    members.find((a) => a.agentId === picked) ??
    members.find((a) => a.agentId === coordinatorId) ??
    members[0];
  if (!target) return null;
  const write = (value: string) => {
    drafts.set(projectId, value);
    setText(value);
  };
  const send = async () => {
    const message = text.trim();
    if (!message || busy) return;
    setBusy(true);
    const sent = await talk(target, message);
    setBusy(false);
    if (sent) write("");
    notify(
      sent
        ? tr("وصلت رسالتك إلى ", "Sent to ") + target.name
        : tr("لم تُرسل الرسالة. أعد المحاولة.", "Not sent. Try again."),
    );
  };
  return (
    <form
      className="nc-composer"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <label className="nc-to">
        <bdi>{target.name}</bdi>
        {members.length > 1 && (
          <>
            <ChevronDown size={14} aria-hidden />
            <Pick
              aria-label={tr("إلى من؟", "Who to?")}
              value={target.agentId}
              disabled={!!selected}
              onChange={(e) => pick(e.target.value)}
            >
              {members.map((a) => (
                <option key={a.agentId} value={a.agentId}>
                  {a.name}
                </option>
              ))}
            </Pick>
          </>
        )}
      </label>
      <textarea
        rows={1}
        dir="auto"
        value={text}
        maxLength={12000}
        aria-label={tr("رسالة إلى الفريق", "Message the team")}
        placeholder={tr("اكتب لفريقك…", "Write to your team…")}
        onChange={(e) => write(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !phone && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void send();
          }
        }}
      />
      <button
        type="submit"
        className="nc-send"
        aria-label={tr("إرسال", "Send")}
        disabled={busy || !text.trim()}
      >
        <ArrowUp size={20} />
      </button>
    </form>
  );
}
