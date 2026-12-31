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
export const DRAW_WIN_URL = process.env.EASYDRAW_DOWNLOAD_URL || 'https://drive.google.com/file/d/1ks4hf3uXdND93GPnhM48GEjJrf7v8V05/view?usp=sharing';     // ZIP con EASY_DRAW_V2_Windows_2.0.0.exe y su LEEME
export const DRAW_MAC_URL = process.env.EASYDRAW_MAC_DOWNLOAD_URL || 'https://drive.google.com/file/d/1hINq-rC9rhJIuzoYo36SXPtQX9rW2MIX/view?usp=sharing'; // instalador V2 para Mac (.pkg)
export const DRAW_PROTOOLS_URL = 'https://drive.google.com/file/d/1nbbCDWRRBqLHFjwyvU94OfLvRStdR36s/view?usp=sharing'; // manual para Pro Tools. Las tres guías están en español y su primera página abre la versión en inglés
export const DRAW_INSTALL_URL = 'https://drive.google.com/file/d/1uPRZwhfG5km7abw0eHRWTpjZ-l0nPP0-/view?usp=sharing'; // guía de instalación, Windows y Mac
export const DRAW_FL_URL = 'https://drive.google.com/file/d/16-zneajVveRkBTCp3Uyl3TvSYagU5HjC/view?usp=sharing';      // guía para FL Studio
export const DRAW_DOWNLOADS = { win: DRAW_WIN_URL, mac: DRAW_MAC_URL, macLabel: 'macOS (.pkg)' };

export const isDrawProduct = (id) => isProductOfPlugin('easy-draw', { id });

// La clave solo sale si de verdad se pagó el precio completo (el id del producto lo manda el navegador al capturar).
// Una orden creada en oferta puede cobrarse poco después de que termine: se acepta ese monto un día más.
export const drawPaidInFull = (totalPaid, now = Date.now()) => Number(totalPaid) >= (saleOpen(now, 86400000) ? DRAW_SALE.price : DRAW_PRICE_USD) - 0.01;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Las mismas guías en inglés, para quien compra desde la página en inglés
export const DRAW_GUIDES_EN = {
    install: 'https://drive.google.com/file/d/1pIi5e_6Yki5w3BWVZ6DWTLfSzbfkJ32E/view?usp=sharing',
    fl: 'https://drive.google.com/file/d/1h9H5HaAv8KXTwaC2bdzVNt_Z5Y8coSm2/view?usp=sharing',
    protools: 'https://drive.google.com/file/d/1QUJfBm1EBWWd7hkUOjEmeU7Mg2ARx3ll/view?usp=sharing'
};
const WA_URL = 'https://wa.me/51993525005';

// Piezas del correo. Solo bordes y letra negra: Gmail quita los fondos y la letra blanca no se vería.
const p = (t, m = 12) => `<p style="margin:0 0 ${m}px;color:#55555c">${t}</p>`;
const b = (t) => `<b style="color:#18181a">${t}</b>`;
const btn = (href, t) => `<p style="margin:0 0 10px"><a href="${esc(href)}" target="_blank" style="display:inline-block;color:#18181a;border:2px solid #18181a;text-decoration:none;font-weight:700;font-size:15px;padding:12px 22px;border-radius:999px">${t}</a></p>`;
const step = (n, title, body, last) => {
    const line = last ? '' : 'border-bottom:1px solid #dcdce0;';
    return `<tr><td valign="top" style="${line}padding:24px 14px 18px 0;width:40px;vertical-align:top"><div style="width:34px;height:34px;line-height:34px;border:2px solid #18181a;border-radius:19px;text-align:center;font-weight:700;font-size:17px;color:#18181a">${n}</div></td>
<td valign="top" style="${line}padding:24px 0 18px;vertical-align:top"><p style="margin:3px 0 10px;font-size:20px;line-height:1.3;font-weight:700;color:#18181a">${title}</p>${body}</td></tr>
`;
};

