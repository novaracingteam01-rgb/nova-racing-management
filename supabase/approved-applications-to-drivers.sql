-- Link an approved application to exactly one driver roster record.
-- Run this once in Supabase SQL Editor.
alter table public.drivers
  add column if not exists application_id uuid
  references public.applications(id) on delete set null;

create unique index if not exists drivers_application_id_uidx
  on public.drivers (application_id);

grant select, insert, update, delete on public.drivers to authenticated;
