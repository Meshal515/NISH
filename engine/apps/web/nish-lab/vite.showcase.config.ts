import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite-plus";

import { tailwindPlugins } from "../vite/tailwind";

const here = import.meta.dirname;
const standIns: ReadonlyArray<[RegExp, string]> = [
  [/^@effect\/atom-react$/, "mocks/atom-react.ts"],
  [/^effect\/reactivity$/, "mocks/atom-react.ts"],
  [/^gt-react$/, "mocks/gt.ts"],
  [/\/state\/server$/, "mocks/server.ts"],
  [/\/state\/query$/, "mocks/query.ts"],
  [/\/state\/use-atom-command$/, "mocks/command.ts"],
  [/\/chat\/McpSignInDialog$/, "mocks/signin.ts"],
  [/\/settings\/SettingsScopeContext$/, "mocks/scope.ts"],
  [/\/settings\/ToolsSettingsPanel$/, "mocks/toolsPanel.tsx"],
];
const labStandIns: Plugin = {
  name: "nish-lab-showcase-stand-ins",
  enforce: "pre",
  resolveId(source, importer) {
    if (!importer?.includes("/components/nish/") && !importer?.includes("/components/ui/")) return null;
    const hit = standIns.find(([pattern]) => pattern.test(source));
    return hit ? `${here}/${hit[1]}` : null;
  },
};

export default defineConfig({
  root: here,
  base: "./",
  plugins: [labStandIns, react(), tailwindPlugins(false)],
  resolve: { tsconfigPaths: true, dedupe: ["react", "react-dom"] },
  build: {
    outDir: process.env.NISH_LAB_OUT ?? "dist-showcase",
    emptyOutDir: true,
    rollupOptions: { input: { showcase: "showcase.html" } },
  },
});
