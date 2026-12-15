# NISH UI audit

The live record of NISH's redesign: every screen, overlay and shared component a person can see, what state its
redesign is in, and the evidence for it. Generated from the code (routes, the Android manifest, overlay and
primitive files), then kept by hand. A screen is **Completed** only with real screenshots (CI's screen walk on the
`ui-shots` branch, or a phone) and its functions checked, never on a successful build alone.

States: Not Started · Audited · Redesigned · Implemented · Visually Verified · Functionally Verified · Completed.

## What there is (331 items)

| Kind | Count | Where |
|---|---|---|
| Web routes (pages) | 53 | `engine/apps/web/src/routes/` |
| Native Android screens | 38 | `app/src/main/AndroidManifest.xml` |
| Overlays (dialogs, sheets, menus, popovers) | 190 | files under `engine/apps/web/src/components/` |
| Shared primitives | 50 | `engine/apps/web/src/components/ui/` |
| All web components | 742 | `engine/apps/web/src/components/` (built on the primitives) |

The earlier figure of 117 screens counted pages and their visible sub-screens only. The 742 components are built on
50 shared primitives, so the primitives and tokens come first (phase 02): restyled once, they change every
screen consistently, and each screen is then reworked for layout and flow on top of them.

## Ground rules

- Upstream (T3 Code) stays the engine. Screens change at build time (`engine/nish/engine/brand.mjs`, `nish.css`) or in
  NISH's own components (`components/nish/`), so a newer T3 Code can still be brought in.
- No function is removed. A control may move (into ⋯, the + sheet, a context menu); every move is listed under its screen.
- The name: shipped text, the agents' instructions and the server's messages say NISH (`brand.mjs`, last step).
  The code interface agents call (`T3.workflow`, `T3.agent`) and lowercase names (`t3`, `@t3tools`, `~/.t3`) stay.
- Colours: ink `#000000` and ivory `#FAF8F2` exactly, from the logo; nothing lighter than that ivory.
- The effort track (`spaceTrack.ts`) keeps its design; the terminal stays a full terminal.

## Phases

| Phase | Scope | State |
|---|---|---|
| 01 | Logo analysis and identity | Done: design system page (ink, ivory `#FAF8F2`, chamfer, strips, hexagon, 42 icons) |
| 02 | Design system and shared primitives | Not Started |
| 03 | Chat experience | Implemented on `design/nish-beta-chat`; see the log below |
| 04 | Message rendering and streaming | Not Started |
| 05 | Composer and keyboard | Implemented; positions measured frame by frame; a real microphone is not tested |
| 06 | Navigation bar and sidebar | Not Started |
| 07 | Home and projects | Not Started |
| 08 | Models, accounts and usage | In progress: model sheet without scroll lines, coloured account names, near-black surface |
| 09 | Professional tools | Not Started |
| 10 | Settings and deep sub-screens | Not Started |
| 11 | Dialogs, menus and edge cases | Not Started |
| 12 | Native Android and legacy UI | Not Started |
| 13 | Complete visual and functional audit | Not Started |
| 14 | Performance | Not Started |

## Decisions so far (from the owner)

- Chat: no bottom bar, no user avatar; message actions as icons (edit, copy, link / copy, fork, reply); the reply's
  header shows the provider's own logo, the model, and the account name in its colour.
- Composer (Arabic, physical sides): + on the right of the field, mic and Send on the left; above it, model and effort
  on the right, then permissions, branch and project on the left with the project outermost. Nothing jumps when a run
  starts or ends or the keyboard moves.
- Model sheet: the owner's approved design, kept. Effort opens on its own; permissions have their own list.
- Dictation: words go into the draft live, survive pauses and errors, only ✓ or ✕ ends it.

## Work log of `design/nish-beta-chat`

Evidence: "walk" is the cloud's screen walk (real engine, Alpine, 412 px); "measured" is a script reading each
button's position frame by frame. A phone, a real account and a real microphone were not used unless stated.

