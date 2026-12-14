# Security policy

NISH is a development-stage Android application with sensitive device and account integrations. Security reports are welcome.

## Supported versions

Report issues affecting the latest available preview release and the current main branch. Older preview builds may not receive fixes. There is no guaranteed support or patch SLA.

## Reporting a vulnerability

Prefer GitHub's private vulnerability reporting, if enabled:

[Report a vulnerability](https://github.com/Meshal515/NISH/security/advisories/new)

If the private reporting option is unavailable, contact the repository owner privately via a contact method published on their [GitHub profile](https://github.com/Meshal515). If none is available, open a public issue asking for a private reporting channel without describing the vulnerability.

Include the affected version or commit, Android version, affected component, reproduction steps, impact and relevant redacted logs. Do not include real credentials, tokens, private keys, personal messages or unredacted screenshots.

Please allow reasonable time for investigation and remediation before public disclosure. Avoid testing against accounts, devices or systems you do not own or have permission to test.

## Areas of particular concern

- Account authentication, session and credential isolation.
- Local engine and MCP authorization, network exposure and transport.
- Accessibility and notification access, user consent and approvals.
- APK signing, update integrity and third-party supply chain.
- Sensitive information in logs, agent context or diagnostic artifacts.

For installation warnings that do not disclose a vulnerability, use the regular bug-report form. Do not bypass Android protection mechanisms to troubleshoot a preview build.
