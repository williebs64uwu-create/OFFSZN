// ─── STAR CHAIN en 3 cuotas (suscripción de PayPal) ──────────────────────────────────────────────────────────────
// Cuota 1 y 2 → clave temporal STAR-SUB de un mes (la del mes anterior se revoca). Cuota 3 → licencia STAR-FULL de por vida.
// Si un cobro falla se revoca la clave temporal hasta que se pague la siguiente cuota.
// Lo que PayPal informa se confirma siempre contra su API: un webhook falso no puede crear licencias.
import { STAR_WIN_URL, STAR_MAC_URL } from '../../shared/config/starDelivery.js';
import crypto from 'crypto';
import { dunningEmail, dunningStage, isFinal, ownerNotice } from '../../shared/store/starDunning.js';
import { supabase } from '../database/connection.js';
import { sendOffsznEmail } from '../../shared/utils/mailer.js';
import { recordIncome } from './financeService.js';
import { PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET, PAYPAL_ENVIRONMENT } from '../../shared/config/config.js';
import {
    STAR_PRODUCT_ID, STAR_INSTALLMENTS, STAR_INSTALLMENT_USD, licenseForPayment, subExpiry,
    starProductBody, starPlanBody, findCompletedSale, firstCompletedSale
} from '../../shared/store/starPlan.js';

const API = PAYPAL_ENVIRONMENT === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
const OWNER_EMAIL = 'willie2008garay@gmail.com';
const SITE = 'https://offszn.lat';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(String(e || '').trim());

