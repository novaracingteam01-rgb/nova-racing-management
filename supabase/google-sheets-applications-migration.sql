-- Run once in Supabase SQL Editor.
-- Stores the Google Sheets row identity and the complete application form answers.
alter table public.applications
  add column if not exists external_id text,
  add column if not exists source text not null default 'manual',
  add column if not exists raw_answers jsonb not null default '{}'::jsonb;

create unique index if not exists applications_external_id_uidx
  on public.applications (external_id)
  where external_id is not null;
