# NISH

Neural Intelligence & Systems Hub: coding agents that live on your Android phone. Claude Code, Codex and
Antigravity, each with as many accounts as you sign in to, running in a built-in Linux with the phone itself as the
server. They can build an Android app, install it and test it on the screen in front of them.

## Install

Download the APK from [Releases](../../releases). Android 11 or newer, arm64. About 2 GB free space, and a few
minutes on Wi-Fi for the first start.

- Samsung blocking the install: Settings → Security and privacy → Auto Blocker → off.
- Accessibility switch greyed out: App info → ⋮ → Allow restricted settings.

## Layout

One repository, and everything needed to build NISH is in it:

- `app/`, `native/`, `linux/`: the Android app and its Linux.
- `engine/`: the engine and chat screen. NISH's own build steps are in `engine/nish/`.
- `skills/`: what the agents get on the phone.
- `tools/nish/`: packing and tests. `update-engine.sh` brings in newer T3 Code.

A push to `main` that changes the app builds it, tests it and publishes a release. Notes and docs don't.

## Made from

- [Buddy](https://github.com/ghorbelhamdi/buddy) (Apache-2.0): the Android app, its Linux and its phone tools.
- [T3 Code](https://github.com/pingdotgg/t3code) (MIT, © T3 Tools Inc., see `engine/LICENSE`): the engine and
  the chat screen, kept in `engine/`.
- Design skills under `skills/`, each with its own licence (see `skills/README.md`).

NISH is an unofficial project. It is not affiliated with or endorsed by T3, Buddy's author, Anthropic, OpenAI or
Google. Use each account within its provider's terms.
