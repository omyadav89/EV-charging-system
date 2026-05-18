import { calcEstimatedCost, getStations, getBookingsByStationAndDate, createStation, createBooking, logAdmin, sanitizeHtml } from './database.js';
import { handlePayment } from './payment.js';

const DEFAULT_SLOTS = ['9:00 AM', '10:00 AM', '11:00 AM', '12:00 PM', '1:00 PM', '2:00 PM', '3:00 PM', '4:00 PM'];

function parseUiDate(label) {
  if (!label || /select a date/i.test(label)) return null;
  const parts = label.trim().split(/\s+/);
  if (parts.length < 3) return null;
  const day = Number(parts[0]);
  const month = parts[1];
  const year = Number(parts[2]);
  const monthIndex = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'].indexOf(month);
  if (Number.isNaN(day) || monthIndex < 0 || Number.isNaN(year)) return null;
  const iso = new Date(year, monthIndex, day).toISOString().slice(0, 10);
  return { iso, display: label };
}

function getSelectedStation() {
  const station = document.getElementById('sum-sta')?.textContent?.trim() || '';
  const address = document.getElementById('sum-addr')?.textContent?.trim() || '';
  const charger = document.querySelectorAll('#page-book .sum-card .sumr')[2]?.querySelector('.sumv')?.textContent?.trim() || 'DC Fast Charging';
  return { station, address, charger };
}

function getSelectedSlot() {
  const slot = document.getElementById('sum-time')?.textContent?.replace(/–.*$/, '')?.trim() || '';
  return slot && !/select slot/i.test(slot) ? slot : null;
}

async function ensureStationRecord() {
  const { station, address, charger } = getSelectedStation();
  if (!station) throw new Error('Select a station first');
  const res = await getStations({ search: station, limit: 1 });
  const existing = res.data?.find?.((row) => row.station_name === station) || res.data?.[0];
  if (existing) return existing;
  const payload = {
    station_name: station,
    address,
    latitude: null,
    longitude: null,
    charger_type: charger,
    total_slots: 8,
    available_slots: 8,
    price_per_unit: calcEstimatedCost(charger, 1),
    status: 'active'
  };
  const created = await createStation(payload);
  return created.data?.[0] || created.data || payload;
}

function syncBookedSlots(bookedTimes = []) {
  const slotEls = [...document.querySelectorAll('#slots-g .slot.free')];
  slotEls.forEach((el) => {
    const label = el.textContent.trim();
    if (bookedTimes.includes(label)) {
      el.classList.remove('free');
      el.classList.add('bkd');
      el.onclick = null;
      el.title = 'Already booked';
    } else {
      el.classList.add('free');
      el.classList.remove('bkd');
      el.title = '';
    }
  });
}

async function refreshAvailableSlots() {
  const dateLabel = document.getElementById('sum-date')?.textContent?.trim();
  const parsed = parseUiDate(dateLabel);
  const station = await ensureStationRecord().catch(() => null);
  if (!parsed || !station?.id) return;
  const result = await getBookingsByStationAndDate(station.id, parsed.iso);
  const bookedTimes = (result.data || []).map((row) => row.booking_time).filter(Boolean);
  syncBookedSlots(bookedTimes);
}

async function confirmBookingFullStack() {
  const selectedDate = document.getElementById('sum-date')?.textContent?.trim();
  const parsed = parseUiDate(selectedDate);
  const selectedSlot = getSelectedSlot();
  const chargerText = document.querySelector('.sumr .sumv')?.textContent?.trim() || 'DC Fast Charging';
  const station = await ensureStationRecord();
  const auth = window.EVApp?.auth?.state;
  const sessionUser = auth?.user || window.EVApp?.authState?.user;

  if (!sessionUser) {
    throw new Error('Please log in first');
  }
  if (!parsed) throw new Error('Please select a valid date');
  if (!selectedSlot) throw new Error('Please select a time slot');

  const existing = await getBookingsByStationAndDate(station.id, parsed.iso);
  const taken = (existing.data || []).some((row) => String(row.booking_time).trim() === selectedSlot && row.booking_status !== 'cancelled');
  if (taken) throw new Error('Selected slot is already booked');

  const estimatedCost = calcEstimatedCost(chargerText, 10);
  const bookingPayload = {
    user_id: sessionUser.id,
    station_id: station.id,
    booking_date: parsed.iso,
    booking_time: selectedSlot,
    charger_type: chargerText,
    estimated_cost: estimatedCost,
    payment_status: 'pending',
    booking_status: 'pending',
    created_at: new Date().toISOString()
  };

  const created = await createBooking(bookingPayload);
  const booking = created.data?.[0] || created.data || bookingPayload;
  const paymentResult = await handlePayment({ booking, amount: estimatedCost, user: sessionUser, method: 'razorpay' });
  await logAdmin(`Booking created: ${booking.id || 'new'} (${paymentResult.status})`);

  const bookingId = booking.id || `EV-${Date.now()}`;
  const receiptHtml = `
    <div style="text-align:center;">
      <div style="font-size:14px;color:var(--tt);margin-bottom:10px;">Booking ID</div>
      <div style="font-size:22px;font-weight:800;color:var(--g);margin-bottom:14px;">${sanitizeHtml(String(bookingId))}</div>
      <div class="sumr"><span class="suml">User</span><span class="sumv">${sanitizeHtml(sessionUser.user_metadata?.full_name || sessionUser.email || '')}</span></div>
      <div class="sumr"><span class="suml">Station</span><span class="sumv">${sanitizeHtml(station.station_name)}</span></div>
      <div class="sumr"><span class="suml">Date</span><span class="sumv">${sanitizeHtml(selectedDate)}</span></div>
      <div class="sumr"><span class="suml">Time</span><span class="sumv">${sanitizeHtml(selectedSlot)}</span></div>
      <div class="sumr"><span class="suml">Charger</span><span class="sumv">${sanitizeHtml(chargerText)}</span></div>
      <div class="sumr"><span class="suml">Amount</span><span class="sumv g">₹${estimatedCost}</span></div>
      <div class="sumr"><span class="suml">Payment</span><span class="sumv">${sanitizeHtml(paymentResult.status)}</span></div>
    </div>`;

  openModal('🎉 Booking Confirmed!', station.station_name, receiptHtml, `
    <button class="mab out" onclick="closeModal()">Close</button>
    <button class="mab pri" onclick="window.print()">Download Receipt</button>
    <button class="mab pri" onclick="goPage('bookings',null);closeModal()">View Bookings</button>
  `);

  if (typeof showToast === 'function') {
    showToast(`✅ Booking confirmed: ${bookingId}`);
  }
  await refreshAvailableSlots();
  return { booking, paymentResult };
}

window.EVApp = window.EVApp || {};
window.EVApp.booking = {
  DEFAULT_SLOTS,
  parseUiDate,
  refreshAvailableSlots,
  confirmBookingFullStack
};

export { DEFAULT_SLOTS, parseUiDate, refreshAvailableSlots, confirmBookingFullStack };
export default window.EVApp.booking;
