/*
  Supabase REST API client (fetch-based)
  - Supports CRUD for any table
  - Auto-attaches `apikey` and `Authorization: Bearer <token|key>`
  - Environment variable support via window.__ENV or process.env
  - Pagination via query params
  - Returns clean JSON: { data, error, status }
*/

const defaultConfig = {
  SUPABASE_URL: (typeof window !== 'undefined' && window.__ENV && window.__ENV.SUPABASE_URL) || process.env.SUPABASE_URL || 'https://dqizypvphrlyqqpuhgbs.supabase.co',
  SUPABASE_KEY: (typeof window !== 'undefined' && window.__ENV && window.__ENV.SUPABASE_KEY) || process.env.SUPABASE_KEY || 'sb_publishable_hoPrUqauw7fPUi_eV9T2iQ_PcTUndHE',
  API_BASE_PATH: '/rest/v1/',
  DEFAULT_HEADERS: {
    'Content-Type': 'application/json',
    Accept: 'application/json'
  }
};

function buildQueryString(q) {
  if (!q) return '';
  if (typeof q === 'string') return q.startsWith('?') ? q : `?${q}`;
  const params = new URLSearchParams();
  Object.entries(q).forEach(([k, v]) => {
    if (v === undefined || v === null) return;
    // if value is array, append multiple
    if (Array.isArray(v)) {
      v.forEach((vv) => params.append(k, String(vv)));
    } else {
      params.append(k, String(v));
    }
  });
  const s = params.toString();
  return s ? `?${s}` : '';
}

function normalizeResponse(res) {
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) return res.json();
  return res.text().then((t) => ({ raw: t }));
}

function createSupabaseClient({ url, key, apiBasePath, defaultHeaders } = {}) {
  const SUPABASE_URL = (url || defaultConfig.SUPABASE_URL).replace(/\/+$/g, '');
  const SUPABASE_KEY = key || defaultConfig.SUPABASE_KEY;
  const API_BASE_PATH = apiBasePath || defaultConfig.API_BASE_PATH;
  const BASE = `${SUPABASE_URL}${API_BASE_PATH}`;

  async function request({ method = 'GET', path = '', query = null, body = null, token = null, headers = {} } = {}) {
    const qs = buildQueryString(query);
    const url = `${BASE}${path}${qs}`;
    const authToken = token || SUPABASE_KEY;
    const hdrs = Object.assign({}, defaultConfig.DEFAULT_HEADERS, defaultHeaders || {}, headers, {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${authToken}`
    });

    const opts = { method, headers: hdrs };
    if (body !== null && body !== undefined) {
      opts.body = typeof body === 'string' ? body : JSON.stringify(body);
    }

    try {
      const res = await fetch(url, opts);
      const status = res.status;
      const parsed = await normalizeResponse(res).catch(() => null);
      if (!res.ok) {
        const error = parsed || { message: res.statusText || 'Request error' };
        return { data: null, error, status };
      }
      return { data: parsed, error: null, status };
    } catch (err) {
      return { data: null, error: { message: err.message || 'Network Error' }, status: 0 };
    }
  }

  // Generic CRUD helpers
  return {
    // raw request exposing underlying functionality
    request,

    // GET all records (supports select, filters, limit, offset, order etc as query)
    async getAll(table, { select = '*', query = null, token = null } = {}) {
      const q = Object.assign({}, query || {});
      if (select) q.select = select;
      return request({ method: 'GET', path: encodeURIComponent(table), query: q, token });
    },

    // GET single by primary key (id). For composite pk, caller supplies appropriate filter via `query`.
    async getById(table, id, { pk = 'id', select = '*', token = null, query = null } = {}) {
      const path = `${encodeURIComponent(table)}`;
      // Build filter: e.g. id=eq.123
      const q = Object.assign({}, query || {});
      q.select = select;
      q[`${pk}`] = `eq.${id}`;
      return request({ method: 'GET', path, query: q, token });
    },

    // INSERT new record(s). data can be object or array. returns representation by default.
    async insert(table, data, { token = null, returning = 'representation' } = {}) {
      const hdrs = { Prefer: `return=${returning}` };
      return request({ method: 'POST', path: encodeURIComponent(table), body: data, token, headers: hdrs });
    },

    // UPDATE record(s). Use query to target rows (e.g. id=eq.1), or supply `id` and pk to target single row.
    async update(table, data, { id = null, pk = 'id', query = null, token = null, returning = 'representation' } = {}) {
      let path = encodeURIComponent(table);
      let q = Object.assign({}, query || {});
      if (id !== null && id !== undefined) {
        q[`${pk}`] = `eq.${id}`;
      }
      const hdrs = { Prefer: `return=${returning}` };
      return request({ method: 'PATCH', path, query: q, body: data, token, headers: hdrs });
    },

    // DELETE record(s). Use query to target rows or use id+pk.
    async delete(table, { id = null, pk = 'id', query = null, token = null, returning = 'minimal' } = {}) {
      let path = encodeURIComponent(table);
      let q = Object.assign({}, query || {});
      if (id !== null && id !== undefined) {
        q[`${pk}`] = `eq.${id}`;
      }
      const hdrs = { Prefer: `return=${returning}` };
      return request({ method: 'DELETE', path, query: q, token, headers: hdrs });
    }
  };
}

// default exported client instance (uses env/defaults)
const client = createSupabaseClient();
export { createSupabaseClient };
export default client;
