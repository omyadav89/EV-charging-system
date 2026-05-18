// database.js — small wrapper for common Supabase REST operations used by app
// Relies on existing `sbTable(table)` and `sbRequest(path, opts)` helpers present in project.

const DB = {
  table(name){
    if (typeof sbTable === 'function') return sbTable(name);
    return {
      select: (cols='*')=> sbRequest(`/rest/v1/${name}?select=${encodeURIComponent(cols)}`, {method:'GET'}),
      insert: (row)=> sbRequest(`/rest/v1/${name}`, {method:'POST', body:row}),
      update: (id, row)=> sbRequest(`/rest/v1/${name}?id=eq.${id}`, {method:'PATCH', body:row}),
      delete: (id)=> sbRequest(`/rest/v1/${name}?id=eq.${id}`, {method:'DELETE'})
    };
  },

  async fetchStations(){
    if (typeof sbTable === 'function') return sbTable('charging_stations').select('*').order('created_at', {ascending:false});
    return DB.table('charging_stations').select('*');
  },

  async fetchAvailableStations(){
    if (typeof sbTable === 'function') return sbTable('charging_stations').select('*').gt('available_slots',0).order('distance', {ascending:true});
    return DB.table('charging_stations').select('*');
  },

  async fetchBookingsForUser(user_id){
    if (typeof sbTable === 'function') return sbTable('bookings').select('*').eq('user_id',user_id).order('created_at',{ascending:false});
    return DB.table('bookings').select(`*`).then(r=> r.filter(b=>b.user_id===user_id));
  }
};

window.DB = DB;

// Classic script (index.html) cannot use `import`. Same REST shape as supabaseApi.js.
function createEvDbRestClient() {
  const SUPABASE_URL = String((window.__ENV && window.__ENV.SUPABASE_URL) || '').replace(/\/+$/g, '');
  const SUPABASE_KEY =
    (window.__ENV && window.__ENV.SUPABASE_ANON_KEY) ||
    (window.__ENV && window.__ENV.SUPABASE_KEY) ||
    '';
  const BASE = `${SUPABASE_URL}/rest/v1/`;

  function buildQueryString(q) {
    if (!q) return '';
    if (typeof q === 'string') return q.startsWith('?') ? q : `?${q}`;
    const params = new URLSearchParams();
    Object.entries(q).forEach(([k, v]) => {
      if (v === undefined || v === null) return;
      if (Array.isArray(v)) v.forEach((vv) => params.append(k, String(vv)));
      else params.append(k, String(v));
    });
    const s = params.toString();
    return s ? `?${s}` : '';
  }

  async function normalizeResponse(res) {
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('application/json')) return res.json();
    return res.text().then((t) => ({ raw: t }));
  }

  async function request({ method = 'GET', path = '', query = null, body = null, token = null, headers = {} } = {}) {
    const qs = buildQueryString(query);
    const url = `${BASE}${path}${qs}`;
    const authToken = token || SUPABASE_KEY;
    const hdrs = Object.assign(
      { 'Content-Type': 'application/json', Accept: 'application/json' },
      headers,
      { apikey: SUPABASE_KEY, Authorization: `Bearer ${authToken}` }
    );
    const opts = { method, headers: hdrs };
    if (body != null && body !== undefined) {
      opts.body = typeof body === 'string' ? body : JSON.stringify(body);
    }
    try {
      const res = await fetch(url, opts);
      const status = res.status;
      const parsed = await normalizeResponse(res).catch(() => null);
      if (!res.ok) {
        return { data: null, error: parsed || { message: res.statusText || 'Request error' }, status };
      }
      return { data: parsed, error: null, status };
    } catch (err) {
      return { data: null, error: { message: err.message || 'Network Error' }, status: 0 };
    }
  }

  return {
    request,
    async getAll(table, { select = '*', query = null, token = null } = {}) {
      const q = Object.assign({}, query || {});
      if (select) q.select = select;
      return request({ method: 'GET', path: encodeURIComponent(table), query: q, token });
    },
    async insert(table, data, { token = null, returning = 'representation' } = {}) {
      return request({
        method: 'POST',
        path: encodeURIComponent(table),
        body: data,
        token,
        headers: { Prefer: `return=${returning}` }
      });
    },
    async update(table, data, { id = null, pk = 'id', query = null, token = null, returning = 'representation' } = {}) {
      const q = Object.assign({}, query || {});
      if (id !== null && id !== undefined) q[`${pk}`] = `eq.${id}`;
      return request({
        method: 'PATCH',
        path: encodeURIComponent(table),
        query: q,
        body: data,
        token,
        headers: { Prefer: `return=${returning}` }
      });
    },
    async delete(table, { id = null, pk = 'id', query = null, token = null, returning = 'minimal' } = {}) {
      const q = Object.assign({}, query || {});
      if (id !== null && id !== undefined) q[`${pk}`] = `eq.${id}`;
      return request({
        method: 'DELETE',
        path: encodeURIComponent(table),
        query: q,
        token,
        headers: { Prefer: `return=${returning}` }
      });
    }
  };
}