| ID | Surface | Sources | Was wrong | Changed | Verified | Remaining |
|---|---|---|---|---|---|---|
| C01 | Message list | `chat/MessagesTimeline.tsx`, `nish.css` | Arabic laid out from the left | Reads from the right; code and output stay left to right | Walk | Long chats on a phone |
| C02 | Work steps | `chat/TimelineWorkGroupRows.tsx`, `nish/ActivityIcon.tsx` | English labels, stuck activity, two icons under the passing light | Arabic acts, moving drawing per activity, one icon | Walk; logic tests | Motion on a phone |
| C03 | Composer | `chat/ChatComposer.tsx`, `ComposerControlsBar.tsx`, `nish/ModelChip.tsx` | Reversed sides, buttons appearing and leaving | Fixed places for every button; Stop replaces Send in place | Measured: identical pixels in every state | Two small moves after Send: fixed, to be measured again |
| C04 | Dictation | `DictatedText.java`, `NishActivity.java` | A pause replaced earlier words | Heard phrases are kept, then the live one | 8 tests | A real microphone |
| C05 | Model and effort | `nish/ModelSheet.tsx`, `modelTraits.ts` | One sheet; effort changed while scrolling; Codex Fast never showed | Two sheets; change only on a tap or a sideways drag; `priority` is Fast | Walk | Fast on a real account |
| C06 | Usage in the sheet | `nish/ModelSheet.tsx` | 100% left when nothing was known | Each window by name, age of the reading, "unavailable" | Code | Real accounts |
| C07 | Permissions | `chat/ComposerFooterControls.tsx` | Hidden inside the model sheet | Own button and list with name, meaning and current mark | Walk | |
| C08 | Panels from the chat | `RightPanelSheet.tsx`, `RightPanelTabs.tsx`, `FilePreviewPanel.tsx` | Narrow drawer without a way back | Full width, back button, tree or file | Waiting for the next walk | |
| C09 | Terminal | `ThreadTerminalDrawer.tsx`, `nish/PhoneTerminal.tsx`, `ghostty/surface.ts` | A strip under the composer; in Arabic its text was drawn off the screen, so it looked empty | Full screen, its own bar, a row of keys phones lack, Android's back closes it; text drawn from the left | Walk: `ls` typed and its output read | Typing on a phone |
| C10 | Chat details | `ThreadDetailsCard.tsx`, `nish.css` | Small floating card, English | A sheet from the bottom, 44 px rows | Walk | Last English words: fixed, waiting for a picture |
| C11 | Text | `nish/i18n/*.tsv`, `brand.mjs` | About 5,500 texts had no Arabic; the first scan missed 2,600 of them | Nearly all in Arabic, sentences with variables, plurals and tags in Arabic order | Build | Desktop only capture, relay internals, search keywords |
| C12 | Digits and dates | `nishDigits.ts` | Arabic-Indic digits where the code named Arabic | 0-9 and Gregorian everywhere | Script | A picture |
| C13 | Keyboard | `nish/keyboardMotion.ts`, `NishActivity.java` | The page was cut before the keyboard rose, so the composer jumped | Composer, end of the chat and jump button travel with the keyboard; the bottom bar leaves in the same frame | Measured frame by frame in a browser | Android side on a phone |
| C14 | Mic and Send | `nish.css` | The mic moved when the first letter was typed | Send keeps the corner, dim while empty; the mic stays beside it | Code | Measure again |
| C15 | Files | `pierre-tree-theme.ts`, `FileBrowserPanel.tsx` | `html.index`, 24 px rows, arrows the wrong way | Names in their own order, 44 px rows, arrows follow the reading side | Code | A picture |
| C16 | Opening a chat | `rightPanelStore.ts` | A panel left open covered the chat after a restart | The chat shows first on a phone | Code | A picture |
| S01 | Git inside the app | `Linux.java` | Checkpoints could leave a repository with unreadable objects (hard links become symlinks to deleted files) | Git renames into place | Found and repaired on this repository | The setting inside a built app |

## Web routes

