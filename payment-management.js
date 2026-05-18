// Payment Management module wrapper
(function (global) {
  global.EVApp = global.EVApp || {};
  global.EVApp.paymentManagement = {
    load: () => typeof global.adminLoadPayments === 'function' ? global.adminLoadPayments() : null,
    filter: (status, btn) => typeof global.adminFilterPayments === 'function' ? global.adminFilterPayments(status, btn) : null
  };
})(window);
