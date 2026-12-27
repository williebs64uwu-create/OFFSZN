/**
 * OFFSZN · tarjeta internacional con Polar (Easy Mix y otras páginas de plugin).
 * Uso en la página: antes de este script define window.POLAR_SLUG = 'easy-mix' (slug del catálogo del servidor).
 *   - window.polarGate  → Promise<boolean>: true solo si el servidor tiene Polar listo para ese producto (?polar=0 lo apaga, ?polar=1 lo fuerza).
 *   - Un botón con id="polar-pay-btn" (display:none) se muestra cuando la puerta abre y abre la ventana de pago de Polar.
 *   - window.polarApplyGeo({ PE: 'id-del-boton-yape', ... }) deja visible solo el método local del país del visitante.
 * Los datos de tarjeta nunca pasan por la página: los escribe el cliente dentro de la ventana de Polar.
 */
(function () {
    const slug = window.POLAR_SLUG;
    const q = new URLSearchParams(window.location.search);
    window.polarGate = (function () {
        if (!slug || q.get('polar') === '0') return Promise.resolve(false);
        if (q.get('polar') === '1') return Promise.resolve(true);
        return fetch('/api/polar-test/config', { cache: 'no-store' }).then((r) => r.json())
            .then((c) => Boolean(c && c.live && c.public && (c.products || []).some((p) => p.slug === slug))).catch(() => false);
    })();

    function loadEmbed() {
        return new Promise((resolve, reject) => {
            if (window.Polar && window.Polar.EmbedCheckout) return resolve();
            const sc = document.createElement('script');
            sc.src = 'https://cdn.jsdelivr.net/npm/@polar-sh/checkout@0.6.0/dist/embed.global.js';
            sc.onload = resolve; sc.onerror = reject; document.head.appendChild(sc);
        });
    }

    // El pago se prepara apenas carga la página (sesión + script de Polar), así al tocar el botón abre al instante.
    // Una sesión de Polar dura ~1 hora: si ya pasaron 45 min, se pide otra.
    let prepared = null; let preparedAt = 0;
    function prepare() {
        if (prepared && Date.now() - preparedAt < 45 * 60 * 1000) return prepared;
        preparedAt = Date.now();
        prepared = fetch('/api/polar-test/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ product: slug }) })
            .then(async (r) => { const d = await r.json(); if (!r.ok || !d.url) throw new Error(d.error || 'No se pudo crear el pago'); return d; });
        prepared.catch(() => { prepared = null; }); // si falla, al tocar se intenta de nuevo
        return prepared;
    }
    window.polarPrepare = function () { prepare(); loadEmbed().catch(() => {}); };

    window.payWithPolar = async function () {
        const btn = document.getElementById('polar-pay-btn');
        const label = btn ? btn.querySelector('[data-label]') : null; const old = label ? label.textContent : '';
        const reset = () => { if (btn) btn.disabled = false; if (label) label.textContent = old; };
        if (btn) btn.disabled = true;
        const slow = setTimeout(() => { if (label) label.textContent = 'Abriendo…'; }, 400); // solo si tarda
        try {
            const d = await prepare();
            prepared = null; // cada sesión se usa una vez
            try {
                await loadEmbed();
                const co = await window.Polar.EmbedCheckout.create(d.url, { theme: 'dark' });
                clearTimeout(slow); reset();
                co.addEventListener('close', () => { reset(); window.polarPrepare(); }); // deja otra lista por si vuelve a tocar
            } catch (embedErr) {
                window.location.href = d.url; // si el embebido no abre, seguimos en la página de Polar
            }
        } catch (e) {
            clearTimeout(slow); reset();
            alert(e.message || 'Error al iniciar el pago');
        }
    };

    window.polarApplyGeo = function (map) {
        const ids = Object.values(map);
        const done = (c) => {
            const show = c && map[c] ? [map[c]] : (c ? [] : ids); // país desconocido → mostrar todos (no perder ventas)
            ids.forEach((id) => { const el = document.getElementById(id); if (el) el.style.display = show.includes(id) ? '' : 'none'; });
        };
        const forced = (q.get('country') || '').toUpperCase();
        if (/^[A-Z]{2}$/.test(forced)) return done(forced);
        fetch('/api/geo', { cache: 'no-store' }).then((r) => r.json()).then((d) => done(d && /^[A-Z]{2}$/.test(d.country || '') ? d.country : null)).catch(() => done(null));
    };

    document.addEventListener('DOMContentLoaded', () => {
        Promise.resolve(window.polarGate).then((on) => {
            if (!on) return;
            const btn = document.getElementById('polar-pay-btn');
            if (btn) { btn.style.display = 'flex'; btn.addEventListener('click', window.payWithPolar); window.polarPrepare(); }
            // PayPal queda como un solo botón: sin el cuadro blanco alto de alrededor
            const st = document.createElement('style');
            st.textContent = '#plugin-paypal-button-container{background:transparent!important;padding:0!important;box-shadow:none!important;min-height:0!important;margin:0 0 12px!important;border-radius:10px!important;overflow:hidden}';
            document.head.appendChild(st);
            if (window.POLAR_GEO_MAP) window.polarApplyGeo(window.POLAR_GEO_MAP);
        });
        if (q.get('polar') === 'success') {
            const bar = document.createElement('div');
            bar.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:99999;background:#166534;color:#fff;text-align:center;padding:14px 16px;font:600 15px/1.4 system-ui,sans-serif';
            bar.textContent = '✅ Pago recibido. Te llegó tu serial key y los instaladores al correo. Revisa tu bandeja, Promociones y Spam.';
            document.body.appendChild(bar);
            setTimeout(() => bar.remove(), 15000);
        }
    });
})();
