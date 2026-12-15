# What T3 already gives NISH

The rule: NISH never builds a second copy of something T3 already does. It turns it on, shows it, and builds on it. A new
part is written only when it is clearly better, and then it replaces T3's part instead of running beside it.

Status words: **used** (NISH shows it as T3 made it), **developed** (NISH builds on it), **bypassed** (NISH had its
own path around it), **hidden** (it exists but never reaches the phone screen).

| Capability | Where in T3 | Status | What NISH does with it |
| --- | --- | --- | --- |
| Transcript cleanup: fixes misheard words using the draft as context, plus a personal dictionary and a correction word | `apps/server/src/speech/postProcessing.ts`, `textGeneration/TranscriptionPostProcessing.ts`; setting: Settings → Voice → Clean up transcripts | **developed** (was bypassed) | The phone's recognizer now hands its words on ✓ to the same service (`components/nish/useDictationCleanup.ts`). It uses the same opt-in, prompt and dictionary. ✨ on the mic bar toggles that same setting. |
| Live dictation text | `VoiceInputPill`, `voiceInputSession` (desktop, browser audio) | **bypassed, on purpose** | On the phone, Android's recognizer is better and works offline, so NISH keeps it. Its words show live, the settled ones plain and the changing ones faded. |
| Work-row icons | `TimelineToolActivityIcon.tsx` (`WorkEntryIcon`) | **developed** (the two families used to fight) | `WorkEntryIcon` now falls back to NISH's drawings, so the whole chat uses one family. They move only on the live row. |
| Site icon for a page the agent opens | `ToolActivityIcon` `website` + `packages/shared/src/favicon.ts` | **developed** (only Codex and preview had it) | `client-runtime/work-log/toolPresentation.ts` gives Claude's WebFetch the opened site's icon, on web and mobile alike. |
| Web search results (title, address, snippet) | `OrchestrationV2WebSearchResult`, `V2ItemInspector` | **developed** | They were already openable links in the expanded row; each now shows its site's icon and host. |
| Assistant citations | `AssistantCitationChip.tsx` | used | Shown inside replies. |
| Edited files with +/− counts | `DiffStatLabel`, `turnDiffSummaries`, checkpoint items | used in the changed-files card | Next: a short end-of-turn "what it did" summary built from these, not from new data. |
| Skill and MCP logos | `provider-core/server/mcpToolPresentation.ts` (source key `mcp:<server>`), `McpServerIconsContext` | used | A Claude MCP call carries its server as its source; the row shows that server's icon from the gateway, which is on whenever a connector was added from the store. |
| MCP servers: sign-in, sign-out, status, remove | `ToolsSettingsPanel.tsx`, `mcpGatewayServers`, `useMcpSignInDialog` | **developed** | The Connected tab now shows `components/nish/ConnectedServices.tsx`: logo, name, one word of state, the one action needed, all running on T3's own commands. T3's full panel stays under Advanced settings. |
| Usage and cost per reply | reply details, `UsagePage` | used | Savings are shown only once they are measured (see REVIEW.md). |

Keep this table current: when a row changes status, rewrite the row instead of adding another.
