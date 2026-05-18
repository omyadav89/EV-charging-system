// ═══════════════════════════════════════════════════════════════════
// FIND STATIONS - Real-time Nearby Location Search with Maps
// ═══════════════════════════════════════════════════════════════════

// Global state for Find Stations feature
// findMap + findMapMarkers are declared in script.js (single Leaflet instance for Find page)
let findStationsData = [];
let findCurrentUserLocation = null;
let findCurrentSearchLocation = null;
let findActiveFilters = {
  distance: 10,
  chargerTypes: ['DC Fast', 'AC Level 2', 'Supercharger', 'AC Slow'],
  availability: ['available', 'limited', 'full'],
  maxPrice: 500
};
let findRealtimeSubscription = null;
let findNavigationLayer = null;

// ═════════════════════════ INITIALIZATION ═════════════════════════

/**
 * Initialize Find Stations feature on page load
 */
function initFindStations() {
  try {
    if (document.getElementById('find-map')) {
      const firstInit = !findMap;
      initializeFindMap();
      if (firstInit) {
        setTimeout(() => {
          try {
            if (findMap) findMap.invalidateSize();
          } catch (e) { /* ignore */ }
          loadNearbyStationsForCurrentView();
        }, 450);
      } else if (findMap) {
        setTimeout(() => {
          findMap.invalidateSize();
          loadNearbyStationsForCurrentView();
        }, 200);
      }
    }

    const searchInput = document.getElementById('find-location-search');
    if (searchInput && !searchInput.dataset.findWired) {
      searchInput.dataset.findWired = '1';
      searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          runFindLocationSearch();
        }
      });
      searchInput.addEventListener('input', debounce((e) => {
        updateFindPlaceSuggestions(e.target.value);
      }, 420));
    }

    console.log('✓ Find Stations initialized');
  } catch (e) {
    console.error('Find Stations init error:', e);
  }
}

/**
 * Initialize Leaflet map for Find Stations page
 */
function initializeFindMap() {
  if (findMap) return;

  const container = document.getElementById('find-map');
  if (!container) return;

  // Create map centered on India
  findMap = L.map('find-map', {
    scrollWheelZoom: true,
    dragging: true,
    tap: true
  }).setView([20.5937, 78.9629], 5);

  // Add OpenStreetMap tiles
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© OpenStreetMap contributors',
    maxZoom: 19,
    minZoom: 3
  }).addTo(findMap);

  // Map event listeners
  findMap.on('moveend', debounce(() => {
    loadNearbyStationsForCurrentView();
  }, 1000));

  console.log('✓ Find map initialized');
}

/**
 * Haversine formula to calculate distance between two coordinates
 * @param {number} lat1 - User latitude
 * @param {number} lon1 - User longitude
 * @param {number} lat2 - Station latitude
 * @param {number} lon2 - Station longitude
 * @returns {number} Distance in kilometers
 */
function calculateDistanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371; // Earth's radius in km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Set map center to specific coordinates
 */
function setFindMapCenter(lat, lng, zoom) {
  if (!findMap) return;
  findMap.setView([lat, lng], zoom || 12);
  findCurrentSearchLocation = { lat, lng };
}

/**
 * Zoom in map
 */
function findMapZoomIn() {
  if (!findMap) return;
  findMap.zoomIn();
}

/**
 * Zoom out map
 */
function findMapZoomOut() {
  if (!findMap) return;
  findMap.zoomOut();
}

/**
 * Center map on current view
 */
function findMapCenter() {
  if (!findMap) return;
  const bounds = L.latLngBounds(findMapMarkers.map(m => m.getLatLng()));
  if (bounds.isValid()) {
    findMap.fitBounds(bounds.pad(0.15));
  }
}

async function ensureFindMapReady() {
  if (typeof initFindStations === 'function') {
    if (!findMap) initFindStations();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    await new Promise((r) => setTimeout(r, 90));
    try {
      if (findMap) findMap.invalidateSize();
    } catch (e) { /* ignore */ }
  }
}

async function runFindLocationSearch() {
  const inp = document.getElementById('find-location-search');
  const q = (inp && inp.value) ? inp.value.trim() : '';
  if (!q || q.length < 2) {
    showToast('Kam se kam 2 characters likho', true);
    return;
  }
  const wrap = document.getElementById('find-suggest-wrap');
  if (wrap) wrap.innerHTML = '';
  await ensureFindMapReady();
  await performFindLocationSearch(q);
}
window.runFindLocationSearch = runFindLocationSearch;

function applyFindQuickCity(label) {
  const inp = document.getElementById('find-location-search');
  if (inp) inp.value = label;
  runFindLocationSearch();
}
window.applyFindQuickCity = applyFindQuickCity;

let __findSuggestAbort = null;
window.__findSuggestResults = [];

