// dashboard.js — User dashboard features: map, stations, bookings, wallet

async function initUserDashboard(){
  try{
    // load map
    if (typeof L !== 'undefined') initUserMap();
    // load stations
    const stations = await DB.fetchAvailableStations();
    renderStationsList(stations || []);
    // load bookings
    const user = auth.getCurrentUser();
    if (user) loadMyBookings(user.id);
    // realtime updates
    Realtime.subscribePoll('bookings', (data)=>{ console.debug('bookings poll',data); if(user) loadMyBookings(user.id); }, 7000);
  }catch(e){console.error('initUserDashboard',e);}
}

function initUserMap(){
  try{
    const el = document.getElementById('home-map') || document.getElementById('find-map');
    if (!el) return;
    const map = L.map(el).setView([23.2599,77.4126], 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom:19}).addTo(map);
    window.userMap = map;
    // show nearby stations
    DB.fetchAvailableStations().then(stations=>{
      stations.forEach(s=>{
        try{ const m = L.marker([s.lat||s.latitude||23.26, s.lng||s.longitude||77.41]).addTo(map); m.bindPopup(`<strong>${s.name}</strong><div>${s.address||''}</div><div>Price: ₹${s.price_per_unit||0}</div><div><button onclick="openBookingFromMarker('${s.id}')">Book slot</button></div>`); }catch(e){}
      });
    });
  }catch(e){console.warn('initUserMap',e);}
}

function renderStationsList(list){
  // simple rendering into a container if exists
  const c = document.getElementById('admin-stations-grid') || document.getElementById('stations-list');
  if (!c) return;
  c.innerHTML = '';
  list.forEach(s=>{
    const div = document.createElement('div'); div.className='admin-station-card';
    div.innerHTML = `<div class="station-card-header"><div><div class="station-card-name">${s.name}</div><div class="station-card-info">${s.address||''}</div></div><div><div class="station-card-status ${s.available_slots>0?'status-active':'status-inactive'}">${s.available_slots>0?'Available':'Full'}</div></div></div><div class="station-card-info">Price ₹${s.price_per_unit||0} · ${s.total_slots||0} slots</div><div class="station-card-actions"><button onclick="openBookingModal('${s.id}')" class="btn-admin-primary">Book</button><button onclick="viewStationDetails('${s.id}')" class="btn-admin-action">Details</button></div>`;
    c.appendChild(div);
  });
}

async function loadMyBookings(user_id){
  try{
    const b = await DB.fetchBookingsForUser(user_id);
    const g = document.getElementById('bkg-grid') || document.getElementById('bookings-list');
    if(!g) return;
    g.innerHTML = '';
    (b||[]).forEach(it=>{
      const el = document.createElement('div'); el.className='card bcard';
      el.innerHTML = `<div class="bpimg">⚡</div><div style="flex:1"><div style="display:flex;justify-content:space-between"><div class="bpn">${it.station_name||'Station'}</div><span class="badge ${it.status==='confirmed'?'con':''}">${it.status||'pending'}</span></div><div class="bpt">📅 ${it.date||''}</div><div class="bpt">🕙 ${it.time||''}</div><div style="margin-top:8px;"><button class="btn-det" onclick="viewBooking('${it.id}')">Details</button> <button class="btn-nav" onclick="cancelBooking('${it.id}')">Cancel</button></div></div>`;
      g.appendChild(el);
    });
  }catch(e){console.error('loadMyBookings',e);}
}

function openBookingFromMarker(stationId){
  // navigate to booking page and prefill station
  goPage('book', null);
  // set selected station id
  window._selectedStation = stationId;
  // update UI if present
  const nameEl = document.getElementById('sum-sta'); if(nameEl) nameEl.textContent = 'Selected Station';
}

// expose
window.UserDashboard = { initUserDashboard, initUserMap, renderStationsList, loadMyBookings };
