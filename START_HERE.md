# EV Charge — Turant start (Windows)

## Teen cheezein chahiye

1. **Node.js** — [nodejs.org](https://nodejs.org) se LTS install karo  
2. **MongoDB** — niche Option A (Atlas, free) ya Option B (local)  
3. **Frontend** — browser me HTML serve karna (Live Server ya Python)

---

## Step 1 — MongoDB (ek choose karo)

### Option A — MongoDB Atlas (recommended, free)

1. [mongodb.com/cloud/atlas](https://www.mongodb.com/cloud/atlas) → account banao  
2. Free cluster banao → **Database Access** → user + password  
3. **Network Access** → `0.0.0.0/0` allow (demo ke liye)  
4. **Connect** → Drivers → connection string copy karo  
5. `backend\.env` file me `MONGO_URI=` ke baad woh string paste karo (password replace karo)

### Option B — Local MongoDB

1. [MongoDB Community Server](https://www.mongodb.com/try/download/community) Windows installer  
2. Install karo, service **Running** honi chahiye  
3. `backend\.env` me rahe: `MONGO_URI=mongodb://127.0.0.1:27017`

---

## Step 2 — Backend

PowerShell / CMD:

```bat
cd "c:\Users\AWC\OneDrive\Desktop\EV CHARGER\ev charger\backend"
copy .env.example .env
```

`.env` edit karke `MONGO_URI` aur `JWT_SECRET` set karo (Atlas use kar rahe ho to sirf `MONGO_URI`).

Phir:

```bat
npm install
npm run seed
npm run dev
```

**Success:** terminal me dikhega — `EV backend + site: http://127.0.0.1:5001/`  
Is terminal ko **band mat karo**.

---

## Step 3 — Browser (ab zyada tar sirf yeh)

Backend chalte hi **site + API dono** port **5001** pe milte hain:

**http://127.0.0.1:5001/**

(Optional) Purana tareeka: alag static server + `http://127.0.0.1:5500/index.html` — `start-frontend.cmd`.

Galati mat karo: sirf `http://127.0.0.1` bina port ke mat kholo → **ERR_CONNECTION_REFUSED**.

Quick reference: `WEB_URL.txt`

---

## Demo login (seed ke baad)

| Role  | Email               | Password   |
|-------|---------------------|------------|
| Admin | admin@evcharge.com  | Admin@123  |
| User  | user@evcharge.com   | User@123   |

---

## Problem: ERR_CONNECTION_REFUSED

| URL fail ho raha hai | Matlab |
|------------------------|--------|
| `:5500` | Frontend server start nahi — Step 3 dubara |
| `:5001` | Backend start nahi — Step 2, ya MongoDB galat / down |

Zyaada detail: `COMPLETE_SETUP.md`
