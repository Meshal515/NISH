# Product engineering: where the work stands

Kept by the product engineering agent (web, `app/`, Canvas and Vault). The next session starts here: what is
done, what is next, and what waits for the owner. Rewrite a line when it changes; do not append history.

Branch: `claude/awesome-hamilton-w51lnv`, started from `design/canvas-aware` at `f28923ca`.

## Done, with evidence

| What | Evidence |
| --- | --- |
| The keyboard is a layer over the page on Android: only the composer (or a side chat's sheet, whole) rides above it | `evidence-beta55/layer-*.mp4` (local), measurement: 0 page resizes, header, messages and home stay put |
| The side chat's sheet is half the screen; enlarge and shrink keep the caret with the keyboard open or closed | `expand.cjs` run, composer 16 px above the keyboard in every state |
| Caret leaves the box when the keyboard closes by any means | `__nishKeyboardGone` from `NishActivity.java` |
| The sidebar says NISH for chats without a project; the home keeps «بدون مشروع» | `Drawer.tsx` |
| A model shows by its logo alone, the name first and in the account's colour | screenshots of settings and the phone composer |
| The Android app in a wide window (tablet, open foldable, DeX) gets the PC layout: sidebar, no bottom bar. The phone stays as it is | `phoneEnv.test.ts`; screenshots at 1440×900 with and without the bridge, and 411×834 |
| PC: the sidebar's button hides it (panel icon, «إخفاء القائمة»); the home's chats sit as two-to-a-row tiles as wide as the field | screenshots at 1440×900, sidebar hidden and shown |
| A side chat nobody wrote in no longer piles up above the field | `FamilyStrip.tsx` |
| The pairing page (and every page that stands alone) leads with NISH's mark at the sidebar's size, with the app's field and button sizes | screenshot of the pairing page at 1440×900 |
| The account page never puts the account's email in the page: a blurred stand-in takes its place | `AccountPage.tsx` |
| Windows app: the sidebar's header starts under the window buttons, which sit where the sidebar begins in Arabic | simulated title-bar strip at 1440×900 (`wco` class, 32 px); not yet seen on a real Windows build |
| Back and forward arrows point the Arabic way (palette, panels, previews) unless already turned | palette screenshot |
| Command palette and add-project, step 1 of `T3-COMPONENTS.md`, by the `nish-design` skill. Shortcuts are quiet text, no key caps; no key legend and 44 px rows on touch; chevrons follow Arabic; the palette opens and closes without animation; «يحتاج إعدادًا» is words, not a framed badge | `evidence-design/2026-12-18-palette/` (local): before/after on PC and phone, dark and light, two videos, `judged.md` (Nielsen 25 → 28 /40, audit 12 → 16 /20). Palette tests 12 logic + 7 browser pass |
| Arabic in a truncated line or a placeholder lost the dots under a final yeh («في» read «فى») across the app: the clip cut Alexandria's descenders. Lines now clip only at their end | `yeh-clip-before-after.png`, `placeholder-before-after.png` in the same folder |
| No text under 4.5:1 on any measured screen (was 2 to 13 each): the faded greys (`/55`–`/90`) and `--nish-faint` now use one tier that passes in light and dark | `score.cjs` over 14 screens, before and after |
| Every sentence that names NISH shows its Arabic. The build changed "T3 Code" to "NISH" after the catalog was keyed by a hash of the English, so 204 translated sentences came out in English | `brand.mjs` on a fresh copy: "204 that name NISH"; settings' notifications, privacy and notices lines in Arabic on the branded build |
| The terminal no longer reads as a black void when an agent runs. PC: a header above the output names what runs and holds split, new and close, where four framed buttons used to float over Claude's logo. Both: NISH Mono (JetBrains Mono NL, OFL) with every box and block glyph, NISH's own ANSI palette in light and dark from CSS tokens, the cursor in the account's colour, padding. PC opens at 420 px instead of 280 | `evidence-design/2026-12-18-terminal/` (local): before/after on PC and phone, dark and light, a video, `judged.md` (Nielsen 24 → 29 /40, audit 11 → 16 /20). ANSI 1–15 ≥ 5:1 in both themes. 70 terminal tests pass |
| NISH draws its own icons everywhere: 196 lucide names T3 uses (in 419 files) now resolve to NISH glyphs, cut corners and a 1.8 stroke, through one alias; names not drawn yet fall through to lucide | icon sheet and screenshots of palette, home and settings on PC and phone; 48 palette and sidebar tests pass |
| The command palette in NISH's form. Phone: a page of its own with NISH's head and way back, a quiet search field, finger-height rows, no frame. PC: no frosted glass, a large search line with one line under it, the sidebar's row height and glyph size, a tint for the row in hand. Every dialog's backdrop is a plain ink veil, no blur | screenshots on PC and phone |
| «في» kept its dots in the settings' folding descriptions too (a paragraph that hides its overflow cut them) | `p.overflow-hidden` clips past its box |
| The two palette entries both called «غيّر المظهر» are now «غيّر السمة» (colours) and «اختر الفاتح أو الداكن» (mode) | `nish/i18n/ar.tsv` |
| PC settings: a choice in a row reads as its value and a small chevron, no framed box, tinted on hover. The sidebar's search key reads «Ctrl K» off Mac, left to right, and its empty-search glyph is NISH's | `docs/nish/evidence/2026-12-18/nish4/pc-settings.jpg`; Drawer.tsx check 98 → 97 errors, none new |

| PC top bar: panel controls at 36px with 20px glyphs and NISH's tint. PC menus at 36px rows. Model options (Reasoning, Low…Max) in Arabic. The PC opens NISH's own model picker, as a panel above the composer (T3's multi-model picker is no longer reached on PC, by the owner's ask) | `nish5/`, `docs/nish/evidence/2026-12-18/nish6/`; 58 picker and timeline tests pass |
| First-run intro on phone and PC: the mark opens, words speak in its gap, then look (dark/light/device), a tour (chat, canvas, vault, library, phone and computer), ready, then provider setup | `docs/nish/evidence/2026-12-18/intro/` (the contact sheet is not kept: it showed a typed name) |
| Model picker: the owner's night-sky effort track is back, upright on the right on PC only; a plain list is an option in Settings («مستوى التفكير»). A star beside «المزوّد» shows every favourite model across providers, to pick or unstar | `docs/nish/evidence/2026-12-18/fav/` |
| An account is told by its name in its own colour; the initials stamped on provider logos («ME», «CO») are hidden everywhere | `docs/nish/evidence/2026-12-18/fav/` |
| Phone keyboard: nothing but the person's own tap on the composer raises it (no focus after picking a model, closing a sheet, attachments, a restore, a reply) | phone probe: editor focused only after the tap |
| Vault on PC in Obsidian's form: a file pane beside the open note, compact rows, memory and project files at its foot, a quiet empty state | `docs/nish/evidence/2026-12-18/vault/` |
| Welcome opening: the mark grows, turns once and settles, then NISH is drawn beside it in the mark's own bar width; no slogans in the gap | `docs/nish/evidence/2026-12-18/open/` frames, phone and PC |
| Thinking levels: at most 7 show at once in the track and the list; a longer scale scrolls (arrows, wheel), the chosen level stays in view, the sky follows the real level | `docs/nish/evidence/2026-12-18/lv/`, tested with a cap of 3 |
| Model picker: a refresh button at the end of the «المزوّد» row (left in Arabic, right in English) uses `useRefreshProviderModels` from the first agent's branch; it spins and locks while running | `docs/nish/evidence/2026-12-18/rf/` |
| Canvas and blueprint boards: the ways to add (note, task, agent, file, vault reference) sit in a labelled rail at the board's edge instead of behind an unlabelled «+»; an empty board says what to do first. The blueprint is called «مخطط» everywhere (no transliteration) | `docs/nish/evidence/2026-12-18/bp/`, phone and PC |
| Phone chat header: a «يعمل الآن» pill with a count appears whenever agents, background commands or the browser run; its list opens the sub-agents panel (where each agent's chat can be opened and written to), the running commands (with T3's stop) or the live browser. «الوكلاء» is also in the chat's tools menu | `docs/nish/evidence/2026-12-18/live/`, simulated work |
| Blueprint groups read as one frame around their cards; the thinking counter reads «10 من 12» | `bp/`, `docs/nish/evidence/2026-12-18/seven/` |
| «الفريق» (the team) panel: this chat's own agent with its browser, the agents it sent at every depth (T3's tree, now right-to-left, green working, amber waiting on you, grey done, a browser button on each agent that has one, provider helpers marked «داخلي»), the commands left running under the agent that started them with a log icon and a Stop icon (Stop only once its agent rests, since stopping a live agent stops the run first), and the side chats. Every action is a bare icon with its name on hover, no outlined buttons. An agent stopped mid-run shows Play («تشغيل»), which carries on from where Stop left it with the same continue the chat's own Resume sends, so Stop and Play trade places on one spot; the icon swaps in one 120ms fade-and-grow (none with reduced motion), the state glyphs and dots ease their colour in 120ms too. On the phone each agent is one line, its name and state, with Stop or Play beside it (44px, no fill left after a tap): the preview line, the second time, the summary and Open in main view (the opened agent carries it) are left to the PC. It opens from the «يعمل الآن» pill and the tools menu on the phone (a sheet), and from a button beside the panel controls on the PC (the side panel). Rerunning a finished command is not offered: the engine has no service for it | `docs/nish/evidence/2026-12-18/team/`, simulated three-level tree, phone and PC, dark and light; stop → play → stop clicked through on both, each swap measured as one 120ms `nish-swap` animation |
| Welcome asks «بماذا تريد أن نناديك؟» after the language, with an optional photo (Appearance can hide it). The name is kept on the device and saved as a pinned account memory under the fixed id `nish-name`, so every device finds it and a second pass does not duplicate it. The PC preview shows the root of the person's tree: the NISH mark, then their face and name. Whether agents see it without asking needs the first agent's memory core | `docs/nish/evidence/2026-12-18/intro/`, phone and PC; vault rows checked in the dev database |
| Live notes, as in Obsidian: every block of a note reads as formatted text except the one being written, which shows its Markdown. Tap or Tab into a block to write in it; check boxes tick in place; Enter continues a list, ends it on an empty item, and closes a paragraph into its own block on an empty line; Backspace at a block's start joins it to the one above; the arrow keys walk between blocks. `[[` lists the vault's notes and blueprints as you type (arrows, Enter, Tab, Escape); `[[Title]]` and `[[Title|label]]` read as links that open that page, saving first; a title with no page reads as plain text. Links in notes are ink, not blue. Markdown stays the stored form | `docs/nish/evidence/2026-12-18/live/`, phone and PC |
| «وصول كامل» (full access) is red with its broken shield, on the phone's chip, in the permissions menu and on the PC's control when shown. Its description still says it never asks: «سيأخذ إذنك في الأمور الحساسة فقط» goes in once the first agent's agents ask before spending money or sending very personal data | `docs/nish/evidence/2026-12-18/pagechat/ph-access*`, phone |
| The vault's page chat (its second bar): a chat icon in a note's header opens a column beside the note on the PC and a full screen on the phone. «ابدأ المحادثة» makes one ordinary chat for that page in the scratch project, with the default model, and puts the page in its composer as a Markdown file; the clip icon attaches the page again after edits, the expand icon opens the chat in the main view. The chat is T3's own (any model and effort from its picker, the thinking and work log, images and files), embedded the way side chats are, so the page stays open beside it. The page reaches only this chat: no vault grant is made. The chat is remembered per page on this device. In that narrow column the plan switch and the model keep only their icons, and the model's logo no longer overlaps the effort at any width | `docs/nish/evidence/2026-12-18/pagechat/`: opened, started, sent with Replay, the reply and its work log shown in the bar, the page URL unchanged, phone and PC |

