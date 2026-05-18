-- Supabase schema for EV Charge
-- Run this SQL in your Supabase SQL editor to create tables, relationships and RLS policies.

-- 1) users (profile)
create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  email text unique not null,
  name text,
  phone text,
  role text default 'user', -- 'user' or 'admin'
  wallet_balance numeric default 0,
  created_at timestamptz default now(),
  updated_at timestamptz
);

-- 2) charging_stations
create table if not exists public.charging_stations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text,
  latitude double precision,
  longitude double precision,
  charger_type text,
  total_slots int default 1,
  available_slots int default 1,
  price_per_unit numeric default 0,
  meta jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz
);

-- 3) bookings
create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete cascade,
  station_id uuid references public.charging_stations(id) on delete cascade,
  station_name text,
  date date,
  time text,
  duration_minutes int,
  charger_type text,
  status text default 'pending', -- pending/approved/rejected/cancelled/completed
  amount numeric,
  created_at timestamptz default now(),
  updated_at timestamptz
);

-- 4) charging_sessions
create table if not exists public.charging_sessions (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid references public.bookings(id) on delete cascade,
  user_id uuid references public.users(id) on delete cascade,
  station_id uuid references public.charging_stations(id) on delete cascade,
  station_name text,
  started_at timestamptz,
  ended_at timestamptz,
  units numeric,
  start_soc int,
  end_soc int,
  duration_seconds int,
  cost numeric,
  status text default 'active', -- active/completed/failed
  meta jsonb,
  created_at timestamptz default now()
);

-- 5) payments
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid references public.bookings(id) on delete set null,
  user_id uuid references public.users(id) on delete cascade,
  amount numeric not null,
  status text default 'pending', -- pending/completed/failed
  provider text,
  provider_ref text,
  created_at timestamptz default now()
);

-- 6) feedback
create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete cascade,
  station_id uuid references public.charging_stations(id) on delete cascade,
  rating int, -- 1..5
  comment text,
  created_at timestamptz default now()
);

-- 7) wallet_transactions
create table if not exists public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete cascade,
  type text, -- credit|debit
  amount numeric,
  method text,
  meta jsonb,
  created_at timestamptz default now()
);

-- Indexes
create index if not exists idx_bookings_user on public.bookings(user_id);
create index if not exists idx_bookings_station on public.bookings(station_id);
create index if not exists idx_payments_user on public.payments(user_id);

-- Basic RLS: allow public selects, but recommend enabling strict RLS in production. Below are example policies.
-- Enable row level security on tables (optional, uncomment to enable):
-- alter table public.bookings enable row level security;
-- create policy "users_own_bookings" on public.bookings for select using (auth.uid() = user_id::text);

-- Seed admin example (replace id and email per your project)
insert into public.users (id, email, name, role, wallet_balance) values
  ('00000000-0000-0000-0000-000000000001','admin@evcharge.local','Platform Admin','admin',0)
on conflict (email) do nothing;

-- NOTE: To fully protect admin routes, use Supabase Auth and map auth.user.id to public.users.id by upserting profile on signup.
-- ═══════════════════════════════════════════════════════════════
-- EV CHARGE ADMIN SCHEMA
-- Complete database setup with RLS for admin panel
-- ═══════════════════════════════════════════════════════════════

-- Users table (extended from auth.users)
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email VARCHAR UNIQUE NOT NULL,
  name VARCHAR,
  phone VARCHAR,
  role VARCHAR DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  status VARCHAR DEFAULT 'active' CHECK (status IN ('active', 'blocked')),
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Charging Stations
CREATE TABLE IF NOT EXISTS public.charging_stations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR NOT NULL,
  address TEXT NOT NULL,
  latitude FLOAT,
  longitude FLOAT,
  charger_type VARCHAR DEFAULT 'DC Fast' CHECK (charger_type IN ('AC Level 1', 'AC Level 2', 'DC Fast')),
  total_slots INT DEFAULT 4,
  available_slots INT DEFAULT 4,
  price_per_unit DECIMAL(10, 2) DEFAULT 10.00,
  status VARCHAR DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'maintenance')),
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Bookings
CREATE TABLE IF NOT EXISTS public.bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  station_id UUID NOT NULL REFERENCES public.charging_stations(id) ON DELETE CASCADE,
  booking_date DATE NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  slot_number INT,
  status VARCHAR DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'completed', 'cancelled')),
  estimated_cost DECIMAL(10, 2),
  actual_cost DECIMAL(10, 2),
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Charging Sessions
CREATE TABLE IF NOT EXISTS public.charging_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  station_id UUID NOT NULL REFERENCES public.charging_stations(id) ON DELETE CASCADE,
  start_time TIMESTAMP,
  end_time TIMESTAMP,
  units_consumed DECIMAL(10, 2),
  total_cost DECIMAL(10, 2),
  status VARCHAR DEFAULT 'active' CHECK (status IN ('active', 'completed', 'paused')),
  created_at TIMESTAMP DEFAULT NOW()
);

