// ═══════════════════════════════════════════════════════════════════
// FIND STATIONS - Google Maps Integration for Nearby EV Stations
// ═══════════════════════════════════════════════════════════════════

let googleMap = null;
let googleMarkers = [];
let googlePlacesService = null;
let googleAutocomplete = null;
let findStationsData = [];
let findCurrentUserLocation = null;
let findCurrentSearchLocation = null;

const MOCK_STATIONS = [
  {name: 'GreenTech Station', location: {lat: 28.6139, lng: 77.2090}, price: 12, availability: 'available'},
  {name: 'VoltX Charger', location: {lat: 28.5244, lng: 77.1855}, price: 15, availability: 'available'},
  {name: 'EcoCharge Hub', location: {lat: 28.4595, lng: 77.0266}, price: 10, availability: 'limited'},
  {name: 'FastCharge Pro', location: {lat: 28.7041, lng: 77.1025}, price: 18, availability: 'available'},
  {name: 'EV Haven', location: {lat: 28.6328, lng: 77.2197}, price: 14, availability: 'full'}
];

/**
 * Initialize Google Maps for Find Stations
 */
function initFindStations() {
  try {
    if (document.getElementById('find-map')) {
      const firstInit = !googleMap;
      initializeGoogleMap();
      
      if (firstInit) {
        setTimeout(() => {
          loadNearbyStationsForCurrentView();
        }, 500);
      } else {
        loadNearbyStationsForCurrentView();
      }
    }

    // Search input handler
    const searchInput = document.getElementById('find-location-search');
    if (searchInput && !searchInput.dataset.findWired) {
      searchInput.dataset.findWired = '1';
      searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          runFindLocationSearch();
        }
      });
      
      // Auto-complete setup
      if (window.google && window.google.maps && window.google.maps.places) {
        googleAutocomplete = new window.google.maps.places.Autocomplete(searchInput, {
          componentRestrictions: {country: 'in'},
          types: ['(cities)']
        });
        
        googleAutocomplete.addListener('place_changed', () => {
          const place = googleAutocomplete.getPlace();
          if (!place || !place.geometry) return;
          
          const lat = place.geometry.location.lat();
          const lng = place.geometry.location.lng();
          findCurrentSearchLocation = {lat, lng, name: place.formatted_address};
          
          setGoogleMapCenter(lat, lng, 13);
          loadNearbyStationsForCurrentView();
        });
      }
    }

    console.log('✓ Find Stations initialized with Google Maps');
  } catch (e) {
    console.error('Find Stations init error:', e);
  }
}

/**
 * Initialize Google Map
 */
function initializeGoogleMap() {
  if (googleMap) return;

  const container = document.getElementById('find-map');
  if (!container) return;

  // Create map centered on Delhi, India
  googleMap = new window.google.maps.Map(container, {
    zoom: 12,
    center: {lat: 28.6139, lng: 77.2090},
    mapTypeId: window.google.maps.MapTypeId.ROADMAP,
    fullscreenControl: false,
    zoomControl: true,
    mapTypeControl: false,
    streetViewControl: false
  });

  // Add map event listeners
  googleMap.addListener('idle', debounce(() => {
    loadNearbyStationsForCurrentView();
  }, 1000));

  console.log('✓ Google Map initialized');
}

/**
 * Set map center and zoom
 */
function setGoogleMapCenter(lat, lng, zoom = 12) {
  if (!googleMap) return;
  googleMap.setCenter({lat, lng});
  googleMap.setZoom(zoom);
}

/**
 * Run location search
 */
async function runFindLocationSearch() {
  const inp = document.getElementById('find-location-search');
  const q = (inp && inp.value) ? inp.value.trim() : '';
  
  if (!q || q.length < 2) {
    showToast('Kam se kam 2 characters likho', true);
    return;
  }
  
  // If autocomplete didn't trigger, try geocoding
  if (!findCurrentSearchLocation) {
    await geocodeLocationGoogle(q);
  } else {
    loadNearbyStationsForCurrentView();
  }
}

window.runFindLocationSearch = runFindLocationSearch;

/**
 * Apply quick city search
 */
function applyFindQuickCity(label) {
  const inp = document.getElementById('find-location-search');
  if (inp) inp.value = label;
  runFindLocationSearch();
}

window.applyFindQuickCity = applyFindQuickCity;

/**
 * Geocode location using Google Geocoding API
 */
