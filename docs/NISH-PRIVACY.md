# NISH privacy and permission notes

**Status: development preview.** This is a description of the current architecture and known permission surface, not a completed privacy audit or a promise about every release.

## Where processing takes place

NISH integrates an on-device Linux runtime and coding-agent engine. The agent processes run on the device, but model requests, prompts, attachments, selected tool output and potentially screen content may be sent to the provider chosen by the user. Provider-specific terms and privacy policies apply.

- [Anthropic privacy policy](https://www.anthropic.com/legal/privacy)
- [OpenAI privacy policy](https://openai.com/policies/privacy-policy)
- [Google privacy policy](https://policies.google.com/privacy)

The exact storage, retention, credential isolation and network behavior of NISH's integrated engine and runtime require further validation. Do not assume that running an agent locally makes all data local.

## Sensitive device capabilities

The Android manifest declares capabilities including accessibility and notification services, microphone, calendar, location, APK installation and background operation. Android permissions and service settings govern access; only grant capabilities needed for your intended workflow. Screen content and notification text can contain personal or financial information.

Review the [manifest](../app/src/main/AndroidManifest.xml) and the relevant source before granting sensitive access. You can review or revoke app permissions in Android Settings. Uninstalling may remove app-local data; it does not delete data already submitted to an external provider.

## Upstream documentation

[Buddy's inherited privacy policy](PRIVACY.md) and [user guide](GUIDE.md) describe the upstream implementation. They are retained for reference and attribution, but may not accurately describe the integrated NISH engine, current provider list, account handling or permissions. Do not treat their guarantees or installation instructions as verified statements about NISH.

## Reporting

Report privacy and security concerns using the [security policy](../SECURITY.md). Never post credentials, private logs or sensitive screen captures in public issues.
