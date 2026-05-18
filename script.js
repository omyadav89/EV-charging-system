// ═══════════════════ STATE ═══════════════════
let dark=true,selSta=null,selStaAddr='';
let selDate=null,selSlotTxt=null,curTab='upcoming';
let currentAuthRole='user';
let currentUserRole='user';
let currentProfile=null;
window.GUEST_BROWSE=false;

// EmailJS Configuration
const EMAILJS_CONFIG = {
  PUBLIC_KEY: 'uGwwqgL8ZBmNbw4Q6',
  SERVICE_ID: 'service_e68eqqs',
  TEMPLATE_ID: 'template_0qqs0bv'
};
const EMAILJS_SEND_OPTS = { publicKey: EMAILJS_CONFIG.PUBLIC_KEY };

function isLocalDevHost() {
  const h = String(location.hostname || '').toLowerCase();
  return h === '127.0.0.1' || h === 'localhost';
}

function localOtpFallback(email, name, isAdmin) {
  if (!isLocalDevHost()) return false;
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const otp = generateOTP();
  otpStorage[normalizedEmail] = { otp: normalizeOtpValue(otp), timestamp: Date.now(), attempts: 0 };
  console.warn('[local dev] EmailJS unavailable — OTP:', otp);
  showToast('Local test OTP: ' + otp + ' (email skip — sirf is PC par)', true);
  if (isAdmin) showAdminOTPVerification(email);
  else showOTPVerification(email);
  return true;
}

// OTP State
let otpStorage = {};
let currentSignupEmail = '';
let currentSignupData = {};
let currentAdminSignupEmail = '';
let currentAdminSignupData = {};

// Initialize EmailJS (v4 needs init({ publicKey }) — not init(string))
window.EMAILJS_READY = false;
const EMAILJS_CDN_URLS = [
  'https://cdn.jsdelivr.net/npm/@emailjs/browser@4/dist/email.min.js',
  'https://unpkg.com/@emailjs/browser@4/dist/email.min.js'
];

function getEmailJsLib() {
  if (typeof emailjs !== 'undefined') return emailjs;
  if (typeof window !== 'undefined' && window.emailjs) return window.emailjs;
  return null;
}

function tryInitEmailJS() {
  const lib = getEmailJsLib();
  if (!lib) return false;
  try {
    lib.init({ publicKey: EMAILJS_CONFIG.PUBLIC_KEY });
    window.EMAILJS_READY = true;
    console.log('✅ EmailJS initialized successfully');
    return true;
  } catch (e) {
    console.error('❌ EmailJS init error:', e);
    return false;
  }
}

function loadEmailJSScript(url) {
  return new Promise((resolve, reject) => {
    if (getEmailJsLib()) {
      resolve(getEmailJsLib());
      return;
    }
    const existing = document.querySelector(`script[data-ev-emailjs="${url}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(getEmailJsLib()));
      existing.addEventListener('error', () => reject(new Error('EmailJS script failed')));
      return;
    }
    const s = document.createElement('script');
    s.src = url;
    s.async = true;
    s.dataset.evEmailjs = url;
    s.onload = () => resolve(getEmailJsLib());
    s.onerror = () => reject(new Error('EmailJS CDN blocked: ' + url));
    document.head.appendChild(s);
  });
}

async function ensureEmailJSReady() {
  if (window.EMAILJS_READY && getEmailJsLib()) return getEmailJsLib();
  if (getEmailJsLib() && !window.EMAILJS_READY) tryInitEmailJS();
  if (window.EMAILJS_READY && getEmailJsLib()) return getEmailJsLib();

  if (getEmailJsLib() && tryInitEmailJS()) return getEmailJsLib();

  for (const url of EMAILJS_CDN_URLS) {
    try {
      await loadEmailJSScript(url);
      if (getEmailJsLib() && tryInitEmailJS()) return getEmailJsLib();
    } catch (e) {
      console.warn('EmailJS load attempt failed:', e.message || e);
    }
  }

  for (let i = 0; i < 50; i++) {
    if (getEmailJsLib() && tryInitEmailJS()) return getEmailJsLib();
    await new Promise((r) => setTimeout(r, 100));
  }

  throw new Error('EmailJS library did not load. Internet / ad-block check karo, phir page refresh.');
}

function initializeEmailJS() {
  tryInitEmailJS();
}

initializeEmailJS();
document.addEventListener('DOMContentLoaded', initializeEmailJS);

let users=JSON.parse(localStorage.getItem('ev_users')||JSON.stringify([{name:'Aman Kumar',phone:'9876543210',email:'aman@ev.com',password:''}]));
function persistLocalUsers(){localStorage.setItem('ev_users',JSON.stringify(users));}
function addLocalUser(user){
  if(!user||!user.email) return;
  const email=String(user.email).trim().toLowerCase();
  const existing=users.find(u=>String(u.email||'').trim().toLowerCase()===email);
  const payload={
    name:user.name||existing?.name||email.split('@')[0],
    email:user.email,
    phone:user.phone??existing?.phone??'',
    password:typeof user.password==='string' && user.password.length?user.password:(existing?.password||''),
    role:user.role||existing?.role||'user'
  };
  if(existing){
    Object.assign(existing,payload);
  }else{
    users.push(payload);
  }
  persistLocalUsers();
}
let userBookings=[];
let bookingStationsCache=[], bookingLocationCenter=null;
let map=null,mapMarkers=[];
let dbConnected=false;
const today=new Date();
let calYr=today.getFullYear(),calMo=today.getMonth();

// ═══════════════════ SUPABASE AUTH HELPERS ═══════════════════
const SUPABASE_URL=(window.__ENV&&window.__ENV.SUPABASE_URL)||'';
const SUPABASE_KEY=(window.__ENV&&window.__ENV.SUPABASE_ANON_KEY)||(window.__ENV&&window.__ENV.SUPABASE_KEY)||'';
const SESSION_KEY='ev_charge_supabase_session';

function supabaseKeyIsPublishable(){
  return String(SUPABASE_KEY||'').startsWith('sb_publishable_');
}

function isSupabaseJwtKey(k){
  return String(k||'').trim().startsWith('eyJ');
}

/** GoTrue password/signup/refresh: legacy anon JWT optional (Dashboard → API → Legacy keys). */
function getSupabaseAuthApiKey(){
  const e=window.__ENV||{};
  const jwtMeta=String(e.SUPABASE_AUTH_JWT||e.SUPABASE_JWT_ANON||'').trim();
  if(isSupabaseJwtKey(jwtMeta)) return jwtMeta;
  const k=String(SUPABASE_KEY||'').trim();
  if(isSupabaseJwtKey(k)) return k;
  return k;
}

/**
 * GoTrue / auth endpoints. With new `sb_publishable_` keys, supabase-js omits `Authorization`
 * unless it is a real JWT (user session) — only `apikey` is sent for anonymous auth calls.
 */
function sbAuthHeaders(extra={}, userAccessToken=null){
  const apiKey=getSupabaseAuthApiKey();
  const h=Object.assign({
    apikey: apiKey,
    'Content-Type':'application/json',
    Accept:'application/json'
  },extra);
  if(userAccessToken){
    h.Authorization=`Bearer ${userAccessToken}`;
    return h;
  }
  if(isSupabaseJwtKey(apiKey)){
    h.Authorization=`Bearer ${apiKey}`;
  }
  return h;
}

function sbHeaders(extra={}){
  const k=SUPABASE_KEY;
  const h=Object.assign({
    apikey: k,
    'Content-Type':'application/json',
    Accept:'application/json'
  },extra);
  if(!h.Authorization && isSupabaseJwtKey(k)){
    h.Authorization=`Bearer ${k}`;
  }
  return h;
}

async function sbRequest(path,body=null,method='POST',token=null){
  if(!SUPABASE_URL||!SUPABASE_KEY){
    throw new Error('Supabase config missing. Set env:SUPABASE_URL and env:SUPABASE_ANON_KEY in index.html');
  }
  const url=`${SUPABASE_URL.replace(/\/+$/,'')}${path}`;
  const res=await fetch(url,{
    method,
    headers: sbHeaders(token?{Authorization:`Bearer ${token}`}:{}),
    body: body==null?undefined:JSON.stringify(body)
  });
  const text=await res.text();
  let data=null;
  try{data=text?JSON.parse(text):null;}catch{data=text;}
  if(!res.ok){
    // Detailed logging for debugging
    console.error('Supabase request error', { url, method, status: res.status, body: data||text });
    const serverMsg = data?.error_description || data?.msg || data?.message
      || (typeof data?.error === 'string' ? data.error : '')
      || (typeof data === 'string' ? data : '')
      || res.statusText || 'Supabase request failed';
    const errMsg = `${serverMsg} (status ${res.status})`;
    // show a user-friendly toast but keep full message in console
    showToast(errMsg,true);
    throw new Error(errMsg);
  }
  return data;
}

/** GoTrue /auth/* — no toast here so login errors show once with clear text */
async function sbAuthRequest(path,body=null,method='POST',token=null){
  if(!SUPABASE_URL||!SUPABASE_KEY){
    throw new Error('Supabase config missing. Set env:SUPABASE_URL and env:SUPABASE_ANON_KEY in index.html');
  }
  if(!getSupabaseAuthApiKey()){
    throw new Error('Auth API key missing. Add anon JWT (`eyJ...`) to env:SUPABASE_ANON_KEY or env:SUPABASE_AUTH_JWT in index.html');
  }
  const url=`${SUPABASE_URL.replace(/\/+$/,'')}${path}`;
  const res=await fetch(url,{
    method,
    headers: sbAuthHeaders({}, token||null),
    body: body==null?undefined:JSON.stringify(body)
  });
  const text=await res.text();
  let data=null;
  try{data=text?JSON.parse(text):null;}catch{data={raw:text};}
  if(!res.ok){
    const desc=String(data?.error_description||'').trim();
    const errStr=String(typeof data?.error==='string'?data.error:'').trim();
    const fromMsg=String(data?.msg||data?.message||'').trim();
    const errCode=String(data?.error_code||data?.code||'').trim();
    const errObj=typeof data?.error==='object'&&data?.error&&!Array.isArray(data.error)
      ? JSON.stringify(data.error)
      : '';
    const msg=String(fromMsg||desc||errStr||errCode||errObj||res.statusText||'Auth failed');
    const e=new Error(msg+` (HTTP ${res.status})`);
    e.httpStatus=res.status;
    e.errorCode=errStr||errCode;
    e.errorDescription=desc||fromMsg;
    e.authPayload=data;
    console.error('Supabase auth error', {path,status:res.status,data,text:text?.slice?.(0,500)});
    throw e;
  }
  return data;
}

function resolveLoginIdentifier(input){
  const value=String(input||'').trim();
  if(!value) return '';
  if(value.includes('@')) return value;
  const localMatch = users.find(u => String(u.phone||'').replace(/\s+/g,'') === value.replace(/\s+/g,'') || String(u.email||'').toLowerCase() === value.toLowerCase());
  return localMatch?.email || value;
}

function saveSupabaseSession(session){
  if(session) localStorage.setItem(SESSION_KEY,JSON.stringify(session));
  else localStorage.removeItem(SESSION_KEY);
}

function applyAuthUser(user){
  if(!user) return;
  const nm=currentProfile?.name||user.user_metadata?.full_name||user.email||'User';
  const initials=nm.split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2);
  const av=document.getElementById('u-av');
  const uname=document.getElementById('u-name');
  if(av) av.textContent=initials;
  if(uname) uname.textContent=nm.split(' ')[0];
}

function getStoredSession(){
  try{return JSON.parse(localStorage.getItem(SESSION_KEY)||'null');}catch{return null;}
}

function getAccessToken(){
  return getStoredSession()?.access_token||null;
}

function decodeJwtPayload(accessToken){
  if(!accessToken||typeof accessToken!=='string') return null;
  const parts=accessToken.split('.');
  if(parts.length<2) return null;
  try{
    let b64=parts[1].replace(/-/g,'+').replace(/_/g,'/');
    while(b64.length%4) b64+='=';
    const json=atob(b64);
    return JSON.parse(json);
  }catch{return null;}
}

function sessionAccessExpired(session,skewSec=90){
  if(!session?.access_token) return true;
  const now=Date.now()/1000;
  if(session.expires_at!=null&&session.expires_at!==''){
    const t=Number(session.expires_at);
    if(Number.isFinite(t)){
      const expSec=t>1e12?t/1000:t;
      return now>=expSec-skewSec;
    }
  }
  const exp=decodeJwtPayload(session.access_token)?.exp;
  if(typeof exp==='number') return now>=exp-skewSec;
  return false;
}

async function refreshSupabaseSessionQuiet(session){
  if(!session?.refresh_token||!SUPABASE_URL||!SUPABASE_KEY) return null;
  try{
    const url=`${SUPABASE_URL.replace(/\/+$/,'')}/auth/v1/token?grant_type=refresh_token`;
    const res=await fetch(url,{method:'POST',headers:sbAuthHeaders(),body:JSON.stringify({refresh_token:session.refresh_token})});
    const text=await res.text();
    let data=null; try{data=text?JSON.parse(text):null;}catch{data=null;}
    if(!res.ok||!data?.access_token) return null;
    const next={
      access_token:data.access_token,
      refresh_token:data.refresh_token||session.refresh_token,
      expires_at:data.expires_at,
      token_type:data.token_type,
      user:data.user||session.user
    };
    saveSupabaseSession(next);
    return next;
  }catch{return null;}
}

async function getUsableSession(){
  const session=getStoredSession();
  if(!session?.access_token) return null;
  if(!sessionAccessExpired(session)) return session;
  const refreshed=await refreshSupabaseSessionQuiet(session);
  if(refreshed) return refreshed;
  saveSupabaseSession(null);
  return null;
}

async function sbTable(table,query='select=*',method='GET',body=null,token=null){
  if(!SUPABASE_URL||!SUPABASE_KEY){
    throw new Error('Supabase config missing. Set env:SUPABASE_URL and env:SUPABASE_ANON_KEY in index.html');
  }
  const qs=query?`?${query}`:'';
  const url = `${SUPABASE_URL.replace(/\/+$/,'')}/rest/v1/${table}${qs}`;
  let authTok=token;

  for(let attempt=0; attempt<2; attempt++){
    const baseExtra = Object.assign({}, authTok?{Authorization:`Bearer ${authTok}`}:{}, method!=='GET'?{Prefer:'return=representation'}:{});
    const headers = sbHeaders(baseExtra);
    if(method!=='GET' && !headers['Content-Type']) headers['Content-Type']='application/json';

    let res = await fetch(url,{ method, headers, body: body==null?undefined:JSON.stringify(body) });
    if(res.status===405 && (method==='PATCH' || method==='DELETE')){
      const overrideHeaders = Object.assign({}, headers, {'X-HTTP-Method-Override': method});
      res = await fetch(url,{ method:'POST', headers: overrideHeaders, body: body==null?undefined:JSON.stringify(body) });
    }
    const text=await res.text();
    let data=[]; try{data=text?JSON.parse(text):[];}catch{data=text;}
    if(res.ok) return data;

    const rawErr=String((data&& (data.message||data.error||data.hint))||text||'');
    const isJwt401=res.status===401&&/jwt|expired/i.test(rawErr);
    if(isJwt401&&authTok&&authTok!==SUPABASE_KEY&&attempt===0){
      const sess=getStoredSession();
      if(sess?.refresh_token){
        const refreshed=await refreshSupabaseSessionQuiet(sess);
        if(refreshed?.access_token){
          authTok=refreshed.access_token;
          continue;
        }
      }
    }

    console.error('Supabase table error', { url, method, status: res.status, body: data||text });
    const serverMsg = (data&& (data.message||data.error)) || res.statusText || 'Table request failed';
    const errMsg = `${serverMsg} (status ${res.status})`;
    
    // Don't show error toast for 404 table not found errors - let caller handle it
    if (res.status !== 404) {
      showToast(errMsg, true);
    }
    
    const err = new Error(errMsg);
    err.status = res.status;
    throw err;
  }
  throw new Error('Table request failed after refresh');
}

async function loadCurrentProfile(session){
  if(!session?.user?.id) return null;
  const metaRole=session.user?.user_metadata?.role||session.user?.app_metadata?.role;
  try{
    const rows=await sbTable('users',`select=id,name,email,phone,role&limit=1&id=eq.${session.user.id}`,'GET',null,session.access_token);
    currentProfile=rows?.[0]||null;
  }catch(e){
    console.warn('loadCurrentProfile: users table',e);
    currentProfile=null;
  }
  currentUserRole=currentProfile?.role||metaRole||'user';
  return currentProfile;
}

function setDBStatus(connected){
  dbConnected=connected;
  const el=document.getElementById('db-status');
  if(!el) return;
  if(connected){
    el.textContent='DB connected';
    el.style.background='rgba(0,230,118,.12)';
    el.style.border='1px solid rgba(0,230,118,.3)';
    el.style.color='var(--g)';
  } else {
    el.textContent='DB offline';
    el.style.background='rgba(255,82,82,.12)';
    el.style.border='1px solid rgba(255,82,82,.3)';
    el.style.color='#ff8a80';
  }
}

async function checkDatabaseConnection(){
  try{
    await sbTable('users','select=id&limit=1','GET',null, SUPABASE_KEY);
    setDBStatus(true);
    return true;
  }catch(e){
    setDBStatus(false);
    return false;
  }
}

function categorizeBookings(bookings){
  const st=(b)=>b.booking_status||b.status;
  const upcoming = bookings.filter(b => { const s=st(b); return s==='pending'||s==='approved'; });
  const completed = bookings.filter(b => st(b)==='completed');
  const cancelled = bookings.filter(b => { const s=st(b); return s==='cancelled'||s==='rejected'; });
  return { upcoming, completed, cancelled };
}

const LOCAL_BOOKINGS_KEY='ev_local_bookings';
function getLocalBookings(){
  try{return JSON.parse(localStorage.getItem(LOCAL_BOOKINGS_KEY)||'[]')||[];}
  catch{return [];}
}
function saveLocalBookings(list){
  try{localStorage.setItem(LOCAL_BOOKINGS_KEY,JSON.stringify(Array.isArray(list)?list:[]));}catch{}
}
function addLocalBooking(booking){
  const list=getLocalBookings();
  list.unshift(booking);
  saveLocalBookings(list);
  return booking;
}
function updateLocalBooking(bookingId, updates){
  const list=getLocalBookings();
  const idx=list.findIndex(b=>String(b.id)===String(bookingId));
  if(idx>=0){
    list[idx]={...list[idx],...updates};
    saveLocalBookings(list);
    return list[idx];
  }
  return null;
}

async function loadUserBookings(){
  await getUsableSession();
  const session = getStoredSession();
  if(!session?.user?.id) return;
  try{
    const sel = encodeURIComponent('id,station_id,booking_date,booking_time,charger_type,estimated_cost,payment_status,booking_status,created_at,charging_stations(station_name,address)');
    const rows = await sbTable('bookings', `select=${sel}&user_id=eq.${session.user.id}&order=booking_date.desc`, 'GET', null, getAccessToken());
    userBookings = (rows || []).map((r) => {
      const st = r.charging_stations;
      const cs = Array.isArray(st) ? st[0] : st;
      return Object.assign({}, r, {
        station_name: cs?.station_name || r.station_name,
        address: cs?.address || r.address,
        name: cs?.station_name || r.station_name
      });
    });
    if(!userBookings.length){
      userBookings = getLocalBookings().filter(b => String(b.user_id||'') === String(session.user.id));
    }
    renderBookings(curTab);
    renderStationSelection();
    return userBookings;
  }catch(e){
    console.warn('loadUserBookings', e);
    userBookings = getLocalBookings().filter(b => String(b.user_id||'') === String(session.user.id));
    renderBookings(curTab);
    renderStationSelection();
    return [];
  }
}

function renderBookings(tab){
  curTab = tab;
  const categories = categorizeBookings(userBookings.length?userBookings:bookings.upcoming.concat(bookings.completed,bookings.cancelled).map(b=>({
    ...b,
    booking_status:b.status,
    estimated_cost: parseInt(b.cost.replace(/[₹,]/g,''),10)
  })));
  const active = categories[tab] || [];
  const g = document.getElementById('bkg-grid');
  if(!g) return;
  if(!active.length){
    g.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:60px;color:var(--tt);font-size:14px;">No ${tab} bookings found.</div>`;
    return;
  }
  g.innerHTML = active.map((b)=>{
    const status = b.booking_status || b.status || 'pending';
    return `<div class="bcf"><div class="bct"><div class="bcimg">⚡</div><div style="flex:1"><div class="bcn">${b.station_name||b.name||'Station'}</div><div class="bca">📍 ${b.address||b.addr||''}</div></div><span class="badge ${status==='confirmed'||status==='approved'?'con':status==='completed'?'comp':'can'}">${status.charAt(0).toUpperCase()+status.slice(1)}</span></div><div class="bcd"><div class="bcdi"><div class="bcdl">📅 Date</div><div class="bcdv">${b.booking_date||b.date||'-'}</div></div><div class="bcdi"><div class="bcdl">🕙 Time</div><div class="bcdv">${b.booking_time||b.time||'-'}</div></div><div class="bcdi"><div class="bcdl">⚡ Type</div><div class="bcdv">${b.charger_type||b.type||'DC Fast'}</div></div><div class="bcdi"><div class="bcdl">₹ Cost</div><div class="bcdv" style="color:var(--g)">₹${Number(b.estimated_cost||0).toFixed(0)}</div></div></div><div class="bkacts">${tab==='upcoming'?`<button class="bkb dan" onclick="cancelBooking('${b.id}')">✕ Cancel</button><button class="bkb out" onclick='openBookingDetails(${JSON.stringify(b.station_name||b.name||'Station')}, ${JSON.stringify(b.address||b.addr||'')}, ${JSON.stringify(b.booking_date||b.date||'-')}, ${JSON.stringify(b.booking_time||b.time||'-')}, ${JSON.stringify(b.charger_type||b.type||'DC Fast')}, ${JSON.stringify(`₹${Number(b.estimated_cost||0).toFixed(0)}`)}, ${JSON.stringify(status)})'>Details</button><button class="bkb pri" onclick='startNav(${JSON.stringify(b.station_name||b.name||'Station')}, ${JSON.stringify(b.address||b.addr||'')})'>🧭 Nav</button>`:''}${tab==='completed'?`<button class="bkb out" onclick="showToast('📥 Receipt!')">📥 Receipt</button><button class="bkb pri" onclick="goPage('book',null)">↩ Rebook</button>`:''}${tab==='cancelled'?`<button class="bkb pri" onclick="goPage('book',null)">↩ Rebook</button>`:''}</div></div>`;
  }).join('');
}

async function cancelBooking(bookingId){
  if(!bookingId) return;
  if(!confirm('Cancel this booking?')) return;
  try{
    if(String(bookingId).startsWith('local-')){
      const list = getLocalBookings().filter(b => String(b.id) !== String(bookingId));
      saveLocalBookings(list);
      await loadUserBookings();
      showToast('Booking cancelled.');
      return;
    }
    await sbTable('bookings', `id=eq.${bookingId}`, 'PATCH', { booking_status:'cancelled' }, getAccessToken());
    await loadUserBookings();
    showToast('Booking cancelled.');
  }catch(e){
    console.warn('cancelBooking', e);
    showToast('Cancellation failed', true);
  }
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function escapeBkHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/"/g, '&quot;');
}

function initBookPageMap() {
  const el = document.getElementById('book-map');
  if (!el || bookMap) return;
  bookMap = L.map('book-map', { scrollWheelZoom: true, tap: true }).setView([20.5937, 78.9629], 5);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© OpenStreetMap',
    maxZoom: 19
  }).addTo(bookMap);
}

