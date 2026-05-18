import client from './supabaseApi.js';

// Create a floating demo button & panel
(function(){
  function qs(sel){ return document.querySelector(sel); }

  const btn = document.createElement('button');
  btn.textContent = 'DB Demo';
  btn.style.position = 'fixed';
  btn.style.right = '18px';
  btn.style.bottom = '18px';
  btn.style.zIndex = 99999;
  btn.style.padding = '10px 14px';
  btn.style.borderRadius = '10px';
  btn.style.background = 'linear-gradient(90deg,#00d9ff,#9b00ff)';
  btn.style.color = '#041121';
  btn.style.fontWeight = '700';
  btn.style.cursor = 'pointer';
  btn.style.boxShadow = '0 8px 30px rgba(155,0,255,.12)';

  const panel = document.createElement('div');
  panel.style.position = 'fixed';
  panel.style.right = '18px';
  panel.style.bottom = '70px';
  panel.style.zIndex = 99999;
  panel.style.width = '360px';
  panel.style.maxHeight = '60vh';
  panel.style.overflow = 'auto';
  panel.style.background = 'rgba(6,18,31,0.9)';
  panel.style.border = '1px solid rgba(255,255,255,0.04)';
  panel.style.borderRadius = '12px';
  panel.style.backdropFilter = 'blur(6px)';
  panel.style.padding = '12px';
  panel.style.color = 'white';
  panel.style.display = 'none';

  const title = document.createElement('div');
  title.textContent = 'Supabase Demo — users table';
  title.style.fontWeight = '800';
  title.style.marginBottom = '8px';
  panel.appendChild(title);

  const info = document.createElement('div');
  info.style.fontSize = '12px';
  info.style.color = 'rgba(255,255,255,.7)';
  info.textContent = 'Click Fetch to list up to 10 users (demo). Uses window.__ENV for config.';
  panel.appendChild(info);

  const actions = document.createElement('div');
  actions.style.display = 'flex';
  actions.style.gap = '8px';
  actions.style.margin = '10px 0';

  const fetchBtn = document.createElement('button');
  fetchBtn.textContent = 'Fetch';
  fetchBtn.style.flex = '1';
  fetchBtn.style.padding = '8px';
  fetchBtn.style.borderRadius = '8px';
  fetchBtn.style.border = 'none';
  fetchBtn.style.cursor = 'pointer';
  fetchBtn.style.background = '#00d9ff';
  fetchBtn.style.color = '#041121';
  fetchBtn.onclick = async function(){
    list.innerHTML = 'Loading...';
    try{
      const res = await client.getAll('users',{ select: '*', query: { limit: 10 } });
      if(res.error){ list.innerHTML = '<div style="color:#ff8a80">Error: '+(res.error.message||JSON.stringify(res.error))+'</div>'; return; }
      if(!res.data || !res.data.length){ list.innerHTML = '<div style="color:rgba(255,255,255,.6)">No users found</div>'; return; }
      list.innerHTML = '';
      res.data.forEach(u=>{
        const r = document.createElement('div');
        r.style.padding = '8px';
        r.style.borderBottom = '1px dashed rgba(255,255,255,.04)';
        r.innerHTML = `<div style="font-weight:700">${u.name||u.full_name||u.email||('User '+(u.id||''))}</div><div style="font-size:12px;color:rgba(255,255,255,.6)">${u.email||''}</div>`;
        list.appendChild(r);
      });
    }catch(e){ list.innerHTML = '<div style="color:#ff8a80">Fetch error</div>'; }
  };

  const clearBtn = document.createElement('button');
  clearBtn.textContent = 'Clear';
  clearBtn.style.flex = '1';
  clearBtn.style.padding = '8px';
  clearBtn.style.borderRadius = '8px';
  clearBtn.style.border = '1px solid rgba(255,255,255,.06)';
  clearBtn.style.background = 'transparent';
  clearBtn.style.color = 'white';
  clearBtn.onclick = function(){ list.innerHTML = ''; };

  actions.appendChild(fetchBtn);
  actions.appendChild(clearBtn);
  panel.appendChild(actions);

  const list = document.createElement('div');
  panel.appendChild(list);

  btn.onclick = function(){ panel.style.display = panel.style.display === 'none' ? 'block' : 'none'; };

  document.body.appendChild(btn);
  document.body.appendChild(panel);

  // quick auto-fetch if env present
  try{
    if(window.__ENV && (window.__ENV.SUPABASE_URL || window.__ENV.SUPABASE_KEY)){
      // don't auto-fetch; leave to user
    }
  }catch(e){ }
})();
