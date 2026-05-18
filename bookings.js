// bookings.js — Booking creation, cancellation and overbooking prevention (optimistic)

async function createBooking({user_id, station_id, date, time, duration_minutes, charger_type}){
  // optimistic availability check
  const station = (await DB.fetchStations()).find(s=>String(s.id)===String(station_id));
  if (!station) throw new Error('Station not found');
  if ((station.available_slots||0) <= 0) throw new Error('No slots available');

  // create booking with status 'pending'
  const booking = {
    user_id, station_id, station_name: station.name, date, time, duration_minutes, charger_type, status:'pending', created_at: new Date().toISOString()
  };
  const res = await DB.table('bookings').insert(booking);
  // notify admin via realtime (poller will pick up) — optionally call server webhook
  return res;
}

async function confirmBookingByAdmin(booking_id, approve=true, admin_id=null){
  // Approving should be done server-side in a transaction. Client performs optimistic update.
  const updates = { status: approve ? 'approved' : 'rejected', updated_at: new Date().toISOString(), handled_by: admin_id };
  await DB.table('bookings').update(booking_id, updates);
  // If approved, decrement station.available_slots (server should do this atomically)
  if (approve){
    try{
      const b = await sbTable('bookings').select('station_id').eq('id', booking_id).single();
      if (b){ await sbTable('charging_stations').update({ available_slots: (b.available_slots||0)-1 }).eq('id', b.station_id); }
    }catch(e){console.warn('non-atomic slot decrement skipped',e);}
  }
}

async function cancelBooking(booking_id){
  try{
    await DB.table('bookings').update(booking_id, { status:'cancelled', updated_at:new Date().toISOString() });
    showToast('Booking cancelled');
    return true;
  }catch(e){ showToast('Cancel failed'); return false; }
}

async function viewBooking(id){
  const r = await sbTable('bookings').select('*').eq('id',id).single();
  openModal('Booking', JSON.stringify(r));
}

window.Bookings = { createBooking, confirmBookingByAdmin, cancelBooking, viewBooking };
