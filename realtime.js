// realtime.js — lightweight realtime subscriptions with polling fallback
// If the project has a dedicated realtime client, replace poller with that implementation.

const Realtime = (function(){
  const pollers = {};

  function subscribePoll(key, fn, interval=5000){
    if (pollers[key]) return; // already subscribed
    let last = null;
    pollers[key] = setInterval(async ()=>{
      try{
        const res = await (typeof sbTable==='function' ? sbTable(key).select('*').order('updated_at',{ascending:false}).limit(50) : DB.table(key).select('*'));
        const head = Array.isArray(res) && res[0] ? JSON.stringify(res[0]) : null;
        if (head !== last){ last = head; fn(res); }
      }catch(e){ console.warn('realtime poll error',e); }
    }, interval);
  }

  function unsubscribe(key){
    if (pollers[key]){ clearInterval(pollers[key]); delete pollers[key]; }
  }

  // small facade: events = 'bookings' | 'payments' | 'charging_sessions' | 'feedback'
  return { subscribePoll, unsubscribe };
})();

window.Realtime = Realtime;
