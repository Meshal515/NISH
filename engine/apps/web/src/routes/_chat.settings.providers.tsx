import { createFileRoute } from "@tanstack/react-router";
import { EnvironmentId, ProviderInstanceId } from "@t3tools/contracts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { useGT } from "gt-react";
import { useState } from "react";

import { NishMore } from "../components/nish/Page";
import { NishSetupPage } from "../components/nish/SetupPage";
import { isArabic } from "../components/nish/text";
import { ProviderSettingsPanel } from "../components/settings/ProviderSettingsPanel";
import { useSettingsScope } from "../components/settings/SettingsScopeContext";

const decodeEnvironmentId = Schema.decodeUnknownOption(EnvironmentId);
const decodeProviderInstanceId = Schema.decodeUnknownOption(ProviderInstanceId);

function SettingsProvidersRoute() {
  const target = Route.useSearch();
  const { environment, scope } = useSettingsScope();
  const gt = useGT();
  const [byHand, setByHand] = useState(0);
  if (!environment) {
    return (
      <p className="p-8 text-sm text-muted-foreground">
        {scope.kind === "environment"
          ? gt`Reconnect ${{ label: scope.label }} to set up its providers.`
          : gt`Connect an environment to set up its providers.`}
      </p>
    );
  }
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <div className="mx-auto w-full max-w-3xl px-5 pt-4 sm:px-8 sm:pt-6">
        <NishSetupPage
          embedded
          environmentId={environment.environmentId}
          openInstanceId={target.instanceId}
          onDone={() => undefined}
          onAddByHand={() => setByHand((count) => count + 1)}
        />
      </div>
      {/* Every setting of every provider, as the engine offers it. A link to one opens it. */}
      <div className="mx-auto mt-6 w-full max-w-5xl px-3 pb-10 sm:px-6" ref={byHand > 0 ? reveal : undefined}>
        <NishMore
          key={byHand}
          label={isArabic ? "المزيد: كل إعدادات المزودين" : "More: every provider setting"}
          defaultOpen={byHand > 0 || target.instanceId !== undefined}
        >
          <ProviderSettingsPanel
            environmentId={environment.environmentId}
            {...(target.instanceId ? { instanceId: target.instanceId } : {})}
            projectIds={
              scope.kind === "project" || scope.kind === "checkout"
                ? scope.members
                    .filter((member) => member.environmentId === environment.environmentId)
                    .map((member) => member.id)
                : []
            }
            scoped
          />
        </NishMore>
      </div>
    </div>
  );
}

const reveal = (node: HTMLDivElement | null) => node?.scrollIntoView({ block: "start" });

export const Route = createFileRoute("/_chat/settings/providers")({
  validateSearch: (
    raw: Record<string, unknown>,
  ): { environmentId?: EnvironmentId; instanceId?: ProviderInstanceId | undefined } => {
    const environmentId = Option.getOrUndefined(decodeEnvironmentId(raw.environmentId));
    return {
      ...(environmentId ? { environmentId } : {}),
      // An explicit undefined stops an invalid raw id from surviving the router's search merge.
      instanceId: Option.getOrUndefined(decodeProviderInstanceId(raw.instanceId)),
    };
  },
  component: SettingsProvidersRoute,
});
