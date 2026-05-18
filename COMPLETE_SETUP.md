# EV Charge — Poora setup (production-like local demo)

Yeh document tumhare laptop par **frontend + backend + MongoDB** ek saath chalane ke liye hai.

---

## Architecture

| Part | Technology | Port (default) |
|------|------------|----------------|
| UI | Static HTML/CSS/JS (`index.html`) | `5500` (tum choose kar sakte ho) |
| API + Socket.IO | Node.js Express (`backend/`) | `5001` |
| Database | MongoDB (local ya Atlas) | `27017` (local) |

Integration file: `ev-assistance-integration.js`  
API base URL: `http://localhost:5001/api` (override: browser console me `window.EV_ASSIST_API_BASE = 'http://...'/api'`)

---

## 1. Prerequisites

- **Node.js** LTS (v18+ recommended): https://nodejs.org  
- **Git** optional  
- **MongoDB** — ek option:
  - **Atlas** (cloud, free): setup seed ke liye URI string  
  - **Local**: MongoDB Community + service running

---

## 2. MongoDB setup

### A) MongoDB Atlas (recommended for quick demo)

1. Create project → **Build a Database** → FREE **M0**  
2. Region choose → Create  
3. **Database Access** → Add user (username + password) → save  
4. **Network Access** → Add IP Address → **Allow access from anywhere** `0.0.0.0/0` (demo only)  
5. **Database** → Connect → **Drivers** → copy connection string  
6. Replace `<password>` with your user password  
7. Example:

```env
MONGO_URI=mongodb+srv://myuser:mypass@cluster0.xxxxx.mongodb.net/?retryWrites=true&w=majority
```

### B) Local MongoDB on Windows

1. Download **MongoDB Community Server** MSI  
2. Install with **Install MongoDB as a Service** checked  
3. Services (`services.msc`) → **MongoDB** → Running  
4. Default URI:

```env
MONGO_URI=mongodb://127.0.0.1:27017
```

---

## 3. Backend setup (`backend/`)

Open terminal in:

`EV CHARGER\ev charger\backend`

### 3.1 Environment

```bat
copy .env.example .env
```

Edit `.env`:

| Variable | Meaning |
|----------|---------|
| `PORT` | API port (default `5001`) |
| `MONGO_URI` | MongoDB connection string |
| `MONGO_DB_NAME` | Database name (default `ev_charge_main`) |
| `JWT_SECRET` | Long random string (production me zaroor badlo) |
| `CLIENT_ORIGIN` | Frontend URL(s), CORS — e.g. `http://127.0.0.1:5500` |

**Important:** Jo URL browser me use karoge (localhost vs 127.0.0.1), `CLIENT_ORIGIN` me wahi pattern rakho taaki CORS block na ho.

### 3.2 Install & seed & run

```bat
npm install
npm run seed
npm run dev
```

Expected log line:

`EV backend running at http://localhost:5001`

### 3.3 Verify API

Browser ya curl:

`http://localhost:5001/api/health` → `{"ok":true}`

---

## 4. Frontend setup

Static files ko **HTTP server** se serve karo (direct `file://` se kabhi-kabhi fetch/CORS issues aate hain).

### Option A — Python (already installed on many PCs)

```bat
cd "c:\Users\AWC\OneDrive\Desktop\EV CHARGER\ev charger"
python -m http.server 5500
```

Open: **http://localhost:5500/index.html**

### Option B — VS Code Live Server

Extension **Live Server** → `index.html` par right-click → Open with Live Server  
Default port **5500** hota hai — agar alag ho to `backend\.env` me `CLIENT_ORIGIN` update karo.

### Option C — `npx serve`

```bat
npx serve -l 5500
```

---

## 5. Socket.IO

Frontend `ev-assistance-integration.js` connects to `http://localhost:5001`.  
Backend chal raha ho to real-time events kaam karenge.

---

## 6. Demo accounts (after `npm run seed`)

| Role | Email | Password |
|------|-------|----------|
| Admin | admin@evcharge.com | Admin@123 |
| User | user@evcharge.com | User@123 |

Supabase wala purana login flow alag hai; **JWT login** ke liye yeh emails use karo (integration layer JWT try karti hai, fail ho to Supabase fallback).

---

## 7. Troubleshooting

### ERR_CONNECTION_REFUSED on port 5500

- Frontend server start nahi hua — Section 4 dubara.

### ERR_CONNECTION_REFUSED on port 5001

- Backend terminal band hai ya crash — terminal error padho  
- MongoDB connect fail → often server listen hi nahi karta — `MONGO_URI` check karo  
- Atlas: IP whitelist + correct password in URI

### CORS error in browser console

- `CLIENT_ORIGIN` in `backend\.env` must match exact origin, e.g. `http://localhost:5500` **or** `http://127.0.0.1:5500` (don’t mix if browser uses one).

### “MongoDB service not found”

- Local MongoDB install nahi hai → use **Atlas** OR install Community Server.

---

## 8. Optional helper scripts (same folder as `index.html`)

- `start-frontend.cmd` — double-click se port 5500 server  
- `start-backend.cmd` — pehle `backend` me `.env` bana lo, phir double-click

---

## 9. File map (quick)

| Path | Role |
|------|------|
| `index.html` | Main UI |
| `ev-assistance-integration.js` | Mechanics + charger + JWT + admin sync |
| `backend/src/server.js` | HTTP + Socket.IO |
| `backend/src/seed.js` | Demo users + mechanics + providers |

---

End — ab tum poora stack local par chala sakte ho.
