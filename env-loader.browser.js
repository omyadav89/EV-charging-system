(function(){
  // Browser env loader: reads meta tags named env:KEY and populates window.__ENV
  function normalizeSupabaseProjectUrl(raw){
    var u = String(raw || '').trim().replace(/\/+$/g, '');
    if (!u) return u;
    // User sometimes pastes REST base; app expects project root only (we append /rest/v1, /auth/v1).
    u = u.replace(/\/rest\/v1\/?$/i, '').replace(/\/auth\/v1\/?$/i, '').replace(/\/+$/g, '');
    return u;
  }
  try {
    window.__ENV = window.__ENV || {};
    document.querySelectorAll('meta[name^="env:"]').forEach(function(m){
      var k = m.name.split(':')[1];
      if (!k) return;
      var v = m.content;
      if (k === 'SUPABASE_URL' && v) v = normalizeSupabaseProjectUrl(v);
      window.__ENV[k] = v;
    });
    // Silent on success — keys should not be printed; use `window.__ENV` in console if needed.
  } catch (e) {
    console.warn('env-loader (browser) error', e);
  }
})();