const api = createEvDbRestClient();
window.EVApp = window.EVApp || {};
window.EVApp.api = window.EVApp.api || api;

const TABLES = {
  USERS: 'users',
  STATIONS: 'charging_stations',
  BOOKINGS: 'bookings',
  PAYMENTS: 'payments',
  FEEDBACK: 'feedback',
  SESSIONS: 'charging_sessions',
  LOGS: 'admin_logs'
};

const CHARGER_PRICING = {
  'AC Slow Charging': 10,
  'DC Fast Charging': 18,
  'Supercharger': 25,
  'AC Level 2': 10,
  'DC Fast': 18,
  'Supercharger': 25
};

const normalizeText = (value = '') => String(value).trim();
const onlyDigits = (value = '') => String(value).replace(/\D+/g, '');

function sanitizeHtml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function calcEstimatedCost(chargerType, units = 0) {
  const rate = CHARGER_PRICING[chargerType] || 15;
  return Math.round(Number(units || 0) * rate);
}

async function upsertProfile({ id, name, email, phone }) {
  const payload = {
    id,
    name: normalizeText(name),
    email: normalizeText(email).toLowerCase(),
    phone: onlyDigits(phone),
    created_at: new Date().toISOString()
  };
  return api.request({
    method: 'POST',
    path: TABLES.USERS,
    query: { on_conflict: 'id' },
    body: payload,
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' }
  });
}

async function getUserByEmail(email) {
  return api.getAll(TABLES.USERS, {
    select: '*',
    query: { email: `eq.${normalizeText(email).toLowerCase()}`, limit: 1 }
  });
}

async function getUserByPhone(phone) {
  return api.getAll(TABLES.USERS, {
    select: '*',
    query: { phone: `eq.${onlyDigits(phone)}`, limit: 1 }
  });
}

async function getStations({ search = '', chargerType = '', status = '', limit = 100 } = {}) {
  const q = { select: '*', limit };
  if (search) q.station_name = `ilike.%${search}%`;
  if (chargerType) q.charger_type = `eq.${chargerType}`;
  if (status) q.status = `eq.${status}`;
  return api.getAll(TABLES.STATIONS, { select: '*', query: q });
}

async function getBookingsByUser(userId) {
  return api.getAll(TABLES.BOOKINGS, {
    select: '*',
    query: { user_id: `eq.${userId}`, order: 'created_at.desc' }
  });
}

async function getBookingsByStationAndDate(stationId, bookingDate) {
  return api.getAll(TABLES.BOOKINGS, {
    select: '*',
    query: {
      station_id: `eq.${stationId}`,
      booking_date: `eq.${bookingDate}`,
      booking_status: 'neq.cancelled'
    }
  });
}

async function createStation(station) {
  return api.insert(TABLES.STATIONS, station);
}

async function updateStation(id, station) {
  return api.update(TABLES.STATIONS, station, { id });
}

async function deleteStation(id) {
  return api.delete(TABLES.STATIONS, { id });
}

async function createBooking(data) {
  return api.insert(TABLES.BOOKINGS, data);
}

async function updateBooking(id, data) {
  return api.update(TABLES.BOOKINGS, data, { id });
}

async function createPayment(data) {
  return api.insert(TABLES.PAYMENTS, data);
}

async function createFeedback(data) {
  return api.insert(TABLES.FEEDBACK, data);
}

async function createSession(data) {
  return api.insert(TABLES.SESSIONS, data);
}

async function logAdmin(action) {
  return api.insert(TABLES.LOGS, { action, created_at: new Date().toISOString() });
}

window.EVApp.db = {
  TABLES,
  CHARGER_PRICING,
  sanitizeHtml,
  calcEstimatedCost,
  upsertProfile,
  getUserByEmail,
  getUserByPhone,
  getStations,
  getBookingsByUser,
  getBookingsByStationAndDate,
  createStation,
  updateStation,
  deleteStation,
  createBooking,
  updateBooking,
  createPayment,
  createFeedback,
  createSession,
  logAdmin
};
