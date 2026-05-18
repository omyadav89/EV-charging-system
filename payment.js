import { createPayment, updateBooking, logAdmin } from './database.js';

function formatMoney(value) {
  return `₹${Number(value || 0).toLocaleString('en-IN')}`;
}

function ensureRazorpayScript() {
  return new Promise((resolve) => {
    if (window.Razorpay) return resolve(true);
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
}

async function payWithRazorpay({ booking, amount, user }) {
  const ok = await ensureRazorpayScript();
  if (!ok || !window.Razorpay) throw new Error('Razorpay SDK unavailable');
  const key = (window.__ENV && window.__ENV.RAZORPAY_KEY_ID) || '';
  if (!key) throw new Error('Razorpay key missing');

  return new Promise((resolve, reject) => {
    const rzp = new window.Razorpay({
      key,
      amount: Math.round(Number(amount) * 100),
      currency: 'INR',
      name: 'EV CHARGE',
      description: `Booking ${booking.id}`,
      prefill: {
        name: user?.name || user?.user_metadata?.full_name || '',
        email: user?.email || ''
      },
      handler: async function (response) {
        try {
          const paymentRow = {
            booking_id: booking.id,
            user_id: booking.user_id,
            amount,
            payment_method: 'razorpay',
            transaction_id: response.razorpay_payment_id,
            payment_status: 'success',
            created_at: new Date().toISOString()
          };
          await createPayment(paymentRow);
          await updateBooking(booking.id, { payment_status: 'paid', booking_status: 'confirmed' });
          await logAdmin(`Payment success for booking ${booking.id}`);
          resolve({ status: 'success', transaction_id: response.razorpay_payment_id });
        } catch (error) {
          reject(error);
        }
      },
      modal: {
        ondismiss: () => reject(new Error('Payment cancelled'))
      }
    });

    rzp.open();
  });
}

async function payOffline({ booking, amount, method = 'offline' }) {
  const tx = `OFF-${Date.now()}`;
  await createPayment({
    booking_id: booking.id,
    user_id: booking.user_id,
    amount,
    payment_method: method,
    transaction_id: tx,
    payment_status: 'pending',
    created_at: new Date().toISOString()
  });
  await updateBooking(booking.id, { payment_status: 'pending', booking_status: 'confirmed' });
  return { status: 'pending', transaction_id: tx };
}

async function handlePayment({ booking, amount, user, method = 'razorpay' }) {
  if (method === 'razorpay') {
    try {
      return await payWithRazorpay({ booking, amount, user });
    } catch (error) {
      return await payOffline({ booking, amount, method: 'cash' });
    }
  }
  return payOffline({ booking, amount, method });
}

window.EVApp = window.EVApp || {};
window.EVApp.payment = {
  formatMoney,
  handlePayment,
  payWithRazorpay,
  payOffline
};

export { formatMoney, handlePayment, payWithRazorpay, payOffline };
export default window.EVApp.payment;
