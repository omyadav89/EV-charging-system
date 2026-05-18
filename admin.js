// admin.js — legacy shim; main admin UI + Supabase loads live in admin-management.js + script.js initAdmin.
// Previously this file redefined initAdmin with a non-existent sbTable() chain API and invalid module syntax.
window.admin = window.admin || {};
