---
name: nish-design
description: NISH's own design system and router. Use for any change to how NISH looks, moves or reads on the phone or the PC (screens, components, motion, micro-interactions, RTL, accessibility, the terminal, settings, dialogs), for design reviews, and for before/after scoring. It loads only the source the task needs.
---

# NISH Design

NISH is an Arabic-first workspace for coding agents, on an Android phone and a Windows PC. This skill holds what
ten studied design skills agree on, decides where they disagree, and says which one to open for a task. Their texts
are in `sources/`, pinned and stripped of scripts (see `sources/SOURCES.md`). Open a source only when the router
names it; never load them all.

## Authority, highest first

1. The owner's message in this conversation.
2. NISH's laws and identity: `identity.md`. NISH's look is the reference; no source replaces it with a generic one.
3. The floor below.
4. The source the router names for the task.
5. Data from the ui-ux-pro-max search tool: suggestions only, checked against 1 to 4 before use.

The laws, verbatim from the owner: «لا حذف لأي ميزة.» «لا تغيير للقائمة الجانبية.» «لا تراجع في هوية NISH.»
«لا استهلاك إضافي غير مبرر.» «لا إعادة بناء لنظام موجود دون سبب هندسي مثبت.» «لا دمج أو نشر دون موافقتي.»

## The mode

Every NISH screen is an **Operate** surface (impeccable): the person is in a task, the tool disappears into it, and
familiar patterns earn their place. NISH lends four things only: its type, its ink-and-ivory palette, its density
and one signature move per surface. Navigation, controls and affordances stay the platform's standard ones. A world
borrowed from a terminal, an instrument or a sci-fi HUD is a costume: refuse it.

## The floor (every change, no exceptions)

Identity and surfaces
- Colours and fonts only through tokens (`nish.css`, `kit.css`). No literal colour in a component.
- Flat ink: no shadow on controls. Edges are a 1px line or a tint. A shadow belongs only to a layer that floats
  over content (popover, sheet, dialog) and uses `--nish-pop-shadow`.
- No card inside a card, no same-size card grids as structure, no side stripe on a rounded box, no gradient text,
  no glass as decoration, no glow, no emoji as icons. Fewer boxes: group with space and one line first.
- Radii come from the scale; nested corners are concentric (outer = inner + padding).
- One icon family (`components/nish/icons.tsx`, 24px grid, 1.8 stroke, `currentColor`). Outline at rest, filled
  when selected.

Type and copy
- One family per script: Inter for Latin, Alexandria («NISH Arabic») for Arabic. Fixed rem scale, ratio 1.125 to 1.2.
- No eyebrow labels, no tracked capitals, no middle-dot meta strings, no arrows glued to labels, no 01/02 numbering
  unless order matters.
- `tabular-nums` for counts, timers, sizes. `…` for loading text. Long names truncate the right element
  (`min-width: 0`) and stay readable in full somewhere.
- Copy in Modern Standard Arabic: a control names its action; an error says what broke and what to do. Brand,
  code and paths stay `translate="no"` and in their script.

Motion
- Motion has a job (state, feedback, origin, continuity) or it is cut.
- Never animate keyboard-driven or 100-times-a-day actions (palette open, row highlight, tab switch by key).
- UI transitions 120 to 250ms, ease-out to enter, exits at 60 to 75% of the enter. Sheets and dialogs up to 400ms.
  Never `ease-in` on UI, never `transition: all`, never animate width, height, top or left.
- Popovers scale from their trigger (`transform-origin` from the primitive); dialogs stay centred, from 0.98.
  Nothing enters from `scale(0)`.
- Anything a finger drags (sheets, side panel) follows the finger 1:1, keeps its velocity on release and can be
  caught mid-flight. CSS transitions for the rest, never keyframes for interruptible UI.
- `prefers-reduced-motion`: movement becomes a 150ms crossfade; state still changes.

States and feedback
- Every control has default, hover (only under `(hover: hover)`), focus-visible, active, disabled, loading, error.
- Press: `scale(0.97)` on occasional buttons; none on rows and repeated toolbar actions.
- Respond on press, not on release. Feedback within 100ms.
- Nothing moves under the pointer: labels that change (Save/Saving…, Copy/Copied) share one grid cell; reserve
  space for counts and icons.
- Silent success when the result is visible; a toast only for failures or effects the screen cannot show.
- Empty states name what is empty and offer the one action. Skeletons where the shape is known.

Interaction and accessibility
- Targets: 44×44 on the phone, at least 32 (24 minimum) in dense PC rows, extended with a pseudo-element, not by
  growing the glyph.
- Visible `:focus-visible` ring, instant, 3:1 against both sides. Never `outline: none` alone.
- Text contrast 4.5:1, large text and UI edges 3:1, in light and dark. A quieter text tier is a token that passes
  (`--nish-faint`, `--nish-faint-text`), never the muted grey faded with `/60`–`/80`.
- Icon-only buttons have an Arabic `aria-label`; decorative icons `aria-hidden`.
- Overlays: focus moves in, Tab stays in, Escape closes, focus returns to the opener. `overscroll-behavior: contain`.
- Hover is never the only way to reach anything; every gesture has a tap or key alternative.

RTL and responsive
- Logical properties only (`inline-start/end`). Back, forward, chevrons and send glyphs mirror; logos, checkmarks,
  media controls and clocks do not.
