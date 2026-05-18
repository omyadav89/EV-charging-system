// auth.js — Role-based authentication helpers
// Lightweight wrapper that integrates with existing project helpers (supabaseSignup, supabaseLogin, doLogin)
// Provides: signUp, signIn, signOut, getCurrentUser, requireRole

async function signUp({name, email, phone, password, role = 'user'}){
  if (typeof supabaseSignup === 'function'){
    return supabaseSignup(name, email, phone, password, role);
  }
  // fallback: POST to /auth/signup endpoint if sbRequest exists
  if (typeof sbRequest === 'function'){
    return sbRequest('/auth/signup', {method:'POST', body:{name,email,phone,password,role}});
  }
  throw new Error('No signup helper available');
}

async function signIn({email, password}){
  if (typeof supabaseLogin === 'function'){
    return supabaseLogin(email, password);
  }
  if (typeof sbRequest === 'function'){
    return sbRequest('/auth/login', {method:'POST', body:{email,password}});
  }
  throw new Error('No signin helper available');
}

async function signOut(){
  if (typeof doLogout === 'function'){
    return doLogout();
  }
  if (typeof sbRequest === 'function'){
    try{ await sbRequest('/auth/logout',{method:'POST'}); }catch(e){}
  }
  // clear local session keys
  try{ localStorage.removeItem('sb_session'); }catch(e){}
}

function getCurrentUser(){
  // try local session loaded by script.js helpers
  if (typeof loadCurrentProfile === 'function'){
    return window.currentUser || null;
  }
  try{ const s = JSON.parse(localStorage.getItem('sb_session') || '{}'); return s.user || null; }catch(e){return null}
}

function requireRole(role){
  const user = getCurrentUser();
  if (!user) return false;
  return (user.role || user.user_metadata?.role || 'user') === role;
}

// redirect helpers
function redirectForRole(user){
  if (!user) return;
  const role = user.role || user.user_metadata?.role || 'user';
  if (role === 'admin') return window.location.href = 'admin-dashboard.html' ;
  return window.location.href = 'user-dashboard.html';
}

// expose
window.auth = { signUp, signIn, signOut, getCurrentUser, requireRole, redirectForRole };
// auth.js — Supabase auth helper (plain JS, no SDK)
// Provides: supabaseSendOtp, supabaseVerifyOtp, supabaseRecover

(function(global){
  const SUPABASE_URL=(window.__ENV&&window.__ENV.SUPABASE_URL)||'';
  const SUPABASE_ANON_KEY=(window.__ENV&&window.__ENV.SUPABASE_ANON_KEY)||(window.__ENV&&window.__ENV.SUPABASE_KEY)||'';

  function headers(token){
    if(typeof sbAuthHeaders==='function'){
      return sbAuthHeaders({}, token||null);
    }
    const k=SUPABASE_ANON_KEY;
    const h={apikey:k,'Content-Type':'application/json',Accept:'application/json'};
    if(token) h.Authorization=`Bearer ${token}`;
    else if(String(k).trim().startsWith('eyJ')) h.Authorization=`Bearer ${k}`;
    return h;
  }

  async function supabaseSendOtp(email,options={}){
    if(!SUPABASE_URL||!SUPABASE_ANON_KEY) throw new Error('Supabase config missing. Set SUPABASE_URL and SUPABASE_ANON_KEY.');
    const url=`${SUPABASE_URL.replace(/\/+$/,'')}/auth/v1/otp`;
    const body={
      email,
      create_user: !!options.createUser,
      data: options.data||undefined,
      options:{emailRedirectTo:window.location.href}
    };
    const res=await fetch(url,{method:'POST',headers:headers(),body:JSON.stringify(body)});
    const txt=await res.text();
    let data=null; try{data=txt?JSON.parse(txt):null;}catch{data=txt;}
    if(!res.ok) throw new Error(data?.msg||data?.message||data||res.statusText||'OTP send failed');
    return data;
  }

  // Verify OTP using Supabase verify endpoint.
  // For email OTP, use: { email, token, type: 'email' }
  async function supabaseVerifyOtp(email,otp){
    if(!SUPABASE_URL||!SUPABASE_ANON_KEY) throw new Error('Supabase config missing. Set SUPABASE_URL and SUPABASE_ANON_KEY.');
    const url=`${SUPABASE_URL.replace(/\/+$/,'')}/auth/v1/verify`;
    const res=await fetch(url,{method:'POST',headers:headers(),body:JSON.stringify({email,token:String(otp),type:'email'})});
    const txt=await res.text();
    let data=null; try{data=txt?JSON.parse(txt):null;}catch{data=txt;}
    if(!res.ok) throw new Error(data?.error_description||data?.msg||data?.message||res.statusText||'OTP verify failed');
    return data;
  }

  async function supabaseRecover(email){
    if(!SUPABASE_URL||!SUPABASE_ANON_KEY) throw new Error('Supabase config missing. Set SUPABASE_URL and SUPABASE_ANON_KEY.');
    const url=`${SUPABASE_URL.replace(/\/+$/,'')}/auth/v1/recover`;
    const res=await fetch(url,{method:'POST',headers:headers(),body:JSON.stringify({email,options:{emailRedirectTo:window.location.href}})});
    const txt=await res.text();
    let data=null; try{data=txt?JSON.parse(txt):null;}catch{data=txt;}
    if(!res.ok) throw new Error(data?.msg||data?.message||res.statusText||'Recover failed');
    return data;
  }

  global.supabaseSendOtp=supabaseSendOtp;
  global.supabaseVerifyOtp=supabaseVerifyOtp;
  global.supabaseRecover=supabaseRecover;
})(window);
