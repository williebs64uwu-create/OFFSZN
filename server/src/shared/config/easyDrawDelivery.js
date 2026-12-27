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
export const DRAW_PROTOOLS_URL = 'https://drive.google.com/file/d/1IthYSqdXl9r1J1mKplMFTiXt8XebJ2aq/view?usp=sharing'; // manual para Pro Tools. Las tres guías están en español y su primera página abre la versión en inglés
export const DRAW_INSTALL_URL = 'https://drive.google.com/file/d/1vcO-H2w4ZHgn_SUyZO2GeYnywx0VMDf3/view?usp=sharing'; // guía de instalación, Windows y Mac
export const DRAW_FL_URL = 'https://drive.google.com/file/d/1KHcGVMpGCsjwB4OfFq-8-ximPJNKYyGE/view?usp=sharing';      // guía para FL Studio
export const DRAW_DOWNLOADS = { win: DRAW_WIN_URL, mac: DRAW_MAC_URL, macLabel: 'macOS (.pkg)' };

export const isDrawProduct = (id) => isProductOfPlugin('easy-draw', { id });

// La clave solo sale si de verdad se pagó el precio completo (el id del producto lo manda el navegador al capturar).
// Una orden creada en oferta puede cobrarse poco después de que termine: se acepta ese monto un día más.
export const drawPaidInFull = (totalPaid, now = Date.now()) => Number(totalPaid) >= (saleOpen(now, 86400000) ? DRAW_SALE.price : DRAW_PRICE_USD) - 0.01;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Correo de entrega en 4 pasos, con cada guía donde toca. Solo bordes y letra negra: Gmail quita los fondos y la letra blanca no se vería.
export function drawDeliveryEmail({ serialKey }) {
    return {
        subject: '🔑 Tu licencia EASY DRAW de por vida + instaladores',
        html: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px">
<tr><td style="color:#18181a;font-size:15px;line-height:1.6;text-align:left">
<p style="margin:0 0 24px;font-size:15px;font-weight:700;letter-spacing:.04em">OFFSZN</p>
<h1 style="margin:0 0 12px;font-size:28px;line-height:1.15;color:#18181a">Tu EASY DRAW de por vida</h1>
<p style="margin:0 0 4px;color:#55555c">Gracias por tu compra. Abre este correo en tu computadora y sigue estos 4 pasos en orden.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:15px;line-height:1.6">
<tr><td valign="top" style="border-bottom:1px solid #dcdce0;padding:24px 14px 18px 0;width:40px;vertical-align:top"><div style="width:34px;height:34px;line-height:34px;border:2px solid #18181a;border-radius:19px;text-align:center;font-weight:700;font-size:17px;color:#18181a">1</div></td>
<td valign="top" style="border-bottom:1px solid #dcdce0;padding:24px 0 18px;vertical-align:top"><p style="margin:3px 0 10px;font-size:20px;line-height:1.3;font-weight:700;color:#18181a">Descarga EASY DRAW</p><p style="margin:0 0 12px;color:#55555c">Elige tu computadora. Se abre Google Drive: dale a la flecha de descarga.</p><p style="margin:0 0 10px"><a href="${esc(DRAW_WIN_URL)}" target="_blank" style="display:inline-block;color:#18181a;border:2px solid #18181a;text-decoration:none;font-weight:700;font-size:15px;padding:12px 22px;border-radius:999px">Descargar para Windows</a></p><p style="margin:0 0 10px"><a href="${esc(DRAW_MAC_URL)}" target="_blank" style="display:inline-block;color:#18181a;border:2px solid #18181a;text-decoration:none;font-weight:700;font-size:15px;padding:12px 22px;border-radius:999px">Descargar para macOS</a></p></td></tr>
<tr><td valign="top" style="border-bottom:1px solid #dcdce0;padding:24px 14px 18px 0;width:40px;vertical-align:top"><div style="width:34px;height:34px;line-height:34px;border:2px solid #18181a;border-radius:19px;text-align:center;font-weight:700;font-size:17px;color:#18181a">2</div></td>
<td valign="top" style="border-bottom:1px solid #dcdce0;padding:24px 0 18px;vertical-align:top"><p style="margin:3px 0 10px;font-size:20px;line-height:1.3;font-weight:700;color:#18181a">Instálalo</p><p style="margin:0 0 12px;color:#55555c">Cierra tu DAW primero.</p><p style="margin:0 0 12px;color:#55555c"><b style="color:#18181a">Windows:</b> clic derecho en el ZIP, "Extraer todo", y doble clic al instalador. Si sale un aviso azul, dale a "Más información" y luego a "Ejecutar de todas formas".</p><p style="margin:0 0 12px;color:#55555c"><b style="color:#18181a">Mac:</b> doble clic al archivo .pkg. Si sale un aviso, ciérralo sin mandarlo a la papelera. Luego entra a Configuración del Sistema, Privacidad y seguridad, y dale a "Abrir de todos modos".</p><p style="margin:0 0 10px"><a href="${esc(DRAW_INSTALL_URL)}" target="_blank" style="display:inline-block;color:#18181a;border:2px solid #18181a;text-decoration:none;font-weight:700;font-size:15px;padding:12px 22px;border-radius:999px">Guía de instalación (Español / English)</a></p></td></tr>
<tr><td valign="top" style="border-bottom:1px solid #dcdce0;padding:24px 14px 18px 0;width:40px;vertical-align:top"><div style="width:34px;height:34px;line-height:34px;border:2px solid #18181a;border-radius:19px;text-align:center;font-weight:700;font-size:17px;color:#18181a">3</div></td>
<td valign="top" style="border-bottom:1px solid #dcdce0;padding:24px 0 18px;vertical-align:top"><p style="margin:3px 0 10px;font-size:20px;line-height:1.3;font-weight:700;color:#18181a">Pega tu clave</p><p style="margin:0 0 12px;color:#55555c">Abre tu DAW, pon EASY DRAW en tu pista de voz y pega esta clave cuando te la pida. En Logic está en Efectos de audio, OFFSZN.</p><div style="border:1px solid #c9c9ce;border-radius:12px;padding:16px;font-family:Menlo,Consolas,monospace;font-size:17px;font-weight:700;letter-spacing:.04em;word-break:break-all;color:#18181a">${esc(serialKey)}</div><p style="margin:10px 0 8px;font-size:13px;color:#55555c">Funciona en 2 computadoras y no vence. Guarda este correo.</p></td></tr>
<tr><td valign="top" style="padding:24px 14px 18px 0;width:40px;vertical-align:top"><div style="width:34px;height:34px;line-height:34px;border:2px solid #18181a;border-radius:19px;text-align:center;font-weight:700;font-size:17px;color:#18181a">4</div></td>
<td valign="top" style="padding:24px 0 18px;vertical-align:top"><p style="margin:3px 0 10px;font-size:20px;line-height:1.3;font-weight:700;color:#18181a">Dibuja tus efectos</p><p style="margin:0 0 12px;color:#55555c">Dale play una vez para que EASY DRAW grabe tu voz. Cuando diga EN VIVO, elige un efecto y dibújalo sobre la palabra que quieras.</p><p style="margin:0 0 10px"><a href="${esc(DRAW_FL_URL)}" target="_blank" style="display:inline-block;color:#18181a;border:2px solid #18181a;text-decoration:none;font-weight:700;font-size:15px;padding:12px 22px;border-radius:999px">Guía para FL Studio (Español / English)</a></p><p style="margin:0 0 6px;color:#55555c">¿Usas Pro Tools? Aquí está tu <a href="${esc(DRAW_PROTOOLS_URL)}" target="_blank" style="color:#18181a;font-weight:700">manual para Pro Tools (Español / English)</a>.</p></td></tr>
</table>
<div style="border:1px solid #c9c9ce;border-radius:12px;padding:18px 18px 8px;margin:10px 0 0">
<p style="margin:0 0 12px;color:#55555c"><b style="color:#18181a">¿No te aparece en tu DAW?</b> Reinicia tu computadora y abre tu DAW otra vez.</p>
<p style="margin:0 0 12px;color:#55555c"><b style="color:#18181a">¿Te trabaste en un paso?</b> Mándame una captura y lo vemos.</p>
<p style="margin:0 0 10px"><a href="https://wa.me/51993525005" target="_blank" style="display:inline-block;color:#18181a;border:2px solid #18181a;text-decoration:none;font-weight:700;font-size:15px;padding:12px 22px;border-radius:999px">Escríbele a Willie por WhatsApp</a></p>
</div>
<p style="margin:18px 0 0;font-size:12px;color:#55555c">Te llegó este correo porque compraste EASY DRAW en OFFSZN.</p>
</td></tr></table>
</td></tr></table>`
    };
}
