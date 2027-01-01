// Precio y entrega de EASY EQ (escucha tu voz y pone la curva con un toque). Compra directa a pago único, igual que EASY DRAW: PayPal/tarjeta y Yape entregan solos.
// El modal de compra (script/plugin-checkout.js) y owner/licencias.html llevan su propia copia de los dos links: tests/easy-eq.test.mjs avisa si no coinciden.
//   EASYEQ_DOWNLOAD_URL / EASYEQ_MAC_DOWNLOAD_URL (variables de Vercel, opcionales) mandan sobre los links escritos aquí.

import { PROMO_MASTER, PROMO_PITCH } from './promo2x1Delivery.js';

export const EQ_NAME = 'EASY EQ';
export const EQ_PRICE_USD = 27;   // precio normal
// Precio de lanzamiento, con la misma fecha de fin que EASY DRAW. Las páginas llevan su copia en script/easy-eq-price.js.
export const EQ_SALE = { price: 19, until: '2027-01-01T00:00:00-05:00' }; // hasta el 31-dic a medianoche, hora de Perú
const saleOpen = (now, graceMs = 0) => now < Date.parse(EQ_SALE.until) + graceMs;
export const eqPriceNow = (now = Date.now()) => (saleOpen(now) ? EQ_SALE.price : EQ_PRICE_USD);
// Yape: el precio de ahora y, 15 minutos más, el de la oferta para quien ya estaba escribiendo su código.
export const eqYapePrices = (now = Date.now()) => (!saleOpen(now) && saleOpen(now, 15 * 60000) ? [EQ_PRICE_USD, EQ_SALE.price] : [eqPriceNow(now)]);
// La clave solo sale con el pago completo. Una orden creada en oferta puede cobrarse poco después: se acepta ese monto un día más.
export const eqPaidInFull = (totalPaid, now = Date.now()) => Number(totalPaid) >= (saleOpen(now, 86400000) ? EQ_SALE.price : EQ_PRICE_USD) - 0.01;

export const EQ_WIN_URL = process.env.EASYEQ_DOWNLOAD_URL || 'https://drive.google.com/file/d/1dKV54cqCzkzULdnCbREqDEq6ZIZg92p-/view?usp=sharing';
export const EQ_MAC_URL = process.env.EASYEQ_MAC_DOWNLOAD_URL || 'https://offszn.lat/plugins/easy-eq/EASY_EQ_Mac_1.0.0.pkg';
export const EQ_DOWNLOADS = { win: EQ_WIN_URL, mac: EQ_MAC_URL, macLabel: 'macOS (.pkg)' };

