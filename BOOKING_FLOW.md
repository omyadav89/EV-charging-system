# EV Charge App - Booking Flow Documentation

## Overview
The booking system is now **fully database-driven** using Supabase. All bookings are persisted to the live database and user bookings are automatically loaded and refreshed.

## Booking Flow

### 1. **User Login**
- User enters email/password → `doUserLogin()` → `supabaseLogin()` (Supabase auth)
- Session saved to localStorage
- On successful login → `doLogin()` → `initAll()` → `loadUserBookings()`
- User bookings fetched from `bookings` table (all tabs: upcoming, completed, cancelled)

### 2. **Station Selection**
- User navigates to **Book Slot** page (`id="page-book"`)
- `renderStationSelection()` fetches live stations from `charging_stations` table
- User selects station → `selStation()` sets `selSta`, `selStaAddr`

### 3. **Date & Time Selection**
- Calendar rendered with `renderCal()` - past dates disabled
- User picks date → `pickDay()` sets `selDate`
- Time slots displayed with `selSlot()` → sets `selSlotTxt`

### 4. **Booking Confirmation**
- User clicks "✓ Confirm Booking" button → `confirmBooking()`

**`confirmBooking()` flow:**
```javascript
1. Validate: station + date + time slot selected ✓
2. Get user session from localStorage ✓
3. Parse selected date to ISO format (YYYY-MM-DD) ✓
4. Get charger type & cost from booking summary UI ✓
5. Resolve station:
   - Query: SELECT id FROM charging_stations WHERE station_name = ${selSta}
   - If NOT found → Create new station with POST to /charging_stations
6. Conflict check:
   - Query: SELECT id FROM bookings 
     WHERE station_id = ${stationId} 
     AND booking_date = ${isoDate}
     AND booking_time = ${selSlotTxt}
     AND booking_status != 'cancelled'
   - If slot taken → Error toast, return
7. Create booking:
   - POST to /bookings with:
     {
       user_id: session.user.id,
       station_id: stationId,
       booking_date: isoDate,
       booking_time: selSlotTxt,
       charger_type: chargerType,
       estimated_cost: costValue,
       payment_status: 'pending',
       booking_status: 'pending',
       created_at: now
     }
8. Create payment record:
   - POST to /payments with booking_id, user_id, amount, etc.
9. Refresh user bookings:
   - Call loadUserBookings() to pull latest bookings from DB
10. Show confirmation modal with QR code
11. Reload bookings UI
```

### 5. **Viewing Bookings**
- User navigates to **My Bookings** page
- Three tabs: Upcoming, Completed, Cancelled
- `renderBookings(tab)` displays:
  - Supabase data (if `userBookings.length > 0`)
  - Falls back to local demo data if no Supabase bookings

**Booking display fields:**
- Station name
- Address
- Date (booking_date)
- Time (booking_time)
- Charger type
- Estimated cost
- Status badge (pending, approved, completed, cancelled)

### 6. **Cancelling Bookings**
- User clicks "✕ Cancel" on an upcoming booking
- `cancelBooking(bookingId)` called
- PATCH request sent: `PATCH /bookings?id=eq.${bookingId}` → `{ booking_status: 'cancelled' }`
- User bookings refreshed
- Toast: "Booking cancelled. Refund processing..."

## Database Schema

### `bookings` table
| Column | Type | Notes |
|--------|------|-------|
| id | UUID | Primary key |
| user_id | UUID | Foreign key → users.id |
| station_id | UUID | Foreign key → charging_stations.id |
| booking_date | DATE | YYYY-MM-DD |
| booking_time | TEXT | HH:MM AM/PM |
| charger_type | TEXT | e.g., "DC Fast" |
| estimated_cost | NUMERIC | In rupees |
| payment_status | TEXT | pending, paid, failed |
| booking_status | TEXT | pending, confirmed, approved, completed, cancelled |
| created_at | TIMESTAMP | Auto |

### `charging_stations` table
| Column | Type | Notes |
|--------|------|-------|
| id | UUID | Primary key |
| station_name | TEXT | Name |
| address | TEXT | Full address |
| charger_type | TEXT | DC Fast, AC Level 2, Supercharger |
| total_slots | INT | Total charging points |
| available_slots | INT | Available right now |
| price_per_unit | NUMERIC | ₹ per kWh |
| status | TEXT | active, inactive, maintenance |
| created_at | TIMESTAMP | Auto |

