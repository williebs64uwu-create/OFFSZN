// Pantalla de "compra lista" para compras con bonos (EASY EQ): una tarjeta por plugin con su clave y sus instaladores.
// La usan plugin-checkout.js (PayPal y tarjeta) y yape-checkout.js cuando el servidor responde con `bundle`.
(function () {
    const CSS = '.of-b{font-family:Archivo,system-ui,sans-serif;color:#15121c;text-align:left;font-size:16px;line-height:1.4}.of-b h2{font-size:25px;line-height:1.1;font-weight:850;margin:0 0 6px}.of-b p{margin:0;color:#5b5566}'
        + '.of-k{border:1.5px solid #ddd8e6;border-radius:13px;padding:13px;margin-top:12px}.of-k b{display:block;font-size:17px;color:#15121c}'
        + '.of-k code{display:block;font:700 16px ui-monospace,Menlo,monospace;margin:4px 0 10px;overflow-wrap:anywhere;color:#15121c}'
        + '.of-k div{display:flex;flex-wrap:wrap;gap:8px}.of-k a,.of-k button{flex:1 1 88px;min-height:44px;display:flex;align-items:center;justify-content:center;border-radius:10px;font:700 15px Archivo,system-ui,sans-serif;text-decoration:none;cursor:pointer;border:1.5px solid #15121c;background:#fff;color:#15121c}.of-k button{background:#15121c;color:#fff}'
        + 'dialog.of-d{margin:auto;border:0;border-radius:18px;padding:22px 18px;width:min(480px,calc(100vw - 24px));max-height:calc(100dvh - 24px);overflow:auto;background:#fff}dialog.of-d::backdrop{background:rgba(8,6,12,.8)}.of-x{width:100%;min-height:48px;margin-top:14px;border-radius:11px;border:1.5px solid #ddd8e6;background:#fff;color:#15121c;font:700 16px Archivo,system-ui,sans-serif;cursor:pointer}';
    const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const wa = (n) => 'https://wa.me/51993525005?text=' + encodeURIComponent(`Hola Willie, ya pagué y me falta la clave de ${n}`);
    const card = (b) => `<div class="of-k"><b>${esc(b.name)}</b>` + (b.key
        ? `<code>${esc(b.key)}</code><div><button type="button" data-key="${esc(b.key)}">Copiar</button>`
        : `<p style="margin:4px 0 10px">Esta clave no salió sola. <a style="all:unset;cursor:pointer;text-decoration:underline;color:#15121c" href="${esc(wa(b.name))}" target="_blank" rel="noopener">Escríbele a Willie</a> y te la manda.</p><div>`)
        + (b.win ? `<a href="${esc(b.win)}" target="_blank" rel="noopener">Windows</a>` : '') + (b.mac ? `<a href="${esc(b.mac)}" target="_blank" rel="noopener">Mac</a>` : '') + '</div></div>';

    function fill(host, bundle) {
        if (!document.getElementById('of-css')) { const s = document.createElement('style'); s.id = 'of-css'; s.textContent = CSS; document.head.append(s); }
        host.innerHTML = `<div class="of-b"><h2>Listo, ya son tuyos</h2><p>Copia tus claves. También te llegan al correo con los instaladores.</p>${bundle.map(card).join('')}</div>`;
        host.addEventListener('click', (e) => {
            const b = e.target.closest('[data-key]'); if (!b) return;
            navigator.clipboard.writeText(b.dataset.key).then(() => { b.textContent = 'Copiada'; setTimeout(() => { b.textContent = 'Copiar'; }, 2000); }).catch(() => {});
        });
        return host.firstChild;
    }
    function open(bundle, note) {
        const d = document.createElement('dialog'); d.className = 'of-d'; d.innerHTML = '<div></div><button type="button" class="of-x">Cerrar</button>';
        document.body.append(d);
        const box = fill(d.firstChild, bundle);
        if (note) box.querySelector('p').textContent = note;
        d.lastChild.onclick = () => d.close(); d.addEventListener('close', () => d.remove());
        d.showModal();
        if (typeof window.POST_SALE_UPSELL === 'function') window.POST_SALE_UPSELL(box);
    }
    window.OFFSZN_BUNDLE = { fill, open };
})();
