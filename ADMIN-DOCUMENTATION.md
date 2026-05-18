# 🛡️ ADMIN PORTAL - Complete Documentation

## Overview

The Admin Portal is a comprehensive management system for the EV Charging Network. It allows administrators to manage users, bookings, charging stations, payments, and view real-time analytics.

---

## 📋 Table of Contents

1. [Installation & Setup](#installation--setup)
2. [Admin Login](#admin-login)
3. [Dashboard Features](#dashboard-features)
4. [User Management](#user-management)
5. [Booking Management](#booking-management)
6. [Station Management](#station-management)
7. [Payment Management](#payment-management)
8. [Security](#security)
9. [Database Schema](#database-schema)
10. [API Integration](#api-integration)

---

## 🚀 Installation & Setup

### Prerequisites
- Supabase project configured
- EV Charge app running at `http://localhost:8000`
- Admin credentials (email + password)

### Step 1: Database Setup

Run the SQL schema in Supabase SQL Editor:

```bash
# File: supabase-admin-schema.sql
# Location: /Users/macbook/Desktop/ev charger/supabase-admin-schema.sql
```

This creates all required tables with RLS policies.

### Step 2: Create Admin User

**Option A: Via Database**
```sql
-- Update role of existing user to admin
UPDATE public.users
SET role = 'admin'
WHERE email = 'admin@yourdomain.com';
```

**Option B: Via App Registration**
1. Sign up user normally via login page
2. Update role in database (as shown above)

### Step 3: Access Admin Panel

1. Navigate to `http://localhost:8000`
2. Click **Admin Login** tab
3. Enter admin email and password
4. Click **Admin Login →**

---

## 👤 Admin Login

### Login Fields
- **Admin Email**: Email registered with admin role
- **Password**: User's password

### Protection
- ✅ Role verification from database
- ✅ Non-admin users cannot access
- ✅ Session validation required

### Flow
```
Admin Login Form
    ↓
Password Verification (Supabase Auth)
    ↓
Load User Profile + Check Role
    ↓
Access Admin Dashboard
```

---

## 📊 Dashboard Features

### Stats Cards

Located at the top of the dashboard:

| Card | Shows | Source |
|------|-------|--------|
| 👥 Users | Total registered users | users table count |
| 📅 Bookings | Total bookings | bookings table count |
| 💰 Revenue | Sum of all payments | payments.amount |
| ⚡ Sessions | Active charging sessions | charging_sessions where status='active' |
| 🏢 Stations | Total charging stations | charging_stations table count |
| ⏳ Pending | Awaiting approval | bookings where status='pending' |

### Recent Activity

Shows:
- New user registrations
- Booking updates
- Charging sessions started
- Payments received

---

## 👥 User Management

### Features

#### View All Users
- Table with: Email, Name, Role, Status, Join Date
- Search by email or name in real-time
- Shows user registration date

#### Block/Unblock Users
```javascript
// Status values: 'active' or 'blocked'
// Blocked users cannot login or create bookings
```

#### Delete Users
- Permanently removes user account
- Cascades to related bookings/payments
- Action is irreversible

#### User Actions
| Action | Effect |
|--------|--------|
| Edit | View user profile details |
| Block | Set status to 'blocked' |
| Unblock | Set status to 'active' |
| Delete | Remove user permanently |

---

## 📅 Booking Management

### Features

#### View Bookings
- Table with: Booking ID, Station, Date, Status, Cost
- Sort by multiple criteria
- See estimated booking cost

#### Filter by Status

**Buttons:** All | Pending | Approved | Completed | Cancelled

```javascript
// Pending: Awaiting admin approval
// Approved: Confirmed by admin
// Completed: Charging session finished
// Cancelled: User or admin cancelled
```

#### Approve Booking
- Set status to `approved`
- User can proceed with charging
- Booking time slot is reserved

#### Reject Booking
- Set status to `cancelled`
- User cannot use this slot
- No cost charged

#### Mark as Completed
- Change approved bookings to `completed`
- Final cost is recorded
- Frees up the charging slot

#### View Details
- See booking details
- Station information
- User information
- Cost breakdown

---

## ⚡ Station Management

### Features

#### Add New Station
**Form Fields:**
- Station Name (required)
- Address (required)
- Latitude (required)
- Longitude (required)
- Charger Type (AC Level 1 / AC Level 2 / DC Fast)
- Available Slots (number)
- Price Per Unit (₹)

**Example:**
```json
{
  "name": "GreenTech Hub",
  "address": "MP Nagar, Bhopal",
  "latitude": 23.1815,
  "longitude": 77.4084,
  "charger_type": "DC Fast",
  "total_slots": 6,
  "available_slots": 6,
  "price_per_unit": 12.00
}
```

#### Edit Station
- Click **Edit** button on station card
- Modify any field
- Save changes

#### Station Status

| Status | Meaning | Users Can Book |
|--------|---------|---|
| Active | Station operational | Yes |
| Inactive | Closed temporarily | No |
| Maintenance | Under maintenance | No |

#### Delete Station
- Removes station permanently
- Related bookings are affected
- Cannot be undone

#### Available Slots
- Shows: Current Available / Total Slots
- Decreases when bookings approved
- Increases when bookings completed/cancelled

---

## 💳 Payment Management

### Features

#### View Payments
- Table with: Payment ID, Amount, Status, Method, Date
- Track transaction history
- See payment method used

#### Filter by Status

**Buttons:** All | Completed | Pending | Failed

```javascript
// Completed: Successfully received
// Pending: Awaiting confirmation
// Failed: Transaction failed
// Refunded: Refund processed
```

#### Payment Methods
- Card
- Mobile Wallet
- Bank Transfer
- Cash (on-site)

#### Transaction Details
- Payment ID (unique identifier)
- Amount in ₹
- Transaction status
- Payment method
- Timestamp

---

## 🔒 Security

### Authentication
- Session-based authentication
- Role-based access control (RBAC)
- Admin role verification on every action

### Authorization
- Non-admin users cannot access `/admin`
- All database operations require admin role
- RLS policies enforce data isolation

### Data Protection
- Passwords hashed in Supabase Auth
- Sensitive data encrypted at rest
- Session tokens expire after inactivity

### Audit Trail
- All admin actions logged
- Timestamps on all records
- User identification for actions

### Best Practices
1. ✅ Use strong admin passwords
2. ✅ Regularly review user activity
3. ✅ Block suspicious accounts immediately
4. ✅ Keep station data up-to-date
5. ✅ Monitor payment failures
6. ✅ Rotate admin credentials periodically

---

## 📊 Database Schema

### Users Table
```sql
CREATE TABLE public.users (
  id UUID PRIMARY KEY,
  email VARCHAR UNIQUE NOT NULL,
  name VARCHAR,
  phone VARCHAR,
  role VARCHAR DEFAULT 'user',  -- 'user' or 'admin'
  status VARCHAR DEFAULT 'active',  -- 'active' or 'blocked'
  created_at TIMESTAMP DEFAULT NOW()
);
```

### Charging Stations Table
```sql
CREATE TABLE public.charging_stations (
  id UUID PRIMARY KEY,
  name VARCHAR NOT NULL,
  address TEXT NOT NULL,
  latitude FLOAT,
  longitude FLOAT,
  charger_type VARCHAR,
  total_slots INT DEFAULT 4,
  available_slots INT DEFAULT 4,
  price_per_unit DECIMAL(10, 2),
  status VARCHAR DEFAULT 'active'
);
```

### Bookings Table
```sql
CREATE TABLE public.bookings (
  id UUID PRIMARY KEY,
  user_id UUID REFERENCES public.users(id),
  station_id UUID REFERENCES public.charging_stations(id),
  booking_date DATE,
  start_time TIME,
  end_time TIME,
  status VARCHAR DEFAULT 'pending',
  estimated_cost DECIMAL(10, 2)
);
```

### Payments Table
```sql
CREATE TABLE public.payments (
  id UUID PRIMARY KEY,
  booking_id UUID REFERENCES public.bookings(id),
  user_id UUID REFERENCES public.users(id),
  amount DECIMAL(10, 2),
  status VARCHAR DEFAULT 'pending',
  payment_method VARCHAR,
  transaction_id VARCHAR UNIQUE
);
```

### Charging Sessions Table
```sql
CREATE TABLE public.charging_sessions (
  id UUID PRIMARY KEY,
  booking_id UUID REFERENCES public.bookings(id),
  user_id UUID REFERENCES public.users(id),
  station_id UUID REFERENCES public.charging_stations(id),
  start_time TIMESTAMP,
  end_time TIMESTAMP,
  units_consumed DECIMAL(10, 2),
  total_cost DECIMAL(10, 2),
  status VARCHAR DEFAULT 'active'
);
```

### Feedback Table
```sql
CREATE TABLE public.feedback (
  id UUID PRIMARY KEY,
  user_id UUID REFERENCES public.users(id),
  rating INT CHECK (rating >= 1 AND rating <= 5),
  comment TEXT,
  created_at TIMESTAMP
);
```

---

## 🔌 API Integration

### Database Queries

All admin operations use `sbTable()` helper:

```javascript
// Get all users
const users = await sbTable('users', 'select=*', 'GET', null, token);

// Add station
await sbTable('charging_stations', '', 'POST', stationData, token);

// Update booking status
await sbTable('bookings', `id=eq.${bookingId}`, 'PATCH', { status: 'approved' }, token);

// Delete user
await sbTable('users', `id=eq.${userId}`, 'DELETE', null, token);
```

### Helper Functions

| Function | Purpose |
|----------|---------|
| `adminLoadDashboard()` | Load all stats |
| `adminLoadUsers()` | Fetch users |
| `adminToggleUserStatus()` | Block/unblock user |
| `adminLoadBookings()` | Fetch bookings |
| `adminUpdateBookingStatus()` | Change booking status |
| `adminLoadStations()` | Fetch stations |
| `adminSaveStation()` | Add/update station |
| `adminDeleteStation()` | Remove station |
| `adminLoadPayments()` | Fetch payments |
| `initAdmin()` | Initialize admin panel |

---

## 🎯 Common Tasks

### Add a New Charging Station
1. Go to **Stations** tab
2. Click **➕ Add Station**
3. Fill form:
   - Name: "EcoCharge Hub"
   - Address: "Kolar Road, Bhopal"
   - Coordinates: 23.17, 77.38
   - Type: "DC Fast"
   - Slots: 8
   - Price: ₹10/unit
4. Click **Save Station**

### Approve a Pending Booking
1. Go to **Bookings** tab
2. Filter: Click **⏳ Pending**
3. Find booking
4. Click **Approve**
5. Status changes to "Approved"

### Block a Suspicious User
1. Go to **Users** tab
2. Search user email
3. Click **Block**
4. User status becomes "blocked"
5. User cannot login or book

### View Payment History
1. Go to **Payments** tab
2. See all transactions with amounts and dates
3. Filter by status (Completed/Failed/Pending)
4. Click on transaction for details

---

## 📱 Responsive Design

Admin panel works on:
- ✅ Desktop (full features)
- ✅ Tablet (optimized tables)
- ✅ Mobile (stacked layout)

---

## 🆘 Troubleshooting

### "Admin access denied" error
- **Cause:** User role is not 'admin'
- **Solution:** Update user role in database

### Cannot add station
- **Cause:** Missing required fields
- **Solution:** Fill all form fields (name, address, coordinates)

### Bookings not loading
- **Cause:** Database connection error
- **Solution:** Check session validity, refresh page

### Payment status not updating
- **Cause:** RLS policy restriction
- **Solution:** Verify admin user has correct role in DB

---

## 📞 Support

For issues or questions:
1. Check browser console for errors (F12)
2. Verify Supabase connection
3. Ensure admin role is set correctly
4. Review database RLS policies

---

**Last Updated:** May 12, 2026  
**Version:** 1.0  
**Status:** Production Ready ✅