function renderBookMapMarkers(stations) {
  if (!bookMap) return;
  bookMapMarkers.forEach((m) => bookMap.removeLayer(m));
  bookMapMarkers = [];
  const pts = [];
  (stations || []).forEach((s) => {
    const lat = parseFloat(s.latitude);
    const lng = parseFloat(s.longitude);
    if (!lat || !lng) return;
    const avail = parseInt(s.available_slots, 10) || 0;
    const total = parseInt(s.total_slots, 10) || 1;
    let col = '#00e676';
    if (avail === 0) col = '#ff4444';
    else if (avail < total / 2) col = '#ffa500';
    const icon = L.divIcon({
      html: `<div style="background:${col};width:26px;height:26px;border-radius:50%;display:flex;align-items:center;justify-content:center;border:2px solid #fff;font-size:14px;box-shadow:0 2px 8px rgba(0,0,0,.35);">⚡</div>`,
      iconSize: [30, 30],
      className: 'book-st-marker'
    });
    const mk = L.marker([lat, lng], { icon }).addTo(bookMap);
    const id = String(s.id);
    const nm = escapeBkHtml(s.station_name || 'EV Charging Station');
    const addr = escapeBkHtml(s.address || '');
    const ctype = escapeBkHtml(String(s.charger_type || '—'));
    const dist = s.distance != null ? `${Number(s.distance).toFixed(1)} km` : (s.distanceDisplay || '—');
    const pop = `
      <div class="ev-popup-card ev-popup-book">
        <div class="ev-popup-badge">EV CHARGE</div>
        <div class="ev-popup-title">${nm}</div>
        <div class="ev-popup-addr">📍 ${addr}</div>
        <ul class="ev-popup-meta">
          <li><span>⚡</span> ${ctype}</li>
          <li><span>📏</span> ${dist}</li>
          <li><span>🔌</span> ${s.available_slots}/${s.total_slots}</li>
          <li><span>💰</span> ₹${Number(s.price_per_unit || 0).toFixed(2)}/unit</li>
        </ul>
        <div class="ev-popup-actions">
          <button type="button" class="ev-popup-btn ev-popup-btn-pri" onclick="selectStationFromBookMap(${JSON.stringify(id)})">Select for booking</button>
        </div>
      </div>`;
    mk.bindPopup(pop, { maxWidth: 300, minWidth: 220, className: 'leaflet-ev-popup-wrap', autoPan: true, closeButton: true });
    bookMapMarkers.push(mk);
    pts.push([lat, lng]);
  });
  if (pts.length === 1) bookMap.setView(pts[0], 12);
  else if (pts.length > 1) {
    const b = L.latLngBounds(pts);
    bookMap.fitBounds(b.pad ? b.pad(0.14) : b);
  }
}

function selectStationFromBookMap(stationId) {
  const s = bookingStationsCache.find((x) => String(x.id) === String(stationId));
  if (!s) {
    showToast('Station nahi mili', true);
    return;
  }
  const avail = Number(s.available_slots || 0);
  const total = Number(s.total_slots || 0);
  document.querySelectorAll('#station-list .ssi').forEach((c) => c.classList.remove('on'));
  const card = Array.from(document.querySelectorAll('#station-list .ssi')).find(
    (c) => c.getAttribute('data-station-id') === String(stationId)
  );
  selStation(
    card || null,
    s.station_name || 'Station',
    s.address || '',
    s.charger_type || 'DC Fast',
    String(s.price_per_unit != null ? s.price_per_unit : '0'),
    `${avail}/${total || 1}`
  );
  if (card) card.classList.add('on');
  try {
    bookMap.closePopup();
  } catch (e) { /* ignore */ }
  showToast(`✅ ${s.station_name} — ab date & time`);
}

async function runBookingLocationSearch() {
  const inp = document.getElementById('booking-location-search');
  const q = inp?.value?.trim();
  if (!q || q.length < 2) {
    showToast('Shehar / area likho (2+ letters)', true);
    return;
  }
  const geo = await geocodeLocation(`${q}, India`);
  if (!geo) {
    showToast('Location match nahi hui — aur detail se likho', true);
    return;
  }
  bookingLocationCenter = { lat: geo.lat, lng: geo.lon };
  const rlabel = document.getElementById('booking-resolved-label');
  if (rlabel) rlabel.textContent = '📍 ' + (geo.display_name || '').split(',').slice(0, 4).join(',');
  const wrap = document.getElementById('booking-suggest-wrap');
  if (wrap) wrap.innerHTML = '';
  const stationSearch = document.getElementById('booking-station-search');
  if (stationSearch) stationSearch.value = '';
  if (typeof window.fetchNearbyStationsFromDB !== 'function') {
    showToast('find-stations.js load hone ka wait karein', true);
    return;
  }
  showToast('🔌 Real nearby stations load ho rahe hain…');
  bookingStationsCache = (await window.fetchNearbyStationsFromDB(geo.lat, geo.lon, 45)) || [];
  initBookPageMap();
  renderStationSelection();
  setTimeout(() => {
    try {
      if (bookMap) bookMap.invalidateSize();
    } catch (e) { /* ignore */ }
  }, 280);
}

function useBookingMyLocation() {
  if (!navigator.geolocation) {
    showToast('GPS support nahi', true);
    return;
  }
  showToast('📍 GPS…');
  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      bookingLocationCenter = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      const rlabel = document.getElementById('booking-resolved-label');
      if (rlabel) rlabel.textContent = '📍 Current location (GPS)';
      if (typeof window.fetchNearbyStationsFromDB !== 'function') return;
      bookingStationsCache = (await window.fetchNearbyStationsFromDB(
        pos.coords.latitude,
        pos.coords.longitude,
        35
      )) || [];
      initBookPageMap();
      renderStationSelection();
      setTimeout(() => {
        try {
          if (bookMap) bookMap.invalidateSize();
        } catch (e) { /* ignore */ }
      }, 280);
      showToast('✅ Aas-paas stations map + list par');
    },
    () => showToast('Location permission allow karein', true),
    { enableHighAccuracy: true, timeout: 14000, maximumAge: 0 }
  );
}

let __bkSuggestAbort = null;
window.__bkSuggestResults = [];

async function updateBookingPlaceSuggestions(raw) {
  const wrap = document.getElementById('booking-suggest-wrap');
  if (!wrap) return;
  const q = (raw || '').trim();
  if (q.length < 2) {
    wrap.innerHTML = '';
    return;
  }
  if (__bkSuggestAbort) __bkSuggestAbort.abort();
  __bkSuggestAbort = new AbortController();
  try {
    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&addressdetails=0&limit=5&countrycodes=in`;
    const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: __bkSuggestAbort.signal });
    if (!res.ok) return;
    const results = await res.json();
    if (!Array.isArray(results) || !results.length) {
      wrap.innerHTML = '<span class="find-suggest-muted">Suggestion nahi — Search dabao</span>';
      return;
    }
    window.__bkSuggestResults = results;
    wrap.innerHTML = results
      .map((r, i) => {
        const short = (r.display_name || '').split(',').slice(0, 3).join(',');
        const safe = short.replace(/</g, '').replace(/"/g, "'");
        return `<button type="button" class="find-suggest-item" onclick="pickBookingSuggestion(${i})">${safe}</button>`;
      })
      .join('');
  } catch (e) {
    if (e.name === 'AbortError') return;
  }
}

function pickBookingSuggestion(i) {
  const r = window.__bkSuggestResults && window.__bkSuggestResults[i];
  if (!r) return;
  const inp = document.getElementById('booking-location-search');
  if (inp) inp.value = r.display_name || '';
  const w = document.getElementById('booking-suggest-wrap');
  if (w) w.innerHTML = '';
  runBookingLocationSearch();
}

async function loadBookingStationsOnPageEnter() {
  initBookPageMap();
  if (bookingStationsCache.length) {
    renderStationSelection();
    setTimeout(() => {
      try {
        if (bookMap) bookMap.invalidateSize();
      } catch (e) { /* ignore */ }
    }, 280);
    return;
  }
  if (typeof window.fetchNearbyStationsFromDB === 'function') {
    bookingLocationCenter = { lat: 20.5937, lng: 78.9629 };
    bookingStationsCache = (await window.fetchNearbyStationsFromDB(20.5937, 78.9629, 2200)) || [];
    const rlabel = document.getElementById('booking-resolved-label');
    if (rlabel && !rlabel.textContent.trim()) {
      rlabel.textContent = '📍 Default: India-wide list — location search se apne area par lao';
    }
  }
  renderStationSelection();
  setTimeout(() => {
    try {
      if (bookMap) bookMap.invalidateSize();
    } catch (e) { /* ignore */ }
  }, 350);
}

function renderStationSelection(){
  const container = document.getElementById('station-list');
  if(!container) return;
  const search = document.getElementById('booking-station-search')?.value?.trim().toLowerCase() || '';
  const sortBy = document.getElementById('booking-station-sort')?.value || 'distance';
  const quick = document.querySelector('.bk-pill.on')?.dataset.bkFilter || 'all';

  const augmentWithDistance = (stations) => {
    if (!bookingLocationCenter || !Array.isArray(stations)) return stations;
    return stations.map((s) => {
      const la = parseFloat(s.latitude);
      const ln = parseFloat(s.longitude);
      if (!la || !ln) return { ...s, distance: 9999 };
      const d = haversineKm(bookingLocationCenter.lat, bookingLocationCenter.lng, la, ln);
      return {
        ...s,
        distance: d,
        distanceDisplay: d < 1 ? `${(d * 1000).toFixed(0)}m` : `${d.toFixed(1)} km`
      };
    });
  };

  const render = (stations)=>{
    const filtered = (stations||[]).filter(s=>{
      const name = String(s.station_name||'').toLowerCase();
      const addr = String(s.address||'').toLowerCase();
      const type = String(s.charger_type||'').toLowerCase();
      const matchesSearch = !search || name.includes(search) || addr.includes(search) || type.includes(search);
      const matchesQuick = quick==='all' || (quick==='dc' && type.includes('dc')) || (quick==='ac' && type.includes('ac')) || (quick==='available' && Number(s.available_slots||0)>0);
      return matchesSearch && matchesQuick;
    }).sort((a,b)=>{
      if(sortBy==='price') return Number(a.price_per_unit||0)-Number(b.price_per_unit||0);
      if(sortBy==='availability') return Number(b.available_slots||0)-Number(a.available_slots||0);
      if(sortBy==='name') return String(a.station_name||'').localeCompare(String(b.station_name||''));
      return (Number(a.distance)||9999)-(Number(b.distance)||9999);
    });

    document.getElementById('booking-station-count').textContent = `${filtered.length} station${filtered.length===1?'':'s'}`;

    if(!filtered.length){
      container.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:40px;color:var(--tt);">Is filter / search se koi station nahi mila. Location search ya radius badhao.</div>`;
      renderBookMapMarkers([]);
      return;
    }

    container.innerHTML = filtered.map(s=>{
      const available = Number(s.available_slots||0);
      const total = Number(s.total_slots||0);
      const statusText = available>0 ? (available>total/2 ? 'Available' : 'Limited') : 'Full';
      const statusClass = available>0 ? (available>total/2 ? 'good' : 'warn') : 'bad';
      const isSelected = String(selSta||'').trim().toLowerCase() === String(s.station_name||'').trim().toLowerCase();
      return `
        <div class="station-card-select ssi bk-station-card${isSelected ? ' on' : ''}" data-station-id="${s.id}" data-station-name="${String(s.station_name||'Station').replace(/"/g,'&quot;')}" data-station-address="${String(s.address||'').replace(/"/g,'&quot;')}" data-station-type="${String(s.charger_type||'DC Fast').replace(/"/g,'&quot;')}" data-station-price="${String(s.price_per_unit||'0').replace(/"/g,'&quot;')}" data-station-slots="${String(available+'/'+(total||0)).replace(/"/g,'&quot;')}" onclick="selStation(this, ${JSON.stringify(s.station_name||'Station')}, ${JSON.stringify(s.address||'')}, ${JSON.stringify(s.charger_type||'')}, ${JSON.stringify(s.price_per_unit||'0')}, ${JSON.stringify(`${available}/${total}`)})">
          <div class="bk-station-head">
            <h4>${s.station_name||'Station'}</h4>
            <span class="bk-badge ${statusClass}">${statusText}</span>
          </div>
          <p>${s.address||'No address available'}</p>
          <div class="bk-meta">
            <span>⚡ ${s.charger_type||'DC Fast'}</span>
            <span>🔌 ${available}/${total || 0}</span>
          </div>
          <div class="bk-meta">
            <span>📍 ${s.distance != null ? `${Number(s.distance).toFixed(1)} km` : (s.distanceDisplay || '—')}</span>
            <span>₹${Number(s.price_per_unit||0).toFixed(2)}/unit</span>
          </div>
          <button type="button" onclick="selectBookingStationFromCard(this);event.stopPropagation();">Select</button>
        </div>
      `;
    }).join('');

    renderBookMapMarkers(filtered);
  };

  if(bookingStationsCache.length){
    render(bookingStationsCache);
    return;
  }

  sbTable('charging_stations','select=id,station_name,address,charger_type,price_per_unit,total_slots,available_slots,latitude,longitude,status&order=available_slots.desc','GET',null, getAccessToken())
    .then(stations=>{
      bookingStationsCache = (stations||[]).filter(s=>String(s.status||'active').toLowerCase()!=='inactive');
      bookingStationsCache = augmentWithDistance(bookingStationsCache);
      render(bookingStationsCache);
    })
    .catch(()=>{container.innerHTML='<div style="padding:14px;color:var(--tt);">Unable to load stations from database.</div>';renderBookMapMarkers([]);});
}

async function filterBookingStations(){
  const search = document.getElementById('booking-station-search')?.value?.trim() || '';
  const quick = document.querySelector('.bk-pill.on')?.dataset.bkFilter || 'all';
  const sortBy = document.getElementById('booking-station-sort')?.value || 'distance';

  const current = Array.isArray(bookingStationsCache) ? bookingStationsCache : [];
  const hasLocalMatch = current.some(s => {
    const name = String(s.station_name || '').toLowerCase();
    const addr = String(s.address || '').toLowerCase();
    const type = String(s.charger_type || '').toLowerCase();
    return !search || name.includes(search.toLowerCase()) || addr.includes(search.toLowerCase()) || type.includes(search.toLowerCase());
  });

  if (search.length >= 2 && !hasLocalMatch) {
    try {
      showToast('🔍 Searching location...', false);
      const geo = await geocodeLocation(`${search}, India`);
      if (geo && Number.isFinite(parseFloat(geo.lat)) && Number.isFinite(parseFloat(geo.lon))) {
        bookingLocationCenter = { lat: parseFloat(geo.lat), lng: parseFloat(geo.lon) };
        const rlabel = document.getElementById('booking-resolved-label');
        if (rlabel) rlabel.textContent = '📍 ' + (geo.display_name || '').split(',').slice(0, 3).join(',');
        if (typeof window.fetchNearbyStationsFromDB === 'function') {
          const stations = await window.fetchNearbyStationsFromDB(bookingLocationCenter.lat, bookingLocationCenter.lng, 45);
          bookingStationsCache = (stations || []).filter(s => String(s.status || 'active').toLowerCase() !== 'inactive');
          initBookPageMap();
          if (bookingStationsCache.length === 0) {
            showToast('⚠️ No stations found. Try another location.', false);
          } else {
            showToast(`✅ Found ${bookingStationsCache.length} stations`, false);
          }
        }
      } else {
        showToast('⚠️ Could not find location. Try again.', true);
      }
    } catch (e) {
      console.warn('booking search error', e);
      showToast('⚠️ Search error. Using cached results.', false);
    }
  }

  if (quick) {
    document.querySelectorAll('.bk-pill').forEach(b => b.classList.toggle('on', b.dataset.bkFilter === quick));
  }
  const sortEl = document.getElementById('booking-station-sort');
  if (sortEl) sortEl.value = sortBy;

  renderStationSelection();
}

