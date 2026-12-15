-- Mots signalés de Mot de Passe.
-- À coller dans Supabase → SQL Editor, puis Run.

create table if not exists public.mot_de_passe_word_reports (
  word text primary key,
  definition text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.mot_de_passe_word_reports enable row level security;

grant select, insert, update, delete
  on table public.mot_de_passe_word_reports
  to anon, authenticated;

drop policy if exists "mot_de_passe_word_reports_select" on public.mot_de_passe_word_reports;
drop policy if exists "mot_de_passe_word_reports_insert" on public.mot_de_passe_word_reports;
drop policy if exists "mot_de_passe_word_reports_update" on public.mot_de_passe_word_reports;
drop policy if exists "mot_de_passe_word_reports_delete" on public.mot_de_passe_word_reports;

create policy "mot_de_passe_word_reports_select"
  on public.mot_de_passe_word_reports
  for select
  to anon, authenticated
  using (true);

create policy "mot_de_passe_word_reports_insert"
  on public.mot_de_passe_word_reports
  for insert
  to anon, authenticated
  with check (true);

create policy "mot_de_passe_word_reports_update"
  on public.mot_de_passe_word_reports
  for update
  to anon, authenticated
  using (true)
  with check (true);

create policy "mot_de_passe_word_reports_delete"
  on public.mot_de_passe_word_reports
  for delete
  to anon, authenticated
  using (true);
