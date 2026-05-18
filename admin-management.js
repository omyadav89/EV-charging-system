// ═══════════════════════════════════════════════════════════════
// ADMIN PANEL - Complete Management System
// ═══════════════════════════════════════════════════════════════

// Admin State
let adminData = {
  users: [],
  bookings: [],
  stations: [],
  payments: [],
  feedback: [],
  sessions: []
};

let adminFilters = {
  bookingStatus: 'all',
  paymentStatus: 'all',
  userSearch: ''
};

let adminEditingStationId = null;

const BOOKING_LIST_SELECT = encodeURIComponent(
  'id,user_id,station_id,booking_date,booking_time,charger_type,estimated_cost,payment_status,booking_status,created_at,users(name,email),charging_stations(station_name,address)'
);

function normalizeBookingRow(b) {
  if (!b) return b;
  const st = b.charging_stations;
  const u = b.users;
  const cs = Array.isArray(st) ? st[0] : st;
  const usr = Array.isArray(u) ? u[0] : u;
  if (cs) {
    b.station_name = b.station_name || cs.station_name;
    b.address = b.address || cs.address;
  }
  if (usr) {
    b.user_name = b.user_name || usr.name;
    b.user_email = b.user_email || usr.email;
  }
  return b;
}

// ═══════════════════════════════════════════════════════════════
// ADMIN TAB MANAGEMENT
// ═══════════════════════════════════════════════════════════════

function switchAdminTab(tabName, btn) {
  // Hide all tabs
  document.querySelectorAll('.admin-tab').forEach(t => t.classList.remove('on'));
  document.querySelectorAll('.admin-tab-btn').forEach(b => b.classList.remove('on'));
  
  // Show selected tab
  document.getElementById('admin-tab-' + tabName)?.classList.add('on');
  btn.classList.add('on');
  
  // Load data for tab
  if (tabName === 'users') adminLoadUsers();
  else if (tabName === 'bookings') adminLoadBookings();
  else if (tabName === 'stations') adminLoadStations();
  else if (tabName === 'payments') adminLoadPayments();
  else if (tabName === 'sessions') adminLoadSessions();
  else if (tabName === 'feedback') adminLoadFeedback();
}

// ═══════════════════════════════════════════════════════════════
// ADMIN DASHBOARD - LOAD STATS
// ═══════════════════════════════════════════════════════════════

async function adminLoadDashboard() {
  try {
    const token = getAccessToken();
    if (!token) throw new Error('No session');

    const users = await sbTable('users', 'select=*&order=created_at.desc&limit=500', 'GET', null, token);
    const bookingsRaw = await sbTable('bookings', `select=${BOOKING_LIST_SELECT}&order=created_at.desc&limit=500`, 'GET', null, token);
    const bookings = (bookingsRaw || []).map(normalizeBookingRow);
    const stations = await sbTable('charging_stations', 'select=*&order=created_at.desc&limit=500', 'GET', null, token);
    const payments = await sbTable('payments', 'select=*&order=created_at.desc&limit=500', 'GET', null, token);
    const sessions = await sbTable('charging_sessions', 'select=*&session_status=eq.active&limit=200', 'GET', null, token);

    adminData = { users, bookings, stations, payments, sessions };

    const su = document.getElementById('stat-users');
    if (su) su.textContent = users?.length || 0;
    const sb = document.getElementById('stat-bookings');
    if (sb) sb.textContent = bookings?.length || 0;
    const paid = (payments || []).filter((p) => /paid|success|completed/i.test(String(p.payment_status || p.status || '')));
    const sr = document.getElementById('stat-revenue');
    if (sr) sr.textContent = '₹' + (paid.reduce((sum, p) => sum + Number(p.amount || 0), 0) || 0).toFixed(0);
    const ss = document.getElementById('stat-sessions');
    if (ss) ss.textContent = sessions?.length || 0;
    const sst = document.getElementById('stat-stations');
    if (sst) sst.textContent = stations?.length || 0;
    const sp = document.getElementById('stat-pending');
    if (sp) {
      sp.textContent = (bookings || []).filter((b) => (b.booking_status || b.status) === 'pending').length;
    }

    adminLoadActivity();
    drawAdminCharts();
  } catch (e) {
    console.error('Dashboard load error:', e);
    showToast('Failed to load dashboard', true);
  }
}

