// Precio y entrega de EASY DRAW. Compra directa, igual que STAR CHAIN (NO usa Polar): PayPal/tarjeta y Yape entregan solos.
// El modal de compra del sitio (script/plugin-checkout.js) y owner/licencias.html llevan su propia copia de los dos links: si cambias uno, cambia los tres sitios.
//   EASYDRAW_DOWNLOAD_URL / EASYDRAW_MAC_DOWNLOAD_URL (variables de Vercel, opcionales) mandan sobre los links escritos aquí.
import { isProductOfPlugin } from './pluginRegistry.js';

export const DRAW_NAME = 'EASY DRAW';
export const DRAW_PRICE_USD = 27;   // precio normal
// Oferta con fecha de fin: al pasar `until` se vuelve a cobrar el precio normal sin tocar nada. Las páginas llevan su copia en script/easy-draw-price.js.
export const DRAW_SALE = { price: 19, until: '2027-01-01T00:00:00-05:00' }; // hasta el 31-dic a medianoche, hora de Perú
const saleOpen = (now, graceMs = 0) => now < Date.parse(DRAW_SALE.until) + graceMs;
export const drawPriceNow = (now = Date.now()) => (saleOpen(now) ? DRAW_SALE.price : DRAW_PRICE_USD);
// Precios válidos por Yape: el de ahora y, 15 minutos más, el de la oferta para quien ya estaba escribiendo su código.
export const drawYapePrices = (now = Date.now()) => (!saleOpen(now) && saleOpen(now, 15 * 60000) ? [DRAW_PRICE_USD, DRAW_SALE.price] : [drawPriceNow(now)]);
export const DRAW_WIN_URL = process.env.EASYDRAW_DOWNLOAD_URL || 'https://drive.google.com/file/d/1kEDSk0LGWlRry2tYmRjLGpVZX6O733HP/view?usp=sharing';     // ZIP con EASY_DRAW_Setup_0.1.0.exe y su LEEME
export const DRAW_MAC_URL = process.env.EASYDRAW_MAC_DOWNLOAD_URL || 'https://drive.google.com/file/d/17VBS06-3c7_j-UgUS6i8kRbvT52pjAap/view?usp=sharing'; // EASY_DRAW_Mac_0.1.0.pkg
export const DRAW_PROTOOLS_URL = 'https://drive.google.com/file/d/1i37T0deKjekqo_iHkj2v2s3xEF41HRBr/view?usp=sharing'; // manual en PDF para usarlo en Pro Tools
export const DRAW_DOWNLOADS = { win: DRAW_WIN_URL, mac: DRAW_MAC_URL, macLabel: 'macOS (.pkg)' };

export const isDrawProduct = (id) => isProductOfPlugin('easy-draw', { id });

// La clave solo sale si de verdad se pagó el precio completo (el id del producto lo manda el navegador al capturar).
// Una orden creada en oferta puede cobrarse poco después de que termine: se acepta ese monto un día más.
export const drawPaidInFull = (totalPaid, now = Date.now()) => Number(totalPaid) >= (saleOpen(now, 86400000) ? DRAW_SALE.price : DRAW_PRICE_USD) - 0.01;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Correo de entrega con el formato OFFSZN (blanco y negro, el mismo del 19 de diciembre).
export function drawDeliveryEmail({ serialKey }) {
    const btn = (href, label) => `<a href="${esc(href)}" target="_blank" style="display:inline-block;background:#111113;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:14px 22px;border-radius:999px;margin:0 8px 10px 0">${label}</a>`;
    const li = (t) => `<li style="margin:0 0 10px">${t}</li>`;
    return {
        subject: '🔑 Tu licencia EASY DRAW de por vida + instaladores',
        html: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f3f1;padding:32px 16px;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:20px">
<tr><td style="padding:32px 28px;color:#18181a;font-size:15px;line-height:1.6">
<p style="margin:0 0 24px;font-size:15px;font-weight:700;letter-spacing:.04em">OFFSZN</p>
<h1 style="margin:0 0 12px;font-size:28px;line-height:1.15;color:#18181a">Tu EASY DRAW de por vida</h1>
<p style="margin:0 0 22px;color:#55555c">Gracias por tu compra. Abre este correo en tu computadora para descargar EASY DRAW. Funciona como plugin dentro de tu DAW.</p>
<div style="margin:0 0 18px">${btn(DRAW_WIN_URL, 'Descargar para Windows')}${btn(DRAW_MAC_URL, 'Descargar para macOS')}</div>
<p style="margin:0 0 6px;font-size:13px;color:#8a8a90">Tu clave</p>
<div style="background:#f3f3f1;border-radius:12px;padding:16px;font-family:Menlo,Consolas,monospace;font-size:17px;font-weight:700;letter-spacing:.06em;word-break:break-all;color:#18181a">${esc(serialKey)}</div>
<p style="margin:10px 0 26px;font-size:13px;color:#55555c">Funciona en 2 computadoras y no vence. Guarda este correo: la clave no cambia.</p>
<p style="margin:0 0 10px;font-weight:700">Cómo empezar</p>
<ol style="margin:0 0 18px;padding-left:20px;color:#55555c">
${li('Cierra tu DAW, abre el archivo que descargaste y sigue el instalador. En Windows, si sale una pantalla azul que dice "Windows protegió tu PC", dale a "Más información" y luego a "Ejecutar de todas formas". En Mac, si no abre, clic derecho sobre el instalador y "Abrir". Sale porque EASY DRAW es nuevo.')}
${li('Abre tu DAW y pon EASY DRAW en tu pista de voz. En Logic es el Audio Unit (Efectos de audio, OFFSZN).')}
${li('Pega tu clave cuando EASY DRAW te la pida.')}
${li('Graba o carga tu voz, dale a EN VIVO y dibuja las zonas con los efectos.')}
</ol>
<p style="margin:0 0 18px;color:#55555c">¿No te aparece en tu DAW? Reinicia tu computadora y abre tu DAW otra vez.</p>
<p style="margin:0 0 18px;color:#55555c">¿Usas Pro Tools? Aquí está el <a href="${esc(DRAW_PROTOOLS_URL)}" style="color:#18181a;font-weight:700">manual en PDF</a>, para Windows y Mac.</p>
<p style="margin:0"><a href="https://wa.me/51993525005" style="color:#18181a;font-weight:700">¿Dudas? Escríbele a Willie por WhatsApp</a></p>
</td></tr></table>
<p style="margin:18px 0 0;font-size:12px;color:#8a8a90">Te llegó este correo porque compraste EASY DRAW en OFFSZN.</p>
</td></tr></table>`
    };
}
