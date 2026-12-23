// Post-venta: cuando la compra YA terminó (clave y descargas en pantalla) se muestra STAR CHAIN con su video, debajo de todo.
// Lo usan los dos modales de compra (PayPal: script/plugin-checkout.js, Yape: script/yape-checkout.js) si la página define window.POST_SALE_UPSELL.
// Abre en otra pestaña para que el cliente no pierda su clave.
(function () {
    const VIDEO = 'https://pub-6ee2d2530ccf470d8fa1759f5b749cf8.r2.dev/plugins/star-chain/como-funciona.mp4';
    const CSS = '.star-up{margin-top:22px;padding:18px;border-radius:16px;background:#0b0d17;color:#fff;text-align:left;font-family:inherit}'
        + '.star-up small{display:block;font-size:.78rem;color:#a7adc0;margin-bottom:4px}'
        + '.star-up h3{margin:0 0 6px;font-size:1.12rem;line-height:1.25;font-weight:800;color:#fff}'
        + '.star-up p{margin:0 0 12px;font-size:.9rem;line-height:1.5;color:#c9cede}'
        + '.star-up video{display:block;width:100%;aspect-ratio:16/9;object-fit:contain;background:#000;border-radius:12px;margin:0 0 12px}'
        + '.star-up a{display:flex;align-items:center;justify-content:center;min-height:48px;border-radius:12px;background:#fff;color:#0b0d17!important;font-weight:800;font-size:.95rem;text-decoration:none}'
        // con el video la ventana crece: que se pueda bajar en celular
        + '.plugin-modal-card.has-upsell{max-height:calc(100vh - 24px);max-height:calc(100dvh - 24px);overflow-y:auto;box-sizing:border-box;-webkit-overflow-scrolling:touch}'
        + '@media(max-width:520px){.plugin-modal-card.has-upsell{padding:28px 18px;width:calc(100% - 20px)}}';

    window.showStarUpsell = function (host) {
        if (!host || host.querySelector('.star-up')) return;
        if (!document.getElementById('star-up-css')) {
            const st = document.createElement('style'); st.id = 'star-up-css'; st.textContent = CSS; document.head.appendChild(st);
        }
        const o = window.STAR_UPSELL || {}; // la página puede decir de dónde viene y con qué título
        const url = '/plugins/star-chain?utm_source=' + encodeURIComponent(o.from || 'easy-draw') + '&utm_medium=post-compra&utm_campaign=upsell';
        const box = document.createElement('div');
        box.className = 'star-up';
        box.innerHTML = '<small>También de OFFSZN</small><h3>' + (o.title || 'Ya tienes los efectos. STAR CHAIN te arma la mezcla.') + '</h3>'
            + '<p>Le dices a STAR cómo quieres tu voz y te arma la cadena con los plugins que ya tienes.</p>'
            + '<video controls playsinline preload="none" poster="/images/plugins/star-chain/video_poster.jpg" aria-label="Cómo funciona STAR CHAIN"><source src="' + VIDEO + '" type="video/mp4"><source src="/plugins/star-chain-como-funciona.mp4" type="video/mp4"></video>'
            + '<a href="' + url + '" target="_blank" rel="noopener">Ver STAR CHAIN</a>';
        host.appendChild(box);
        host.classList.add('has-upsell');
    };
})();
