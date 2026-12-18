# NISH identity

The reference every design decision answers to. Source of truth in code: `engine/nish/brand/nish.css` (colours,
fonts) and `engine/nish/brand/kit.css` (shapes, sizes, surfaces), appended by `engine/nish/engine/brand.mjs` at
release. A theme chosen in Settings overrides the colours; the shapes stay.

## The palette: ink and ivory, taken from the logo

| Token | Light | Dark | Job |
|---|---|---|---|
| `--background` | `#faf8f2` ivory | `#080808` | the ground |
| `--foreground` | `#12110e` | `#f5f3ed` | text |
| `--primary` | `#0b0a08` ink | `#f5f3ed` | the one primary action, selection |
| `--card` / `--sidebar` | `#f5f2ea` | `#0c0c0b` / `#080808` | the second neutral layer |
| `--muted-foreground` | `#6a655b` | `#999999` | secondary text |
| `--border` | ink 10% | ivory 10% | the one line |
| `--nish-fill` / `-strong` | foreground 7% / 12% | same | tints instead of frames |
| `--error` `--success` `--warning` | | `#ff7a68` `#7ccfa1` `#e6b35a` | state only, never decoration |
| `--nish-account` | | | the signed-in account's own colour; it marks the model name |

No accent colour is invented. Colour carries state, the account, and the person's chosen theme; everything else is
ink on ivory.

## Type

- Latin: Inter Variable. Arabic: Alexandria, self-hosted as «NISH Arabic» (OFL, `alexandria-OFL.txt`).
- One family per script for headings, labels, body and data. Monospace only for code, the terminal and paths.
- Weight builds hierarchy before size does.

## Shape

- Radii: `--radius` 0.625rem; controls 0.875rem on the phone, 0.625rem on the PC; sheets and large surfaces 1rem;
  `--nish-corner` 0.75rem for popovers.
- Flat ink: controls carry no shadow (`--tw-shadow` is zeroed). Floating layers alone use `--nish-pop-shadow` and
  `--nish-pop-edge`.
- Fields are a quiet fill, not a frame; the frame appears while typing or on an error.
- Thumb-sized controls on the phone (`--thumb-size` 1.625rem glyph slots inside 44px targets).

## Icons

`apps/web/src/components/nish/icons.tsx`: NISH's own family, drawn from the approved Figma screens. 24px grid,
1.8 stroke, round caps and joins, `currentColor`. A missing glyph is drawn in that family, never borrowed from
another set.

## Structure that must not move

- The sidebar (drawer on the phone, side rail on the PC) is not changed.
- Phone: no bottom sheet that is not needed; the side sheet opens at half the screen; the keyboard is an overlay
  layer and never pushes the layout.
- PC: a PC layout, no bottom navigation bar, window controls respected on Windows.
- The model chip: the provider's logo alone, the model name beside it in the account's colour.

## Voice

Modern Standard Arabic, short and plain. A button says what it does. A sentence that names NISH says «NISH»;
T3's name never appears in the interface.
