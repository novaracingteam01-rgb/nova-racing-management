-- NOVA Racing Management: Supabase schema
-- Run once in Supabase SQL Editor. Safe to re-run for these tables/policies.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique not null,
  display_name text,
  role text not null default 'Team Coordinator'
    check (role in ('Owner', 'Team Management', 'Team Coordinator')),
  approved boolean not null default false,
  created_at timestamptz not null default now()
);

-- New Auth users receive a pending profile. Only an existing Owner should
-- approve the account and assign its role.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, display_name, role, approved)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'display_name', ''),
    'Team Coordinator',
    false
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

create or replace function public.is_approved_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and approved = true
  );
$$;

create or replace function public.has_team_role(allowed_roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid())
      and approved = true
      and role = any(allowed_roles)
  );
$$;

create table if not exists public.drivers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  irating integer,
  sr text,
  category text,
  status text not null default 'Active',
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.races (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  date date,
  track text,
  type text,
  status text not null default 'Planned',
  details text,
  created_at timestamptz not null default now()
);

create table if not exists public.results (
  id uuid primary key default gen_random_uuid(),
  event text not null,
  date date,
  start text,
  finish text,
  class_result text,
  drivers text,
  created_at timestamptz not null default now()
);

create table if not exists public.applications (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  irating integer,
  category text,
  date date default current_date,
  status text not null default 'Pending',
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.drivers enable row level security;
alter table public.races enable row level security;
alter table public.results enable row level security;
alter table public.applications enable row level security;

drop policy if exists "Read own or owner profiles" on public.profiles;
create policy "Read own or owner profiles"
on public.profiles for select to authenticated
using (id = (select auth.uid()) or public.has_team_role(array['Owner']));

drop policy if exists "Owner updates profiles" on public.profiles;
create policy "Owner updates profiles"
on public.profiles for update to authenticated
using (public.has_team_role(array['Owner']))
with check (public.has_team_role(array['Owner']));

drop policy if exists "Approved staff read drivers" on public.drivers;
create policy "Approved staff read drivers"
on public.drivers for select to authenticated
using (public.is_approved_staff());

drop policy if exists "Management manages drivers" on public.drivers;
create policy "Management manages drivers"
on public.drivers for all to authenticated
using (public.has_team_role(array['Owner', 'Team Management']))
with check (public.has_team_role(array['Owner', 'Team Management']));

drop policy if exists "Approved staff read races" on public.races;
create policy "Approved staff read races"
on public.races for select to authenticated
using (public.is_approved_staff());

drop policy if exists "Staff manage races" on public.races;
create policy "Staff manage races"
on public.races for all to authenticated
using (public.has_team_role(array['Owner', 'Team Management', 'Team Coordinator']))
with check (public.has_team_role(array['Owner', 'Team Management', 'Team Coordinator']));

drop policy if exists "Approved staff read results" on public.results;
create policy "Approved staff read results"
on public.results for select to authenticated
using (public.is_approved_staff());

drop policy if exists "Staff manage results" on public.results;
create policy "Staff manage results"
on public.results for all to authenticated
using (public.has_team_role(array['Owner', 'Team Management', 'Team Coordinator']))
with check (public.has_team_role(array['Owner', 'Team Management', 'Team Coordinator']));

drop policy if exists "Management reads applications" on public.applications;
create policy "Management reads applications"
on public.applications for select to authenticated
using (public.has_team_role(array['Owner', 'Team Management']));

drop policy if exists "Management manages applications" on public.applications;
create policy "Management manages applications"
on public.applications for all to authenticated
using (public.has_team_role(array['Owner', 'Team Management']))
with check (public.has_team_role(array['Owner', 'Team Management']));

grant usage on schema public to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.drivers to authenticated;
grant select, insert, update, delete on public.races to authenticated;
grant select, insert, update, delete on public.results to authenticated;
grant select, insert, update, delete on public.applications to authenticated;
