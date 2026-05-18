# EV CHARGE – Powering Tomorrow

This workspace keeps your existing EV charging UI and wires it to a real Supabase-backed full-stack flow.

## What is included
- Leaflet map + Open Charge Map integration
- Supabase Auth login/signup/session persistence
- Booking creation with duplicate-slot protection
- Payments with optional Razorpay fallback
- Feedback saving to Supabase
- Admin dashboard data loading
- SQL schema with RLS policies and triggers

## Main files
- [index.html](index.html) — existing UI, now bootstrapped for Supabase
- [style.css](style.css) — existing cyberpunk UI styles
- [script.js](script.js) — legacy UI interactions preserved
- [app-fullstack.js](app-fullstack.js) — full-stack bootstrap that wires auth, booking, admin, payment, feedback
- [api.js](api.js) — Supabase client bridge
- [database.js](database.js) — table helpers and pricing logic
- [auth.js](auth.js) — Supabase Auth helpers
- [booking.js](booking.js) — booking workflow
- [payment.js](payment.js) — Razorpay / offline payment flow
- [admin.js](admin.js) — admin data loader
- [map.js](map.js) — Google Maps route navigation helper
- [supabase-schema.sql](supabase-schema.sql) — database schema and RLS policies
- [supabaseApi.js](supabaseApi.js) — fetch-based REST helper

## Setup
1. Copy [.env.example](.env.example) to `.env` and add values.
2. In Supabase, run [supabase-schema.sql](supabase-schema.sql).
3. Make sure email/password auth is enabled in Supabase Auth.
4. Open the project through a local static server.

## Environment variables
- `SUPABASE_URL`
- `SUPABASE_KEY` (anon or publishable key only)
- `OCM_API_KEY`
- `RAZORPAY_KEY_ID` optional
- `ADMIN_EMAILS` optional comma-separated list

## Security notes
- Do not expose Supabase service-role keys in the browser.
- Keep RLS enabled.
- Use server-side code for admin-only or privileged operations when needed.

## Deployment
1. Deploy the static frontend.
2. Add the same environment variables in your host.
3. Configure Supabase Auth and RLS.
4. Add Razorpay checkout only if you want online payments.

If needed, I can next add a small Node/Express API layer for admin-only operations and PDF receipt generation.

## New merged assistance system

The main dashboard now includes:

- Nearby Mechanics
- Emergency Charger
- Booking History (assistance)
- Emergency Support

Files added for integration:

- `ev-assistance-integration.js` - merges new assistance flow into existing UI/navigation/theme
- `backend/` - Node + Express + MongoDB + JWT + RBAC + Socket.IO backend

Backend quick run:

1. `cd backend`
2. Copy `.env.example` to `.env`
3. `npm install`
4. `npm run seed`
5. `npm run dev`

**Poora laptop setup (MongoDB + ports + troubleshooting):**  
→ [`START_HERE.md`](START_HERE.md) (short) · [`COMPLETE_SETUP.md`](COMPLETE_SETUP.md) (detail)

**Windows shortcuts:**  
→ Double-click `start-backend.cmd` (pehle MongoDB / Atlas `.env` set karo), phir ek baar `npm run seed`  
→ Double-click `start-frontend.cmd` — browser: http://localhost:5500/index.html

