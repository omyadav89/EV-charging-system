// Booking Management module wrapper
(function (global) {
  global.EVApp = global.EVApp || {};
  global.EVApp.bookingManagement = {
    load: () => typeof global.adminLoadBookings === 'function' ? global.adminLoadBookings() : null,
    filter: (status, btn) => typeof global.adminFilterBookings === 'function' ? global.adminFilterBookings(status, btn) : null,
    updateStatus: (id, status) => typeof global.adminUpdateBookingStatus === 'function' ? global.adminUpdateBookingStatus(id, status) : null,
    details: (id) => typeof global.adminViewBookingDetails === 'function' ? global.adminViewBookingDetails(id) : null
  };
})(window);