## T3 files touched (keep this list short)

- `components/chat/TraitsPicker.tsx`: option labels pass through `nish/optionWords.ts`.
- `components/chat/ComposerControlsBar.tsx`: PC uses NISH's model sheet.
- `routes/welcome.tsx`: NISH intro before setup on first run; it hands the intro the computer to save the name to.
- `components/settings/SettingsPanels.tsx`: shows NISH's effort-style choice.
- `components/settings/ProviderInstanceCard.tsx`: the account name takes its colour.
- `components/chat/ChatComposer.tsx`: on phones, programmatic focus never raises the keyboard.
- `components/ChatView.tsx`: the live-work pill (phone header; beside the panel controls on the PC) and a «الفريق» tool; the team panel is offered in every server chat.
- `components/chat/RightPanelSurfaceContent.tsx`: the subagents surface renders `nish/TeamPanel.tsx`, which holds T3's panel.
- `components/chat/ComposerFooterControls.tsx`: a `data-nish-runtime-mode` hook on the permissions control, and the full-access icon in its menu is red, not amber.
- `components/chat/runtimeModeConfig.ts`: full access reads «وصول كامل» in Arabic.
- `components/chat/ThreadSubagentsPanel.tsx`: logical (right-to-left safe) spacing; a `data-subagent-state` and `data-subagent-actions` for NISH's colours and phone layout; each agent's browser button; «داخلي · للعرض فقط» on provider helpers; Play on a stopped agent (`nish/SubagentResume.tsx`) in Stop's place; `data-subagent-action`, `-preview`, `-updated`, `-summary` hooks for the phone layout.

