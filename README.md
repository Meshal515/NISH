<p align="center">
  <img src="docs/assets/nish-dark.svg" width="160" alt="NISH geometric monogram on black">
</p>
<h1 align="center">NISH</h1>
<p align="center"><strong>Your phone. Your server. Your agents.</strong></p>
<p align="center">An open-source AI coding workspace for Android.</p>
<p align="center">
  <a href="https://github.com/Meshal515/NISH/releases"><img alt="Releases" src="https://img.shields.io/github/v/release/Meshal515/NISH?style=flat-square&color=303030"></a>
  <a href="LICENSE"><img alt="Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-303030?style=flat-square"></a>
  <img alt="Android 11 or newer" src="https://img.shields.io/badge/Android-11%2B-303030?style=flat-square">
  <img alt="ARM64" src="https://img.shields.io/badge/architecture-ARM64-303030?style=flat-square">
</p>
<p align="center"><a href="#installation">Download</a> · <a href="#features">Features</a> · <a href="CONTRIBUTING.md">Contribute</a> · <a href="SECURITY.md">Security</a></p>

---

## Overview

NISH (Neural Intelligence & Systems Hub) brings coding agents, their accounts and your projects into one Android workspace. A built-in Linux environment runs on the phone itself, combining Buddy's Android runtime and phone tools with the engine and chat experience of a fork of T3 Code.

Use Claude Code, Codex and Antigravity with your own accounts. The agents run locally, while their cloud models communicate with their respective providers. No separate computer or VPS is required for the intended on-device workflow.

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

> **Development preview.** NISH is under active development. Physical-device compatibility, sign-in, APK signing continuity and sensitive permissions are still being validated. Do not rely on preview builds for sensitive or production work.

## Features

| Capability | What NISH is designed to provide |
| --- | --- |
| Multi-agent workspace | Claude Code, Codex and Antigravity in one workspace |
| Multiple accounts | Sign in to and select multiple accounts per supported provider, subject to provider terms |
| On-device runtime | Built-in Linux running on Android |
| Coding workspace | Agent conversations, projects and the T3 Code engine |
| Android development | Build, install and test Android applications using the device tools |
| Phone tools | Screen and device interaction through explicitly granted Android capabilities |
| Design skills | Bundled design guidance with individual upstream licenses |

These describe the current project scope, not a guarantee that every feature works on every device or account.

## Installation

Download a preview APK from [GitHub Releases](https://github.com/Meshal515/NISH/releases).

Requirements:

- Android 11 or newer (API 30+)
- ARM64 device
- Approximately 2 GB of free storage
- Wi-Fi recommended for initial setup and downloads
- A supported provider account, where required

Read the release notes before installing. Only download artifacts from this repository or build from reviewed source.

If Google Play Protect blocks an installation, do not disable protection to install NISH. Review the warning and report the affected release through [Issues](https://github.com/Meshal515/NISH/issues/new/choose), without sharing personal data. Some preview builds use test signing keys and cannot update existing installations; uninstalling removes local app data.

## Architecture

```mermaid
flowchart TD
    A["NISH Android workspace"] --> B["T3 Code engine and chat"]
    A --> C["Buddy Android runtime and phone tools"]
    B --> D["On-device Linux"]
    C --> D
    D --> E["Claude Code / Codex / Antigravity"]
    E --> F["Provider services"]
```

NISH is the integration layer. See the [engine fork](https://github.com/Meshal515/t3code.) and [design skills](skills/README.md) for their respective sources.

## Build and development

Start with [CONTRIBUTING.md](CONTRIBUTING.md) for setup, build commands and testing expectations. The [APK workflow](.github/workflows/nish-apk.yml) documents the current automated packaging and test process.

## Security and privacy

Phone tools can access sensitive device information when granted permissions. Local agent execution does not mean that model inference or provider requests are offline. Use trusted accounts, review permissions, and avoid sharing credentials or sensitive screen content.

- [Security policy and private vulnerability reporting](SECURITY.md)
- [NISH privacy and permission notes](docs/NISH-PRIVACY.md)

## Community

Report reproducible bugs or request features through [Issues](https://github.com/Meshal515/NISH/issues/new/choose). Contributions are welcome through pull requests; see the [contribution guide](CONTRIBUTING.md) and [code of conduct](CODE_OF_CONDUCT.md).

## Credits and licensing

NISH is built on the work of:

- [Buddy](https://github.com/ghorbelhamdi/buddy-android) by Hamdi Ghorbel — Android application, Linux runtime and phone tools (Apache-2.0).
- [T3 Code](https://github.com/pingdotgg/t3code) by T3 Tools — agent engine and chat interface (MIT); integrated from [our fork](https://github.com/Meshal515/t3code.).
- [Design skills and their authors](skills/README.md).
- [Third-party components and their authors](third_party/README.md).

NISH's original contributions are licensed under [Apache-2.0](LICENSE). Upstream and third-party components retain their respective licenses and notices. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

NISH is an independent, unofficial project. It is not affiliated with or endorsed by Buddy's author, T3 Tools, Anthropic, OpenAI or Google. Each provider's terms, account rules and usage limits apply.

<p align="center"><sub>NISH · Open source · Built on the work of the open-source community</sub></p>
