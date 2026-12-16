-- Same rule as every app table: only the server (direct Postgres) reads it.
alter table public.receipt_uploads enable row level security;

-- Receipt copies a household chose to keep. Private: served only through
-- /api/receipts/uploads/:id/photo after a household membership check.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipt-photos', 'receipt-photos', false, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Imported recipe photos and people's own meal photos, stored under random
-- names by the server and linked from saved meals. Public read, server write.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recipe-photos', 'recipe-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
