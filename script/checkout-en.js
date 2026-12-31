// Pago de EASY DRAW en inglés: /plugins/checkout.html?plugin=easy-draw&lang=en (así llegan los botones de /plugins/easy-draw-en).
// Cambia los textos en pantalla y pide el correo de entrega en inglés (CHECKOUT_LANG); precio, cobro y clave son los mismos. En cualquier otro caso este archivo no hace nada.
(function () {
    if (!window.CHECKOUT_DRAW || new URLSearchParams(location.search).get('lang') !== 'en') return;
    document.documentElement.lang = 'en';
    window.CHECKOUT_LANG = 'en';
    document.title = 'Checkout | EASY DRAW — OFFSZN';

    const T = {
        'Volver a EASY DRAW': 'Back to EASY DRAW',
        'Cerrar sesión': 'Log out',
        'Dirección de correo electrónico': 'Email address',
        'Tu dirección de correo electrónico': 'Your email address',
        '⚠ Ingresa tu correo antes de continuar': '⚠ Enter your email to continue',
        'o paga con': 'or pay with',
        '¿Otro método de pago? Escríbele a Willie': 'Another payment method? Message Willie',
        'Todas las transacciones están protegidas y cifradas': 'All transactions are protected and encrypted',
        'Condiciones del servicio': 'Terms of service',
        'Política de privacidad': 'Privacy policy',
        'Reembolsos': 'Refunds',
        'Con la tecnología de PayPal': 'Powered by PayPal',
        'Disponible: Windows y Mac': 'Available for Windows and Mac',
        'LICENCIA FULL': 'FULL LICENSE',
        'Pago único': 'One-time payment',
        'Impuestos': 'Taxes',
        'TU COMPRA INCLUYE:': 'YOUR PURCHASE INCLUDES:',
        'Licencia de por vida': 'Lifetime license',
        'de EASY DRAW para 2 computadoras.': 'for EASY DRAW on 2 computers.',
        '12 efectos de voz': '12 vocal effects',
        'que dibujas sobre la onda.': 'you draw on the waveform.',
        'Windows y macOS:': 'Windows and macOS:',
        'VST3 y Audio Unit (AU).': 'VST3 and Audio Unit (AU).',
        'Clave e instaladores': 'Key and installers',
        'en pantalla y en tu correo al pagar.': 'on screen and in your email when you pay.',
        'Ayuda por WhatsApp': 'WhatsApp help',
        'para instalarlo.': 'to install it.',
        'Escríbenos por WhatsApp': 'Message us on WhatsApp',
        // mientras cobra y al terminar (script/plugin-checkout.js)
        'Procesando Pago...': 'Processing payment...',
        'Por favor no cierres ni recargues esta pestaña': 'Please don’t close or reload this tab',
        '¡Compra Completada!': 'Purchase complete!',
        '¡Gracias por adquirir': 'Thanks for buying',
        '! Aquí tienes tu Serial Key FULL para activar el plugin en tu DAW:': '! Here is your FULL serial key to activate the plugin in your DAW:',
        'Copiar': 'Copy',
        '¡Copiado!': 'Copied!',
        'Revisa tu bandeja, Promociones y Spam': 'Check your inbox, Promotions and Spam',
        'Tu clave también te llega a': 'Your key is also on its way to',
        'Tu clave también te llega a tu correo.': 'Your key is also on its way to your email.',
        'Descargar instaladores': 'Download installers',
        'Cerrar': 'Close',
        'Tu pago se recibió, pero la clave no salió sola.': 'We got your payment, but the key didn’t come out automatically.',
        'Escríbele a Willie por WhatsApp': 'Message Willie on WhatsApp',
        'y te la envía.': 'and you’ll get it.',
        'El pago no pudo completarse. Por favor reintenta.': 'The payment could not be completed. Please try again.'
    };
    const START = [['Error al iniciar el pago: ', 'Could not start the payment: '], ['Error al capturar el pago: ', 'Could not complete the payment: ']];
    const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
    const tr = (s) => {
        const k = clean(s);
        if (Object.prototype.hasOwnProperty.call(T, k)) return s.replace(/^(\s*)[\s\S]*?(\s*)$/, (_, a, b) => a + T[k] + b);
        const p = START.find(([es]) => k.startsWith(clean(es)));
        return p ? p[1] + k.slice(clean(p[0]).length).trim() : s;
    };

    function text(n) { const t = tr(n.nodeValue); if (t !== n.nodeValue) n.nodeValue = t; }
    function attrs(el) {
        for (const a of ['placeholder', 'aria-label', 'title']) {
            const v = el.getAttribute(a); if (!v) continue;
            const t = tr(v); if (t !== v) el.setAttribute(a, t);
        }
        // los chats de WhatsApp salen con el mensaje en inglés; un enlace de "no me salió la clave" conserva su aviso
        if (el.tagName === 'A' && el.getAttribute('href')) wa(el);
    }
    function wa(a) {
        const h = a.getAttribute('href');
        if (h.indexOf('https://wa.me/') !== 0) return;
        const u = new URL(h), m = u.searchParams.get('text') || '';
        const mail = (m.match(/\(Correo: ([^)]+)\)/) || [])[1];
        const tail = mail ? ' (Email: ' + mail + ')' : '';
        let e = '';
        if (/no me salió la clave/.test(m)) e = 'Hi Willie, I paid for EASY DRAW with PayPal and my key didn’t show up';
        else if (/USDT/.test(m) && /^Hola/.test(m)) e = 'Hi Willie! I want to pay for EASY DRAW with USDT / Binance (' + ((m.match(/\(([\d.]+ USDT)\)/) || [])[1] || 'USDT') + ')' + tail;
        else if (/otro método/.test(m)) e = 'Hi Willie! I want to buy EASY DRAW and I need another payment method' + tail;
        else if (/tengo una duda/.test(m)) e = 'Hi Willie, I have a question about buying EASY DRAW';
        if (e) a.setAttribute('href', u.origin + u.pathname + '?text=' + encodeURIComponent(e));
    }
    function walk(root) {
        if (root.nodeType === 3) return text(root);
        if (root.nodeType !== 1 || /^(SCRIPT|STYLE)$/.test(root.tagName)) return;
        attrs(root);
        root.childNodes.forEach(walk);
    }

    document.querySelectorAll('.back-nav').forEach((a) => { a.href = '/plugins/easy-draw-en'; });
    // Yape (Perú) y Mercado Pago (Argentina) solo sirven con cuentas de esos países
    const st = document.createElement('style');
    st.textContent = '#btnYapeNow,#btnActionMp{display:none!important}@media(max-width:860px){.checkout-container{align-content:start;justify-content:flex-start}.checkout-right-col{flex:0 0 auto}}';
    document.head.appendChild(st);
    const say = window.alert.bind(window);
    window.alert = (m) => say(tr(String(m)));
    window.POST_SALE_UPSELL = null; // la página de STAR CHAIN está solo en español

    walk(document.body);
    new MutationObserver((list) => list.forEach((m) => {
        if (m.type === 'characterData') text(m.target);
        else if (m.type === 'attributes') attrs(m.target);
        else m.addedNodes.forEach(walk);
    })).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['placeholder', 'aria-label', 'title', 'href'] });
})();
