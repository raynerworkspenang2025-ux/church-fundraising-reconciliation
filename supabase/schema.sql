-- Church Fundraising Reconciliation cloud sync schema.
-- Run this in the Supabase SQL Editor.

create table if not exists public.app_backups (
  id text primary key,
  backup_json jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.app_backups enable row level security;

drop policy if exists "Allow anon read app backups" on public.app_backups;
create policy "Allow anon read app backups"
on public.app_backups
for select
to anon
using (true);

drop policy if exists "Allow anon write app backups" on public.app_backups;
create policy "Allow anon write app backups"
on public.app_backups
for insert
to anon
with check (true);

drop policy if exists "Allow anon update app backups" on public.app_backups;
create policy "Allow anon update app backups"
on public.app_backups
for update
to anon
using (true)
with check (true);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'receipt-attachments',
  'receipt-attachments',
  false,
  5242880,
  array['image/jpeg', 'image/png']
)
on conflict (id) do update set
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Allow anon read receipt attachments" on storage.objects;
create policy "Allow anon read receipt attachments"
on storage.objects
for select
to anon
using (bucket_id = 'receipt-attachments');

drop policy if exists "Allow anon upload receipt attachments" on storage.objects;
create policy "Allow anon upload receipt attachments"
on storage.objects
for insert
to anon
with check (bucket_id = 'receipt-attachments');

drop policy if exists "Allow anon update receipt attachments" on storage.objects;
create policy "Allow anon update receipt attachments"
on storage.objects
for update
to anon
using (bucket_id = 'receipt-attachments')
with check (bucket_id = 'receipt-attachments');

drop policy if exists "Allow anon delete receipt attachments" on storage.objects;
create policy "Allow anon delete receipt attachments"
on storage.objects
for delete
to anon
using (bucket_id = 'receipt-attachments');