function adminLoadActivity() {
  const items = [];
  const bookings = adminData.bookings || [];
  const payments = adminData.payments || [];
  bookings.slice(0, 6).forEach((b) => {
    const who = b.user_email || b.user_name || b.user_id || 'User';
    const st = b.station_name || 'Station';
    items.push({
      icon: '📅',
      text: `Booking ${(b.booking_status || b.status || 'pending')} — ${who} @ ${st}`,
      time: b.booking_date ? String(b.booking_date) : (b.created_at || '').slice(0, 10)
    });
  });
  payments.slice(0, 4).forEach((p) => {
    items.push({
      icon: '💳',
      text: `Payment ₹${Number(p.amount || 0)} — ${p.payment_status || p.status || 'pending'}`,
      time: (p.created_at || '').slice(0, 16).replace('T', ' ')
    });
  });
  if (!items.length) {
    items.push({ icon: 'ℹ️', text: 'Abhi koi activity nahi — user se booking try karwayein', time: '' });
  }
  const listEl = document.getElementById('admin-activity-list');
  if (!listEl) return;
  listEl.innerHTML = items
    .map(
      (a) => `
      <div class="admin-activity-item">
        <div class="activity-icon">${a.icon}</div>
        <div class="activity-content">
          <div class="activity-text">${String(a.text).replace(/</g, '&lt;')}</div>
          <div class="activity-time">${a.time}</div>
        </div>
      </div>`
    )
    .join('');
}

// ═══════════════════════════════════════════════════════════════
// USER MANAGEMENT
// ═══════════════════════════════════════════════════════════════

async function adminLoadUsers() {
  try {
    const token = getAccessToken();
    const users = await sbTable('users', 'select=*&limit=100', 'GET', null, token);
    adminData.users = users || [];
    adminRenderUsersTable();
  } catch (e) {
    console.error('Load users error:', e);
  }
}

function adminRenderUsersTable() {
  let filtered = adminData.users;
  const search = document.getElementById('search-users')?.value?.toLowerCase() || '';
  if (search) {
    filtered = filtered.filter(u => 
      u.email?.toLowerCase().includes(search) || 
      u.name?.toLowerCase().includes(search)
    );
  }

  let html = `
    <table class="admin-table">
      <thead>
        <tr>
          <th>Email</th>
          <th>Name</th>
          <th>Role</th>
          <th>Status</th>
          <th>Joined</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
  `;

  filtered.forEach(u => {
    const joined = new Date(u.created_at).toLocaleDateString();
    html += `
      <tr>
        <td>${u.email || '-'}</td>
        <td>${u.name || '-'}</td>
        <td><span style="color:var(--neon-cyan);font-weight:600;">${u.role || 'user'}</span></td>
        <td><span style="color:${u.status === 'active' ? 'var(--neon-cyan)' : '#FF6B7A'};font-weight:600;">${u.status || 'active'}</span></td>
        <td>${joined}</td>
        <td>
          <button class="table-action-btn" onclick="adminEditUser('${u.id}')">Edit</button>
          <button class="table-action-btn ${u.status === 'blocked' ? '' : 'danger'}" onclick="adminToggleUserStatus('${u.id}','${u.status}')">${u.status === 'blocked' ? 'Unblock' : 'Block'}</button>
          <button class="table-action-btn danger" onclick="adminDeleteUser('${u.id}')">Delete</button>
        </td>
      </tr>
    `;
  });

  html += `</tbody></table>`;
  const tableEl = document.getElementById('admin-users-table');
  if (tableEl) tableEl.innerHTML = html;
}

