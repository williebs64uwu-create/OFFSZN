// Precio y entrega de EASY FLIP (efectos pintados sobre los stems de tu beat). Compra directa a pago único, solo Windows.
//   EASYFLIP_DOWNLOAD_URL (variable de Vercel, opcional) manda sobre el link escrito aquí.

export const FLIP_NAME = 'EASY FLIP';
export const FLIP_PRICE_USD = 19;
export const flipPriceNow = () => FLIP_PRICE_USD;
export const flipYapePrices = () => [FLIP_PRICE_USD];
// La clave solo sale con el pago completo.
export const flipPaidInFull = (totalPaid) => Number(totalPaid) >= FLIP_PRICE_USD - 0.01;

export const FLIP_WIN_URL = process.env.EASYFLIP_DOWNLOAD_URL || 'https://offszn.lat/plugins/easy-flip/EASY_FLIP_Setup_0.5.0.exe';
export const FLIP_DOWNLOADS = { win: FLIP_WIN_URL, mac: '' };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function flipDeliveryEmail({ serialKey }) {
    const li = (t) => `<li style="margin:0 0 10px">${t}</li>`;
    return {
        subject: '🔑 Tu licencia EASY FLIP de por vida + instalador',
        html: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f3f1;padding:32px 16px;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:20px">
<tr><td style="padding:32px 28px;color:#18181a;font-size:15px;line-height:1.6">
<p style="margin:0 0 24px;font-size:15px;font-weight:700;letter-spacing:.04em">OFFSZN</p>
<h1 style="margin:0 0 12px;font-size:28px;line-height:1.15;color:#18181a">Tu EASY FLIP de por vida</h1>
<p style="margin:0 0 22px;color:#55555c">Gracias por tu compra. Abre este correo en tu computadora para descargar EASY FLIP.</p>
<div style="margin:0 0 18px"><a href="${esc(FLIP_WIN_URL)}" target="_blank" style="display:inline-block;background:#111113;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:14px 22px;border-radius:999px">Descargar para Windows</a></div>
<p style="margin:0 0 6px;font-size:13px;color:#8a8a90">Tu clave</p>
<div style="background:#f3f3f1;border-radius:12px;padding:16px;font-family:Menlo,Consolas,monospace;font-size:17px;font-weight:700;letter-spacing:.06em;word-break:break-all;color:#18181a">${esc(serialKey)}</div>
<p style="margin:10px 0 26px;font-size:13px;color:#55555c">Funciona en 2 computadoras y no vence. Guarda este correo: la clave no cambia.</p>
<p style="margin:0 0 10px;font-weight:700">Cómo empezar</p>
<ol style="margin:0 0 18px;padding-left:20px;color:#55555c">
${li('Cierra tu DAW, abre el instalador y dale a Siguiente.')}
${li('Si sale "Windows protegió tu PC", dale a "Más información" y luego a "Ejecutar de todas formas".')}
${li('Abre tu DAW, busca plugins nuevos y pon EASY FLIP en el master, primero en la cadena.')}
${li('Pega tu clave cuando EASY FLIP te la pida.')}
</ol>
<p style="margin:0"><a href="https://wa.me/51993525005" style="color:#18181a;font-weight:700">¿Dudas? Escríbele a Willie por WhatsApp</a></p>
</td></tr></table>
<p style="margin:18px 0 0;font-size:12px;color:#8a8a90">Te llegó este correo porque compraste EASY FLIP en OFFSZN.</p>
</td></tr></table>`
    };
}
