import type { EnvironmentId, McpServerConfig } from "@t3tools/contracts";
import { useState } from "react";

import { formatEnvironmentQueryError } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { useMessages } from "gt-react";
import { SettingsSection } from "../settings/settingsLayout";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { toastManager } from "../ui/toast";
import { ServiceLogo } from "./ServiceLogo";
import { nishText } from "./text";

/** Services with their own hosted MCP server. `token`: they only take a pasted access token. */
const SERVICES: ReadonlyArray<{
  id: string;
  site: string;
  label: string;
  url: string;
  token?: true;
}> = [
  { id: "notion", site: "www.notion.com", label: "Notion", url: "https://mcp.notion.com/mcp" },
  { id: "linear", site: "linear.app", label: "Linear", url: "https://mcp.linear.app/mcp" },
  { id: "sentry", site: "sentry.io", label: "Sentry", url: "https://mcp.sentry.dev/mcp" },
  { id: "supabase", site: "supabase.com", label: "Supabase", url: "https://mcp.supabase.com/mcp" },
  { id: "atlassian", site: "www.atlassian.com", label: "Atlassian", url: "https://mcp.atlassian.com/v2/mcp" },
  { id: "github", site: "github.com", label: "GitHub", url: "https://api.githubcopilot.com/mcp/", token: true },
];

/** One tap: add the service, turn the gateway on if it's off, and let its row start the sign-in. */
export function McpQuickConnect({
  environmentId,
  configs,
  gatewayOn,
  disabled,
  onAdded,
}: {
  readonly environmentId: EnvironmentId;
  readonly configs: Readonly<Record<string, McpServerConfig>>;
  readonly gatewayOn: boolean;
  readonly disabled: boolean;
  readonly onAdded: (name: string) => void;
}) {
  const m = useMessages();
  const save = useAtomCommand(serverEnvironment.updateSettings, { reportFailure: false });
  const [busy, setBusy] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [token, setToken] = useState("");
  const added = new Set(
    Object.values(configs).flatMap((config) =>
      config.transport.type === "http" ? [config.transport.url] : [],
    ),
  );
  const open = SERVICES.filter(({ id, url }) => !(id in configs) && !added.has(url));
  if (open.length === 0) return null;

  const connect = async (service: (typeof SERVICES)[number]) => {
    setBusy(service.id);
    const headers = service.token
      ? [{ name: "Authorization", value: `Bearer ${token.trim()}`, sensitive: true }]
      : [];
    const result = await save({
      environmentId,
      input: {
        patch: {
          mcpServers: {
            [service.id]: {
              enabled: true,
              transport: { type: "http", url: service.url, headers },
            },
          },
          ...(gatewayOn ? {} : { mcpGatewayEnabled: true }),
        },
      },
    });
    setBusy(null);
    if (result._tag === "Failure") {
      toastManager.add({
        type: "error",
        title: service.label,
        description: formatEnvironmentQueryError(result.cause, m),
      });
      return;
    }
    setAsking(null);
    setToken("");
    if (!service.token) onAdded(service.id);
  };

  return (
    <SettingsSection id="mcp-quick-connect" title={nishText.quickTitle}>
      <p className="px-4 pt-2 text-xs text-muted-foreground">
        {gatewayOn ? nishText.quickHint : nishText.quickHintGateway}
      </p>
      {open.map((service) => (
        <div key={service.id} className="px-4 py-2">
          <div className="flex min-h-12 items-center gap-3">
            <ServiceLogo name={service.label} site={service.site} />
            <span className="min-w-0 flex-1 text-[15px] font-medium">{service.label}</span>
            <Button
              variant="secondary"
              className="h-10 rounded-xl px-4"
              disabled={disabled || busy !== null}
              onClick={() => (service.token ? setAsking(service.id) : void connect(service))}
            >
              {nishText.quickConnect}
            </Button>
          </div>
          {asking === service.id ? (
            <form
              className="grid gap-2 pt-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (token.trim().length > 0 && !disabled) void connect(service);
              }}
            >
              <Input
                type="password"
                autoComplete="off"
                spellCheck={false}
                aria-label={nishText.quickToken}
                placeholder={nishText.quickToken}
                value={token}
                onChange={(event) => setToken(event.target.value)}
              />
              <Button type="submit" disabled={token.trim().length === 0 || busy !== null}>
                {nishText.quickConnect}
              </Button>
            </form>
          ) : null}
        </div>
      ))}
    </SettingsSection>
  );
}