// ─── PayPal ───────────────────────────────────────────────────────────────────────────────────────────────────
async function accessToken() {
    if (!PAYPAL_CLIENT_ID || !PAYPAL_CLIENT_SECRET) throw new Error('PayPal no está configurado en el servidor.');
    const res = await fetch(`${API}/v1/oauth2/token`, {
        method: 'POST',
        headers: { Authorization: `Basic ${Buffer.from(`${PAYPAL_CLIENT_ID}:${PAYPAL_CLIENT_SECRET}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'grant_type=client_credentials'
    });
    const data = await res.json();
    if (!data.access_token) throw new Error('PayPal rechazó las credenciales del servidor.');
    return data.access_token;
}

async function paypal(path, { method = 'GET', body, requestId } = {}) {
    const res = await fetch(`${API}${path}`, {
        method,
        headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json', ...(requestId ? { 'PayPal-Request-Id': requestId } : {}) },
        body: body ? JSON.stringify(body) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || data.details?.[0]?.description || `PayPal respondió ${res.status}`);
    return data;
}

// % de descuento de un cupón válido para STAR CHAIN (solo cupones del producto 5003). 0 si no existe o no vale.
export async function getStarCouponPercent(code) {
    const c = String(code || '').trim().toUpperCase();
    if (!c) return 0;
    const { data } = await supabase.from('coupons').select('discount_percent, applies_to, applies_to_id, valid_from, valid_to').eq('code', c).maybeSingle();
    if (!data || data.applies_to !== 'product' || String(data.applies_to_id) !== String(STAR_PRODUCT_ID)) return 0;
    const now = Date.now();
    if (data.valid_from && now < new Date(data.valid_from).getTime()) return 0;
    if (data.valid_to && now > new Date(data.valid_to).getTime()) return 0;
    return Number(data.discount_percent) || 0;
}

// ─── Plan de PayPal (se crea una sola vez desde el CRM) ───────────────────────────────────────────────────────
export async function getStarPlanId() {
    if (process.env.STAR_PAYPAL_PLAN_ID) return process.env.STAR_PAYPAL_PLAN_ID.trim();
    const { data } = await supabase.from('star_config').select('value').eq('key', 'paypal_plan_id').maybeSingle();
    return data?.value || null;
}

export async function createStarPlan() {
    const existing = await getStarPlanId();
    if (existing) return { planId: existing, created: false };
    const product = await paypal('/v1/catalogs/products', { method: 'POST', body: starProductBody(), requestId: 'offszn-star-product-v1' });
    const plan = await paypal('/v1/billing/plans', { method: 'POST', body: starPlanBody(product.id), requestId: 'offszn-star-plan-v1' });
    const { error } = await supabase.from('star_config').upsert([
        { key: 'paypal_plan_id', value: plan.id, updated_at: new Date().toISOString() },
        { key: 'paypal_product_id', value: product.id, updated_at: new Date().toISOString() }
    ], { onConflict: 'key' });
    if (error) throw error;
    return { planId: plan.id, productId: product.id, created: true };
}

const getSubscription = (id) => paypal(`/v1/billing/subscriptions/${encodeURIComponent(id)}`);

async function listTransactions(sub) {
    const start = new Date(new Date(sub.start_time || Date.now()).getTime() - 86400000).toISOString();
    const end = new Date(Date.now() + 86400000).toISOString();
    const data = await paypal(`/v1/billing/subscriptions/${encodeURIComponent(sub.id)}/transactions?start_time=${encodeURIComponent(start)}&end_time=${encodeURIComponent(end)}`);
    return data.transactions || [];
}

// ─── Licencias ────────────────────────────────────────────────────────────────────────────────────────────────
const part = () => crypto.randomBytes(4).toString('hex').toUpperCase();

export async function issueLicense({ kind, userId, email = null }) {
    const serial = `STAR-${kind === 'full' ? 'FULL' : 'SUB'}-${part()}-${part()}`;
    const { error } = await supabase.from('plugin_licenses').insert({
        serial_key: serial,
        plugin_name: 'STAR CHAIN',
        license_type: kind === 'full' ? 'lifetime' : 'subscription',
        status: 'active',
        expires_at: kind === 'full' ? null : subExpiry(),
        max_devices: 2,
        user_id: userId || null
    });
    if (error) throw error;
    return serial;
}

// Revoca las claves temporales de esta suscripción que sigan activas.
async function revokeSubLicenses(subscriptionId, exceptSerial = null) {
    const { data: rows } = await supabase.from('star_subscription_payments').select('license_serial').eq('subscription_id', subscriptionId).eq('license_type', 'subscription');
    const serials = (rows || []).map((r) => r.license_serial).filter((s) => s && s !== exceptSerial);
    if (!serials.length) return 0;
    const { data } = await supabase.from('plugin_licenses').update({ status: 'revoked' }).in('serial_key', serials).eq('status', 'active').select('serial_key');
    return data?.length || 0;
}

// ─── Correos ──────────────────────────────────────────────────────────────────────────────────────────────────
const shell = (inner) => `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#222;max-width:560px">${inner}</div>`;
const keyBox = (serial) => `<p style="background:#f4f4f5;border-radius:8px;padding:14px 16px;font-family:monospace;font-size:17px;letter-spacing:1px"><b>${esc(serial)}</b></p>`;

async function emailBuyer({ to, n, serial, kind }) {
    if (!validEmail(to)) throw new Error('el correo del comprador no es válido');
    const full = kind === 'full';
    const html = shell(`
        <p>${full ? '¡Completaste tus 3 cuotas! 🎉' : `¡Gracias por tu cuota ${n} de ${STAR_INSTALLMENTS}!`}</p>
        <p>${full ? 'Esta es tu licencia <b>STAR CHAIN FULL</b>, de por vida. Reemplaza a la clave temporal anterior:' : `Esta es tu clave de <b>STAR CHAIN</b> para este mes. ${n > 1 ? 'Reemplaza a la clave del mes pasado: actívala en tu plugin.' : ''}`}</p>
        ${keyBox(serial)}
        ${full ? '' : `<p style="color:#555;font-size:13px">Cuando se cobre tu siguiente cuota recibirás una clave nueva. Si un cobro falla, la clave se suspende hasta que se pague.</p>`}
        <p><a href="${STAR_WIN_URL}">Descargar el instalador de Windows</a></p>
        <p>¿Usas Mac? <a href="${STAR_MAC_URL}">Descarga el instalador de macOS (.rar)</a>. Si no se abre, escríbele a Willie por WhatsApp.</p>
        <p>¿Dudas? Escríbele a Willie por <a href="https://wa.me/51993525005">WhatsApp</a>.</p>`);
    await sendOffsznEmail({ to, subject: full ? '🔑 Tu licencia STAR CHAIN FULL de por vida' : `🔑 Tu clave STAR CHAIN · cuota ${n} de ${STAR_INSTALLMENTS}`, html, fromName: 'OFFSZN', type: 'transactional' });
    return true;
}

// Manda el correo de la clave al comprador. Si falla, lo intenta una vez más; si sigue fallando devuelve el motivo para avisarle a Willie.
export async function deliverKeyEmail(args) {
    let last = null;
    for (let attempt = 1; attempt <= 2; attempt += 1) {
        try { await emailBuyer(args); return { ok: true, attempts: attempt }; } catch (e) { last = e; console.warn(`[STAR sub] correo comprador (intento ${attempt}):`, e.message); if (attempt === 1) await new Promise((r) => setTimeout(r, 1500)); }
    }
    return { ok: false, error: String((last && last.message) || 'error desconocido').slice(0, 160) };
}

// Links de pago único para retomar las cuotas que faltan. Se cambian sin tocar código en star_config:
//   recovery_link   → falló la cuota 2 (faltan 2 cuotas)
//   recovery_link_3 → falló la cuota 3 (falta 1 cuota)
const DEFAULT_RECOVERY_LINKS = {
    recovery_link: 'https://www.paypal.com/ncp/payment/H5DC4XHDK8H58',
    recovery_link_3: 'https://www.paypal.com/ncp/payment/RQFV3P3JRKR38'
};
async function getRecoveryLink(key) {
    try {
        const { data } = await supabase.from('star_config').select('value').eq('key', key).maybeSingle();
        const v = String(data?.value || '').trim();
        return /^https:\/\//i.test(v) ? v : DEFAULT_RECOVERY_LINKS[key];
    } catch { return DEFAULT_RECOVERY_LINKS[key]; }
}

// toMain: además va al correo donde Willie recibe su resumen semanal (finance_settings.report_email), para los avisos en los que tiene algo que hacer.
async function emailOwner({ subject, lines, toMain = false }) {
    const to = [OWNER_EMAIL];
    if (toMain) {
        const { data } = await supabase.from('finance_settings').select('value').eq('key', 'report_email').maybeSingle();
        const main = String(data?.value?.email || '').trim().toLowerCase();
        if (validEmail(main) && main !== OWNER_EMAIL) to.push(main);
    }
    const html = shell(lines.map((l) => `<p style="margin:4px 0">${l}</p>`).join(''));
    const sent = await Promise.allSettled(to.map((t) => sendOffsznEmail({ to: t, subject, fromName: 'OFFSZN Ventas', html })));
    const failed = sent.filter((r) => r.status === 'rejected');
    if (failed.length === to.length) throw failed[0].reason;
}

// ─── Registro de la suscripción y de cada cuota ───────────────────────────────────────────────────────────────
async function ensureSubscription({ id, email, planId, userId = null }) {
    const { data: existing } = await supabase.from('star_subscriptions').select('*').eq('subscription_id', id).maybeSingle();
    if (existing) {
        // Un correo escrito por el comprador en el checkout manda sobre el de la cuenta de PayPal
        if (validEmail(email) && existing.email !== email.toLowerCase()) {
            await supabase.from('star_subscriptions').update({ email: email.toLowerCase(), updated_at: new Date().toISOString() }).eq('subscription_id', id);
            existing.email = email.toLowerCase();
        }
        return existing;
    }
    const row = { subscription_id: id, email: String(email || '').toLowerCase(), plan_id: planId, user_id: userId, status: 'active' };
    const { data, error } = await supabase.from('star_subscriptions').upsert(row, { onConflict: 'subscription_id', ignoreDuplicates: true }).select('*').maybeSingle();
    if (error) throw error;
    return data || (await supabase.from('star_subscriptions').select('*').eq('subscription_id', id).single()).data;
}

async function recordOrder({ email, saleId, amountUsd, kind, n }) {
    const { data: order, error } = await supabase.from('orders').insert({
        user_id: null, guest_email: email, total_price: amountUsd, amount: amountUsd, status: 'completed', transaction_id: saleId, product_id: STAR_PRODUCT_ID
    }).select('id').single();
    if (error) { console.warn('[STAR sub] orders:', error.message); return; }
    await supabase.from('order_items').insert({ order_id: order.id, product_id: STAR_PRODUCT_ID, price_at_purchase: amountUsd, quantity: 1, license_name: kind === 'full' ? 'lifetime' : 'subscription' });
    if (n === 1) {
        const { data: p } = await supabase.from('products').select('sales_count').eq('id', STAR_PRODUCT_ID).maybeSingle();
        if (p) await supabase.from('products').update({ sales_count: (p.sales_count || 0) + 1 }).eq('id', STAR_PRODUCT_ID);
    }
}

// Procesa UNA cuota cobrada (idempotente por sale_id). Devuelve la licencia entregada.
export async function processStarPayment({ subscription, saleId, amountUsd, feeUsd = null, netUsd = null, paidAt }) {
    const { data: already } = await supabase.from('star_subscription_payments').select('*').eq('sale_id', saleId).maybeSingle();
    if (already) return { duplicate: true, serial: already.license_serial, n: already.n, kind: already.license_type === 'lifetime' ? 'full' : 'sub' };

    // Reclama el número de cuota; si dos procesos chocan, el índice único deja pasar solo a uno.
    let n = null;
    for (let attempt = 0; attempt < 3 && n === null; attempt++) {
        const { count } = await supabase.from('star_subscription_payments').select('sale_id', { count: 'exact', head: true }).eq('subscription_id', subscription.subscription_id);
        const candidate = (count || 0) + 1;
        const { error } = await supabase.from('star_subscription_payments').insert({
            sale_id: saleId, subscription_id: subscription.subscription_id, n: candidate, amount_usd: amountUsd || STAR_INSTALLMENT_USD, paid_at: paidAt || new Date().toISOString()
        });
        if (!error) n = candidate;
        else if (error.code === '23505') {
            const { data: again } = await supabase.from('star_subscription_payments').select('*').eq('sale_id', saleId).maybeSingle();
            if (again) return { duplicate: true, serial: again.license_serial, n: again.n, kind: again.license_type === 'lifetime' ? 'full' : 'sub' };
        } else throw error;
    }
    if (n === null) throw new Error('No se pudo asignar el número de cuota.');

    const { kind, licenseType } = licenseForPayment(n);
    const serial = await issueLicense({ kind, userId: subscription.user_id });
    await supabase.from('star_subscription_payments').update({ license_serial: serial, license_type: licenseType }).eq('sale_id', saleId);
    await revokeSubLicenses(subscription.subscription_id, serial); // la clave del mes anterior (o todas, al llegar a FULL)

    await supabase.from('star_subscriptions').update({
        payments_count: n, status: n >= STAR_INSTALLMENTS ? 'completed' : 'active', last_payment_at: paidAt || new Date().toISOString(), updated_at: new Date().toISOString()
    }).eq('subscription_id', subscription.subscription_id);

    await recordOrder({ email: subscription.email, saleId, amountUsd: amountUsd || STAR_INSTALLMENT_USD, kind, n });
    // Libro de finanzas: la cuota con su bruto, comisión y neto de PayPal. Nunca rompe la entrega.
    await recordIncome({
        source: 'subscription', ref: saleId, occurred_at: paidAt || new Date().toISOString(), email: subscription.email, product: `STAR CHAIN · cuota ${n} de ${STAR_INSTALLMENTS}`, product_id: STAR_PRODUCT_ID,
        method: 'paypal', currency: 'USD', gross: amountUsd || STAR_INSTALLMENT_USD, fee: feeUsd, net: netUsd, status: 'confirmed', verified: true, by_willie: false, note: null, order_id: null
    });
    const mail = await deliverKeyEmail({ to: subscription.email, n, serial, kind });
    await emailOwner({
        subject: `${mail.ok ? '💸' : '⚠️ [CORREO NO ENVIADO]'} [MARKETPLACE · PLUGIN · STAR CHAIN · CUOTA ${n}/${STAR_INSTALLMENTS}] $${Number(amountUsd || STAR_INSTALLMENT_USD).toFixed(2)} USD`,
        lines: [`<b>${esc(subscription.email)}</b> pagó la cuota ${n} de ${STAR_INSTALLMENTS} de STAR CHAIN.`, `Entregado: <b>${kind === 'full' ? 'licencia FULL de por vida' : 'clave temporal de 1 mes'}</b> <code>${esc(serial)}</code>`, `Suscripción PayPal: ${esc(subscription.subscription_id)}`,
            mail.ok ? '✅ El correo con la clave sí salió hacia el cliente.' : `⚠️ <b>OJO: el correo con la clave NO le llegó al cliente</b> (motivo: ${esc(mail.error)}). La clave ya está creada y activa: mándasela tú por WhatsApp o por correo.`]
    }).catch((e) => console.warn('[STAR sub] correo owner:', e.message));
    return { duplicate: false, serial, n, kind, mailOk: mail.ok };
}

// ─── Cuota que no pasa o suscripción cancelada: correos al cliente ───────────────────────────────────────────
// Cada cuota fallida guarda su estado en star_config (dunning_<suscripción>_<cuota>) y cada correo su marca (mail_<suscripción>_<cuota>_<etapa>):
// la marca se crea antes de enviar, así nunca sale dos veces, y se borra si el envío falla para que el repaso lo intente otra vez.
const dunningKey = (row) => `dunning_${row.subscription_id}_${(Number(row.payments_count) || 0) + 1}`;
const readState = async (row) => { try { return JSON.parse(await cfgGet(dunningKey(row))); } catch { return null; } };

// ¿Pagó las cuotas por fuera de la suscripción (link, Yape, Binance, Mercado Pago) después de esa fecha? Se mira en finanzas.
async function paidOutside(row, since) {
    const { data, error } = await supabase.from('finance_income').select('product, source, status, occurred_at').ilike('email', row.email);
    if (error) throw error;
    return (data || []).some((i) => /star chain/i.test(i.product || '') && i.source !== 'subscription' && ['confirmed', 'pending_review'].includes(i.status) && new Date(i.occurred_at) >= new Date(since));
}

async function activeKeyUntil(subscriptionId) {
    const { data: rows } = await supabase.from('star_subscription_payments').select('license_serial').eq('subscription_id', subscriptionId);
    const serials = (rows || []).map((r) => r.license_serial).filter(Boolean);
    if (!serials.length) return null;
    const { data } = await supabase.from('plugin_licenses').select('expires_at').in('serial_key', serials).eq('status', 'active');
    const until = (data || []).map((l) => l.expires_at).filter((d) => d && new Date(d) > new Date()).sort().pop();
    return until || null;
}

async function sendDunningEmail(row, state, stage) {
    const paid = Number(row.payments_count) || 0;
    if (!stage || paid < 1 || paid >= STAR_INSTALLMENTS || !validEmail(row.email)) return false;
    const key = `mail_${row.subscription_id}_${paid + 1}_${stage}`;
    const { error } = await supabase.from('star_config').insert({ key, value: new Date().toISOString(), updated_at: new Date().toISOString() });
    if (error) { if (error.code === '23505') return false; throw error; }
    try {
        const link = await getRecoveryLink(paid >= STAR_INSTALLMENTS - 1 ? 'recovery_link_3' : 'recovery_link');
        const mail = dunningEmail(stage, { email: row.email, paid, link, cancelled: Boolean(state.cancelled), activeUntil: state.cancelled ? await activeKeyUntil(row.subscription_id) : null });
        await sendOffsznEmail({ to: row.email, ...mail, fromName: 'OFFSZN', type: 'transactional' });
        return true;
    } catch (e) {
        await supabase.from('star_config').delete().eq('key', key);
        throw e;
    }
}

// Cobro fallido: se revocan las claves temporales hasta que se pague la siguiente cuota y se avisa (una vez por fallo, aunque PayPal repita el aviso).
async function handlePaymentFailed(subscription, event, sub) {
    const now = new Date().toISOString();
    // Sin estado guardado y ya en past_due: venía fallando de antes y Willie ya le escribió a mano.
    const state = await readState(subscription) || { firstAt: now, attempts: 0, events: [], legacy: subscription.status === 'past_due' };
    const eventId = event?.id || null;
    if (eventId && state.events.includes(eventId)) return { duplicate: true };
    if (eventId) state.events.push(eventId);
    const wasFinal = isFinal(state);
    if (event?.event_type === 'BILLING.SUBSCRIPTION.SUSPENDED') state.suspended = true;
    else { state.attempts = Math.max(state.attempts + 1, Number(sub?.billing_info?.failed_payments_count) || 0); state.lastAt = now; }
    state.lastAt ||= now;
    await cfgSet(dunningKey(subscription), JSON.stringify(state));

    const revoked = await revokeSubLicenses(subscription.subscription_id);
    await supabase.from('star_subscriptions').update({ status: 'past_due', last_failed_at: now, updated_at: now }).eq('subscription_id', subscription.subscription_id);
    if (!state.legacy) await sendDunningEmail(subscription, state, 'failed').catch((e) => console.warn('[STAR sub] correo fallo:', e.message)); // si no sale, lo reintenta el repaso
    if (!(wasFinal && event?.event_type === 'BILLING.SUBSCRIPTION.SUSPENDED')) { // la suspensión llega junto al último fallo: un solo aviso
        await emailOwner({ toMain: true, ...ownerNotice({ email: subscription.email, subscriptionId: subscription.subscription_id, paid: Number(subscription.payments_count) || 0, state, revoked }) }).catch(() => {});
    }
    return { revoked };
}

// Lo llama el repaso (cada 10 min): correo de los 3 días, correo de cierre y los que no salieron a la primera.
export async function sendDunningFollowups(now = Date.now()) {
    const out = { checked: 0, sent: 0, failed: 0 };
    const { data: rows, error } = await supabase.from('star_subscriptions').select('*').in('status', ['past_due', 'cancelled']);
    if (error) throw error;
    for (const row of rows || []) {
        try {
            const state = await readState(row);
            const since = state?.firstAt || row.last_failed_at;
            if (!since) continue;
            if (await paidOutside(row, since)) {
                // Pagó por fuera: no se le cobra más por correo, pero su suscripción sigue viva en PayPal
                if (row.status === 'past_due') await alertOnce(`alert_double_${row.subscription_id}`, `⚠️ [STAR CHAIN] Cancela la suscripción de ${row.email}`, [`<b>${esc(row.email)}</b> pagó por fuera de la suscripción, pero PayPal todavía puede cobrarle su cuota. Cancela en PayPal la suscripción <b>${esc(row.subscription_id)}</b>.`], true);
                continue;
            }
            const stage = dunningStage(state, now);
            if (!stage) continue;
            out.checked++;
            if (await sendDunningEmail(row, state, stage)) out.sent++;
        } catch (e) { out.failed++; console.warn('[STAR sub] seguimiento:', row.subscription_id, e.message); }
    }
    return out;
}

// ─── Confirmación desde el navegador (justo después de aprobar la suscripción) ───────────────────────────────
export async function confirmStarSubscription({ subscriptionId, email, userId }) {
    const planId = await getStarPlanId();
    if (!planId) throw Object.assign(new Error('Las cuotas aún no están habilitadas.'), { status: 503 });
    const sub = await getSubscription(subscriptionId);
    if (sub.plan_id !== planId) throw Object.assign(new Error('Esta suscripción no es de STAR CHAIN.'), { status: 400 });
    if (!['ACTIVE', 'APPROVED', 'APPROVAL_PENDING'].includes(sub.status)) throw Object.assign(new Error('La suscripción no está activa.'), { status: 400 });

    const buyerEmail = validEmail(email) ? email : sub.subscriber?.email_address;
    if (!validEmail(buyerEmail)) throw Object.assign(new Error('Falta un correo válido.'), { status: 400 });
    const row = await ensureSubscription({ id: subscriptionId, email: buyerEmail, planId, userId });

    // El primer cobro puede tardar unos segundos en aparecer: se reintenta antes de rendirse (el webhook lo completa igual).
    for (let attempt = 0; attempt < 3; attempt++) {
        const first = firstCompletedSale(await listTransactions(sub));
        if (first) {
            const r = await processStarPayment({ subscription: row, saleId: first.saleId, amountUsd: first.amountUsd, feeUsd: first.feeUsd, netUsd: first.netUsd, paidAt: first.paidAt });
            return { ok: true, pending: false, serialKey: r.serial, n: r.n, email: row.email };
        }
        await new Promise((res) => setTimeout(res, 2000));
    }
    return { ok: true, pending: true, email: row.email };
}

// ─── Repaso automático contra PayPal (red de seguridad) ──────────────────────────────────────────────────────
// Cada pocos minutos un cron le pregunta a PayPal qué avisos de cobro mandó y qué cobros tienen las suscripciones abiertas, y registra los que
// falten (la venta queda anotada aunque la página, el webhook o el navegador del cliente hayan fallado). Es seguro repetirlo: cada cobro se registra una sola vez.
const cfgGet = async (key) => (await supabase.from('star_config').select('value').eq('key', key).maybeSingle()).data?.value || null;
const cfgSet = (key, value) => supabase.from('star_config').upsert([{ key, value, updated_at: new Date().toISOString() }], { onConflict: 'key' });
// Avisa a Willie una sola vez por motivo (para no llenar su correo con un cron cada 10 minutos).
async function alertOnce(key, subject, lines, toMain = false) {
    if (await cfgGet(key)) return;
    await cfgSet(key, new Date().toISOString());
    await emailOwner({ subject, lines, toMain }).catch(() => {});
}

async function listSaleEvents(hours) {
    const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z'); // PayPal rechaza las fechas con milisegundos (400)
    const start = iso(Date.now() - hours * 3600000), end = iso(Date.now());
    let path = `/v1/notifications/webhooks-events?page_size=100&event_type=PAYMENT.SALE.COMPLETED&start_time=${encodeURIComponent(start)}&end_time=${encodeURIComponent(end)}`;
    const events = [];
    for (let page = 0; page < 5 && path; page++) {
        const data = await paypal(path);
        events.push(...(data.events || []));
        const next = (data.links || []).find((l) => l.rel === 'next');
        path = next ? String(next.href).replace(API, '') : null;
    }
    return events;
}

// ─── Recordatorios del próximo pago: 3 días y 1 día antes ────────────────────────────────────────────────────
// Lo llama el mismo cron del repaso (cada 10 min), pero solo trabaja cada 2 horas. La fecha del cobro se lee de PayPal (next_billing_time),
// y cada aviso se manda una sola vez por suscripción y por ciclo (queda anotado en star_config con la clave reminder_<suscripción>_<fecha>_<3d|1d>).
const REMINDER_EVERY_MS = 2 * 3600000;

async function emailUpcomingPayment({ to, n, when, stage }) {
    if (!validEmail(to)) return false;
    const last = n >= STAR_INSTALLMENTS;
    const date = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'long', timeZone: 'America/Lima' }).format(when);
    const days = stage === '1d' ? '1 día' : '3 días';
    const html = shell(`
        <p>Tu próximo pago de <b>STAR CHAIN</b> es en <b>${days}</b>.</p>
        <p>Cuota ${n} de ${STAR_INSTALLMENTS} · <b>$${STAR_INSTALLMENT_USD.toFixed(2)} USD</b>. PayPal la cobrará automáticamente el <b>${esc(date)}</b>.</p>
        <p>Revisa que tengas saldo o fondos disponibles en tu método de pago de PayPal para que el cobro no falle.</p>
        ${last ? '<p>Al pagar esta última cuota recibirás tu licencia <b>FULL</b>, de por vida.</p>' : ''}
        <p>¿Dudas? Escríbele a Willie por <a href="https://wa.me/51993525005">WhatsApp</a>: 993 525 005.</p>`);
    await sendOffsznEmail({ to, subject: `STAR CHAIN · Tu próximo pago es en ${days}`, html, fromName: 'OFFSZN', type: 'transactional' });
    return true;
}

