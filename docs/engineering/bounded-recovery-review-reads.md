# Bounded recovery-review reads

The existing admin and owner queues share one bounded private projection.
An unavailable or malformed provider reply does not produce a partial
queue. The read-only assessment uses one shared four-second deadline for
case, review and role lookups. It stops when a dependency cannot be
verified rather than reporting an assessment from incomplete data.

Privileged guards, owner independence, and database decisions are
unchanged. No recovery factors, credentials, hosted provider or other
product were changed.
