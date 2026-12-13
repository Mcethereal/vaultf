# Security policy

VaultF stores real credentials, so security reports get priority.

## Reporting a vulnerability

Please **do not open a public issue**. Use a private
[GitHub Security Advisory](https://github.com/Mcethereal/vaultf/security/advisories/new)
with steps to reproduce and the impact you expect. You will get a reply within a week.

Never include real secrets, agent keys or vault files in a report. Use a throwaway vault.

## Scope

In scope:

- Reading any secret value without an unlocked vault and a valid agent key
- An agent reading a profile its key does not grant
- Mail refresh tokens or client secrets reaching an agent, a log or the audit file
- Secret values or passphrases in logs, errors or the audit log
- Requests from a web page (DNS rebinding, CSRF, CORS) reaching the API on 127.0.0.1
- Anything that makes the server listen beyond loopback

Out of scope, as documented in the README threat model: an attacker with physical
access to an unlocked machine, a compromised OS account, or a stolen agent key used
while the vault is unlocked.

## Design notes

- Argon2id (64 MiB, t=3) derives the key; every field is sealed with XSalsa20-Poly1305 and its own nonce.
- The key lives in memory only and is dropped on lock, restart and inactivity.
- Agents get 6-hour scoped JWTs signed with a per-process secret; locking invalidates them.
- Every secret read is audited without its value.
