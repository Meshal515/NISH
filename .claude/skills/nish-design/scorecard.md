# Scorecard

Fixed measurements, taken the same way before and after every design change, on the phone (411×834, Android
bridge) and the PC (1440×900), dark first, Arabic. A change ships only if no line gets worse.

## Measured by the browser: `tools/score.cjs`

```sh
# a branded build serving on 127.0.0.1:5733, signed in once and saved as a Playwright storageState
STATE=<state.json> WAIT=9000 node .claude/skills/nish-design/tools/score.cjs <out.json> [screen ...]
```

| Line | What it counts | Target |
|---|---|---|
| `lowContrast` / `texts` | visible text under 4.5:1 (3:1 when large), colours resolved through a canvas | 0 |
| `smallTargets` / `controls` | controls under 44 px (phone) or 24 px (PC) on their short side | 0 on the phone's primary paths |
| `unnamed` | icon-only controls with no accessible name | 0 |
| `focusMissing` / `focusStops` | of the first 15 Tab stops, those with no visible ring | 0 |
| `radii`, `shadows`, `fontSizes`, `families` | distinct values on the screen | as few as the identity needs: radii ≤ 4, shadows ≤ 2, font sizes ≤ 6, families ≤ 2 |
| `boxes`, `nestedBoxes` | framed surfaces (line or shadow, radius, own fill), and those inside another | nested 0 |
| `shadowedControls` | controls carrying a shadow at rest | 0 (flat ink) |
| `transitionAll`, `slowTransitions` | `transition: all`; transitions over 400 ms | 0, 0 outside sheets |
| `latinWords` | Latin-only words in the interface chrome (code, paths and `translate="no"` excluded) | names only (NISH, model and provider names, keys) |
| `unturnedArrows` | back/forward arrows not mirrored in RTL | 0 |
| `overflowX` | horizontal scroll | false |
| `openMs` | time from the action to the overlay in the DOM (3000 means it never opened) | under 100 for keyboard-opened overlays |

## Judged: two scores, written with evidence

- **Usability, /40**: Nielsen's ten heuristics, 0 to 4 each, by `sources/impeccable/reference/critique-rubric.md`.
  Most real interfaces land between 20 and 32.
- **Build health, /20**: accessibility, performance, theming, responsive, integrity, 0 to 4 each, by
  `sources/impeccable/reference/audit.md`.
- **T3 share**: the share of the screen's area still drawn by T3 alone or T3 structure under NISH's CSS, by
  `docs/nish/census/` (see `docs/nish/T3-COMPONENTS.md`).

Each finding gets P0 to P3: P0 stops the task, P1 is a WCAG AA failure or serious confusion, P2 an annoyance,
P3 polish.

## Evidence that goes with a change

Screenshots phone and PC, light and dark; a short video of anything that moves; the two score files; the judged
scores with the findings that moved them. Kept under `evidence-design/<date>-<surface>/` and summarised in
`docs/nish/PRODUCT-PROGRESS.md`.
