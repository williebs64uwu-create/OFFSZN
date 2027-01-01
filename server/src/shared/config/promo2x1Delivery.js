// Precio, reglas y entrega del 2x1 (Easy Mix + Easy Master de regalo). Un solo lugar para PayPal/tarjeta, Yape y el aviso de PayPal.
// Regla de oro: el 2x1 SIEMPRE son las dos claves. El navegador solo puede sumar el extra (Easy Pitch); lo demás lo decide el servidor.
// El modal de compra (script/plugin-checkout.js, script/yape-checkout.js) lleva su propia copia de los links: si cambias uno, cámbialos todos.
export const PROMO_NAME = 'Promo 2x1 (Easy Mix + Easy Master)';
export const PROMO_PRICE_USD = 17;
export const PITCH_EXTRA_USD = 5;                                      // extra opcional del checkout: Easy Pitch a su precio normal
export const PROMO_WITH_PITCH_USD = PROMO_PRICE_USD + PITCH_EXTRA_USD;
export const PROMO_ENDS_AT = null; // permanente. Para ponerle cierre: new Date('2027-01-31T00:00:00-05:00'), y el mismo FIN en plugins/promo-2x1/temporada.js
export const PROMO_MIX = {
    win: 'https://drive.google.com/file/d/1FXEF4CsSlClVKTZ8lzfq7027-4Pa-Jh1/view?usp=sharing',   // OFFSZN_EASY_MIX_V3_Setup.rar
    mac: 'https://drive.google.com/file/d/1Wd_NgGsuc_FG6kjQOTjnF0qIodnK-iO4/view?usp=sharing'    // OFFSZN_EASY_MIX_V3_Mac_v3.0.0.rar
};
export const PROMO_MASTER = {
    win: 'https://drive.google.com/file/d/1JF4oDN_beOOxnOO5ca3TLGDCEQyOeWjh/view?usp=sharing',   // EasyMaster_Setup.exe
    mac: 'https://drive.google.com/file/d/14Lc6-vOtEYgw7IbQcpBe7h2kIiGTrP6Q/view?usp=sharing'    // EASY_MASTER_Mac_Installer_v1.0.0.pkg
};
export const PROMO_PITCH = {
    win: 'https://drive.google.com/file/d/1K58LeAnNJKUVJVKZ6kmm_xI8R9XHyQ0C/view?usp=sharing',
    mac: 'https://drive.google.com/file/d/1Say1PQ7AqdpI_10k5IT8hqgeGvpptRNW/view?usp=sharing'
};
const REFERENCE = 'promo_2x1_bundle';
const REFERENCE_PITCH = 'promo_2x1_bundle_pitch';
const DESCRIPTION = 'Promo 2x1 (Easy Mix + Easy Master VST) — Lifetime Licenses';

export const promoIsOver = (now = Date.now()) => Boolean(PROMO_ENDS_AT) && Number(now) >= PROMO_ENDS_AT.getTime();
export const isPromoText = (t) => /promo\s*2\s*x\s*1/i.test(String(t || ''));
export const isPromoRequest = (b = {}) => Boolean(b.isPromo2x1 || b.is_promo_2x1 || String(b.directProductId) === 'promo-2x1' || String(b.pluginName || '').toLowerCase().includes('2x1'));

// El extra se pide mandando el total con extra (22). Cualquier otro número del navegador se ignora y se cobra 17.
export const wantsPitch = (b = {}) => Number(b.customPrice) === PROMO_WITH_PITCH_USD;
export const promoTotal = (withPitch) => (withPitch ? PROMO_WITH_PITCH_USD : PROMO_PRICE_USD);
export const promoLabel = (withPitch) => (withPitch ? `${PROMO_NAME} + Easy Pitch` : PROMO_NAME);

export const promoPurchaseUnit = (merchantId, withPitch = false) => ({
    reference_id: withPitch ? REFERENCE_PITCH : REFERENCE,
    description: withPitch ? `${DESCRIPTION} + Easy Pitch` : DESCRIPTION,
    amount: { currency_code: 'USD', value: promoTotal(withPitch).toFixed(2) },
    payee: { merchant_id: merchantId }
});

// ¿La orden de PayPal es del 2x1 y por el precio completo? La escribió el servidor al crearla.
// Evita crear una orden barata de otro plugin y pedir con ella las dos claves.
export const orderHasPitch = (order) => order?.purchase_units?.[0]?.reference_id === REFERENCE_PITCH;
export const isPromoOrder = (order) => {
    const units = order?.purchase_units || [];
    const u = units[0];
    return units.length === 1 && [REFERENCE, REFERENCE_PITCH].includes(u.reference_id) && u.amount?.currency_code === 'USD'
        && Number(u.amount?.value) >= promoTotal(orderHasPitch(order)) - 0.01;
};

export const promoOrderItems = (orderId, paid, withPitch) => [
    { order_id: orderId, product_id: 899, price_at_purchase: withPitch ? paid - PITCH_EXTRA_USD : paid, quantity: 1, license_name: 'lifetime' },
    { order_id: orderId, product_id: 900, price_at_purchase: 0, quantity: 1, license_name: 'lifetime_bonus_2x1' },
    ...(withPitch ? [{ order_id: orderId, product_id: 5000, price_at_purchase: PITCH_EXTRA_USD, quantity: 1, license_name: 'lifetime' }] : [])
];

