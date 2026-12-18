import { useGT } from "gt-react";
import { CircleArrowUpIcon } from "lucide-react";
import { useSyncExternalStore } from "react";

import { SidebarGroup, SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "../ui/sidebar";

/** What NISH's Android app offers this screen; absent in a plain browser. */
interface NishNative {
  updateVersion?(): string;
  update?(): void;
}

const native = () => (window as unknown as { NishNative?: NishNative }).NishNative;

function subscribe(onChange: () => void) {
  window.addEventListener("nish-update", onChange);
  return () => window.removeEventListener("nish-update", onChange);
}

/** The newer NISH version waiting to be installed, or "". */
export function useNishUpdate(): string {
  return useSyncExternalStore(
    subscribe,
    () => native()?.updateVersion?.() ?? "",
    () => "",
  );
}

/** Opens the Android app's update sheet. Does nothing in a plain browser. */
export function startNishUpdate() {
  native()?.update?.();
}

export function NishUpdateMark() {
  return (
    <span
      aria-hidden
      className="flex size-4 items-center justify-center rounded-full bg-primary font-bold text-[11px] text-primary-foreground leading-none"
    >
      !
    </span>
  );
}

/** "Update" in Settings: marked when a newer NISH is out; a tap shows it. */
export function NishUpdateSettingsItem() {
  const gt = useGT();
  const version = useNishUpdate();
  if (!native()?.update) return null;
  return (
    <SidebarGroup>
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton onClick={() => native()?.update?.()}>
            <CircleArrowUpIcon />
            <span className="flex-1 truncate">{gt`Update`}</span>
            {version ? <NishUpdateMark /> : null}
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    </SidebarGroup>
  );
}