function selectBookingStationFromCard(btn){
  const card = btn?.closest('.station-card-select');
  if (!card) return;
  const name = card.dataset.stationName || card.querySelector('h4')?.textContent || 'Station';
  const addr = card.dataset.stationAddress || card.querySelector('p')?.textContent || '';
  const type = card.dataset.stationType || 'DC Fast';
  const price = card.dataset.stationPrice || '0';
  const slots = card.dataset.stationSlots || '0/0';
  selStation(card, name, addr, type, price, slots);
  renderStationSelection();
  showToast(`✅ ${name} selected — ab date aur time choose karo`);
}

function setBookingQuickFilter(btn, value){
  document.querySelectorAll('.bk-pill').forEach(b=>b.classList.remove('on'));
  btn.classList.add('on');
  filterBookingStations();
}

function applyRoleAccess(role){
  currentUserRole=role||'user';
  const adminBtn=document.getElementById('nav-admin-btn');
  const adminPage=document.getElementById('page-admin');
  if(adminBtn) adminBtn.style.display=currentUserRole==='admin'?'inline-flex':'none';
  if(adminPage && currentUserRole!=='admin' && adminPage.classList.contains('on')){
    document.getElementById('page-home')?.classList.add('on');
    adminPage.classList.remove('on');
  }
}

/** Email that completed Admin Sign Up (session or email-confirm flow) — used so Admin Login can grant DB admin role. */
function setPendingAdminEmail(em){
  try{
    const v=String(em||'').trim().toLowerCase();
    if(v) localStorage.setItem('ev_pending_admin_email',v);
  }catch(_){}
}
function getPendingAdminEmail(){
  try{return String(localStorage.getItem('ev_pending_admin_email')||'').trim().toLowerCase();}catch(_){return '';}
}
function clearPendingAdminEmail(){
  try{localStorage.removeItem('ev_pending_admin_email');}catch(_){}
}

/** Admin signup: simple password (6+ chars, letter + number). */
function isOkAdminPassword(pw){
  const s=String(pw||'');
  if(s.length<6) return false;
  if(!/[a-zA-Z]/.test(s)) return false;
  if(!/\d/.test(s)) return false;
  return true;
}

async function upsertUserProfile(session,{name,phone,role='user'}={}){
  if(!session?.user?.id) return;
  const payload={
    id:session.user.id,
    name:name||session.user.user_metadata?.full_name||session.user.email?.split('@')[0]||'User',
    email:session.user.email,
    phone:phone||session.user.user_metadata?.phone||null,
    role
  };
  const res=await fetch(`${SUPABASE_URL.replace(/\/+$/,'')}/rest/v1/users?on_conflict=id`,{
    method:'POST',
    headers: sbHeaders({
      Authorization:`Bearer ${session.access_token}`,
      Prefer:'resolution=merge-duplicates,return=representation'
    }),
    body:JSON.stringify(payload)
  });
  const txt=await res.text();
  if(!res.ok){
    console.error('upsertUserProfile failed',res.status,txt);
    throw new Error(`Profile save failed (${res.status}). Check RLS and users table.`);
  }
}

async function restoreSupabaseSession(){
  try{
    const session=await getUsableSession();
    if(!session) return null;
    if(session?.user){
      await loadCurrentProfile(session);
      applyAuthUser(session.user);
      applyRoleAccess(currentUserRole);
      const lp=document.getElementById('login-page');
      const dash=document.getElementById('dash');
      if(lp){lp.style.display='none';lp.style.opacity='0';}
      if(dash) dash.style.display='block';
      setTimeout(()=>initAll(),200);
      return session;
    }
  }catch{}
  return null;
}

async function supabaseSignup(name,email,phone,password,role='user'){
  const data=await sbAuthRequest('/auth/v1/signup',{email,password,data:{full_name:name,phone,role}},'POST');
  if(data?.session){
    saveSupabaseSession(data.session);
    await upsertUserProfile(data.session,{name,phone,role});
    await loadCurrentProfile(data.session);
    applyAuthUser(data.session.user);
  }
  return data;
}

function getAdminAllowlist(){
  return String(window.__ENV?.ADMIN_EMAILS || '')
    .split(',')
    .map(v => v.trim().toLowerCase())
    .filter(Boolean);
}

function isAllowedAdminEmail(email){
  const allowlist = getAdminAllowlist();
  if (!allowlist.length) return true;
  return allowlist.includes(String(email || '').trim().toLowerCase());
}

function switchAdminAuthTab(tab, btn){
  document.querySelectorAll('#admin-auth-block .ttab').forEach(b => b.classList.remove('on'));
  document.querySelectorAll('#admin-auth-block .lsec').forEach(s => s.classList.remove('on'));
  btn.classList.add('on');
  document.getElementById('admin-' + tab + '-sec')?.classList.add('on');
}

function authErrorBlob(lastErr){
  const desc=String(lastErr?.errorDescription||'').trim();
  const code=String(lastErr?.errorCode||'').trim();
  const msg=String(lastErr?.message||'');
  let payload='';
  const p=lastErr?.authPayload;
  if(p&&typeof p==='object'){
    try{payload=JSON.stringify(p);}catch{payload=String(p);}
  }else if(p) payload=String(p);
  return (desc+' '+code+' '+msg+' '+payload).toLowerCase();
}

async function supabaseLogin(identifier,password){
  const raw=String(identifier||'').trim();
  if(!raw.includes('@')) throw new Error('Use your email for password login');
  const pwd=String(password??'');
  const variants=[raw, raw.toLowerCase()].filter((em,i,arr)=>arr.indexOf(em)===i);
  let data=null;
  let lastErr=null;
  for(const email of variants){
    try{
      data=await sbAuthRequest('/auth/v1/token?grant_type=password',{email,password:pwd},'POST');
      lastErr=null;
      break;
    }catch(e){
      lastErr=e;
    }
  }
  if(!data){
    const blob=authErrorBlob(lastErr);
    const desc=String(lastErr?.errorDescription||'').trim();
    const code=String(lastErr?.errorCode||'').trim();
    const msg=String(lastErr?.message||'');
    console.warn('Password login failed', {desc,code,msg,http:lastErr?.httpStatus,body:lastErr?.authPayload});
    if(/email_not_confirmed|email\s+not\s+confirmed|confirm\s+your\s+email|signup\s+not\s+complete/i.test(blob)){
      throw new Error('Pehle inbox mein Supabase confirmation email ka link open karke verify karein, phir login try karein.');
    }
    if(/rate\s*limit|too\s+many\s+requests/i.test(blob)){
      throw new Error('Bahut saare try — thodi der baad dubara koshish karein.');
    }
    if(/invalid_grant|invalid_credentials|invalid\s*login|invalid\s*email\s*or\s*password|wrong\s*password|bad\s*credentials|invalid\s+login\s+credentials/i.test(blob)){
      throw new Error('Supabase is email/password ko accept nahi kar raha. Dashboard → Authentication → Users: kya ye email wahan user ke tor par dikhti hai? Nahi to pehle Admin/User Sign Up karein. Haan to Forgot Password se naya password set karein; sign up ke time jo email use kiya tha wahi likhein (password ke aage-peeche space mat rakhein).');
    }
    if((lastErr?.httpStatus===401||lastErr?.httpStatus===403)&&/api|key|jwt/i.test(blob)){
      throw new Error('API key / URL check karein — Dashboard → Settings → **API Keys** se **publishable** key aur project URL sahi paste hon.');
    }
    throw new Error(desc||msg||'Login nahi ho saka. Browser console (F12) dekhein.');
  }
  if(data?.access_token){
    const session={
      access_token:data.access_token,
      refresh_token:data.refresh_token,
      expires_at:data.expires_at,
      token_type:data.token_type,
      user:data.user
    };
    saveSupabaseSession(session);
    try{
      await loadCurrentProfile(session);
    }catch(e){
      console.warn('loadCurrentProfile after password login',e);
      try{
        await upsertUserProfile(session,{
          name:session.user?.user_metadata?.full_name||session.user?.email?.split('@')[0],
          phone:session.user?.user_metadata?.phone,
          role:session.user?.user_metadata?.role||'user'
        });
      }catch(_){}
      await loadCurrentProfile(session).catch(()=>{
        currentProfile=null;
        currentUserRole=session.user?.user_metadata?.role||session.user?.app_metadata?.role||'user';
      });
    }
    applyAuthUser(data.user);
  }
  return data;
}

// ═══════════════════ BOOKINGS DATA ═══════════════════
const bookings={
  upcoming:[
    {name:'GreenTech Charging Station',addr:'MP Nagar, Bhopal',date:'22 May 2024',time:'10:00 AM – 11:00 AM',type:'DC Fast',status:'confirmed',cost:'₹180'},
    {name:'VoltX Power Hub',addr:'Arera Colony, Bhopal',date:'25 May 2024',time:'2:00 PM – 3:00 PM',type:'DC Fast',status:'confirmed',cost:'₹210'},
  ],
  completed:[
    {name:'GreenTech Charging Station',addr:'MP Nagar, Bhopal',date:'18 Apr 2026',time:'11:00 AM – 12:00 PM',type:'DC Fast',status:'completed',cost:'₹180'},
    {name:'VoltX Power Hub',addr:'Arera Colony, Bhopal',date:'10 Apr 2026',time:'3:00 PM – 4:00 PM',type:'DC Fast',status:'completed',cost:'₹210'},
    {name:'ChargeZone Bhopal',addr:'Kolar Road, Bhopal',date:'2 Apr 2026',time:'9:00 AM – 10:00 AM',type:'DC Fast',status:'completed',cost:'₹220'},
  ],
  cancelled:[{name:'SolarHub Station',addr:'BHEL, Bhopal',date:'5 Apr 2026',time:'4:00 PM – 5:00 PM',type:'AC Level 2',status:'cancelled',cost:'₹95'}]
};

// stationData will be populated from live Open Charge Map results only
const stationData={};

// ═══════════════════ THEME ═══════════════════
function setTheme(t,btn){dark=(t==='dark');document.body.classList.toggle('light',!dark);document.querySelectorAll('.th-btn').forEach(b=>b.classList.remove('on'));btn.classList.add('on');}
function toggleTheme(){dark=!dark;document.body.classList.toggle('light',!dark);const tb=document.getElementById('theme-dash-btn');if(tb)tb.textContent=dark?'🌙':'☀️';}

// ═══════════════════ LOGIN ═══════════════════
function switchAuthRole(role,btn){
  currentAuthRole=role;
  const ub=document.getElementById('user-auth-block');
  const ab=document.getElementById('admin-auth-block');
  const ubt=document.getElementById('role-user-btn');
  const abt=document.getElementById('role-admin-btn');
  if(ubt) ubt.classList.toggle('on',role==='user');
  if(abt) abt.classList.toggle('on',role==='admin');
  if(ub) ub.style.display=role==='user'?'block':'none';
  if(ab) ab.style.display=role==='admin'?'block':'none';
  const err=document.getElementById('lerr');
  if(err) err.style.display='none';
  if(btn){btn.blur();}
}

function swTab(tab,btn){
  document.querySelectorAll('#user-auth-block .ttab').forEach(b=>b.classList.remove('on'));
  document.querySelectorAll('.lsec').forEach(s=>s.classList.remove('on'));
  btn.classList.add('on');
  const target = document.getElementById('ls-'+tab);
  if(target) target.classList.add('on');
  const otpPanel = document.getElementById('ls-otp');
  if(otpPanel) otpPanel.classList.remove('on');
}

async function completeLogin(session,expectedRole='user',opts={}){
  await loadCurrentProfile(session);
  if(expectedRole==='admin' && currentUserRole!=='admin'){
    if(opts.forceAdminUi){
      currentUserRole='admin';
      if(currentProfile) currentProfile.role='admin';
      else if(session?.user){
        currentProfile={
          id:session.user.id,
          name:session.user.user_metadata?.full_name||session.user.email?.split('@')[0]||'Admin',
          email:session.user.email,
          phone:session.user.user_metadata?.phone||null,
          role:'admin'
        };
      }
    }else{
      saveSupabaseSession(null);
      throw new Error('You are not an admin');
    }
  }
  if(expectedRole==='user' && currentUserRole==='admin'){
    throw new Error('Use Admin Login tab for admin account');
  }
  doLogin(session.user.email||session.user.id,currentUserRole);
}

async function doUserLogin(){
  currentAuthRole='user';
  const identifier=document.getElementById('l-ph').value.trim();
  const password=String(document.getElementById('l-pw')?.value??'').trim();
  const err=document.getElementById('lerr');
  if(!identifier||!password){err.textContent='❌ Email / phone and password are required';err.style.display='block';return;}
  err.style.display='none';
  
  // First check local users from signup
  const email = resolveLoginIdentifier(identifier) || identifier;
  const emailLower = String(email||'').trim().toLowerCase();
  const localUser = users.find(u => u.email.toLowerCase() === emailLower);
  
  if(localUser) {
    // Local user found - validate password
    if(localUser.password && localUser.password === password) {
      doLogin(email,'user');
      showToast('✅ Login successful!');
      return;
    } else if(!localUser.password) {
      // User exists but no password set - allow login
      doLogin(email,'user');
      showToast('✅ Login successful!');
      return;
    } else {
      // Password mismatch
      err.textContent='❌ Email ya password galat';
      err.style.display='block';
      return;
    }
  }
  
  // If not found locally, try Supabase
  try{
    const data=await supabaseLogin(email,password);
    const session=getStoredSession();
    if(!session?.user){throw new Error('Session not found');}
    await completeLogin(session,'user');
    showToast('✅ User login successful');
  }catch(e){
    err.textContent='❌ Email ya password galat';
    err.style.display='block';
  }
}

async function adminLogin(){
  currentAuthRole='admin';
  const rawEmail=document.getElementById('a-em')?.value?.trim()||'';
  const password=String(document.getElementById('a-pw')?.value??'').trim();
  const err=document.getElementById('lerr');
  if(!rawEmail||!password){err.textContent='❌ Admin email and password are required';err.style.display='block';return;}
  err.style.display='none';
  // Email use karein (phone se admin login nahi)
  const emailLower=String(rawEmail).trim().toLowerCase();
  if(!emailLower.includes('@')){err.textContent='❌ Admin login ke liye email use karein';err.style.display='block';return;}
  try{
    // Pehle check karo local users mein
    const localUsers=JSON.parse(localStorage.getItem('ev_users')||'[]');
    const localAdmin=localUsers.find(u=>String(u.email||'').toLowerCase()===emailLower && u.role==='admin');
    
    if(localAdmin){
      // Local admin found - verify password
      if(localAdmin.password===password){
        // Password matches!
        const mockSession={user:{id:localAdmin.email,email:localAdmin.email,user_metadata:{full_name:localAdmin.name,phone:localAdmin.phone}}};
        saveSupabaseSession(mockSession);
        try{
          await upsertUserProfile(mockSession,{name:localAdmin.name,phone:localAdmin.phone,role:'admin'});
          await loadCurrentProfile(mockSession);
        }catch(e){console.warn('admin profile sync',e);}
        await completeLogin(mockSession,'admin',{forceAdminUi:true});
        goPage('admin',document.getElementById('nav-admin-btn'));
        showToast('✅ Admin login successful');
        return;
      } else {
        err.textContent='❌ Password galat hai';
        err.style.display='block';
        showToast('Admin password galat',true);
        return;
      }
    }
    
    // Agar local nahi, toh Supabase se try karo
    await supabaseLogin(emailLower,password);
    const session=getStoredSession();
    if(!session?.user){throw new Error('Session not found');}
    try{
      await upsertUserProfile(session,{
        name:session.user?.user_metadata?.full_name||session.user?.email?.split('@')[0],
        phone:session.user?.user_metadata?.phone,
        role:'admin'
      });
      await loadCurrentProfile(session);
    }catch(e){
      console.warn('admin profile sync',e);
    }
    await completeLogin(session,'admin',{forceAdminUi:true});
    goPage('admin',document.getElementById('nav-admin-btn'));
    showToast('✅ Admin login successful');
  }catch(e){
    let message=e.message||'Admin login failed';
    err.textContent='❌ '+message;
    err.style.display='block';
    showToast('Admin login failed',true);
  }
}

async function adminRegisterUser(){
  const rawName=document.getElementById('as-name')?.value?.trim();
  const email=document.getElementById('as-em')?.value?.trim();
  const phone=document.getElementById('as-ph')?.value?.trim()||'';
  const password=String(document.getElementById('as-pw')?.value??'');
  const err=document.getElementById('lerr');
  const name=rawName||String(email||'').split('@')[0]||'Admin';
  
  if(!email||!password){err.textContent='❌ Admin email aur password zaroori hain';err.style.display='block';return;}
  if(!email.includes('@')){err.textContent='❌ Sahi email likhein';err.style.display='block';return;}
  if(!isAllowedAdminEmail(email)){
    err.textContent='❌ Ye email admin allowlist mein nahi hai (index.html → env:ADMIN_EMAILS)';
    err.style.display='block';
    showToast('Admin signup blocked by allowlist', true);
    return;
  }
  if(!isOkAdminPassword(password)){
    err.textContent='❌ Password kam se kam 6 character, kam se kam 1 letter aur 1 number hon';
    err.style.display='block';
    return;
  }
  err.style.display='none';
  
  // Store admin signup data and send OTP
  currentAdminSignupEmail = email;
  currentAdminSignupData = {name, email, phone, password, role: 'admin'};
  
  // Send OTP via EmailJS
  await sendAdminSignupOTP(email, name);
}

async function sendAdminSignupOTP(email, name) {
  try {
    // Clear any previous error messages
    try {
      const globalErr = document.getElementById('lerr');
      const adminOtpErr = document.getElementById('admin-otp-lerr');
      if (globalErr) { globalErr.style.display = 'none'; globalErr.textContent = ''; }
      if (adminOtpErr) { adminOtpErr.style.display = 'none'; adminOtpErr.textContent = ''; }
    } catch (e) { /* ignore DOM clear errors */ }
    
    const emailjsLib = await ensureEmailJSReady();

    const normalizedEmail = String(email || '').trim().toLowerCase();
    const otp = generateOTP();
    otpStorage[normalizedEmail] = {otp: normalizeOtpValue(otp), timestamp: Date.now(), attempts: 0};
    
    console.log('📧 Sending Admin OTP:', {email, otp, name});
    showToast('📧 Admin OTP bhej rhe hain...');
    
    const response = await emailjsLib.send(
      EMAILJS_CONFIG.SERVICE_ID,
      EMAILJS_CONFIG.TEMPLATE_ID,
      {
        to_email: normalizedEmail,
        otp: otp,
        user_name: name || 'Admin'
      },
      EMAILJS_SEND_OPTS
    );
    
    console.log('✅ EmailJS Response:', response);
    showToast('✅ OTP send kiya gaya - ' + email + ' pe check karo');
    showAdminOTPVerification(email);
    
  } catch(err) {
    console.error('❌ Admin OTP send error:', err);
    if (localOtpFallback(email, name, true)) return;
    let errorMsg = err.text || err.message || 'Unknown error';
    showToast('❌ OTP Error: ' + errorMsg, true);
  }
}