async function adminToggleUserStatus(userId, currentStatus) {
  try {
    const token = getAccessToken();
    const newStatus = currentStatus === 'blocked' ? 'active' : 'blocked';
    await sbTable('users', `id=eq.${userId}`, 'PATCH', { status: newStatus }, token);
    showToast(`User ${newStatus}`);
    adminLoadUsers();
  } catch (e) {
    showToast('Failed to update user', true);
  }
}

async function adminDeleteUser(userId) {
  if (!confirm('Delete this user permanently?')) return;
  try {
    const token = getAccessToken();
    await sbTable('users', `id=eq.${userId}`, 'DELETE', null, token);
    showToast('User deleted');
    adminLoadUsers();
  } catch (e) {
    showToast('Failed to delete user', true);
  }
}

function adminRefreshUsers() {
  adminLoadUsers();
}

function adminEditUser(userId) {
  const user = adminData.users.find(u => u.id === userId);
  if (!user) return showToast('User not found', true);
  openAdminDetailModal(
    '👤 User Details',
    user.email || 'User profile',
    `
      <div class="station-card-info">
        <strong>Name:</strong> ${user.name || '-'}<br>
        <strong>Email:</strong> ${user.email || '-'}<br>
        <strong>Phone:</strong> ${user.phone || '-'}<br>
        <strong>Role:</strong> ${user.role || 'user'}<br>
        <strong>Status:</strong> ${user.status || 'active'}<br>
        <strong>Joined:</strong> ${new Date(user.created_at).toLocaleString()}
      </div>
    `
  );
}

// ═══════════════════════════════════════════════════════════════
// BOOKING MANAGEMENT
// ═══════════════════════════════════════════════════════════════

async function adminLoadBookings() {
  try {
    const token = getAccessToken();
    const rows = await sbTable('bookings', `select=${BOOKING_LIST_SELECT}&order=created_at.desc&limit=200`, 'GET', null, token);
    adminData.bookings = (rows || []).map(normalizeBookingRow);
    adminRenderBookingsTable();
  } catch (e) {
    console.error('Load bookings error:', e);
  }
}

function adminRenderBookingsTable() {
  let filtered = adminData.bookings;
  if (adminFilters.bookingStatus !== 'all') {
    filtered = filtered.filter((b) => (b.booking_status || b.status) === adminFilters.bookingStatus);
  }

  let html = `
    <table class="admin-table">
      <thead>
        <tr>
          <th>User</th>
          <th>Station</th>
          <th>Date</th>
          <th>Time</th>
          <th>Status</th>
          <th>Payment</th>
          <th>Cost</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
  `;

  filtered.forEach((b) => {
    const st = b.station_name || b.station_id || '—';
    const who = b.user_email || b.user_name || (b.user_id ? String(b.user_id).slice(0, 8) + '…' : '—');
    const bs = b.booking_status || b.status || 'pending';
    const ps = b.payment_status || b.payment || 'pending';
    const bookDate = b.booking_date ? String(b.booking_date) : '—';
    html += `
      <tr>
        <td style="font-size:12px;">${who}</td>
        <td style="font-size:12px;">${st}</td>
        <td>${bookDate}</td>
        <td>${b.booking_time || b.time || '—'}</td>
        <td><span style="color:${bs === 'approved' ? 'var(--neon-cyan)' : bs === 'pending' ? '#FFD740' : '#FF6B7A'};font-weight:600;">${bs}</span></td>
        <td>${ps}</td>
        <td>₹${Number(b.estimated_cost || b.amount || 0).toFixed(0)}</td>
        <td>
          ${bs === 'pending' ? `<button class="table-action-btn" onclick="adminUpdateBookingStatus('${b.id}','approved')">Approve</button>` : ''}
          ${bs === 'pending' ? `<button class="table-action-btn danger" onclick="adminUpdateBookingStatus('${b.id}','rejected')">Reject</button>` : ''}
          ${bs === 'approved' ? `<button class="table-action-btn" onclick="adminUpdateBookingStatus('${b.id}','completed')">Complete</button>` : ''}
          <button class="table-action-btn" onclick="adminViewBookingDetails('${b.id}')">Details</button>
        </td>
      </tr>
    `;
  });

  html += `</tbody></table>`;
  const tableEl = document.getElementById('admin-bookings-table');
  if (tableEl) tableEl.innerHTML = html;
}

