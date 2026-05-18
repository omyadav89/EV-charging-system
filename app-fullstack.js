import './api.js';
import './database.js';
import './auth2.js';
import './payment.js';
import { refreshAvailableSlots, confirmBookingFullStack } from './booking.js';
import { loadAdminDashboard } from './admin.js';
import './map.js';

const legacy = {
  doLogout: window.doLogout,
  sendOtp: window.sendOtp,
  registerUser: window.registerUser,
  verifyOtp: window.verifyOtp,
  submitFeedback: window.submitFeedback,
  confirmBooking: window.confirmBooking,
  initAdmin: window.initAdmin,
  goPage: window.goPage,
  pickDay: window.pickDay,
  selSlot: window.selSlot,
  doLogin: window.doLogin
};

function toast(msg, isErr = false) {
  if (typeof showToast === 'function') showToast(msg, isErr);
}

function ensureAuthFields() {
  const login = document.getElementById('ls-login');
  const signup = document.getElementById('ls-signup');
  if (login && !document.getElementById('login-password')) {
    const wrap = document.createElement('div');
    wrap.className = 'fg';
    wrap.innerHTML = '<span class="fi">🔒</span><input type="password" id="login-password" placeholder="Password (recommended)">';
    login.insertBefore(wrap, login.querySelector('.btn-main'));
  }
  if (signup && !document.getElementById('signup-password')) {
    const emailField = document.getElementById('s-em');
    const wrap = document.createElement('div');
    wrap.className = 'fg';
    wrap.innerHTML = '<span class="fi">🔒</span><input type="password" id="signup-password" placeholder="Create Password">';
    emailField?.parentElement?.after(wrap);
  }
}

function setUserUI(user) {
  const name = user?.user_metadata?.full_name || user?.email || 'User';
  const initials = name.split(' ').map((w) => w[0]).join('').toUpperCase().slice(0, 2);
  const av = document.getElementById('u-av');
  const uname = document.getElementById('u-name');
  if (av) av.textContent = initials;
  if (uname) uname.textContent = name.split(' ')[0];
}

function showDashboard() {
  const lp = document.getElementById('login-page');
  const dash = document.getElementById('dash');
  if (lp) {
    lp.style.transition = 'opacity .35s';
    lp.style.opacity = '0';
    setTimeout(() => {
      lp.style.display = 'none';
      if (dash) dash.style.display = 'block';
      if (typeof initAll === 'function') initAll();
    }, 350);
  }
}

async function handlePasswordLogin() {
  const identifier = document.getElementById('l-ph')?.value?.trim();
  const password = document.getElementById('login-password')?.value?.trim();
  if (!identifier) return toast('Enter email or phone', true);
  if (password) {
    const { data } = await window.EVApp.auth.signInWithPassword(identifier, password);
    setUserUI(data.user);
    showDashboard();
    toast('Logged in successfully');
    return;
  }
  await window.EVApp.auth.signInWithOtp(identifier);
  toast('Check your email for a magic link');
}

async function handleSignup() {
  const name = document.getElementById('s-name')?.value?.trim();
  const email = document.getElementById('s-em')?.value?.trim();
  const phone = document.getElementById('s-ph')?.value?.trim();
  const password = document.getElementById('signup-password')?.value?.trim();
  if (!password) return toast('Create a password', true);
  const { data } = await window.EVApp.auth.signup({ name, email, phone, password });
  if (data?.session?.user) {
    setUserUI(data.session.user);
    showDashboard();
    toast('Signup complete');
  } else {
    toast('Signup created. Check your email to confirm.');
  }
}

async function handleLogout() {
  try { await window.EVApp.auth.signOut(); } catch {}
  if (typeof legacy.doLogout === 'function') legacy.doLogout();
  const dash = document.getElementById('dash');
  const lp = document.getElementById('login-page');
  if (dash) dash.style.display = 'none';
  if (lp) lp.style.display = 'flex';
}

async function handleBooking() {
  try {
    return await confirmBookingFullStack();
  } catch (error) {
    toast(error.message || 'Booking failed', true);
    throw error;
  }
}

async function handleFeedback(stationName) {
  const rating = window.selectedRating || 0;
  const feedbackText = document.getElementById('feedback-text')?.value?.trim() || '';
  const user = window.EVApp?.authState?.user;
  if (!rating) return toast('Please select a rating', true);
  if (!user) return toast('Please log in first', true);
  const station = stationName || document.getElementById('sum-sta')?.textContent?.trim() || '';
  await window.EVApp.db.createFeedback({
    user_id: user.id,
    station_id: null,
    rating,
    feedback_message: feedbackText,
    created_at: new Date().toISOString()
  });
  if (typeof closeModal === 'function') closeModal();
  toast('Feedback saved');
}

function wireFunctions() {
  window.sendOtp = handlePasswordLogin;
  window.registerUser = handleSignup;
  window.verifyOtp = async () => toast('Use password login or email magic link', true);
  window.doLogout = handleLogout;
  window.confirmBooking = handleBooking;
  window.submitFeedback = handleFeedback;
  window.initAdmin = async () => loadAdminDashboard();
  window.doLogin = (identifier) => {
    setUserUI(window.EVApp?.authState?.user || { email: identifier });
    showDashboard();
  };

  const oldPickDay = legacy.pickDay;
  if (typeof oldPickDay === 'function') {
    window.pickDay = async function (...args) {
      const res = oldPickDay.apply(this, args);
      setTimeout(() => refreshAvailableSlots().catch(() => {}), 80);
      return res;
    };
  }
  const oldSelSlot = legacy.selSlot;
  if (typeof oldSelSlot === 'function') {
    window.selSlot = function (...args) {
      return oldSelSlot.apply(this, args);
    };
  }
  if (typeof legacy.confirmBooking === 'function') {
    // keep reference for fallback if needed
  }
}

async function boot() {
  ensureAuthFields();
  wireFunctions();

  const auth = window.EVApp.auth;
  await auth.restoreSession();

  window.EVApp.auth.onAuthStateChange(async (_event, session) => {
    window.EVApp.authState.session = session;
    window.EVApp.authState.user = session?.user || null;
    if (session?.user) {
      setUserUI(session.user);
      const dash = document.getElementById('dash');
      const lp = document.getElementById('login-page');
      if (lp) lp.style.display = 'none';
      if (dash) dash.style.display = 'block';
      if (typeof initAll === 'function') initAll();
    }
  });

  const session = window.EVApp.authState.session;
  if (session?.user) {
    setUserUI(session.user);
    showDashboard();
  }

  const adminPage = document.getElementById('page-admin');
  if (adminPage) {
    const observer = new MutationObserver(() => {
      if (adminPage.classList.contains('on')) {
        loadAdminDashboard();
      }
    });
    observer.observe(adminPage, { attributes: true, attributeFilter: ['class'] });
  }
}

document.addEventListener('DOMContentLoaded', boot);
