# EV Charge - Supabase Helper Functions Reference

## Authentication Helpers

### `sbRequest(path, body, method, token)`
Generic Supabase REST request wrapper.

**Parameters:**
- `path` (string): API path e.g., `/auth/v1/login`, `/rest/v1/users`
- `body` (object|null): Request payload
- `method` (string): GET, POST, PATCH, DELETE
- `token` (string|null): JWT token (optional, uses API key if null)

**Returns:** Response data or throws error

**Example:**
```javascript
const data = await sbRequest('/auth/v1/token?grant_type=password', 
  { email: 'user@example.com', password: 'pass123' }, 
  'POST');
```

---

### `sbTable(table, query, method, body, token)`
Supabase REST table helper (SELECT, INSERT, UPDATE, DELETE).

**Parameters:**
- `table` (string): Table name e.g., `bookings`, `users`, `charging_stations`
- `query` (string): URL query string e.g., `select=*&limit=10&id=eq.123`
- `method` (string): GET, POST, PATCH, DELETE
- `body` (object|null): Data payload for write operations
- `token` (string|null): JWT token

**Returns:** Array of rows or single object

**Examples:**
```javascript
// GET all bookings for user
const bookings = await sbTable('bookings',
  `select=*&user_id=eq.${userId}&order=created_at.desc`,
  'GET', null, token);

// POST new booking
const booking = await sbTable('bookings', '', 'POST', 
  {
    user_id: userId,
    station_id: stationId,
    booking_date: '2024-05-22',
    booking_time: '10:00 AM',
    estimated_cost: 180,
    booking_status: 'pending'
  }, token);

// PATCH update booking status
await sbTable('bookings', `id=eq.${bookingId}`, 'PATCH',
  { booking_status: 'completed' }, token);

// DELETE booking
await sbTable('bookings', `id=eq.${bookingId}`, 'DELETE', null, token);
```

---

## Session & Auth

### `getStoredSession()`
Retrieve session from localStorage.

**Returns:** Session object or null
```javascript
{ 
  access_token: "...",
  refresh_token: "...",
  expires_at: 123456789,
  user: { id, email, user_metadata, ... }
}
```

---

### `getAccessToken()`
Get just the access token (JWT).

**Returns:** Token string or null

---

### `saveSupabaseSession(session)`
Save session to localStorage.

**Parameters:**
- `session` (object|null): Session to store (null to clear)

---

### `supabaseLogin(email, password)`
Login with email & password.

**Parameters:**
- `email` (string): User email
- `password` (string): Password

**Returns:** Session with user data

**Throws:** Error if credentials invalid

---

### `supabaseSignup(name, email, phone, password, role)`
Register new user.

**Parameters:**
- `name` (string): Full name
- `email` (string): Email
- `phone` (string): Phone number
- `password` (string): Must be 8+ chars, include number & symbol
- `role` (string): 'user' or 'admin'

**Returns:** Session with user data

---

### `loadCurrentProfile(session)`
Fetch user profile from `users` table and populate `currentProfile`, `currentUserRole`.

**Parameters:**
- `session` (object): Supabase session

---

### `upsertUserProfile(session, {name, phone, role})`
Save or update user profile.

**Parameters:**
- `session` (object): Supabase session
- `name` (string): Full name
- `phone` (string): Phone
- `role` (string): 'user' or 'admin'

---

### `restoreSupabaseSession()`
On app startup: restore session from localStorage and init dashboard if valid.

**Returns:** Session or null

---

## Booking Operations

### `loadUserBookings()`
Fetch all user's bookings from `bookings` table and populate `userBookings[]`.

**Sets:** `userBookings`, `userBookings.upcoming`, `.completed`, `.cancelled`

---

### `confirmBooking()`
Create new booking: station validation → slot conflict check → create booking & payment → refresh UI.

**UI Requirements:**
- `selSta` (string): Selected station name
- `selDate` (string): Selected date ("DD MMM YYYY")
- `selSlotTxt` (string): Selected time ("HH:MM AM/PM")

**Process:**
1. Validate inputs
2. Parse date to ISO format
3. Get/create station
4. Check slot availability
5. Create booking
6. Create payment
7. Refresh bookings
8. Show confirmation modal

**Throws:** Error with toast message on failure

---

### `cancelBooking(bookingId)`
Cancel a booking by ID.

**Parameters:**
- `bookingId` (string): UUID of booking

**Updates:** `booking_status` to 'cancelled'

---

### `renderBookings(tab)`
Display bookings from Supabase or demo data.

**Parameters:**
- `tab` (string): 'upcoming', 'completed', or 'cancelled'

**Renders:** `#bkg-grid` with booking cards

---

### `renderStationSelection()`
Load stations from `charging_stations` table and display in selection grid.

**Renders:** `#station-list` with clickable station cards

---

### `getStationIdByName(stationName, token)`
Look up station ID by name.

**Parameters:**
- `stationName` (string): Station name to find
- `token` (string): JWT token

**Returns:** Station UUID or null

---

### `categorizeBookings(bookings)`
Split bookings array into {upcoming, completed, cancelled}.

**Parameters:**
- `bookings` (array): Booking objects

**Returns:**
```javascript
{
  upcoming: [...],    // booking_status in ['pending', 'confirmed', 'approved']
  completed: [...],   // booking_status === 'completed'
  cancelled: [...]    // booking_status === 'cancelled'
}
```

---

## Admin Operations

### `initAdmin()`
Load all admin data: users, bookings, stations, payments, sessions, feedback.

