# Verify browser service credential inventory

The reference browser verifies the existing metadata-only list and its
forward cursor, requires the existing 201 for one-time issuance and 204
for revocation, and does not retry ambiguous changes. It never treats a
malformed inventory as an empty successful list. The existing server
authorizations, service scopes and key lifecycle are unchanged. No live
credential was issued, read, or revoked.