function adminFilterBookings(status, btn) {
  adminFilters.bookingStatus = status;
  document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('on'));
  btn.classList.add('on');
  adminRenderBookingsTable();
}

function adminViewBookingDetails(bookingId) {
  const booking = adminData.bookings.find((b) => b.id === bookingId);
  if (!booking) return showToast('Booking not found', true);
  openAdminDetailModal(
    '📅 Booking Details',
    booking.id,
    `
      <div class="station-card-info">
        <strong>Booking ID:</strong> ${booking.id}<br>
        <strong>User:</strong> ${booking.user_email || booking.user_name || booking.user_id || '-'}<br>
        <strong>Station:</strong> ${booking.station_name || booking.station_id || '-'}<br>
        <strong>Date:</strong> ${booking.booking_date || '-'}<br>
        <strong>Time:</strong> ${booking.booking_time || '-'}<br>
        <strong>Booking status:</strong> ${booking.booking_status || booking.status || '-'}<br>
        <strong>Payment status:</strong> ${booking.payment_status || '-'}<br>
        <strong>Estimated cost:</strong> ₹${Number(booking.estimated_cost || 0).toFixed(0)}
      </div>
    `
  );
}

async function adminUpdateBookingStatus(bookingId, newStatus) {
  try {
    const token = getAccessToken();
    await sbTable('bookings', `id=eq.${bookingId}`, 'PATCH', { booking_status: newStatus }, token);
    showToast(`Booking ${newStatus}`);
    adminLoadBookings();
    adminLoadDashboard();
  } catch (e) {
    showToast('Failed to update booking', true);
  }
}

// ═══════════════════════════════════════════════════════════════
// STATION MANAGEMENT
// ═══════════════════════════════════════════════════════════════

async function adminLoadStations() {
  try {
    const token = getAccessToken();
    const stations = await sbTable('charging_stations', 'select=*&limit=100', 'GET', null, token);
    adminData.stations = stations || [];
    adminRenderStationsGrid();
  } catch (e) {
    console.error('Load stations error:', e);
  }
}

function adminRenderStationsGrid() {
  let html = '';
  adminData.stations.forEach(s => {
    const nm = s.station_name || s.name || 'Station';
    const statusClass = s.status === 'active' ? 'status-active' : s.status === 'inactive' ? 'status-inactive' : 'status-maintenance';
    html += `
      <div class="admin-station-card">
        <div class="station-card-header">
          <div class="station-card-name">⚡ ${nm}</div>
          <div class="station-card-status ${statusClass}">${s.status || 'active'}</div>
        </div>
        <div class="station-card-info">
          <strong>📍 Address:</strong> ${s.address || ''}<br>
          <strong>🔌 Type:</strong> ${s.charger_type || '—'}<br>
          <strong>📊 Slots:</strong> ${s.available_slots}/${s.total_slots}<br>
          <strong>💰 Price:</strong> ₹${s.price_per_unit}/unit
        </div>
        <div class="station-card-actions">
          <button onclick="adminEditStation('${s.id}')">Edit</button>
          <button onclick="adminToggleStationStatus('${s.id}','${s.status || 'active'}')">Toggle</button>
          <button onclick="adminDeleteStation('${s.id}')">Delete</button>
        </div>
      </div>
    `;
  });

  const gridEl = document.getElementById('admin-stations-grid');
  if (gridEl) gridEl.innerHTML = html;
}