- `apps/web/src/lib/softwareKeyboard.ts`: reads the shell's keyboard layer.
- `apps/web/src/components/chat/ProviderInstanceIcon.tsx`: a data attribute on the badge NISH hides.
- `apps/web/src/components/chat/ProviderModelPicker.tsx`: the model name takes the account's colour.
- `apps/web/src/components/ui/standalone-page.tsx`: a data attribute so the pairing and approval pages take NISH's look.
- `apps/web/src/components/ProjectMonogram.tsx` and `ProjectFavicon.tsx`: a `derived` flag on the letters T3 makes up when a project has no icon, so NISH draws its folder there; a monogram the person chose stays as it is.

- `apps/web/src/components/CommandPalette.tsx` and `CommandPaletteResults.tsx`: `ml-auto` and `text-right` became
  `ms-auto` and `text-end`, so the setup link and the time sit at the row's end in Arabic.
- `apps/web/src/components/ThreadTerminalDrawer.tsx`: the floating action group became `TerminalBar` (in
  `nish/PhoneTerminal.tsx`) holding the same four buttons; the palette reads `--terminal-ansi-0..15` when the theme
  sets them; the multi-terminal list carries `data-nish-terminal-list` for its look.
- `apps/web/src/terminal/ghostty/surface.ts`: "NISH Mono" leads the default font list.
- `apps/web/src/types.ts`: the terminal opens at 420 px (was 280).
- `apps/web/vite.config.ts`: adds `nishIconsPlugin()` (`apps/web/vite/nishIcons.ts`), which points the app's
  `lucide-react` imports at `components/nish/lucideNish.ts`.
