// Activar un plugin desde el navegador, para cuando el plugin no logra conectar.
// Esta página no decide nada: pide a /api/plugin/activate con el equipo y el desafío que hizo el plugin, y le devuelve la
// respuesta YA FIRMADA por el servidor. El plugin comprueba esa firma; cambiar algo aquí solo hace que el código no sirva.
(() => {
  const $ = (id) => document.getElementById(id);
  const enc = (t) => btoa(String.fromCharCode(...new TextEncoder().encode(t))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const dec = (c) => new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(c.replace(/-/g, '+').replace(/_/g, '/')), (x) => x.charCodeAt(0)));
  let req = null;

  function read(text) {
    const m = String(text || '').replace(/\s+/g, '').match(/OFR1\.([A-Za-z0-9_-]{20,1500})/);
    if (!m) return null;
    try {
      const o = JSON.parse(dec(m[1]));
      const ok = [o.p, o.h, o.n].every((v) => typeof v === 'string' && v.length > 0 && v.length < 300);
      return ok ? { p: o.p, h: o.h, n: o.n, m: typeof o.m === 'string' ? o.m : '' } : null;
    } catch { return null; }
  }
  function show(r) {
    req = r;
    document.querySelectorAll('.plug').forEach((e) => { e.textContent = r ? r.p : 'tu plugin'; });
    $('pc').hidden = !r;
    $('pcName').textContent = r ? (r.m || 'tu computadora') : '';
  }

  // El código viaja detrás del # (no llega al servidor ni a sus registros). Se quita de la barra al leerlo.
  function fromLink() {
    if (!location.hash) return;
    const r = read(location.hash);
    history.replaceState(null, '', location.pathname);
    if (r) { show(r); $('reqBox').hidden = true; $('s1').hidden = false; $('s2').hidden = true; $('msg').textContent = ''; $('key').focus(); }
  }
  fromLink();
  addEventListener('hashchange', fromLink);
  $('req').addEventListener('input', () => { show(read($('req').value)); $('msg').textContent = ''; });

  const TEXT = {
    not_found: 'No encuentro esa clave. Cópiala tal cual del correo de tu compra.',
    revoked: 'Esa clave está desactivada. Escríbeme y lo vemos.',
    expired: 'Esa licencia o prueba ya expiró.',
    device_limit: 'Esa clave ya está en su máximo de computadoras. Escríbeme y lo vemos.',
    trial_used: 'Esta computadora ya usó su prueba gratis.'
  };

  $('f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fail = (t) => { $('msg').textContent = t; };
    fail('');
    if (!req) return fail('Falta el código de tu plugin. En el plugin toca Abrir página o Copiar enlace.');
    const key = $('key').value.trim().toUpperCase();
    if (!/[A-Z]+-(FULL|TRIAL|SUB)-[A-Z0-9]{4,8}-[A-Z0-9]{4,8}/.test(key)) { $('key').focus(); return fail('Revisa tu clave. Se ve así: DRAW-FULL-XXXXXXXX-XXXXXXXX'); }
    const b = $('go'); b.disabled = true; b.textContent = 'Revisando tu clave…';
    try {
      const r = await fetch('/api/plugin/activate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit', referrerPolicy: 'no-referrer',
        body: JSON.stringify({ serial_key: key, hwid: req.h, device_name: req.m, plugin_name: req.p, nonce: req.n })
      });
      const d = await r.json().catch(() => null);
      if (!d) return fail('El servidor no respondió bien. Prueba en un minuto.');
      if (!r.ok || !d.success) return fail(TEXT[d.code] || (r.status < 500 && d.error) || 'El servidor no respondió bien. Prueba en un minuto.');
      if (!/^[0-9a-f]{128}$/.test(d.signature_v2 || '') || d.nonce !== req.n) return fail('El servidor no devolvió el código. Escríbeme y lo vemos.');
      $('out').value = 'OFA1.' + enc([d.serial_key, d.license_type, d.expires_at, d.server_time, d.signature_v2].join('|'));
      $('key').value = '';
      $('s1').hidden = true; $('s2').hidden = false; $('ok').focus();
    } catch { fail('No pude conectar. Revisa tu internet y prueba otra vez.'); }
    finally { b.disabled = false; b.textContent = 'Activar'; }
  });

  $('copy').addEventListener('click', async () => {
    const o = $('out'), b = $('copy'); let ok = false;
    try { await navigator.clipboard.writeText(o.value); ok = true; } catch { o.focus(); o.select(); try { ok = document.execCommand('copy'); } catch { /* queda seleccionado */ } }
    b.textContent = ok ? 'Copiado. Ahora pégalo en el plugin' : 'Cópialo a mano: ya está seleccionado';
    setTimeout(() => { b.textContent = 'Copiar código'; }, 4000);
  });
})();