| ID | Name | Route | Source | State |
|---|---|---|---|---|
| R01 | __root | `(root layout)` | `routes/__root.tsx` | Not Started |
| R02 | _chat.$environmentId.$threadId | `/:environmentId/:threadId` | `routes/_chat.$environmentId.$threadId.tsx` | Audited |
| R03 | _chat.draft.$draftId | `/draft/:draftId` | `routes/_chat.draft.$draftId.tsx` | Audited |
| R04 | _chat.index | `/` | `routes/_chat.index.tsx` | Audited |
| R05 | _chat.issues | `/issues` | `routes/_chat.issues.tsx` | Not Started |
| R06 | _chat.linked.$viaEnvironmentId.$linkedEnvironmentId.$linkedThreadId | `/linked/:viaEnvironmentId/:linkedEnvironmentId/:linkedThreadId` | `routes/_chat.linked.$viaEnvironmentId.$linkedEnvironmentId.$linkedThreadId.tsx` | Not Started |
| R07 | _chat.new | `/new` | `routes/_chat.new.tsx` | Audited |
| R08 | _chat.nish.account | `/nish/account` | `routes/_chat.nish.account.tsx` | Not Started |
| R09 | _chat.nish.canvas | `/nish/canvas` | `routes/_chat.nish.canvas.tsx` | Not Started |
| R10 | _chat.nish.project | `/nish/project` | `routes/_chat.nish.project.tsx` | Not Started |
| R11 | _chat.nish.projects | `/nish/projects` | `routes/_chat.nish.projects.tsx` | Not Started |
| R12 | _chat.nish.vault | `/nish/vault` | `routes/_chat.nish.vault.tsx` | Not Started |
| R13 | _chat.pull-requests | `/pull-requests` | `routes/_chat.pull-requests.tsx` | Not Started |
| R14 | _chat.settings.about | `/settings/about` | `routes/_chat.settings.about.tsx` | Not Started |
| R15 | _chat.settings.access | `/settings/access` | `routes/_chat.settings.access.tsx` | Not Started |
| R16 | _chat.settings.appearance | `/settings/appearance` | `routes/_chat.settings.appearance.tsx` | Not Started |
| R17 | _chat.settings.archived | `/settings/archived` | `routes/_chat.settings.archived.tsx` | Not Started |
| R18 | _chat.settings.beta | `/settings/beta` | `routes/_chat.settings.beta.tsx` | Not Started |
| R19 | _chat.settings.browser | `/settings/browser` | `routes/_chat.settings.browser.tsx` | Not Started |
| R20 | _chat.settings.chat | `/settings/chat` | `routes/_chat.settings.chat.tsx` | Not Started |
| R21 | _chat.settings.connections | `/settings/connections` | `routes/_chat.settings.connections.tsx` | Not Started |
| R22 | _chat.settings.devices | `/settings/devices` | `routes/_chat.settings.devices.tsx` | Not Started |
| R23 | _chat.settings.diagnostics | `/settings/diagnostics` | `routes/_chat.settings.diagnostics.tsx` | Not Started |
| R24 | _chat.settings.diffs | `/settings/diffs` | `routes/_chat.settings.diffs.tsx` | Not Started |
| R25 | _chat.settings.general | `/settings/general` | `routes/_chat.settings.general.tsx` | Not Started |
| R26 | _chat.settings.integrations | `/settings/integrations` | `routes/_chat.settings.integrations.tsx` | Not Started |
| R27 | _chat.settings.keybindings | `/settings/keybindings` | `routes/_chat.settings.keybindings.tsx` | Not Started |
| R28 | _chat.settings.labs | `/settings/labs` | `routes/_chat.settings.labs.tsx` | Not Started |
| R29 | _chat.settings.maintenance | `/settings/maintenance` | `routes/_chat.settings.maintenance.tsx` | Not Started |
| R30 | _chat.settings.open-source-licenses | `/settings/open-source-licenses` | `routes/_chat.settings.open-source-licenses.tsx` | Not Started |
| R31 | _chat.settings.projects | `/settings/projects` | `routes/_chat.settings.projects.tsx` | Not Started |
| R32 | _chat.settings.providers | `/settings/providers` | `routes/_chat.settings.providers.tsx` | Not Started |
| R33 | _chat.settings.scheduled-tasks | `/settings/scheduled-tasks` | `routes/_chat.settings.scheduled-tasks.tsx` | Not Started |
| R34 | _chat.settings.secrets | `/settings/secrets` | `routes/_chat.settings.secrets.tsx` | Not Started |
| R35 | _chat.settings.snap-shot | `/settings/snap-shot` | `routes/_chat.settings.snap-shot.tsx` | Not Started |
| R36 | _chat.settings.source-control | `/settings/source-control` | `routes/_chat.settings.source-control.tsx` | Not Started |
| R37 | _chat.settings.storage | `/settings/storage` | `routes/_chat.settings.storage.tsx` | Not Started |
| R38 | _chat.settings.threads | `/settings/threads` | `routes/_chat.settings.threads.tsx` | Not Started |
| R39 | _chat.settings.tools | `/settings/tools` | `routes/_chat.settings.tools.tsx` | Not Started |
| R40 | _chat.settings | `/settings` | `routes/_chat.settings.tsx` | Not Started |
| R41 | _chat.settings.voice | `/settings/voice` | `routes/_chat.settings.voice.tsx` | Not Started |
| R42 | _chat.settings.worktrees | `/settings/worktrees` | `routes/_chat.settings.worktrees.tsx` | Not Started |
| R43 | _chat | `(chat layout)` | `routes/_chat.tsx` | Not Started |
| R44 | _chat.usage | `/usage` | `routes/_chat.usage.tsx` | Not Started |
| R45 | _chat.workflows | `/workflows` | `routes/_chat.workflows.tsx` | Not Started |
| R46 | approve-agent | `/approve-agent` | `routes/approve-agent.tsx` | Not Started |
| R47 | connect-agent | `/connect-agent` | `routes/connect-agent.tsx` | Not Started |
| R48 | connect | `/connect` | `routes/connect.tsx` | Not Started |
| R49 | guest | `/guest` | `routes/guest.tsx` | Not Started |
| R50 | pair | `/pair` | `routes/pair.tsx` | Not Started |
| R51 | projects.$projectKey | `/projects/:projectKey` | `routes/projects.$projectKey.tsx` | Not Started |
| R52 | threads.$environmentId.$threadId | `/threads/:environmentId/:threadId` | `routes/threads.$environmentId.$threadId.tsx` | Not Started |
| R53 | welcome | `/welcome` | `routes/welcome.tsx` | Not Started |

## Native Android screens

