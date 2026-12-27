// Activar un plugin desde el navegador, para cuando el plugin no logra conectar.
// Esta página no decide nada: pide a /api/plugin/activate con el equipo y el desafío que hizo el plugin, y le devuelve la
// respuesta YA FIRMADA por el servidor. El plugin comprueba esa firma; cambiar algo aquí solo hace que el código no sirva.
(() => {
  const $ = (id) => document.getElementById(id);
  const enc = (t) => btoa(String.fromCharCode(...new TextEncoder().encode(t))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const dec = (c) => new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(c.replace(/-/g, '+').replace(/_/g, '/')), (x) => x.charCodeAt(0)));
  let req = null;

  // Español es el original; el plugin abre la página con ?lang=en cuando está en inglés.
  const EN = {
    'Activar tu plugin | OFFSZN': 'Activate your plugin | OFFSZN', 'Activa': 'Activate', 'tu plugin': 'your plugin', 'tu computadora': 'your computer',
    'Pon tu clave y te doy un código para pegar en el plugin.': 'Enter your key and you get a code to paste in the plugin.', 'Código de tu plugin': 'Your plugin’s code',
    'Se activa en esta computadora:': 'It activates on this computer:', 'Tu clave de licencia': 'Your license key', 'Activar': 'Activate',
    'Clave correcta. Falta un paso': 'Your key works. One step left', 'Copia este código y pégalo en': 'Copy this code and paste it in', 'Tu código de activación': 'Your activation code', 'Copiar código': 'Copy code',
    'Vuelve a tu DAW.': 'Go back to your DAW.', 'En el paso 2 del plugin, toca Pegar.': 'In step 2 of the plugin, click Paste.', 'Toca Activar.': 'Click Activate.', 'Solo sirve en esa computadora y una sola vez.': 'It only works on that computer, and only once.',
    '¿Algo no sale? Escríbeme a': 'Something not working? Write to me at',
    'No encuentro esa clave. Cópiala tal cual del correo de tu compra.': 'I can’t find that key. Copy it exactly as it is in your purchase email.', 'Esa clave está desactivada. Escríbeme y lo vemos.': 'That key is turned off. Write to me and we’ll sort it out.', 'Esa licencia o prueba ya expiró.': 'That license or trial has expired.',
    'Esa clave ya está en su máximo de computadoras. Escríbeme y lo vemos.': 'That key is already on its maximum number of computers. Write to me and we’ll sort it out.', 'Esta computadora ya usó su prueba gratis.': 'This computer already used its free trial.',
    'Falta el código de tu plugin. En el plugin toca Abrir página o Copiar enlace.': 'Your plugin’s code is missing. In the plugin, click Open page or Copy link.', 'Revisa tu clave. Se ve así: DRAW-FULL-XXXXXXXX-XXXXXXXX': 'Check your key. It looks like this: DRAW-FULL-XXXXXXXX-XXXXXXXX',
    'Revisando tu clave…': 'Checking your key…', 'El servidor no respondió bien. Prueba en un minuto.': 'The server didn’t answer properly. Try again in a minute.', 'El servidor no devolvió el código. Escríbeme y lo vemos.': 'The server didn’t return the code. Write to me and we’ll sort it out.',
    'No pude conectar. Revisa tu internet y prueba otra vez.': 'Couldn’t connect. Check your internet and try again.', 'Copiado. Ahora pégalo en el plugin': 'Copied. Now paste it in the plugin', 'Cópialo a mano: ya está seleccionado': 'Copy it by hand: it’s already selected'
  };
  let lang = new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'es';
  const tr = (s) => (lang === 'en' && EN[s]) || s;
  const fixed = [...document.querySelectorAll('[data-t]')].map((e) => [e, e.textContent]);
  let said = '';
  const say = (t) => { said = t; $('msg').textContent = tr(t); };
  function paint() {
    document.documentElement.lang = lang; document.title = tr('Activar tu plugin | OFFSZN');
    fixed.forEach(([e, t]) => { e.textContent = tr(t); });
    $('lang').textContent = lang === 'en' ? 'Español' : 'English'; $('lang').lang = lang === 'en' ? 'es' : 'en';
    say(said); show(req);
  }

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
    document.querySelectorAll('.plug').forEach((e) => { e.textContent = r ? r.p : tr('tu plugin'); });
    $('pc').hidden = !r;
    $('pcName').textContent = r ? (r.m || tr('tu computadora')) : '';
  }

  // El código viaja detrás del # (no llega al servidor ni a sus registros). Se quita de la barra al leerlo.
  function fromLink() {
    if (!location.hash) return;
    const r = read(location.hash);
    history.replaceState(null, '', location.pathname + location.search);
    if (r) { show(r); $('reqBox').hidden = true; $('s1').hidden = false; $('s2').hidden = true; say(''); $('key').focus(); }
  }
  paint();
  fromLink();
  $('lang').addEventListener('click', () => { lang = lang === 'en' ? 'es' : 'en'; paint(); });
  addEventListener('hashchange', fromLink);
  $('req').addEventListener('input', () => { show(read($('req').value)); say(''); });

  const TEXT = {
    not_found: 'No encuentro esa clave. Cópiala tal cual del correo de tu compra.',
    revoked: 'Esa clave está desactivada. Escríbeme y lo vemos.',
    expired: 'Esa licencia o prueba ya expiró.',
    device_limit: 'Esa clave ya está en su máximo de computadoras. Escríbeme y lo vemos.',
    trial_used: 'Esta computadora ya usó su prueba gratis.'
  };

  $('f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fail = say;
    fail('');
    if (!req) return fail('Falta el código de tu plugin. En el plugin toca Abrir página o Copiar enlace.');
    const key = $('key').value.trim().toUpperCase();
    if (!/[A-Z]+-(FULL|TRIAL|SUB)-[A-Z0-9]{4,8}-[A-Z0-9]{4,8}/.test(key)) { $('key').focus(); return fail('Revisa tu clave. Se ve así: DRAW-FULL-XXXXXXXX-XXXXXXXX'); }
    const b = $('go'); b.disabled = true; b.textContent = tr('Revisando tu clave…');
    try {
      const r = await fetch('/api/plugin/activate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit', referrerPolicy: 'no-referrer',
        body: JSON.stringify({ serial_key: key, hwid: req.h, device_name: req.m, plugin_name: req.p, nonce: req.n })
      });
      const d = await r.json().catch(() => null);
      if (!d) return fail('El servidor no respondió bien. Prueba en un minuto.');
      if (!r.ok || !d.success) return fail(TEXT[d.code] || (lang === 'es' && r.status < 500 && d.error) || 'El servidor no respondió bien. Prueba en un minuto.');
      if (!/^[0-9a-f]{128}$/.test(d.signature_v2 || '') || d.nonce !== req.n) return fail('El servidor no devolvió el código. Escríbeme y lo vemos.');
      $('out').value = 'OFA1.' + enc([d.serial_key, d.license_type, d.expires_at, d.server_time, d.signature_v2].join('|'));
      $('key').value = '';
      $('s1').hidden = true; $('s2').hidden = false; $('ok').focus();
    } catch { fail('No pude conectar. Revisa tu internet y prueba otra vez.'); }
    finally { b.disabled = false; b.textContent = tr('Activar'); }
  });

  $('copy').addEventListener('click', async () => {
    const o = $('out'), b = $('copy'); let ok = false;
    try { await navigator.clipboard.writeText(o.value); ok = true; } catch { o.focus(); o.select(); try { ok = document.execCommand('copy'); } catch { /* queda seleccionado */ } }
    b.textContent = tr(ok ? 'Copiado. Ahora pégalo en el plugin' : 'Cópialo a mano: ya está seleccionado');
    setTimeout(() => { b.textContent = tr('Copiar código'); }, 4000);
  });
})();
