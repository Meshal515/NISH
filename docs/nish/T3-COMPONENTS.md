# What T3 still draws: every component, phone and PC

Taken 2026-12-18 on branch `claude/awesome-hamilton-w51lnv`, from the branded build (the one the release
workflows make). This count is of components, not screenshots.

## How it was counted

1. **Every file.** All 715 component files under `apps/web/src/components` (not counting `components/nish`)
   were read for the 2,027 components they declare. Each file got one status:
   - **NISH**: NISH's own code (`components/nish`, routes).
   - **NISH-edited**: a T3 file NISH changed (a `data-nish` mark, a NISH import, Arabic-aware code). 60 files.
   - **NISH-styled**: a T3 file NISH did not change, but `nish.css` / `kit.css` has rules that reach it, or the
     release build patches it. 58 files. The structure is still T3's; only colours, sizes and shapes are NISH's.
   - **T3**: nothing of NISH reaches it. 597 files.
2. **Every screen.** A browser opened 43 screens at PC size (1440×900) and phone size (411×834, with the
   Android bridge). The screens were home, a chat, a new chat, the 6 NISH pages, all 23 settings pages, issues,
   pull requests, usage, welcome, the command palette, add project, the chat menu, the model picker, the
   composer's plus menu, and the right panel's details, terminal and panel. React's own tree was read on each
   screen. Each visible element on screen was credited to the component that draws it, weighted by its area on
   screen (capped at 200×200 px per element, so a full-page wrapper does not drown out the rows inside it).
3. **The rest.** A file whose components were never mounted on any of those screens needs a state the crawl
   does not create: a dialog, an error, a PR's detail, a file preview, a device, an update pill. Those are
   listed by folder at the end.

The scripts (written for a scratch folder; change the paths at the top before running again) and the raw result are in `docs/nish/census/` (`static.py` → `refine.py` → `names.py` → the
crawl `census.cjs` → `analyze2.py`; `results.json` is the ranked output).

## The totals

| | PC | Phone |
|---|---|---|
| Component files drawing on the 43 screens | 112 | 96 |
| Drawn by T3 alone | 51 files, 10% of the area | 35 files, 11% of the area |
| T3 structure under NISH's CSS | 27 files, 31% of the area | 26 files, 47% of the area |
| NISH's own, or T3 files NISH changed | 33 files, 58% | 34 files, 39% |
| T3 files with a look that never appeared (other states) | 384, about 105,000 lines | same files |

The phone reads less T3 than it is. Almost half of what is on a phone screen is T3's structure in NISH's
colours: settings' frame, dialogs, the composer's shell, buttons, inputs.

## The order to replace them

The order goes by what a person sees most: area × how many screens. A shared part comes before the screens
built from it, because replacing it reaches those 384 unseen files too.

1. **Settings' frame**, on all 23 settings pages and both forms: `settingsLayout`, `SettingsGroup`,
   `WorkspacePageContainer`, `WorkspacePageHeader`, `PageEmptyState`, `SettingsScopeSentence`/`Notice`,
   `FoldedSettingsSection`, `AnimatedHeight`. This is the largest area T3 still owns.
2. **The command palette and add-project** (the screen that started this count): `ui/command`,
   `picker-row-content` (100 rows), `autocomplete`, `kbd`, `CommandPaletteResults`, `DraftProjectName`,
   `middle-truncate`.
3. **The shared parts**: `ui/dialog` (26 screens), `popover`, `select`, `menu`, `combobox`, `input`,
   `input-group`, `button`, `badge`, `collapsible`, `toggle`/`toggle-group`, `shared-tooltip`, `tooltip`.