| ID | Name | Source | State |
|---|---|---|---|
| N01 | AddConnectionActivity | `app/src/main/java/app/buddy/assistant/AddConnectionActivity.java` | Not Started |
| N02 | AppPermissionsActivity | `app/src/main/java/app/buddy/assistant/AppPermissionsActivity.java` | Not Started |
| N03 | AssistActivity | `app/src/main/java/app/buddy/assistant/AssistActivity.java` | Not Started |
| N04 | BackgroundActivity | `app/src/main/java/app/buddy/assistant/BackgroundActivity.java` | Not Started |
| N05 | BackupActivity | `app/src/main/java/app/buddy/assistant/BackupActivity.java` | Not Started |
| N06 | BrowserActivity | `app/src/main/java/app/buddy/assistant/BrowserActivity.java` | Not Started |
| N07 | ChatActivity | `app/src/main/java/app/buddy/assistant/ChatActivity.java` | Not Started |
| N08 | CheckActivity | `app/src/main/java/app/buddy/assistant/CheckActivity.java` | Not Started |
| N09 | ConnectionActivity | `app/src/main/java/app/buddy/assistant/ConnectionActivity.java` | Not Started |
| N10 | FilesActivity | `app/src/main/java/app/buddy/assistant/FilesActivity.java` | Not Started |
| N11 | GitHubActivity | `app/src/main/java/app/buddy/assistant/GitHubActivity.java` | Not Started |
| N12 | MainActivity | `app/src/main/java/app/buddy/assistant/MainActivity.java` | Not Started |
| N13 | McpServersActivity | `app/src/main/java/app/buddy/assistant/McpServersActivity.java` | Not Started |
| N14 | MonitorActivity | `app/src/main/java/app/buddy/assistant/MonitorActivity.java` | Not Started |
| N15 | NishActivity | `app/src/main/java/app/buddy/assistant/NishActivity.java` | Not Started |
| N16 | NishBackupActivity | `app/src/main/java/app/buddy/assistant/NishBackupActivity.java` | Not Started |
| N17 | NishHealthActivity | `app/src/main/java/app/buddy/assistant/NishHealthActivity.java` | Not Started |
| N18 | NishHubActivity | `app/src/main/java/app/buddy/assistant/NishHubActivity.java` | Not Started |
| N19 | OnPhoneActivity | `app/src/main/java/app/buddy/assistant/OnPhoneActivity.java` | Not Started |
| N20 | OnboardingActivity | `app/src/main/java/app/buddy/assistant/OnboardingActivity.java` | Not Started |
| N21 | OtherDevicesActivity | `app/src/main/java/app/buddy/assistant/OtherDevicesActivity.java` | Not Started |
| N22 | PhoneToolActivity | `app/src/main/java/app/buddy/assistant/PhoneToolActivity.java` | Not Started |
| N23 | RoutinesActivity | `app/src/main/java/app/buddy/assistant/RoutinesActivity.java` | Not Started |
| N24 | RulesActivity | `app/src/main/java/app/buddy/assistant/RulesActivity.java` | Not Started |
| N25 | SchedulesActivity | `app/src/main/java/app/buddy/assistant/SchedulesActivity.java` | Not Started |
| N26 | SearchActivity | `app/src/main/java/app/buddy/assistant/SearchActivity.java` | Not Started |
| N27 | SetupActivity | `app/src/main/java/app/buddy/assistant/SetupActivity.java` | Not Started |
| N28 | ShareActivity | `app/src/main/java/app/buddy/assistant/ShareActivity.java` | Not Started |
| N29 | ShortcutActivity | `app/src/main/java/app/buddy/assistant/ShortcutActivity.java` | Not Started |
| N30 | SignInActivity | `app/src/main/java/app/buddy/assistant/SignInActivity.java` | Not Started |
| N31 | SkillsActivity | `app/src/main/java/app/buddy/assistant/SkillsActivity.java` | Not Started |
| N32 | StepsActivity | `app/src/main/java/app/buddy/assistant/StepsActivity.java` | Not Started |
| N33 | StorageActivity | `app/src/main/java/app/buddy/assistant/StorageActivity.java` | Not Started |
| N34 | TerminalActivity | `app/src/main/java/app/buddy/assistant/TerminalActivity.java` | Not Started |
| N35 | ToolsActivity | `app/src/main/java/app/buddy/assistant/ToolsActivity.java` | Not Started |
| N36 | TranscriptActivity | `app/src/main/java/app/buddy/assistant/TranscriptActivity.java` | Not Started |
| N37 | WaitingActivity | `app/src/main/java/app/buddy/assistant/WaitingActivity.java` | Not Started |
| N38 | WakeActivity | `app/src/main/java/app/buddy/assistant/WakeActivity.java` | Not Started |

## Shared primitives