async function geocodeLocationGoogle(query) {
  if (!window.google || !window.google.maps || !window.google.maps.Geocoder) {
    showToast('❌ Google Maps not ready', true);
    return;
  }

  const geocoder = new window.google.maps.Geocoder();
  
  geocoder.geocode({address: query, componentRestrictions: {country: 'IN'}}, (results, status) => {
    if (status === 'OK' && results.length > 0) {
      const place = results[0];
      const lat = place.geometry.location.lat();
      const lng = place.geometry.location.lng();
      
      findCurrentSearchLocation = {lat, lng, name: place.formatted_address};
      setGoogleMapCenter(lat, lng, 13);
      loadNearbyStationsForCurrentView();
      showToast(`📍 ${place.formatted_address}`);
    } else {
      showToast('❌ Location nahi mila', true);
    }
  });
}

/**
 * Get user's current GPS location
 */
function useMyLocationToFindStations() {
  if (!navigator.geolocation) {
    showToast('❌ Geolocation not supported', true);
    return;
  }

  const loader = document.getElementById('find-loading-indicator');
  if (loader) loader.style.display = 'block';

  navigator.geolocation.getCurrentPosition(
    (position) => {
      const lat = position.coords.latitude;
      const lng = position.coords.longitude;
      
      findCurrentUserLocation = {lat, lng};
      setGoogleMapCenter(lat, lng, 13);
      
      loadNearbyStationsForCurrentView();
      showToast('📍 Current location detected');
      
      if (loader) loader.style.display = 'none';
    },
    (error) => {
      showToast('❌ Location access denied', true);
      if (loader) loader.style.display = 'none';
    }
  );
}

window.useMyLocationToFindStations = useMyLocationToFindStations;

/**
 * Load nearby stations for current map view
 */
async function loadNearbyStationsForCurrentView() {
  if (!googleMap) return;

  const center = googleMap.getCenter();
  const zoom = googleMap.getZoom();
  
  // Calculate radius based on zoom level (rough estimate)
  const radiusKm = Math.max(2, Math.min(50, 50 / Math.pow(2, zoom - 10)));
  
  findStationsData = await fetchNearbyStationsFromDB(center.lat(), center.lng(), radiusKm);
  
  displayStationsOnGoogleMap(findStationsData);
}

/**
 * Fetch nearby stations from database or use mock data
 */
async function fetchNearbyStationsFromDB(centerLat, centerLng, radiusKm) {
  try {
    const token = getAccessToken();
    
    if (!token) {
      return MOCK_STATIONS;
    }

    const response = await fetch(
      `https://dqizypvphrlyqqpuhgbs.supabase.co/rest/v1/charging_stations?` +
      `select=*&` +
      `latitude=gte.${centerLat - (radiusKm / 111)}&` +
      `latitude=lte.${centerLat + (radiusKm / 111)}&` +
      `longitude=gte.${centerLng - (radiusKm / (111 * Math.cos(centerLat * Math.PI / 180)))}&` +
      `longitude=lte.${centerLng + (radiusKm / (111 * Math.cos(centerLat * Math.PI / 180)))}&` +
      `limit=50`,
      {
        headers: {
          'Authorization': `Bearer ${token}`,
          'apikey': 'sb_publishable_hoPrUqauw7fPUi_eV9T2iQ_PcTUndHE'
        }
      }
    );

    if (!response.ok) {
      return MOCK_STATIONS;
    }

    const data = await response.json();
    
    if (!Array.isArray(data) || data.length === 0) {
      return MOCK_STATIONS;
    }

    return data.map(station => ({
      id: station.id,
      name: station.name,
      location: {lat: station.latitude, lng: station.longitude},
      price: station.price_per_unit || 12,
      availability: station.availability_status || 'available',
      address: station.address
    }));
    
  } catch (e) {
    console.warn('DB fetch failed, using mock data:', e);
    return MOCK_STATIONS;
  }
}

/**
 * Display stations on Google Map with markers
 */
function displayStationsOnGoogleMap(stations) {
  // Clear old markers
  googleMarkers.forEach(marker => marker.setMap(null));
  googleMarkers = [];

  if (!stations || stations.length === 0) {
    document.getElementById('find-results-count').textContent = '0';
    return;
  }

  // Add markers for each station
  stations.forEach((station, index) => {
    const marker = new window.google.maps.Marker({
      position: station.location,
      map: googleMap,
      title: station.name,
      animation: window.google.maps.Animation.DROP
    });

    // Info window
    const infoContent = `
      <div style="padding:12px; font-family: sans-serif;">
        <h3 style="margin:0 0 8px 0; font-size:16px;">${station.name}</h3>
        <p style="margin:4px 0; font-size:13px;">₹${station.price}/unit</p>
        <p style="margin:4px 0; font-size:12px; color:#666;">${station.address || 'Location'}</p>
        <p style="margin:8px 0; font-size:12px; font-weight:bold;">
          Status: <span style="color:${station.availability === 'available' ? 'green' : 'orange'}">${station.availability}</span>
        </p>
        <button onclick="goToBookingFromStation('${station.name}')" style="
          margin-top:8px; padding:8px 12px; background:#00d4ff; color:#000; border:none; 
          border-radius:4px; cursor:pointer; font-weight:bold; width:100%;
        ">Book Now</button>
      </div>
    `;

    const infoWindow = new window.google.maps.InfoWindow({
      content: infoContent
    });

    marker.addListener('click', () => {
      // Close other info windows
      googleMarkers.forEach(m => {
        if (m.infoWindow) m.infoWindow.close();
      });
      
      infoWindow.open(googleMap, marker);
      marker.infoWindow = infoWindow;
    });

    googleMarkers.push(marker);
  });

  document.getElementById('find-results-count').textContent = stations.length;

  // Fit map bounds to all markers
  if (googleMarkers.length > 0) {
    const bounds = new window.google.maps.LatLngBounds();
    googleMarkers.forEach(marker => bounds.extend(marker.getPosition()));
    googleMap.fitBounds(bounds, {padding: 100});
  }
}

