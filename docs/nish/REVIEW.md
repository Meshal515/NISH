# NISH mobile review

Source is Meshal515/NISH at 949e80bc, the commit for app-12. Work stays on design/nish-mobile. Keep the baseline available for comparison. No production release or main merge.

## Discovery and scope

The baseline contains 718 non-test component TSX files under engine/apps/web/src/components, including 50 ui primitives. The manifest declares 36 activities, including entry points that redirect or run without an interactive screen. Neither a TSX file nor a declared activity is equivalent to a user journey. The historical estimate of 171 screens remains unverified. The Android product runs the web client in NishActivity. The upstream mobile and mobile-nitro clients are not this APK's UI.

| Task | Decision | Must still work | Review status |
| --- | --- | --- | --- |
| Open project, resume, scratch draft | Rebuild around the project and actual visible threads | Pin, change project, preserve draft, scoped environment, pending approvals, triage, group | Integration in progress |
| Sidebar and navigation bar | Polish only | Same destinations, gestures, order, hit targets, back and focus | Device review pending |
| Send, follow execution, read a result | Simplify turn identity and disclosure | Streaming, edits, approvals, voice, attachments, resume, branching | Partial |
| Choose provider, account and model | Separate status from diagnostic detail | Setup, sign-in, repair, favorite, availability, existing effort animation | Pending |
| Read usage | Separate reply totals from estimated prices and deeper breakdowns | Missing and partial data, account limits, permissions, refresh times, scopes | Partial |
| Files, Git, worktrees, terminal, preview | Adapt sustained work to phone space | State on return, diff review, branch and repository scope, commands, ports, logs | Pending |
| Projects and tasks | Surface pending actions without exposing hidden threads | Tasks, workflows, issues, pull requests, permissions | Partial |
| Settings | Consolidate discovery by intent | Preserve values, advanced controls, themes, MCP, skills | Pending |
| Native Android | Rebuild Hub and review reachable journeys | Setup, notification, accounts, backup, access, updates, engine recovery | Pending |
| Cross-cutting | Share tokens and bilingual copy | Focus, TalkBack, keyboard, errors, large fonts, animation and frame measurements | Pending |

English catalog at baseline has 11,272 keys, Arabic 356. Counts include structured messages. Check translated meaning when adding keys and keep interpolation variables. No automatic substitution of generated Arabic.

## Local design references

Existing local skills were inspected for license and scope. No third-party skill was installed. interface-design (MIT) guides task hierarchy, mobile-native (MIT) touch and keyboard behavior, frontend-design (Apache 2.0) visual identity, ui-ux-pro-max (MIT) system constraints, make-interfaces-feel-better (MIT) typography and icons, design-motion-principles (MIT) interaction timing, web-design-guidelines (MIT) accessibility, impeccable (Apache 2.0) visual review. Only local guidance and local data search are needed. The repository-specific authority lives under .agents/skills/nish-product-design-authority.

## Verification record

The lab under engine/apps/web/nish-lab mounts production React components with isolated fixtures. It has no production route. The product uses real project, thread, query and permission state. Test the built web entry separately. The first two integrated preview launches closed before navigation. The configured phone MCP endpoint refused a connection. Neither counts as a visual pass.

## Progress log

### 2026-12-14 (session 2)

- Merged `redesign` (NISH phone screens, bottom nav, drawer, model sheet, Arabic layout, beta build) into this branch; conflicts take the redesign side. `useNishText` restored on top of redesign's `text.ts`.
- Composer: the model is a chip beside + (`nish/ModelChip.tsx`) that opens NISH's model sheet. The top bar keeps only the chat title.
- Dictation: the composer mic holds (`Voice.setHeld`) and restarts the phone recognizer after a pause, keeping what it heard; only ✓ or ✕ ends it. New listening panel with a level meter and timer.
- Connector store (`nish/quickConnect.tsx`, `nish/connectorCatalog.ts`): 62 hosted MCP servers, each probed with an MCP `initialize` on 2026-12-14 (OAuth discovery, open, or token). Search and categories. Skills tab has search.
- Bottom nav: hides only while the keyboard is open, not merely while a field has focus (Android back closes the keyboard and keeps focus, which left the bar hidden).
- Pending visual review of all of the above in the built web client, then the APK on the phone.

### 2026-12-15

- NISH Hub repeated Settings (accounts, update, version). Its own settings now live on the Account page (`nish/PhoneSettings.tsx`): phone switches, "Ask first" rules, engine health, restart (asks first), reconnect, Linux terminal, backup. They are read and changed through `NishNative.phoneState/phoneSet/phoneOpen/engineRestart/screenReconnect` (`NishPhone.java`); the page reads again on `nish-phone` (sent on resume and after each change).
- The sidebar no longer offers "NISH Hub". The native screen (`NishHubActivity`, now titled "Phone and engine") only shows phone + engine, for when the engine is down (start screen); it still adds an account on `ADD`.
- Lab page: `engine/apps/web/nish-lab/phone.html` (fake bridge; `?load=WARNING`, `?engine=off`, `?theme=light`).
