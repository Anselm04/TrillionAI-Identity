# Bounded recovery-review writes

Reviewer attestations and owner rejections share a deadline across
opening the case and recording the decision. Approval and confirmed
reset requests each have a bounded provider call. A timeout is
unconfirmed rather than success, and Identity does not retry the
write, since the database may already have accepted it. Existing
guards, independent review and database policies are unchanged.
