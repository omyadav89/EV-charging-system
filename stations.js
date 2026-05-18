// stations.js — Station management helpers for admin and user views

async function saveStationAdmin(st){
  if (!st.id){
    st.created_at = new Date().toISOString();
    return DB.table('charging_stations').insert(st);
  }
  st.updated_at = new Date().toISOString();
  return DB.table('charging_stations').update(st.id, st);
}

async function deleteStationAdmin(station_id){
  return DB.table('charging_stations').delete(station_id);
}

async function fetchStationsAdmin(){
  return DB.fetchStations();
}

window.Stations = { saveStationAdmin, deleteStationAdmin, fetchStationsAdmin };
