# Private signup waitlist intake (ID 10)

Nothing is enabled by this change. The API flag
`IDENTITY_SIGNUP_WAITLIST` defaults to false and cannot be enabled without
shared rate limits. Database intake requires both an operator-enabled
waitlist and an operator-enabled invite-only admission policy. Neither row
is seeded. Do not enable either gate before agreeing the collection
purpose, allowed audience, retention operation and review process.

The optional POST accepts a complete normalized address and an explicit
request for invite contact. It is separately limited by source and scoped
address without exposing the address in a rate key. The public acknowledgement
does not disclose whether an account, invite or waitlist record exists.
It does not send mail, create an account, approve admission or grant access.

Contact data is private to the database operator: application roles cannot
read the table, and only the service role can call the intake RPC. It stores
one record per exact address, with 30-day technical expiry. A duplicate
before expiry does not extend that expiry. A database operator can purge
expired rows in bounded batches. The migration does not schedule a purge,
authorize a retention policy, or certify when an operator actually runs it.

The existing Supabase Auth before-create hook remains the only signup
admission gate. Reference-first: the exact MIT Supabase Auth revision
`de07a71a7245e11076c5cc385afd6cd55b71ef76`, `internal/api/signup.go`
blob `7399723da1b9dc64397089d81a1bcb3d6bb7a12c` and
`internal/api/external.go` blob `d1ddd9e492505f29e349c7440ebaef54e4bbb702`
were inspected to preserve the Auth boundary. Intake is independent of
those provider actions and copies no source.

Synthetic HTTP and disposable PostgreSQL tests cover explicit request
intent, rate decisions, neutral responses, private grants, dual gates,
duplicate expiry, bounded purge and no admission grant. Operator review,
public form and actual hosted approval and data handling remain open.
