// ─── Pagos pendientes del CRM: cuotas de STAR CHAIN que Willie cobra a mano (Yape, Binance, Mercado Pago, Payhip) ────
// Las suscripciones de PayPal NO van aquí: esas se cobran solas (starSubscriptionService).
import { supabase } from '../database/connection.js';
import { sendOffsznEmail } from '../../shared/utils/mailer.js';
import { getSettings, recordManualIncome } from './financeService.js';
import { issueLicense, deliverKeyEmail } from './starSubscriptionService.js';
import { subExpiry, STAR_PRODUCT_ID } from '../../shared/store/starPlan.js';
import { PAY_METHODS, remaining, priceFor, bookingFor, approxPen, messageForCustomer, reminderEmail } from '../../shared/store/pendingPayments.js';

const ARS_RATE_DEFAULT = 0.0019; // soles por peso, solo si todavía no hay pesos ya cobrados para medirlo
const bad = (message, status = 400) => Object.assign(new Error(message), { status });
const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(String(e || ''));
const now = () => new Date().toISOString();

async function rates() {
    const [s, { data }] = await Promise.all([getSettings(), supabase.from('finance_income').select('gross, settled_pen').eq('currency', 'ARS').eq('status', 'confirmed')]);
    const done = (data || []).filter((r) => Number(r.settled_pen) > 0 && Number(r.gross) > 0);
    const gross = done.reduce((a, r) => a + Number(r.gross), 0);
    return { usdRate: s.withdraw.rate, binanceRate: s.binanceRate, arsRate: gross ? done.reduce((a, r) => a + Number(r.settled_pen), 0) / gross : ARS_RATE_DEFAULT };
}

export async function listPending() {
    const [{ data, error }, rate] = await Promise.all([supabase.from('pending_payments').select('*').order('due_at', { ascending: true }), rates()]);
    if (error) throw error;
    const items = (data || []).filter((r) => r.status !== 'cancelled').map((r) => {
        const n = remaining(r);
        const price = priceFor(r.method, n);
        return {
            ...r, remaining: n, price, approxPen: approxPen(price, rate), message: messageForCustomer(r),
            booking: Object.fromEntries(PAY_METHODS.map((m) => [m, Array.from({ length: n }, (_, i) => bookingFor(m, i + 1, rate.binanceRate))]))
        };
    });
    return { pending: items.filter((r) => r.status === 'pending'), paid: items.filter((r) => r.status === 'paid').sort((a, b) => String(b.last_paid_at).localeCompare(String(a.last_paid_at))) };
}

