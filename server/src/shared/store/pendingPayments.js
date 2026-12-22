// Pagos pendientes (cuotas que Willie cobra a mano): montos, textos y enlaces. Funciones puras (sin red ni base de datos).
import { STAR_INSTALLMENT_USD } from './starPlan.js';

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

// Valor aproximado en soles, solo para sumar el total por cobrar.
export function approxPen({ currency, amount }, { usdRate, binanceRate, arsRate }) {
    const rate = { PEN: 1, USD: usdRate, USDT: binanceRate, ARS: arsRate }[currency];
    return r2(amount * rate);
}