function showAdminOTPVerification(email) {
  currentAdminSignupEmail = String(email || '').trim().toLowerCase();
  
  // Hide signup form, show OTP form
  const signupForm = document.getElementById('admin-signup-form');
  const otpForm = document.getElementById('admin-otp-verify-form');
  
  if (signupForm) signupForm.style.display = 'none';
  if (otpForm) {
    otpForm.style.display = 'block';
    const emailDisplay = document.getElementById('admin-otp-email-display');
    if (emailDisplay) emailDisplay.textContent = `OTP bhej di ${email} pe`;
    const otpInput = document.getElementById('admin-otp-input');
    if (otpInput) otpInput.focus();
  }
}

function verifyAdminOTP() {
  const email = currentAdminSignupEmail;
  const inputOtp = document.getElementById('admin-otp-input')?.value?.trim() || '';
  const err = document.getElementById('admin-otp-lerr');
  
  if(!email) {
    err.textContent = '❌ Email nahi mila';
    err.style.display = 'block';
    return;
  }
  
  const normalizedEmail = String(email).trim().toLowerCase();
  const stored = otpStorage[normalizedEmail];
  
  if (!stored) {
    err.textContent = '❌ OTP expire ho gaya. Dobara bhijwaye.';
    err.style.display = 'block';
    return;
  }
  
  if (Date.now() - stored.timestamp > 300000) { // 5 minutes
    delete otpStorage[normalizedEmail];
    err.textContent = '❌ OTP expire ho gaya. Dobara bhijwaye.';
    err.style.display = 'block';
    return;
  }
  
  if (stored.attempts >= 5) {
    delete otpStorage[normalizedEmail];
    err.textContent = '❌ Bahut zyada galat koshish. Dobara bhijwaye.';
    err.style.display = 'block';
    return;
  }
  
  if (normalizeOtpValue(inputOtp) !== stored.otp) {
    stored.attempts++;
    err.textContent = `❌ Galat OTP (${5 - stored.attempts} koshish baaki)`;
    err.style.display = 'block';
    return;
  }
  
  // OTP verified! Complete admin signup
  err.style.display = 'none';
  delete otpStorage[normalizedEmail];
  completeAdminSignup();
}

function resendAdminOTP() {
  const email = currentAdminSignupEmail;
  if (email && currentAdminSignupData) {
    sendAdminSignupOTP(email, currentAdminSignupData.name);
  }
}

async function completeAdminSignup() {
  const err = document.getElementById('lerr');
  try {
    const { name, email, phone, password } = currentAdminSignupData || {};
    
    if (!email || !password) {
      throw new Error('Admin data missing');
    }
    
    // Add admin locally
    addLocalUser({name, email, phone, password, role: 'admin'});
    setPendingAdminEmail(email);
    
    // Clear forms and show success
    document.getElementById('as-name').value = '';
    document.getElementById('as-em').value = '';
    document.getElementById('as-ph').value = '';
    document.getElementById('as-pw').value = '';
    document.getElementById('admin-otp-input').value = '';
    
    // Hide OTP form, show signup form
    const signupForm = document.getElementById('admin-signup-form');
    const otpForm = document.getElementById('admin-otp-verify-form');
    if (otpForm) otpForm.style.display = 'none';
    if (signupForm) signupForm.style.display = 'block';
    
    // Switch to login tab
    switchAdminAuthTab('login', document.querySelector('#admin-auth-block .ttab'));
    
    // Populate email in login form
    const aem = document.getElementById('a-em');
    if (aem) aem.value = email;
    
    showToast('✅ Admin signup complete! Ab login karein');
    if (err) {
      err.textContent = '✅ Admin account tayyar hai. Ab login karo.';
      err.style.display = 'block';
    }
    
    // Clear stored data
    currentAdminSignupEmail = '';
    currentAdminSignupData = {};
    
  } catch (e) {
    console.error('Admin signup completion error:', e);
    showToast('❌ Signup complete karne mein error', true);
  }
}

// ═════════════════ USER OTP VERIFICATION ═════════════════
function showUserOTPVerification(email) {
  currentSignupEmail = String(email || '').trim().toLowerCase();
  
  // Hide signup form, show OTP form
  const signupForm = document.getElementById('user-signup-form');
  const otpForm = document.getElementById('user-otp-verify-form');
  
  if (signupForm) signupForm.style.display = 'none';
  if (otpForm) {
    otpForm.style.display = 'block';
    const emailDisplay = document.getElementById('user-otp-email-display');
    if (emailDisplay) emailDisplay.textContent = `OTP bhej di ${email} pe`;
    const otpInput = document.getElementById('user-otp-input');
    if (otpInput) otpInput.focus();
  }
}

function verifyUserOTP() {
  const email = currentSignupEmail;
  const inputOtp = document.getElementById('user-otp-input')?.value?.trim() || '';
  const err = document.getElementById('user-otp-lerr');
  
  if(!email) {
    err.textContent = '❌ Email nahi mila';
    err.style.display = 'block';
    return;
  }
  
  const normalizedEmail = String(email).trim().toLowerCase();
  const stored = otpStorage[normalizedEmail];
  
  if (!stored) {
    err.textContent = '❌ OTP expire ho gaya. Dobara bhijwaye.';
    err.style.display = 'block';
    return;
  }
  
  if (Date.now() - stored.timestamp > 300000) { // 5 minutes
    delete otpStorage[normalizedEmail];
    err.textContent = '❌ OTP expire ho gaya. Dobara bhijwaye.';
    err.style.display = 'block';
    return;
  }
  
  if (stored.attempts >= 5) {
    delete otpStorage[normalizedEmail];
    err.textContent = '❌ Bahut zyada galat koshish. Dobara bhijwaye.';
    err.style.display = 'block';
    return;
  }
  
  if (normalizeOtpValue(inputOtp) !== stored.otp) {
    stored.attempts++;
    err.textContent = `❌ Galat OTP (${5 - stored.attempts} koshish baaki)`;
    err.style.display = 'block';
    return;
  }
  
  // OTP verified! Complete user signup
  err.style.display = 'none';
  delete otpStorage[normalizedEmail];
  completeUserSignup();
}

function resendUserOTP() {
  const email = currentSignupEmail;
  if (email && currentSignupData) {
    sendSignupOTP(email, currentSignupData.name);
  }
}

async function completeUserSignup() {
  const err = document.getElementById('lerr');
  try {
    const { name, email, phone, password } = currentSignupData || {};
    
    if (!email || !password) {
      throw new Error('User data missing');
    }
    
    // Add user locally
    addLocalUser({name, email, phone, password, role: 'user'});
    
    // Clear forms and show success
    document.getElementById('s-name').value = '';
    document.getElementById('s-em').value = '';
    document.getElementById('s-ph').value = '';
    document.getElementById('s-pw').value = '';
    document.getElementById('user-otp-input').value = '';
    
    // Hide OTP form, show signup form
    const signupForm = document.getElementById('user-signup-form');
    const otpForm = document.getElementById('user-otp-verify-form');
    if (otpForm) otpForm.style.display = 'none';
    if (signupForm) signupForm.style.display = 'block';
    
    // Switch to login tab
    swTab('login', document.querySelector('#user-auth-block .ttab'));
    
    // Populate email in login form
    const lem = document.getElementById('l-ph');
    if (lem) lem.value = email;
    
    showToast('✅ User signup complete! Ab login karein');
    if (err) {
      err.textContent = '✅ Account tayyar hai. Ab login karo.';
      err.style.display = 'block';
    }
    
    // Clear stored data
    currentSignupEmail = '';
    currentSignupData = {};
    
  } catch (e) {
    console.error('User signup completion error:', e);
    showToast('❌ Signup complete karne mein error', true);
  }
}

async function forgotPassword(){
  const email=document.getElementById('l-ph').value.trim();
  const err=document.getElementById('lerr');
  if(!email||!email.includes('@')){err.textContent='❌ Enter your email first';err.style.display='block';return;}
  err.style.display='none';
  try{
    await sbAuthRequest('/auth/v1/recover',{email,options:{redirectTo:window.location.origin+window.location.pathname}},'POST');
    showToast('📩 Password reset email sent');
  }catch(e){showToast('Password reset request failed',true);}
}
async function registerUser(){
  const name=document.getElementById('s-name').value.trim();
  const ph=document.getElementById('s-ph').value.trim();
  const em=document.getElementById('s-em').value.trim();
  const pw=String(document.getElementById('s-pw')?.value??'');
  const err=document.getElementById('lerr');
  
  if(!name||!ph||!em||!pw){
    err.textContent='❌ Fill all fields';
    err.style.display='block';
    return;
  }
  
  if(pw.length<8||!/\d/.test(pw)||!/[^a-zA-Z0-9]/.test(pw)){
    err.textContent='❌ Password must be 8+ chars with number and symbol';
    err.style.display='block';
    return;
  }
  
  err.style.display='none';
  
  // Store signup data and send OTP
  currentSignupEmail = em;
  currentSignupData = {name, email: em, phone: ph, password: pw};
  
  // Generate and send OTP
  await sendSignupOTP(em, name);
}

// Generate random 6-digit OTP
function generateOTP() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

function normalizeOtpValue(value) {
  return String(value || '').replace(/\D/g, '').slice(0, 6);
}

// Send OTP via EmailJS
async function sendSignupOTP(email, name) {
  try {
    // Clear any previous error messages so they don't persist
    try {
      const globalErr = document.getElementById('lerr');
      const otpErr = document.getElementById('otp-lerr');
      if (globalErr) { globalErr.style.display = 'none'; globalErr.textContent = ''; }
      if (otpErr) { otpErr.style.display = 'none'; otpErr.textContent = ''; }
    } catch (e) { /* ignore DOM clear errors */ }
    const emailjsLib = await ensureEmailJSReady();

    const normalizedEmail = String(email || '').trim().toLowerCase();
    const otp = generateOTP();
    otpStorage[normalizedEmail] = {otp: normalizeOtpValue(otp), timestamp: Date.now(), attempts: 0};
    
    console.log('📧 Sending OTP:', {email, otp, name});
    showToast('📧 OTP bhej rhe hain...');
    
    const response = await emailjsLib.send(
      EMAILJS_CONFIG.SERVICE_ID,
      EMAILJS_CONFIG.TEMPLATE_ID,
      {
        to_email: normalizedEmail,
        otp: otp,
        user_name: name || 'User'
      },
      EMAILJS_SEND_OPTS
    );
    
    console.log('✅ EmailJS Response:', response);
    showToast('✅ OTP send kiya gaya - ' + email + ' pe check karo');
    showOTPVerification(email);
    
  } catch(err) {
    console.error('❌ OTP send error:', err);
    if (localOtpFallback(email, name, false)) return;
    let errorMsg = err.text || err.message || 'Unknown error';
    showToast('❌ OTP Error: ' + errorMsg, true);
  }
}

// Show OTP verification UI
function showOTPVerification(email) {
  const loginPage = document.getElementById('login-page');
  const lform = loginPage.querySelector('.lform');
  
  // Store email globally for verification
  currentSignupEmail = String(email || '').trim().toLowerCase();
  
  // Hide signup form, show OTP form
  document.getElementById('ls-signup').classList.remove('on');
  
  // Create OTP input form
  let otpHTML = `
    <div id="otp-verify-form" style="padding:20px;text-align:center;">
      <div style="font-size:18px;font-weight:700;margin-bottom:10px;color:var(--tm);">Email Verify Karo</div>
      <p style="color:var(--tt);margin-bottom:20px;font-size:13px;">OTP bhej di ${email} pe</p>
      <div class="err-box" id="otp-lerr" style="display:none;margin-bottom:12px;"></div>
      
      <input type="text" id="otp-input" maxlength="6" placeholder="000000" 
             style="width:100%;padding:12px;font-size:24px;text-align:center;letter-spacing:8px;font-weight:700;
                    border:2px solid var(--bd);border-radius:10px;background:transparent;color:var(--tm);margin-bottom:14px;"
             inputmode="numeric" autofocus>
      
            <button type="button" id="otp-verify-btn" style="width:100%;padding:12px;background:var(--g);border:none;border-radius:10px;
                 color:#000;font-weight:700;cursor:pointer;margin-bottom:10px;">Verify OTP</button>
      
            <button type="button" id="otp-resend-btn" style="width:100%;padding:12px;background:rgba(0,230,118,.1);border:1px solid var(--g);
                 border-radius:10px;color:var(--g);font-weight:700;cursor:pointer;font-size:13px;">Resend OTP</button>
      
      <p style="font-size:12px;color:var(--tt);margin-top:14px;">OTP 5 min me expire hoga</p>
    </div>
  `;
  
  // Replace form with OTP form
  if(lform) {
    lform.innerHTML = otpHTML;
    const otpInput = document.getElementById('otp-input');
    const verifyBtn = document.getElementById('otp-verify-btn');
    const resendBtn = document.getElementById('otp-resend-btn');
    if(otpInput) otpInput.focus();
    if(verifyBtn) verifyBtn.addEventListener('click', verifySignupOTP);
    if(resendBtn) resendBtn.addEventListener('click', resendOTPHelper);
    if(otpInput) {
      otpInput.addEventListener('keydown', (e) => {
        if(e.key === 'Enter') verifySignupOTP();
      });
    }
  }
}

// Verify OTP
async function verifySignupOTP() {
  try {
    const otpEl = document.getElementById('otp-input');
    const otpInput = normalizeOtpValue(otpEl ? otpEl.value : '');
    const email = String(currentSignupEmail || '').trim().toLowerCase();
    const err = document.getElementById('otp-lerr') || document.getElementById('lerr');

    const setErr = (msg) => {
      if (err) {
        err.textContent = msg;
        err.style.display = 'block';
      }
      showToast(msg, true);
    };
    
    if(!otpEl) {
      setErr('❌ OTP input missing');
      return;
    }
  
    if(!otpInput || otpInput.length !== 6) {
      setErr('❌ 6-digit OTP dalo');
      return;
    }
  
    const stored = otpStorage[email];
    if(!stored) {
      setErr('❌ OTP request expire. Naya bhijwao.');
      return;
    }

    const storedOtp = normalizeOtpValue(stored.otp);
    console.log('🔎 OTP verify check', {email, otpInput, storedOtp, rawStored: stored.otp});
  
    // Check if OTP expired (5 minutes)
    if(Date.now() - stored.timestamp > 5 * 60 * 1000) {
      setErr('❌ OTP expire ho gaya. Resend karo.');
      delete otpStorage[email];
      return;
    }
  
    // Check attempts
    if(stored.attempts >= 3) {
      setErr('❌ 3 attempts fail. Naya OTP request karo.');
      return;
    }
  
    if(otpInput !== storedOtp) {
      stored.attempts++;
      setErr(`❌ OTP galat. Attempts left: ${3 - stored.attempts}`);
      console.log('❌ OTP mismatch', { entered: otpInput, stored: storedOtp, rawEntered: otpEl.value, rawStored: stored.otp });
      return;
    }
  
    // OTP verified! Create account
    if (err) err.style.display = 'none';
    showToast('✅ Email verified! Signing you in...');
  
    // Add user to local storage
    const user = currentSignupData;
    addLocalUser(user);
  
    // Auto-login after OTP verification
    setTimeout(() => {
      doLogin(email, 'user');
      showToast('✅ Welcome!');
      delete otpStorage[email];
      currentSignupEmail = '';
      currentSignupData = {};
    }, 800);
  } catch (e) {
    console.error('verifySignupOTP error:', e);
    showToast('❌ OTP verify failed', true);
  }
}

// Resend OTP - wrapper function
async function resendOTPHelper() {
  const email = String(currentSignupEmail || '').trim().toLowerCase();
  if(!email) {
    showToast('❌ Email store nahi hua', true);
    return;
  }
  
  const userData = currentSignupData;
  if(!userData.name) {
    showToast('❌ Signup data nahi mila', true);
    return;
  }

  // Clear any existing error box before resending
  try {
    const otpErr = document.getElementById('otp-lerr');
    const globalErr = document.getElementById('lerr');
    if (otpErr) { otpErr.style.display = 'none'; otpErr.textContent = ''; }
    if (globalErr) { globalErr.style.display = 'none'; globalErr.textContent = ''; }
  } catch(e) {}

  await sendSignupOTP(email, userData.name);
}

// Resend OTP
async function resendOTP(email) {
  const userData = currentSignupData;
  if(!userData.name) {
    showToast('❌ Signup data nahi mila', true);
    return;
  }

  await sendSignupOTP(email, userData.name);
}
window.verifySignupOTP = verifySignupOTP;
window.resendOTPHelper = resendOTPHelper;
function socialLogin(name){showToast(`🔐 ${name} login is not configured.` ,true);}
function doLogin(ph,role='user'){window.GUEST_BROWSE=false;const cached=getStoredSession();const user=cached?.user||{email:ph,user_metadata:{full_name:ph.includes('@')?ph.split('@')[0]:'User'}};applyRoleAccess(role);applyAuthUser(user);const lp=document.getElementById('login-page');lp.style.transition='opacity .4s';lp.style.opacity='0';setTimeout(()=>{lp.style.display='none';document.getElementById('dash').style.display='block';initAll();if(role==='admin')goPage('admin',document.getElementById('nav-admin-btn'));showToast(`Welcome back! 👋`);},400);}
async function doLogout(){if(window.GUEST_BROWSE){window.GUEST_BROWSE=false;document.getElementById('dash').style.display='none';stopNav();const lp=document.getElementById('login-page');lp.style.display='flex';lp.style.opacity='1';showToast('Login page par wapas');return;}try{const token=getAccessToken();if(token)await sbAuthRequest('/auth/v1/logout',null,'POST',token);}catch{}saveSupabaseSession(null);currentUserRole='user';currentProfile=null;document.getElementById('dash').style.display='none';stopNav();const lp=document.getElementById('login-page');lp.style.display='flex';lp.style.opacity='1';document.getElementById('lerr').style.display='none';document.getElementById('l-ph').value='';document.getElementById('l-pw').value='';const apw=document.getElementById('a-pw');if(apw)apw.value='';const aem=document.getElementById('a-em');if(aem)aem.value='';const loginTab=document.getElementById('ls-login');if(loginTab)loginTab.classList.add('on');const otpTab=document.getElementById('ls-otp');if(otpTab)otpTab.classList.remove('on');const signupTab=document.getElementById('ls-signup');if(signupTab)signupTab.classList.remove('on');switchAuthRole('user',document.getElementById('role-user-btn'));}
function exploreStationsWithoutLogin(){window.GUEST_BROWSE=true;document.getElementById('login-page').style.display='none';document.getElementById('dash').style.display='block';goPage('find',document.getElementById('nav-find-btn'));showToast('🔍 Stations browse — book ke liye Login / Logout se wapas');}