-- Payments
CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  amount DECIMAL(10, 2) NOT NULL,
  status VARCHAR DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'failed', 'refunded')),
  payment_method VARCHAR,
  transaction_id VARCHAR UNIQUE,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Feedback
CREATE TABLE IF NOT EXISTS public.feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  booking_id UUID REFERENCES public.bookings(id) ON DELETE SET NULL,
  rating INT CHECK (rating >= 1 AND rating <= 5),
  comment TEXT,
  status VARCHAR DEFAULT 'active' CHECK (status IN ('active', 'deleted', 'flagged')),
  created_at TIMESTAMP DEFAULT NOW()
);

-- ═══════════════════════════════════════════════════════════════
-- ADMIN ACCOUNTS (seed data - adjust as needed)
-- ═══════════════════════════════════════════════════════════════

-- Insert predefined admin accounts (these would normally be created via auth)
-- For testing, we'll rely on manual insertion after user signup
INSERT INTO public.users (id, email, name, role, status) VALUES
  ('00000000-0000-0000-0000-000000000001', 'admin@evcharge.com', 'Super Admin', 'admin', 'active'),
  ('00000000-0000-0000-0000-000000000002', 'manager@evcharge.com', 'Manager', 'admin', 'active')
ON CONFLICT (id) DO NOTHING;

-- ═══════════════════════════════════════════════════════════════
-- ROW LEVEL SECURITY (RLS)
-- ═══════════════════════════════════════════════════════════════

-- Enable RLS on all tables
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.charging_stations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.charging_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;

-- Users can view own profile
CREATE POLICY "Users can view own profile" ON public.users
  FOR SELECT USING (auth.uid() = id);

-- Admins can view and manage all users
CREATE POLICY "Admins can view all users" ON public.users
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin'
    )
  );

CREATE POLICY "Admins can update users" ON public.users
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- Charging stations - readable by all
CREATE POLICY "Everyone can view stations" ON public.charging_stations
  FOR SELECT USING (true);

-- Admins can manage stations
CREATE POLICY "Admins can manage stations" ON public.charging_stations
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- Users can view own bookings
CREATE POLICY "Users can view own bookings" ON public.bookings
  FOR SELECT USING (auth.uid() = user_id);

-- Admins can view all bookings
CREATE POLICY "Admins can view all bookings" ON public.bookings
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- Admins can manage bookings
CREATE POLICY "Admins can manage bookings" ON public.bookings
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- Users can view own sessions
CREATE POLICY "Users can view own sessions" ON public.charging_sessions
  FOR SELECT USING (auth.uid() = user_id);

-- Admins can view all sessions
CREATE POLICY "Admins can view all sessions" ON public.charging_sessions
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- Users can view own payments
CREATE POLICY "Users can view own payments" ON public.payments
  FOR SELECT USING (auth.uid() = user_id);

-- Admins can view all payments
CREATE POLICY "Admins can view all payments" ON public.payments
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- Users can view own feedback
CREATE POLICY "Users can create feedback" ON public.feedback
  FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Admins can manage feedback
CREATE POLICY "Admins can manage feedback" ON public.feedback
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- ═══════════════════════════════════════════════════════════════
-- SAMPLE DATA (for testing)
-- ═══════════════════════════════════════════════════════════════

-- Sample charging stations
INSERT INTO public.charging_stations (name, address, latitude, longitude, charger_type, total_slots, available_slots, price_per_unit, status)
VALUES
  ('GreenTech Charging Hub', 'MP Nagar, Bhopal', 23.1815, 77.4084, 'DC Fast', 6, 4, 12.00, 'active'),
  ('VoltX Power Station', 'Arera Colony, Bhopal', 23.1900, 77.4200, 'AC Level 2', 4, 2, 8.00, 'active'),
  ('ChargeZone Central', 'Kolar Road, Bhopal', 23.1700, 77.3800, 'DC Fast', 8, 5, 10.00, 'active'),
  ('EcoCharge Depot', 'BHEL, Bhopal', 23.1500, 77.3500, 'AC Level 1', 3, 1, 5.00, 'maintenance')
ON CONFLICT DO NOTHING;