- Alexandria's descenders run deeper than Inter's line: nothing that holds Arabic text clips it vertically. A
  truncated line clips only its end (`overflow: clip visible`); placeholders likewise. Check «في» at 2x: dots
  under the final yeh, not «فى».
- Phone 411×834 and PC 1440×900 are both first-class: the PC gets a PC layout, never a stretched phone.
- No horizontal scroll at 320px. Safe areas respected. `dvh`, not `vh`.

## Router: open only what the task needs (two or three files at most)

| Task | Open | Leave closed |
|---|---|---|
| Any UI edit, however small | `sources/impeccable/reference/craft-floor.md`, `identity.md` | everything else until needed |
| Review or score a screen | `scorecard.md`, `sources/impeccable/reference/critique-rubric.md`, `sources/make-interfaces-feel-better/review.md` | build guides |
| Code review of a component | `sources/web-design-guidelines/references/command.md`, `sources/impeccable/reference/component-review.md` | motion guides |
| Motion, transitions | `sources/emil-design-eng/SOURCE.md` (decision framework), `sources/make-interfaces-feel-better/animations.md` | hallmark themes |
| Micro-interactions (press, copy, toggle, palette, toast) | `sources/hallmark/references/microinteractions.md`, `sources/make-interfaces-feel-better/feedback.md` | |
| Sheets, drag, swipe, the side panel | `sources/apple-design/SOURCE.md` §3 to §9 | |
| Forms, fields, dialogs, menus, states | `sources/hallmark/references/interaction-and-states.md`, `sources/make-interfaces-feel-better/interactions.md` | |
| Radii, borders, shadows, too many boxes | `sources/make-interfaces-feel-better/surfaces.md`, `sources/impeccable/reference/quieter.md` | |
| Typography | `sources/make-interfaces-feel-better/typography.md`, `sources/impeccable/reference/typeset.md` | |
| Hierarchy, IA, clutter | `sources/impeccable/reference/layout.md`, `sources/impeccable/reference/distill.md` | |
| Phone vs PC, breakpoints | `sources/impeccable/reference/adapt.md`, `sources/hallmark/references/responsive.md` | |
| Accessibility audit | `sources/frontend-ui-engineering/references/shared/accessibility-checklist.md`, `sources/impeccable/reference/audit.md` | |
| Arabic, RTL, long text, edge cases | `sources/impeccable/reference/harden.md`, `sources/make-interfaces-feel-better/icons.md` (RTL table) | |
| Labels, errors, empty copy | `sources/impeccable/reference/clarify.md`, `sources/impeccable/reference/onboard.md` | |
| Perceived speed, jank | `sources/impeccable/reference/optimize.md`, `sources/make-interfaces-feel-better/performance.md` | |
| Dark mode | `sources/hallmark/references/dark-mode.md` | |
| A whole new screen (rare) | `sources/frontend-design/SOURCE.md`, `sources/taste-skill/subskills/workspace/SOURCE.md` | hallmark (only when the owner names it) |
| A fact: a guideline, an RTL level, a pattern | `python3 -I skills/ui-ux-pro-max/scripts/search.py "<2 to 5 words>" --domain ux` (add `--rtl` for style/product) | |

## Workflow

1. **Measure first.** Run `scorecard.md`'s tools on the surface, phone and PC, and keep the numbers.
2. **Name it.** The screen's job, its primary action, the states it must show, and the sources you opened.
3. **Fix the cause.** Find the component or token that produces the defect; change that, in `components/nish/`
   or the CSS kit. A selector that hides a symptom is not a fix. Record any T3 file touched.
4. **See it.** Branded build, phone 411×834 and PC 1440×900, light and dark, long Arabic and long English, keyboard,
   reduced motion. A short video for anything that moves.
5. **Score again.** No dimension may drop. Write before and after in `docs/nish/PRODUCT-PROGRESS.md`.
6. **Stop at the branch.** No merge, no publish, without the owner.

## Where the sources disagree

| Question | Sources | NISH decision |
|---|---|---|
| Animate the command palette? | Emil: never; Hallmark: rows may fade on first open | Never. It opens and closes instantly. |
| Press feedback | Emil 0.97, feel-better 0.96, Hallmark 1px drop | 0.97 on occasional buttons only |
| Target size | Apple/ui-ux/Hallmark 44, feel-better 40 dense, WCAG 24 | 44 phone, 32 PC rows, never under 24 |
| Shadows | feel-better shadow-as-border; Addy and impeccable: few | NISH flat ink: lines and tints; shadow only on floating layers |
| Translucent bars | Apple materials; impeccable and Hallmark ban decorative glass | Only a bar that floats over scrolling content, never decoration |
| Dialog entry | Hallmark 0.96, feel-better 0.98 | 0.98 with opacity |
| Tooltip delay | Hallmark 800 to 1000ms; Emil and feel-better: instant after the first | Delay for the first, instant for neighbours |
| Success toasts | ui-ux: confirm; Hallmark: silent when visible | Silent when the result shows |
| Title Case buttons | Vercel | Not for NISH: Arabic has no case; English strings in sentence case |
| Monospace | impeccable: never as costume | Only for code, the terminal, paths and measurements |
| Style data (e.g. "cyberpunk" for a terminal) | ui-ux-pro-max search | Rejected: Operate mode and NISH identity win |
| Springs vs CSS | Apple: springs for touch; Emil: CSS under load | Springs only for drag-driven surfaces; CSS for the rest |
