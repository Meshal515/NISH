import { usageText } from "./usageText";

// Keep both figures visible, with the percentage represented by the ring first.
export function AccountQuota({
  remaining,
  showUsed,
}: {
  readonly remaining: number;
  readonly showUsed: boolean;
}) {
  return (
    <span className="flex shrink-0 flex-col items-end gap-1 tabular-nums">
      {[showUsed, !showUsed].map((used, i) => (
        <span
          key={String(used)}
          className={
            i === 0 ? "text-xs font-semibold text-foreground" : "text-2xs text-muted-foreground"
          }
        >
          <bdi dir="ltr">{used ? 100 - remaining : remaining}%</bdi>{" "}
          {used ? usageText.used : usageText.left}
        </span>
      ))}
    </span>
  );
}