async function updateFindPlaceSuggestions(raw) {
  const wrap = document.getElementById('find-suggest-wrap');
  if (!wrap) return;
  const q = (raw || '').trim();
  if (q.length < 2) {
    wrap.innerHTML = '';
    return;
  }
  if (__findSuggestAbort) __findSuggestAbort.abort();
  __findSuggestAbort = new AbortController();
  const sig = __findSuggestAbort.signal;
  try {
    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&addressdetails=0&limit=6&countrycodes=in`;
    const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: sig });
    if (!response.ok) return;
    const results = await response.json();
    if (!Array.isArray(results) || !results.length) {
      wrap.innerHTML = '<span class="find-suggest-muted">Suggestion nahi mile — Search dabao</span>';
      return;
    }
    window.__findSuggestResults = results;
    wrap.innerHTML = results
      .map((r, i) => {
        const short = (r.display_name || '').split(',').slice(0, 3).join(',');
        const safe = short.replace(/</g, '').replace(/"/g, "'");
        return `<button type="button" class="find-suggest-item" onclick="pickFindSuggestion(${i})">${safe}</button>`;
      })
      .join('');
  } catch (e) {
    if (e.name === 'AbortError') return;
  }
}

function pickFindSuggestion(i) {
  const r = window.__findSuggestResults && window.__findSuggestResults[i];
  if (!r) return;
  const inp = document.getElementById('find-location-search');
  if (inp) inp.value = r.display_name || '';
  const wrap = document.getElementById('find-suggest-wrap');
  if (wrap) wrap.innerHTML = '';
  runFindLocationSearch();
}
window.pickFindSuggestion = pickFindSuggestion;

// ═════════════════════════ LOCATION SEARCH ═════════════════════════

/**
 * Get user's current GPS location
 */
function useMyLocationToFindStations() {
  if (!navigator.geolocation) {
    showToast('❌ Geolocation not supported on this device', true);
    return;
  }

  const loader = document.getElementById('find-loading-indicator');
  if (loader) loader.style.display = 'block';

  (async () => {
    await ensureFindMapReady();
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        const accuracy = position.coords.accuracy;

        findCurrentUserLocation = { lat, lng, accuracy };
        setFindMapCenter(lat, lng, 12);
        try {
          if (findMap) findMap.invalidateSize();
        } catch (e) { /* ignore */ }
        const lbl = document.getElementById('find-resolved-label');
        if (lbl) lbl.textContent = '📍 Aapki current location (GPS)';

        showToast(`📍 Location detected (${accuracy.toFixed(0)}m accuracy)`);

        if (loader) loader.style.display = 'none';
        loadNearbyStationsForCurrentView();
      },
    (error) => {
      console.error('Geolocation error:', error);
      if (loader) loader.style.display = 'none';

      let msg = '❌ Unable to get location';
      if (error.code === 1) msg = '❌ Location permission denied';
      if (error.code === 2) msg = '❌ Location unavailable';
      if (error.code === 3) msg = '❌ Location request timed out';
      showToast(msg, true);
    },
    {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 0
    }
  );
  })();
}

/**
 * Search for a location using OpenStreetMap Nominatim API
 * @param {string} query - Location search query
 */
async function performFindLocationSearch(query) {
  if (!query || query.length < 2) return;
  await ensureFindMapReady();

  // Show search loading indicator
  const searchLoader = document.getElementById('find-loading-indicator');
  if (searchLoader) searchLoader.style.display = 'block';

  try {
    const response = await fetch(
      `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&addressdetails=1&limit=1&countrycodes=in`,
      { headers: { Accept: 'application/json' } }
    );

    if (!response.ok) throw new Error('Network error');
    const results = await response.json();

    if (!results || results.length === 0) {
      showToast('📍 Location nahi mili — thoda aur detail se likho', true);
      showFindLoadingState(false);
      if (searchLoader) searchLoader.style.display = 'none';
      const lbl = document.getElementById('find-resolved-label');
      if (lbl) lbl.textContent = '';
      return;
    }

    const result = results[0];
    const lat = parseFloat(result.lat);
    const lng = parseFloat(result.lon);

    setFindMapCenter(lat, lng, 12);
    try {
      if (findMap) findMap.invalidateSize();
    } catch (e) { /* ignore */ }

    const lbl = document.getElementById('find-resolved-label');
    if (lbl) {
      const line = (result.display_name || '').split(',').slice(0, 4).join(',').trim();
      lbl.textContent = line ? '📍 ' + line : '';
    }

    showToast(`✅ Map update: ${(result.display_name || '').split(',')[0]}`);
    
    // Automatically increase radius when searching for a city
    // to show all nearby stations
    const distanceSlider = document.getElementById('find-distance-slider');
    const distanceDisplay = document.getElementById('find-distance-display');
    if (distanceSlider && distanceDisplay) {
      distanceSlider.value = 25; // Increase to 25km for city-wide coverage
      distanceDisplay.textContent = '25';
      findActiveFilters.distance = 25;
    }
    
    setTimeout(() => {
      loadNearbyStationsForCurrentView();
    }, 400);

    showFindLoadingState(false);
  } catch (error) {
    console.error('Location search error:', error);
    showToast('❌ Search fail — internet check karein (http://localhost se kholein)', true);
    showFindLoadingState(false);
  }

  if (searchLoader) searchLoader.style.display = 'none';
}

// ═════════════════════════ DATABASE QUERIES ═════════════════════════

/**
 * Fetch nearby charging stations from Supabase
 * @param {number} centerLat - Center latitude
 * @param {number} centerLng - Center longitude
 * @param {number} radiusKm - Search radius in kilometers
 * @returns {Promise<Array>} Array of stations with distances
 */
async function fetchNearbyStationsFromDB(centerLat, centerLng, radiusKm) {
  try {
    const token = getAccessToken();

    // Mock charging stations data (since Supabase table may not exist)
    const mockStations = [
      // Bhopal
      {id: 1, station_name: 'GreenTech Charging Hub', address: 'MP Nagar, Bhopal', latitude: 23.1815, longitude: 79.9864, charger_type: 'DC Fast', available_slots: 3, total_slots: 5, price_per_unit: 12.50, rating: '4.8', status: 'active'},
      {id: 2, station_name: 'VoltX Power Station', address: 'Arera Hills, Bhopal', latitude: 23.1760, longitude: 79.9789, charger_type: 'AC Level 2', available_slots: 1, total_slots: 4, price_per_unit: 8.75, rating: '4.5', status: 'active'},
      {id: 3, station_name: 'EcoCharge Station', address: 'Hoshangabad Road, Bhopal', latitude: 23.1900, longitude: 79.9700, charger_type: 'Supercharger', available_slots: 2, total_slots: 3, price_per_unit: 15.00, rating: '4.7', status: 'active'},
      {id: 4, station_name: 'FastCharge Zone', address: 'New Market, Bhopal', latitude: 23.1850, longitude: 79.9800, charger_type: 'DC Fast', available_slots: 5, total_slots: 6, price_per_unit: 13.25, rating: '4.9', status: 'active'},
      {id: 5, station_name: 'EV Haven', address: 'Zone 2, Bhopal', latitude: 23.1790, longitude: 79.9850, charger_type: 'AC Slow', available_slots: 0, total_slots: 2, price_per_unit: 6.50, rating: '4.3', status: 'active'},
      // New Delhi
      {id: 6, station_name: 'Rajpath EV Hub', address: 'India Gate, New Delhi', latitude: 28.6129, longitude: 77.2295, charger_type: 'DC Fast', available_slots: 4, total_slots: 6, price_per_unit: 14.00, rating: '4.6', status: 'active'},
      {id: 7, station_name: 'PowerGrid Delhi', address: 'Connaught Place, New Delhi', latitude: 28.6328, longitude: 77.1850, charger_type: 'AC Level 2', available_slots: 2, total_slots: 4, price_per_unit: 11.00, rating: '4.4', status: 'active'},
      {id: 8, station_name: 'Metro Charger Point', address: 'Khan Market, New Delhi', latitude: 28.5950, longitude: 77.2140, charger_type: 'Supercharger', available_slots: 3, total_slots: 5, price_per_unit: 16.00, rating: '4.7', status: 'active'},
      // Gurugram
      {id: 9, station_name: 'Cyber City Charge', address: 'DLF Cyber City, Gurugram', latitude: 28.4946, longitude: 77.0880, charger_type: 'DC Fast', available_slots: 2, total_slots: 5, price_per_unit: 16.50, rating: '4.7', status: 'active'},
      {id: 10, station_name: 'MG Road Station', address: 'MG Road, Gurugram', latitude: 28.4595, longitude: 77.0266, charger_type: 'AC Level 2', available_slots: 4, total_slots: 6, price_per_unit: 10.50, rating: '4.5', status: 'active'},
      // Mumbai
      {id: 11, station_name: 'BKC PowerStop', address: 'Bandra Kurla Complex, Mumbai', latitude: 19.0665, longitude: 72.8677, charger_type: 'Supercharger', available_slots: 3, total_slots: 4, price_per_unit: 18.00, rating: '4.8', status: 'active'},
      {id: 12, station_name: 'Marine Drive Charger', address: 'Marine Drive, Mumbai', latitude: 18.9598, longitude: 72.8295, charger_type: 'DC Fast', available_slots: 1, total_slots: 3, price_per_unit: 15.50, rating: '4.6', status: 'active'},
      {id: 13, station_name: 'Andheri Hub', address: 'Andheri East, Mumbai', latitude: 19.1136, longitude: 72.8697, charger_type: 'AC Level 2', available_slots: 2, total_slots: 5, price_per_unit: 9.50, rating: '4.4', status: 'active'},
      // Bangalore
      {id: 14, station_name: 'Indiranagar Powerhouse', address: 'Indiranagar, Bengaluru', latitude: 13.0350, longitude: 77.6245, charger_type: 'DC Fast', available_slots: 3, total_slots: 5, price_per_unit: 13.00, rating: '4.7', status: 'active'},
      {id: 15, station_name: 'Koramangala Charger', address: 'Koramangala, Bengaluru', latitude: 12.9352, longitude: 77.6245, charger_type: 'AC Level 2', available_slots: 2, total_slots: 4, price_per_unit: 10.00, rating: '4.5', status: 'active'},
      // Hyderabad
      {id: 16, station_name: 'HITEC City Charge', address: 'HITEC City, Hyderabad', latitude: 17.3597, longitude: 78.3745, charger_type: 'DC Fast', available_slots: 4, total_slots: 6, price_per_unit: 12.50, rating: '4.6', status: 'active'},
      {id: 17, station_name: 'Banjara Hub', address: 'Banjara Hills, Hyderabad', latitude: 17.3850, longitude: 78.4630, charger_type: 'Supercharger', available_slots: 2, total_slots: 3, price_per_unit: 14.50, rating: '4.7', status: 'active'},
      // Pune
      {id: 18, station_name: 'Hinjewadi Charge', address: 'Hinjewadi, Pune', latitude: 18.5912, longitude: 73.7458, charger_type: 'DC Fast', available_slots: 3, total_slots: 5, price_per_unit: 11.50, rating: '4.5', status: 'active'},
      {id: 19, station_name: 'Kalyani Nagar Station', address: 'Kalyani Nagar, Pune', latitude: 18.5418, longitude: 73.8955, charger_type: 'AC Level 2', available_slots: 1, total_slots: 3, price_per_unit: 9.00, rating: '4.4', status: 'active'},
      // Ahmedabad
      {id: 20, station_name: 'SG Highway Charge', address: 'SG Highway, Ahmedabad', latitude: 23.0396, longitude: 72.5681, charger_type: 'DC Fast', available_slots: 2, total_slots: 4, price_per_unit: 10.50, rating: '4.5', status: 'active'},
      {id: 21, station_name: 'Satellite Hub', address: 'Satellite, Ahmedabad', latitude: 23.1256, longitude: 72.5462, charger_type: 'Supercharger', available_slots: 3, total_slots: 5, price_per_unit: 13.00, rating: '4.6', status: 'active'},
      // Jaipur
      {id: 22, station_name: 'Pink City Charger', address: 'C Scheme, Jaipur', latitude: 26.9167, longitude: 75.8111, charger_type: 'DC Fast', available_slots: 2, total_slots: 5, price_per_unit: 11.00, rating: '4.5', status: 'active'},
      {id: 23, station_name: 'Malviya Nagar Station', address: 'Malviya Nagar, Jaipur', latitude: 26.8845, longitude: 75.7971, charger_type: 'AC Level 2', available_slots: 4, total_slots: 6, price_per_unit: 8.50, rating: '4.4', status: 'active'},
      // Lucknow
      {id: 24, station_name: 'Gomti Nagar Hub', address: 'Gomti Nagar, Lucknow', latitude: 26.8467, longitude: 80.9462, charger_type: 'DC Fast', available_slots: 1, total_slots: 3, price_per_unit: 10.00, rating: '4.3', status: 'active'},
      // Chandigarh
      {id: 25, station_name: 'Sector 17 Charge', address: 'Sector 17, Chandigarh', latitude: 30.7407, longitude: 76.7785, charger_type: 'AC Level 2', available_slots: 2, total_slots: 4, price_per_unit: 9.50, rating: '4.4', status: 'active'}
    ];

    // Try to fetch from database first
    let stations = mockStations;
    try {
      const dbStations = await sbTable(
        'charging_stations',
        'select=id,station_name,address,latitude,longitude,charger_type,available_slots,total_slots,price_per_unit,rating,status&limit=100',
        'GET',
        null,
        token
      );
      if (Array.isArray(dbStations) && dbStations.length > 0) {
        stations = dbStations;
        console.log('✅ Loaded stations from database:', stations.length);
      }
    } catch (dbError) {
      // Silently use mock data if DB table doesn't exist or is inaccessible
      if (dbError?.status === 404 || dbError?.message?.includes('404')) {
        console.log('ℹ️ Database table not found - using demo stations');
      } else {
        console.log('ℹ️ Database unavailable - using demo stations:', dbError.message);
      }
    }

    if (!Array.isArray(stations)) {
      return [];
    }

    // Calculate distances and filter by radius
    const stationsWithDistance = stations
      .map(station => {
        if (!station.latitude || !station.longitude) return null;

        const distance = calculateDistanceKm(
          centerLat,
          centerLng,
          parseFloat(station.latitude),
          parseFloat(station.longitude)
        );

        return {
          ...station,
          distance: distance,
          distanceDisplay: distance < 1 ? `${(distance * 1000).toFixed(0)}m` : `${distance.toFixed(1)} km`
        };
      })
      .filter(s => s && s.distance <= radiusKm)
      .sort((a, b) => a.distance - b.distance);

    return stationsWithDistance;
  } catch (error) {
    console.error('Error fetching stations from DB:', error);
    return [];
  }
}

/**
 * Load and display stations for current map view
 */
async function loadNearbyStationsForCurrentView() {
  if (!findMap) return;

  const center = findMap.getCenter();
  const radiusKm = findActiveFilters.distance;

  showFindLoadingState(true);

  try {
    // Fetch stations from database
    findStationsData = await fetchNearbyStationsFromDB(center.lat, center.lng, radiusKm);

    // Apply filters
    const filteredStations = applyFindStationFilters(findStationsData);

    // Render markers on map
    renderFindMapMarkers(filteredStations);

    // Render results list
    renderFindResultsList(filteredStations);

    showFindLoadingState(false);
  } catch (error) {
    console.error('Error loading stations:', error);
    showToast('❌ Failed to load stations', true);
    showFindLoadingState(false);
  }
}

/**
 * Apply filters to stations list
 */
function applyFindStationFilters(stations) {
  return stations.filter(station => {
    // Distance filter
    if (station.distance > findActiveFilters.distance) return false;

    // Charger type filter
    const chargerType = String(station.charger_type || '').toLowerCase();
    const hasMatchingCharger = findActiveFilters.chargerTypes.some(type =>
      chargerType.includes(type.toLowerCase())
    );
    if (!hasMatchingCharger) return false;

    // Availability filter
    const availableSlots = parseInt(station.available_slots) || 0;
    const totalSlots = parseInt(station.total_slots) || 1;
    let availability = 'full';
    if (availableSlots >= totalSlots) availability = 'full';
    else if (availableSlots > 0) availability = availableSlots > totalSlots / 2 ? 'available' : 'limited';

    if (!findActiveFilters.availability.includes(availability)) return false;

    // Price filter
    const price = parseFloat(station.price_per_unit) || 0;
    if (price > findActiveFilters.maxPrice) return false;

    // Status filter
    if (station.status === 'inactive') return false;

    return true;
  });
}

function escapeFindHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ═════════════════════════ MAP RENDERING ═════════════════════════

/**
 * Render station markers on Leaflet map
 */
function renderFindMapMarkers(stations) {
  if (!findMap) return;

  // Clear existing markers
  findMapMarkers.forEach(marker => findMap.removeLayer(marker));
  findMapMarkers = [];

  // Add user location marker if available
  if (findCurrentUserLocation) {
    const userIcon = L.divIcon({
      html: '<div style="background:var(--g);width:16px;height:16px;border-radius:50%;border:3px solid white;box-shadow:0 0 10px rgba(0,230,118,.6);"></div>',
      iconSize: [22, 22],
      className: 'user-location-marker'
    });
    const userMarker = L.marker([findCurrentUserLocation.lat, findCurrentUserLocation.lng], {
      icon: userIcon,
      title: 'Your Location'
    }).addTo(findMap);
    findMapMarkers.push(userMarker);
  }

  // Add station markers
  stations.forEach(station => {
    const lat = parseFloat(station.latitude);
    const lng = parseFloat(station.longitude);

    if (!lat || !lng) return;

    // Determine marker color based on availability
    const availableSlots = parseInt(station.available_slots) || 0;
    const totalSlots = parseInt(station.total_slots) || 1;
    let markerColor = '#00e676'; // Green - available
    if (availableSlots === 0) markerColor = '#ff4444'; // Red - full
    else if (availableSlots < totalSlots / 2) markerColor = '#ffa500'; // Orange - limited

    const markerIcon = L.divIcon({
      html: `<div style="background:${markerColor};width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center;border:2px solid white;font-size:16px;box-shadow:0 2px 8px rgba(0,0,0,.3);">⚡</div>`,
      iconSize: [32, 32],
      className: 'station-marker'
    });

    const marker = L.marker([lat, lng], { icon: markerIcon }).addTo(findMap);

    const nm = escapeFindHtml(station.station_name || 'EV Charging Station');
    const addr = escapeFindHtml(station.address || 'Address on file');
    const ctype = escapeFindHtml(station.charger_type || '—');
    const sid = String(station.id);

    // Popup: EV station details + actions (opens on marker tap)
    const popupHtml = `
      <div class="ev-popup-card">
        <div class="ev-popup-badge">EV CHARGE</div>
        <div class="ev-popup-title">${nm}</div>
        <div class="ev-popup-addr">📍 ${addr}</div>
        <ul class="ev-popup-meta">
          <li><span>⚡</span> ${ctype}</li>
          <li><span>💰</span> ₹${parseFloat(station.price_per_unit || 0).toFixed(2)}/unit</li>
          <li><span>📏</span> ${station.distanceDisplay || '—'}</li>
          <li><span>🔌</span> ${station.available_slots}/${station.total_slots} slots</li>
          ${station.rating ? `<li><span>⭐</span> ${escapeFindHtml(String(station.rating))}</li>` : ''}
        </ul>
        <div class="ev-popup-actions">
          <button type="button" class="ev-popup-btn ev-popup-btn-sec" onclick="showFindNavigationPreview(${JSON.stringify(sid)});findMap.closePopup()">Navigate</button>
          <button type="button" class="ev-popup-btn ev-popup-btn-pri" onclick="selectStationFromMap(${JSON.stringify(sid)});findMap.closePopup()">Book slot</button>
        </div>
      </div>
    `;

    marker.bindPopup(popupHtml, {
      maxWidth: 300,
      minWidth: 240,
      className: 'leaflet-ev-popup-wrap',
      autoPan: true,
      closeButton: true
    });

    marker.on('click', () => {
      findMap.setView([lat, lng], 14);
    });

    findMapMarkers.push(marker);
  });

  // Update results count
  document.getElementById('find-results-count').textContent = stations.length;
}

// ═════════════════════════ RESULTS RENDERING ═════════════════════════

/**
 * Render station results in sidebar list
 */
function renderFindResultsList(stations) {
  const container = document.getElementById('find-results-list');
  const emptyState = document.getElementById('find-empty-state');

  if (!container) return;

  if (stations.length === 0) {
    container.style.display = 'none';
    emptyState.style.display = 'block';
    return;
  }

  container.style.display = 'flex';
  emptyState.style.display = 'none';

  container.innerHTML = stations.map(station => {
    const availableSlots = parseInt(station.available_slots) || 0;
    const totalSlots = parseInt(station.total_slots) || 1;
    const availability = availableSlots > 0 ? (availableSlots > totalSlots / 2 ? '✅ Available' : '⚠️ Limited') : '❌ Full';
    const availabilityColor = availableSlots > 0 ? (availableSlots > totalSlots / 2 ? 'var(--g)' : '#ffa500') : '#ff4444';

    return `
      <div class="find-station-card" onclick="selectStationFromList(${JSON.stringify(String(station.id))})" style="
        background:rgba(255,255,255,.03);
        border:1px solid var(--bd);
        border-radius:10px;
        padding:12px;
        cursor:pointer;
        transition:all 0.3s;
      " onmouseover="this.style.background='rgba(0,230,118,.08)';this.style.borderColor='var(--g)'" onmouseout="this.style.background='rgba(255,255,255,.03)';this.style.borderColor='var(--bd)'">
        <div style="display:flex;justify-content:space-between;align-items:start;margin-bottom:8px;">
          <div style="flex:1;">
            <div style="font-weight:700;color:var(--tm);margin-bottom:4px;">${station.station_name || 'Station'}</div>
            <div style="font-size:11px;color:var(--tt);">${station.address || 'No address'}</div>
          </div>
          <div style="text-align:right;font-size:11px;color:${availabilityColor};font-weight:700;">${availability}</div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:11px;margin-bottom:8px;color:var(--tt);">
          <div>📍 ${station.distanceDisplay}</div>
          <div>💰 ₹${parseFloat(station.price_per_unit || 0).toFixed(2)}</div>
          <div>⚡ ${station.charger_type || 'Unknown'}</div>
          <div>🔌 ${station.available_slots}/${station.total_slots}</div>
        </div>
        <button onclick="event.stopPropagation();selectStationFromList(${JSON.stringify(String(station.id))})" style="
          width:100%;
          padding:7px;
          background:rgba(0,230,118,.15);
          border:1px solid var(--g);
          border-radius:6px;
          color:var(--g);
          font-weight:700;
          cursor:pointer;
          font-size:11px;
          transition:all 0.3s;
        " onmouseover="this.style.background='var(--g)';this.style.color='#000'" onmouseout="this.style.background='rgba(0,230,118,.15)';this.style.color='var(--g)'">
          ⚡ Select & Book
        </button>
        <button onclick="event.stopPropagation();showFindNavigationPreview(${JSON.stringify(String(station.id))})" style="
          width:100%;
          padding:7px;
          margin-top:8px;
          background:rgba(255,255,255,.03);
          border:1px solid var(--bd);
          border-radius:6px;
          color:var(--tm);
          font-weight:700;
          cursor:pointer;
          font-size:11px;
          transition:all 0.3s;
        " onmouseover="this.style.borderColor='var(--g)';this.style.color='var(--g)'" onmouseout="this.style.borderColor='var(--bd)';this.style.color='var(--tm)'">
          🗺️ Show on Map
        </button>
        <button onclick="event.stopPropagation();openStationNavigation(${JSON.stringify(String(station.id))})" style="
          width:100%;
          padding:7px;
          margin-top:8px;
          background:rgba(0,230,118,.12);
          border:1px solid var(--g);
          border-radius:6px;
          color:var(--g);
          font-weight:700;
          cursor:pointer;
          font-size:11px;
          transition:all 0.3s;
        " onmouseover="this.style.background='var(--g)';this.style.color='#000'" onmouseout="this.style.background='rgba(0,230,118,.12)';this.style.color='var(--g)'">
          🧭 Navigate
        </button>
      </div>
    `;
  }).join('');
}

// ═════════════════════════ FILTERS ═════════════════════════

/**
 * Show a navigation preview on the map so the user can visually follow the route.
 */
function showFindNavigationPreview(stationId) {
  if (!findMap) return;

  const station = findStationsData.find(s => String(s.id) === String(stationId));
  if (!station) {
    showToast('❌ Station not found', true);
    return;
  }

  const lat = parseFloat(station.latitude);
  const lng = parseFloat(station.longitude);
  if (!lat || !lng) {
    showToast('❌ Invalid station location', true);
    return;
  }

  // Clear previous navigation preview.
  if (findNavigationLayer) {
    findMap.removeLayer(findNavigationLayer);
    findNavigationLayer = null;
  }

  const points = [];
  const start = findCurrentUserLocation || findCurrentSearchLocation;
  if (start && typeof start.lat === 'number' && typeof start.lng === 'number') {
    points.push([start.lat, start.lng]);
  }
  points.push([lat, lng]);

  const stationMarker = L.marker([lat, lng])
    .bindPopup(`<b>${station.station_name || 'Station'}</b><br>📍 ${station.address || ''}<br>🧭 Destination`)
    .addTo(findMap);

  findMapMarkers.push(stationMarker);

  if (points.length > 1) {
    findNavigationLayer = L.polyline(points, {
      color: '#00e676',
      weight: 5,
      opacity: 0.85,
      dashArray: '8 8'
    }).addTo(findMap);

    findMap.fitBounds(findNavigationLayer.getBounds().pad(0.2));
  } else {
    findMap.setView([lat, lng], 15);
  }

  stationMarker.openPopup();
  showToast('🧭 Station shown on map for easy navigation');
}

/**
 * Open external navigation in Google Maps for the selected station.
 */
function openStationNavigation(stationId) {
  const station = findStationsData.find(s => String(s.id) === String(stationId));
  if (!station) {
    showToast('❌ Station not found', true);
    return;
  }

  const lat = parseFloat(station.latitude);
  const lng = parseFloat(station.longitude);
  if (!lat || !lng) {
    showToast('❌ Invalid station location', true);
    return;
  }

  const origin = findCurrentUserLocation || findCurrentSearchLocation;
  const originParam = origin && typeof origin.lat === 'number' && typeof origin.lng === 'number'
    ? `&origin=${origin.lat},${origin.lng}`
    : '';

  const mapsUrl = `https://www.google.com/maps/dir/?api=1${originParam}&destination=${lat},${lng}&travelmode=driving`;
  window.open(mapsUrl, '_blank', 'noopener,noreferrer');
  showToast('🧭 Opening navigation in Maps');
}

/**
 * Toggle a filter value
 */
function toggleFindFilter(element, filterType) {
  element.classList.toggle('on');
  updateFindFiltersFromUI();
  if (findMap) {
    loadNearbyStationsForCurrentView();
  }
}

/**
 * Update active filters from UI selections
 */
function updateFindFiltersFromUI() {
  // Charger type filters
  const chargerChips = document.querySelectorAll('#page-find [data-filter]:not([data-filter="available"]):not([data-filter="limited"]):not([data-filter="full"])');
  const selectedChargerTypes = Array.from(chargerChips)
    .filter(el => el.classList.contains('on'))
    .map(el => el.dataset.filter);
  findActiveFilters.chargerTypes = selectedChargerTypes.length ? selectedChargerTypes : Array.from(chargerChips).map(el => el.dataset.filter);

  // Availability filters
  const availChips = document.querySelectorAll('#page-find [data-filter="available"], #page-find [data-filter="limited"], #page-find [data-filter="full"]');
  const selectedAvailability = Array.from(availChips)
    .filter(el => el.classList.contains('on'))
    .map(el => el.dataset.filter);
  findActiveFilters.availability = selectedAvailability.length ? selectedAvailability : ['available', 'limited', 'full'];

  const distanceSlider = document.getElementById('find-distance-slider');
  const priceSlider = document.getElementById('find-price-slider');
  if (distanceSlider) findActiveFilters.distance = parseInt(distanceSlider.value) || 10;
  if (priceSlider) findActiveFilters.maxPrice = parseInt(priceSlider.value) || 500;
}

/**
 * Apply filters and refresh results
 */
function applyFindFilters() {
  updateFindFiltersFromUI();
  loadNearbyStationsForCurrentView();
  const sortEl = document.getElementById('find-sort-dropdown');
  if (sortEl?.value) sortFindStations(sortEl.value);
  showToast('✅ Filters applied');
}

// Keep the search input responsive even if Enter isn't pressed.
document.addEventListener('DOMContentLoaded', () => {
  const searchInput = document.getElementById('find-location-search');
  if (searchInput) {
    searchInput.addEventListener('change', () => {
      if (searchInput.value.trim().length >= 2) runFindLocationSearch();
    });
  }
});

/**
 * Update distance display text
 */
function updateFindDistanceDisplay(input) {
  const value = input.value;
  document.getElementById('find-distance-display').textContent = value;
  findActiveFilters.distance = parseInt(value);
  if (findMap) {
    loadNearbyStationsForCurrentView();
  }
}

/**
 * Update price display text
 */
function updateFindPriceDisplay(input) {
  const value = input.value;
  document.getElementById('find-price-display').textContent = value;
  findActiveFilters.maxPrice = parseInt(value);
  if (findMap) {
    loadNearbyStationsForCurrentView();
  }
}

/**
 * Sort stations by selected criterion
 */
function sortFindStations(sortBy) {
  const results = document.getElementById('find-results-list');
  if (!results) return;

  const cards = Array.from(results.querySelectorAll('.find-station-card'));

  cards.sort((a, b) => {
    const aText = a.textContent;
    const bText = b.textContent;

    if (sortBy === 'distance') {
      const aDistance = parseFloat(aText.match(/[\d.]+\s*km/)?.[0] || '999');
      const bDistance = parseFloat(bText.match(/[\d.]+\s*km/)?.[0] || '999');
      return aDistance - bDistance;
    } else if (sortBy === 'price') {
      const aPrice = parseFloat(aText.match(/₹([\d.]+)/)?.[1] || '999');
      const bPrice = parseFloat(bText.match(/₹([\d.]+)/)?.[1] || '999');
      return aPrice - bPrice;
    } else if (sortBy === 'availability') {
      const aAvail = aText.includes('✅') ? 2 : aText.includes('⚠️') ? 1 : 0;
      const bAvail = bText.includes('✅') ? 2 : bText.includes('⚠️') ? 1 : 0;
      return bAvail - aAvail;
    } else if (sortBy === 'rating') {
      const aRating = parseFloat(aText.match(/⭐\s*([\d.]+)/)?.[1] || '0');
      const bRating = parseFloat(bText.match(/⭐\s*([\d.]+)/)?.[1] || '0');
      return bRating - aRating;
    }
  });

  results.innerHTML = '';
  cards.forEach(card => results.appendChild(card));
  showToast(`✅ Sorted by ${sortBy}`);
}

// ═════════════════════════ STATION SELECTION ═════════════════════════

/**
 * Select station from map and navigate to booking
 */
async function selectStationFromMap(stationId) {
  const station = findStationsData.find(s => String(s.id) === String(stationId));
  if (!station) {
    showToast('❌ Station not found', true);
    return;
  }

  selectStationForBooking(station);
}

/**
 * Select station from results list and navigate to booking
 */
async function selectStationFromList(stationId) {
  const station = findStationsData.find(s => String(s.id) === String(stationId));
  if (!station) {
    showToast('❌ Station not found', true);
    return;
  }

  selectStationForBooking(station);
}

/**
 * Common function to select a station and prepare for booking
 */
async function selectStationForBooking(station) {
  try {
    if (window.GUEST_BROWSE) {
      showToast('Station select ho gayi — book karne ke liye pehle Login karein (Logout dabakar wapas)', true);
      return;
    }
    // Store selected station globally
    window.selectedFindStation = station;

    const name = station.station_name || 'Station';
    const addr = station.address || '';
    const type = station.charger_type || 'DC Fast';
    const price = String(station.price_per_unit != null ? station.price_per_unit : '0');
    const avail = parseInt(station.available_slots, 10) || 0;
    const total = parseInt(station.total_slots, 10) || 0;
    const slots = `${avail}/${total || 1}`;

    if (typeof selStation === 'function') {
      selStation(null, name, addr, type, price, slots);
    }

    // Update booking form with station details
    const stationListEl = document.getElementById('station-list');
    if (stationListEl) {
      stationListEl.innerHTML = `
        <div class="station-card-select" style="
          background:rgba(0,230,118,.1);
          border:2px solid var(--g);
          padding:14px;
          border-radius:10px;
          text-align:center;
        ">
          <div style="font-size:24px;margin-bottom:8px;">⚡</div>
          <h4 style="margin:6px 0;color:var(--g);">${name}</h4>
          <p style="margin:4px 0;font-size:12px;color:var(--tt);">${addr}</p>
          <p style="margin:4px 0;font-size:13px;color:var(--tm);font-weight:600;">✅ Selected — ab date &amp; time chunein</p>
          <p style="margin:6px 0;font-size:12px;color:var(--tt);">
            ${type} • 🔌 ${slots}<br>
            💰 ₹${parseFloat(price || 0).toFixed(2)}/unit
          </p>
        </div>
      `;
    }

    // Navigate to booking page
    const bookNav = document.getElementById('nav-book-btn');
    goPage('book', bookNav || null);
    showToast(`✅ ${name} — ab slot book karein`);
  } catch (error) {
    console.error('Error selecting station:', error);
    showToast('❌ Error selecting station', true);
  }
}

// ═════════════════════════ UI STATE ═════════════════════════

/**
 * Show/hide loading state
 */
function showFindLoadingState(show) {
  const loader = document.getElementById('find-loading-state');
  const results = document.getElementById('find-results-list');
  const empty = document.getElementById('find-empty-state');

  if (show) {
    if (loader) loader.style.display = 'flex';
    if (results) results.style.display = 'none';
    if (empty) empty.style.display = 'none';
  } else {
    if (loader) loader.style.display = 'none';
  }
}

// ═════════════════════════ REAL-TIME UPDATES ═════════════════════════

/**
 * Setup real-time subscription to station changes
 */
function setupFindRealtimeSubscription() {
  try {
    // This would require supabase-js client library for realtime subscriptions
    // For now, we'll use polling mechanism (loadNearbyStationsForCurrentView)
    // which gets called on map idle events

    console.log('ℹ️ Real-time subscriptions configured (polling-based)');
  } catch (error) {
    console.error('Realtime subscription error:', error);
  }
}

// debounce() is provided by script.js

// ═════════════════════════ INITIALIZATION ═════════════════════════

// Initialize when page is viewed
window.addEventListener('load', () => {
  if (document.getElementById('page-find')?.classList.contains('on')) {
    initFindStations();
  }
});

// Also initialize when page becomes visible
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && document.getElementById('page-find')?.classList.contains('on')) {
    if (!findMap) {
      initFindStations();
    } else {
      loadNearbyStationsForCurrentView();
    }
  }
});

/** Used by Book Slot page: same DB + mock + distance logic as Find */
window.fetchNearbyStationsFromDB = fetchNearbyStationsFromDB;