| ID | Name | Source | State |
|---|---|---|---|
| P01 | alert | `components/ui/alert.tsx` | Not Started |
| P02 | alert-dialog | `components/ui/alert-dialog.tsx` | Not Started |
| P03 | autocomplete | `components/ui/autocomplete.tsx` | Not Started |
| P04 | badge | `components/ui/badge.tsx` | Not Started |
| P05 | button | `components/ui/button.tsx` | Not Started |
| P06 | calendar | `components/ui/calendar.tsx` | Not Started |
| P07 | checkbox | `components/ui/checkbox.tsx` | Not Started |
| P08 | closing-positioner | `components/ui/closing-positioner.tsx` | Not Started |
| P09 | collapsible | `components/ui/collapsible.tsx` | Not Started |
| P10 | collapsible-section-header | `components/ui/collapsible-section-header.tsx` | Not Started |
| P11 | color-picker | `components/ui/color-picker.tsx` | Not Started |
| P12 | combobox | `components/ui/combobox.tsx` | Not Started |
| P13 | command | `components/ui/command.tsx` | Not Started |
| P14 | dialog | `components/ui/dialog.tsx` | Not Started |
| P15 | discovery-list | `components/ui/discovery-list.tsx` | Not Started |
| P16 | draft-input | `components/ui/draft-input.tsx` | Not Started |
| P17 | empty | `components/ui/empty.tsx` | Not Started |
| P18 | group | `components/ui/group.tsx` | Not Started |
| P19 | input | `components/ui/input.tsx` | Not Started |
| P20 | input-group | `components/ui/input-group.tsx` | Not Started |
| P21 | kbd | `components/ui/kbd.tsx` | Not Started |
| P22 | label | `components/ui/label.tsx` | Not Started |
| P23 | menu | `components/ui/menu.tsx` | Not Started |
| P24 | middle-truncate | `components/ui/middle-truncate.tsx` | Not Started |
| P25 | number-field | `components/ui/number-field.tsx` | Not Started |
| P26 | open-popups | `components/ui/open-popups.tsx` | Not Started |
| P27 | panel-tab-close-button | `components/ui/panel-tab-close-button.tsx` | Not Started |
| P28 | picker-row-content | `components/ui/picker-row-content.tsx` | Not Started |
| P29 | popover | `components/ui/popover.tsx` | Not Started |
| P30 | preview-card | `components/ui/preview-card.tsx` | Not Started |
| P31 | qr-code | `components/ui/qr-code.tsx` | Not Started |
| P32 | radio-group | `components/ui/radio-group.tsx` | Not Started |
| P33 | refresh-icon | `components/ui/refresh-icon.tsx` | Not Started |
| P34 | scroll-area | `components/ui/scroll-area.tsx` | Not Started |
| P35 | select | `components/ui/select.tsx` | Not Started |
| P36 | separator | `components/ui/separator.tsx` | Not Started |
| P37 | shared-tooltip | `components/ui/shared-tooltip.tsx` | Not Started |
| P38 | sheet | `components/ui/sheet.tsx` | Not Started |
| P39 | sidebar | `components/ui/sidebar.tsx` | Not Started |
| P40 | skeleton | `components/ui/skeleton.tsx` | Not Started |
| P41 | spinner | `components/ui/spinner.tsx` | Not Started |
| P42 | standalone-page | `components/ui/standalone-page.tsx` | Not Started |
| P43 | switch | `components/ui/switch.tsx` | Not Started |
| P44 | table | `components/ui/table.tsx` | Not Started |
| P45 | textarea | `components/ui/textarea.tsx` | Not Started |
| P46 | toast | `components/ui/toast.tsx` | Not Started |
| P47 | toggle | `components/ui/toggle.tsx` | Not Started |
| P48 | toggle-group | `components/ui/toggle-group.tsx` | Not Started |
| P49 | tooltip | `components/ui/tooltip.tsx` | Not Started |
| P50 | wizard | `components/ui/wizard.tsx` | Not Started |

## Overlays