// ═══════════════════ NAVIGATION ═══════════════════
function goPage(id,btn){if(window.GUEST_BROWSE&&(id==='book'||id==='bookings'||id==='wallet'||id==='admin'||id==='game')){showToast('Book / wallet ke liye pehle login karein',true);return;}if(id==='admin'&&currentUserRole!=='admin'){showToast('❌ Admin access denied',true);id='home';btn=document.querySelector('.nl');}document.querySelectorAll('.page').forEach(p=>p.classList.remove('on'));document.getElementById('page-'+id).classList.add('on');document.querySelectorAll('.nl').forEach(l=>l.classList.remove('on'));if(btn)btn.classList.add('on');if(id==='bookings')renderBookings(curTab);if(id==='admin')initAdmin();if(id==='wallet')initWalletChart();if(id==='find'){if(typeof initFindStations==='function')initFindStations();else initMap();setTimeout(()=>{try{if(typeof findMap!=='undefined'&&findMap){findMap.invalidateSize();}}catch(e){}},350);}if(id==='book'){renderCal();loadBookingStationsOnPageEnter();}}
function toggleNotif(){document.getElementById('notif-pan').classList.toggle('op');}
document.addEventListener('click',e=>{if(!e.target.closest('#notif-pan')&&!e.target.closest('.ni-btn'))document.getElementById('notif-pan').classList.remove('op');});

// ═══════════════════ TOAST ═══════════════════
let toastTmr;
function showToast(msg,isErr=false){
  // Suppress specific internal DOM null errors from being shown to users
  if(typeof msg==='string' && /Cannot read properties of null \(reading '?classList'?'?\)/i.test(msg)){
    console.warn('Suppressed internal error message shown to user:', msg);
    return;
  }

  const t=document.getElementById('toast');
  const msgEl=document.getElementById('toast-msg');
  if(!t || !msgEl){
    console.warn('Toast element missing, fallback console:', msg);
    return;
  }
  msgEl.textContent=msg;
  t.classList.toggle('err',isErr);
  const icon = t.querySelector('.ti2'); if(icon) icon.textContent=isErr?'❌':'✅';
  t.classList.add('show');
  clearTimeout(toastTmr);
  toastTmr=setTimeout(()=>t.classList.remove('show'),3200);
}

// ═══════════════════ MODAL ═══════════════════
function openModal(t,s,body,acts){document.getElementById('modal-t').textContent=t;document.getElementById('modal-s').textContent=s;document.getElementById('modal-body').innerHTML=body||'';document.getElementById('modal-acts').innerHTML=acts||'<button class="mab pri" onclick="closeModal()">OK</button>';document.getElementById('modal-ov').classList.add('op');}
function closeMOv(e){if(e.target===document.getElementById('modal-ov'))closeModal();}
function closeModal(){document.getElementById('modal-ov').classList.remove('op');}

// ═══════════════════ STATIONS ═══════════════════
function openStation(name){const s=stationData[name]||{addr:'Bhopal',slots:'Check app',type:'DC Fast',cost:'₹10/kWh',rating:'4.5',amenities:'Parking'};openModal('📍 '+name,s.addr,`<div style="display:grid;grid-template-columns:1fr 1fr;gap:9px;margin-top:8px;"><div style="background:rgba(0,230,118,.07);border:1px solid rgba(0,230,118,.15);border-radius:10px;padding:12px;"><div style="font-size:11px;color:var(--tt)">Slots</div><div style="font-weight:700;color:var(--g);margin-top:4px">${s.slots}</div></div><div style="background:rgba(0,230,118,.07);border:1px solid rgba(0,230,118,.15);border-radius:10px;padding:12px;"><div style="font-size:11px;color:var(--tt)">Charger</div><div style="font-weight:700;margin-top:4px">${s.type}</div></div><div style="background:rgba(0,230,118,.07);border:1px solid rgba(0,230,118,.15);border-radius:10px;padding:12px;"><div style="font-size:11px;color:var(--tt)">Price</div><div style="font-weight:700;color:var(--g);margin-top:4px">${s.cost}</div></div><div style="background:rgba(0,230,118,.07);border:1px solid rgba(0,230,118,.15);border-radius:10px;padding:12px;"><div style="font-size:11px;color:var(--tt)">Rating</div><div style="font-weight:700;color:#ffd740;margin-top:4px">⭐ ${s.rating}</div></div></div><div style="margin-top:10px;padding:12px;background:rgba(255,255,255,.03);border-radius:10px;border:1px solid var(--bd)"><div style="font-size:11px;color:var(--tt)">Amenities</div><div style="font-size:13px;margin-top:5px">${s.amenities}</div></div>`,`<button class="mab out" onclick="closeModal()">Close</button><button class="mab pri" onclick="startNav('${name}','${s.addr}')">🧭 Navigate</button><button class="mab pri" onclick="quickBook('${name}');closeModal()">📅 Book</button>`);}
function quickBook(name){const station=stationData[name];if(station){selSta=name;selStaAddr=station.addr;document.querySelectorAll('.ssi').forEach(el=>el.classList.remove('on'));const stationEl=Array.from(document.querySelectorAll('.ssi')).find(el=>el.textContent.includes(name));if(stationEl)stationEl.classList.add('on');document.getElementById('sum-sta').textContent=name;document.getElementById('sum-addr').textContent=station.addr;}showToast(`Opening booking for ${name}...`);setTimeout(()=>{goPage('book',null);},500);}
function doSearch(){
  const loc=(document.getElementById('loc-in')||{}).value?.trim();
  if(!loc){showToast('Kripya apni jagah / shehar likhein','err');return;}
  const fs=document.getElementById('find-location-search');
  if(fs) fs.value=loc;
  showToast(`🔎 "${loc}" ke aas-paas stations dhoondh rahe hain...`);
  goPage('find',document.getElementById('nav-find-btn'));
  setTimeout(()=>{
    if(typeof performFindLocationSearch==='function') performFindLocationSearch(loc);
  },200);
}
function togChip(el){el.classList.toggle('on');}
function updateSliderStyle(s){const pct=(s.value-s.min)/(s.max-s.min)*100;s.style.background=`linear-gradient(to right,var(--g) 0%,var(--g) ${pct}%,rgba(255,255,255,.1) ${pct}%)`;}
function mapSearch(v){if(v.length>2)showToast(`Searching "${v}" on map...`);}

// ========== GEO + SEARCH HELPERS ==========
const geocodeCache={};
// Predefined major city coordinates for fallback
const MAJOR_CITIES = {
  'bhopal': { lat: 23.1815, lon: 79.9864, display_name: 'Bhopal, Madhya Pradesh, India' },
  'delhi': { lat: 28.7041, lon: 77.1025, display_name: 'Delhi, India' },
  'mumbai': { lat: 19.0760, lon: 72.8777, display_name: 'Mumbai, Maharashtra, India' },
  'bangalore': { lat: 12.9716, lon: 77.5946, display_name: 'Bangalore, Karnataka, India' },
  'hyderabad': { lat: 17.3850, lon: 78.4867, display_name: 'Hyderabad, Telangana, India' },
  'gurugram': { lat: 28.4595, lon: 77.0266, display_name: 'Gurugram, Haryana, India' },
  'pune': { lat: 18.5204, lon: 73.8567, display_name: 'Pune, Maharashtra, India' },
  'ahmedabad': { lat: 23.0225, lon: 72.5714, display_name: 'Ahmedabad, Gujarat, India' },
  'jaipur': { lat: 26.9124, lon: 75.7873, display_name: 'Jaipur, Rajasthan, India' },
  'lucknow': { lat: 26.8467, lon: 80.9462, display_name: 'Lucknow, Uttar Pradesh, India' },
  'chandigarh': { lat: 30.7333, lon: 76.7794, display_name: 'Chandigarh, India' }
};

async function geocodeLocation(q, retries = 2) {
  if(!q) return null;
  const key = q.trim().toLowerCase();
  if(geocodeCache[key]) return geocodeCache[key];
  
  // Check if search contains major city name
  for (const [cityName, coords] of Object.entries(MAJOR_CITIES)) {
    if (key.includes(cityName)) {
      geocodeCache[key] = coords;
      return coords;
    }
  }
  
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&limit=1&countrycodes=in`;
    const res = await fetch(url, {
      headers: { 'Accept': 'application/json' },
      timeout: 8000
    });
    
    if (!res.ok) {
      if (retries > 0) {
        await new Promise(r => setTimeout(r, 500)); // Wait 500ms before retry
        return geocodeLocation(q, retries - 1);
      }
      throw new Error('Geocode API failed');
    }
    
    const j = await res.json();
    if (j && j.length) {
      const out = {
        lat: parseFloat(j[0].lat),
        lon: parseFloat(j[0].lon),
        display_name: j[0].display_name
      };
      geocodeCache[key] = out;
      return out;
    }
    
    // Fallback: try to find any city match in the query
    for (const [cityName, coords] of Object.entries(MAJOR_CITIES)) {
      if (key.includes(cityName)) {
        geocodeCache[key] = coords;
        return coords;
      }
    }
    
    return null;
  } catch(e) {
    console.error('geocode err', e);
    
    // Final fallback: check for city name one more time
    for (const [cityName, coords] of Object.entries(MAJOR_CITIES)) {
      if (key.includes(cityName)) {
        geocodeCache[key] = coords;
        return coords;
      }
    }
    
    return null;
  }
}

// debounce helper
function debounce(fn,wait){let t;return function(...a){clearTimeout(t);t=setTimeout(()=>fn.apply(this,a),wait);};}

function showLoading(on){const el=document.getElementById('loading-ocm');if(!el) return;el.style.display=on?'flex':'none';}

async function performLocationSearch(query,opts={distanceKm:10,focus:true}){
  if(!query) {showToast('Please enter a search term','err');return;}
  showLoading(true);
  const country=document.getElementById('ocm-country')?.value?.trim();
  const q = country? `${query}, ${country}`: query;
  const geo = await geocodeLocation(q);
  if(!geo){showLoading(false);showToast('❌ Could not find location','err');return;}
  // navigate to find page and center map
  goPage('find',document.getElementById('nav-find-btn'));
  // wait for findMap to be ready (initFindStations runs inside goPage)
  const waitForMap = new Promise(resolve=>{const it=setInterval(()=>{if(findMap){clearInterval(it);resolve();}},120);setTimeout(()=>resolve(),2000);} );
  await waitForMap;
  if(findMap) findMap.setView([geo.lat,geo.lon], Math.max(10,opts.distanceKm>20?10:12));
  try{
    const data = await fetchOCM(geo.lat,geo.lon,opts.distanceKm||10);
    showLoading(false);
    if(!data || !data.length){
      showToast('No stations found for this area','err');
      clearOcmMarkers();
      return;
    }
    renderOCMMarkers(data);
    // fit bounds to markers
    if(ocmMarkers.length){
      const b=L.latLngBounds(ocmMarkers.map(m=>m.getLatLng()));
      findMap.fitBounds(b.pad ? b.pad(0.12) : b.extend(b));
    }
  }catch(e){showLoading(false);console.error(e);showToast('❌ Error fetching stations','err');}
}

// wire up search inputs with debounce
const homeSearchEl=document.getElementById('loc-in');
if(homeSearchEl){homeSearchEl.addEventListener('keydown',e=>{if(e.key==='Enter'){performLocationSearch(homeSearchEl.value);}})}
const mapSearchEl=document.getElementById('map-srch-in');
if(mapSearchEl){mapSearchEl.addEventListener('input',debounce((e)=>{const v=e.target.value; if(v.length>2){performLocationSearch(v);} },600));}


// ═══════════════════ MAP INTEGRATION ═══════════════════
// Additional maps: `map` (small) and `findMap` (large map on Find page)
let findMap=null, findMapMarkers=[], bookMap=null, bookMapMarkers=[], ocmMarkers=[];
const ocmCache={}; // simple in-memory cache

function initMap(){
  // small map
  const mapContainer=document.getElementById('map-container');
  if(mapContainer && !map){
    setTimeout(()=>{
      map=L.map('map-container').setView([23.1815,77.4104],11);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© OpenStreetMap contributors',maxZoom:19}).addTo(map);
      addStationMarkers();
    },100);
  }

  // large find map
  const findEl=document.getElementById('find-map');
  if(findEl && !findMap){
    setTimeout(()=>{
      findMap=L.map('find-map').setView([23.1815,77.4104],12);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© OpenStreetMap contributors',maxZoom:19}).addTo(findMap);
      // add base station markers as well
      addFindMapStationMarkers();
      // initial load: fetch nearby stations for default center
      setTimeout(()=>{fetchOCMFromMap();},400);
      // center/idle hook could be used to auto-refresh
    },120);
  }
}

function addStationMarkers(){
  if(!map) return;
  mapMarkers.forEach(m=>map.removeLayer(m));
  mapMarkers=[];
  Object.entries(stationData).forEach(([name,data])=>{
    if(!data.lat||!data.lng) return;
    const icon=L.divIcon({html:`<div class="map-marker">⚡</div>`,iconSize:[32,32],className:'custom-marker'});
    const marker=L.marker([data.lat,data.lng],{icon}).addTo(map);
    marker.bindPopup(`<div class="map-popup"><strong>${name}</strong><br>📍 ${data.addr || ''}<br>⭐ ${data.rating || ''}<br>${data.slots || ''}<br><button class="map-btn" onclick="quickBook('${name}');map.closePopup()">Book Now →</button></div>`,{maxWidth:220});
    marker.on('click',()=>{map.setView([data.lat,data.lng],14);});
    mapMarkers.push(marker);
  });
}

function addFindMapStationMarkers(){
  if(!findMap) return;
  findMapMarkers.forEach(m=>findMap.removeLayer(m));
  findMapMarkers=[];
  Object.entries(stationData).forEach(([name,data])=>{
    if(!data.lat||!data.lng) return;
    const icon=L.divIcon({html:`<div class="map-marker">⚡</div>`,iconSize:[36,36],className:'custom-marker find'});
    const marker=L.marker([data.lat,data.lng],{icon}).addTo(findMap);
    marker.bindPopup(`<div class="map-popup"><strong>${name}</strong><br>📍 ${data.addr || ''}<br>⭐ ${data.rating || ''}<br>${data.slots || ''}<br><button class="map-btn" onclick="quickBook('${name}');findMap.closePopup()">Book Now →</button></div>`,{maxWidth:260});
    marker.on('click',()=>{findMap.setView([data.lat,data.lng],14);});
    findMapMarkers.push(marker);
  });
}

// Open Charge Map integration
async function fetchOCM(lat,lon,distanceKm=10){
  try{
    const key=(window.__ENV&&window.__ENV.OCM_API_KEY)||null;
    if(!key){showToast('❌ OCM API key not found (env.js).','err');return null;}
    const cacheKey=`${lat.toFixed(3)}_${lon.toFixed(3)}_${distanceKm}`;
    const now=Date.now();
    if(ocmCache[cacheKey] && (now-ocmCache[cacheKey].ts)<(5*60*1000)){
      return ocmCache[cacheKey].data;
    }
    const url=`https://api.openchargemap.io/v3/poi/?output=json&latitude=${lat}&longitude=${lon}&distance=${distanceKm}&distanceunit=KM&maxresults=50&key=${encodeURIComponent(key)}`;
    showToast('🔎 Fetching nearby charging stations...');
    const res=await fetch(url);
    if(!res.ok)throw new Error('Network error');
    const j=await res.json();
    ocmCache[cacheKey]={ts:now,data:j};
    return j;
  }catch(err){console.error(err);showToast('❌ Failed to load stations','err');return null;}
}

function clearOcmMarkers(){if(!findMap)return;ocmMarkers.forEach(m=>findMap.removeLayer(m));ocmMarkers=[];}

function renderOCMMarkers(dataArr){
  if(!findMap||!Array.isArray(dataArr))return;
  clearOcmMarkers();
  // remove previous OCM entries from stationData to avoid stale duplicates
  Object.keys(stationData).forEach(k=>{if(k.startsWith('OCM-')) delete stationData[k];});
  // remove any existing map/find markers (they will be replaced by live OCM markers)
  if(findMapMarkers && findMapMarkers.length){findMapMarkers.forEach(m=>findMap.removeLayer(m));findMapMarkers=[];}
  if(mapMarkers && mapMarkers.length && map){mapMarkers.forEach(m=>map.removeLayer(m));mapMarkers=[];}
  dataArr.forEach(item=>{
    try{
      const lat=item.AddressInfo?.Latitude, lng=item.AddressInfo?.Longitude;
      if(!lat||!lng)return;
      const title=item.AddressInfo?.Title||item.OperatorInfo?.Title||'OCM Station';
      const id=item.ID||Math.floor(Math.random()*999999);
      const ocmName=`OCM-${id} ${title}`;
      // ensure stationData has this station for booking integration
      stationData[ocmName]=stationData[ocmName]||{addr:item.AddressInfo?.AddressLine1||item.AddressInfo?.Town||'',slots:(item.NumberOfPoints||'')+' connectors',type:(item.Connections&&item.Connections[0]&&item.Connections[0].ConnectionType&&item.Connections[0].ConnectionType.Title)||'',cost:'—',rating:(item.UserComments&&item.UserComments.length?item.UserComments[0].Rating:'—')||item.UsageType||'—',lat, lng};
      const power=(item.Connections&&item.Connections[0]&&item.Connections[0].Level&&item.Connections[0].Level.Title)?item.Connections[0].Level.Title:'—';
      const iconHtml=`<div class="map-marker oc">⚡</div>`;
      const icon=L.divIcon({html:iconHtml,iconSize:[38,38],className:'ocm-marker'});
      const marker=L.marker([lat,lng],{icon}).addTo(findMap);
      const connCount=item.NumberOfPoints|| (item.Connections?item.Connections.length:1);
      const popup=`<div style="max-width:260px;"><div style="font-weight:700;color:var(--g);margin-bottom:6px;">${title}</div><div style="font-size:12px;color:var(--tt);margin-bottom:6px;">📍 ${item.AddressInfo?.AddressLine1||item.AddressInfo?.Town||''}</div><div style="font-size:13px;margin-bottom:8px;">🔌 ${connCount} connector(s) · ${power}</div><div style="display:flex;gap:8px;"><button class="map-btn" onclick="openStation('${ocmName}');findMap.closePopup()">Details</button><button class="map-btn" onclick="quickBook('${ocmName}');findMap.closePopup()" style="background:var(--g);color:#000;border:none;">Book</button></div></div>`;
      marker.bindPopup(popup,{maxWidth:280});
      marker.on('click',()=>{findMap.setView([lat,lng],15);});
      ocmMarkers.push(marker);
    }catch(e){console.warn('OCM render skip',e);}    
  });
}

// helper: fetch around current findMap center
async function fetchOCMFromMap(){
  if(!findMap){showToast('Map not ready','err');return;} 
  const c=findMap.getCenter();
  const rv=document.getElementById('rv');
  const distText=rv?rv.textContent.replace('km',''):'10';
  const dist=parseInt(distText)||10;
  showLoading(true);
  const data=await fetchOCM(c.lat,c.lng,dist);
  showLoading(false);
  if(!data||!data.length){showToast('No stations found here','err');clearOcmMarkers();return;} 
  renderOCMMarkers(data);
  if(ocmMarkers.length){const b=L.latLngBounds(ocmMarkers.map(m=>m.getLatLng()));findMap.fitBounds(b.pad?b.pad(0.12):b);} 
}

function useMyLocationForOCM(){
  if(!navigator.geolocation){showToast('Geolocation not supported','err');return;}
  showLoading(true);
  showToast('📍 Locating you...');
  navigator.geolocation.getCurrentPosition(async(pos)=>{
    const lat=pos.coords.latitude,lng=pos.coords.longitude;
    if(findMap) findMap.setView([lat,lng],13);
    try{
      const data=await fetchOCM(lat,lng,10);
      showLoading(false);
      if(!data||!data.length){showToast('No stations found nearby','err');clearOcmMarkers();return;}
      renderOCMMarkers(data);
      if(ocmMarkers.length){const b=L.latLngBounds(ocmMarkers.map(m=>m.getLatLng()));findMap.fitBounds(b.pad?b.pad(0.12):b);} 
    }catch(e){showLoading(false);console.error(e);showToast('Error fetching nearby stations','err');}
  },err=>{showLoading(false);console.error(err);showToast('Unable to get location','err');});
}



