---
name: nish-product-design-authority
description: Design, implement and verify NISH phone experiences across the Android shell and React WebView. Use for changes to navigation, user-facing states, interaction, localization, visual tokens or accessibility in NISH.
---

# NISH Product Design Authority

Design for someone holding a phone, switching between a task and its evidence. Their first question on opening a draft is which project will change. During a run they need the current action and anything waiting for them. At the end they need the result and a way to inspect changes.

## Protected decisions

- Keep the sidebar and the navigation bar in place with their existing order, destinations, gestures, back behavior and shortcuts. Polish focus, text, feedback, and spacing only. Check both on a narrow screen.
- Use the genuine NISH mark. Keep the tilted, colored, animated star segments of the existing effort selector. Do not substitute a generic slider or mirror the mark.
- Composer in Arabic, by physical side: + on the right of the field, microphone and Send on the left. The row above has the model and the effort on the right; permissions, branch and project on the left, project outermost. Nothing in it changes place or size when a run starts or ends, or when the keyboard opens or closes. Stop takes Send's exact place.
- Effort opens on its own, apart from choosing a model. Scrolling past the track never changes it. Its look lives in `spaceTrack.ts`: do not edit that file for style.
- Fast appears only where the model supports it, and reaches the provider when on.
- A quota without data says it is unavailable. Never show a full quota for a missing one. Show the age of an old reading.
- Dictation adds to the draft. A pause never removes words already heard.
- Inside a chat there is no bottom bar, and no avatar unless the person chose a photo. A reply's header shows the provider's logo, the model and the account in its colour. Message actions are icons.
- Panels opened from a chat (files, changes, terminal, details) fill a phone's screen or rise as a sheet, with their own way back. They never split the chat into two small halves.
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

## Changes to this document

- 2026-12-15: protected decisions now hold the owner's latest composer sides, separate effort, quota honesty, dictation and phone panel rules. They replace the older composer layout (model beside +) and the bottom bar inside a chat.
