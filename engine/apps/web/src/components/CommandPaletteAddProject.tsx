import {
  type AddProjectRemoteSource,
  type NewProjectPublishTarget,
} from "@t3tools/client-runtime/operations/projects";
import { sourceControlClients } from "@t3tools/client-runtime/source-control-clients";
import type { SourceControlProviderKind } from "@t3tools/contracts";
import { FolderGit2Icon, LinkIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { T, useGT } from "gt-react";

import { cn } from "~/lib/utils";
import { sourceControlIcon } from "~/sourceControlPresentation";
import { ITEM_ICON_CLASS } from "./CommandPalette.logic";
import { isArabic, nishDir } from "./nish/text";
import { Button } from "./ui/button";
import { Kbd, KbdGroup } from "./ui/kbd";
import { PickerRowContent } from "./ui/picker-row-content";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "./ui/select";
import { SharedTooltipTrigger } from "./ui/shared-tooltip";

const ar = (copy: string) => copy;

export function remoteProjectSourceIcon(
  source: AddProjectRemoteSource,
  className: string,
): ReactNode {
  if (source === "url") return <LinkIcon className={className} />;
  const Icon = sourceControlIcon(sourceControlClients.get(source));
  return <Icon className={className} />;
}

export function sourceControlHostIcon(
  definition: NewProjectPublishTarget["definition"],
  className: string,
): ReactNode {
  const Icon = sourceControlIcon(definition);
  return <Icon className={className} />;
}

/** The input's trailing submit button for the add-project, clone, and new-project flows. */
export function CommandPaletteSubmitButton(props: {
  readonly id: string;
  readonly label: ReactNode;
  readonly shortcutLabel: string;
  readonly ariaLabel: string;
  readonly tooltip: ReactNode;
  readonly disabled: boolean;
  readonly onSubmit: () => void;
}) {
  return (
    <SharedTooltipTrigger
      render={
        <Button
          id={props.id}
          variant="default"
          size="xs"
          className="absolute inset-e-2.5 top-1/2 min-h-8 -translate-y-1/2 rounded-full px-3 shadow-none transition-[scale,opacity] active:scale-[0.97] sm:min-h-7 [&_[data-slot=kbd]]:bg-background/18 [&_[data-slot=kbd]]:text-current"
          aria-label={props.ariaLabel}
          disabled={props.disabled}
          onMouseDown={(event) => {
            event.preventDefault();
          }}
          onClick={props.onSubmit}
        />
      }
      label={props.tooltip}
    >
      <span>{props.label}</span>
      <KbdGroup className="pointer-events-none -me-0.5 opacity-75 max-sm:hidden">
        <Kbd>{props.shortcutLabel}</Kbd>
      </KbdGroup>
    </SharedTooltipTrigger>
  );
}

/**
 * Picks which host a new project publishes to. The row it sits in toggles on click, so the
 * picker keeps its clicks to itself. The row also cancels pointerdown to keep focus in the
 * input, which drops the mousedown Select opens on, so the picker opens on click instead.
 */
export function NewProjectPublishHostPicker(props: {
  readonly disabled: boolean;
  readonly targets: ReadonlyArray<NewProjectPublishTarget>;
  readonly value: SourceControlProviderKind;
  readonly onValueChange: (kind: SourceControlProviderKind) => void;
}) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  return (
    <span
      className="flex"
      onClick={(event) => {
        event.stopPropagation();
        // React bubbles the popup's clicks here through its portal; only the
        // trigger opens the picker.
        if (!event.currentTarget.contains(event.target as Node)) return;
        if (!props.disabled) setOpen(true);
      }}
    >
      <Select
        disabled={props.disabled}
        open={open}
        onOpenChange={setOpen}
        value={props.value}
        onValueChange={(kind) => {
          if (kind !== null) props.onValueChange(kind);
        }}
      >
        <SelectTrigger
          size="xs"
          variant="ghost"
          className="min-h-8 rounded-full border border-border/70 bg-[var(--nish-surface)] px-2.5 sm:min-h-7"
          aria-label={
            isArabic ? ar("منصة استضافة المستودع الجديد") : gt`Host for the new repository`
          }
        >
          <SelectValue>
            {(kind: SourceControlProviderKind) => sourceControlClients.get(kind).label}
          </SelectValue>
        </SelectTrigger>
        <SelectPopup dir={nishDir} align="end" alignItemWithTrigger={false} className="rounded-[18px]">
          {props.targets.map((target) => (
            <SelectItem
              key={target.definition.kind}
              hideIndicator
              value={target.definition.kind}
              className="min-h-10 rounded-xl"
            >
              <span className="inline-flex items-center gap-2">
                {sourceControlHostIcon(target.definition, "size-4")}
                {target.definition.label}
              </span>
            </SelectItem>
          ))}
        </SelectPopup>
      </Select>
    </span>
  );
}

