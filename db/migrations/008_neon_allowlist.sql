-- Neon access hardening (docs/DECISIONS.md "Supabase to Neon"). Already folded
-- into db/schema.sql; run this once against a database created from the
-- earlier Neon schema.sql. Seeds the allowlist with every existing account.

begin;

create table public.allowed_users (
  user_id    uuid primary key references neon_auth."user" (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.allowed_users enable row level security;
revoke all on public.allowed_users from authenticated, anonymous;
grant select on public.allowed_users to authenticated;
create policy allowed_users_select_own
  on public.allowed_users for select to authenticated
  using (user_id = (select auth.uid()));

insert into public.allowed_users (user_id) select id from neon_auth."user";

do $$
declare
  t text;
begin
  foreach t in array array[
    'squads', 'designers', 'departments', 'stakeholders', 'epics',
    'projects', 'project_assignments', 'project_monthly_targets',
    'project_weekly_focus', 'squad_designer_memberships'
  ] loop
    execute format('drop policy %I on public.%I', t || '_authenticated_all', t);
    execute format(
      'create policy %I on public.%I for all to authenticated '
      'using (exists (select 1 from public.allowed_users where user_id = (select auth.uid()))) '
      'with check (exists (select 1 from public.allowed_users where user_id = (select auth.uid())))',
      t || '_allowed_all', t
    );
  end loop;
end $$;

drop policy profiles_select_authenticated on public.profiles;
drop policy profiles_insert_own on public.profiles;
drop policy profiles_update_own on public.profiles;

create policy profiles_select_allowed
  on public.profiles for select to authenticated
  using (exists (select 1 from public.allowed_users where user_id = (select auth.uid())));

create policy profiles_insert_own
  on public.profiles for insert to authenticated
  with check (
    id = (select auth.uid())
    and exists (select 1 from public.allowed_users where user_id = (select auth.uid()))
  );

create policy profiles_update_own
  on public.profiles for update to authenticated
  using (
    id = (select auth.uid())
    and exists (select 1 from public.allowed_users where user_id = (select auth.uid()))
  )
  with check (id = (select auth.uid()));

revoke insert on public.profiles from authenticated;
grant insert (id, full_name) on public.profiles to authenticated;

commit;
