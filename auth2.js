import { getUserByPhone } from './database.js';

const SESSION_KEY = 'ev_charge_supabase_session';
const authState = { session: null, user: null, profile: null, ready: false };
const listeners = new Set();

const config = {
  url: (window.__ENV && window.__ENV.SUPABASE_URL) || 'https://dqizypvphrlyqqpuhgbs.supabase.co',
  key: (window.__ENV && window.__ENV.SUPABASE_KEY) || 'sb_publishable_hoPrUqauw7fPUi_eV9T2iQ_PcTUndHE'
};

function baseUrl(path) {
  return `${config.url.replace(/\/+$/, '')}${path}`;
}

function headers(extra = {}) {
  return {
    apikey: config.key,
    Authorization: `Bearer ${config.key}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...extra
  };
}

function readSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeSession(session) {
  try {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  } catch {}
}

function notify(event, session) {
  listeners.forEach((cb) => {
    try { cb(event, session); } catch {}
  });
}

function setState(session) {
  authState.session = session || null;
  authState.user = session?.user || null;
  authState.ready = true;
  window.EVApp = window.EVApp || {};
  window.EVApp.authState = authState;
  writeSession(session || null);
  notify(session ? 'SIGNED_IN' : 'SIGNED_OUT', session || null);
}

async function authRequest(path, { method = 'GET', body = null, accessToken = null } = {}) {
  const res = await fetch(baseUrl(path), {
    method,
    headers: headers(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    body: body == null ? undefined : JSON.stringify(body)
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const message = data?.error_description || data?.msg || data?.message || res.statusText || 'Auth request failed';
    throw new Error(message);
  }
  return data;
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

function isStrongPassword(password) {
  const v = String(password || '');
  return v.length >= 8 && /[A-Z]/.test(v) && /[a-z]/.test(v) && /\d/.test(v);
}

function isValidPhone(phone) {
  return /^[+]?[0-9]{10,15}$/.test(String(phone || '').replace(/\s+/g, ''));
}

function bestName(user) {
  const meta = user?.user_metadata || {};
  return meta.full_name || meta.name || user?.email?.split('@')[0] || 'User';
}

async function syncProfile(user) {
  if (!user) return null;
  const profile = {
    id: user.id,
    name: bestName(user),
    email: user.email || '',
    phone: user.user_metadata?.phone || ''
  };
  authState.profile = profile;
  return profile;
}

async function restoreSession() {
  const session = readSession();
  if (session) {
    setState(session);
    await syncProfile(session.user);
    return session;
  }
  authState.ready = true;
  return null;
}

async function getCurrentSession() {
  return { data: { session: authState.session || readSession() }, error: null };
}

async function signup({ name, email, phone, password }) {
  if (!name || !isValidEmail(email) || !isStrongPassword(password) || !isValidPhone(phone)) {
    throw new Error('Please enter valid name, email, phone and a strong password.');
  }
  const data = await authRequest('/auth/v1/signup', {
    method: 'POST',
    body: {
      email,
      password,
      data: { full_name: name, phone }
    }
  });
  if (data?.session) setState(data.session);
  if (data?.user) await syncProfile(data.user);
  return data;
}

async function signInWithPassword(identifier, password) {
  const raw = String(identifier || '').trim();
  let email = raw;
  if (!isValidEmail(raw)) {
    const phoneRes = await getUserByPhone(raw);
    email = phoneRes?.data?.[0]?.email || raw;
  }
  const data = await authRequest('/auth/v1/token?grant_type=password', {
    method: 'POST',
    body: { email, password }
  });
  if (data?.access_token) {
    setState({
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: data.expires_at,
      token_type: data.token_type,
      user: data.user
    });
    await syncProfile(data.user);
  }
  return data;
}

async function signInWithOtp(identifier) {
  const raw = String(identifier || '').trim();
  const body = isValidEmail(raw)
    ? { email: raw, options: { emailRedirectTo: window.location.origin + window.location.pathname } }
    : { phone: raw, channel: 'sms' };
  return authRequest('/auth/v1/otp', { method: 'POST', body });
}

async function signOut() {
  const session = authState.session || readSession();
  if (session?.access_token) {
    try { await authRequest('/auth/v1/logout', { method: 'POST', accessToken: session.access_token }); } catch {}
  }
  authState.session = null;
  authState.user = null;
  authState.profile = null;
  writeSession(null);
  notify('SIGNED_OUT', null);
}

function onAuthStateChange(callback) {
  listeners.add(callback);
  return { data: { subscription: { unsubscribe: () => listeners.delete(callback) } } };
}

window.EVApp = window.EVApp || {};
window.EVApp.authState = authState;
window.EVApp.auth = {
  state: authState,
  isValidEmail,
  isStrongPassword,
  isValidPhone,
  restoreSession,
  signup,
  signInWithPassword,
  signInWithOtp,
  signOut,
  syncProfile,
  getCurrentSession,
  onAuthStateChange
};

window.supabase = window.supabase || {
  auth: {
    getSession: async () => ({ data: { session: authState.session || readSession() }, error: null }),
    signUp: ({ email, password, options }) => signup({
      name: options?.data?.full_name || options?.data?.name || '',
      email,
      phone: options?.data?.phone || '',
      password
    }),
    signInWithPassword: ({ email, password }) => signInWithPassword(email, password),
    signInWithOtp: ({ email, phone }) => signInWithOtp(email || phone),
    signOut,
    onAuthStateChange
  }
};

export { authState, isValidEmail, isStrongPassword, isValidPhone, restoreSession, signup, signInWithPassword, signInWithOtp, signOut, syncProfile, getCurrentSession, onAuthStateChange };
export default window.EVApp.auth;
