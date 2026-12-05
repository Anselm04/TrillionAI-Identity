# Verified-domain organisation join intake (ID 114)

A verified email on its own does not establish an organisation's domain
ownership or grant membership. This default-off Identity endpoint can
record a private request only if a separately authorized database operator
has recorded an unexpired exact-domain approval for an organisation.
The approval stores an evidence digest, not a document or domain secret.
Nothing is preconfigured. The application service cannot register domains
or read the approval table. No external domain check is performed.

The route uses the active authenticated session and rechecks the confirmed
non-guest email in the provider database. The caller supplies no destination,
email, permission, or role. The receipt discloses no matching organisation.
The same eligible account can create at most one request per organisation;
duplicates do not add audit events. Existing membership is not altered.
Only the existing separate verified invitation flow can grant membership.

Run `bash scripts/qualify-email-change-loopback.sh --qualify-api-domain-join`
with the pinned disposable tools. The fixture checks empty and unrelated
domain mappings, recognized exact match, neutral receipts, deduplication,
denial of direct service access to the approval table, and no tenant
access for the requesting account. It does not provision a real domain.
An approved domain-proof procedure and installed acceptance remain
separate. Do not enable this in a hosted environment as part of offline
qualification.

## Private owner review

A separate default-off review API returns up to 25 current requests only
to the active owner of the requested organisation following a fresh,
provider-verified TOTP challenge. The database rechecks that first-party
AAL2 session and tenant membership before returning a cursor page and
audits the read without recording the email. Expired domain evidence,
unverified or different-domain contacts, and existing members are omitted.
Domain approval records and proof digests are not included.

Review does not grant any role and does not send mail. An owner can
separately issue an existing invitation to the reviewed address, and the
same verified recipient must accept it. The disposable fixture exercises
this full sequence, including an unrelated authenticated owner, lack of
MFA, cursor paging, expired evidence, audit, and no membership before
explicit invitation acceptance. Real domain verification and installed
acceptance remain separate.

## Reference web controls

The optional intake control makes an explicit request without asking for an
email or organisation selection. The optional review control lives under the
selected team only when the reference client knows the caller is its owner.
It does not bypass the API's fresh MFA requirement. Changing accounts or
teams clears the mounted list and invalidates late results. It does not
create invitations automatically; the existing invitation form is separate.

Mounted Chromium checks cover the fixed neutral intake receipt, private
review data clearing, an intervening team change and MFA-required guidance.
The default mounted sign-in flow checks that intake is not shown without an
explicit frontend opt-in. These controls do not certify installation or
native device behavior.

## Expiry and operator cleanup

A request expires no later than the approval evidence it was created
under. Renewal changes the verification timestamp and evidence digest, and does not bring
prior requests back into the queue. A verified user can deliberately
submit a fresh request under the current evidence. The same request
remains idempotent while its approval is unchanged and active.

A separately authorized database operator can prune up to 250 expired or
superseded requests at a time; the runtime cannot call the purge. No job
is enabled and approval evidence is not deleted. The disposable check
covers renewal, a fresh request, denied runtime execute permission and
bounded cleanup that preserves the current request. Approved retention
operation in any installed environment remains separate.
