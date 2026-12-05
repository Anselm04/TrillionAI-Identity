begin;

-- No policy is published or made required by this migration.
create table public.identity_policy_documents (
  kind text not null check (kind in ('terms', 'privacy_notice')),
  version text not null check (version ~ '^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$'),
  document_sha256 text not null check (document_sha256 ~ '^[0-9a-f]{64}$'),
  is_current boolean not null default false,
  primary key (kind, version),
  unique (kind, version, document_sha256)
);
create unique index identity_policy_one_current_per_kind
  on public.identity_policy_documents (kind) where is_current;

create table public.identity_policy_receipts (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  version text not null,
  document_sha256 text not null,
  recorded_at timestamptz not null default clock_timestamp(),
  primary key (user_id, kind, version),
  foreign key (kind, version, document_sha256)
    references public.identity_policy_documents (kind, version, document_sha256)
);
alter table public.identity_policy_documents enable row level security;
alter table public.identity_policy_receipts enable row level security;
revoke all on public.identity_policy_documents, public.identity_policy_receipts
  from public, anon, authenticated, service_role;
grant select on public.identity_policy_documents, public.identity_policy_receipts to service_role;

-- Reserved for Identity's server; neither browsers nor installed clients
-- supply the verified subject/session. Separate terms and privacy actions.
create function public.identity_record_policy_receipt(
  p_user uuid, p_session uuid, p_kind text, p_version text, p_digest text, p_action text
)
returns timestamptz
language plpgsql security definer set search_path = '' set lock_timeout = '3s'
as $receipt$
declare
  stamped timestamptz;
  audit_action text;
begin
  audit_action := case
    when p_kind = 'terms' and p_action = 'accept_terms' then 'identity_terms_accepted'
    when p_kind = 'privacy_notice' and p_action = 'acknowledge_privacy_notice' then 'identity_privacy_notice_acknowledged'
    else null
  end;
  if audit_action is null or p_user is null or p_session is null
     or p_version is null or p_digest is null then return null; end if;

  -- Lock the session and exact publication until the receipt/audit commits.
  perform 1 from auth.sessions where id=p_session and user_id=p_user
    and (not_after is null or not_after > clock_timestamp()) for share;
  if not found then return null; end if;
  perform 1 from public.identity_policy_documents where kind=p_kind and version=p_version
    and document_sha256=p_digest and is_current for share;
  if not found then return null; end if;

  insert into public.identity_policy_receipts(user_id, kind, version, document_sha256)
    values (p_user, p_kind, p_version, p_digest)
    on conflict (user_id, kind, version) do nothing
    returning recorded_at into stamped;
  if found then
    insert into public.identity_audit_log(user_id, action) values (p_user, audit_action);
  else
    select recorded_at into stamped from public.identity_policy_receipts
    where user_id=p_user and kind=p_kind and version=p_version and document_sha256=p_digest;
  end if;
  return stamped;
end
$receipt$;
revoke all on function public.identity_record_policy_receipt(uuid,uuid,text,text,text,text)
  from public, anon, authenticated, service_role;
grant execute on function public.identity_record_policy_receipt(uuid,uuid,text,text,text,text)
  to service_role;

commit;