// Crea las dos claves (y la de Easy Pitch si se pagó). Cada una se intenta dos veces y por separado: si una falla, la otra igual sale y se avisa a Willie.
export async function issuePromoKeys(generate, { email, userId = null, withPitch = false }) {
    const one = async (pluginName) => {
        for (let i = 0; i < 2; i++) {
            try {
                const r = await generate({ licenseType: 'lifetime', userEmail: email, userId, pluginName, notify: false });
                if (r?.serialKey) return r.serialKey;
            } catch (e) { console.error(`[Promo2x1] No se pudo crear la clave de ${pluginName} (intento ${i + 1}):`, e.message); }
        }
        return null;
    };
    const mixKey = await one('Easy Mix');
    const masterKey = await one('Easy Master');
    const pitchKey = withPitch ? await one('Easy Pitch') : null;
    return { mixKey, masterKey, pitchKey, withPitch, complete: Boolean(mixKey && masterKey && (pitchKey || !withPitch)) };
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Correo de entrega con el formato OFFSZN (blanco y negro), igual que EASY DRAW y STAR CHAIN. Un solo correo con las dos claves.
export function promoDeliveryEmail({ mixKey, masterKey, pitchKey = null, withPitch = false }) {
    const btn = (href, label) => `<a href="${esc(href)}" target="_blank" style="display:inline-block;background:#111113;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:14px 22px;border-radius:999px;margin:0 8px 10px 0">${label}</a>`;
    const li = (t) => `<li style="margin:0 0 10px">${t}</li>`;
    const wa = 'https://wa.me/51993525005?text=' + encodeURIComponent('Hola Willie, compré el 2x1 y me falta una clave');
    const block = (name, note, key, dl) => `<h2 style="margin:0 0 4px;font-size:20px;line-height:1.2;color:#18181a">${name}</h2>
<p style="margin:0 0 12px;font-size:13px;color:#8a8a90">${note}</p>
${key ? `<div style="background:#f3f3f1;border-radius:12px;padding:16px;margin:0 0 14px;font-family:Menlo,Consolas,monospace;font-size:17px;font-weight:700;letter-spacing:.06em;word-break:break-all;color:#18181a">${esc(key)}</div>`
        : `<p style="margin:0 0 14px;color:#55555c">Esta clave no salió sola. <a href="${esc(wa)}" style="color:#18181a;font-weight:700">Escríbele a Willie</a> y te la manda.</p>`}
<div style="margin:0 0 26px">${btn(dl.win, 'Windows')}${btn(dl.mac, 'macOS')}</div>`;
    return {
        subject: `🔑 Tus ${withPitch ? 3 : 2} licencias de por vida: Easy Mix + Easy Master${withPitch ? ' + Easy Pitch' : ''}`,
        html: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f3f1;padding:32px 16px;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:20px">
<tr><td style="padding:32px 28px;color:#18181a;font-size:15px;line-height:1.6">
<p style="margin:0 0 24px;font-size:15px;font-weight:700;letter-spacing:.04em">OFFSZN</p>
<h1 style="margin:0 0 12px;font-size:28px;line-height:1.15;color:#18181a">Tus ${withPitch ? 'tres' : 'dos'} plugins de por vida</h1>
<p style="margin:0 0 26px;color:#55555c">Gracias por tu compra. Abre este correo en tu computadora para descargarlos. Funcionan como plugins dentro de tu DAW.</p>
${block('Easy Mix', 'Tu clave, para la pista de voz', mixKey, PROMO_MIX)}
${block('Easy Master', 'Tu regalo, para el canal master', masterKey, PROMO_MASTER)}
${withPitch ? block('Easy Pitch', 'Tu extra, para afinar la voz', pitchKey, PROMO_PITCH) : ''}
<p style="margin:0 0 26px;font-size:13px;color:#55555c">Cada clave funciona en 2 computadoras y no vence. Guarda este correo: las claves no cambian.</p>
<p style="margin:0 0 10px;font-weight:700">Cómo empezar</p>
<ol style="margin:0 0 18px;padding-left:20px;color:#55555c">
${li('Cierra tu DAW. Easy Mix baja en un archivo comprimido (.rar): ábrelo con WinRAR, 7-Zip o The Unarchiver y corre el instalador que trae.')}
${li('Instala ' + (withPitch ? 'los otros dos' : 'Easy Master') + '. En Windows, si sale una pantalla azul, dale a "Más información" y luego a "Ejecutar de todas formas". En Mac, si no abre, clic derecho sobre el instalador y "Abrir".')}
${li('Abre tu DAW, pon Easy Mix en tu voz y Easy Master en el canal master.')}
${li('Pega en cada plugin su propia clave.')}
</ol>
<p style="margin:0 0 18px;color:#55555c">¿No te aparecen en tu DAW? Reinicia tu computadora y abre tu DAW otra vez.</p>
<p style="margin:0"><a href="https://wa.me/51993525005" style="color:#18181a;font-weight:700">¿Dudas? Escríbele a Willie por WhatsApp</a></p>
</td></tr></table>
<p style="margin:18px 0 0;font-size:12px;color:#8a8a90">Te llegó este correo porque compraste el 2x1 en OFFSZN.</p>
</td></tr></table>`
    };
}
