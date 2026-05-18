(function () {
  const API_BASE =
    window.EV_ASSIST_API_BASE ||
    (typeof window !== "undefined" &&
    window.location &&
    String(window.location.port || "") === "5001"
      ? `${window.location.origin}/api`
      : "http://127.0.0.1:5001/api");
  const SOCKET_ORIGIN = API_BASE.replace(/\/api\/?$/i, "");
  const TOKEN_KEY = "ev_jwt_token";
  const ROLE_KEY = "ev_user_role";
  const GUEST_BOOKINGS_KEY = "EV_ASSIST_GUEST_BOOKINGS";
  const oldGoPage = window.goPage;
  const oldUserLogin = window.doUserLogin;
  const oldAdminLogin = window.adminLogin;
  const oldUserSignup = window.registerUser;
  const oldAdminSignup = window.adminRegisterUser;
  const oldLogout = window.doLogout;

  let mechanicMap;
  let trackerMap;
  let userLocationMarker;
  let trackerMarker;
  let trackerTimer;
  let currentCoords = { lat: 28.6139, lng: 77.209 };
  let activeBooking = null;
  let socket;
  let mechanicSearchDebounce;

  const CAT_LABEL = {
    ev_mechanic: "EV Mechanic",
    car_repair: "Car Repair",
    battery_repair: "Battery Repair",
    tire_puncture: "Tyre / Puncture",
    general: "General"
  };

  function escapeHtml(s) {
    if (s == null || s === undefined) return "";
    const d = document.createElement("div");
    d.textContent = String(s);
    return d.innerHTML;
  }

  function getToken() {
    return localStorage.getItem(TOKEN_KEY) || "";
  }

  function getRole() {
    return localStorage.getItem(ROLE_KEY) || "user";
  }

  function setSession(token, role) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(ROLE_KEY, role || "user");
  }

  function persistGuestBooking(row) {
    if (getToken()) return;
    try {
      const arr = JSON.parse(localStorage.getItem(GUEST_BOOKINGS_KEY) || "[]");
      arr.unshift({
        ...row,
        createdAt: row.createdAt || new Date().toISOString(),
        _guest: true
      });
      localStorage.setItem(GUEST_BOOKINGS_KEY, JSON.stringify(arr.slice(0, 40)));
    } catch (_) {}
  }

  async function api(path, options = {}) {
    const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.message || "Request failed");
      if (data.code) err.code = data.code;
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function mongoSetupHelpHtml(title) {
    return `<div class="assist-item assist-mongo-help"><div class="assist-meta"><strong>${escapeHtml(title)}</strong><br>
MongoDB connect hone ke baad yahan asli list aayegi.<br><br>
<strong>1)</strong> Local Mongo: install + service start, phir <code>backend/.env</code> me<br>
<code>MONGO_URI=mongodb://127.0.0.1:27017</code><br><br>
<strong>2)</strong> Atlas (free): <a href="https://www.mongodb.com/cloud/atlas" target="_blank" rel="noreferrer">mongodb.com/cloud/atlas</a> → cluster → Connect → string copy → <code>MONGO_URI=...</code> in <code>backend/.env</code><br><br>
<strong>3)</strong> CMD: <code>cd backend</code> → <code>npm run seed</code> (ek baar)<br><br>
<strong>4)</strong> Server dubara chalao (<code>WEB_CHALAO.cmd</code>). Yahan <strong>Refresh</strong> / tab dubara kholo.<br><br>
<small>Health: <a href="/api/health" target="_blank" rel="noreferrer">/api/health</a> — <code>"db":true</code> hona chahiye.</small></div></div>`;
  }

  function notify(msg, isError) {
    if (typeof window.showToast === "function") window.showToast(msg, !!isError);
    const panel = document.getElementById("notif-pan");
    if (!panel) return;
    const item = document.createElement("div");
    item.className = "ni";
    item.innerHTML = `<div class="nd"></div><div><div class="nt">${escapeHtml(msg)}</div><div class="ntm">just now</div></div>`;
    panel.prepend(item);
  }

  function withSkeleton(containerId, count = 3) {
    const el = document.getElementById(containerId);
    if (!el) return;
    el.innerHTML = new Array(count).fill('<div class="skeleton"></div>').join("");
  }

  async function nominatimGeocode(query) {
    const q = String(query || "").trim();
    if (q.length < 2) throw new Error("Location thodi detail me likho");
    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&limit=1`;
    const res = await fetch(url, { headers: { Accept: "application/json", "Accept-Language": "en" } });
    const arr = await res.json();
    if (!arr || !arr[0]) throw new Error("Location nahi mili — doosra naam try karo");
    return {
      lat: parseFloat(arr[0].lat),
      lng: parseFloat(arr[0].lon),
      label: arr[0].display_name
    };
  }

  async function geocodeLocation(query) {
    const q = String(query || "").trim();
    if (q.length < 2) throw new Error("Location thodi detail me likho");
    try {
      return await api(`/geocode?query=${encodeURIComponent(q)}`);
    } catch {
      return nominatimGeocode(q);
    }
  }

  let mechanicMarkerById = new Map();

  function destroyMechanicMap() {
    mechanicMarkerById.clear();
    userLocationMarker = null;
    if (mechanicMap) {
      try {
        mechanicMap.remove();
      } catch (_) {}
      mechanicMap = null;
    }
  }

  window.focusMechanicOnMap = function focusMechanicOnMap(mechId) {
    const mk = mechanicMarkerById.get(String(mechId));
    if (!mk || !mechanicMap) {
      notify("Map load ho raha hai — Refresh dabayein", true);
      return;
    }
    const ll = mk.getLatLng();
    mechanicMap.setView(ll, 15);
    mk.openPopup();
  };

  window.geocodeMechanicLocation = async function geocodeMechanicLocation() {
    const inp = document.getElementById("mechanic-search-location");
    const status = document.getElementById("mechanic-loc-status");
    try {
      notify("Location dhoondh rahe hain…");
      const r = await geocodeLocation(inp?.value);
      currentCoords = { lat: r.lat, lng: r.lng };
      if (inp && !inp.value.trim()) inp.value = r.label.split(",").slice(0, 2).join(",");
      if (status) status.textContent = "Set: " + r.label;
      await window.loadNearbyMechanics(true);
      notify("Location update ho gayi");
    } catch (e) {
      notify(e.message || "Geocode fail", true);
    }
  };

  window.locateOnlyThenRefresh = async function locateOnlyThenRefresh() {
    await locate();
    const status = document.getElementById("mechanic-loc-status");
    if (status) status.textContent = `GPS: ${currentCoords.lat.toFixed(4)}, ${currentCoords.lng.toFixed(4)}`;
    await window.loadNearbyMechanics(true);
  };

  window.geocodeChargerLocation = async function geocodeChargerLocation() {
    const inp = document.getElementById("charger-search-location");
    try {
      notify("Location set ho rahi hai…");
      const r = await geocodeLocation(inp?.value);
      currentCoords = { lat: r.lat, lng: r.lng };
      const loc = document.getElementById("assist-location");
      if (loc && !loc.value.trim()) loc.value = r.label.split(",").slice(0, 2).join(",");
      await window.loadNearbyProviders(true);
      notify("Location OK — providers reload ho gaye");
    } catch (e) {
      notify(e.message || "Geocode fail", true);
    }
  };

  window.locateOnlyThenProviders = async function locateOnlyThenProviders() {
    await locate();
    await window.loadNearbyProviders(true);
  };

  function initSocket() {
    if (!window.io) return;
    if (socket) return;
    socket = window.io(SOCKET_ORIGIN, { auth: { token: getToken() } });
    socket.on("connect", () => notify("Live assistance connected"));
    socket.on("booking.confirmed", (payload) => notify(`Booking confirmed: ${payload.bookingId}`));
    socket.on("mechanic.accepted", () => notify("Mechanic accepted request"));
    socket.on("charger.dispatched", () => notify("Charger dispatched and on the way"));
    socket.on("emergency.alert", () => notify("Emergency alert escalated"));
    socket.on("booking.status", (payload) => {
      const statusEl = document.getElementById("booking-live-status");
      if (statusEl) statusEl.textContent = `Live status: ${payload.status}`;
    });
    socket.on("admin.data.updated", () => {
      if (document.getElementById("page-admin")?.classList.contains("on")) {
        loadAdminAnalytics();
        loadAdminUnifiedData();
      }
    });
  }

  function initMechanicMap() {
    if (!window.L) {
      notify("Map library load nahi hui — page refresh karein", true);
      return;
    }
    const el = document.getElementById("mechanic-map");
    if (!el) return;
    if (mechanicMap) return;
    mechanicMap = window.L.map("mechanic-map", { scrollWheelZoom: true }).setView([currentCoords.lat, currentCoords.lng], 12);
    window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19
    }).addTo(mechanicMap);
  }

  function layoutMechanicMap() {
    if (!mechanicMap) return;
    requestAnimationFrame(() => {
      try {
        mechanicMap.invalidateSize();
      } catch (_) {}
      setTimeout(() => {
        try {
          mechanicMap.invalidateSize();
        } catch (_) {}
      }, 200);
      setTimeout(() => {
        try {
          mechanicMap.invalidateSize();
        } catch (_) {}
      }, 600);
    });
  }

  function initTrackerMap() {
    if (!window.L || trackerMap) return;
    trackerMap = window.L.map("delivery-tracker-map").setView([currentCoords.lat, currentCoords.lng], 12);
    window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors"
    }).addTo(trackerMap);
    trackerMarker = window.L.marker([currentCoords.lat, currentCoords.lng]).addTo(trackerMap);
  }

  function trackSimulation(destination) {
    if (!trackerMap || !trackerMarker) return;
    if (trackerTimer) clearInterval(trackerTimer);
    let step = 0;
    const maxSteps = 18;
    trackerTimer = setInterval(() => {
      step += 1;
      const lat = currentCoords.lat + ((destination.lat - currentCoords.lat) * step) / maxSteps;
      const lng = currentCoords.lng + ((destination.lng - currentCoords.lng) * step) / maxSteps;
      trackerMarker.setLatLng([lat, lng]);
      trackerMap.panTo([lat, lng]);
      const eta = Math.max(1, maxSteps - step);
      const statusEl = document.getElementById("booking-live-status");
      if (statusEl) statusEl.textContent = `Charger delivery live tracking active | ETA ~${eta} min`;
      if (step >= maxSteps) clearInterval(trackerTimer);
    }, 2500);
  }

  function renderAssistItem(item, type) {
    if (type === "mechanic") {
      const cat = CAT_LABEL[item.category] || item.category || "Shop";
      const dist =
        item.distanceKm != null ? `<br>Distance: ~${escapeHtml(item.distanceKm)} km` : "";
      const sid = String(item._id || "");
      const plat = item.location?.coordinates?.[1];
      const plng = item.location?.coordinates?.[0];
      return `
        <div class="assist-item assist-item-mech" data-mech-id="${escapeHtml(sid)}" data-mech-lat="${plat}" data-mech-lng="${plng}">
          <h4>${escapeHtml(item.shopName)}</h4>
          <div class="assist-meta">
            ${escapeHtml(cat)} · Owner: ${escapeHtml(item.ownerName)}<br>
            ${escapeHtml(item.address)}${dist}<br>
            Rating: ${escapeHtml(item.avgRating)} (${escapeHtml(item.reviewCount)}) | ${item.openNow ? "Open" : "Closed"}<br>
            Services: ${escapeHtml((item.services || []).join(", "))}
          </div>
          <div class="assist-actions">
            <button type="button" class="btn-det" onclick="event.stopPropagation();focusMechanicOnMap('${sid}')">Map par dikhao</button>
            <a class="btn-det" href="tel:${escapeHtml(String(item.phone || "").replace(/\s/g, ""))}">Call</a>
            <a class="btn-det" target="_blank" rel="noreferrer" href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(item.address || "")}">Directions</a>
            <button type="button" class="btn-bk go" data-req-mech="${sid}">Request Help</button>
          </div>
        </div>`;
    }
    const dist =
      item.distanceKm != null ? `<br>~${escapeHtml(item.distanceKm)} km away` : "";
    const pid = String(item._id || "");
    const plat = item.location?.coordinates?.[1];
    const plng = item.location?.coordinates?.[0];
    return `
      <div class="assist-item">
        <h4>${escapeHtml(item.providerName)}</h4>
        <div class="assist-meta">
          Type: ${escapeHtml(item.chargerType)} | Fast: ${item.fastCharging ? "Yes" : "No"}<br>
          Price/hr: Rs ${escapeHtml(item.pricePerHour)} | Delivery: ~${escapeHtml(item.deliveryTimeMins)} mins<br>
          Qty: ${escapeHtml(item.availableQty)} | Rating: ${escapeHtml(item.avgRating)}${dist}
        </div>
        <div class="assist-actions">
          <button type="button" class="btn-bk go" data-req-charger="${pid}" data-lat="${plat}" data-lng="${plng}">Request Charger</button>
        </div>
      </div>`;
  }

  async function locate() {
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (p) => {
          currentCoords = { lat: p.coords.latitude, lng: p.coords.longitude };
          resolve(currentCoords);
        },
        () => resolve(currentCoords),
        { enableHighAccuracy: true, timeout: 8000 }
      );
    });
  }

  window.loadNearbyMechanics = async function loadNearbyMechanics(recenter) {
    withSkeleton("mechanic-list", 4);
    destroyMechanicMap();
    await locate();
    const sort = document.getElementById("mechanic-sort")?.value || "nearest";
    const openNow = !!document.getElementById("mechanic-open-now")?.checked;
    const category = document.getElementById("mechanic-category")?.value || "all";
    const q = document.getElementById("mechanic-search-q")?.value || "";
    const radiusKm = document.getElementById("mechanic-radius")?.value || "25";

    const params = new URLSearchParams({
      lat: String(currentCoords.lat),
      lng: String(currentCoords.lng),
      sort,
      openNow: String(openNow),
      radiusKm,
      category
    });
    if (q.trim()) params.set("q", q.trim());

    const list = document.getElementById("mechanic-list");
    try {
      const data = await api(`/mechanics/nearby?${params.toString()}`);
      if (list) {
        list.innerHTML =
          data.length === 0
            ? '<div class="assist-item"><div class="assist-meta">Koi mechanic is radius/filter me nahi mila — radius badhao, category "Sab" karo, ya location change karo.</div></div>'
            : data.map((m) => renderAssistItem(m, "mechanic")).join("");
      }

      initMechanicMap();
      layoutMechanicMap();

      if (mechanicMap && window.L && data.length > 0) {
        mechanicMarkerById.clear();
        data.forEach((m) => {
          const lat = m.location.coordinates[1];
          const lng = m.location.coordinates[0];
          const mk = window.L.marker([lat, lng])
            .addTo(mechanicMap)
            .bindPopup(`<strong>${escapeHtml(m.shopName)}</strong><br>${escapeHtml(m.address)}`);
          mechanicMarkerById.set(String(m._id), mk);
        });

        userLocationMarker = window.L.circleMarker([currentCoords.lat, currentCoords.lng], {
          radius: 10,
          color: "#00D9FF",
          fillColor: "#00D9FF",
          fillOpacity: 0.45
        }).addTo(mechanicMap);
        userLocationMarker.bindPopup("Aap yahan ho");

        const bounds = window.L.latLngBounds([[currentCoords.lat, currentCoords.lng]]);
        data.forEach((m) => bounds.extend([m.location.coordinates[1], m.location.coordinates[0]]));
        mechanicMap.fitBounds(bounds, { padding: [36, 36], maxZoom: 14 });
      } else if (mechanicMap && window.L) {
        userLocationMarker = window.L.circleMarker([currentCoords.lat, currentCoords.lng], {
          radius: 10,
          color: "#00D9FF",
          fillColor: "#00D9FF",
          fillOpacity: 0.45
        }).addTo(mechanicMap);
        if (recenter) mechanicMap.setView([currentCoords.lat, currentCoords.lng], 11);
      }

      layoutMechanicMap();
    } catch (err) {
      if (list) {
        if (err.code === "MONGO_OFFLINE" || err.status === 503) {
          list.innerHTML = mongoSetupHelpHtml("Nearby mechanics — database offline");
        } else {
          list.innerHTML = `<div class="assist-item"><div class="assist-meta"><strong>Load nahi hua.</strong><br>${escapeHtml(err.message || "Error")}<br><small>Server <code>WEB_CHALAO.cmd</code> (port 5001) — URL <code>http://127.0.0.1:5001/</code></small></div></div>`;
        }
      }
      notify(err.code === "MONGO_OFFLINE" ? "MongoDB connect karo — niche steps dekho" : err.message || "Mechanics API fail", true);
      initMechanicMap();
      layoutMechanicMap();
      if (mechanicMap && window.L) {
        userLocationMarker = window.L.circleMarker([currentCoords.lat, currentCoords.lng], {
          radius: 10,
          color: "#00D9FF",
          fillColor: "#00D9FF",
          fillOpacity: 0.45
        }).addTo(mechanicMap);
        mechanicMap.setView([currentCoords.lat, currentCoords.lng], 11);
      }
    }
  };

  window.loadNearbyProviders = async function loadNearbyProviders() {
    withSkeleton("provider-list", 4);
    await locate();
    const q = document.getElementById("provider-search-q")?.value || "";
    const chargerType = document.getElementById("provider-filter-type")?.value || "all";
    const fastOnly = !!document.getElementById("provider-fast-only")?.checked;
    const radiusKm = document.getElementById("charger-radius")?.value || "40";

    const params = new URLSearchParams({
      lat: String(currentCoords.lat),
      lng: String(currentCoords.lng),
      radiusKm,
      fastOnly: String(fastOnly),
      chargerType
    });
    if (q.trim()) params.set("q", q.trim());

    try {
      const data = await api(`/chargers/providers/nearby?${params.toString()}`);
      const list = document.getElementById("provider-list");
      if (list) {
        list.innerHTML =
          data.length === 0
            ? '<div class="assist-item"><div class="assist-meta">Koi provider nahi mila — radius badhao ya filter change karo.</div></div>'
            : data.map((p) => renderAssistItem(p, "provider")).join("");
      }
      initTrackerMap();
      setTimeout(() => {
        try {
          trackerMap?.invalidateSize();
        } catch (_) {}
      }, 350);
    } catch (err) {
      const list = document.getElementById("provider-list");
      if (list) {
        if (err.code === "MONGO_OFFLINE" || err.status === 503) {
          list.innerHTML = mongoSetupHelpHtml("Emergency chargers — database offline");
        } else {
          list.innerHTML = `<div class="assist-item"><div class="assist-meta">${escapeHtml(err.message || "Error")}</div></div>`;
        }
      }
      notify(err.code === "MONGO_OFFLINE" ? "MongoDB connect karo — niche steps dekho" : err.message, true);
    }
  };

  function readMechanicHelpForm() {
    const name =
      document.getElementById("mechanic-help-name")?.value?.trim() ||
      document.getElementById("u-name")?.textContent?.trim() ||
      "";
    const phone = document.getElementById("mechanic-help-phone")?.value?.trim() || "";
    const locationText =
      document.getElementById("mechanic-help-location")?.value?.trim() ||
      document.getElementById("mechanic-search-location")?.value?.trim() ||
      "";
    const issue = document.getElementById("mechanic-help-issue")?.value?.trim() || "";
    return { name, phone, locationText, issue };
  }

  async function requestMechanicById(mechanicId) {
    const { name, phone, locationText, issue } = readMechanicHelpForm();
    try {
      const data = await api("/mechanics/help-requests", {
        method: "POST",
        body: JSON.stringify({
          userName: name || "User",
          phone,
          issue: issue || "Roadside assistance",
          locationText: locationText || `${currentCoords.lat}, ${currentCoords.lng}`,
          mechanicId,
          urgent: true
        })
      });
      persistGuestBooking(data);
      notify("Mechanic request bhej di gayi. Acceptance ka wait karein.");
    } catch (err) {
      notify(err.message, true);
    }
  }

  async function requestChargerByEl(btn) {
    const providerId = btn.getAttribute("data-req-charger");
    const lat = parseFloat(btn.getAttribute("data-lat"));
    const lng = parseFloat(btn.getAttribute("data-lng"));
    const userName = document.getElementById("assist-user-name")?.value?.trim();
    const phone = document.getElementById("assist-contact-phone")?.value?.trim();
    const vehicleModel = document.getElementById("assist-vehicle-model")?.value?.trim();
    const userLocation = document.getElementById("assist-location")?.value?.trim();
    const chargerType = document.getElementById("assist-charger-type")?.value;
    const requestType = document.getElementById("assist-request-type")?.value;
    const emergency = !!document.getElementById("assist-emergency")?.checked;

    const payload = {
      userName: userName || document.getElementById("u-name")?.textContent?.trim() || "User",
      phone,
      vehicleModel,
      userLocation: userLocation || `${currentCoords.lat},${currentCoords.lng}`,
      chargerType,
      requestType,
      emergency,
      providerId
    };

    try {
      const data = await api("/chargers/bookings", { method: "POST", body: JSON.stringify(payload) });
      activeBooking = data;
      const st = document.getElementById("booking-live-status");
      if (st) st.textContent = `Booking confirmed | Status: ${data.bookingStatus} | Est. Rs ${data.price || ""}`;
      notify("Booking confirm — dummy payment OK");
      persistGuestBooking(data);
      trackSimulation({ lat, lng });
      await renderBookingHistory();
    } catch (err) {
      notify(err.message, true);
    }
  }

  document.addEventListener("click", (e) => {
    const card = e.target.closest(".assist-item-mech");
    if (card && !e.target.closest("a") && !e.target.closest("button")) {
      const mid = card.getAttribute("data-mech-id");
      if (mid) window.focusMechanicOnMap(mid);
    }
    const mechBtn = e.target.closest("[data-req-mech]");
    if (mechBtn) {
      e.preventDefault();
      requestMechanicById(mechBtn.getAttribute("data-req-mech"));
      return;
    }
    const chBtn = e.target.closest("[data-req-charger]");
    if (chBtn) {
      e.preventDefault();
      requestChargerByEl(chBtn);
    }
  });

  async function renderBookingHistory() {
    const list = document.getElementById("assist-booking-history-list");
    if (!list) return;
    let rows = [];
    try {
      rows = await api("/assistance/bookings");
    } catch {
      rows = [];
    }
    let guest = [];
    try {
      guest = JSON.parse(localStorage.getItem(GUEST_BOOKINGS_KEY) || "[]");
    } catch {
      guest = [];
    }
    const seen = new Set();
    const merged = [...rows, ...guest].filter((r) => {
      const id = String(r._id || r.id || "");
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    merged.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

    list.innerHTML =
      merged.length === 0
        ? '<div class="assist-item"><div class="assist-meta">Abhi koi assistance booking nahi — Emergency Charger se request banao.</div></div>'
        : merged
            .slice(0, 25)
            .map(
              (r) => `<div class="assist-item"><h4>${escapeHtml(r.userName)} — ${escapeHtml(r.type)} / ${escapeHtml(r.requestType || "")}</h4><div class="assist-meta">Status: ${escapeHtml(r.bookingStatus)}<br>Vehicle: ${escapeHtml(r.vehicleModel || "—")}<br>Location: ${escapeHtml(r.userLocation || "")}<br>${r.phone ? `Phone: ${escapeHtml(r.phone)}<br>` : ""}${r.issue ? `Issue: ${escapeHtml(r.issue)}` : ""}</div></div>`
            )
            .join("");
  }

  async function loadAdminAnalytics() {
    try {
      const data = await api("/admin/analytics");
      const setText = (id, value) => {
        const el = document.getElementById(id);
        if (el) el.textContent = value;
      };
      setText("stat-users", data.totalUsers);
      setText("stat-bookings", data.totalBookings);
      setText("stat-sessions", data.activeMechanics);
      setText("stat-pending", data.chargerRequests);
      setText("stat-revenue", `Rs ${data.revenue}`);
      const canvas = document.getElementById("admin-chart-canvas");
      if (canvas && canvas.getContext) {
        const ctx = canvas.getContext("2d");
        const values = data.revenueSeries || [];
        const w = canvas.width;
        const h = canvas.height;
        ctx.clearRect(0, 0, w, h);
        ctx.strokeStyle = "#00D9FF";
        ctx.lineWidth = 3;
        ctx.beginPath();
        values.forEach((v, i) => {
          const x = (i / Math.max(1, values.length - 1)) * (w - 40) + 20;
          const y = h - (v / Math.max(...values, 1)) * (h - 40) - 20;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
      }
    } catch {
      notify("Admin analytics sync unavailable");
    }
  }

  async function loadAdminUnifiedData() {
    try {
      const data = await api("/admin/all-data");

      const activity = document.getElementById("admin-activity-list");
      if (activity) {
        activity.innerHTML = data.bookings
          .slice(0, 12)
          .map(
            (b) => `
            <div class="admin-activity-item">
              <div class="activity-icon">${b.type === "mechanic" ? "🛠️" : "🔌"}</div>
              <div class="activity-content">
                <div class="activity-text">${escapeHtml(b.userName || "User")} requested ${escapeHtml(b.type)} (${escapeHtml(b.requestType || "request")})</div>
                <div class="activity-time">${new Date(b.createdAt).toLocaleString()}</div>
              </div>
            </div>`
          )
          .join("");
      }

      const bookingTable = document.getElementById("admin-bookings-table");
      if (bookingTable) {
        bookingTable.innerHTML = `
          <div class="admin-table-wrapper">
            <table class="admin-table">
              <thead>
                <tr>
                  <th>User</th><th>Type</th><th>Request</th><th>Status</th><th>Location</th><th>Price</th>
                </tr>
              </thead>
              <tbody>
                ${data.bookings
                  .slice(0, 50)
                  .map(
                    (b) => `<tr>
                      <td>${escapeHtml(b.userName || "-")}</td>
                      <td>${escapeHtml(b.type)}</td>
                      <td>${escapeHtml(b.requestType || "-")}</td>
                      <td>${escapeHtml(b.bookingStatus)}</td>
                      <td>${escapeHtml(b.userLocation || "-")}</td>
                      <td>Rs ${escapeHtml(b.price || 0)}</td>
                    </tr>`
                  )
                  .join("")}
              </tbody>
            </table>
          </div>`;
      }
    } catch {
      notify("Admin unified data sync failed", true);
    }
  }

  window.triggerEmergencyAlert = async function triggerEmergencyAlert() {
    const feed = document.getElementById("emergency-alert-feed");
    if (feed) {
      const card = document.createElement("div");
      card.className = "assist-item";
      card.innerHTML = `<h4>Emergency Alert Raised</h4><div class="assist-meta">Location: ${escapeHtml(currentCoords.lat.toFixed(4))}, ${escapeHtml(currentCoords.lng.toFixed(4))}<br>Priority: High</div>`;
      feed.prepend(card);
    }
    notify("Emergency alert sent to support team");
    if (socket) socket.emit("emergency.alert.raise", { lat: currentCoords.lat, lng: currentCoords.lng });
  };

  function handleAssistPage(id) {
    if (id === "mechanics") setTimeout(() => window.loadNearbyMechanics(true), 200);
    if (id === "emergency-charger") setTimeout(() => window.loadNearbyProviders(true), 50);
    if (id === "booking-history") setTimeout(() => renderBookingHistory(), 50);
    if (id === "emergency-support") setTimeout(() => locate(), 50);
    if (id === "admin") {
      setTimeout(() => loadAdminAnalytics(), 100);
      setTimeout(() => loadAdminUnifiedData(), 130);
    }
  }

  window.goPage = function patchedGoPage(id, btn) {
    const restricted = ["admin"];
    if (restricted.includes(id) && getRole() !== "admin") {
      notify("Admin route protected", true);
      return oldGoPage ? oldGoPage("home", document.querySelector(".nl")) : null;
    }
    if (oldGoPage) oldGoPage(id, btn);
    handleAssistPage(id);
  };

  async function jwtLogin(email, password, roleHint) {
    return api("/auth/login", { method: "POST", body: JSON.stringify({ email, password, roleHint }) });
  }

  async function jwtSignup(name, email, phone, password, role) {
    return api("/auth/signup", { method: "POST", body: JSON.stringify({ name, email, phone, password, role }) });
  }

  window.doUserLogin = async function patchedUserLogin() {
    const email = document.getElementById("l-ph")?.value?.trim();
    const password = document.getElementById("l-pw")?.value?.trim();
    if (!email || !password) return notify("Email and password required", true);
    try {
      const data = await jwtLogin(email, password, "user");
      setSession(data.token, data.user.role);
      notify("User login successful");
      initSocket();
      if (typeof window.doLogin === "function") window.doLogin(data.user.email, data.user.role);
    } catch {
      if (oldUserLogin) return oldUserLogin();
      notify("User login failed", true);
    }
  };

  window.adminLogin = async function patchedAdminLogin() {
    const email = document.getElementById("a-em")?.value?.trim();
    const password = document.getElementById("a-pw")?.value?.trim();
    if (!email || !password) return notify("Admin email and password required", true);
    try {
      const data = await jwtLogin(email, password, "admin");
      setSession(data.token, data.user.role);
      notify("Admin login successful");
      initSocket();
      if (typeof window.doLogin === "function") window.doLogin(data.user.email, data.user.role);
    } catch {
      if (oldAdminLogin) return oldAdminLogin();
      notify("Admin login failed", true);
    }
  };

  window.registerUser = async function patchedRegisterUser() {
    const name = document.getElementById("s-name")?.value?.trim();
    const phone = document.getElementById("s-ph")?.value?.trim();
    const email = document.getElementById("s-em")?.value?.trim();
    const password = document.getElementById("s-pw")?.value?.trim();
    const role = document.getElementById("s-role")?.value || "user";
    if (!name || !email || !password) return notify("Name, email, password required", true);
    try {
      await jwtSignup(name, email, phone, password, role);
      notify("Signup successful. Please login.");
    } catch {
      if (oldUserSignup) return oldUserSignup();
      notify("Signup failed", true);
    }
  };

  window.adminRegisterUser = async function patchedAdminSignup() {
    const name = document.getElementById("as-name")?.value?.trim() || "Admin";
    const phone = document.getElementById("as-ph")?.value?.trim();
    const email = document.getElementById("as-em")?.value?.trim();
    const password = document.getElementById("as-pw")?.value?.trim();
    if (!email || !password) return notify("Admin email and password required", true);
    try {
      await jwtSignup(name, email, phone, password, "admin");
      notify("Admin signup successful. Login now.");
    } catch {
      if (oldAdminSignup) return oldAdminSignup();
      notify("Admin signup failed", true);
    }
  };

  window.doLogout = async function patchedLogout() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(ROLE_KEY);
    if (socket) {
      socket.disconnect();
      socket = null;
    }
    if (oldLogout) return oldLogout();
  };

  document.addEventListener("DOMContentLoaded", () => {
    locate();
    initSocket();

    document.getElementById("mechanic-radius")?.addEventListener("input", (e) => {
      const el = document.getElementById("mechanic-radius-val");
      if (el) el.textContent = e.target.value;
    });
    document.getElementById("mechanic-radius")?.addEventListener("change", () => window.loadNearbyMechanics(true));

    document.getElementById("mechanic-search-location")?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        window.geocodeMechanicLocation();
      }
    });

    document.getElementById("charger-radius")?.addEventListener("input", (e) => {
      const el = document.getElementById("charger-radius-val");
      if (el) el.textContent = e.target.value;
    });
    document.getElementById("charger-radius")?.addEventListener("change", () => window.loadNearbyProviders(true));

    ["mechanic-sort", "mechanic-open-now", "mechanic-category"].forEach((id) => {
      document.getElementById(id)?.addEventListener("change", () => window.loadNearbyMechanics(true));
    });

    document.getElementById("mechanic-search-q")?.addEventListener("input", () => {
      clearTimeout(mechanicSearchDebounce);
      mechanicSearchDebounce = setTimeout(() => window.loadNearbyMechanics(false), 450);
    });

    ["provider-filter-type", "provider-fast-only"].forEach((id) => {
      document.getElementById(id)?.addEventListener("change", () => window.loadNearbyProviders(true));
    });

    document.getElementById("provider-search-q")?.addEventListener(
      "input",
      debounce(() => window.loadNearbyProviders(true), 450)
    );
  });

  function debounce(fn, ms) {
    let t;
    return function () {
      clearTimeout(t);
      t = setTimeout(fn, ms);
    };
  }
})();