- `apps/web/src/components/CommandPalette.tsx`: renders `PaletteHead` (the phone's head and way back) inside the popup.

## Shared files touched

- `engine/nish/engine/brand.mjs` (the release build's naming and Arabic step): the Arabic list is matched by its
  English whatever name it quotes, and sentences whose key moved with the name get their Arabic under the new
  key. It needs the web's installed packages, which every workflow installs before this step.
  It also copies the four `nish-mono-*.woff2` faces and `nish-mono-OFL.txt` (the font's licence) into
  `apps/web/public/fonts`, as it does Alexandria.

## Next

Session handoff with commits, file:line entry points, checks and what remains: `docs/nish/HANDOFF-2026-12-18.md`.

0. Palette, still open: it paints about 140 ms after Ctrl+K (260 ms the first time) in the headless container,
   target under 100: warm it before the first press. English words find no Arabic command («set»). The empty
   result offers no next step.
1. T3-looking surfaces on phone and PC (inventory from the branded build, then NISH screens).
2. Beta 55: saving images, files and outputs; their viewer and library; the thinking line in Arabic; HTML,
   PDF, Markdown and table cards; account email and logos.
3. Phase 2 onwards per the plan, inside the split with the other agent.

## Waiting for the owner

- **Publishing.** `nish-apk.yml` builds only from `design/nish-own` at a reviewed SHA, and
  `nish-publish-tested.yml` publishes only runs from `redesign`. Both belong to the other agent. Publishing this
  work means merging this branch into one of them and starting the run there: that merge needs the owner's
  go-ahead and the other agent's agreement on order.
- **Android shell not built here.** No Android SDK in this environment; `NishActivity.java` changes are untested
  until a build runs.

## How to see the app as it ships

The release build renames and translates with `engine/nish/engine/brand.mjs` on a throwaway checkout, so the dev
server alone shows English and T3 names that phones never see. Test on a branded copy: copy `engine/` without
`node_modules`, hard-link each `node_modules` into it, run `node nish/engine/brand.mjs` there and start the dev
server from the copy.
