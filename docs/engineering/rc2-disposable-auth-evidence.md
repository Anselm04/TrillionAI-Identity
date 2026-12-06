# RC2 disposable Auth reruns

These runs exercised Identity source candidate
[`0b0008236fd6b63997ad8a14aee310932d091f52`](https://github.com/Anselm04/TrillionAI-Identity/commit/0b0008236fd6b63997ad8a14aee310932d091f52)
on 2026-12-06 UTC. The test checkout at `e797fb135e12afe85a31e832583ef1466f9d3b47`
has identical non-documentation paths to the tag. The backend build and each
listed run exited zero. Commands use only disposable services and synthetic
accounts. The [five candidate CI jobs](https://github.com/Anselm04/TrillionAI-Identity/actions/runs/47592918286)
are separate evidence.

Run each listed option separately with `bash scripts/qualify-email-change-loopback.sh`.

| Requirements | Option | Observed result |
| --- | --- | --- |
| ID-016, ID-017 | `--include-api-signup-resend` | Neutral cooldown, refreshed email verified the intended account, duplicate signup preserved the original identity. |
| ID-018 | `--include-signup-link-lifecycle` | An expired unused confirmation could not verify the account; a fresh PKCE confirmation verified only its original signup and could be used once. |
| ID-018, ID-059 | `--include-recovery-link-lifecycle` | Expired unused and consumed links yielded no recovery credential; a fresh HTTPS link updated the same synthetic account and retired its previous refresh session. |
| ID-048 (provider portion) | `--qualify-session-multiple` | New login received a separate session, intended sessions renewed and the unrelated account stayed active. This does not close product session caps. |
| ID-055, ID-056 | `--include-password-storage` | Auth verified matching and non-matching passwords for two synthetic accounts. A boolean check established distinct salts and one-way verifiers without exporting them. |
| ID-085 (provider portion) | `--include-security-notifications` | Verified authenticator enrollment and a guarded password change produced safe notices; pending enrollment and rejected password changes did not. Hosted delivery and other notice classes remain open. |
| ID-089 | `--include-email-templates` | Pinned Auth and disposable mail exercised tracked signup, password-recovery, email-change and numeric-code templates. |
| ID-111 | `--qualify-api-social-unlink` | Only the chosen social link was removed, the normal email sign-in remained usable, the other account was unaffected and both audit records were present. |

These receipts do not establish hosted mail, actual social-provider callbacks,
signed-device behavior, or independent TestLab acceptance. They supplement,
rather than replace, the pinned requirement-specific reviews and backlog.
