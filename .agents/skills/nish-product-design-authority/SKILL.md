---
name: nish-product-design-authority
description: Design, implement and verify NISH phone experiences across the Android shell and React WebView. Use for changes to navigation, user-facing states, interaction, localization, visual tokens or accessibility in NISH.
---

# NISH Product Design Authority

Design for someone holding a phone, switching between a task and its evidence. Their first question on opening a draft is which project will change. During a run they need the current action and anything waiting for them. At the end they need the result and a way to inspect changes.

## Protected decisions

- Keep the sidebar and the navigation bar in place with their existing order, destinations, gestures, back behavior and shortcuts. Polish focus, text, feedback, and spacing only. Check both on a narrow screen.
- Use the genuine NISH mark. Keep the tilted, colored, animated star segments of the existing effort selector. Do not substitute a generic slider or mirror the mark.
- Keep engine contracts, auth, approval boundaries, data and preferences intact. Route UI actions to existing handlers. Leave missing data absent or explain why it is unavailable. Test data belongs in the lab and tests.
- No production release or merge to main without owner approval. Keep the old interface recoverable from the base commit.

## Quiet Geometry

Use ink and ivory, one dominant task, aligned text and open rows. Save chamfers for a focal detail. Let real filenames, project names and current actions give the screen its identity. Avoid welcome slogans, large decorative logos and grids of shortcuts. Honor selected themes. Use functional colors with an icon or text. Use Alexandria for Arabic and the bundled Latin face. Keep technical output monospaced, isolated and LTR. Use tabular numerals for changing measures.

Start with a 4 px spacing step, 16–20 px inline gutters, 16 px body, 13–14 px metadata and 44–48 px touch targets. Allow wrapping and font scaling. Align to reading start. Use one stroke family per view. A direction icon follows reading order. Provider marks, code, physical gestures and transport controls keep their meaning.

Keep the composer within thumb reach when the keyboard opens. Show a project's actual selection. Keep provider, account and running agent states separate. Summarize work by turn, allow inspection of every event, expose approvals and failures immediately. Never auto-scroll a reader away from history. Restore focus, draft, scroll and selected file on return. Use a sheet for short choices and full space for sustained work. Show counts, reset times and prices only with their real scope and source.

## Interaction and review

For each surface, open the current version, name the task, trace its data and recovery paths, decide what to rebuild, merge, simplify or retire, then implement. Start in the internal lab. Wire the real path and inspect again. Keep the lab outside the shipped entry graph. Do not patch UI markup by matching strings during branding.

Use instant feedback for typing and stream updates, short interruptible press feedback, and 160–220 ms transitions to explain changes of context. Remove nonessential movement under reduced motion. Measure frame intervals on the target and distinguish browser samples from device measurements.

Review Arabic and English in light and dark at small and large widths, landscape, large fonts, keyboard, screen reader and reduced motion. Check mixed code, long names, focus return, disabled, pressed, empty, pending, error, retry, success, destructive actions, network loss and restoration where applicable. Open secondary menus and test the reverse path. Use an isolated build and disposable project. Keep private data out of captures. Log observed results and unresolved cases separately. A build, screenshot or route count alone cannot establish functional coverage.
