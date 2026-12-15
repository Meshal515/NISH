import { createRoot } from "react-dom/client";
import "./phone.css";

// Stand-in data: four services in the states a person meets most.
const params = new URLSearchParams(location.search);
const http = (url: string) => ({ enabled: true, transport: { type: "http", url, headers: [] } });
(window as unknown as { __lab: object }).__lab = {
  settings: {
    mcpGatewayEnabled: params.get("gateway") !== "off",
    mcpServers: {
      github: http("https://api.githubcopilot.com/mcp/"),
      notion: http("https://mcp.notion.com/mcp"),
      figma: http("https://mcp.figma.com/mcp"),
      linear: { ...http("https://mcp.linear.app/mcp"), enabled: false },
      "my-server": http("https://tools.example.dev/mcp"),
    },
  },
  servers:
    params.get("empty") === "1"
      ? { enabled: true, servers: [] }
      : {
          enabled: params.get("gateway") !== "off",
          servers: [
            { name: "github", summary: "https://api.githubcopilot.com/mcp/", signIn: "signed-in" },
            { name: "notion", summary: "https://mcp.notion.com/mcp", signIn: "signed-out" },
            { name: "figma", summary: "https://mcp.figma.com/mcp", signIn: "signed-in" },
            { name: "linear", summary: "https://mcp.linear.app/mcp", signIn: "signed-in", unavailable: "turned-off" },
            { name: "my-server", summary: "https://tools.example.dev/mcp", signIn: "unreachable" },
          ],
        },
};
document.documentElement.lang = navigator.language;
document.documentElement.dir = navigator.language.startsWith("ar") ? "rtl" : "ltr";
if (params.get("theme") === "light") document.documentElement.classList.remove("dark");

const { NishConnectedServices } = await import("../src/components/nish/ConnectedServices");
createRoot(document.getElementById("root")!).render(
  <div dir={document.documentElement.dir} className="mx-auto min-h-dvh max-w-md bg-background pt-4 text-foreground">
    <NishConnectedServices
      environmentId={"lab" as never}
      signInFirst={null}
      onSignInFirstHandled={() => {}}
      onExplore={() => console.log("explore")}
      onAdvanced={() => console.log("advanced")}
    />
  </div>,
);
