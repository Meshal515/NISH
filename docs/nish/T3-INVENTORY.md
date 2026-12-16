# NISH Identity & Selective T3 Upstream Gate

NISH is **not** a reflection or skin of T3. Anyone opening the app must immediately recognize NISH (ink & ivory palette, 30° chamfer geometry, colored animated NISH SVGs, NISH text shimmer, phone-first navigation and sheets).

## Three-lane upstream rule (when merging T3 updates)

1. **Adopt (engine & protocol)**: provider drivers, ACP, orchestration-v2, Git/PR backend, security, performance and bug fixes in `packages/*` and `apps/server`.
2. **Adopt data, ship NISH UI**: capabilities whose backend already lives in T3 (MCP gateway, skills, file diff counts `+N -M`, HTML/artifact preview, usage metrics, scheduled tasks) bind directly to T3 commands/data while presenting 100% NISH surfaces.
3. **Reject**: T3 desktop UI chrome, monochrome gray fallback icons, T3 nightly/dev stage artwork (`StageBackdropButtonArt` on Send), or navigation patterns that fight NISH's product vision.

The rule: NISH never builds a second copy of an engine capability T3 already does — and never lets T3's default UI override NISH's identity. A NISH UI part replaces T3's part cleanly instead of running beside it.

Status words: **used** (NISH shows it as T3 made it), **developed** (NISH builds on it), **replaced** (NISH owns the UI surface over T3 data), **bypassed** (NISH intentionally uses its own path), **hidden** (exists in T3, not exposed on phones).

| Capability | Where in T3 | Status | What NISH does with it |
| --- | --- | --- | --- |
| Transcript cleanup: fixes misheard words using the draft as context, plus a personal dictionary and a correction word | `apps/server/src/speech/postProcessing.ts`, `textGeneration/TranscriptionPostProcessing.ts`; setting: Settings → Voice → Clean up transcripts | **developed** (was bypassed) | The phone's recognizer hands its words on ✓ to the same service (`components/nish/useDictationCleanup.ts`). It uses the same opt-in, prompt and dictionary. ✨ on the mic bar toggles that same setting. |
| Live dictation text | `VoiceInputPill`, `voiceInputSession` (desktop, browser audio) | **bypassed, on purpose** | On the phone, Android's recognizer is better and works offline, so NISH keeps it. Its words show live, the settled ones plain and the changing ones faded. |
| Work-row icons & live shimmer | `TimelineToolActivityIcon.tsx` (`WorkEntryIcon`), `TimelineWorkGroupRows.tsx` (`ActivityShimmerOverlay`) | **replaced** | Dead monochrome Lucide fallbacks are removed: `NishActivityIcon` owns 100% of chat work icons with colored animated SVGs, paired with NISH's fluid angled semantic-tinted shimmer and `NishWorkingMark`. |
| Send button | `ComposerPrimaryActions.tsx` | **replaced** | T3's `StageBackdropButtonArt` (purple nightly/dev sky) is stripped so NISH's Send button stays pure ink/ivory on every channel including Beta. |
| Site icon for a page the agent opens | `ToolActivityIcon` `website` + `packages/shared/src/favicon.ts` | **developed** (only Codex and preview had it) | `client-runtime/work-log/toolPresentation.ts` gives Claude's WebFetch the opened site's icon, on web and mobile alike. |
| Web search results (title, address, snippet) | `OrchestrationV2WebSearchResult`, `V2ItemInspector` | **developed** | They were already openable links in the expanded row; each now shows its site's icon and host. |
| Assistant citations | `AssistantCitationChip.tsx` | used | Shown inside replies. |
| Edited files with +/− counts | `WireProjection.ts`, `provider-acp/adapter.ts`, `DiffStatLabel`, `ActivityIcon.tsx` (`FileDiffCounts`) | **developed** | `additions`, `deletions` and `create`/`delete` operations are preserved on the wire and shown directly on inline file rows alongside language badges (`TS`/`JS`/`MD`) and inside expanded diffs. |
| Skill and MCP logos & Skills management | `SkillManager`, `McpServerIconsContext`, `SkillsHub.tsx` | **replaced** | Skills and MCP extensions run on T3's gateway/RPC commands behind NISH's native Extensions & SkillsHub sheets (portaled at `z-[60]` above `AppRouteModal`). |
| MCP servers: sign-in, sign-out, status, remove | `ToolsSettingsPanel.tsx`, `mcpGatewayServers`, `useMcpSignInDialog` | **developed** | The Connected tab shows `components/nish/ConnectedServices.tsx`: logo, name, one word of state, the one action needed, all running on T3's own commands. T3's full panel stays under Advanced settings. |
| Usage, quotas and cost per reply | reply details, `UsagePage`, `FullUsage`, `AccountQuota` | **developed** | NISH now provides pooled/individual quota rings, per-provider grouping, and NISH token/cost views over T3's usage data. |
| Canvas & Vault (Memory + Blueprint) | `apps/server/src/canvas/*`, `apps/server/src/vault/*`, `components/nish/canvas/*`, `components/nish/Vault.tsx` | **replaced** | Full NISH-native persistent Canvas, Blueprint, Vault explorer, memory conflict detection, and access controls wired into NISH navigation. |

Keep this table current: when a row changes status, rewrite the row instead of adding another.
