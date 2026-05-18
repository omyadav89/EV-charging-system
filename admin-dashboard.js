// Admin Dashboard module wrapper
(function (global) {
  global.EVApp = global.EVApp || {};
  global.EVApp.adminDashboard = {
    load: () => typeof global.adminLoadDashboard === 'function' ? global.adminLoadDashboard() : null,
    renderActivity: () => typeof global.adminLoadActivity === 'function' ? global.adminLoadActivity() : null,
    drawCharts: () => typeof global.drawAdminCharts === 'function' ? global.drawAdminCharts() : null
  };
})(window);