export async function sendPaymentReminders({ force = false } = {}) {
    const out = { checked: 0, sent: 0, failed: 0 };
    if (!force) {
        const lastRun = await cfgGet('reminders_last_run');
        if (lastRun && Date.now() - new Date(lastRun).getTime() < REMINDER_EVERY_MS) return { ...out, skipped: true };
    }
    await cfgSet('reminders_last_run', new Date().toISOString());
    const { data: subs } = await supabase.from('star_subscriptions').select('*').eq('status', 'active');
    for (const row of subs || []) {
        const paid = row.payments_count || 0;
        if (paid < 1 || paid >= STAR_INSTALLMENTS) continue;
        // La siguiente cuota cae ~30 días después de la última: antes de los 25 días no hace falta preguntarle a PayPal.
        if (!row.last_payment_at || Date.now() - new Date(row.last_payment_at).getTime() < 25 * 86400000) continue;
        out.checked++;
        try {
            const sub = await getSubscription(row.subscription_id);
            const next = sub?.billing_info?.next_billing_time;
            if (String(sub?.status).toUpperCase() !== 'ACTIVE' || !next) continue;
            const when = new Date(next);
            const hours = (when.getTime() - Date.now()) / 3600000;
            const stage = hours > 0 && hours <= 24 ? '1d' : hours > 24 && hours <= 72 ? '3d' : null;
            if (!stage) continue;
            const key = `reminder_${row.subscription_id}_${when.toISOString().slice(0, 10)}_${stage}`;
            if (await cfgGet(key)) continue;
            await emailUpcomingPayment({ to: row.email, n: paid + 1, when, stage });
            await cfgSet(key, new Date().toISOString());
            out.sent++;
        } catch (e) { out.failed++; console.warn('[STAR sub] recordatorio:', row.subscription_id, e.message); }
    }
    return out;
}

