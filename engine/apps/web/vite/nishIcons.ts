import * as NodeURL from "node:url";

import type { Plugin } from "vite-plus";

const glyphs = NodeURL.fileURLToPath(
  new URL("../src/components/nish/lucideNish.ts", import.meta.url),
);

/** NISH draws its own icons: the app's "lucide-react" imports resolve to NISH's glyphs, which re-export the rest. */
export function nishIconsPlugin(): Plugin {
  return {
    name: "nish-icons",
    enforce: "pre",
    resolveId(id, importer) {
      if (id !== "lucide-react" || !importer) return null;
      const from = importer.split("?")[0] ?? importer;
      if (from === glyphs || from.includes("/node_modules/")) return null;
      return glyphs;
    },
  };
}
