// Station Management module wrapper
(function (global) {
  global.EVApp = global.EVApp || {};
  global.EVApp.stationManagement = {
    load: () => typeof global.adminLoadStations === 'function' ? global.adminLoadStations() : null,
    openModal: () => typeof global.openStationModal === 'function' ? global.openStationModal() : null,
    save: () => typeof global.adminSaveStation === 'function' ? global.adminSaveStation() : null,
    edit: (id) => typeof global.adminEditStation === 'function' ? global.adminEditStation(id) : null,
    toggleStatus: (id, status) => typeof global.adminToggleStationStatus === 'function' ? global.adminToggleStationStatus(id, status) : null,
    remove: (id) => typeof global.adminDeleteStation === 'function' ? global.adminDeleteStation(id) : null
  };
})(window);