export function NewProjectSummary(props: {
  readonly name: string;
  readonly pathPreview: string;
  readonly projectsRoot: string | null;
  readonly environmentLabel: string | null;
}) {
  const gt = useGT();
  const environment = props.environmentLabel;
  return (
    <div dir={nishDir} className="px-3 pt-2.5 pb-1">
      <div className="flex min-h-12 items-center rounded-[22px] border border-border/75 bg-[var(--nish-surface)] px-3.5 py-2.5">
        <PickerRowContent
          variant="palette"
          icon={
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-background/75 text-foreground ring-1 ring-inset ring-border/60">
              <FolderGit2Icon className={cn(ITEM_ICON_CLASS, "size-4.5")} />
            </span>
          }
          title={
            <span className="truncate font-medium">
              {props.name.length > 0 ? (
                <bdi>{props.name}</bdi>
              ) : isArabic ? (
                ar("مشروع جديد")
              ) : (
                gt`New project`
              )}
            </span>
          }
          description={
            <span className="truncate text-xs text-muted-foreground/85">
              {isArabic ? (
                props.name.length > 0 ? (
                  environment === null ? (
                    <>
                      {ar("سيُنشأ في ")}
                      <bdi dir="ltr" className="font-mono">
                        {props.pathPreview}
                      </bdi>
                    </>
                  ) : (
                    <>
                      {ar("سيُنشأ في ")}
                      <bdi dir="ltr" className="font-mono">
                        {props.pathPreview}
                      </bdi>
                      {ar(" على ")}
                      <bdi>{environment}</bdi>
                    </>
                  )
                ) : environment === null ? (
                  <>
                    {ar("يُحفظ داخل ")}
                    <bdi dir="ltr" className="font-mono">
                      {String(props.projectsRoot)}
                    </bdi>
                  </>
                ) : (
                  <>
                    {ar("يُحفظ داخل ")}
                    <bdi dir="ltr" className="font-mono">
                      {String(props.projectsRoot)}
                    </bdi>
                    {ar(" على ")}
                    <bdi>{environment}</bdi>
                  </>
                )
              ) : props.name.length > 0 ? (
                environment === null ? (
                  gt`Creates ${{ path: props.pathPreview }}`
                ) : (
                  gt`Creates ${{ path: props.pathPreview }} on ${{ environment }}`
                )
              ) : environment === null ? (
                gt`Goes in ${{ root: String(props.projectsRoot) }}`
              ) : (
                gt`Goes in ${{ root: String(props.projectsRoot) }} on ${{ environment }}`
              )}
            </span>
          }
        />
      </div>
    </div>
  );
}

export function RemoteRepositorySummary(props: {
  readonly source: AddProjectRemoteSource;
  readonly title: string;
  readonly description: string;
}) {
  return (
    <div dir={nishDir} className="shrink-0 px-3 pt-2.5 pb-1">
      <div className="px-1 pb-1.5 text-xs font-medium text-muted-foreground">
        {isArabic ? ar("المستودع") : <T>Repository</T>}
      </div>
      <div className="flex min-h-12 items-center rounded-[22px] border border-border/75 bg-[var(--nish-surface)] px-3.5 py-2.5">
        <PickerRowContent
          variant="palette"
          icon={
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-background/75 text-foreground ring-1 ring-inset ring-border/60">
              {remoteProjectSourceIcon(props.source, cn(ITEM_ICON_CLASS, "size-4.5"))}
            </span>
          }
          title={
            <span dir="auto" className="truncate font-medium">
              <bdi>{props.title}</bdi>
            </span>
          }
          description={
            <span
              dir="ltr"
              className="truncate font-mono text-xs text-muted-foreground/85 rtl:text-right"
            >
              {props.description}
            </span>
          }
        />
      </div>
    </div>
  );
}
