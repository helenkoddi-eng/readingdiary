-- Выполните этот SQL один раз в Supabase -> SQL Editor, чтобы включить облачную синхронизацию между iPhone и Onyx Boox без VPN:

create table if not exists public.reading_diaries (
  room_code text primary key,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.reading_diaries enable row level security;

create policy "Allow diary sync by room_code"
  on public.reading_diaries
  for all
  using (true)
  with check (true);
