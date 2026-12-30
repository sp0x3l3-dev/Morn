# Trust and verification

Morn is an independent, open-source Minecraft Java Edition launcher. This document explains what has been approved, what users can verify themselves, and what has not been established.

## Mojang API access

Mojang Enforcement's AppID review outcome dated 15 December 2026 confirmed that the submitted application met the criteria for the Minecraft service API allowlist. This is the basis for Morn's statement that its registered AppID is approved for Minecraft Java Edition service API access.

That approval is limited to the registered application's API access. It is not an endorsement, certification, security audit, or approval of all Morn features, installers, source code, forks, or future releases. Independently built launchers must obtain their own applicable app registration and approval.

Not an official Minecraft product, not approved by or associated with Mojang or Microsoft.

References: [Minecraft EULA](https://www.minecraft.net/en-us/eula), [Minecraft Usage Guidelines](https://www.minecraft.net/en-us/usage-guidelines).

## How to verify a download

1. Start from the [Morn source repository](https://github.com/sp0x3l3-dev/Morn) and its [GitHub Releases](https://github.com/sp0x3l3-dev/Morn/releases). Avoid third-party repacks.
2. Match your installer to its release version and platform. Check whether it is marked as a preview.
3. Compare the installer's SHA-256 digest with the corresponding published checksum, where available. On Windows, run `Get-FileHash -Algorithm SHA256 .\Morn-installer.exe` in PowerShell, substituting the actual filename. A matching digest checks integrity against the published value; it does not prove an installer is safe or independently audited.
4. For a Windows installer, run `Get-AuthenticodeSignature .\Morn-installer.exe` and inspect the signature status and publisher. An absent signature or unfamiliar publisher is not evidence of Microsoft verification. Keep your security protections enabled; stop if you cannot establish provenance.
5. Check the tagged source and build instructions in the [README](README.md). Morn's signed updater packages and the operating system's publisher signature are different mechanisms.

## Account and local data safety

- Begin Microsoft sign-in from Morn and enter the device code only on the official Microsoft verification page. Never send the code or account credentials to another person.
- The documented authentication design uses the system credential manager for refresh credentials and requires verified Java Edition ownership before play. Live sign-in should be validated against each release; documentation is not an independent audit.
- Review Morn's [privacy policy](https://sp0x3l3-dev.github.io/Morn/privacy.html) before enabling optional cloud recovery, social features or other integrations. A mod, plugin or launch hook can execute third-party code on your computer.
- Report suspected security issues using [SECURITY.md](SECURITY.md), not with private data in a public issue.

## Maintainer review checklist

Before describing a release as ready for general use, retain evidence of the following checks. These are review targets, not claims that an external authority has completed them.

- [ ] The release uses the approved public client ID; there are no embedded client secrets or credentials.
- [ ] Microsoft sign-in, ownership checks, sign-out and token storage are tested on clean systems.
- [ ] Game and asset downloads come from authorised sources; Minecraft game binaries are not bundled for redistribution.
- [ ] Branding, optional cosmetics, server features, monetisation and release descriptions are reviewed against current Minecraft terms. Do not imply Mojang endorsement or offer paid server capes or cape-like cosmetics.
- [ ] Privacy disclosures match actual network requests, stored data, optional integrations and deletion controls.
- [ ] The installer, update signature, checksum and platform-specific publisher signature are verified as applicable; unsigned builds are labelled accurately.
- [ ] Dependencies and release changes receive security review; sensitive data is excluded from logs and public bug reports.

No blanket Mojang product endorsement, Microsoft verified publisher status, independent audit or platform signing is claimed by this document. Verify each separately before advertising it.
