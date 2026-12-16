-- Supabase-specific setup for Cartucopia. Runs after the Drizzle-generated
-- schema in 20261215231014_initial_schema.sql.

-- 1. Lock every app table behind Row Level Security with no policies.
--    The Next.js server talks to Postgres directly (DATABASE_URL), which
--    bypasses RLS; the public Supabase Data API (anon/authenticated keys)
--    gets no access to kitchen, household, or friend data.
alter table public.users enable row level security;
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.household_invites enable row level security;
alter table public.household_state enable row level security;
alter table public.weekly_planning_sessions enable row level security;
alter table public.weekly_planning_items enable row level security;
alter table public.weekly_planning_votes enable row level security;
alter table public.weekly_planning_matches enable row level security;
alter table public.friend_connections enable row level security;
alter table public.friend_invites enable row level security;
alter table public.friend_challenges enable row level security;
alter table public.friend_challenge_participants enable row level security;
alter table public.meal_photo_uploads enable row level security;
alter table public.meal_posts enable row level security;
alter table public.meal_post_comments enable row level security;
alter table public.meal_post_reactions enable row level security;
alter table public.recipe_shares enable row level security;

-- 2. When a Supabase Auth account is deleted, remove the app profile too.
--    Every other table references public.users with ON DELETE CASCADE.
--    (users.id is varchar holding the auth uuid, so this is a trigger rather
--    than a foreign key.)
create or replace function public.delete_app_user_for_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.users where id = old.id::text;
  return old;
end;
$$;

drop trigger if exists on_auth_user_deleted on auth.users;
create trigger on_auth_user_deleted
  after delete on auth.users
  for each row execute function public.delete_app_user_for_auth_user();

-- Only the trigger should run it; keep it off the public RPC API.
revoke execute on function public.delete_app_user_for_auth_user() from public, anon, authenticated;

-- 3. Private bucket for friends-only meal photos (lib/server/storage.ts).
--    No storage policies: uploads use one-time signed upload URLs and reads
--    use short-lived signed URLs, both issued by the server after it checks
--    ownership/friendship.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'meal-photos',
  'meal-photos',
  false,
  8388608,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
