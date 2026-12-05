# Reference profile write and display contract (42, 82)

The protected profile edit accepts exactly one property, `display_name`.
The existing trim and 80 UTF-16-code-unit bound are unchanged; a caller
cannot add account identifiers or extra attributes to this edit. The API
gets the account ID from the verified permanent session and supplies a
fixed set of properties to PostgREST. It does not assemble SQL or pass
through the request object. Unsupported fields cause a 400 before the
write. The supported web and Flutter clients already send the name only.

The pinned Supabase Auth reference at
`de07a71a7245e11076c5cc385afd6cd55b71ef76`, `internal/api/user.go`,
distinguishes provider account updates and metadata. The Identity
profile is not provider authentication metadata and is not used as a
role, permission, username, or credential. No reference implementation
was copied.

The disposable mounted web regression sends a harmless unsupported field
along with an ordinary profile edit, confirms the rejected request does
not persist the name, then saves the supported name and reloads it from
the real Identity API, PostgREST and PostgreSQL. React sets the dedicated
input value to the exact Unicode and punctuation returned. This covers
one authenticated write/display path, not all injection classes, all
display surfaces, embedded products, or hosted acceptance.
