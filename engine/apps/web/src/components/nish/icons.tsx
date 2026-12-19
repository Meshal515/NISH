/** NISH's own icons, as drawn in the approved Figma screens. 24px grid, 1.8 stroke. */
const LINE = {
  menu: "M4 9h16M4 15h10",
  close: "M6 6l12 12M18 6L6 18",
  panel: "M7 4h10l3 3v10l-3 3H7l-3-3V7zM15 4v16",
  search: "M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 0 0 0-13M15.5 15.5L20 20",
  newchat: "M12 4H7L4 7v10l3 3h10l3-3v-5M9 15l1-4 8-8 3 3-8 8z",
  tasks: "M7 4h10l3 3v10l-3 3H7l-3-3V7zM7 13l3 0 2-5 2 8 1-3h2",
  canvas: "M4 4h6v6H4zM14 14h6v6h-6zM10 7h4l3 3v4",
  plugins: "M12 3l4 4-4 4-4-4zM4 14h6v6H4zM14 14h6v6h-6z",
  auto: "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M12 7v5l4 2",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  home: "M4 10l8-7 8 7v8l-2 2h-3v-6H9v6H6l-2-2z",
  folder: "M3 7l2-2h4l2 2h8l2 2v8l-2 2H5l-2-2z",
  vault: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 8l4 4-4 4-4-4z",
  library: "M4 5h4v15H4zM8 5h4v15H8zM14.2 6.6l3.8-1.1 3.6 13.4-3.8 1.1z",
  user: "M12 4a4 4 0 1 0 0 8a4 4 0 0 0 0-8M4 20v-1l3-4h10l3 4v1z",
  chev: "M7 10l5 5 5-5",
  fwd: "M10 7l5 5-5 5",
  back: "M14 7l-5 5 5 5",
  image: "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 8.5h.01",
  camera: "M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z",
  plus: "M12 5v14M5 12h14",
  send: "M12 19V6M6.5 11.5L12 6l5.5 5.5",
  /** Speech cut like the mark: strokes leaning away from the middle. */
  call: "M4 10.5v3M8 7.5v9M12 4v16M16 7.5v9M20 10.5v3",
  mic: "M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zM6 11a6 6 0 0 0 12 0M12 17v4",
  usage: "M5 19v-6M12 19V5M19 19v-9",
  pin: "M9 4h6l-1 6 3 3v2H7v-2l3-3zM12 15v5",
  gear: "M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9zM12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  check: "M5 12l5 5 9-10",
  term: "M5 8l5 4-5 4M13 17h6",
  file: "M6 3h8l4 4v14H6zM14 3v5h4",
  shield: "M12 3l8 3v6l-3 6-5 3-5-3-3-6V6z",
  shieldoff: "M12 3l8 3v6l-3 6-5 3-5-3-3-6V6zM4 3l16 18",
  branch: "M7 4v16M17 4v3l-4 5H7",
  globe: "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M3 12h18M12 3c3 3 3 15 0 18c-3-3-3-15 0-18",
  server: "M4 4h16v6H4zM4 14h16v6H4zM8 7h.01M8 17h.01",
  paint: "M4 4h16v7H4zM12 11v4M10 15h4v5h-4z",
  info: "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M12 11v6M12 7h.01",
  code: "M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16",
  trash: "M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13",
  archive: "M3 4h18v5H3zM5 9v11h14V9M10 13h4",
  pr: "M7 6v12M17 18V9l-3-3h-2M14 3l-3 3 3 3",
  issue: "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M12 12h.01",
  flow: "M4 4h6v6H4zM14 14h6v6h-6zM7 10v4l3 3h4",
  lang: "M4 6h10M9 4v2c0 5-2 8-5 10M6 10c2 3 4 5 7 6M13 20l4-9 4 9M14.5 17h5",
  phone: "M8 3h8l1 1v16l-1 1H8l-1-1V4zM11 18h2",
  install: "M12 4v10M8 10l4 4 4-4M4 15v3l2 2h12l2-2v-3",
  hidden:
    "M3 12c2.5-4 5.5-6 9-6s6.5 2 9 6c-2.5 4-5.5 6-9 6s-6.5-2-9-6zM12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5M4 4l16 16",
  battery: "M4 8h14l1 1v6l-1 1H4l-1-1V9zM21 11v2M7 11v2M10 11v2",
  ask: "M4 7l3-3h10l3 3v6l-3 3H7l-3-3zM10 8.5a2 2 0 1 1 2.5 2c-.5.2-.5.5-.5 1M12 13.5h.01",
  bell: "M6 16v-6a6 6 0 0 1 12 0v6l2 2H4zM10 21h4",
  pulse: "M3 12h4l2-5 4 10 2-5h6",
  restart: "M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5",
  link: "M10 14l4-4M8 11l-3 3 5 5 3-3M16 13l3-3-5-5-3 3",
} as const;

const FILLED = {
  home: LINE.home,
  folder: LINE.folder,
  vault: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 8l-4 4 4 4 4-4z",
  user: "M12 4a4 4 0 1 0 0 8a4 4 0 0 0 0-8zM4 20v-1l3-4h10l3 4v1z",
} as const;

export type NishIconName = keyof typeof LINE;

export function NishIcon({
  name,
  filled = false,
  className = "size-5",
}: {
  readonly name: NishIconName;
  readonly filled?: boolean;
  readonly className?: string;
}) {
  const solid = filled && name in FILLED;
  // Arrows point the other way in a right-to-left layout.
  const mirrored = name === "fwd" || name === "back" ? " rtl:-scale-x-100" : "";
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      className={className + mirrored}
      fill={solid ? "currentColor" : "none"}
      fillRule="evenodd"
      stroke="currentColor"
      strokeWidth={solid ? 1.2 : name === "more" ? 2.8 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={solid ? FILLED[name as keyof typeof FILLED] : LINE[name]} />
    </svg>
  );
}

export function NishLogo({ className = "h-20" }: { readonly className?: string }) {
  return (
    <svg
      aria-label="NISH"
      role="img"
      viewBox="362 327 530 618"
      className={className}
      fill="currentColor"
    >
      <path d="M362,401L486,327L765,508V602L486,411L435,443V812L549,885L484,928L362,852Z" />
      <path d="M704,371L771,327L892,401V851L739,945L490,784V700L739,862L817,812V443Z" />
      <path d="M490,571L537,540L765,695V744L730,766L490,609Z" />
    </svg>
  );
}
