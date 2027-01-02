// Yape por link de pago de Mercado Pago. El cobro directo lo rechaza el antifraude de Mercado Pago (cc_rejected_high_risk, ene 2027).
// Cada link tiene monto fijo: si el precio en pantalla no tiene link (cupón, oferta, precio de afiliado), el botón abre la ventana de Yape de siempre.
// La clave la envía Willie a mano cuando le llega la captura.
(function () {
    const L = 'https://mpago.la/';
    const WA = '51993525005';
    const FLIP_LINK = '__FLIP__';

    // Devuelve { url, name, pen } para lo que se está comprando ahora, o null
    function pick() {
        if (window.PLUGIN_ID !== undefined && typeof selectedPlan !== 'undefined') { // plugins/checkout.html
            if (appliedDiscountPct) return null;
            const d = window.CHECKOUT_DIRECT;
            if (d) {
                if (d.slug === 'easy-flip') return FULL_USD === 19 ? { url: L + FLIP_LINK, name: 'EASY FLIP', pen: '63' } : null;
                if (FULL_USD !== 27) return null;
                if (d.slug === 'easy-draw') return { url: L + '1x7j5UY', name: 'EASY DRAW', pen: '89' };
                if (d.slug === 'easy-eq') return { url: L + '1xX3Jjq', name: 'EASY EQ', pen: '89' };
                return null;
            }
            return selectedPlan === 'cuotas'
                ? { url: L + '2U7Bbvc', name: 'STAR CHAIN (cuota 1 de 3)', pen: '61.67' }
                : { url: L + '2Kz36Q2', name: 'STAR CHAIN', pen: '185' };
        }
        if (window.POLAR_SLUG === 'easy-mix') { // plugins/easy-mix.html (A/B de 17 o 25 USD)
            const usd = Number(window.CURRENT_PROMO_PRICE);
            if (usd === 17) return { url: L + '1HvbPz7', name: 'EASY MIX', pen: '56' };
            if (usd === 25) return { url: L + '29krcaX', name: 'EASY MIX', pen: '83' };
        }
        return null;
    }

    window.addEventListener('click', function (e) {
        const btn = e.target.closest && e.target.closest('[data-action="open-yape-checkout"], #btn-yape-checkout, #btnYapeNow');
        if (!btn) return;
        const item = pick();
        if (!item) return;
        e.preventDefault();
        e.stopImmediatePropagation(); // no abre la ventana de Yape
        if (window.PLUGIN_BEFORE_PAY && !window.PLUGIN_BEFORE_PAY()) return; // el checkout pide el correo antes
        window.open(item.url, '_blank', 'noopener');

        const input = document.getElementById('buyerEmail');
        const email = ((input && input.value) || '').trim();
        const msg = 'Hola Willie! Ya pagué ' + item.name + ' (S/ ' + item.pen + ') con Yape por Mercado Pago. Mi correo: ' + email + '. Te mando la captura.';
        let box = document.getElementById('yapeLinkNote');
        if (!box) {
            box = document.createElement('div');
            box.id = 'yapeLinkNote';
            box.setAttribute('role', 'status');
            box.style.cssText = 'margin:12px auto 0;max-width:480px;padding:14px;border:1px solid #742284;border-radius:12px;font-size:0.86rem;line-height:1.5;text-align:center;';
            (btn.closest('.pay-methods') || btn).insertAdjacentElement('afterend', box);
        }
        box.innerHTML = '<strong>Paga en la pestaña de Mercado Pago y elige Yape.</strong><br>Cuando pagues, mándanos tu captura y te enviamos tu clave.<br>'
            + '<a href="https://wa.me/' + WA + '?text=' + encodeURIComponent(msg) + '" target="_blank" rel="noopener" style="display:inline-block;margin:10px 0 6px;padding:10px 16px;border-radius:10px;background:#25D366;color:#06210f;font-weight:700;text-decoration:none;">Enviar mi captura por WhatsApp</a><br>'
            + '<a href="' + item.url + '" target="_blank" rel="noopener" style="color:inherit;">¿No se abrió? Toca aquí para pagar</a>';
    }, true);
})();