### `payments` table
| Column | Type | Notes |
|--------|------|-------|
| id | UUID | Primary key |
| booking_id | UUID | Foreign key → bookings.id |
| user_id | UUID | Foreign key → users.id |
| amount | NUMERIC | Amount in rupees |
| payment_method | TEXT | wallet, razorpay, upi |
| payment_status | TEXT | pending, paid, failed |
| created_at | TIMESTAMP | Auto |

## API Endpoints Used

### Authentication
- `POST /auth/v1/token?grant_type=password` - User login
- `POST /auth/v1/signup` - User registration
- `POST /auth/v1/logout` - Logout

### Bookings (REST API)
- `GET /rest/v1/bookings?user_id=eq.${userId}` - Fetch user bookings
- `POST /rest/v1/bookings` - Create new booking
- `PATCH /rest/v1/bookings?id=eq.${id}` - Update booking status
- `GET /rest/v1/bookings?station_id=eq.${id}&booking_date=eq.${date}` - Check slot availability

### Stations
- `GET /rest/v1/charging_stations?order=available_slots.desc` - Fetch all stations
- `POST /rest/v1/charging_stations` - Create new station (if doesn't exist)
- `GET /rest/v1/charging_stations?station_name=eq.${name}` - Find by name

### Payments
- `POST /rest/v1/payments` - Record payment

## Error Handling

### Common Errors & Recovery

| Error | Cause | Solution |
|-------|-------|----------|
| "Slot already booked" | Two users booking same slot simultaneously | Show available slots, retry with different time |
| "Session expired" | Token expired or not logged in | Redirect to login page |
| "Failed to resolve station" | Station not found in DB and creation failed | Show toast, check network, retry |
| "Unable to convert date" | Date parsing failed | Validate date format on client |
| Supabase offline | Network or server issue | Show "DB offline" badge, fallback to demo data |

## Local Fallback

If Supabase is unavailable:
- App still shows demo bookings from local `bookings` object
- Demo data from [booking.js] or static arrays in script.js
- UI continues to work with mock data
- Real operations fail gracefully with clear error messages

## State Variables

### Global Booking State
```javascript
let userBookings = [];        // Fetched from Supabase (bookings table)
let selSta = null;            // Selected station name
let selStaAddr = '';          // Selected station address  
let selDate = null;           // Selected date (e.g., "22 May 2024")
let selSlotTxt = null;        // Selected time slot (e.g., "10:00 AM")
let curTab = 'upcoming';      // Current bookings tab

// Demo data (fallback)
const bookings = {
  upcoming: [...],            // Demo bookings
  completed: [...],
  cancelled: [...]
};
```

## UI Components

### Book Slot Page (`#page-book`)
- Station selection grid (`#station-list`)
- Calendar (`#cal-g`)
- Time slots grid (`#slots-g`)
- Booking summary card (right panel)
- Confirm button → `confirmBooking()`

### My Bookings Page (`#page-bookings`)
- Three tabs: Upcoming, Completed, Cancelled
- Bookings grid (`#bkg-grid`)
- Per-booking actions: Cancel, Details, Navigate, Rebook, Receipt

## Performance & Optimization

- **Lazy loading:** Bookings loaded on page navigation only
- **Caching:** User bookings stored in `userBookings[]` during session
- **Debouncing:** Calendar & slot selection don't trigger DB calls
- **Conflict prevention:** Pre-check slot availability before booking

## Testing Checklist

- [ ] Login → Load user bookings ✓
- [ ] Select station, date, time → Booking created ✓
- [ ] View My Bookings → Shows DB data ✓
- [ ] Cancel booking → Status updated ✓
- [ ] Switch tabs → Correct bookings shown ✓
- [ ] Admin can view all bookings ✓
- [ ] Slot conflict detection works ✓
- [ ] Admin can update booking status ✓
- [ ] Admin can manage stations ✓

---

**Last Updated:** Session with Supabase integration
**Version:** 1.0 (Fully Database-Driven)
