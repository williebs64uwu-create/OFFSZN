// Cuotas de STAR CHAIN que no pasan: cuándo se le escribe al cliente y qué dice cada correo. Funciones puras (sin red ni base de datos).
//   failed → apenas falla el cobro · follow → 3 días después si sigue sin pagar · post → cierre (un solo correo) si no pagó o si canceló
import { STAR_INSTALLMENTS } from './starPlan.js';
import { PAY_METHODS, WILLIE_WHATSAPP, amountText, messageForCustomer, priceFor, waToWillie } from './pendingPayments.js';

const DAY = 86400000;
export const FOLLOW_DAYS = 3;       // desde el primer intento fallido
export const LAST_ATTEMPT = 3;      // PayPal suele intentarlo 3 veces, una cada ~5 días
const POST_AFTER_FINAL_DAYS = 2;    // tras el último intento: deja tiempo para que Willie le escriba primero
const POST_MIN_DAYS = 5;            // nunca se cierra antes de 5 días del primer fallo
const POST_SILENCE_DAYS = 10;       // PayPal dejó de intentarlo sin avisar

const NAMES = { paypal: 'PayPal o tarjeta', yape: 'Yape', binance: 'Binance', mp_argentina: 'Mercado Pago' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shell = (inner) => `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#222;max-width:560px">${inner}<p>Willie Inspired · OFFSZN</p></div>`;

export const isFinal = (state) => Boolean(state.suspended) || (state.attempts || 0) >= LAST_ATTEMPT;

// Qué correo toca ahora. legacy = ya venía fallando antes de que existieran estos correos (Willie le escribió a mano): no se le manda nada.
export function dunningStage(state, now = Date.now()) {
    if (!state || state.legacy) return null;
    if (state.cancelled) return 'post';
    const first = now - new Date(state.firstAt).getTime(), last = now - new Date(state.lastAt).getTime();
    if (last >= POST_SILENCE_DAYS * DAY || (isFinal(state) && last >= POST_AFTER_FINAL_DAYS * DAY && first >= POST_MIN_DAYS * DAY)) return 'post';
    return first >= FOLLOW_DAYS * DAY ? 'follow' : 'failed';
}

const owed = (n) => (n === 1 ? 'la cuota que te falta' : `las ${n} cuotas que te faltan`);

function payOptions(email, left, link) {
    const items = PAY_METHODS.map((m) => {
        const label = `<b>${NAMES[m]}</b> · ${amountText(priceFor(m, left))}${m === 'yape' || m === 'mp_argentina' ? ' aprox.' : ''}`;
        const href = m === 'paypal' ? link : waToWillie(email, m, left);
        return `<li style="margin:0 0 6px">${label}: <a href="${esc(href)}">${m === 'paypal' ? 'pagar aquí' : 'pedir los datos por WhatsApp'}</a></li>`;
    });
    return `<ul style="padding-left:20px">${items.join('')}</ul>
        <p>Cuando pagues, <a href="${esc(waToWillie(email, 'paypal', left, true).replace(/%20por%20PayPal/, ''))}">avísame por WhatsApp</a>: te envío tu licencia y cancelo tu suscripción para que PayPal no te cobre otra vez.</p>`;
}
const alreadyPaid = '<p style="color:#555;font-size:13px">Si ya pagaste, ignora este correo.</p>';
const doubts = `<p>¿Dudas? Escríbeme por <a href="https://wa.me/${WILLIE_WHATSAPP}">WhatsApp</a>: +51 993 525 005</p>`;

// paid = cuotas ya pagadas · link = link de pago único de PayPal · activeUntil = fecha hasta la que sigue activa su clave (solo si canceló)
export function dunningEmail(stage, { email, paid, link, cancelled = false, activeUntil = null }) {
    const n = paid + 1, left = STAR_INSTALLMENTS - paid, options = payOptions(email, left, link);
    if (stage === 'failed') return {
        subject: `STAR CHAIN · No pasó el pago de tu cuota ${n}`,
        html: shell(`<p>¡Hola!</p>
        <p>PayPal no pudo cobrar la cuota ${n} de ${STAR_INSTALLMENTS} de tu <b>STAR CHAIN</b>, por eso tu clave quedó en pausa. Suele pasar por saldo o por la tarjeta.</p>
        <p>Tienes dos formas de reactivarlo:</p>
        <p><b>1. Esperar el próximo intento.</b> Deja saldo o una tarjeta activa en PayPal. Lo vuelve a intentar en unos días y, apenas pase, te llega una clave nueva a este correo.</p>
        <p><b>2. Pagar ahora ${owed(left)}</b> y recibir tu licencia de por vida:</p>
        ${options}${doubts}`)
    };
    if (stage === 'follow') return {
        subject: `STAR CHAIN · Tu cuota ${n} sigue pendiente`,
        html: shell(`<p>¡Hola!</p>
        <p>La cuota ${n} de ${STAR_INSTALLMENTS} de tu <b>STAR CHAIN</b> sigue sin pasar y tu clave está en pausa.</p>
        <p>Si quieres seguir usándolo, revisa tu saldo o tu tarjeta en PayPal, o paga ${owed(left)} y te queda de por vida:</p>
        ${options}${alreadyPaid}${doubts}`)
    };
    const until = activeUntil ? new Date(activeUntil).toLocaleDateString('es-PE', { timeZone: 'America/Lima', day: 'numeric', month: 'long' }) : null;
    if (cancelled) return {
        subject: 'STAR CHAIN · Tu suscripción quedó cancelada',
        html: shell(`<p>¡Hola!</p>
        <p>Tu suscripción de <b>STAR CHAIN</b> quedó cancelada y PayPal ya no te cobrará más cuotas. ${until ? `Tu clave sigue activa hasta el <b>${esc(until)}</b>.` : 'Tu clave ya no está activa.'}</p>
        <p>Si más adelante quieres retomarlo, no empiezas de cero: ya pagaste ${paid} de ${STAR_INSTALLMENTS}. Pagas ${owed(left)} y te queda de por vida:</p>
        ${options.replace(' y cancelo tu suscripción para que PayPal no te cobre otra vez', '')}
        <p>Si no, gracias por probarlo. No te enviaré más correos sobre estas cuotas.</p>${alreadyPaid}`)
    };
    return {
        subject: 'STAR CHAIN · ¿Quieres seguir con tus cuotas?',
        html: shell(`<p>¡Hola!</p>
        <p>PayPal intentó cobrar la cuota ${n} de ${STAR_INSTALLMENTS} de tu <b>STAR CHAIN</b> y no pasó, así que tu clave sigue en pausa.</p>
        <p><b>Si quieres seguir</b>, ya pagaste ${paid} de ${STAR_INSTALLMENTS}. Pagas ${owed(left)} y te queda de por vida:</p>
        ${options}
        <p><b>Si ya no quieres seguir</b>, <a href="https://wa.me/${WILLIE_WHATSAPP}?text=${encodeURIComponent(`Hola Willie, soy ${email}. Ya no quiero seguir con las cuotas de STAR CHAIN, cancela mi suscripción por favor.`)}">avísame por WhatsApp</a> y cancelo tu suscripción.</p>
        <p>Gracias por probarlo. Este es el último correo que te envío sobre estas cuotas.</p>${alreadyPaid}`)
    };
}

// Aviso a Willie. En el último intento le deja el mensaje listo para copiar y mandar por WhatsApp.
export function ownerNotice({ email, subscriptionId, paid, state, revoked }) {
    const n = paid + 1, final = isFinal(state);
    const lines = [`Falló el cobro de la cuota ${n} de ${STAR_INSTALLMENTS} de <b>${esc(email)}</b> (intento ${state.attempts || 1}). Claves revocadas ahora: ${revoked}.`, `Suscripción PayPal: ${esc(subscriptionId)}`,
        state.legacy ? 'Ya venía fallando de antes: a este cliente NO se le mandan los correos automáticos.' : `El cliente recibe un correo cuando falla y otro a los ${FOLLOW_DAYS} días si sigue sin pagar.`];
    if (!final) lines.push(`<b>Qué hacer:</b> ${state.legacy ? 'si quieres recuperarlo, escríbele tú.' : 'nada por ahora. Te aviso si hay que escribirle por WhatsApp.'}`);
    if (!final) return { subject: `⚠️ [STAR CHAIN · PAGO FALLIDO] ${email}`, lines };
    const message = messageForCustomer({ total_installments: STAR_INSTALLMENTS, paid_installments: paid });
    return {
        subject: `📲 [STAR CHAIN · ESCRÍBELE POR WHATSAPP] ${email} · ${state.suspended ? 'PayPal suspendió su suscripción' : `${state.attempts} intentos fallidos`}`,
        lines: [...lines, '<b>Qué hacer:</b> escríbele tú por WhatsApp con este mensaje. PayPal ya no debería intentarlo más.', `<span style="display:block;background:#f4f4f5;border-radius:8px;padding:12px 14px">${esc(message).replace(/\n/g, '<br>')}</span>`,
            'Si paga por fuera de PayPal, cancela su suscripción para que no se le cobre doble.']
    };
}
