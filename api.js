import client, { createSupabaseClient } from './supabaseApi.js';

const config = {
  url: (window.__ENV && window.__ENV.SUPABASE_URL) || 'https://dqizypvphrlyqqpuhgbs.supabase.co',
  key: (window.__ENV && window.__ENV.SUPABASE_KEY) || 'sb_publishable_hoPrUqauw7fPUi_eV9T2iQ_PcTUndHE'
};

const api = client || createSupabaseClient(config);

function withSelect(select = '*') {
  return { select };
}

async function rpc(path, method = 'GET', query = null, body = null, token = null, headers = {}) {
  return api.request({ method, path, query, body, token, headers });
}

window.EVApp = window.EVApp || {};
window.EVApp.api = api;
window.EVApp.rpc = rpc;
window.EVApp.config = config;

export { api, rpc, withSelect };
export default api;