// Bonos gratis de cada compra: su propia clave de por vida, en la misma pantalla y el mismo correo. Para quitar uno, bórralo de aquí y de plugins/easy-eq.html y plugins/checkout.html.
export const EQ_BONUSES = [
    { name: 'Easy Master', note: 'Tu bono, para el canal master', downloads: PROMO_MASTER },
    { name: 'Easy Pitch', note: 'Tu bono, para afinar la voz', downloads: PROMO_PITCH }
];

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Correo de entrega con el formato OFFSZN (el mismo de EASY DRAW).
export function eqDeliveryEmail({ serialKey, bonuses = [] }) {
    const btn = (href, label) => `<a href="${esc(href)}" target="_blank" style="display:inline-block;background:#111113;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:14px 22px;border-radius:999px;margin:0 8px 10px 0">${label}</a>`;
    const li = (t) => `<li style="margin:0 0 10px">${t}</li>`;
    const wa = (name) => 'https://wa.me/51993525005?text=' + encodeURIComponent(`Hola Willie, compré EASY EQ y me falta la clave de ${name}`);
    const bonus = (b) => `<h2 style="margin:0 0 4px;font-size:20px;line-height:1.2;color:#18181a">${esc(b.name)}</h2>
<p style="margin:0 0 12px;font-size:13px;color:#8a8a90">${esc(b.note)}</p>
${b.key ? `<div style="background:#f3f3f1;border-radius:12px;padding:16px;margin:0 0 14px;font-family:Menlo,Consolas,monospace;font-size:17px;font-weight:700;letter-spacing:.06em;word-break:break-all;color:#18181a">${esc(b.key)}</div>`
        : `<p style="margin:0 0 14px;color:#55555c">Esta clave no salió sola. <a href="${esc(wa(b.name))}" style="color:#18181a;font-weight:700">Escríbele a Willie</a> y te la manda.</p>`}
<div style="margin:0 0 22px">${btn(b.win, 'Windows')}${btn(b.mac, 'macOS')}</div>`;
    return {
        subject: bonuses.length ? `🔑 Tu EASY EQ de por vida + ${bonuses.map((b) => b.name).join(' y ')}` : '🔑 Tu licencia EASY EQ de por vida + instaladores',
        html: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f3f1;padding:32px 16px;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:20px">
<tr><td style="padding:32px 28px;color:#18181a;font-size:15px;line-height:1.6">
<p style="margin:0 0 24px;font-size:15px;font-weight:700;letter-spacing:.04em">OFFSZN</p>
<h1 style="margin:0 0 12px;font-size:28px;line-height:1.15;color:#18181a">Tu EASY EQ de por vida</h1>
<p style="margin:0 0 22px;color:#55555c">Gracias por tu compra. Abre este correo en tu computadora para descargar EASY EQ. Funciona como plugin dentro de tu DAW.</p>
<div style="margin:0 0 18px">${btn(EQ_WIN_URL, 'Descargar para Windows')}${btn(EQ_MAC_URL, 'Descargar para macOS')}</div>
<p style="margin:0 0 6px;font-size:13px;color:#8a8a90">Tu clave</p>
<div style="background:#f3f3f1;border-radius:12px;padding:16px;font-family:Menlo,Consolas,monospace;font-size:17px;font-weight:700;letter-spacing:.06em;word-break:break-all;color:#18181a">${esc(serialKey)}</div>
<p style="margin:10px 0 26px;font-size:13px;color:#55555c">Funciona en 2 computadoras y no vence. Guarda este correo: la clave no cambia.</p>
${bonuses.length ? `<p style="margin:0 0 16px;padding-top:22px;border-top:1px solid #e6e6e2;font-weight:700">Tus bonos gratis, también de por vida y para 2 computadoras</p>
${bonuses.map(bonus).join('\n')}
` : ''}<p style="margin:0 0 10px;font-weight:700">Cómo empezar</p>
<ol style="margin:0 0 18px;padding-left:20px;color:#55555c">
${li('Cierra tu DAW, abre el archivo que descargaste y sigue el instalador.')}
${li('En Windows el archivo es un .rar: haz clic derecho, elige "Extraer todo" y abre el instalador que está adentro.')}
${li('En Windows, si sale "Windows protegió tu PC", dale a "Más información" y luego a "Ejecutar de todas formas".')}
${li('En Mac, si no te deja abrirlo, ve a Ajustes del Sistema, Privacidad y seguridad, baja hasta el aviso de EASY EQ y dale a "Abrir de todos modos".')}
${li('Abre tu DAW, busca EASY EQ y ponlo en tu pista de voz. En Logic es el Audio Unit (Efectos de audio, OFFSZN).')}
${li(bonuses.length ? 'Pega en cada plugin su propia clave.' : 'Pega tu clave cuando EASY EQ te la pida.')}
</ol>
<p style="margin:0 0 18px;color:#55555c">¿No te aparece en tu DAW? Vuelve a buscar plugins en tu DAW o reinicia tu computadora.</p>
<p style="margin:0"><a href="https://wa.me/51993525005" style="color:#18181a;font-weight:700">¿Dudas? Escríbele a Willie por WhatsApp</a></p>
</td></tr></table>
<p style="margin:18px 0 0;font-size:12px;color:#8a8a90">Te llegó este correo porque compraste EASY EQ en OFFSZN.</p>
</td></tr></table>`
    };
}
