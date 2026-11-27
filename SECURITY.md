# Security policy

## Supported versions

| Version | Supported |
| --- | --- |
| 0.1.x | Yes |
| < 0.1 | No |

The plugin targets OpenCode Desktop 2.4.1. Security fixes are released as patch versions; Desktop API
changes that are not security issues are tracked as compatibility work.

## Reporting a vulnerability

Please **do not open a public issue** for a security problem.

Use GitHub's private vulnerability reporting:

1. Go to the repository's **Security** tab.
2. Choose **Report a vulnerability**.
3. Include:
   - affected version or commit;
   - OpenCode Desktop version and OS;
   - a description of the impact;
   - reproduction steps or a minimal proof of concept;
   - any suggested fix.

If private reporting is unavailable, open a minimal public issue asking for a private channel; do not
include exploit details, keys or personal data.

## What is in scope

- Exposure of the optional Console API key to a renderer, log, report export or disk in plain text.
- Encryption or keychain bypasses, including the Linux `basic_text` fallback.
- Requests that send data to an unintended host.
- Injection through the Console CSV, model names, workspace names or session content.
- Escalation from a plugin window to the Electron main process beyond the declared IPC.
- Dependency vulnerabilities that affect the shipped bundle.

## Out of scope

- OpenCode Desktop itself, its server, or `opencode.ai` — report those to the OpenCode project.
- A malicious local process that can already read your user profile or attach a debugger.
- False usage data supplied by a compromised local OpenCode server.
- Missing hardening that requires an already-compromised machine.
- Rate limits, quotas or billing decisions made by OpenCode.

## Handling

- Reports are acknowledged on a best-effort basis.
- A fix is prepared privately and released with a short advisory when appropriate.
- Credit is given unless you ask to remain anonymous.
- No bug bounty is offered.

## Safe harbor

Good-faith research that respects privacy, avoids service disruption and does not access other users' data
is welcome. Do not test against accounts or workspaces you do not own.

## Secrets in the repository

The project does not accept real credentials in issues, pull requests, tests, fixtures, documentation or
screenshots. CI runs a secret scan. If you accidentally commit a key, revoke it immediately; removing the
commit is not enough because the value may already be public.
