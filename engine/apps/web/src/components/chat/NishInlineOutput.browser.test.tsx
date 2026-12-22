import { expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";
import ChatMarkdown from "../ChatMarkdown";
import { inlineSvgImageUrl } from "./MarkdownSvgCodeBlock";

const diagram =
  '<svg viewBox="0 0 80 40"><rect width="80" height="40"/><text x="3" y="20">صورة</text></svg>';
const fence = (language: string, code: string) => ["```" + language, code, "```"].join("\n");

it("shows completed SVG in assistant Markdown and expands exactly its sanitized image", async () => {
  const onImageExpand = vi.fn();
  await using screen = await render(
    <ChatMarkdown
      cwd={undefined}
      text={fence("svg", diagram)}
      previewMarkdownFences
      onImageExpand={onImageExpand}
    />,
  );
  const getImage = () =>
    screen.container.querySelector<HTMLImageElement>('[data-nish-output-origin="fence"] img');
  await expect.poll(() => getImage()?.naturalWidth ?? 0).toBeGreaterThan(0);
  expect(screen.container.querySelector("svg rect")).toBeNull();
  const src = getImage()?.src;
  await screen.getByRole("button", { name: /Enlarge drawing|تكبير الرسم/ }).click();
  expect(onImageExpand).toHaveBeenCalledExactlyOnceWith({
    index: 0,
    images: [{ src, name: expect.stringMatching(/\.svg$/i), mimeType: "image/svg+xml" }],
  });
  await screen.getByRole("button", { name: /Show source|عرض المصدر/ }).click();
  await expect.poll(getImage).toBeNull();
  await expect
    .poll(() => screen.container.querySelector('[data-language="svg"]')?.textContent)
    .toContain("viewBox");
});

it("keeps local paint references while dropping cross-origin references in static previews", () => {
  const result = inlineSvgImageUrl(
    '<svg viewBox="0 0 10 10"><defs><linearGradient id="local"/></defs>' +
      '<rect fill="url(#local)" stroke="url(https://art.invalid/graphic)" width="10" height="10"/></svg>',
  );
  if (result === null) throw new Error("No sanitized SVG");
  const xml = decodeURIComponent(result.slice(result.indexOf(",") + 1));
  expect(xml).toContain('fill="url(#local)"');
  expect(xml).not.toContain("art.invalid");
});

it("does not promote plain HTML fences to executable artifacts", async () => {
  await using screen = await render(
    <ChatMarkdown
      cwd={undefined}
      text={fence("html", "<button>not live</button>")}
      previewMarkdownFences
    />,
  );
  expect(screen.container.querySelector("iframe")).toBeNull();
  expect(screen.container.textContent).toContain("html");
  await expect.element(screen.getByRole("button", { name: "not live" })).not.toBeInTheDocument();
});
