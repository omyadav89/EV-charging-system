-- EV CHARGE — Admin bridge (run in Supabase SQL editor AFTER supabase-schema.sql)
-- Lets users with public.users.role = 'admin' read/update all bookings, payments, sessions, etc.
-- Uses SECURITY DEFINER to avoid RLS recursion on public.users.

alter table if exists public.users add column if not exists role text default 'user';
alter table if exists public.users add column if not exists status text default 'active';

create or replace function public.is_ev_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.users u
    where u.id = auth.uid()
      and coalesce(u.role, 'user') = 'admin'
  );
$$;

revoke all on function public.is_ev_admin() from public;
grant execute on function public.is_ev_admin() to authenticated;

-- Bookings: admins see & update every row (OR with existing owner policies)
drop policy if exists "admin_bookings_select" on public.bookings;
create policy "admin_bookings_select"
  on public.bookings for select to authenticated
  using (public.is_ev_admin());

drop policy if exists "admin_bookings_update" on public.bookings;
create policy "admin_bookings_update"
  on public.bookings for update to authenticated
  using (public.is_ev_admin())
  with check (public.is_ev_admin());

-- Payments
drop policy if exists "admin_payments_select" on public.payments;
create policy "admin_payments_select"
  on public.payments for select to authenticated
  using (public.is_ev_admin());

drop policy if exists "admin_payments_update" on public.payments;
create policy "admin_payments_update"
  on public.payments for update to authenticated
  using (public.is_ev_admin())
  with check (public.is_ev_admin());

-- User profiles (admin list)
drop policy if exists "admin_users_select" on public.users;
create policy "admin_users_select"
  on public.users for select to authenticated
  using (public.is_ev_admin());

drop policy if exists "admin_users_update" on public.users;
create policy "admin_users_update"
  on public.users for update to authenticated
  using (public.is_ev_admin())
  with check (public.is_ev_admin());

drop policy if exists "admin_users_delete" on public.users;
create policy "admin_users_delete"
  on public.users for delete to authenticated
  using (public.is_ev_admin());

-- Charging sessions (admin monitoring)
drop policy if exists "admin_sessions_select" on public.charging_sessions;
create policy "admin_sessions_select"
  on public.charging_sessions for select to authenticated
  using (public.is_ev_admin());

drop policy if exists "admin_sessions_update" on public.charging_sessions;
create policy "admin_sessions_update"
  on public.charging_sessions for update to authenticated
  using (public.is_ev_admin())
  with check (public.is_ev_admin());

-- Feedback: admin can delete any row (user policies still apply for own rows)
drop policy if exists "admin_feedback_delete" on public.feedback;
create policy "admin_feedback_delete"
  on public.feedback for delete to authenticated
  using (public.is_ev_admin());