4. **PC's top bar and frame**: `Sidebar` (PC's frame, on every screen), `PanelLayoutControls`,
   `WorkspaceTitlebarControls`, `ChatHeader`, `WorkspaceBreadcrumb`, `BranchToolbar`. (`T3Wordmark` is
   still mounted, but the release build draws NISH's mark in it.)
5. **The chat**: `ChatCanvas`, `ComposerSurface`, `ComposerPromptEditorTiptap`, `ComposerControl`,
   `ComposerContextLabel`, `AssistantCitationSource`, `ProviderInstanceIcon`, `ModelPickerContent`/`Sidebar`.
6. **The right panel (PC)**: `ThreadDetailsSection`, `ThreadDetailsControl`, `ThreadRelationshipsControl`,
   `PreviewPanelShell`, `PersistentThreadTerminals`, `OpenInPicker`, `GitActionsControl`,
   `RightPanelResizeHandle`.
7. **Settings pages, most T3 first**: source control, scheduled tasks, diagnostics (`ResourceTelemetry…`),
   archived, connections (`EnvironmentsMap`), access (`SessionPermissions`, `AuthorizedClients…`), projects,
   labs/beta, keybindings, devices, storage/maintenance.
8. **Welcome** (29% T3 on PC): `WelcomeAgentSetup`, `ProviderPackageIcon`, `AcpRegistryIcon`.
9. **Issues and pull requests** (19–29% T3 on screen, plus 56 pull-request files and 7 issue files never seen).
10. **States the crawl never reached**, by size: settings' inner panels (80 files: voice, providers, theme
    editor), chat cards and panels (77: subagents, image annotation, link and secret requests), file viewers
    (31: PDF, table, spreadsheet, Office, EPUB; these are Beta 55's cards), workflows (9), sidebar update pills
    (17), device (11), preview (10), usage (6), auth pages (3), the account pages still named for T3 Connect
    (5, `clerk/`), and the rest in the table below.

## The lists

### PC (1440×900): drawn by T3 alone, largest first

| # | File | Screens | Seen on |
|---|---|---|---|
| 1 | `Sidebar.tsx` | 43 | home, thread, draft, nish-account |
| 2 | `WorkspacePageContainer.tsx` | 24 | issues, pull-requests, settings-keybindings, settings-projects |
| 3 | `settings/SourceControlSettings.tsx` | 1 | settings-source-control |
| 4 | `PageEmptyState.tsx` | 3 | settings-scheduled-tasks, settings-archived, settings-projects |
| 5 | `settings/ResourceTelemetryDiagnostics.tsx` | 1 | settings-diagnostics |
| 6 | `ui/picker-row-content.tsx` | 2 | palette, add-project |
| 7 | `settings/LabsSettingsPanel.tsx` | 2 | settings-beta, settings-labs |
| 8 | `AnimatedHeight.tsx` | 2 | settings-maintenance, settings-storage |
| 9 | `chat/ThreadDetailsSection.tsx` | 1 | right-details |
| 10 | `ui/shared-tooltip.tsx` | 17 | right-panel, home, draft, add-project |
| 11 | `onboarding/WelcomeAgentSetup.tsx` | 1 | welcome |
| 12 | `settings/EnvironmentsMap.tsx` | 1 | settings-connections |
| 13 | `settings/SessionPermissions.tsx` | 1 | settings-access |
| 14 | `preview/PreviewPanelShell.tsx` | 1 | right-panel |
| 15 | `chat/PanelLayoutControls.tsx` | 13 | right-panel, home, thread, draft |
| 16 | `ui/collapsible.tsx` | 5 | settings-browser, settings-chat, settings-integrations, welcome |
| 17 | `chat/ThreadDetailsControl.tsx` | 1 | right-details |
| 18 | `chat/ThreadRelationshipsControl.tsx` | 1 | right-details |
| 19 | `settings/KeybindingsSettings.tsx` | 1 | settings-keybindings |
| 20 | `chat/ComposerControl.tsx` | 11 | draft, home, add-project, palette |
| 21 | `chat/AssistantCitationSource.tsx` | 7 | thread, thread-menu, model-picker, composer-plus |
| 22 | `settings/DeviceSourcesSettings.tsx` | 1 | settings-devices |
| 23 | `settings/EnvironmentsMapDetails.tsx` | 1 | settings-connections |
| 24 | `ui/kbd.tsx` | 26 | palette, settings-keybindings, add-project, right-panel |
| 25 | `WorkspacePageHeader.tsx` | 2 | pull-requests, issues |
| 26 | `settings/SettingsScopeNotice.tsx` | 1 | settings-projects |
| 27 | `PersistentThreadTerminals.tsx` | 1 | right-terminal |
| 28 | `ui/autocomplete.tsx` | 2 | add-project, palette |
| 29 | `Icons.tsx` | 44 | model-picker, settings-providers, issues, pull-requests |
| 30 | `chat/ModelPickerContent.tsx` | 1 | model-picker |
| 31 | `settings/ProjectsSettings.tsx` | 1 | settings-projects |
| 32 | `ui/closing-positioner.tsx` | 1 | model-picker |
| 33 | `settings/FoldedSettingsSection.tsx` | 1 | settings-access |
| 34 | `settings/ProjectActionsList.tsx` | 1 | settings-projects |
| 35 | `CommandPaletteResults.tsx` | 1 | add-project |
| 36 | `ui/middle-truncate.tsx` | 11 | right-details, draft, home, thread |
| 37 | `settings/AuthorizedClientsSettings.tsx` | 1 | settings-access |
| 38 | `settings/StorageSettings.tsx` | 2 | settings-maintenance, settings-storage |
| 39 | `chat/OpenInPicker.tsx` | 1 | right-details |
| 40 | `GitActionsControl.tsx` | 1 | right-details |
| 41 | `ui/badge.tsx` | 4 | settings-scheduled-tasks, settings-source-control, settings-browser, settings-integrations |
| 42 | `chat/ModelPickerSidebar.tsx` | 1 | model-picker |
| 43 | `preview/RightPanelResizeHandle.tsx` | 1 | right-panel |
| 44 | `chat/DraftProjectName.tsx` | 4 | home, draft, add-project, palette |
| 45 | `settings/AboutVersionTitle.tsx` | 1 | settings-about |
| 46 | `SourceControlIconArtwork.tsx` | 4 | settings-source-control, add-project, right-details, issues |
| 47 | `chat/ProviderPackageIcon.tsx` | 1 | welcome |
| 48 | `chat/ThreadRelationshipIcon.tsx` | 1 | right-details |
| 49 | `settings/AcpRegistryIcon.tsx` | 3 | model-picker, settings-providers, welcome |
| 50 | `settings/ConnectionsSettings.tsx` | 1 | settings-access |
| 51 | `chat/ThreadActivityAnnouncer.tsx` | 11 | home, thread, draft, add-project |

### PC (1440×900): T3 parts that only NISH's CSS reaches, largest first

| # | File | Screens | Seen on |
|---|---|---|---|
| 1 | `settings/settingsLayout.tsx` | 22 | settings-general, settings-secrets, settings-beta, settings-labs |
| 2 | `chat/ChatCanvas.tsx` | 11 | home, draft, add-project, palette |
| 3 | `settings/SettingsGroup.tsx` | 22 | settings-diagnostics, settings-threads, settings-projects, settings-access |
| 4 | `ui/dialog.tsx` | 26 | settings-about, settings-access, settings-appearance, settings-archived |
| 5 | `chat/ComposerSurface.tsx` | 11 | draft, home, add-project, palette |
| 6 | `WorkspaceBreadcrumb.tsx` | 36 | home, draft, add-project, palette |
| 7 | `ComposerPromptEditorTiptap.tsx` | 11 | home, thread, draft, add-project |
| 8 | `settings/SettingsScopeSentence.tsx` | 14 | settings-diagnostics, settings-archived, settings-beta, settings-browser |
| 9 | `ui/button.tsx` | 37 | settings-keybindings, settings-scheduled-tasks, settings-projects, settings-beta |
| 10 | `ui/tooltip.tsx` | 11 | thread, thread-menu, model-picker, composer-plus |
| 11 | `chat/ChatHeader.tsx` | 11 | home, thread, draft, add-project |
| 12 | `ui/input.tsx` | 26 | add-project, palette, model-picker, settings-about |
| 13 | `ui/command.tsx` | 43 | add-project, palette, home, thread |
| 14 | `ui/combobox.tsx` | 3 | model-picker, add-project, palette |
| 15 | `ui/select.tsx` | 12 | settings-chat, settings-diffs, settings-general, settings-secrets |
| 16 | `ui/input-group.tsx` | 4 | issues, pull-requests, settings-keybindings, settings-connections |
| 17 | `ui/popover.tsx` | 7 | right-terminal, thread, thread-menu, model-picker |
| 18 | `BranchToolbar.tsx` | 1 | right-details |
| 19 | `ui/empty.tsx` | 4 | nish-vault, settings-archived, settings-projects, settings-scheduled-tasks |
| 20 | `T3Wordmark.tsx` | 5 | home, draft, add-project, palette |
| 21 | `chat/ProviderInstanceIcon.tsx` | 44 | model-picker, settings-providers, welcome, thread |
| 22 | `ComposerContextLabel.tsx` | 5 | right-details, draft, home, add-project |
| 23 | `ui/toggle.tsx` | 13 | home, thread, draft, add-project |
| 24 | `ui/toggle-group.tsx` | 13 | home, thread, draft, add-project |
| 25 | `ProjectMonogram.tsx` | 12 | settings-projects, home, thread, draft |
| 26 | `ui/menu.tsx` | 1 | model-picker |
| 27 | `chat/TimelineRowParts.tsx` | 7 | thread, thread-menu, model-picker, composer-plus |

### PC (1440×900): share of each screen T3 still draws

| Screen | T3 alone | NISH CSS over T3 |
|---|---|---|
| welcome | 29% | 1% |
| settings-source-control | 27% | 28% |
| settings-scheduled-tasks | 25% | 16% |
| settings-diagnostics | 25% | 25% |
| right-details | 24% | 23% |
| issues | 23% | 4% |
| pull-requests | 19% | 4% |
| settings-connections | 19% | 13% |
| palette | 18% | 32% |
| right-panel | 14% | 21% |
| settings-access | 13% | 33% |
| settings-projects | 13% | 33% |
| settings-archived | 12% | 12% |
| add-project | 10% | 36% |
| settings-labs | 9% | 47% |
| settings-beta | 9% | 47% |
| settings-keybindings | 8% | 48% |
| model-picker | 8% | 28% |
| settings-devices | 8% | 28% |
| settings-storage | 7% | 47% |
| settings-maintenance | 7% | 47% |
| right-terminal | 7% | 23% |
| nish-library | 6% | 0% |
| nish-canvas | 6% | 0% |
| nish-devices | 5% | 0% |
| thread-menu | 5% | 28% |
| thread | 5% | 28% |
| composer-plus | 5% | 28% |
| nish-projects | 5% | 0% |
| draft | 5% | 32% |
| nish-vault | 5% | 1% |
| home | 5% | 32% |
| usage | 4% | 6% |
| settings-integrations | 4% | 48% |
| settings-browser | 4% | 48% |
| nish-account | 4% | 0% |
| settings-chat | 4% | 48% |
| settings-appearance | 4% | 20% |
| settings-about | 4% | 39% |
| settings-diffs | 3% | 42% |
| settings-threads | 3% | 47% |
| settings-secrets | 3% | 51% |
| settings-general | 3% | 51% |
| settings-providers | 2% | 3% |

### Phone (411×834): drawn by T3 alone, largest first

| # | File | Screens | Seen on |
|---|---|---|---|
| 1 | `WorkspacePageContainer.tsx` | 24 | issues, pull-requests, settings-keybindings, settings-projects |
| 2 | `PageEmptyState.tsx` | 3 | settings-scheduled-tasks, settings-archived, settings-projects |
| 3 | `settings/SourceControlSettings.tsx` | 1 | settings-source-control |
| 4 | `settings/LabsSettingsPanel.tsx` | 2 | settings-beta, settings-labs |
| 5 | `settings/ResourceTelemetryDiagnostics.tsx` | 1 | settings-diagnostics |
| 6 | `ui/picker-row-content.tsx` | 1 | palette |
| 7 | `AnimatedHeight.tsx` | 2 | settings-maintenance, settings-storage |
| 8 | `settings/SessionPermissions.tsx` | 1 | settings-access |
| 9 | `ui/shared-tooltip.tsx` | 14 | settings-keybindings, thread, thread-menu, model-picker |
| 10 | `settings/SettingsScopeNotice.tsx` | 1 | settings-projects |
| 11 | `ui/collapsible.tsx` | 4 | settings-access, settings-browser, settings-chat, settings-integrations |
| 12 | `chat/AssistantCitationSource.tsx` | 7 | thread, thread-menu, model-picker, composer-plus |
| 13 | `settings/DeviceSourcesSettings.tsx` | 1 | settings-devices |
| 14 | `WorkspacePageHeader.tsx` | 2 | pull-requests, issues |
| 15 | `settings/FoldedSettingsSection.tsx` | 1 | settings-access |
| 16 | `settings/ProjectsSettings.tsx` | 1 | settings-projects |
| 17 | `chat/ComposerControl.tsx` | 10 | draft, thread, thread-menu, model-picker |
| 18 | `ui/autocomplete.tsx` | 1 | palette |
| 19 | `Icons.tsx` | 17 | settings-providers, welcome, issues, pull-requests |
| 20 | `settings/KeybindingsSettings.tsx` | 1 | settings-keybindings |
| 21 | `ui/kbd.tsx` | 2 | settings-keybindings, palette |
| 22 | `chat/ComposerBanner.tsx` | 1 | composer-plus |
| 23 | `device/DeviceToolsPanel.tsx` | 1 | composer-plus |
| 24 | `settings/AuthorizedClientsSettings.tsx` | 1 | settings-access |
| 25 | `settings/ProjectActionsList.tsx` | 1 | settings-projects |
| 26 | `settings/StorageSettings.tsx` | 2 | settings-maintenance, settings-storage |
| 27 | `ui/middle-truncate.tsx` | 9 | palette, thread, draft, thread-menu |
| 28 | `ui/badge.tsx` | 4 | settings-scheduled-tasks, settings-source-control, settings-browser, settings-integrations |
| 29 | `ThreadCommandSubtitle.tsx` | 1 | palette |
| 30 | `settings/AboutVersionTitle.tsx` | 1 | settings-about |
| 31 | `chat/PanelLayoutControls.tsx` | 2 | pull-requests, issues |
| 32 | `chat/DraftProjectName.tsx` | 3 | home, draft, palette |
| 33 | `SourceControlIconArtwork.tsx` | 2 | settings-source-control, issues |
| 34 | `settings/AcpRegistryIcon.tsx` | 2 | settings-providers, welcome |
| 35 | `settings/ConnectionsSettings.tsx` | 1 | settings-access |

### Phone (411×834): T3 parts that only NISH's CSS reaches, largest first

| # | File | Screens | Seen on |
|---|---|---|---|
| 1 | `settings/settingsLayout.tsx` | 22 | settings-browser, settings-integrations, settings-maintenance, settings-storage |
| 2 | `chat/ChatCanvas.tsx` | 10 | home, draft, palette, thread |
| 3 | `settings/SettingsGroup.tsx` | 22 | settings-threads, settings-diagnostics, settings-projects, settings-access |
| 4 | `ui/dialog.tsx` | 26 | composer-plus, settings-about, settings-access, settings-appearance |
| 5 | `chat/ComposerSurface.tsx` | 10 | thread, draft, thread-menu, model-picker |
| 6 | `ui/button.tsx` | 39 | settings-beta, settings-labs, settings-about, issues |
| 7 | `ui/tooltip.tsx` | 10 | thread, thread-menu, model-picker, composer-plus |
| 8 | `WorkspaceBreadcrumb.tsx` | 9 | thread, thread-menu, model-picker, composer-plus |
| 9 | `ComposerPromptEditorTiptap.tsx` | 10 | home, thread, draft, palette |
| 10 | `ui/select.tsx` | 11 | settings-browser, settings-integrations, settings-chat, settings-diffs |
| 11 | `ui/empty.tsx` | 5 | settings-connections, nish-vault, settings-archived, settings-projects |
| 12 | `ui/command.tsx` | 1 | palette |
| 13 | `ui/popover.tsx` | 7 | thread, thread-menu, model-picker, composer-plus |
| 14 | `ui/input-group.tsx` | 3 | issues, pull-requests, settings-keybindings |
| 15 | `ui/combobox.tsx` | 1 | palette |
| 16 | `chat/ChatHeader.tsx` | 7 | thread, thread-menu, model-picker, composer-plus |
| 17 | `ui/input.tsx` | 2 | palette, settings-threads |
| 18 | `ComposerContextLabel.tsx` | 8 | thread, draft, thread-menu, model-picker |
| 19 | `T3Wordmark.tsx` | 3 | home, draft, palette |
| 20 | `BranchToolbar.tsx` | 7 | thread, thread-menu, model-picker, composer-plus |
| 21 | `ui/menu.tsx` | 10 | home, thread, draft, palette |
| 22 | `chat/ProviderInstanceIcon.tsx` | 13 | settings-providers, welcome, thread, thread-menu |
| 23 | `ProjectMonogram.tsx` | 2 | settings-projects, palette |
| 24 | `ui/toggle.tsx` | 2 | issues, pull-requests |
| 25 | `ui/toggle-group.tsx` | 2 | issues, pull-requests |
| 26 | `chat/TimelineRowParts.tsx` | 7 | thread, thread-menu, model-picker, composer-plus |

### Phone (411×834): share of each screen T3 still draws

| Screen | T3 alone | NISH CSS over T3 |
|---|---|---|
| settings-scheduled-tasks | 46% | 37% |
| settings-diagnostics | 44% | 40% |
| settings-archived | 43% | 32% |
| settings-source-control | 41% | 46% |
| issues | 29% | 6% |
| settings-access | 28% | 57% |
| settings-projects | 24% | 61% |
| settings-labs | 24% | 61% |
| settings-beta | 24% | 61% |
| pull-requests | 23% | 7% |
| palette | 20% | 37% |
| settings-keybindings | 13% | 73% |
| settings-devices | 13% | 63% |
| settings-storage | 11% | 75% |
| settings-maintenance | 11% | 75% |
| settings-connections | 6% | 64% |
| composer-plus | 5% | 41% |
| settings-appearance | 5% | 44% |
| settings-chat | 5% | 80% |
| settings-about | 5% | 78% |
| settings-integrations | 5% | 82% |
| settings-browser | 5% | 82% |
| settings-diffs | 4% | 76% |
| settings-threads | 4% | 80% |
| settings-secrets | 4% | 81% |
| settings-general | 4% | 81% |
| thread-menu | 2% | 39% |
| thread | 2% | 39% |
| right-terminal | 2% | 39% |
| right-panel | 2% | 39% |
| right-details | 2% | 39% |
| model-picker | 2% | 39% |
| nish-vault | 1% | 3% |
| draft | 1% | 37% |
| welcome | 0% | 0% |
| settings-providers | 0% | 6% |
| home | 0% | 37% |
| nish-account | 0% | 0% |
| usage | 0% | 12% |
| nish-library | 0% | 1% |
| nish-projects | 0% | 0% |
| nish-devices | 0% | 0% |
| nish-canvas | 0% | 0% |

### Never on screen in the crawl (needs a state the crawl does not reach)

| Folder | Files | Lines | Files, largest first |
|---|---|---|---|
| settings | 80 | 29913 | VoiceSettingsPanel, ProviderSettingsPanel, ThemeEditorPanel, ThemeSettings, ProviderSettingsForm, SidebarRowLayoutRow, ReadAloudSettingsSection, CodexSetupSection, TextGeneratorsSettings, AddProviderInstanceDialog, ProjectSettingsPanel, AcpSessionManagementSection, ProviderModelsSection, BrowserImportWizard, SnapShotSettings, ThemeImportDialog, TypographySettings, McpServerDialog, ThemeSearchSection, CloudVoiceConfiguration, SnapShotSetupDialog, LinkSeveralEnvironments, ThemeColorPicker, CustomModelEditor, ProjectRepositoriesSettings, EasDeviceHostEditor, SimlockDeviceHostEditor, ProviderSetupSection, AcpRegistrySearchStep, CaptureShortcutConfig, MicrophoneTest, SecretSourceInput, DeviceHostEditor, OpenSourceLicenses, ReadAloudKeyDialog, EnvironmentRoutesList, SourceControlAccountSettings, SecretsSettings, SettingsFontPreviews, FontFamilyPicker, ProviderAccentColorPicker, ConnectionDiagnosisDetails, ThemePreviewCircles, ProjectWorktreeLayoutSettings, ConnectDeviceApprovalSettings, LinkMachineSelect, SourceControlTokenSettings, ModelCatalogToolbar, AddUsageLimitSourceDialog, MicrophoneOrderList, OpenRouterSignIn, BranchNamingSettings, SecretProviderDialog, AddCodexAccountDialog, RenameEnvironmentDialog, UsageProviderSettings, ThemeCssEditor, ThemeWireframe, EnvironmentRow, SpeechModelComparison, ProviderWizardAuthenticationStep, LocalEnvironmentSetting, CliCommandSettingsRow, ChatGptAccountPicker, EnvironmentIconPicker, SpeechLanguageSelect, ProviderAuthTerminal, SourceControlHostSettings, IntervalSecondsField, RedactedSensitiveText, LinkAccessPicker, CatalogCombobox, ThreadTitleInstructionsSettings, ThreadDetailsItemsRow, ProjectFaviconThumbnail, PanelAnimationsPreview, MultipleAccountsNote, SpeechProviderIcon, ChatGptUsageButton, ChatGptConnectionButton |
| pullRequest | 56 | 18865 | PullRequestDetailPanel, PullRequestCodeTab, PullRequestSummaryTab, PullRequestTimelineTab, pullRequestPresentation, ThreadPullRequestsPanel, PullRequestDetailActions, PullRequestActionsMenu, PullRequestReviewAnnotation, PullRequestGhosts, PullRequestStackMenu, GuideExcerpt, PullRequestRow, PullRequestMarkdownTextarea, GuideStop, PullRequestMarkdown, PullRequestLinkPreview, PullRequestComposer, PullRequestChecksPopover, PullRequestReviewForm, PullRequestThreadLinks, PullRequestDetailCrumbs, PullRequestCommentForm, PullRequestSpeedActions, PullRequestReviewerPicker, PullRequestReactions, PullRequestGuideTab, GuideTour, PullRequestGuideRunCoordinator, PullRequestListRow, PullRequestDetailLayout, PullRequestListEmptyState, PullRequestMarkdownEditor, PullRequestBaseBranch, PullRequestTitleEditor, PullRequestListGroups, PullRequestLabelPicker, PullRequestCandidatePicker, GuideFileDiff, PullRequestStackPopover, GuideRail, PullRequestChangeBreakdownStat, PullRequestDiffUnavailableState, PullRequestsUnavailableState, PullRequestCommentBody, PullRequestResolveThreadButton, PullRequestCopyableCode, ChangeBreakdownGrid, GuideNotes, PullRequestMoreReplies, PullRequestActivityUnavailableState, PullRequestStackLayers, PullRequestStackLayerContent, PullRequestStackHeader, GuideProse, PullRequestEditButton |
| chat | 77 | 16123 | ThreadSubagentsPanel, ImageAnnotationOverlay, ThreadDetailsPrRow, UserMessageContextChips, V2ItemInspector, LinkRequestCard, ChatMarkdownMedia, MarkdownFileLink, ComposerCommandMenu, SecretRequestCard, ComposerPendingUserInputPanel, AssistantCitationChip, ThreadActivityBanners, MarkdownCodeBlock, MermaidDiagram, AssistantCitationCommentEditor, HandoffRequestCard, ThreadLineageWorkflowRow, ZoomableImage, ThreadDetailsMachineLoad, WorkflowOpeningBlock, SnapShotAttachmentDetails, FeedbackRequestCard, BackgroundWorkDetails, SubagentTooltipContent, UsageLimitRecoveryBanner, ComposerUsageLimits, useAutoBalanceUpdateBanner, WorkLog, FileSearchResults, McpSignInAction, SkillInlineText, NativeChildWorkDialog, ReadOnlyThreadTimeline, MarkdownThreadLink, ComposerPendingApprovalActions, ThreadDetailsTasks, CollapsedComposerPromptPreview, FileReadResult, ModelMentionChip, HighlightedTokens, MarkdownTable, ApprovalText, MarkdownDetails, MarkdownExternalLink, McpSignInCard, VoiceInputErrorPill, ComposerCodeBlockLanguagePicker, GuestMessageAttachments, ThreadNow, TimelineV2EventRow, CommandOutputPanel, UserMessageReviewCommentCard, PierreEntryIcon, ProviderSubagentBar, MarkdownMermaidCodeBlock, ComposerImageThumbnail, TriageDraftHero, TraitsSpeed, DraftHeroProjectHeading, VoiceInputPill, TerminalContextInlineChip, VoiceLevelLine, TimelineSystemDivider, LinkedThreadPage, ProviderStartingIcon, AgentElapsed, ShellCommandBlock, ComposerCodeBlockNodeView, ComposerHeldSendBanner, DiffStatLabel, FileToolResult, ReadOnlyComposerBar, ThreadStatusLine, PushHooksApprovalDetails, guestMessageStyle, ComposerServerUpdateStatus |
| files | 31 | 9927 | VirtualTablePreview, PdfViewer, Spreadsheet, ChunkedMarkdown, RenderedMarkdownFind, BinaryViewer, BrowserDocumentFrame, LargeTextViewer, OfficeViewer, FileBreadcrumbs, EpubViewer, FileSelectionToolbar, WordDocument, NotebookPreview, OfficePages, AudioPreview, ReadOnlySourcePreview, fileSurfaceChrome, PreviewImageContent, Presentation, ProjectFilePicker, DocumentPages, OpenXmlOfficeViewer, EpubNarration, FileExplorerPane, FontViewer, InlineAudioPreview, EpubMediaDialog, FilePasswordPrompt, FileMarkdownPreview, MermaidViewer |
| (root) | 42 | 6704 | composerContextPresentation, JetBrainsIcons, ThreadNotificationCoordinator, ServerUpdateAction, PullRequestThreadDialog, SidebarStageBackdrop, VirtualizedComboboxList, CustomSnoozeDialog, contextChipParts, CommandPalettePortForwardItems, WorktreeBaseBranchPicker, CommandPaletteThemeItems, HostedEmptyState, DiffWorkerPoolProvider, CommandPaletteProjectItems, ProviderUpdatesAction, ThreadLinkPicker, CommandPaletteThreadActions, FindBar, ThreadChipHoverCard, ThreadContextChip, ProjectPinButton, ConnectionStatusDot, SourceControlAppAccessNotice, ManagedPolicy, desktopUpdate.toast, ThreadSearchMatch, KeybindingsConfigWarning, ThreadHoverCard, CommandPaletteSettingsItems, CommandBlock, ProjectEnvironmentBadge, DiffFilePathCopyButton, PullRequestContextDetails, AnimatedWidth, NoActiveThreadState, InstallT3Commands, PreviousWorktreeItemContent, StartTruncatedPath, McpServerIcon, ProjectComboboxRow, T3AppIcon |
| workflows | 9 | 5849 | WorkflowInbox, WorkflowRunFeed, WorkflowDefinitionEditor, WorkflowsPage, WorkflowReferences, WorkflowRunProgress, WorkflowThreadPane, WorkflowRunsAbout, WorkflowsEmpty |
| sidebar | 17 | 4720 | SidebarUpdatePill, SidebarThreadGroup, updateEverythingRun, SidebarProjectScopeMenu, SidebarDraftBlock, UpdateEverythingDialog, SidebarHostPressureWarning, SidebarUpdateCapsule, SidebarProviderUpdatePill, SidebarThreadHeader, SidebarUpdateReleaseNotes, SidebarProjectFolderHeader, SidebarListMarkers, SidebarFolderDrop, DesktopUpdateStatusIcon, SidebarThreadUndoNotice, SidebarThreadHostPressure |
| device | 11 | 2632 | DevicePanel, DeviceStreamView, DeviceSetup, DeviceControlsRail, DeviceDuoViewport, DeviceAndroidFoldControls, DeviceWorkspace, DevicePhoneViewport, DeviceLoadingView, DeviceDuoGlyph, DeviceHostAvailability |
| preview | 10 | 2000 | PreviewView, PreviewMoreMenu, PreviewUnreachable, PreviewEmptyState, AgentBrowserCursor, PreviewPanel, PreviewFaviconIcon, PreviewRecentUrlCard, ZoomIndicator, BrowserMockup |
| issue | 7 | 1950 | IssueDetailPanel, IssueThreadLinks, IssueCommentComposer, IssueRow, IssueDetailGhost, IssueLinkPreview, issuePresentation |
| usage | 6 | 1495 | UsagePriceOverrides, UsageLimits, UsageModelDialog, FullUsage, UsageShareBar, AccountQuota |
| auth | 3 | 1065 | ConnectAgentSurface, PairingRouteSurface, ApproveAgentSurface |
| diffs | 5 | 981 | AnnotatableCodeView, StyledDiffCodeView, DiffCommentAnnotation, DiffFileLoadingBoundary, DiffFileStatus |
| mcp | 1 | 897 | UseInAnotherAppDialog |
| cloud | 4 | 893 | CloudEnvironmentConnectList, TunnelUsage, HostRequests, ConnectCliAuthSurface |
| guest | 2 | 892 | GuestPage, GuestHtmlRender |
| ui | 11 | 839 | color-picker, calendar, qr-code, group, table, collapsible-section-header, preview-card, spinner, discovery-list, panel-tab-close-button, skeleton |
| clerk | 5 | 829 | T3ConnectUserProfilePage, MobileClientsUserProfilePage, T3ChatUserProfilePage, ClerkUserProfilePage, T3ConnectAccountPages |
| promptLinks | 2 | 691 | NewThreadLinkView, HostedPromptLinkLanding |
| search | 2 | 548 | ProjectContentSearchDialog, HighlightedSearchLine |
| media | 2 | 271 | MediaVideoPlayer, OpenMediaLink |
| permissions | 1 | 59 | PermissionChecklist |