function adminEditStation(stationId) {
  const s = adminData.stations.find(st => st.id === stationId);
  if (!s) return showToast('Station not found', true);
  adminEditingStationId = stationId;
  document.getElementById('station-name').value = s.station_name || s.name || '';
  document.getElementById('station-address').value = s.address || '';
  document.getElementById('station-lat').value = s.latitude ?? '';
  document.getElementById('station-lng').value = s.longitude ?? '';
  document.getElementById('station-charger').value = s.charger_type || 'DC Fast';
  document.getElementById('station-slots').value = s.available_slots ?? s.total_slots ?? 4;
  document.getElementById('station-price').value = s.price_per_unit ?? 10;
  document.getElementById('admin-station-modal').classList.add('op');
}

function openStationModal() {
  // Clear form
  adminEditingStationId = null;
  document.getElementById('station-name').value = '';
  document.getElementById('station-address').value = '';
  document.getElementById('station-lat').value = '';
  document.getElementById('station-lng').value = '';
  document.getElementById('station-charger').value = 'DC Fast';
  document.getElementById('station-slots').value = '4';
  document.getElementById('station-price').value = '10';
  
  document.getElementById('admin-station-modal').classList.add('op');
}

function closeAdminStationModal(e) {
  if (e && e.target.id !== 'admin-station-modal') return;
  document.getElementById('admin-station-modal').classList.remove('op');
}

async function adminSaveStation() {
  const name = document.getElementById('station-name').value.trim();
  const address = document.getElementById('station-address').value.trim();
  const lat = parseFloat(document.getElementById('station-lat').value);
  const lng = parseFloat(document.getElementById('station-lng').value);
  const charger = document.getElementById('station-charger').value;
  const slots = parseInt(document.getElementById('station-slots').value);
  const price = parseFloat(document.getElementById('station-price').value);

  if (!name || !address || !lat || !lng) {
    showToast('Fill all required fields', true);
    return;
  }

  try {
    const token = getAccessToken();
    const station_name = name;
    const total_slots = slots;
    const available_slots = slots;
    const payload = {
      station_name,
      address,
      latitude: lat,
      longitude: lng,
      charger_type: charger,
      total_slots,
      available_slots,
      price_per_unit: price,
      status: 'active'
    };

    if (adminEditingStationId) {
      await sbTable('charging_stations', `id=eq.${adminEditingStationId}`, 'PATCH', payload, token);
      showToast('✅ Station updated successfully');
    } else {
      await sbTable('charging_stations', '', 'POST', payload, token);
      showToast('✅ Station added successfully');
    }
    closeAdminStationModal();
    adminLoadStations();
  } catch (e) {
    showToast('Failed to save station', true);
  }
}

async function adminToggleStationStatus(stationId, currentStatus) {
  const newStatus = currentStatus === 'active' ? 'inactive' : 'active';
  try {
    const token = getAccessToken();
    await sbTable('charging_stations', `id=eq.${stationId}`, 'PATCH', { status: newStatus }, token);
    showToast(`Station ${newStatus}`);
    adminLoadStations();
  } catch (e) {
    showToast('Failed to update station', true);
  }
}

async function adminDeleteStation(stationId) {
  if (!confirm('Delete this station?')) return;
  try {
    const token = getAccessToken();
    await sbTable('charging_stations', `id=eq.${stationId}`, 'DELETE', null, token);
    showToast('Station deleted');
    adminLoadStations();
  } catch (e) {
    showToast('Failed to delete station', true);
  }
}

// ═══════════════════════════════════════════════════════════════
// LIVE CHARGING SESSIONS
// ═══════════════════════════════════════════════════════════════

async function adminLoadSessions() {
  try {
    const token = getAccessToken();
    const sessions = await sbTable('charging_sessions', 'select=*&order=start_time.desc&limit=100', 'GET', null, token);
    adminData.sessions = sessions || [];
    adminRenderSessionsGrid();
  } catch (e) {
    console.error('Load sessions error:', e);
    showToast('Failed to load sessions', true);
  }
}

