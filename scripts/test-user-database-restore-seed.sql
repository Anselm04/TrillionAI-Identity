-- Synthetic records only. The live provider fixtures already created these
-- accounts; never insert a password, user, or provider credential via SQL.
begin;
with selected as (
  select id, row_number() over(order by id) as position
  from auth.users where email_confirmed_at is not null order by id limit 2
)
insert into public.identity_profiles(user_id, display_name)
select id, 'Database Restore Fixture ' || position from selected
on conflict (user_id) do update set display_name = excluded.display_name;

insert into public.identity_global_roles(user_id, role)
select user_id, 'owner' from public.identity_profiles
where display_name = 'Database Restore Fixture 1';
commit;