const MAIL = {
    es: {
        subject: '🔑 Tu licencia EASY DRAW de por vida + instaladores',
        title: 'Tu EASY DRAW de por vida',
        intro: 'Gracias por tu compra. Abre este correo en tu computadora y sigue estos 4 pasos en orden.',
        steps: [
            ['Descarga EASY DRAW', () => p('Elige tu computadora. Se abre Google Drive: dale a la flecha de descarga.') + btn(DRAW_WIN_URL, 'Descargar para Windows') + btn(DRAW_MAC_URL, 'Descargar para macOS')],
            ['Instálalo', () => p('Cierra tu DAW primero.')
                + p(b('Windows:') + ' clic derecho en el ZIP, "Extraer todo", y doble clic al instalador. Si sale un aviso azul, dale a "Más información" y luego a "Ejecutar de todas formas".')
                + p(b('Mac:') + ' doble clic al archivo .pkg. Si sale un aviso, ciérralo sin mandarlo a la papelera. Luego entra a Configuración del Sistema, Privacidad y seguridad, y dale a "Abrir de todos modos".')
                + btn(DRAW_INSTALL_URL, 'Guía de instalación (Español / English)')],
            ['Pega tu clave', (key) => p('Abre tu DAW, pon EASY DRAW en tu pista de voz y pega esta clave cuando te la pida. En Logic está en Efectos de audio, OFFSZN.') + key],
            ['Dibuja tus efectos', () => p('Dale play una vez para que EASY DRAW escuche tu voz. Cuando veas la onda, elige un efecto y dibújalo sobre la palabra que quieras.')
                + btn(DRAW_FL_URL, 'Guía para FL Studio (Español / English)')
                + p(`¿Usas Pro Tools? Aquí está tu <a href="${esc(DRAW_PROTOOLS_URL)}" target="_blank" style="color:#18181a;font-weight:700">manual para Pro Tools (Español / English)</a>.`, 6)]
        ],
        keyNote: 'Funciona en 2 computadoras y no vence. Guarda este correo.',
        help: [['¿No te aparece en tu DAW?', 'Reinicia tu computadora y abre tu DAW otra vez.'], ['¿Te trabaste en un paso?', 'Mándame una captura y lo vemos.']],
        wa: 'Escríbele a Willie por WhatsApp',
        why: 'Te llegó este correo porque compraste EASY DRAW en OFFSZN.'
    },
    en: {
        subject: '🔑 Your lifetime EASY DRAW license + installers',
        title: 'Your lifetime EASY DRAW',
        intro: 'Thank you for your purchase. Open this email on your computer and follow these 4 steps in order.',
        steps: [
            ['Download EASY DRAW', () => p('Pick your computer. Google Drive opens: click the download arrow.') + btn(DRAW_WIN_URL, 'Download for Windows') + btn(DRAW_MAC_URL, 'Download for macOS')],
            ['Install it', () => p('Close your DAW first.')
                + p(b('Windows:') + ' right click the ZIP, "Extract All", and double click the installer. If a blue warning shows up, click "More info" and then "Run anyway". The installer is in Spanish: Aceptar is OK, Instalar is Install and Finalizar is Finish.')
                + p(b('Mac:') + ' double click the .pkg file. If a warning shows up, close it without moving the file to the Trash. Then go to System Settings, Privacy &amp; Security, and click "Open Anyway".')
                + btn(DRAW_GUIDES_EN.install, 'See the install guide')],
            ['Paste your key', (key) => p('Open your DAW, put EASY DRAW on your vocal track and paste this key when it asks for it. In Logic it is under Audio Effects, OFFSZN.') + key],
            ['Draw your effects', () => p('Press play once so EASY DRAW listens to your vocal. When you see the waveform, pick an effect and draw it over the word you want.')
                + btn(DRAW_GUIDES_EN.fl, 'See the FL Studio guide')
                + p('Using Pro Tools? This manual takes you step by step.') + btn(DRAW_GUIDES_EN.protools, 'See the Pro Tools manual')]
        ],
        keyNote: 'It works on 2 computers and does not expire. Keep this email.',
        help: [['Not showing in your DAW?', 'Restart your computer and open your DAW again.'], ['Stuck on a step?', 'Send me a screenshot and we will sort it out.']],
        wa: 'Message Willie on WhatsApp',
        why: 'You got this email because you bought EASY DRAW at OFFSZN.'
    }
};

// Correo de entrega en 4 pasos, con cada guía donde toca. lang: 'en' para quien compró en inglés; cualquier otra cosa sale en español.
export function drawDeliveryEmail({ serialKey, lang }) {
    const m = lang === 'en' ? MAIL.en : MAIL.es;
    const key = `<div style="border:1px solid #c9c9ce;border-radius:12px;padding:16px;font-family:Menlo,Consolas,monospace;font-size:17px;font-weight:700;letter-spacing:.04em;word-break:break-all;color:#18181a">${esc(serialKey)}</div><p style="margin:10px 0 8px;font-size:13px;color:#55555c">${m.keyNote}</p>`;
    return {
        subject: m.subject,
        html: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px">
<tr><td style="color:#18181a;font-size:15px;line-height:1.6;text-align:left">
<p style="margin:0 0 24px;font-size:15px;font-weight:700;letter-spacing:.04em">OFFSZN</p>
<h1 style="margin:0 0 12px;font-size:28px;line-height:1.15;color:#18181a">${m.title}</h1>
${p(m.intro, 4)}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:15px;line-height:1.6">
${m.steps.map(([title, body], i) => step(i + 1, title, body(key), i === m.steps.length - 1)).join('')}</table>
<div style="border:1px solid #c9c9ce;border-radius:12px;padding:18px 18px 8px;margin:10px 0 0">
${m.help.map(([q, a]) => p(b(q) + ' ' + a)).join('\n')}
${btn(WA_URL, m.wa)}
</div>
<p style="margin:18px 0 0;font-size:12px;color:#55555c">${m.why}</p>
</td></tr></table>
</td></tr></table>`
    };
}