**Renders:**
- User table
- Booking table with actions
- Station cards with actions
- Payment list
- Session table
- Feedback list
- Admin charts

---

### `adminLoadDashboard()`
Load admin stats: user count, booking count, revenue, sessions, etc.

---

### `adminLoadBookings()`
Fetch all bookings (admin view).

---

### `adminUpdateBookingStatus(bookingId, newStatus)`
Change booking status (pending → approved → completed).

**Parameters:**
- `bookingId` (string): Booking UUID
- `newStatus` (string): 'pending', 'approved', 'completed', 'cancelled'

---

### `adminLoadStations()`
Fetch all stations for admin management.

---

### `adminSaveStation()`
Create or update station via admin form.

**Form fields:**
- `#admin-station-name`
- `#admin-station-address`
- `#admin-station-price`
- `#admin-station-total` (total slots)
- `#admin-station-available` (available slots)

---

### `adminDeleteStation(stationId)`
Delete a station.

---

## Utility Functions

### `applyAuthUser(user)`
Update UI with logged-in user info: avatar initials, name.

**Parameters:**
- `user` (object): User from session

**Updates:**
- `#u-av` (avatar)
- `#u-name` (display name)

---

### `applyRoleAccess(role)`
Show/hide admin nav button based on role.

**Parameters:**
- `role` (string): 'user' or 'admin'

**Side effects:**
- Shows/hides `#nav-admin-btn`
- Restricts access to `#page-admin`

---

### `setDBStatus(connected)`
Update DB connection indicator.

**Parameters:**
- `connected` (boolean): true = green, false = red

**Updates:** `#db-status` element

---

### `checkDatabaseConnection()`
Test Supabase connectivity.

**Returns:** true if connected, false if offline

---

### `sbHeaders(extra)`
Build Supabase HTTP headers with auth token.

**Parameters:**
- `extra` (object): Additional headers to merge

**Returns:** Complete headers object

---

### `generateLocalOtp(email, context)`
Generate 6-digit OTP for local testing (no email send).

**Parameters:**
- `email` (string): Email to display
- `context` (string): 'login' or 'signup'

**Sets:** `otp`, `otpPhone`, `otpExpiry`, `otpMethod`

**Shows:** OTP input screen with code displayed

---

## Database Query Patterns

### Select with Filters
```javascript
await sbTable('bookings', 
  `select=*&user_id=eq.${userId}&booking_status=eq.pending&limit=10`,
  'GET', null, token);
```

### Select Specific Columns
```javascript
await sbTable('users',
  `select=id,name,email,role&limit=100`,
  'GET', null, token);
```

### Order Results
```javascript
await sbTable('bookings',
  `select=*&order=created_at.desc&limit=20`,
  'GET', null, token);
```

### Insert Multiple
```javascript
await sbTable('payments', '', 'POST',
  [
    { booking_id: '123', amount: 100 },
    { booking_id: '456', amount: 200 }
  ],
  token);
```

### Update with Conditions
```javascript
await sbTable('bookings',
  `id=eq.${bookingId}&user_id=eq.${userId}`,  // Safety check
  'PATCH',
  { booking_status: 'completed' },
  token);
```

### Delete with Safety
```javascript
await sbTable('bookings',
  `id=eq.${bookingId}&user_id=eq.${userId}`,  // Only own booking
  'DELETE', null, token);
```

---

## Environment Configuration

### Meta Tags in index.html
```html
<meta name="env:SUPABASE_URL" content="https://...">
<meta name="env:SUPABASE_ANON_KEY" content="sb_publishable_...">
<meta name="env:ADMIN_EMAILS" content="admin@example.com,admin2@example.com">
<meta name="env:OCM_API_KEY" content="...">
```

### Access in Code
```javascript
const SUPABASE_URL = window.__ENV?.SUPABASE_URL;
const SUPABASE_KEY = window.__ENV?.SUPABASE_ANON_KEY;
const ADMIN_EMAILS = window.__ENV?.ADMIN_EMAILS;
```

---

## Error Handling

### Common Errors
```javascript
try {
  await sbRequest('/auth/v1/token', {...}, 'POST');
} catch (error) {
  // error.message = "Invalid login credentials (status 400)"
  // error.response = { error, error_description, ... }
}
```

### Toast Notifications
```javascript
showToast('✅ Success message');      // Green
showToast('❌ Error message', true);  // Red
```

### Validation
```javascript
if (!email.includes('@')) {
  showToast('❌ Invalid email', true);
  return;
}
```

---

## Constants & Data

### Booking Status Values
```javascript
'pending'    // Awaiting approval
'confirmed' // User confirmed
'approved'  // Admin approved
'completed' // Charging finished
'cancelled' // User cancelled
```

### Payment Status Values
```javascript
'pending'   // Waiting for payment
'paid'      // Payment successful
'failed'    // Payment failed
```

### Charger Types
```javascript
'AC Slow Charging'
'DC Fast Charging'
'AC Level 2'
'Supercharger'
```

### User Roles
```javascript
'user'      // Regular user
'admin'     // Administrator
```

---

## Debugging Tips

### Check Session
```javascript
console.log(getStoredSession());
```

### Check User Bookings
```javascript
console.log(userBookings);
```

### Check Network Requests
1. Open DevTools → Network tab
2. Filter by `supabase.co`
3. Look for 200 (success) or 4xx/5xx (errors)

### Check Browser Console
- Errors auto-logged with context
- All `sbRequest` calls show status
- Booking operations log "booking sync failed" if error

---

**Reference Guide v1.0** | Last Updated: Current Session
