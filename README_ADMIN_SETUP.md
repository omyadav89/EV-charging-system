EV Charge — Admin & Database Setup

Quick setup to apply the Supabase schema and connect the frontend.

1) Apply SQL schema
- Open your Supabase project → SQL editor
- Copy-paste and run `supabase-admin-schema.sql` in the editor. This creates the core tables.

2) Environment
- Ensure `env-loader.browser.js` or your method sets `SUPABASE_URL` and `SUPABASE_ANON_KEY` via meta tags in `index.html`. Example meta tags are already included.

3) Mapping auth user to profile
- When a user signs up with Supabase Auth, upsert a row into `public.users` with `id = auth.user.id` and set `email`, `name`, `role`.
- The existing project contains an `upsertUserProfile` helper in `script.js` (or similar). Ensure it runs after signup/login.

4) Realtime
- This scaffold uses a polling fallback (`realtime.js`). For production replace poller with Supabase Realtime client (or Realtime subscriptions) to get push updates.

5) Admin seed
- The SQL seeds a sample admin `admin@evcharge.local`. Replace with your admin email or create an admin via the client using an allowlist.

6) Testing
- Start the static server and open `index.html`.
- Create a user account, book a station, and check the `bookings` table in Supabase. Admin dashboard will show counts via polling.

7) Next steps (recommended)
- Add server-side transaction functions (Postgres functions/triggers) to prevent overbooking and perform atomic slot decrement on booking approval.
- Implement email confirmations, webhooks for payments, and production-grade realtime subscriptions.
