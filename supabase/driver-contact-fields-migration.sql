alter table public.drivers
  add column if not exists discord_username text,
  add column if not exists iracing_customer_id text,
  add column if not exists iracing_username text;