export async function reconcileStarPayments({ hours = 48 } = {}) {
    const out = { events: 0, recovered: 0, failed: [], polled: 0 };
    const recovered = [];

    // 1) Avisos de cobro que PayPal mandó (aunque nuestro servidor los haya perdido)
    let events = [];
    try { events = await listSaleEvents(hours); }
    catch (e) {
        out.listError = e.message;
        await alertOnce(`alert_list_${Math.floor(Date.now() / 21600000)}`, '⚠️ [STAR CHAIN] El repaso automático no pudo leer los avisos de PayPal', [`Motivo: <b>${esc(e.message)}</b>. Mientras tanto siguen funcionando el webhook y la confirmación de la página.`]);
    }
    for (const ev of events) {
        const saleId = ev.resource?.id, subId = ev.resource?.billing_agreement_id;
        if (!saleId || !String(subId || '').startsWith('I-')) continue;
        const { data: done } = await supabase.from('star_subscription_payments').select('sale_id').eq('sale_id', saleId).maybeSingle();
        if (done) continue;
        out.events++;
        try { if (!(await handleStarWebhook(ev))) continue; } // false = suscripción de otro producto
        catch (e) { out.failed.push({ saleId, error: e.message }); continue; }
        const { data: now } = await supabase.from('star_subscription_payments').select('sale_id').eq('sale_id', saleId).maybeSingle();
        if (now) { out.recovered++; recovered.push(saleId); }
        else out.failed.push({ saleId, error: 'PayPal aún no lista el cobro' });
    }

    // 2) Suscripciones abiertas sin cobro reciente registrado: se mira directo en PayPal (cubre la cuota 1 y los meses siguientes)
    const { data: subs } = await supabase.from('star_subscriptions').select('*').eq('status', 'active');
    for (const row of subs || []) {
        const stale = !row.last_payment_at || Date.now() - new Date(row.last_payment_at).getTime() > 27 * 86400000;
        if (!stale || (row.payments_count || 0) >= STAR_INSTALLMENTS) continue;
        out.polled++;
        try {
            const sub = await getSubscription(row.subscription_id);
            for (const t of await listTransactions(sub)) {
                const sale = findCompletedSale([t], t.id);
                if (!sale) continue;
                const r = await processStarPayment({ subscription: row, saleId: sale.saleId, amountUsd: sale.amountUsd, feeUsd: sale.feeUsd, netUsd: sale.netUsd, paidAt: sale.paidAt });
                if (!r.duplicate) { out.recovered++; recovered.push(sale.saleId); }
            }
        } catch (e) { out.failed.push({ saleId: row.subscription_id, error: e.message }); }
    }

    out.dunning = await sendDunningFollowups().catch((e) => ({ error: e.message }));
    out.reminders = await sendPaymentReminders().catch((e) => ({ error: e.message }));

    if (recovered.length) await emailOwner({ subject: `✅ [STAR CHAIN] El repaso automático registró ${recovered.length} cobro(s) que faltaban`, lines: [`Cobros recuperados: <b>${esc(recovered.join(', '))}</b>. Ya se les entregó su clave.`] }).catch(() => {});
    for (const f of out.failed) {
        // Un cobro recién hecho puede tardar unos minutos en poder leerse: solo se avisa una vez por cobro y siempre queda para el próximo repaso
        await alertOnce(`alert_${f.saleId}`, `⚠️ [STAR CHAIN] Cobro sin registrar: ${f.saleId}`, [`El repaso automático no pudo registrar <b>${esc(f.saleId)}</b>: ${esc(f.error)}. Seguirá intentando; si el cliente espera su clave, regístrala a mano.`]);
    }
    return out;
}

