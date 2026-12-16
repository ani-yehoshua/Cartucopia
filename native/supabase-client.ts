import { createClient } from '@supabase/supabase-js';

// The App Store app keeps its session on the phone (not in cookies) and sends
// the access token to the API as a bearer header (see native/main.tsx).
// Sign-in is by emailed code, so no redirect has to come back into the app.
export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)!,
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } },
);
