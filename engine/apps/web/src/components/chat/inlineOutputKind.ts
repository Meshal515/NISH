export type InlineOutputKind = "interactive" | "mermaid" | "svg" | "markdown" | "source";

/**
 * Presentation only, not an artifact identity. Executable HTML still requires
 * the existing typed render event and its sandbox.
 */
export function inlineOutputKind(
  language: string,
  previewMarkdownFences: boolean,
): InlineOutputKind {
  switch (language.toLowerCase()) {
    case "interactive":
    case "nish-interactive":
      return "interactive";
    case "mermaid":
      return "mermaid";
    case "svg":
      return "svg";
    case "markdown":
    case "md":
      return previewMarkdownFences ? "markdown" : "source";
    default:
      return "source";
  }
}
