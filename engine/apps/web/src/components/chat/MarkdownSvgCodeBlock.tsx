/* oxlint-disable t3code/no-untranslated-copy -- NISH ships Arabic copy independently of the translations catalog. */
import DOMPurify from "dompurify";
import { useLocale } from "gt-react";
import { Code2Icon, ImageIcon } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";

import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { MarkdownCodeBlock } from "./MarkdownCodeBlock";

const SVG_NS = "http://www.w3.org/2000/svg";
const MAX_SVG_SOURCE_LENGTH = 64 * 1024;
const LOCAL_PAINT_REFERENCE = /^url\(#[A-Za-z_][\w:.-]*\)$/;
const REFERENCE_ATTRS = ["clip-path", "mask", "filter", "marker-start", "marker-mid", "marker-end"];
let purifier: ReturnType<typeof DOMPurify> | undefined;

/** This presentation URL is for <img> only, never navigation, execution, or a saved artifact ID. */
export function inlineSvgImageUrl(code: string): string | null {
  if (typeof window === "undefined" || code.length > MAX_SVG_SOURCE_LENGTH) return null;
  const source = code.trim();
  if (!/^<svg(?:\s|>)/.test(source) || /<!(DOCTYPE|ENTITY)\b/i.test(source)) return null;
  purifier ??= DOMPurify(window);
  const cleaned = purifier.sanitize(source, {
    USE_PROFILES: { svg: true },
    FORBID_TAGS: [
      "a", "image", "foreignObject", "script", "style",
      "animate", "animateMotion", "animateTransform", "set", "use",
    ],
    FORBID_ATTR: ["href", "xlink:href", "src", "srcset", "style"],
    RETURN_DOM_FRAGMENT: true,
  });
  const root = cleaned.firstElementChild;
  if (cleaned.childElementCount !== 1 || root?.localName !== "svg" || root.namespaceURI !== SVG_NS) {
    return null;
  }
  for (const node of [root, ...root.querySelectorAll("*")]) {
    for (const name of REFERENCE_ATTRS) {
      const value = node.getAttribute(name)?.trim();
      if (value !== undefined && value !== "none" && !LOCAL_PAINT_REFERENCE.test(value)) {
        node.removeAttribute(name);
      }
    }
    for (const name of ["fill", "stroke"]) {
      const value = node.getAttribute(name)?.trim();
      if (value !== undefined && /url|\\/i.test(value) && !LOCAL_PAINT_REFERENCE.test(value)) {
        node.removeAttribute(name);
      }
    }
  }
  const xml = new window.XMLSerializer().serializeToString(root);
  const parsed = new window.DOMParser().parseFromString(xml, "image/svg+xml").documentElement;
  if (parsed.namespaceURI !== SVG_NS || parsed.localName !== "svg") return null;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
}

export function svgPreviewFileName(title: string | null, arabic: boolean): string {
  const safe = title?.replace(/[<>:"/\\|?*\p{Cc}\p{Cf}]/gu, "-").trim().replace(/^[.-]+|[.-]+$/g, "").slice(0, 120);
  if (!safe) return arabic ? "رسم.svg" : "drawing.svg";
  return /\.svg$/i.test(safe) ? safe : `${safe}.svg`;
}

export function MarkdownSvgCodeBlock({
  code,
  fenceTitle,
  theme,
  isStreaming,
  onExpand,
  children,
}: {
  code: string;
  fenceTitle: string | null;
  theme: "light" | "dark";
  isStreaming: boolean;
  onExpand: (src: string, fileName: string) => void;
  children: ReactNode;
}) {
  const arabic = useLocale().startsWith("ar");
  const image = useMemo(() => (isStreaming ? null : inlineSvgImageUrl(code)), [isStreaming, code]);
  const [showSource, setShowSource] = useState(false);
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const usable = image !== null && failedImage !== image;
  const showImage = usable && !showSource;
  const name = fenceTitle || (arabic ? "معاينة SVG" : "SVG preview");
  const toggle = showImage
    ? (arabic ? "عرض المصدر" : "Show source")
    : (arabic ? "عرض الرسم" : "Show drawing");
  const expand = arabic ? "تكبير الرسم" : "Enlarge drawing";

  return (
    <MarkdownCodeBlock
      code={code}
      language="svg"
      fenceTitle={fenceTitle}
      theme={theme}
      isStreaming={isStreaming}
      canWrap={!showImage}
      diagram={showImage}
      viewToggle={usable ? (
        <SharedTooltipTrigger
          label={toggle}
          render={
            <Button
              type="button"
              variant="ghost-muted"
              size="icon-xs"
              aria-label={toggle}
              onClick={() => setShowSource((value) => !value)}
            />
          }
        >
          {showImage ? <Code2Icon className="size-3" /> : <ImageIcon className="size-3" />}
        </SharedTooltipTrigger>
      ) : null}
    >
      {showImage ? (
        <button
          type="button"
          aria-label={expand}
          data-nish-output-origin="fence"
          className="mx-auto block max-w-full cursor-zoom-in rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
          onClick={() => onExpand(image, svgPreviewFileName(fenceTitle, arabic))}
        >
          <img
            src={image}
            alt={name}
            className="block max-h-[min(65vh,36rem)] max-w-full object-contain"
            onError={() => setFailedImage(image)}
          />
        </button>
      ) : children}
    </MarkdownCodeBlock>
  );
}