function adminRenderSessionsGrid() {
  const el = document.getElementById('admin-sessions-grid');
  if (!el) return;
  const active = (adminData.sessions || []).filter((s) => (s.session_status || s.status) === 'active');
  if (!active.length) {
    el.innerHTML = '<div style="padding:18px;color:var(--tt);">No active charging sessions.</div>';
    return;
  }
  el.innerHTML = active
    .map((s, i) => {
      const progress = Math.min(100, Math.max(5, Number(s.progress || s.pct || 65)));
      const st = s.session_status || s.status || 'active';
      return `
      <div class="admin-station-card">
        <div class="station-card-header">
          <div class="station-card-name">⚡ Session #${String(s.id || i + 1).slice(0, 8)}</div>
          <div class="station-card-status status-active">${st}</div>
        </div>
        <div class="station-card-info">
          <strong>User:</strong> ${s.user_id || '-'}<br>
          <strong>Station:</strong> ${s.station_id || '-'}<br>
          <strong>Units:</strong> ${s.units_consumed || 0} kWh<br>
          <strong>Started:</strong> ${s.start_time ? new Date(s.start_time).toLocaleString() : '-'}
        </div>
        <div style="margin-top:10px;">
          <div style="height:8px;background:rgba(255,255,255,.06);border-radius:999px;overflow:hidden;border:1px solid rgba(0,217,255,.12);">
            <div style="height:100%;width:${progress}%;background:linear-gradient(90deg,var(--neon-cyan),var(--accent-blue-light));"></div>
          </div>
          <div style="font-size:11px;color:var(--tt);margin-top:6px;">Progress: ${progress}%</div>
        </div>
      </div>
    `;
    })
    .join('');
}

// ═══════════════════════════════════════════════════════════════
// FEEDBACK MANAGEMENT
// ═══════════════════════════════════════════════════════════════

async function adminLoadFeedback() {
  try {
    const token = getAccessToken();
    const feedback = await sbTable('feedback', 'select=*&limit=100', 'GET', null, token);
    adminData.feedback = feedback || [];
    adminRenderFeedbackTable();
  } catch (e) {
    console.error('Load feedback error:', e);
    showToast('Failed to load feedback', true);
  }
}

function adminRenderFeedbackTable() {
  const el = document.getElementById('admin-feedback-table');
  if (!el) return;
  let html = `
    <table class="admin-table">
      <thead>
        <tr>
          <th>User</th>
          <th>Rating</th>
          <th>Comment</th>
          <th>Status</th>
          <th>Date</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
  `;
  adminData.feedback.forEach(f => {
    const msg = f.feedback_message != null ? f.feedback_message : f.comment;
    html += `
      <tr>
        <td>${f.user_id || '-'}</td>
        <td>${'⭐'.repeat(Number(f.rating || 0))}</td>
        <td style="max-width:320px;white-space:normal;">${(msg || '-').replace(/</g,'&lt;')}</td>
        <td><span style="color:var(--neon-cyan);font-weight:600;">${f.status || '—'}</span></td>
        <td>${f.created_at ? new Date(f.created_at).toLocaleDateString() : '-'}</td>
        <td><button class="table-action-btn danger" onclick="adminDeleteFeedback('${f.id}')">Delete</button></td>
      </tr>
    `;
  });
  html += `</tbody></table>`;
  el.innerHTML = html;
}

async function adminDeleteFeedback(feedbackId) {
  if (!confirm('Delete this feedback?')) return;
  try {
    const token = getAccessToken();
    await sbTable('feedback', `id=eq.${feedbackId}`, 'DELETE', null, token);
    showToast('Feedback deleted');
    adminLoadFeedback();
  } catch (e) {
    showToast('Failed to delete feedback', true);
  }
}

// ═══════════════════════════════════════════════════════════════
// DETAIL MODAL
// ═══════════════════════════════════════════════════════════════

function openAdminDetailModal(title, sub, body) {
  const modal = document.getElementById('admin-detail-modal');
  if (!modal) return;
  document.getElementById('admin-detail-title').textContent = title || 'Details';
  document.getElementById('admin-detail-sub').textContent = sub || '';
  document.getElementById('admin-detail-body').innerHTML = body || '';
  modal.classList.add('op');
}

