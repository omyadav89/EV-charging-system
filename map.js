function stationDestination() {
  const station = document.getElementById('sum-sta')?.textContent?.trim() || '';
  const address = document.getElementById('sum-addr')?.textContent?.trim() || '';
  return `${station}${address ? `, ${address}` : ''}`;
}

async function openGoogleMapsDirections() {
  const destination = stationDestination();
  if (!destination) {
    if (typeof showToast === 'function') showToast('Select a station first', true);
    return;
  }
  if (!navigator.geolocation) {
    window.open(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}&travelmode=driving`, '_blank');
    return;
  }
  navigator.geolocation.getCurrentPosition((pos) => {
    const origin = `${pos.coords.latitude},${pos.coords.longitude}`;
    const url = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}&travelmode=driving`;
    window.open(url, '_blank');
  }, () => {
    window.open(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}&travelmode=driving`, '_blank');
  });
}

window.EVApp = window.EVApp || {};
window.EVApp.map = { openGoogleMapsDirections, stationDestination };
window.startNav = openGoogleMapsDirections;

export { openGoogleMapsDirections, stationDestination };
export default window.EVApp.map;
