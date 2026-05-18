# EV Charge - Quick Verification & Testing Guide

## ✅ Setup Checklist

### Database Connection
1. **Verify Supabase credentials in `index.html`:**
   ```html
   <meta name="env:SUPABASE_URL" content="https://dqizypvphrlyqqpuhgbs.supabase.co">
   <meta name="env:SUPABASE_ANON_KEY" content="sb_publishable_hoPrUqauw7fPUi_eV9T2iQ_PcTUndHE">
   ```
   - ✓ SUPABASE_URL present
   - ✓ SUPABASE_ANON_KEY present

2. **Verify tables exist in Supabase:**
   - `auth.users` (managed by Supabase)
   - `public.users` (profiles)
   - `public.charging_stations`
   - `public.bookings`
   - `public.payments`
   - `public.charging_sessions`
   - `public.feedback`
   - `public.admin_logs`

### Code Integration
- ✓ `script.js` has `loadUserBookings()` function
- ✓ `confirmBooking()` creates bookings via `sbTable()`
- ✓ `renderBookings()` displays Supabase data
- ✓ `initAll()` calls `loadUserBookings()`
- ✓ `doLogin()` calls `initAll()`

---

## 🧪 Testing Scenarios

### Scenario 1: User Registration & Login

**Steps:**
1. Open app at `index.html`
2. Switch to User Signup tab
3. Enter:
   - Name: "Test User"
   - Phone: "9876543210"
   - Email: "testuser@gmail.com"
   - Password: "Test@1234"
4. Click "User Signup →"
5. Enter OTP shown in yellow box
6. Click "Verify OTP →"

**Expected:**
- ✓ User saved to `auth.users`
- ✓ Profile created in `public.users`
- ✓ Dashboard opens
- ✓ "DB connected" badge shows green

**If fails:**
- Check browser console for errors
- Verify Supabase URL & key in index.html
- Check Supabase RLS policies allow INSERT to `users` table

---

### Scenario 2: Create a Booking

**Steps:**
1. On dashboard, click "Book Slot" in nav
2. Click station card from list (e.g., "GreenTech Charging Station")
3. Pick a future date on calendar
4. Select a time slot (e.g., "10:00 AM")
5. Verify summary shows:
   - Station name
   - Date
   - Time
   - Charger type
   - Est. Cost
6. Click "✓ Confirm Booking"

**Expected:**
- ✓ Booking modal with QR code appears
- ✓ Toast: "✅ Booking confirmed!"
- ✓ New row in `bookings` table with:
  - user_id = logged-in user
  - station_id = station UUID
  - booking_date = selected date (ISO)
  - booking_time = selected time
  - booking_status = "pending"
  - payment_status = "pending"
- ✓ Payment record created in `payments` table

**If fails:**
- Check browser DevTools Network tab
- Look for 400/401/403/500 errors from Supabase
- Verify RLS policies allow INSERT on `bookings` and `payments`
- Ensure user_id is valid and present in session

---

### Scenario 3: View & Manage Bookings

**Steps:**
1. Click "My Bookings" in nav
2. Default shows "Upcoming" tab
3. Verify latest booking appears with:
   - Station name
   - Address
   - Date
   - Time
   - Charger type
   - Cost
   - Status badge (should be "Pending")
4. Click "Details" button
5. Click "Cancel" button on a booking

**Expected:**
- ✓ Booking details modal appears
- ✓ Cancel updates `booking_status` to "cancelled"
- ✓ Toast: "Booking cancelled..."
- ✓ Booking moves to "Cancelled" tab or disappears from Upcoming
- ✓ User can still see in "Cancelled" tab

**If fails:**
- Check that `user_id` query filter works
- Verify bookings fetched with correct filter

---

### Scenario 4: Admin Dashboard

**Steps:**
1. Switch to "Admin Login" tab
2. Email: "admin@ev.com" (or approved admin email)
3. Password: "Admin@123" (or test admin password)
4. Click "Admin Login →"
5. Enter OTP and verify
6. Should see Admin dashboard

**Admin Features:**
- [ ] View all users, bookings, stations, payments
- [ ] Update booking status (pending → approved → completed)
- [ ] Add/edit/delete stations
- [ ] View feedback
- [ ] See revenue stats

---

## 🔍 Verification Queries (Run in Supabase Studio)

### Check User Created
```sql
SELECT id, email, role, created_at FROM public.users 
WHERE email = 'testuser@gmail.com' LIMIT 1;
```

### Check Booking Created
```sql
SELECT id, user_id, station_id, booking_date, booking_time, booking_status, estimated_cost 
FROM public.bookings 
WHERE user_id = 'YOUR_USER_UUID' 
ORDER BY created_at DESC LIMIT 5;
```

### Check Payment Created
```sql
SELECT id, booking_id, user_id, amount, payment_status, created_at 
FROM public.payments 
ORDER BY created_at DESC LIMIT 5;
```

### Check Stations
```sql
SELECT id, station_name, address, charger_type, available_slots, total_slots, price_per_unit 
FROM public.charging_stations 
ORDER BY created_at DESC LIMIT 10;
```

---

## 🐛 Troubleshooting

### Issue: "DB offline" badge (red)
**Solution:**
- Check network connection
- Verify Supabase URL is correct
- Check if Supabase project is running
- Try refreshing page

### Issue: "Invalid credentials" on login
**Solution:**
- Verify email/password are correct
- Check user exists in `auth.users`
- Try OTP fallback (shown in yellow box)
- Check if email is in admin allowlist (for admin login)

### Issue: Booking fails with 401/403
**Solution:**
- Check if token is expired (localStorage may have stale token)
- Verify RLS policies on `bookings` table:
  - Users should be able to INSERT their own bookings
  - Should be able to SELECT their own bookings
  - Should NOT be able to UPDATE/DELETE others' bookings

### Issue: Station not found error
**Solution:**
- App auto-creates station if not found
- Check if insertion to `charging_stations` is failing
- Verify RLS policy allows anonymous INSERT (or use service role key)

### Issue: "Slot already booked" error
**Solution:**
- Try different time slot
- Check `bookings` table for conflict
- Filter by same date and time to verify

---

## 📊 Performance Tips

- **First load:** ~1-2s (bookings fetch + render)
- **Booking creation:** ~2-3s (DB write + modal show)
- **Tab switch:** Instant (data already in memory)
- **Refresh bookings:** Can be done manually or on navigation

---

## 📝 Logs to Monitor

### Browser Console
- `loadUserBookings` - Fetched X bookings
- `confirmBooking error` - Any booking creation failures
- Supabase request errors show full error stack

### Supabase Logs
- Check `auth` logs for login/signup events
- Monitor `rest` API logs for query performance
- Watch RLS policy violations (403 errors)

---

## 🎯 Success Criteria

✅ **Complete when:**
1. User can register → Profile saved ✓
2. User can login → Session created ✓
3. User can book slot → Booking saved ✓
4. User can view bookings → Data loads from DB ✓
5. User can cancel booking → Status updated ✓
6. Admin can manage all bookings/stations ✓
7. Demo data shows as fallback if DB unavailable ✓
8. All UI remains unchanged ✓

---

**Built with:** Vanilla HTML/CSS/JS + Supabase + Open Charge Map
**Status:** ✅ Fully Database-Driven
