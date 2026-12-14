# Contributing to NISH

Thank you for helping improve NISH. We welcome focused contributions to Android integration, the Linux runtime, engine integration, accessibility, reliability, documentation and tests.

## Before starting

- Search [open issues](https://github.com/Meshal515/NISH/issues) and existing pull requests.
- For large changes, open a feature proposal before writing code.
- For vulnerabilities, use [SECURITY.md](SECURITY.md), not public issues.
- Keep upstream attribution and license notices intact. Follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Development setup

Use a Linux development environment (or an equivalent environment with the required Android tooling), Git, GitHub CLI, JDK 21, Android SDK platform 36, Android NDK 27.2.12479018 and Gradle via the included wrapper. The engine packaging step requires an available engine release.

```sh
git clone --recurse-submodules https://github.com/Meshal515/NISH.git
cd NISH
git submodule update --init --recursive
git switch -c fix/short-description
```

After installing the SDK/NDK and setting ANDROID_HOME:

```sh
export ANDROID_NDK_HOME="$ANDROID_HOME/ndk/27.2.12479018"
bash native/build.sh
gh release list -R Meshal515/t3code.
# Replace ENGINE_TAG with an existing engine-* release tag.
tools/nish/pack.sh ENGINE_TAG
./gradlew --no-daemon assembleFdroidDebug
```

See [.github/workflows/nish-apk.yml](.github/workflows/nish-apk.yml) for the CI environment, packaging, emulator tests and Linux checks. See [tools/nish/](tools/nish/) for test scripts. The build commands are based on the current repository configuration; host/device prerequisites may vary.

The main branch triggers the existing APK release workflow. Do not use a release key for local development and never commit signing keys, OAuth tokens, session files or API keys.

## Pull requests

1. Fork the repository and make changes on a dedicated branch.
2. Keep the diff focused; explain the problem, solution and trade-offs.
3. Add or update tests for changed behavior where feasible.
4. Include the commands you ran and their results. For Android changes, include device/emulator model, API level and relevant logs.
5. For UI changes, attach before/after screenshots with sensitive information removed.
6. Open a pull request to main and respond to review feedback.

Prefer clear commits such as `fix(android): restore agent session`, `feat(accounts): add account selector` or `docs: clarify installation`.

## Security-sensitive contributions

Changes to authentication, account switching, MCP, networking, accessibility, notification access, permissions and signing require extra scrutiny. Document data flows, user consent, failure modes and permission impact. Do not weaken security checks or implement mechanisms intended to bypass provider usage limits.

## Licensing

By submitting a contribution, you agree that your original contributions may be distributed under NISH's Apache-2.0 license. Preserve the licenses and notices of existing code and identify any new third-party code, its source and license.