// ═══════════════════ CALENDAR ═══════════════════
function renderCal(){
  const months=['January','February','March','April','May','June','July','August','September','October','November','December'];
  document.getElementById('cal-mo').textContent=`${months[calMo]} ${calYr}`;
  const g=document.getElementById('cal-g');
  g.innerHTML='';
  
  // Add day headers
  ['Su','Mo','Tu','We','Th','Fr','Sa'].forEach(d=>{
    const el=document.createElement('div');
    el.className='cdn';
    el.textContent=d;
    g.appendChild(el);
  });
  
  const first=new Date(calYr,calMo,1).getDay();
  const total=new Date(calYr,calMo+1,0).getDate();
  const todayDate=new Date();
  const todayYear=todayDate.getFullYear();
  const todayMonth=todayDate.getMonth();
  const todayDay=todayDate.getDate();
  
  // Empty cells before month starts
  for(let i=0;i<first;i++){
    const el=document.createElement('div');
    el.className='cd empty';
    g.appendChild(el);
  }
  
  // Date cells
  for(let d=1;d<=total;d++){
    const el=document.createElement('div');
    el.className='cd';
    el.textContent=d;
    
    // Check if date is in past
    const isPast=(calYr<todayYear)||
                 (calYr===todayYear && calMo<todayMonth)||
                 (calYr===todayYear && calMo===todayMonth && d<todayDay);
    
    const isToday=(d===todayDay && calMo===todayMonth && calYr===todayYear);
    
    if(isPast){
      el.classList.add('past');
      el.style.opacity='0.3';
      el.style.cursor='not-allowed';
      el.style.pointerEvents='none';
    }else{
      el.style.cursor='pointer';
      el.addEventListener('click',function(){
        pickDay(d,el);
      });
    }
    
    if(isToday)el.classList.add('today');
    
    g.appendChild(el);
  }
}

function chgMonth(dir){
  calMo+=dir;
  if(calMo>11){calMo=0;calYr++;}
  if(calMo<0){calMo=11;calYr--;}
  renderCal();
}

function pickDay(d,el){
  document.querySelectorAll('.cd').forEach(c=>c.classList.remove('sel'));
  el.classList.add('sel');
  const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  selDate=`${d} ${months[calMo]} ${calYr}`;
  document.getElementById('sel-date-lbl').textContent=selDate;
  document.getElementById('sum-date').textContent=selDate;
  selSlotTxt=null;
  document.getElementById('sum-time').textContent='Select slot';
  document.querySelectorAll('.slot').forEach(s=>s.classList.remove('sel'));
  showToast(`📅 ${selDate} selected! Now pick a time slot.`);
}
function selSlot(el){if(el.classList.contains('bkd'))return;document.querySelectorAll('.slot').forEach(s=>s.classList.remove('sel'));el.classList.add('sel');selSlotTxt=el.textContent;document.getElementById('sum-time').textContent=`${selSlotTxt} – ${endTime(selSlotTxt)}`;showToast(`🕙 ${selSlotTxt} selected! Ready to confirm booking.`);}
function endTime(t){let[h,rest]=t.split(':');let[m,p]=rest.split(' ');h=parseInt(h);if(p==='PM'&&h!==12)h+=12;if(p==='AM'&&h===12)h=0;h++;if(h>=12){p='PM';if(h>12)h-=12;}else p='AM';return`${h}:00 ${p}`;}
function selStation(el,name,addr,type='DC Fast',price='0',slots='0/0'){
  document.querySelectorAll('.ssi').forEach(i=>i.classList.remove('on'));
  if(el) el.classList.add('on');
  selSta=name;
  selStaAddr=addr;
  const sumSta=document.getElementById('sum-sta');
  const sumAddr=document.getElementById('sum-addr');
  const sumCharger=document.getElementById('sum-charger');
  const sumSlots=document.getElementById('sum-slots');
  const sumCost=document.getElementById('sum-cost');
  if(sumSta) sumSta.textContent=name;
  if(sumAddr) sumAddr.textContent=addr;
  if(sumCharger) sumCharger.textContent=type;
  if(sumSlots) sumSlots.textContent=slots;
  if(sumCost) sumCost.textContent=`₹${Number(price||0).toFixed(2)}/unit`;
}
function openBookingDetails(name,addr,date,time,type,cost,status='confirmed'){
  const statusLabel = String(status||'confirmed').charAt(0).toUpperCase()+String(status||'confirmed').slice(1);
  openModal(
    '📋 Booking Details',
    name,
    `<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px;">
      <div class="sumr"><span class="suml">📍 Address</span><span class="sumv">${addr||'-'}</span></div>
      <div class="sumr"><span class="suml">📅 Date</span><span class="sumv">${date||'-'}</span></div>
      <div class="sumr"><span class="suml">🕙 Time</span><span class="sumv">${time||'-'}</span></div>
      <div class="sumr"><span class="suml">⚡ Charger</span><span class="sumv">${type||'DC Fast'}</span></div>
      <div class="sumr"><span class="suml">₹ Cost</span><span class="sumv g">${cost||'₹0'}</span></div>
      <div class="sumr"><span class="suml">Status</span><span class="sumv">${statusLabel}</span></div>
    </div>`,
    `<button class="mab out" onclick="closeModal()">Close</button><button class="mab pri" onclick='startNav(${JSON.stringify(name)}, ${JSON.stringify(addr)})'>🧭 Navigate</button>`
  );
}
async function getStationIdByName(stationName,token){
  const rows=await sbTable('charging_stations',`select=id,station_name&limit=1&station_name=eq.${encodeURIComponent(stationName)}`,'GET',null,token);
  return rows?.[0]?.id||null;
}

async function confirmBooking(){
  if(!selSta){showToast('❌ Please select a station','err');return;}
  if(!selDate){showToast('❌ Please select a date','err');return;}
  if(!selSlotTxt){showToast('❌ Please select a time slot','err');return;}

  const session = getStoredSession();
  const token = getAccessToken();
  const isLoggedIn = !!session?.user?.id;
  const userId = session?.user?.id || `local-user-${Date.now()}`;
  if(!isLoggedIn){
    showToast('⚠️ You are booking as guest — booking will be saved locally', false);
  }

  const monthsMap = {Jan:'01',Feb:'02',Mar:'03',Apr:'04',May:'05',Jun:'06',Jul:'07',Aug:'08',Sep:'09',Oct:'10',Nov:'11',Dec:'12'};
  const parts = selDate.split(' ');
  const isoDate = parts.length >= 3 && monthsMap[parts[1]] ? `${parts[2]}-${monthsMap[parts[1]]}-${String(parts[0]).padStart(2,'0')}` : null;
  if(!isoDate){showToast('❌ Unable to convert selected date','err');return;}

  const chargerType = document.getElementById('sum-charger')?.textContent?.trim() || 'DC Fast';
  const costValue = Number((document.getElementById('sum-cost')?.textContent || '').replace(/[^0-9.]/g, '')) || 180;
  const localBookingId = `local-${Date.now()}`;
  const localBookingPayload = {
    id: localBookingId,
    user_id: userId,
    station_name: selSta,
    address: selStaAddr || '',
    booking_date: isoDate,
    booking_time: selSlotTxt,
    charger_type: chargerType,
    estimated_cost: costValue,
    payment_status: 'pending',
    booking_status: 'confirmed',
    created_at: new Date().toISOString(),
    local_only: true
  };

  try {
    let stationId = null;
    try{
      if(token){
        stationId = await getStationIdByName(selSta, token);
      }
    }catch(stationLookupErr){
      console.warn('Station lookup failed, falling back to local booking flow', stationLookupErr);
    }

    if(!stationId){
      // If we cannot resolve a station in Supabase, keep booking working locally.
      addLocalBooking(localBookingPayload);
      await loadUserBookings();
      showToast(isLoggedIn ? '⚠️ Server booking unavailable — local booking saved' : '✅ Booking confirmed!');
      setTimeout(()=>{
        openModal('🎉 Booking Confirmed!', selSta,
          `<div style="text-align:center;"><div style="font-size:13px;color:var(--tt);margin-bottom:14px;">📅 ${selDate} &nbsp;🕙 ${selSlotTxt}</div><div class="qr-wrap"><canvas id="qr-c" width="150" height="150"></canvas></div><div style="font-size:12px;color:var(--tt);margin-top:10px;">Show this QR at the station</div></div>`,
          `<button class="mab pri" onclick="goPage('bookings',null);closeModal()">View Bookings</button><button class="mab sec" onclick="showFeedbackForm('${selSta}')">📝 Give Feedback</button>`
        );
        setTimeout(()=>drawQR(),100);
      },300);
      return;
    }

    const existing = token ? await sbTable('bookings', `select=id&station_id=eq.${stationId}&booking_date=eq.${isoDate}&booking_time=eq.${encodeURIComponent(selSlotTxt)}&booking_status=neq.cancelled`, 'GET', null, token) : [];
    if(Array.isArray(existing) && existing.length){
      showToast('❌ Slot already booked. Please choose another time.', true);
      return;
    }

    const bookingPayload = {
      user_id: session.user.id,
      station_id: stationId,
      booking_date: isoDate,
      booking_time: selSlotTxt,
      charger_type: chargerType,
      estimated_cost: costValue,
      payment_status: 'pending',
      booking_status: 'pending',
      created_at: new Date().toISOString()
    };

    const bookingResult = token ? await sbTable('bookings', '', 'POST', bookingPayload, token) : null;
    const booking = Array.isArray(bookingResult) ? bookingResult[0] : bookingResult;
    const bookingId = booking?.id || null;

    if(bookingId){
      try{
        await sbTable('payments', '', 'POST', {
          booking_id: bookingId,
          user_id: session.user.id,
          amount: costValue,
          payment_method: 'wallet',
          payment_status: 'pending',
          created_at: new Date().toISOString()
        }, token);
      }catch(paymentErr){
        console.warn('payment create failed', paymentErr);
      }
    }

    await loadUserBookings();

    showToast('✅ Booking confirmed!');
    setTimeout(()=>{
      openModal('🎉 Booking Confirmed!', selSta,
        `<div style="text-align:center;"><div style="font-size:13px;color:var(--tt);margin-bottom:14px;">📅 ${selDate} &nbsp;🕙 ${selSlotTxt}</div><div class="qr-wrap"><canvas id="qr-c" width="150" height="150"></canvas></div><div style="font-size:12px;color:var(--tt);margin-top:10px;">Show this QR at the station</div></div>`,
        `<button class="mab pri" onclick="goPage('bookings',null);closeModal()">View Bookings</button><button class="mab sec" onclick="showFeedbackForm('${selSta}')">📝 Give Feedback</button>`
      );
      setTimeout(()=>drawQR(),100);
    },300);
  } catch(e) {
    console.error('confirmBooking error', e);
    try{
      addLocalBooking(localBookingPayload);
      await loadUserBookings();
      showToast('⚠️ Server issue — booking saved locally', false);
      setTimeout(()=>{
        openModal('🎉 Booking Confirmed!', selSta,
          `<div style="text-align:center;"><div style="font-size:13px;color:var(--tt);margin-bottom:14px;">📅 ${selDate} &nbsp;🕙 ${selSlotTxt}</div><div class="qr-wrap"><canvas id="qr-c" width="150" height="150"></canvas></div><div style="font-size:12px;color:var(--tt);margin-top:10px;">Show this QR at the station</div></div>`,
          `<button class="mab pri" onclick="goPage('bookings',null);closeModal()">View Bookings</button><button class="mab sec" onclick="showFeedbackForm('${selSta}')">📝 Give Feedback</button>`
        );
        setTimeout(()=>drawQR(),100);
      },300);
    }catch(localErr){
      console.error('local booking fallback failed', localErr);
      showToast('❌ Booking failed. Please try again.', true);
    }
  }
}
function showFeedbackForm(stationName){closeModal();setTimeout(()=>{let feedbackHtml=`<div style="padding:16px;"><div style="margin-bottom:16px;"><div style="font-size:12px;color:var(--tt);margin-bottom:8px;">⭐ How would you rate this station?</div><div style="display:flex;gap:8px;justify-content:center;" id="star-rating"><span class="feedback-star" data-rating="1" onclick="selectRating(this)">⭐</span><span class="feedback-star" data-rating="2" onclick="selectRating(this)">⭐</span><span class="feedback-star" data-rating="3" onclick="selectRating(this)">⭐</span><span class="feedback-star" data-rating="4" onclick="selectRating(this)">⭐</span><span class="feedback-star" data-rating="5" onclick="selectRating(this)">⭐</span></div><div style="text-align:center;font-size:13px;color:var(--g);margin-top:8px;" id="rating-display">Select rating</div></div><div style="margin-bottom:16px;"><div style="font-size:12px;color:var(--tt);margin-bottom:8px;">💬 Your feedback (optional)</div><textarea id="feedback-text" placeholder="Share your experience..." style="width:100%;min-height:80px;padding:10px;background:rgba(255,255,255,.04);border:1px solid rgba(0,230,118,.2);border-radius:10px;color:var(--tm);font-family:'DM Sans',sans-serif;font-size:13px;resize:none;"></textarea></div></div>`;openModal('📝 Station Feedback',stationName,feedbackHtml,`<button class="mab out" onclick="closeModal()">Skip</button><button class="mab pri" onclick="submitFeedback('${stationName}')">Submit Feedback</button>`);},300);}
let selectedRating=0;
function selectRating(el){selectedRating=parseInt(el.getAttribute('data-rating'));document.querySelectorAll('.feedback-star').forEach((star,i)=>{if(i<selectedRating)star.style.opacity='1';else star.style.opacity='0.3';});document.getElementById('rating-display').textContent=`${selectedRating}⭐ out of 5`;}
async function submitFeedback(stationName){const feedbackText=document.getElementById('feedback-text').value.trim();if(selectedRating===0){showToast('❌ Please select a rating','err');return;}let feedbacks=JSON.parse(localStorage.getItem('ev_feedbacks')||'[]');feedbacks.push({station:stationName,rating:selectedRating,comment:feedbackText,date:new Date().toLocaleDateString()});localStorage.setItem('ev_feedbacks',JSON.stringify(feedbacks));const token=getAccessToken();const session=getStoredSession();if(token&&session?.user?.id){try{let stationId=null;try{stationId=await getStationIdByName(stationName,token);}catch{}await sbTable('feedback','', 'POST',{user_id:session.user.id,station_id:stationId,rating:selectedRating,feedback_message:feedbackText||null},token);}catch(e){console.warn('feedback sync failed',e);}}closeModal();showToast('✅ Thank you! Your feedback has been saved.');setTimeout(()=>{goPage('bookings',null);},500);}
function drawQR(){const c=document.getElementById('qr-c');if(!c)return;const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,150,150);ctx.fillStyle='#000';const data=[];for(let i=0;i<10;i++)data.push(Array.from({length:10},()=>Math.random()>.5?1:0));[[0,0],[0,7],[7,0]].forEach(([r,cc])=>{ctx.fillStyle='#000';ctx.fillRect(cc*15,r*15,30,30);ctx.fillStyle='#fff';ctx.fillRect(cc*15+3,r*15+3,24,24);ctx.fillStyle='#000';ctx.fillRect(cc*15+6,r*15+6,18,18);});for(let r=0;r<10;r++)for(let cc=0;cc<10;cc++){if(data[r][cc]){ctx.fillStyle='#000';ctx.fillRect(cc*15,r*15,14,14);}}}

// ═══════════════════ BOOKINGS ═══════════════════
function renderBookings(tab){
  curTab = tab;
  const g = document.getElementById('bkg-grid');
  const categories = userBookings.length ? categorizeBookings(userBookings) : {
    upcoming: bookings.upcoming,
    completed: bookings.completed,
    cancelled: bookings.cancelled
  };
  const active = userBookings.length ? categories[tab] || [] : bookings[tab] || [];
  if(!g) return;
  if(!active.length){
    g.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:60px;color:var(--tt);font-size:14px;">No ${tab} bookings found.</div>`;
    return;
  }
  g.innerHTML = active.map((b)=>{
    const status = b.booking_status || b.status || 'pending';
    const stationName = b.station_name || b.name || b.station_id || 'Station';
    const address = b.address || b.addr || '';
    const cost = b.estimated_cost != null ? `₹${Number(b.estimated_cost).toFixed(0)}` : b.cost || '₹0';
    return `<div class="bcf"><div class="bct"><div class="bcimg">⚡</div><div style="flex:1"><div class="bcn">${stationName}</div><div class="bca">📍 ${address}</div></div><span class="badge ${status==='confirmed'||status==='approved'?'con':status==='completed'?'comp':'can'}">${status.charAt(0).toUpperCase()+status.slice(1)}</span></div><div class="bcd"><div class="bcdi"><div class="bcdl">📅 Date</div><div class="bcdv">${b.booking_date||b.date||'-'}</div></div><div class="bcdi"><div class="bcdl">🕙 Time</div><div class="bcdv">${b.booking_time||b.time||'-'}</div></div><div class="bcdi"><div class="bcdl">⚡ Type</div><div class="bcdv">${b.charger_type||b.type||'DC Fast'}</div></div><div class="bcdi"><div class="bcdl">₹ Cost</div><div class="bcdv" style="color:var(--g)">${cost}</div></div></div><div class="bkacts">${tab==='upcoming'?`<button class="bkb dan" onclick="cancelBooking('${b.id}')">✕ Cancel</button><button class="bkb out" onclick='openBookingDetails(${JSON.stringify(stationName)}, ${JSON.stringify(address)}, ${JSON.stringify(b.booking_date||b.date||'-')}, ${JSON.stringify(b.booking_time||b.time||'-')}, ${JSON.stringify(b.charger_type||b.type||'DC Fast')}, ${JSON.stringify(cost)}, ${JSON.stringify(status)})'>Details</button><button class="bkb pri" onclick='startNav(${JSON.stringify(stationName)}, ${JSON.stringify(address)})'>🧭 Nav</button>`:''}${tab==='completed'?`<button class="bkb out" onclick="showToast('📥 Receipt!')">📥 Receipt</button><button class="bkb pri" onclick="goPage('book',null)">↩ Rebook</button>`:''}${tab==='cancelled'?`<button class="bkb pri" onclick="goPage('book',null)">↩ Rebook</button>`:''}</div></div>`;
  }).join('');
}
function swBTab(btn,tab){document.querySelectorAll('.btab').forEach(b=>b.classList.remove('on'));btn.classList.add('on');renderBookings(tab);}
function cancelBk(i){const b=bookings.upcoming.splice(i,1)[0];b.status='cancelled';bookings.cancelled.unshift(b);renderBookings('upcoming');showToast('Booking cancelled. Refund processing...');}

// ═══════════════════ VOICE NAVIGATION ═══════════════════
const navSteps=[
  {txt:'Head north on MP Nagar Road',sub:'0.3 km · Straight ahead',icon:'⬆️'},
  {txt:'Turn right onto Arera Hills Road',sub:'0.8 km · After the signal',icon:'↗️'},
  {txt:'Turn left onto Lalghati Road',sub:'1.2 km · Pass the petrol pump',icon:'↙️'},
  {txt:'Continue straight for 500m',sub:'0.5 km · Keep right lane',icon:'⬆️'},
  {txt:'You have arrived! GreenTech Charging Station',sub:'Destination on your left',icon:'📍'},
];
let navStep=0,voiceActive=false;
let navMap=null,navRouteLayer=null,navMarkers=[];

