// Pagos pendientes (cuotas que Willie cobra a mano): montos, textos y enlaces. Funciones puras (sin red ni base de datos).
import { STAR_INSTALLMENT_USD } from './starPlan.js';

export const WILLIE_WHATSAPP = '51993525005';
export const PAY_LINKS = { // links de PayPal de pago único, según cuántas cuotas faltan
    1: 'https://www.paypal.com/ncp/payment/RQFV3P3JRKR38',
    2: 'https://www.paypal.com/ncp/payment/H5DC4XHDK8H58'
};
// Precio aproximado de UNA cuota en cada medio (regla de Willie, 22-dic-2026). Binance se cobra en USDT pero se anota en soles, que es como llega a Yape.
export const INSTALLMENT_PRICE = {
    paypal: { currency: 'USD', amount: STAR_INSTALLMENT_USD },
    yape: { currency: 'PEN', amount: 55 },
    binance: { currency: 'USDT', amount: STAR_INSTALLMENT_USD },
    mp_argentina: { currency: 'ARS', amount: 25000 }
};
export const PAY_METHODS = Object.keys(INSTALLMENT_PRICE);
const NAMES = { paypal: 'PayPal', yape: 'Yape', binance: 'Binance', mp_argentina: 'Mercado Pago' };

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export const remaining = (row) => Math.max(0, Number(row.total_installments) - Number(row.paid_installments));

export function priceFor(method, n) {
    const p = INSTALLMENT_PRICE[method] || INSTALLMENT_PRICE.paypal;
    return { currency: p.currency, amount: r2(p.amount * n) };
}

// Monto con el que se anota la venta en finanzas (Binance pasa a soles).
export function bookingFor(method, n, binanceRate) {
    const p = priceFor(method, n);
    return p.currency === 'USDT' ? { currency: 'PEN', amount: r2(p.amount * binanceRate) } : p;
}

export function amountText({ currency, amount }) {
    if (currency === 'PEN') return `S/ ${amount}`;
    if (currency === 'ARS') return `${Number(amount).toLocaleString('es-AR')} ARS`;
    return `${Number(amount).toFixed(2)} ${currency}`;
}

// Mensaje listo para que Willie se lo mande al cliente por WhatsApp.
export function messageForCustomer(row) {
    const n = remaining(row);
    const lines = ['yape', 'mp_argentina', 'binance'].map((m) => `• ${NAMES[m]}: ${amountText(priceFor(m, n))}${m === 'binance' ? '' : ' aprox.'}`);
    return [`Hola${row.name ? ` ${row.name}` : ''}! Te escribe Willie. Para tener STAR CHAIN de por vida te ${n === 1 ? 'falta 1 cuota' : `faltan ${n} cuotas`}.`, '', 'Puedes pagar por:',
        `• PayPal o tarjeta: ${amountText(priceFor('paypal', n))} ${PAY_LINKS[n] || PAY_LINKS[2]}`, ...lines, '', 'Dime cuál prefieres y te paso los datos.'].join('\n');
}

// Enlace al WhatsApp de Willie con el correo del cliente y el medio de pago ya escritos.
export function waToWillie(email, method, n, paid = false) {
    const what = n === 1 ? 'la última cuota' : `las ${n} cuotas`;
    return `https://wa.me/${WILLIE_WHATSAPP}?text=${encodeURIComponent(`Hola Willie, soy ${email}. ${paid ? 'Ya pagué' : 'Quiero pagar'} ${what} de STAR CHAIN por ${NAMES[method]}.`)}`;
}

const limaDay = (d) => new Date(new Date(d).getTime() - 5 * 3600000).toISOString().slice(0, 10);
const limaText = (d) => new Date(d).toLocaleDateString('es-PE', { timeZone: 'America/Lima', day: 'numeric', month: 'long' });

// Correo de cobro: dice cuándo vence y da todas las opciones de pago, primero la que ya usó.
export function reminderEmail(row, now = Date.now()) {
    const n = remaining(row);
    const [due, today] = [limaDay(row.due_at), limaDay(now)];
    const when = due < today ? 'ya venció' : due === today ? 'vence hoy' : `vence el ${limaText(row.due_at)}`;
    const order = [...PAY_METHODS].sort((a, b) => (b === row.method) - (a === row.method));
    const btn = (href, text) => `<a href="${esc(href)}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;border-radius:8px;padding:9px 14px;font-size:14px">${text}</a>`;
    const item = (m) => `<div style="border:1px solid #e4e4e7;border-radius:10px;padding:12px 14px;margin:0 0 10px"><p style="margin:0 0 8px"><b>${NAMES[m]}${m === 'paypal' ? ' o tarjeta' : ''}</b> · ${amountText(priceFor(m, n))}${m === 'yape' || m === 'mp_argentina' ? ' aprox.' : ''}</p>${m === 'paypal'
        ? `${btn(PAY_LINKS[n] || PAY_LINKS[2], 'Pagar con PayPal')}<p style="margin:8px 0 0;font-size:13px">Cuando termines, <a href="${esc(waToWillie(row.email, m, n, true))}">avísame por WhatsApp</a>.</p>`
        : btn(waToWillie(row.email, m, n), `Pagar por ${NAMES[m]}`)}</div>`;
    return {
        subject: `STAR CHAIN · Tu clave ${when}`,
        html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#222;max-width:560px">
            <p>¡Hola${row.name ? ` ${esc(row.name)}` : ''}!</p>
            <p>Tu clave mensual de <b>STAR CHAIN</b> ${when}${due < today ? ` (${limaText(row.due_at)})` : ''}. Ya pagaste ${row.paid_installments} de ${row.total_installments} cuotas.</p>
            <p>Para seguir usándolo y que sea tuyo <b>de por vida</b>, paga ${n === 1 ? 'la cuota que te falta' : `las ${n} cuotas que te faltan`}. Elige cómo:</p>
            ${order.map(item).join('')}
            <p>Apenas confirme tu pago, te envío tu licencia FULL.</p>
            <p>¿Dudas? Escríbeme por WhatsApp: <a href="https://wa.me/${WILLIE_WHATSAPP}">+51 993 525 005</a></p>
            <p>Willie Inspired · OFFSZN</p></div>`
    };
}

// Valor aproximado en soles, solo para sumar el total por cobrar.
export function approxPen({ currency, amount }, { usdRate, binanceRate, arsRate }) {
    const rate = { PEN: 1, USD: usdRate, USDT: binanceRate, ARS: arsRate }[currency];
    return r2(amount * rate);
}