// ─── Webhook de PayPal: devuelve true si el evento era de STAR CHAIN (y ya se atendió) ───────────────────────
export async function handleStarWebhook(event) {
    const type = event?.event_type || '';
    const isSale = type === 'PAYMENT.SALE.COMPLETED';
    const isSubEvent = type.startsWith('BILLING.SUBSCRIPTION.');
    if (!isSale && !isSubEvent) return false;

    const subscriptionId = isSale ? event.resource?.billing_agreement_id : event.resource?.id;
    if (!subscriptionId || !String(subscriptionId).startsWith('I-')) return false;

    const planId = await getStarPlanId();
    if (!planId) return false;
    let sub;
    // PayPal a veces tarda unos segundos en poder leer una suscripción recién creada: se reintenta; si no se puede, se lanza el error
    // (el controlador responde 500 y PayPal reintenta el aviso) y se avisa a Willie para que no dependa del cliente.
    for (let attempt = 1; attempt <= 3 && !sub; attempt++) {
        try { sub = await getSubscription(subscriptionId); }
        catch (e) { console.warn(`[STAR sub] webhook ${type}: no se pudo leer ${subscriptionId} (intento ${attempt}/3): ${e.message}`); if (attempt < 3) await new Promise((r) => setTimeout(r, 1500)); }
    }
    if (!sub) {
        await emailOwner({ subject: `⚠️ [STAR CHAIN] Aviso de PayPal sin procesar (${type})`, lines: [`PayPal avisó <b>${esc(type)}</b> de la suscripción <b>${esc(subscriptionId)}</b> pero no se pudo leer. PayPal reintentará solo; si el cliente pagó y no recibe su clave, regístrala a mano.`] }).catch(() => {});
        throw new Error(`no se pudo leer la suscripción ${subscriptionId}`);
    }
    if (sub.plan_id !== planId) return false; // otra suscripción (créditos de OFFSZN, etc.): la atiende el flujo de siempre

    const row = await ensureSubscription({ id: subscriptionId, email: sub.subscriber?.email_address, planId });

    if (isSale) {
        // El cobro puede tardar unos segundos en aparecer en la lista de PayPal: se reintenta (si es falso, nunca aparece y se ignora).
        let sale = null;
        for (let attempt = 1; attempt <= 3 && !sale; attempt++) {
            sale = findCompletedSale(await listTransactions(sub), event.resource?.id);
            if (!sale && attempt < 3) await new Promise((r) => setTimeout(r, 2000));
        }
        // No aparece como cobrado: o es un aviso falso o PayPal aún no lo lista. Se lanza el error para que PayPal reintente más tarde (un falso nunca aparecerá).
        if (!sale) throw new Error(`pago ${event.resource?.id} aún no confirmado por PayPal`);
        await processStarPayment({ subscription: row, saleId: sale.saleId, amountUsd: sale.amountUsd, feeUsd: sale.feeUsd, netUsd: sale.netUsd, paidAt: sale.paidAt });
        return true;
    }
    if (type === 'BILLING.SUBSCRIPTION.PAYMENT.FAILED' || type === 'BILLING.SUBSCRIPTION.SUSPENDED') {
        if (row.status !== 'completed') await handlePaymentFailed(row, event, sub);
        return true;
    }
    if (type === 'BILLING.SUBSCRIPTION.CANCELLED') {
        // Cancelada por el comprador o por ti: la clave del mes en curso sigue hasta su vencimiento; no se cobran más cuotas.
        if (row.status !== 'completed' && row.status !== 'cancelled') {
            const now = new Date().toISOString();
            const state = await readState(row) || { firstAt: now, lastAt: now, attempts: 0, events: [], legacy: row.status === 'past_due' };
            state.cancelled = true;
            await cfgSet(dunningKey(row), JSON.stringify(state));
            // Si ya pagó por fuera, la cancelación es solo para no cobrarle doble: no se le escribe.
            const outside = await paidOutside(row, row.last_payment_at || now).catch(() => true);
            if (!state.legacy && !outside) await sendDunningEmail(row, state, 'post').catch((e) => console.warn('[STAR sub] correo cancelación:', e.message));
        }
        await supabase.from('star_subscriptions').update({ status: row.status === 'completed' ? 'completed' : 'cancelled', updated_at: new Date().toISOString() }).eq('subscription_id', subscriptionId);
        await emailOwner({ subject: `ℹ️ [STAR CHAIN] Suscripción cancelada: ${row.email}`, toMain: true, lines: [`<b>${esc(row.email)}</b> canceló sus cuotas (llevaba ${row.payments_count} de ${STAR_INSTALLMENTS}).`, '<b>Qué hacer:</b> nada. PayPal ya no le cobrará.'] }).catch(() => {});
        return true;
    }
    if (type === 'BILLING.SUBSCRIPTION.EXPIRED') {
        await supabase.from('star_subscriptions').update({ status: 'completed', updated_at: new Date().toISOString() }).eq('subscription_id', subscriptionId);
        return true;
    }
    return true;
}