/**
 * Go to booking from station
 */
function goToBookingFromStation(stationName) {
  // Store selected station
  localStorage.setItem('selectedStation', stationName);
  
  // Go to booking page
  goPage('book', document.getElementById('nav-book-btn'));
  
  showToast(`✅ ${stationName} selected for booking`);
}

window.goToBookingFromStation = goToBookingFromStation;

/**
 * Map zoom controls
 */
function findMapZoomIn() {
  if (googleMap) googleMap.setZoom(googleMap.getZoom() + 1);
}

function findMapZoomOut() {
  if (googleMap) googleMap.setZoom(Math.max(googleMap.getZoom() - 1, 3));
}

function findMapCenter() {
  if (googleMarkers.length > 0) {
    const bounds = new window.google.maps.LatLngBounds();
    googleMarkers.forEach(marker => bounds.extend(marker.getPosition()));
    googleMap.fitBounds(bounds, {padding: 100});
  }
}

window.findMapZoomIn = findMapZoomIn;
window.findMapZoomOut = findMapZoomOut;
window.findMapCenter = findMapCenter;

/**
 * Utility function
 */
function debounce(func, wait) {
  let timeout;
  return function(...args) {
    clearTimeout(timeout);
    timeout = setTimeout(() => func(...args), wait);
  };
}

/**
 * Toggle a filter value
 */
function toggleFindFilter(element, filterType) {
  element.classList.toggle('on');
  updateFindFiltersFromUI();
  loadNearbyStationsForCurrentView();
}

window.toggleFindFilter = toggleFindFilter;

/**
 * Update active filters from UI
 */
function updateFindFiltersFromUI() {
  const chargerChips = document.querySelectorAll('#page-find [data-filter]:not([data-filter="available"]):not([data-filter="limited"]):not([data-filter="full"])');
  const selectedChargerTypes = Array.from(chargerChips)
    .filter(el => el.classList.contains('on'))
    .map(el => el.dataset.filter);

  const availChips = document.querySelectorAll('#page-find [data-filter="available"], #page-find [data-filter="limited"], #page-find [data-filter="full"]');
  const selectedAvailability = Array.from(availChips)
    .filter(el => el.classList.contains('on'))
    .map(el => el.dataset.filter);

  const distanceSlider = document.getElementById('find-distance-slider');
  const priceSlider = document.getElementById('find-price-slider');
  
  return {
    distance: distanceSlider ? parseInt(distanceSlider.value) || 10 : 10,
    chargerTypes: selectedChargerTypes.length ? selectedChargerTypes : [],
    availability: selectedAvailability.length ? selectedAvailability : ['available', 'limited', 'full'],
    maxPrice: priceSlider ? parseInt(priceSlider.value) || 500 : 500
  };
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

window.applyFindFilters = applyFindFilters;

/**
 * Update distance display
 */
function updateFindDistanceDisplay(input) {
  const value = input.value;
  document.getElementById('find-distance-display').textContent = value;
  loadNearbyStationsForCurrentView();
}

window.updateFindDistanceDisplay = updateFindDistanceDisplay;

/**
 * Update price display
 */
function updateFindPriceDisplay(input) {
  const value = input.value;
  document.getElementById('find-price-display').textContent = value;
  loadNearbyStationsForCurrentView();
}

window.updateFindPriceDisplay = updateFindPriceDisplay;

/**
 * Sort stations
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
    }
  });

  results.innerHTML = '';
  cards.forEach(card => results.appendChild(card));
  showToast(`✅ Sorted by ${sortBy}`);
}

window.sortFindStations = sortFindStations;

// Export for use in bookings page
window.fetchNearbyStationsFromDB = fetchNearbyStationsFromDB;
