-- Disposable password-storage fixture only. Never return stored verifiers.
-- bcrypt layout: 7-character identifier/cost, then the 22-character salt.
with fixture as (
    select encrypted_password as verifier
    from auth.users
    where email in ('salt-probe-a@identity.invalid', 'salt-probe-b@identity.invalid')
      and email_confirmed_at is not null
)
select count(*) = 2
    and bool_and(verifier ~ '^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$')
    and count(distinct verifier) = 2
    and count(distinct substring(verifier from 8 for 22)) = 2
from fixture;