export async function addPending({ email, name, whatsapp, method, dueAt, paid, note }) {
    const mail = String(email || '').trim().toLowerCase();
    const phone = String(whatsapp || '').replace(/\D/g, '');
    if (mail && !validEmail(mail)) throw bad('Ese correo no es válido.');
    if (!mail && !phone) throw bad('Escribe el correo o el WhatsApp del cliente.');
    if (method && !PAY_METHODS.includes(method)) throw bad('Elige un medio de pago de la lista.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dueAt || ''))) throw bad('Elige la fecha en que le toca pagar.');
    const done = Number(paid);
    if (![1, 2].includes(done)) throw bad('Elige cuántas cuotas ya pagó: 1 o 2.');
    const row = {
        email: mail || null, name: String(name || '').trim().slice(0, 80) || null, whatsapp: phone || null, method: method || null, paid_installments: done, total_installments: 3,
        due_at: new Date(`${dueAt}T12:00:00-05:00`).toISOString(), status: 'pending', note: String(note || '').trim().slice(0, 300) || null
    };
    const { data, error } = await supabase.from('pending_payments').insert(row).select('*').single();
    if (error) throw error;
    return data;
}

export async function cancelPending(id) {
    const { data, error } = await supabase.from('pending_payments').update({ status: 'cancelled', updated_at: now() }).eq('id', String(id)).eq('status', 'pending').select('id');
    if (error) throw error;
    if (!data?.length) throw bad('Ese pago ya no está pendiente.', 404);
}

// PayPal ya anota solo los cobros reales. Si el cobro de este cliente ya está en el libro (mismo monto, sin correo), se le pone su nombre en vez de contarlo dos veces.
async function linkPayPalCharge({ amount, email, product, note }) {
    const { data } = await supabase.from('finance_income').select('*').eq('source', 'paypal').eq('currency', 'USD').eq('status', 'confirmed').gte('occurred_at', new Date(Date.now() - 30 * 86400000).toISOString());
    const hit = (data || []).filter((r) => !r.email && Math.abs(Number(r.gross) - amount) < 0.01).sort((a, b) => String(b.occurred_at).localeCompare(String(a.occurred_at)))[0];
    if (!hit) return null;
    const { error } = await supabase.from('finance_income').update({ email, product, note: [hit.note, note].filter(Boolean).join(' · ').slice(0, 300) }).eq('id', hit.id);
    if (error) throw error;
    return hit;
}

// "Ya pagó": anota la venta, crea la clave que le toca (un mes más o FULL de por vida) y, si se pide, se la manda por correo.
export async function markPaid(id, { installments, method, amount, sendKey }) {
    const { data: row, error } = await supabase.from('pending_payments').select('*').eq('id', String(id)).maybeSingle();
    if (error) throw error;
    if (!row || row.status !== 'pending') throw bad('Ese pago ya no está pendiente.', 409);
    const n = Number(installments);
    if (!Number.isInteger(n) || n < 1 || n > remaining(row)) throw bad('Revisa cuántas cuotas pagó.');
    if (!PAY_METHODS.includes(method)) throw bad('Elige por dónde pagó.');
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) throw bad('Escribe cuánto pagó.');

    const before = Number(row.paid_installments);
    const after = before + n;
    const full = after >= Number(row.total_installments);
    // Reserva primero: si se hace doble clic, solo uno pasa (la condición sobre paid_installments falla para el segundo).
    const claim = await supabase.from('pending_payments').update({ paid_installments: after, status: full ? 'paid' : 'pending', last_paid_at: now(), last_paid_method: method, updated_at: now() })
        .eq('id', row.id).eq('status', 'pending').eq('paid_installments', before).select('id');
    if (claim.error) throw claim.error;
    if (!claim.data?.length) throw bad('Ese pago ya se registró.', 409);
    const undo = () => supabase.from('pending_payments').update({ paid_installments: before, status: 'pending', last_paid_at: row.last_paid_at ?? null, last_paid_method: row.last_paid_method ?? null }).eq('id', row.id);

    const product = `STAR CHAIN · ${n === 1 ? `cuota ${after}` : `cuotas ${before + 1} y ${after}`} de ${row.total_installments}`;
    const note = `Pagos pendientes: ${row.email || row.name || row.whatsapp}`;
    const currency = bookingFor(method, 1, 1).currency;
    let linked = null;
    try {
        if (method === 'paypal') linked = await linkPayPalCharge({ amount: value, email: row.email, product, note });
        if (!linked) {
            const out = await recordManualIncome({ serial: `CUOTA-${row.id}-${after}`, email: row.email, product, productId: STAR_PRODUCT_ID, currency, amount: value, method, note });
            if (!out.ok) throw bad(out.error, out.status || 500);
        }
    } catch (e) { await undo(); throw e; }

    // Desde aquí el pago ya está anotado: si algo falla se avisa, pero no se deshace.
    const kind = full ? 'full' : 'sub';
    let serial = null; let mail = { ok: false, skipped: true };
    try {
        serial = await issueLicense({ kind, userId: null });
        await supabase.from('pending_payments').update({ license_key: serial, notified_at: null, remind_at: null, ...(full ? {} : { due_at: subExpiry() }) }).eq('id', row.id);
        if (sendKey && validEmail(row.email)) mail = await deliverKeyEmail({ to: row.email, n: after, serial, kind });
    } catch (e) { console.error('[Pendientes] clave:', e.message); }
    return { serial, kind, mail, linked: Boolean(linked), email: row.email };
}

// Correo de cobro con todas las opciones de pago. "previous" es el último envío que vio quien lo pide: evita mandarlo dos veces a la vez.
export async function sendReminder(id, previous = null) {
    const { data: row, error } = await supabase.from('pending_payments').select('*').eq('id', String(id)).maybeSingle();
    if (error) throw error;
    if (!row || row.status !== 'pending') throw bad('Ese pago ya no está pendiente.', 409);
    if (!validEmail(row.email)) throw bad('Este cliente no tiene correo: escríbele por WhatsApp.');
    if ((row.notified_at || null) !== (previous || null)) throw bad('Ese correo ya se envió. Actualiza la página.', 409);
    let claim = supabase.from('pending_payments').update({ notified_at: now(), updated_at: now() }).eq('id', row.id).eq('status', 'pending');
    claim = await (row.notified_at ? claim.eq('notified_at', row.notified_at) : claim.is('notified_at', null)).select('id');
    if (claim.error) throw claim.error;
    if (!claim.data?.length) throw bad('Ese correo ya se envió.', 409);
    try {
        await sendOffsznEmail({ to: row.email, ...reminderEmail(row), fromName: 'Willie Inspired', type: 'transactional' });
    } catch (e) {
        await supabase.from('pending_payments').update({ notified_at: row.notified_at ?? null }).eq('id', row.id);
        throw bad(`No se pudo enviar: ${e.message}`, 502);
    }
    return { email: row.email };
}

// Repaso automático: envía los correos programados (remind_at) que ya tocan. Si uno falla, lo reintenta durante 24 horas.
export async function sendDueReminders() {
    const { data, error } = await supabase.from('pending_payments').select('id').eq('status', 'pending').is('notified_at', null).lte('remind_at', now()).gte('remind_at', new Date(Date.now() - 86400000).toISOString());
    if (error) throw error;
    let sent = 0;
    for (const r of data || []) { try { await sendReminder(r.id); sent++; } catch (e) { console.error('[Pendientes] aviso:', e.message); } }
    return sent;
}