function geocodeNavLocation(query){
  return fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=1`,{headers:{'User-Agent':'EV-Charge-App/1.0'}})
    .then(r=>r.ok?r.json():[])
    .then(results=>{
      const r=results&&results[0];
      if(!r) return null;
      return {lat:parseFloat(r.lat),lng:parseFloat(r.lon),label:r.display_name};
    })
    .catch(()=>null);
}

function clearNavMap(){
  if(navRouteLayer && navMap){
    try{navMap.removeLayer(navRouteLayer);}catch{}
  }
  navRouteLayer=null;
  navMarkers.forEach(m=>{try{navMap&&navMap.removeLayer(m);}catch{}});
  navMarkers=[];
  if(navMap){
    try{navMap.remove();}catch{}
    navMap=null;
  }
}

async function lookupNavDestination(stationName, stationAddress){
  const cleanName = String(stationName || '').trim();
  const cleanAddr = String(stationAddress || '').trim();

  const localCandidates = [window.selectedFindStation, ...(bookingStationsCache || [])].filter(Boolean);
  const localHit = localCandidates.find(s => {
    const n = String(s.station_name || '').trim().toLowerCase();
    const a = String(s.address || '').trim().toLowerCase();
    return (cleanName && n === cleanName.toLowerCase()) || (cleanAddr && a && a === cleanAddr.toLowerCase());
  });
  if (localHit && Number.isFinite(parseFloat(localHit.latitude)) && Number.isFinite(parseFloat(localHit.longitude))) {
    return {
      lat: parseFloat(localHit.latitude),
      lng: parseFloat(localHit.longitude),
      label: localHit.address || cleanAddr || cleanName
    };
  }

  try {
    const token = getAccessToken();
    if (token && cleanName) {
      const rows = await sbTable(
        'charging_stations',
        `select=station_name,address,latitude,longitude&station_name=eq.${encodeURIComponent(cleanName)}&limit=1`,
        'GET',
        null,
        token
      );
      const row = rows?.[0];
      if (row && Number.isFinite(parseFloat(row.latitude)) && Number.isFinite(parseFloat(row.longitude))) {
        return {
          lat: parseFloat(row.latitude),
          lng: parseFloat(row.longitude),
          label: row.address || cleanAddr || row.station_name || cleanName
        };
      }
    }
  } catch (e) {
    console.warn('lookupNavDestination DB lookup failed', e);
  }

  const queries = [
    [cleanName, cleanAddr].filter(Boolean).join(', '),
    cleanAddr,
    cleanName
  ].filter(Boolean);

  for (const q of queries) {
    const geo = await geocodeNavLocation(q);
    if (geo && Number.isFinite(geo.lat) && Number.isFinite(geo.lng)) return geo;
  }

  return null;
}

function startNav(stationName='GreenTech Charging Station',stationAddress='MP Nagar, Bhopal'){
  navStep=0;voiceActive=true;
  const vb=document.getElementById('voice-bar');if(vb)vb.classList.add('on');
  updateVoiceBar();
  speak(navSteps[0].txt);
  showToast('🧭 Voice navigation started!');

  openModal('🧭 Navigation Started',`${stationName}${stationAddress ? ' · ' + stationAddress : ''}`,
    `<div style="display:grid;grid-template-columns:1.2fr .8fr;gap:14px;align-items:start;">
      <div>
        <div id="nav-map" style="width:100%;height:320px;border-radius:14px;border:1px solid rgba(0,230,118,.2);overflow:hidden;background:#0b1320;box-shadow:0 8px 24px rgba(0,0,0,.25);"></div>
        <div style="margin-top:12px;background:rgba(0,230,118,.08);border:1px solid rgba(0,230,118,.2);border-radius:12px;padding:12px;">
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;text-align:center;">
            <div><div style="font-family:'Syne',sans-serif;font-size:20px;font-weight:800;color:var(--g);">—</div><div style="font-size:10px;color:var(--tt);">Distance</div></div>
            <div><div style="font-family:'Syne',sans-serif;font-size:20px;font-weight:800;color:var(--g);">—</div><div style="font-size:10px;color:var(--tt);">ETA</div></div>
            <div><div style="font-family:'Syne',sans-serif;font-size:20px;font-weight:800;color:#ffd740;">Live</div><div style="font-size:10px;color:var(--tt);">Route</div></div>
          </div>
        </div>
      </div>
      <div style="max-height:340px;overflow:auto;padding-right:4px;">
        ${navSteps.map((s,i)=>`<div class="route-step" style="margin-bottom:10px;padding:12px;border-radius:12px;border:1px solid rgba(0,230,118,.14);background:rgba(255,255,255,.03);"><div style="display:flex;align-items:center;gap:8px;"><span style="font-size:18px;">${s.icon}</span><div><div class="route-step-num">Step ${i+1}</div><div class="route-step-text">${s.txt}</div><div style="font-size:10px;color:var(--tt)">${s.sub}</div></div></div></div>`).join('')}
      </div>
    </div>`,
    `<button class="mab out" onclick="closeModal()">Close</button><button class="mab pri" onclick="speak('Navigation started. Head north on MP Nagar Road.');closeModal()">🔊 Start Voice</button>`
  );

  const initNav = async()=>{
    clearNavMap();
    let dest = await lookupNavDestination(stationName, stationAddress);
    if(!dest && window.selectedFindStation && Number.isFinite(parseFloat(window.selectedFindStation.latitude)) && Number.isFinite(parseFloat(window.selectedFindStation.longitude))){
      dest = {
        lat: parseFloat(window.selectedFindStation.latitude),
        lng: parseFloat(window.selectedFindStation.longitude),
        label: window.selectedFindStation.address || stationAddress || stationName
      };
    }
    if(!dest){
      const navEl = document.getElementById('nav-map');
      if(navEl){
        navEl.innerHTML='<div style="padding:18px;color:var(--tt);text-align:center;">Unable to locate destination. Please open the station from Find Stations or select another booking.</div>';
      }
      return;
    }

    let origin = null;
    try{
      origin = await new Promise(resolve=>{
        if(!navigator.geolocation) return resolve(null);
        navigator.geolocation.getCurrentPosition(
          pos=>resolve({lat:pos.coords.latitude,lng:pos.coords.longitude}),
          ()=>resolve(null),
          {enableHighAccuracy:true,timeout:8000,maximumAge:0}
        );
      });
    }catch{origin=null;}

    navMap = L.map('nav-map',{scrollWheelZoom:true,zoomControl:true}).setView([dest.lat,dest.lng],15);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© OpenStreetMap contributors',maxZoom:19}).addTo(navMap);

    const destMarker = L.marker([dest.lat,dest.lng]).addTo(navMap).bindPopup(`<b>${stationName}</b><br>${stationAddress || dest.label || ''}<br>🎯 Destination`);
    navMarkers.push(destMarker);
    destMarker.openPopup();

    if(origin && Number.isFinite(origin.lat) && Number.isFinite(origin.lng)){
      const originMarker = L.marker([origin.lat,origin.lng],{
        icon:L.divIcon({html:`<div style="background:var(--neon-cyan);width:14px;height:14px;border-radius:50%;border:3px solid #fff;box-shadow:0 0 12px rgba(0,217,255,.7);"></div>`,iconSize:[20,20],className:'nav-origin-marker'})
      }).addTo(navMap).bindPopup('You are here');
      navMarkers.push(originMarker);
      navRouteLayer = L.polyline([[origin.lat,origin.lng],[dest.lat,dest.lng]],{color:'var(--neon-cyan)',weight:5,opacity:.9,dashArray:'8 8'}).addTo(navMap);
      navMap.fitBounds(navRouteLayer.getBounds().pad(0.25));
    }else{
      navMap.setView([dest.lat,dest.lng],16);
    }

    setTimeout(()=>navMap.invalidateSize(),150);
  };

  setTimeout(initNav,100);
}
function updateVoiceBar(){if(!voiceActive)return;const s=navSteps[navStep];const t=document.getElementById('voice-step-txt');const sub=document.getElementById('voice-step-sub');const num=document.getElementById('voice-step-num');if(t)t.textContent=s.icon+' '+s.txt;if(sub)sub.textContent=s.sub;if(num)num.textContent=`Step ${navStep+1}/${navSteps.length}`;}
function nextNavStep(){if(navStep<navSteps.length-1){navStep++;updateVoiceBar();speak(navSteps[navStep].txt);if(navStep===navSteps.length-1){showToast('📍 You have arrived!');setTimeout(stopNav,4000);}}else{showToast('📍 Already at destination!');}}
function stopNav(){voiceActive=false;const vb=document.getElementById('voice-bar');if(vb)vb.classList.remove('on');window.speechSynthesis&&window.speechSynthesis.cancel();}

// Web Speech API — voice synthesis
function speak(text){
  if(!window.speechSynthesis)return;
  window.speechSynthesis.cancel();
  const u=new SpeechSynthesisUtterance(text);
  u.lang='en-IN';u.rate=0.95;u.pitch=1;u.volume=1;
  // Try to pick a good voice
  const voices=window.speechSynthesis.getVoices();
  const pref=voices.find(v=>/en-IN|en-GB|en-US/i.test(v.lang));
  if(pref)u.voice=pref;
  window.speechSynthesis.speak(u);
}
// Load voices async
if(window.speechSynthesis){window.speechSynthesis.onvoiceschanged=()=>window.speechSynthesis.getVoices();}

// ═══════════════════ CANVAS ═══════════════════
function drawArc(canvas,pct,color,bg){const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height,cx=w/2,cy=h/2,r=w/2-5;ctx.clearRect(0,0,w,h);ctx.beginPath();ctx.arc(cx,cy,r,0,Math.PI*2);ctx.strokeStyle=bg||'rgba(255,255,255,.08)';ctx.lineWidth=7;ctx.stroke();ctx.beginPath();ctx.arc(cx,cy,r,-Math.PI/2,-Math.PI/2+Math.PI*2*(pct/100));ctx.strokeStyle=color||'#00e676';ctx.lineWidth=7;ctx.lineCap='round';ctx.stroke();}
function initCanvases(){const cr=document.getElementById('cring-c');if(cr)drawArc(cr,80);const dn=document.getElementById('donut-c');if(dn)drawArc(dn,68);}

// ═══════════════════════════════════════════════════
// ════════════ 5 MINI GAMES ════════════
// ═══════════════════════════════════════════════════

function switchGame(id,btn){document.querySelectorAll('.game-panel').forEach(p=>p.classList.remove('on'));document.getElementById('gpanel-'+id).classList.add('on');document.querySelectorAll('.gtab').forEach(t=>t.classList.remove('on'));btn.classList.add('on');}

// ────── GAME 1: TAP CHARGE ──────
const EMOJIS=['⚡','🔋','🌿','⚙️','🚗','🔌','💡','🌍','☀️','🏎️','🔆','💚'];
let tapScore=0,tapLevel=1,tapCombo=1,tapMisses=0,tapTimer=null,tapCountdown=null,tapActive=false,tapComboChain=0;
let tapBest=parseInt(localStorage.getItem('ev_tap_best')||'0');
let tapGrid=[];

function initTapLB(){const lb=[{n:'ZapMaster',s:2450,rank:'g'},{n:'GreenSpeed',s:1980,rank:'s'},{n:'EVHero',s:1720,rank:'b'},{n:'ChargeKing',s:1340,rank:'n'},{n:'You',s:tapBest,rank:'n'}].sort((a,b)=>b.s-a.s);const el=document.getElementById('tap-lb');if(el)el.innerHTML=lb.map((l,i)=>`<div class="lb-item"><div class="lb-rank ${l.rank}">${i+1}</div><div class="lb-n">${l.n}${l.n==='You'?' (You)':''}</div><div class="lb-s">${l.s.toLocaleString()}</div></div>`).join('');const bs=document.getElementById('best-score');if(bs)bs.textContent=tapBest.toLocaleString();}

function startTapGame(){tapScore=0;tapLevel=1;tapCombo=1;tapMisses=0;tapActive=true;tapComboChain=0;document.getElementById('game-start-screen').style.display='none';document.getElementById('game-over-screen').style.display='none';document.getElementById('game-play-screen').style.display='block';buildTapGrid();updateTapUI();let timeLeft=30;document.getElementById('g-time').textContent=timeLeft;clearInterval(tapCountdown);tapCountdown=setInterval(()=>{timeLeft--;document.getElementById('g-time').textContent=timeLeft;if(timeLeft<=0){clearInterval(tapCountdown);endTapGame();}},1000);clearInterval(tapTimer);const speed=()=>Math.max(400,1200-tapLevel*150);tapTimer=setInterval(()=>{if(!tapActive)return;lightRandom();},speed());}

function buildTapGrid(){const g=document.getElementById('game-grid');g.innerHTML='';tapGrid=[];for(let i=0;i<16;i++){const c=document.createElement('div');c.className='gc';c.textContent=EMOJIS[i%EMOJIS.length];c.dataset.i=i;c.onclick=()=>hitCell(i,c);g.appendChild(c);tapGrid.push({el:c,lit:false});}updateMissHearts();}

function lightRandom(){const off=tapGrid.filter(c=>!c.lit);if(!off.length)return;const target=off[Math.floor(Math.random()*off.length)];target.lit=true;target.el.classList.add('lit');setTimeout(()=>{if(target.lit){target.lit=false;target.el.classList.remove('lit');tapMisses++;tapComboChain=0;tapCombo=1;target.el.classList.add('miss');setTimeout(()=>target.el.classList.remove('miss'),300);updateTapUI();updateMissHearts();if(tapMisses>=3)endTapGame();}},1500-tapLevel*100);}

function hitCell(i,c){if(!tapActive)return;const cell=tapGrid[i];if(!cell.lit){tapMisses++;tapComboChain=0;tapCombo=1;c.classList.add('miss');setTimeout(()=>c.classList.remove('miss'),300);updateMissHearts();if(tapMisses>=3)endTapGame();return;}cell.lit=false;c.classList.remove('lit');c.classList.add('boom');setTimeout(()=>c.classList.remove('boom'),300);tapComboChain++;if(tapComboChain>=5)tapCombo=3;else if(tapComboChain>=3)tapCombo=2;else tapCombo=1;const pts=10*tapCombo;tapScore+=pts;if(tapScore>tapBest){tapBest=tapScore;localStorage.setItem('ev_tap_best',tapBest);}updateTapUI();}

function updateTapUI(){document.getElementById('g-score').textContent=tapScore.toLocaleString();document.getElementById('g-lvl').textContent=tapLevel;document.getElementById('g-combo').textContent=tapCombo+'x';const bs=document.getElementById('best-score');if(bs)bs.textContent=tapBest.toLocaleString();}
function updateMissHearts(){const mh=document.getElementById('miss-hearts');if(mh)mh.textContent='❤️'.repeat(Math.max(0,3-tapMisses))+'🖤'.repeat(Math.min(3,tapMisses));}
function endTapGame(){tapActive=false;clearInterval(tapTimer);clearInterval(tapCountdown);document.getElementById('game-play-screen').style.display='none';document.getElementById('game-over-screen').style.display='block';document.getElementById('final-score').textContent=tapScore.toLocaleString();document.getElementById('final-lvl').textContent=tapLevel;initTapLB();showToast(`🎮 Score: ${tapScore}`);}

// ────── GAME 2: MEMORY MATCH ──────
const memIcons=['⚡','🔋','🌿','⚙️','🚗','🔌','💡','🌍'];
let memFlipped=[],memMatched=0,memMoves=0,memTime=0,memTimer=null,memLocked=false;
let memBest=parseInt(localStorage.getItem('ev_mem_best')||'999');

function startMemory(){memFlipped=[];memMatched=0;memMoves=0;memTime=0;memLocked=false;clearInterval(memTimer);document.getElementById('mem-start').style.display='none';document.getElementById('mem-win').style.display='none';document.getElementById('mem-play').style.display='block';buildMemGrid();memTimer=setInterval(()=>{memTime++;document.getElementById('mem-time').textContent=memTime;},1000);}

function buildMemGrid(){const pairs=[...memIcons,...memIcons].sort(()=>Math.random()-.5);const g=document.getElementById('mem-grid');g.innerHTML='';pairs.forEach((icon,i)=>{const c=document.createElement('div');c.className='mc hidden-card';c.dataset.icon=icon;c.dataset.idx=i;c.textContent='❓';c.onclick=()=>flipCard(c);g.appendChild(c);});}

function flipCard(c){if(memLocked||c.classList.contains('matched')||memFlipped.length===2||c.classList.contains('flip'))return;c.classList.add('flip');c.classList.remove('hidden-card');c.textContent=c.dataset.icon;memFlipped.push(c);if(memFlipped.length===2){memMoves++;document.getElementById('mem-moves').textContent=memMoves;memLocked=true;setTimeout(checkMemMatch,700);}}

function checkMemMatch(){const[a,b]=memFlipped;if(a.dataset.icon===b.dataset.icon){a.classList.add('matched');b.classList.add('matched');memMatched++;document.getElementById('mem-pairs').textContent=memMatched;if(memMatched===8){clearInterval(memTimer);document.getElementById('mem-play').style.display='none';document.getElementById('mem-win').style.display='block';document.getElementById('mem-fin-moves').textContent=memMoves;document.getElementById('mem-fin-time').textContent=memTime;if(memMoves<memBest){memBest=memMoves;localStorage.setItem('ev_mem_best',memBest);}document.getElementById('mem-best').textContent=memBest+' moves';showToast('🎉 Memory Match Complete!');}}else{a.classList.remove('flip');b.classList.remove('flip');a.classList.add('hidden-card');b.classList.add('hidden-card');a.textContent='❓';b.textContent='❓';}memFlipped=[];memLocked=false;}

// ────── GAME 3: EV QUIZ ──────
const quizQs=[
  {q:'What does EV stand for?',opts:['Electric Vehicle','Energy Volt','Efficient Ventilation','Electronic Valve'],a:0,fact:'EV = Electric Vehicle, powered by electricity instead of petrol/diesel.'},
  {q:'Which connector type is standard for fast DC charging in India?',opts:['Type 2','CHAdeMO','CCS2','Tesla CCS'],a:2,fact:'CCS2 (Combined Charging System) is the standard DC fast charging connector in India.'},
  {q:'What is the typical range of a Tata Nexon EV?',opts:['150 km','312 km','450 km','200 km'],a:1,fact:'Tata Nexon EV Max offers up to 437 km ARAI range (long-range variant).'},
  {q:'DC Fast Charging typically charges a battery to 80% in how long?',opts:['5-10 min','30-60 min','2-3 hours','6-8 hours'],a:1,fact:'DC Fast Chargers (50kW+) can charge most EVs to 80% in 30-60 minutes.'},
  {q:'What does SOC stand for in EV charging?',opts:['Speed of Charge','State of Charge','Source of Current','System of Control'],a:1,fact:'SOC = State of Charge, indicating the battery\'s current energy level as a percentage.'},
  {q:'Which is the world\'s best-selling EV as of 2024?',opts:['Tesla Model 3','BYD Atto 3','Nissan Leaf','Tesla Model Y'],a:3,fact:'Tesla Model Y was the world\'s best-selling EV (and overall car) in 2023.'},
  {q:'How much CO₂ does an EV save vs petrol car annually?',opts:['0.5 tonnes','1.5 tonnes','2+ tonnes','5+ tonnes'],a:2,fact:'An EV can save 2+ tonnes of CO₂ per year compared to a petrol car.'},
  {q:'What is regenerative braking?',opts:['Faster braking system','Converting braking energy to electricity','Brake cooling system','Auto-braking feature'],a:1,fact:'Regenerative braking converts kinetic energy back into electricity while slowing down.'},
  {q:'The first mass-market electric car in India was launched by?',opts:['Mahindra','Hyundai','Tata Motors','MG Motor'],a:0,fact:'Mahindra launched the e2o (formerly Reva) as India\'s first mass-market EV in 2001.'},
  {q:'What is V2G technology?',opts:['Vehicle to Grid – EV powers the home/grid','Voice to Guide navigation','Voltage to Gear conversion','Valet to Garage parking'],a:0,fact:'V2G (Vehicle-to-Grid) lets EVs feed electricity back to the grid, acting as mobile storage.'},
];
let qIdx=0,qScore=0,qStreak=0,qAnswered=false;
let quizBest=parseInt(localStorage.getItem('ev_quiz_best')||'0');

function startQuiz(){qIdx=0;qScore=0;qStreak=0;document.getElementById('quiz-start').style.display='none';document.getElementById('quiz-end').style.display='none';document.getElementById('quiz-play').style.display='block';showQuestion();}

function showQuestion(){qAnswered=false;const q=quizQs[qIdx];document.getElementById('q-num').textContent=`${qIdx+1}/10`;document.getElementById('q-score').textContent=qScore;document.getElementById('q-streak').textContent=qStreak+'🔥';document.getElementById('quiz-feedback').textContent='';const prog=document.getElementById('quiz-prog');prog.innerHTML=Array.from({length:10},(_,i)=>`<div class="qp-dot ${i<qIdx?'done':i===qIdx?'cur':''}"></div>`).join('');document.getElementById('quiz-q').textContent=q.q;const opts=document.getElementById('quiz-opts');opts.innerHTML=q.opts.map((o,i)=>`<button class="quiz-opt" onclick="answerQuiz(${i},this)">${o}</button>`).join('');}

function answerQuiz(idx,btn){if(qAnswered)return;qAnswered=true;const q=quizQs[qIdx];const correct=(idx===q.a);document.querySelectorAll('.quiz-opt').forEach((b,i)=>{if(i===q.a)b.classList.add('correct');else if(i===idx&&!correct)b.classList.add('wrong');b.style.pointerEvents='none';});if(correct){qStreak++;const bonus=qStreak>=3?2:1;qScore+=10*bonus;document.getElementById('quiz-feedback').textContent=`✅ Correct! +${10*bonus} pts${bonus>1?' (Streak Bonus!)':''}`;document.getElementById('quiz-feedback').style.color='var(--g)';}else{qStreak=0;document.getElementById('quiz-feedback').textContent=`❌ Wrong! ${q.fact}`;document.getElementById('quiz-feedback').style.color='#ff8a80';}setTimeout(()=>{qIdx++;if(qIdx<10){showQuestion();}else{endQuiz();}},2000);}

function endQuiz(){document.getElementById('quiz-play').style.display='none';document.getElementById('quiz-end').style.display='block';document.getElementById('quiz-final').textContent=`${qScore}/100`;if(qScore>quizBest){quizBest=qScore;localStorage.setItem('ev_quiz_best',quizBest);}document.getElementById('quiz-best').textContent=quizBest;const grade=qScore>=80?'🎓 EV Expert!':qScore>=60?'⚡ EV Enthusiast':qScore>=40?'🔋 EV Learner':'🌱 Keep Learning!';document.getElementById('quiz-grade').textContent=grade;showToast(`Quiz done! Score: ${qScore}/100`);}

// ────── GAME 4: SNAKE ──────
let snakeTimer=null,snake=[],snakeDir2={x:1,y:0},snakeFood={x:5,y:5},snakeRunning=false;
let snakeScore2=0,snakeLen=3,snakeLvl=1;
let snakeBest=parseInt(localStorage.getItem('ev_snake_best')||'0');
const CELL=20,COLS=16,ROWS=16;

function startSnake(){document.getElementById('snake-start').style.display='none';document.getElementById('snake-over').style.display='none';document.getElementById('snake-play').style.display='block';snake=[{x:5,y:8},{x:4,y:8},{x:3,y:8}];snakeDir2={x:1,y:0};snakeScore2=0;snakeLen=3;snakeLvl=1;snakeRunning=true;placeFood();clearInterval(snakeTimer);snakeTimer=setInterval(snakeTick,150);document.getElementById('snake-score').textContent=0;document.getElementById('snake-len').textContent=3;document.getElementById('snake-lvl').textContent=1;drawSnake();}

function snakeDir(x,y){if(x===0&&y===0){snakeRunning=!snakeRunning;return;}if(x!==0&&snakeDir2.x!==0)return;if(y!==0&&snakeDir2.y!==0)return;snakeDir2={x,y};}

function placeFood(){do{snakeFood={x:Math.floor(Math.random()*COLS),y:Math.floor(Math.random()*ROWS)};}while(snake.some(s=>s.x===snakeFood.x&&s.y===snakeFood.y));}

function snakeTick(){if(!snakeRunning)return;const head={x:snake[0].x+snakeDir2.x,y:snake[0].y+snakeDir2.y};if(head.x<0||head.x>=COLS||head.y<0||head.y>=ROWS||snake.some(s=>s.x===head.x&&s.y===head.y)){endSnake();return;}snake.unshift(head);if(head.x===snakeFood.x&&head.y===snakeFood.y){snakeScore2+=10;snakeLen++;if(snakeLen%5===0){snakeLvl++;clearInterval(snakeTimer);snakeTimer=setInterval(snakeTick,Math.max(80,150-snakeLvl*15));}if(snakeScore2>snakeBest){snakeBest=snakeScore2;localStorage.setItem('ev_snake_best',snakeBest);}document.getElementById('snake-score').textContent=snakeScore2;document.getElementById('snake-len').textContent=snakeLen;document.getElementById('snake-lvl').textContent=snakeLvl;document.getElementById('snake-best').textContent=snakeBest;placeFood();}else snake.pop();drawSnake();}

function drawSnake(){const c=document.getElementById('snake-canvas');if(!c)return;const ctx=c.getContext('2d');ctx.fillStyle='#050f06';ctx.fillRect(0,0,320,320);ctx.fillStyle='#00e676';snake.forEach((s,i)=>{ctx.globalAlpha=i===0?1:.8;ctx.beginPath();ctx.roundRect(s.x*CELL+1,s.y*CELL+1,CELL-2,CELL-2,4);ctx.fill();});ctx.globalAlpha=1;ctx.fillStyle='#ffd740';ctx.font='16px serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('⚡',snakeFood.x*CELL+CELL/2,snakeFood.y*CELL+CELL/2);}

function endSnake(){clearInterval(snakeTimer);snakeRunning=false;document.getElementById('snake-play').style.display='none';document.getElementById('snake-over').style.display='block';document.getElementById('snake-final').textContent=snakeScore2;showToast(`🐍 Snake: ${snakeScore2} points!`);}

// Keyboard controls for snake
document.addEventListener('keydown',e=>{if(!snakeRunning)return;const map={'ArrowUp':[0,-1],'ArrowDown':[0,1],'ArrowLeft':[-1,0],'ArrowRight':[1,0],'w':[0,-1],'s':[0,1],'a':[-1,0],'d':[1,0]};if(map[e.key]){e.preventDefault();snakeDir(...map[e.key]);}});

// ────── GAME 5: SPEED TYPING ──────
const typeWords=['CHARGE','BATTERY','ELECTRIC','VOLTAGE','CURRENT','SOLAR','HYBRID','ENERGY','WATT','KILOWATT','NEXON','TESLA','AMPERE','STATION','BOOKING','GREEN','FAST','PLUGIN','MOTOR','TORQUE','RANGE','SMART','RAPID','POWER','CLEAN'];
let typeScore2=0,typeWPM=0,typeCount=0,typeTimer2=null,typeActive=false,curWord='';
let typeBest=parseInt(localStorage.getItem('ev_type_best')||'0');

function startTyping(){typeScore2=0;typeWPM=0;typeCount=0;typeActive=true;document.getElementById('type-start').style.display='none';document.getElementById('type-end').style.display='none';document.getElementById('type-play').style.display='block';document.getElementById('type-score').textContent=0;document.getElementById('type-wpm').textContent=0;document.getElementById('type-count').textContent=0;nextWord();const inp=document.getElementById('type-input');if(inp){inp.value='';inp.focus();}let t=30;document.getElementById('type-time').textContent=t;clearInterval(typeTimer2);typeTimer2=setInterval(()=>{t--;document.getElementById('type-time').textContent=t;if(t<=0){clearInterval(typeTimer2);endTyping();}},1000);}

function nextWord(){curWord=typeWords[Math.floor(Math.random()*typeWords.length)];document.getElementById('type-word').textContent=curWord;const inp=document.getElementById('type-input');if(inp){inp.value='';inp.className='';inp.focus();}}

function checkTyping(val){if(!typeActive)return;const inp=document.getElementById('type-input');const clean=val.trim().toUpperCase();if(clean===curWord){typeCount++;typeScore2+=curWord.length*2;inp.classList.add('correct');document.getElementById('type-score').textContent=typeScore2;document.getElementById('type-count').textContent=typeCount;if(typeScore2>typeBest){typeBest=typeScore2;localStorage.setItem('ev_type_best',typeBest);}document.getElementById('type-best').textContent=typeBest;setTimeout(nextWord,150);}else if(curWord.startsWith(clean)){inp.classList.remove('wrong');inp.classList.remove('correct');}else if(clean.length>0){inp.classList.add('wrong');inp.classList.remove('correct');}}

// Space/Enter to submit
document.addEventListener('keydown',e=>{if(e.key===' '||e.key==='Enter'){const inp=document.getElementById('type-input');if(inp&&document.activeElement===inp&&typeActive){e.preventDefault();checkTyping(inp.value);}}});

function endTyping(){typeActive=false;clearInterval(typeTimer2);document.getElementById('type-play').style.display='none';document.getElementById('type-end').style.display='block';const wpm=typeCount*2;typeWPM=wpm;document.getElementById('type-final').textContent=wpm+' WPM';document.getElementById('type-final-words').textContent=typeCount+' words';showToast(`⌨️ ${wpm} WPM!`);}

// ═══════════════════ WALLET ═══════════════════
function showAddMoney(){openModal('💳 Add Money to Wallet','Choose amount and payment method',`<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">${[100,200,500,1000,2000].map(a=>`<span onclick="document.getElementById('amt-in').value=${a}" style="padding:8px 15px;border:1px solid var(--bd);border-radius:20px;cursor:pointer;font-size:13px;font-weight:600;">₹${a}</span>`).join('')}</div><input id="amt-in" class="tk-in" type="number" placeholder="Or enter custom amount" style="color:var(--tm);"><select class="tk-in" style="background:rgba(255,255,255,.04);color:var(--tt);"><option>Select Payment Method</option><option>UPI (GPay / PhonePe)</option><option>Credit / Debit Card</option><option>Net Banking</option></select>`,`<button class="mab out" onclick="closeModal()">Cancel</button><button class="mab pri" onclick="const a=document.getElementById('amt-in').value;if(a>0){showToast('₹'+a+' added! 💳');closeModal();}else{showToast('Enter amount','err');}">Add Money</button>`);}

// ═══════════════════ SUPPORT ═══════════════════
function togFaq(el){const a=el.nextElementSibling;el.classList.toggle('op');a.classList.toggle('op');}
function submitTicket(){const s=document.getElementById('tk-sub').value,c=document.getElementById('tk-cat').value,m=document.getElementById('tk-msg').value;if(!s||!m||c==='Select Category'){showToast('Please fill all fields','err');return;}const id='EVH-'+Math.floor(Math.random()*9000+1000);showToast(`Ticket #${id} submitted! We'll respond in 2 hrs.`);document.getElementById('tk-sub').value='';document.getElementById('tk-msg').value='';document.getElementById('tk-cat').selectedIndex=0;}

// ═══════════════════ ADMIN ═══════════════════
// initAdmin, dashboard, and tables are defined in admin-management.js (loaded after this file).

function drawBarChart(canvas,labels,data,prefix,opts){const ctx=canvas.getContext('2d'),w=canvas.offsetWidth||canvas.width,h=160;canvas.width=w;canvas.height=h;ctx.clearRect(0,0,w,h);const max=Math.max(...data)*1.15,pad={t:10,r:10,b:30,l:40},cw=w-pad.l-pad.r,ch=h-pad.t-pad.b,bw=cw/labels.length*.6,gap=cw/labels.length;for(let i=0;i<=4;i++){const y=pad.t+ch*(1-i/4);ctx.strokeStyle='rgba(255,255,255,.06)';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(pad.l,y);ctx.lineTo(w-pad.r,y);ctx.stroke();ctx.fillStyle='rgba(255,255,255,.3)';ctx.font='10px DM Sans';ctx.textAlign='right';ctx.fillText(prefix+(Math.floor(max*i/4)).toLocaleString(),pad.l-4,y+3);}const pts=[];data.forEach((v,i)=>{const x=pad.l+i*gap+gap/2-bw/2,bh=(v/max)*ch,y=pad.t+ch-bh;ctx.fillStyle=opts.barColor;if(ctx.roundRect){ctx.beginPath();ctx.roundRect(x,y,bw,bh,4);ctx.fill();}else{ctx.fillRect(x,y,bw,bh);}pts.push({x:pad.l+i*gap+gap/2,y:pad.t+ch-(v/max)*ch});ctx.fillStyle='rgba(255,255,255,.4)';ctx.font='10px DM Sans';ctx.textAlign='center';ctx.fillText(labels[i],pad.l+i*gap+gap/2,h-8);});ctx.strokeStyle=opts.lineColor;ctx.lineWidth=2;ctx.lineJoin='round';ctx.beginPath();pts.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.stroke();pts.forEach(p=>{ctx.beginPath();ctx.arc(p.x,p.y,4,0,Math.PI*2);ctx.fillStyle=opts.lineColor;ctx.fill();});}

function initWalletChart(){const c=document.getElementById('wallet-chart');if(!c)return;drawBarChart(c,['Jan','Feb','Mar','Apr','May'],[840,920,760,1040,610],'₹',{lineColor:'#00e676',barColor:'rgba(0,230,118,.25)'});}

// ═══════════════════ MAP FALLBACK ═══════════════════
function renderFallbackMap(id){
  const el = document.getElementById(id);
  if(!el) return;
  el.style.cssText = 'display:flex;align-items:center;justify-content:center;padding:20px;background:linear-gradient(135deg,#0a1f0d,#05100a);';
  el.innerHTML = `
    <div style="max-width:900px;width:100%;display:flex;flex-direction:column;align-items:center;gap:12px;">
      <img src="https://www.servotech.in/blog/wp-content/uploads/2022/12/The-Ultimate-Guide-to-EV-Charging.jpg" alt="EV Charging" style="width:100%;height:auto;border-radius:10px;box-shadow:0 6px 24px rgba(0,0,0,.5);" />
      <div style="color:var(--g);font-size:16px;font-weight:700;">Stations Near You</div>
      <div style="color:var(--tt);font-size:13px;text-align:center;max-width:800px;">Use the search or "Use My Location" to discover nearby chargers. Live data is provided by Open Charge Map.</div>
    </div>
  `;
}

// ═══════════════════ GOOGLE MAPS ═══════════════════
// 👇 SIRF YAHAN APNI API KEY DAALEN — BAAKI SAB AUTOMATIC
const GOOGLE_MAPS_KEY='YOUR_GOOGLE_MAPS_API_KEY';
let mapsInited=false;

function tryLoadMaps(){if(GOOGLE_MAPS_KEY==='YOUR_GOOGLE_MAPS_API_KEY'){console.log('📍 Add your Google Maps API key to GOOGLE_MAPS_KEY variable.');return;}const s=document.createElement('script');s.src=`https://maps.googleapis.com/maps/api/js?key=${GOOGLE_MAPS_KEY}&libraries=places&callback=onMapsReady`;s.onerror=()=>console.log('Maps API failed');document.head.appendChild(s);}

window.onMapsReady=function(){mapsInited=true;initGoogleMap('home-map',14);};

function initGoogleMap(id,zoom){const el=document.getElementById(id);if(!el)return;el.innerHTML='';el.style.cssText='';const center={lat:23.1815,lng:77.4104};const map=new google.maps.Map(el,{zoom,center,styles:[{elementType:'geometry',stylers:[{color:'#0a1a10'}]},{elementType:'labels.text.stroke',stylers:[{color:'#0a1a10'}]},{elementType:'labels.text.fill',stylers:[{color:'#8ec47f'}]},{featureType:'road',elementType:'geometry',stylers:[{color:'#1a2e20'}]},{featureType:'water',elementType:'geometry',stylers:[{color:'#0d2a1a'}]},{featureType:'poi',elementType:'labels',stylers:[{visibility:'off'}]}],mapTypeControl:false,fullscreenControl:false,streetViewControl:false});const stations=[{name:'GreenTech Hub',lat:23.1851,lng:77.4050,status:'g'},{name:'VoltX Power Hub',lat:23.1961,lng:77.4147,status:'y'},{name:'ChargeZone BPL',lat:23.1711,lng:77.3733,status:'r'},{name:'SolarHub Station',lat:23.2262,lng:77.5289,status:'g'}];stations.forEach(s=>{const color=s.status==='g'?'#00e676':s.status==='y'?'#ffd740':'#ff5252';const mk=new google.maps.Marker({position:{lat:s.lat,lng:s.lng},map,title:s.name,icon:{path:google.maps.SymbolPath.CIRCLE,scale:13,fillColor:color,fillOpacity:.7,strokeColor:color,strokeWeight:3}});const iw=new google.maps.InfoWindow({content:`<div style="background:#0d1f14;padding:12px;border-radius:8px;max-width:200px;"><div style="color:#00e676;font-weight:600;font-size:13px;margin-bottom:5px;">${s.name}</div><button onclick="openStation('${s.name}')" style="background:#00e676;color:#000;border:none;padding:6px 12px;border-radius:6px;cursor:pointer;font-size:12px;font-weight:700;width:100%;">View & Book</button></div>`});mk.addListener('click',()=>iw.open(map,mk));});}

// ═══════════════════ INIT ALL ═══════════════════
async function initAll(){
  renderCal();
  initCanvases();
  initTapLB();
  setTimeout(()=>{renderFallbackMap('home-map');},100);
  tryLoadMaps();
  simulateRealtime();
  await loadUserBookings();
}

function simulateRealtime(){setInterval(()=>{const msgs=['⚡ VoltX Power Hub: 1 slot just freed up!','🔋 GreenTech Hub: Charger DC-02 now available','⚠️ ChargeZone BPL: Queue of 2 users','✅ SolarHub Station: All 8 slots available now'];if(document.getElementById('dash').style.display!=='none')showToast(msgs[Math.floor(Math.random()*msgs.length)]);},40000);}

document.addEventListener('DOMContentLoaded',async()=>{
  switchAuthRole('user',document.getElementById('role-user-btn'));
  applyRoleAccess('user');
  await restoreSupabaseSession();
  const bkLoc = document.getElementById('booking-location-search');
  if (bkLoc && typeof debounce === 'function') {
    bkLoc.addEventListener('input', debounce((e) => updateBookingPlaceSuggestions(e.target.value), 420));
    bkLoc.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        runBookingLocationSearch();
      }
    });
  }
});
