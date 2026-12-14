# Handoff: the chat screen redesign

For whoever continues. Owner's current instruction: **the chat screen only**, until it is approved. Sidebar is
settled (don't touch). MCP and plugins belong to another branch (don't touch their files).

## Branches

- `redesign`: what the phone builds (NISH Beta). Last good commit: `27a8bbda`. Only push tested work here.
- `claude/blissful-tesla-7snkpf`: work in progress, ahead of `redesign` with the composer layout below.
  It is **not working yet**: see "State".

## What is approved (from the owner, with screenshots in the design canvas)

Canvas: https://claude.ai/artifact/2NHFETYPotXPbpxMJ3MwbM (row «المعتمد», boards AB-chat, AB-working, AB-model,
AB-typing). Design system page: https://claude.ai/artifact/78urG1XbdVSb6BNTi6CWMM.

- Colours: ink `#000000`, ivory exactly `#FAF8F2` (nothing lighter). Arabic font Alexandria, Latin Inter, Western digits.
- **Chat**: no bottom bar inside a chat, no user avatar. User bubble: plain rounded (radius ~18px), no cut corner.
  Message actions as **icons** (no words to translate): under the user's message time, edit, copy, link; under a
  reply copy, fork, reply, time. Reply header: the provider's **company logo** (Anthropic mark for Claude models,
  not the orange star), the model name, and the account name **in the account's colour**.
- **Work summary** after a reply: one quiet line «انتهى في 7.3 ث · 14 خطوة · 1 ملف تغيّر ›», opens the steps.
  While running: the steps live (file read, file edited with +/−, command running with its last output lines).
  The owner wants to see **which file** the agent touches and what it does, calmly. Use only real engine events.
- **Composer** (phone): a row above the field: the model chip (logo · Opus 5.5 · Medium ⌃) on the start side
  (right in Arabic), project · branch · permissions shield on the end side (left). The shield always shows (it is how
  access is changed); the branch shows in full, a tap opens its details. Below: + as a plain circle on the right,
  then a one-line field (grows upward with text, ~5 lines max, then scrolls) holding the text and the send button
  on the left (mic while empty, ivory stop while running).
- **Model sheet**: keep exactly as it is (the starfield effort track is the owner's design). Done: no scroll lines,
  account names in their colour, harmonious palette, near-black surface like the + sheet.
- **Home (new chat)**: calm. Logo, greeting, project when needed, composer. The four big suggestion cards go.

## State (what is in code)

Done and on `redesign`:
- Dictation writes into the draft live and never drops words (MicButton.tsx, NishActivity.java).
- + opens its sheet without the keyboard (PlusSheet.tsx). Model sheet changes above (ModelSheet.tsx, nish.css).
- Extensions logo rows move; no scroll lines on touch screens; user bubble without the cut corner (nish.css).
- T3 → NISH in everything shipped, the agents' instructions included (engine/nish/engine/brand.mjs, last step).
- First screens: accounts (SetupPage.tsx), empty /new, missing project, bottom bar on Canvas.

In progress on `claude/blissful-tesla-7snkpf` only (composer layout):
- `ChatView.tsx`: on a phone (`nishPhoneComposer`) the context strip (T3's `BranchToolbar`) is shown in every
  project chat and wrapped in `[data-nish-context-strip]` with a `[data-nish-model-slot]`.
- `ChatComposer.tsx`: `nishPhone`; + is rendered beside the surface (`[data-nish-composer-plus]`), the model
  controls go through `NishModelSlot` (components/nish/ModelSlot.tsx) into the strip's slot; plan toggle stays
  in the + sheet only.
- `nish.css`, end of file: the phone layout.
- **Broken** (screenshot of a new thread with no project): with no strip there is no slot, so the model chip
  stays inside the footer and overlaps the text, and + is not visible. Fix ideas: always render the strip row on
  a phone (slot alone when no project), and check why `[data-nish-composer-plus]` doesn't show (the attach button
  may be null on a draft without a project: `showComposerAttachAction`). Verify with the preview below before
  pushing to `redesign`.

Not started: the agent activity view (calm, file names, real events), message action icons, reply header logo,
removing the home cards, animated SVG icons, rich interactive replies (charts, interactive questions), skills
import from zip / git URL.

## How to see the real screen here (not mockups)

```sh
npm i -g vite-plus@1.10.0
tools/nish/preview/run.sh            # prints "pairingUrl: http://127.0.0.1:5733/pair#token=…"
cd tools/nish/preview && PAIR=<pairingUrl> node snap.js home.png /     # 390×844, Arabic, dark
tools/nish/preview/run.sh sync       # after each edit; Vite reloads
```

The dev server registers a free `Replay (dev)` agent, so a real chat can be driven without a paid model.
Every push to `redesign` also photographs every screen in CI (workflow "NISH screens", branch `ui-shots`).

## Records

- `docs/NISH-UI-AUDIT.md`: all 331 screens and components with their state.
- Releases: CI's token currently gets HTTP 403 creating releases (even drafts); the tested APK can be taken from
  the "NISH app" run's artifact. `tools/nish/publish-run` + `nish-publish-tested.yml` publish a tested run once the
  repository lets the workflow token create releases again.
