# Confirm Flutter team administration responses

The reference Flutter team panel binds every list and mutation to the
session that opened it, including after mutation confirmation. It requires
the existing server 201 matching organisation name and owner projection, or
an exact bodyless 204 for a membership change. It validates roster rows and
continuation before displaying management controls. Uncertain results do not
trigger automatic retry.

This follows the existing Flutter app-registration receipt and browser team
administration contracts. The server's permissions and transaction rules
remain unchanged; no provider or embedding product was altered.
