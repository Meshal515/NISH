# NISH runtime reliability audit

The third audit beside the design audit (`NISH-UI-AUDIT.md`) and the stability audit (`STABILITY-AUDIT.md`). Evidence is
the engine's own trace of the owner's phone, 2026-12-14 19:46 to 2026-12-15 09:30 UTC (13.7 h), read only. An item is
**Fixed** when its test passes; it is **Proven on a phone** only after a build with it ran there.

| ID | What was seen | Root cause | Evidence | Fix | Test | State |
|---|---|---|---|---|---|---|
| R1 | The server goes away at random | Android 12+ lets 32 child processes of all apps live and ends the oldest one: the engine. NISH's governor warned at 80 | Four starts without a stop before them (06:44, 07:15, 08:06, 08:31) while the app itself lived: at 07:15 the engine was back 8 minutes before a screen connected. Each time a test browser ran beside an engine or a build. 18 processes with two idle agents | `NishGovernor` counts against 32, looks every 1 to 2.5 s near it and ends leftovers, caches and test browsers first (`NishPolicy.shed`); never the engine or an agent. `NISH Health` shows the count and opens Android's own switch | `stability-test.sh` (`childLimit`) | Fixed; not proven on a phone. No exit record was read, so the killer is inferred |
| R2 | It comes back, then goes again sooner | What a killed engine ran is never ended, and counts towards the limit | `bash lbuild.sh` with parent 1, alive 25 minutes after its engine died | Leftovers are ended before an engine starts (`NishProcs.endOrphans`) | `stability-test.sh` | Fixed |
| R3 | Processes pile up while agents work | The engine follows Claude's jobs with `ps` every second; here `ps` fails ("Unable to get system boot time"), so nothing is ever tracked or ended | 9,812 runs in 13.7 h, 155 minutes of them; the command run by hand fails | `/proc/<pid>/stat` is read directly, no process is started | `ClaudeAgentSdkQueryRunner.test.ts`, with the detached job test run here with `setsid` in place of `perl` | Fixed |
| R4 | The engine stays off until the app is opened | When the phone is under pressure as the engine dies, the service gave up at once | `NishEngineService.run` | It waits for the pressure to pass, at most 10 minutes | Compiles | Fixed, untested |
| R5 | "Send now" does nothing | A message queued for another account cannot join Claude's turn, and Claude cannot restart a turn. The steer was refused and asked again with the same command on every update; its receipt says rejected for good | 34 rejections, `claudeAgent cannot satisfy interrupt_restart_steering` | The turn stops and the message starts next; the button says "Stop and send" | `provider-switch.story.ts`: fails before with the same error, passes after; 20 steering and queue stories pass | Fixed |
| R6 | Queued messages wait, replies start late | The queue waits for the checkpoint after a turn; Git was busy without a break: a status of 36,000 files took 30 s, was cut off at 30 s and began again every 30 s | 339 reads, median 30.0 s; 30 checkpoints, median 30.8 s, 97 s at most; 498 minutes of Git | A poll rests fifteen times as long as it took, at most 10 minutes; a slow read may finish (2 minutes) | `VcsStatusBroadcaster.test.ts` (31) | Fixed; timing on a phone open |
| R7 | A reply takes 28 to 145 s to begin | A resumed Claude session waits for every tool server; one that does not answer holds it for 30 s | `ClaudeAdapterV2.startTurn` 28 to 145 s; `claude --version` 2 s | At most 10 s (`MCP_TIMEOUT`) | None: the effect is not measured | Fixed, unmeasured |
| R8 | More agents than the phone carries | No limit anywhere | | Two on a phone, sub-agents started by NISH included; a third waits in the durable queue, also across a restart. The setting warns more firmly at every step. A child of a working agent goes after 2 minutes so two agents never wait for each other | `EffectOutbox.activeTurns.test.ts` (4) | Fixed. Claude's own sub-agents live inside its process and are not counted |
| R9 | Test tools take the engine down | Browser, test engine and build ran together | R1 | `tools/nish/heavy.sh`: one job, only with room, ended at 1.1 GB free or 26 processes, first in line for the kernel's killer | Run by hand; it ended four test runs at 25 to 29 processes | Fixed |

## What the message path already does (T3 Code, unchanged by NISH)

Read in the code, not changed: every command has an id and a durable receipt, so a resend after a lost socket is not run
twice; a lost socket resends up to the limit on the new session; queued messages, runs and events are in SQLite; a steer
never read before Stop goes back to the queue.

## Open

- A fixed build has not run on a phone or an emulator: GitHub could not be reached from here, and builds are made there.
- The exit record (`NISH Health`, diagnostics) would confirm R1.
- Of the twenty required scenarios, covered by engine tests here: 2, 3, 4, 5 and 7, 8 (other account). Not done: network
  loss and return, a lost WebSocket, a silent provider, an exhausted quota, the engine's restart mid-turn, closing and
  reopening the screen, return from the background, long chats, load, a long task with many tools.
- Whether a message is kept when the app is closed between the tap and the engine's answer.
- `systemd-inhibit` is tried again and again where it does not exist (324 times): harmless, wasteful.