function closeAdminDetailModal(e) {
  if (e && e.target.id !== 'admin-detail-modal') return;
  document.getElementById('admin-detail-modal')?.classList.remove('op');
}

// ═══════════════════════════════════════════════════════════════
// BOOKINGS / STATION CHARTS (OPTIONAL VISUALS)
// ═══════════════════════════════════════════════════════════════

function drawAdminCharts() {
  const canvas = document.getElementById('admin-chart-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width, h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(255,255,255,.04)';
  ctx.fillRect(0, 0, w, h);
  const data = [35, 55, 42, 68, 50, 78, 60];
  const barW = (w - 40) / data.length - 8;
  data.forEach((v, i) => {
    const x = 20 + i * (barW + 8);
    const barH = (h - 40) * (v / 100);
    ctx.fillStyle = 'rgba(0,217,255,.8)';
    ctx.fillRect(x, h - 20 - barH, barW, barH);
  });
}

// ═══════════════════════════════════════════════════════════════
// PAYMENT MANAGEMENT
// ═══════════════════════════════════════════════════════════════

async function adminLoadPayments() {
  try {
    const token = getAccessToken();
    const payments = await sbTable('payments', 'select=*&limit=100', 'GET', null, token);
    adminData.payments = payments || [];
    adminRenderPaymentsTable();
  } catch (e) {
    console.error('Load payments error:', e);
  }
}

function adminRenderPaymentsTable() {
  let filtered = adminData.payments;
  if (adminFilters.paymentStatus !== 'all') {
    filtered = filtered.filter((p) => {
      const pst = String(p.payment_status || p.status || '').toLowerCase();
      if (adminFilters.paymentStatus === 'paid') return /paid|success|completed/.test(pst);
      if (adminFilters.paymentStatus === 'pending') return pst === 'pending';
      if (adminFilters.paymentStatus === 'failed') return pst === 'failed';
      return true;
    });
  }

  let html = `
    <table class="admin-table">
      <thead>
        <tr>
          <th>Payment ID</th>
          <th>Amount</th>
          <th>Status</th>
          <th>Method</th>
          <th>Date</th>
        </tr>
      </thead>
      <tbody>
  `;

  filtered.forEach(p => {
    const pst = p.payment_status || p.status || 'pending';
    const date = new Date(p.created_at).toLocaleDateString();
    html += `
      <tr>
        <td>${p.id?.substring(0, 8)}...</td>
        <td>₹${p.amount}</td>
        <td><span style="color:${/paid|success|completed/i.test(pst) ? 'var(--neon-cyan)' : pst === 'pending' ? '#FFD740' : '#FF6B7A'};font-weight:600;">${pst}</span></td>
        <td>${p.payment_method || '-'}</td>
        <td>${date}</td>
      </tr>
    `;
  });

  html += `</tbody></table>`;
  const tableEl = document.getElementById('admin-payments-table');
  if (tableEl) tableEl.innerHTML = html;
}

function adminFilterPayments(status, btn) {
  adminFilters.paymentStatus = status;
  document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('on'));
  btn.classList.add('on');
  adminRenderPaymentsTable();
}

// ═══════════════════════════════════════════════════════════════
// ADMIN INIT
// ═══════════════════════════════════════════════════════════════

async function initAdmin() {
  if (typeof currentUserRole !== 'undefined' && currentUserRole !== 'admin') return;
  if (typeof getUsableSession === 'function') await getUsableSession();
  if (typeof getAccessToken === 'function' && !getAccessToken()) {
    showToast('Session expired. Login again.', true);
    return;
  }
  try {
    await adminLoadDashboard();
  } catch (e) {
    console.error('initAdmin', e);
  }
  const searchEl = document.getElementById('search-users');
  if (searchEl && !searchEl._evBound) {
    searchEl._evBound = true;
    searchEl.addEventListener('input', () => {
      adminRenderUsersTable();
    });
  }
  if (document.getElementById('admin-tab-sessions')) await adminLoadSessions();
  if (document.getElementById('admin-tab-feedback')) await adminLoadFeedback();
}
