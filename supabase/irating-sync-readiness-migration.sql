-- NOVA Racing: Sports Car iRating sync readiness
-- Run once in Supabase SQL Editor before using the updated app.
alter table public.drivers
  add column if not exists irating_source text not null default 'manual',
  add column if not exists irating_updated_at timestamptz,
  add column if not exists irating_sync_status text not null default 'not_connected';

update public.drivers
set irating_updated_at = coalesce(irating_updated_at, created_at)
where irating is not null and irating_updated_at is null;

alter table public.drivers
  drop constraint if exists drivers_irating_source_check;
alter table public.drivers
  add constraint drivers_irating_source_check
  check (irating_source in ('manual','iracing_api','irstats'));

alter table public.drivers
  drop constraint if exists drivers_irating_sync_status_check;
alter table public.drivers
  add constraint drivers_irating_sync_status_check
  check (irating_sync_status in ('not_connected','pending_authorization','connected','error'));
