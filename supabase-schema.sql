-- EV CHARGE — Supabase schema
-- Run in Supabase SQL editor

create extension if not exists "pgcrypto";

-- =========================
-- USERS PROFILE TABLE
-- =========================
create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  email text unique not null,
  phone text unique,
  created_at timestamptz not null default now()
);

-- =========================
-- CHARGING STATIONS
-- =========================
create table if not exists public.charging_stations (
  id uuid primary key default gen_random_uuid(),
  station_name text not null,
  address text not null,
  latitude numeric(10,7),
  longitude numeric(10,7),
  charger_type text not null,
  total_slots int not null default 1,
  available_slots int not null default 1,
  price_per_unit numeric(10,2) not null default 0,
  status text not null default 'active',
  created_at timestamptz not null default now()
);

-- =========================
-- BOOKINGS
-- =========================
create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  station_id uuid not null references public.charging_stations(id) on delete cascade,
  booking_date date not null,
  booking_time text not null,
  charger_type text not null,
  estimated_cost numeric(10,2) not null default 0,
  payment_status text not null default 'pending',
  booking_status text not null default 'pending',
  created_at timestamptz not null default now()
);

create index if not exists idx_bookings_station_date on public.bookings (station_id, booking_date);
create index if not exists idx_bookings_user on public.bookings (user_id);

-- =========================
-- PAYMENTS
-- =========================
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  amount numeric(10,2) not null default 0,
  payment_method text not null,
  transaction_id text unique,
  payment_status text not null default 'pending',
  created_at timestamptz not null default now()
);

-- =========================
-- FEEDBACK
-- =========================
create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  station_id uuid references public.charging_stations(id) on delete set null,
  rating int not null check (rating between 1 and 5),
  feedback_message text,
  created_at timestamptz not null default now()
);

-- =========================
-- CHARGING SESSIONS
-- =========================
create table if not exists public.charging_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  station_id uuid not null references public.charging_stations(id) on delete cascade,
  start_time timestamptz not null default now(),
  end_time timestamptz,
  units_consumed numeric(10,2) not null default 0,
  total_cost numeric(10,2) not null default 0,
  session_status text not null default 'active'
);

-- =========================
-- ADMIN LOGS
-- =========================
create table if not exists public.admin_logs (
  id uuid primary key default gen_random_uuid(),
  action text not null,
  created_at timestamptz not null default now()
);

-- =========================
-- AUTO-CREATE PROFILE ON SIGNUP
-- =========================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.users (id, name, email, phone, created_at)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
    new.email,
    new.raw_user_meta_data->>'phone',
    now()
  )
  on conflict (id) do update set
    name = excluded.name,
    email = excluded.email,
    phone = excluded.phone;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

-- =========================
-- RLS
-- =========================
alter table public.users enable row level security;
alter table public.charging_stations enable row level security;
alter table public.bookings enable row level security;
alter table public.payments enable row level security;
alter table public.feedback enable row level security;
alter table public.charging_sessions enable row level security;
alter table public.admin_logs enable row level security;

-- Users: only self can read/update profile
create policy "Users can view own profile"
  on public.users for select
  using (auth.uid() = id);

create policy "Users can insert own profile"
  on public.users for insert
  with check (auth.uid() = id);

create policy "Users can update own profile"
  on public.users for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Stations: public read, authenticated write for admins handled at app level
create policy "Stations are viewable by everyone"
  on public.charging_stations for select
  using (true);

create policy "Stations can be inserted by authenticated users"
  on public.charging_stations for insert
  with check (auth.role() = 'authenticated');

create policy "Stations can be updated by authenticated users"
  on public.charging_stations for update
  using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');

create policy "Stations can be deleted by authenticated users"
  on public.charging_stations for delete
  using (auth.role() = 'authenticated');

-- Bookings: users can manage their own bookings
create policy "Bookings are viewable by owner"
  on public.bookings for select
  using (auth.uid() = user_id);

create policy "Bookings are insertable by owner"
  on public.bookings for insert
  with check (auth.uid() = user_id);

create policy "Bookings are updatable by owner"
  on public.bookings for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Bookings are deletable by owner"
  on public.bookings for delete
  using (auth.uid() = user_id);

-- Payments: owner only
create policy "Payments viewable by owner"
  on public.payments for select
  using (auth.uid() = user_id);

create policy "Payments insertable by owner"
  on public.payments for insert
  with check (auth.uid() = user_id);

create policy "Payments updatable by owner"
  on public.payments for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Feedback: public read, authenticated write own
create policy "Feedback viewable by everyone"
  on public.feedback for select
  using (true);

create policy "Feedback insertable by owner"
  on public.feedback for insert
  with check (auth.uid() = user_id);

create policy "Feedback updatable by owner"
  on public.feedback for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Feedback deletable by owner"
  on public.feedback for delete
  using (auth.uid() = user_id);

-- Sessions: owner only
create policy "Sessions viewable by owner"
  on public.charging_sessions for select
  using (auth.uid() = user_id);

create policy "Sessions insertable by owner"
  on public.charging_sessions for insert
  with check (auth.uid() = user_id);

create policy "Sessions updatable by owner"
  on public.charging_sessions for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Logs: admin-only via service role or server-side functions
create policy "Logs visible to authenticated users"
  on public.admin_logs for select
  using (auth.role() = 'authenticated');

-- =========================
-- SAMPLE STATION SEED
-- =========================
insert into public.charging_stations (station_name, address, latitude, longitude, charger_type, total_slots, available_slots, price_per_unit, status)
values
  ('GreenTech Charging Station', 'MP Nagar, Bhopal', 23.1815, 77.4104, 'DC Fast Charging', 8, 5, 18, 'active'),
  ('VoltX Power Hub', 'Arera Colony, Bhopal', 23.2156, 77.4350, 'AC Slow Charging', 10, 7, 10, 'active'),
  ('SuperCharge Arena', 'Kolar Road, Bhopal', 23.1890, 77.3895, 'Supercharger', 6, 2, 25, 'active')
on conflict do nothing;