| ID | Kind | Source (under `engine/apps/web/src/`) | State |
|---|---|---|---|
| O001 | Dialog | `components/AddProjectToMachineDialog.tsx` | Not Started |
| O002 | Dialog | `components/CommandPaletteContent.tsx` | Not Started |
| O003 | Dialog | `components/ConfirmDialogHost.tsx` | Not Started |
| O004 | Dialog | `components/CustomSnoozeDialog.tsx` | Not Started |
| O005 | Dialog | `components/DevReplayHost.tsx` | Not Started |
| O006 | Dialog | `components/GitActionsControl.tsx` | Not Started |
| O007 | Dialog | `components/HistorySwipeNavigation.tsx` | Not Started |
| O008 | Dialog | `components/PullRequestThreadDialog.tsx` | Not Started |
| O009 | Dialog | `components/SavedViewsMenu.tsx` | Not Started |
| O010 | Dialog | `components/ThreadGroupDialog.tsx` | Not Started |
| O011 | Dialog | `components/WorktreeLayoutApprovalDialogHost.tsx` | Not Started |
| O012 | Dialog | `components/chat/BackgroundWorkDetails.tsx` | Not Started |
| O013 | Dialog | `components/chat/ChatOverlayHosts.tsx` | Not Started |
| O014 | Dialog | `components/chat/ComposerAttachmentStrip.tsx` | Not Started |
| O015 | Dialog | `components/chat/ComposerPendingUserInputPanel.tsx` | Not Started |
| O016 | Dialog | `components/chat/ComposerStashMenu.tsx` | Not Started |
| O017 | Dialog | `components/chat/ExpandedImageDialog.tsx` | Not Started |
| O018 | Dialog | `components/chat/GuestShareControls.tsx` | Not Started |
| O019 | Dialog | `components/chat/HtmlRenderDialog.tsx` | Not Started |
| O020 | Dialog | `components/chat/LinkRequestCard.tsx` | Not Started |
| O021 | Dialog | `components/chat/McpSignInDialog.tsx` | Not Started |
| O022 | Dialog | `components/chat/NativeChildWorkDialog.tsx` | Not Started |
| O023 | Dialog | `components/chat/ProposedPlanCard.tsx` | Not Started |
| O024 | Dialog | `components/chat/ThreadDetailsCard.tsx` | Not Started |
| O025 | Dialog | `components/chat/ThreadDetailsPrRow.tsx` | Not Started |
| O026 | Dialog | `components/chat/ThreadHandoffDialog.tsx` | Not Started |
| O027 | Dialog | `components/chat/ThreadWorkspaceDialog.tsx` | Not Started |
| O028 | Dialog | `components/chat/VoiceInputSetup.tsx` | Not Started |
| O029 | Dialog | `components/clerk/RemoveT3ConnectEnvironmentDialog.tsx` | Not Started |
| O030 | Dialog | `components/cloud/ConnectOnboardingDialog.tsx` | Not Started |
| O031 | Dialog | `components/cloud/RelayClientInstallDialog.tsx` | Not Started |
| O032 | Dialog | `components/desktop/SshPasswordPromptDialog.tsx` | Not Started |
| O033 | Dialog | `components/device/DevicePanel.tsx` | Not Started |
| O034 | Dialog | `components/files/EpubMediaDialog.tsx` | Not Started |
| O035 | Dialog | `components/files/RenderedMarkdownFind.tsx` | Not Started |
| O036 | Dialog | `components/issue/IssueThreadLinks.tsx` | Not Started |
| O037 | Dialog | `components/mcp/UseInAnotherAppDialog.tsx` | Not Started |
| O038 | Dialog | `components/nish/Extensions.tsx` | Not Started |
| O039 | Dialog | `components/nish/ModelSheet.tsx` | Not Started |
| O040 | Dialog | `components/nish/PlusSheet.tsx` | Not Started |
| O041 | Dialog | `components/projectScriptEditor.tsx` | Not Started |
| O042 | Dialog | `components/pullRequest/LinkPullRequestDialog.tsx` | Not Started |
| O043 | Dialog | `components/pullRequest/PullRequestStackMenu.tsx` | Not Started |
| O044 | Dialog | `components/pullRequest/PullRequestThreadLinks.tsx` | Not Started |
| O045 | Dialog | `components/pullRequest/PullRequestsColumn.tsx` | Not Started |
| O046 | Dialog | `components/pullRequest/guide/GuideTour.tsx` | Not Started |
| O047 | Dialog | `components/settings/AddCodexAccountDialog.tsx` | Not Started |
| O048 | Dialog | `components/settings/AddEnvironmentDialog.tsx` | Not Started |
| O049 | Dialog | `components/settings/AddProviderInstanceDialog.tsx` | Not Started |
| O050 | Dialog | `components/settings/AddUsageLimitSourceDialog.tsx` | Not Started |
| O051 | Dialog | `components/settings/AuthorizedClientsSettings.tsx` | Not Started |
| O052 | Dialog | `components/settings/BackgroundActivitySettings.tsx` | Not Started |
| O053 | Dialog | `components/settings/BrowserImportWizard.tsx` | Not Started |
| O054 | Dialog | `components/settings/ChatGptAccountPicker.tsx` | Not Started |
| O055 | Dialog | `components/settings/ChatGptWelcomeCoordinator.tsx` | Not Started |
| O056 | Dialog | `components/settings/CloudVoiceConfiguration.tsx` | Not Started |
| O057 | Dialog | `components/settings/ConnectionsSettings.tsx` | Not Started |
| O058 | Dialog | `components/settings/DatabaseStorageNotice.tsx` | Not Started |
| O059 | Dialog | `components/settings/DeviceHostEditor.tsx` | Not Started |
| O060 | Dialog | `components/settings/EasDeviceHostEditor.tsx` | Not Started |
| O061 | Dialog | `components/settings/IntegrationsSettings.tsx` | Not Started |
| O062 | Dialog | `components/settings/LabsSettingsPanel.tsx` | Not Started |
| O063 | Dialog | `components/settings/LinkSeveralEnvironments.tsx` | Not Started |
| O064 | Dialog | `components/settings/LinkedEnvironmentsSettings.tsx` | Not Started |
| O065 | Dialog | `components/settings/LocalEnvironmentSetting.tsx` | Not Started |
| O066 | Dialog | `components/settings/McpServerDialog.tsx` | Not Started |
| O067 | Dialog | `components/settings/ProjectIconPickerDialog.tsx` | Not Started |
| O068 | Dialog | `components/settings/ProjectRepositoriesSettings.tsx` | Not Started |
| O069 | Dialog | `components/settings/ReadAloudKeyDialog.tsx` | Not Started |
| O070 | Dialog | `components/settings/RenameEnvironmentDialog.tsx` | Not Started |
| O071 | Dialog | `components/settings/RevokeConnectDeviceDialog.tsx` | Not Started |
| O072 | Dialog | `components/settings/ScheduledTasksSettings.tsx` | Not Started |
| O073 | Dialog | `components/settings/SecretProviderDialog.tsx` | Not Started |
| O074 | Dialog | `components/settings/SecretsSettings.tsx` | Not Started |
| O075 | Dialog | `components/settings/SettingsSidebarNav.tsx` | Not Started |
| O076 | Dialog | `components/settings/SidebarRowLayoutRow.tsx` | Not Started |
| O077 | Dialog | `components/settings/SimlockDeviceHostEditor.tsx` | Not Started |
| O078 | Dialog | `components/settings/SnapShotSetupDialog.tsx` | Not Started |
| O079 | Dialog | `components/settings/TextGeneratorsSettings.tsx` | Not Started |
| O080 | Dialog | `components/settings/ThemeEditorPanel.tsx` | Not Started |
| O081 | Dialog | `components/settings/ThemeImportDialog.tsx` | Not Started |
| O082 | Dialog | `components/settings/ThemeSearchSection.tsx` | Not Started |
| O083 | Dialog | `components/settings/ThemeSettings.tsx` | Not Started |
| O084 | Dialog | `components/settings/ToolsSettingsPanel.tsx` | Not Started |
| O085 | Dialog | `components/settings/UpdateTrackSwitchDialog.tsx` | Not Started |
| O086 | Dialog | `components/settings/UsageProviderSettings.tsx` | Not Started |
| O087 | Dialog | `components/sidebar/UpdateEverythingDialog.tsx` | Not Started |
| O088 | Dialog | `components/ui/wizard.tsx` | Not Started |
| O089 | Dialog | `components/usage/UsageAccessDialog.tsx` | Not Started |
| O090 | Dialog | `components/usage/UsageLimits.tsx` | Not Started |
| O091 | Dialog | `components/usage/UsageModelDialog.tsx` | Not Started |
| O092 | Dialog | `components/usage/UsagePriceOverrides.tsx` | Not Started |
| O093 | Sheet | `components/RightPanelSheet.tsx` | Not Started |
| O094 | Sheet | `components/nish/Extensions.tsx` | Not Started |
| O095 | Sheet | `components/nish/TurnDetails.tsx` | Not Started |
| O096 | Menu | `components/BranchToolbar.tsx` | Not Started |
| O097 | Menu | `components/ComposerContextPermissions.tsx` | Not Started |
| O098 | Menu | `components/DiffPanel.tsx` | Not Started |
| O099 | Menu | `components/GitActionsControl.tsx` | Not Started |
| O100 | Menu | `components/ProjectScriptsControl.tsx` | Not Started |
| O101 | Menu | `components/RightPanelTabs.tsx` | Not Started |
| O102 | Menu | `components/SavedViewsMenu.tsx` | Not Started |
| O103 | Menu | `components/WorktreeRepositoriesControl.tsx` | Not Started |
| O104 | Menu | `components/chat/CompactComposerControlsMenu.tsx` | Not Started |
| O105 | Menu | `components/chat/ComposerAttachmentStrip.tsx` | Not Started |
| O106 | Menu | `components/chat/ComposerFooterControls.tsx` | Not Started |
| O107 | Menu | `components/chat/ComposerModelEffort.tsx` | Not Started |
| O108 | Menu | `components/chat/ComposerPendingApprovalActions.tsx` | Not Started |
| O109 | Menu | `components/chat/MarkdownTable.tsx` | Not Started |
| O110 | Menu | `components/chat/OpenInPicker.tsx` | Not Started |
| O111 | Menu | `components/chat/ProposedPlanCard.tsx` | Not Started |
| O112 | Menu | `components/chat/ThreadDetailsPanel.tsx` | Not Started |
| O113 | Menu | `components/chat/ThreadRelationshipsControl.tsx` | Not Started |
| O114 | Menu | `components/chat/ThreadRepositorySections.tsx` | Not Started |
| O115 | Menu | `components/chat/TraitsPicker.tsx` | Not Started |
| O116 | Menu | `components/device/DeviceControlsRail.tsx` | Not Started |
| O117 | Menu | `components/files/FileBreadcrumbs.tsx` | Not Started |
| O118 | Menu | `components/issue/IssueCommentComposer.tsx` | Not Started |
| O119 | Menu | `components/issue/IssueDetailPanel.tsx` | Not Started |
| O120 | Menu | `components/issue/IssueListFilterPickers.tsx` | Not Started |
| O121 | Menu | `components/issue/IssuesPage.tsx` | Not Started |
| O122 | Menu | `components/nish/TopBar.tsx` | Not Started |
| O123 | Menu | `components/preview/PreviewMoreMenu.tsx` | Not Started |
| O124 | Menu | `components/pullRequest/PullRequestActionsMenu.tsx` | Not Started |
| O125 | Menu | `components/pullRequest/PullRequestCodeTab.tsx` | Not Started |
| O126 | Menu | `components/pullRequest/PullRequestCompactFilterMenu.tsx` | Not Started |
| O127 | Menu | `components/pullRequest/PullRequestDetailActions.tsx` | Not Started |
| O128 | Menu | `components/pullRequest/PullRequestListFilters.tsx` | Not Started |
| O129 | Menu | `components/pullRequest/PullRequestStackMenu.tsx` | Not Started |
| O130 | Menu | `components/pullRequest/PullRequestStackPopover.tsx` | Not Started |
| O131 | Menu | `components/pullRequest/PullRequestSummaryTab.tsx` | Not Started |
| O132 | Menu | `components/pullRequest/ThreadPullRequestsPanel.tsx` | Not Started |
| O133 | Menu | `components/settings/ConnectionsSettings.tsx` | Not Started |
| O134 | Menu | `components/settings/DeviceSourcesSettings.tsx` | Not Started |
| O135 | Menu | `components/settings/EnvironmentsMap.tsx` | Not Started |
| O136 | Menu | `components/settings/IntegrationsSettings.tsx` | Not Started |
| O137 | Menu | `components/settings/KeybindingsSettings.tsx` | Not Started |
| O138 | Menu | `components/settings/ModelCatalogToolbar.tsx` | Not Started |
| O139 | Menu | `components/settings/ProjectActionsSettings.tsx` | Not Started |
| O140 | Menu | `components/settings/SavedEnvironmentRows.tsx` | Not Started |
| O141 | Menu | `components/settings/ScheduledTasksSettings.tsx` | Not Started |
| O142 | Menu | `components/settings/SettingsScopeSentence.tsx` | Not Started |
| O143 | Menu | `components/settings/SidebarNavigationSettings.tsx` | Not Started |
| O144 | Menu | `components/settings/SidebarRowLayoutRow.tsx` | Not Started |
| O145 | Menu | `components/settings/SnapShotSettings.tsx` | Not Started |
| O146 | Menu | `components/settings/TextGeneratorsSettings.tsx` | Not Started |
| O147 | Menu | `components/settings/ThreadDetailsItemsRow.tsx` | Not Started |
| O148 | Menu | `components/sidebar/SidebarThreadGroup.tsx` | Not Started |
| O149 | Menu | `components/sidebar/SidebarThreadHeader.tsx` | Not Started |
| O150 | Menu | `components/sidebar/SidebarThreadRow.tsx` | Not Started |
| O151 | Menu | `components/ui/menu.tsx` | Not Started |
| O152 | Menu | `components/usage/UsagePage.tsx` | Not Started |
| O153 | Menu | `components/usage/UsagePriceOverrides.tsx` | Not Started |
| O154 | Popover | `components/CustomSnoozeDialog.tsx` | Not Started |
| O155 | Popover | `components/GitActionsControl.tsx` | Not Started |
| O156 | Popover | `components/ThreadTerminalDrawer.tsx` | Not Started |
| O157 | Popover | `components/chat/AssistantCitationChip.tsx` | Not Started |
| O158 | Popover | `components/chat/ComposerBannerStack.tsx` | Not Started |
| O159 | Popover | `components/chat/ProviderModelPicker.tsx` | Not Started |
| O160 | Popover | `components/chat/SecretRequestCard.tsx` | Not Started |
| O161 | Popover | `components/chat/SnapShotAttachmentDetails.tsx` | Not Started |
| O162 | Popover | `components/chat/ThreadActivityBanners.tsx` | Not Started |
| O163 | Popover | `components/chat/ThreadDetailsCard.tsx` | Not Started |
| O164 | Popover | `components/chat/TimelinePendingApprovalRow.tsx` | Not Started |
| O165 | Popover | `components/chat/TimelineWorkGroupRows.tsx` | Not Started |
| O166 | Popover | `components/chat/UserMessageContextChips.tsx` | Not Started |
| O167 | Popover | `components/chat/useAutoBalanceUpdateBanner.tsx` | Not Started |
| O168 | Popover | `components/contextChipParts.tsx` | Not Started |
| O169 | Popover | `components/device/DevicePanel.tsx` | Not Started |
| O170 | Popover | `components/device/DeviceToolVersions.tsx` | Not Started |
| O171 | Popover | `components/projectScriptEditor.tsx` | Not Started |
| O172 | Popover | `components/pullRequest/PullRequestBaseBranch.tsx` | Not Started |
| O173 | Popover | `components/pullRequest/PullRequestChecksPopover.tsx` | Not Started |
| O174 | Popover | `components/pullRequest/PullRequestComposer.tsx` | Not Started |
| O175 | Popover | `components/pullRequest/PullRequestMarkdownTextarea.tsx` | Not Started |
| O176 | Popover | `components/pullRequest/PullRequestReactions.tsx` | Not Started |
| O177 | Popover | `components/settings/AuthorizedClientsSettings.tsx` | Not Started |
| O178 | Popover | `components/settings/DeviceSourcesSettings.tsx` | Not Started |
| O179 | Popover | `components/settings/EnvironmentsMap.tsx` | Not Started |
| O180 | Popover | `components/settings/KeybindingsSettings.tsx` | Not Started |
| O181 | Popover | `components/settings/MobileAppSettingsRow.tsx` | Not Started |
| O182 | Popover | `components/settings/ProviderAccentColorPicker.tsx` | Not Started |
| O183 | Popover | `components/settings/ProviderInstanceCard.tsx` | Not Started |
| O184 | Popover | `components/settings/SettingInheritance.tsx` | Not Started |
| O185 | Popover | `components/settings/ThemeColorPicker.tsx` | Not Started |
| O186 | Popover | `components/sidebar/SidebarHostPressureWarning.tsx` | Not Started |
| O187 | Popover | `components/sidebar/SidebarUpdateCapsule.tsx` | Not Started |
| O188 | Popover | `components/sidebar/SidebarUpdatePill.tsx` | Not Started |
| O189 | Popover | `components/usage/UsageLimitsPooled.tsx` | Not Started |
| O190 | Popover | `components/usage/UsagePage.tsx` | Not Started |
