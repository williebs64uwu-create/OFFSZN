// STAR CHAIN en 3 cuotas: ciclo completo con una base de datos y un PayPal simulados (sin red).
//   node --test --experimental-test-module-mocks tests/star-subscription.test.mjs
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

// ─── Base de datos en memoria (solo lo que usa el servicio) ───────────────────────────────────────────────────
const tables = {};
const reset = () => { for (const k of Object.keys(tables)) delete tables[k]; };
const T = (name) => (tables[name] ||= []);
const UNIQUE = { star_subscriptions: [['subscription_id']], star_subscription_payments: [['sale_id'], ['subscription_id', 'n']], star_config: [['key']] };
let autoId = 1;

class Query {
    constructor(table) { this.table = table; this.filters = []; this.op = 'select'; this.opts = {}; }
    select(_cols, opts = {}) { if (this.op === 'select') this.opts = opts; this.returning = true; return this; }
    insert(row) { this.op = 'insert'; this.row = row; return this; }
    upsert(rows, o = {}) { this.op = 'upsert'; this.rows = [].concat(rows); this.conflict = o; return this; }
    delete() { this.op = 'delete'; return this; }
    ilike(c, v) { this.filters.push((r) => String(r[c] ?? '').toLowerCase() === String(v).toLowerCase()); return this; }
    update(patch) { this.op = 'update'; this.patch = patch; return this; }
    eq(c, v) { this.filters.push((r) => r[c] === v); return this; }
    in(c, vals) { this.filters.push((r) => vals.includes(r[c])); return this; }
    match() { return T(this.table).filter((r) => this.filters.every((f) => f(r))); }
    run() {
        const rows = T(this.table);
        if (this.op === 'insert' || this.op === 'upsert') {
            const incoming = this.op === 'insert' ? [this.row] : this.rows;
            const out = [];
            for (const raw of incoming) {
                const row = { id: autoId++, ...raw };
                const dup = (UNIQUE[this.table] || []).some((cols) => rows.some((r) => cols.every((c) => r[c] === row[c])));
                if (dup) {
                    if (this.op === 'upsert' && this.conflict.ignoreDuplicates) continue;
                    if (this.op === 'upsert') { const cols = String(this.conflict.onConflict).split(','); Object.assign(rows.find((r) => cols.every((c) => r[c] === row[c])), raw); continue; }
                    return { data: null, error: { code: '23505', message: 'duplicate key' } };
                }
                rows.push(row); out.push(row);
            }
            return { data: out, error: null };
        }
        if (this.op === 'update') { const hit = this.match(); hit.forEach((r) => Object.assign(r, this.patch)); return { data: hit, error: null }; }
        if (this.op === 'delete') { const hit = this.match(); tables[this.table] = rows.filter((r) => !hit.includes(r)); return { data: hit, error: null }; }
        const hit = this.match();
        return { data: hit, error: null, count: hit.length };
    }
    then(res, rej) {
        const r = this.run();
        if (this.opts.head) r.data = null;
        return Promise.resolve(r).then(res, rej);
    }
    maybeSingle() { const r = this.run(); return Promise.resolve({ ...r, data: r.data?.[0] ?? null }); }
    single() { const r = this.run(); return Promise.resolve({ ...r, data: r.data?.[0] ?? null, error: r.data?.[0] ? null : r.error || { message: 'no rows' } }); }
}
const supabase = { from: (t) => new Query(t) };

const emails = [];
mock.module('../src/infrastructure/database/connection.js', { namedExports: { supabase } });
mock.module('../src/shared/utils/mailer.js', { namedExports: { sendOffsznEmail: async (m) => { if (globalThis.__failBuyerMail && m.to !== 'willie2008garay@gmail.com') throw new Error('Brevo caído'); emails.push(m); } } });
mock.module('../src/shared/config/config.js', { namedExports: { PAYPAL_CLIENT_ID: 'id', PAYPAL_CLIENT_SECRET: 'secret', PAYPAL_ENVIRONMENT: 'live' } });

const svc = await import('../src/infrastructure/services/starSubscriptionService.js');

// ─── PayPal simulado ──────────────────────────────────────────────────────────────────────────────────────────
const SUB_ID = 'I-TESTSTAR0001';
let paypalTx = [];
let paypalEvents = [];
globalThis.fetch = async (url) => {
    const u = String(url);
    const json = (b) => ({ ok: true, status: 200, json: async () => b });
    if (u.includes('/oauth2/token')) return json({ access_token: 'tok' });
    if (u.includes('/webhooks-events')) return json({ events: paypalEvents, links: [] });
    if (u.includes('/transactions')) return json({ transactions: paypalTx });
    if (u.includes(`/subscriptions/${SUB_ID}`)) return json({ id: SUB_ID, plan_id: 'P-STAR', status: 'ACTIVE', start_time: '2026-11-01T00:00:00Z', subscriber: { email_address: 'comprador@correo.com' }, ...(globalThis.__nextBilling ? { billing_info: { next_billing_time: globalThis.__nextBilling } } : {}) });
    if (u.includes('/subscriptions/I-OTHER')) return json({ id: 'I-OTHER', plan_id: 'P-OTRO', status: 'ACTIVE' });
    return { ok: false, status: 404, json: async () => ({}) };
};
const sale = (id, status = 'COMPLETED') => ({ id, status, time: '2026-11-01T00:00:00Z', amount_with_breakdown: { gross_amount: { value: '16.33' } } });
const saleEvent = (id) => ({ event_type: 'PAYMENT.SALE.COMPLETED', resource: { id, billing_agreement_id: SUB_ID } });
const licenses = () => T('plugin_licenses').filter((l) => l.plugin_name === 'STAR CHAIN');
const byStatus = (s) => licenses().filter((l) => l.status === s);

test('cuotas: 1 y 2 dan clave SUB de un mes (la anterior se revoca), un cobro fallido las suspende y la 3 da FULL', async () => {
    reset(); emails.length = 0; process.env.STAR_PAYPAL_PLAN_ID = 'P-STAR';
    T('products').push({ id: 5003, sales_count: 0 });

    // Cuota 1
    paypalTx = [sale('S1')];
    assert.equal(await svc.handleStarWebhook(saleEvent('S1')), true);
    assert.equal(licenses().length, 1);
    assert.match(licenses()[0].serial_key, /^STAR-SUB-/);
    assert.equal(licenses()[0].license_type, 'subscription');
    assert.ok(licenses()[0].expires_at);
    assert.equal(T('orders').length, 1);
    assert.equal(T('orders')[0].total_price, 16.33);
    assert.equal(T('products')[0].sales_count, 1);
    assert.ok(emails.some((m) => m.to === 'comprador@correo.com' && /cuota 1 de 3/.test(m.subject)));
    assert.ok(emails.some((m) => m.to === 'willie2008garay@gmail.com' && /CUOTA 1\/3/.test(m.subject)));

    // El mismo cobro llegando otra vez (navegador + webhook) no duplica nada
    await svc.handleStarWebhook(saleEvent('S1'));
    assert.equal(licenses().length, 1);
    assert.equal(T('orders').length, 1);

    // Cuota 2: clave nueva y la del mes anterior queda revocada
    paypalTx = [sale('S1'), sale('S2')];
    await svc.handleStarWebhook(saleEvent('S2'));
    assert.equal(licenses().length, 2);
    assert.equal(byStatus('active').length, 1);
    assert.equal(byStatus('revoked').length, 1);
    assert.match(byStatus('active')[0].serial_key, /^STAR-SUB-/);

    // Cobro fallido: se revoca la clave activa hasta que se pague
    await svc.handleStarWebhook({ event_type: 'BILLING.SUBSCRIPTION.PAYMENT.FAILED', resource: { id: SUB_ID } });
    assert.equal(byStatus('active').length, 0);
    assert.equal(T('star_subscriptions')[0].status, 'past_due');
    assert.ok(emails.some((m) => /No pasó el pago de tu cuota 3/.test(m.subject)));

    // Cuota 3 (pagada después del fallo): FULL de por vida
    paypalTx = [sale('S1'), sale('S2'), sale('S3')];
    await svc.handleStarWebhook(saleEvent('S3'));
    const full = byStatus('active');
    assert.equal(full.length, 1);
    assert.match(full[0].serial_key, /^STAR-FULL-/);
    assert.equal(full[0].license_type, 'lifetime');
    assert.equal(full[0].expires_at, null);
    assert.equal(T('star_subscriptions')[0].status, 'completed');
    assert.equal(T('orders').length, 3);
    assert.equal(T('products')[0].sales_count, 1); // solo la cuota 1 cuenta como venta nueva del producto
});

test('un webhook falso (cobro que PayPal no confirma) no crea licencias, y otras suscripciones no se tocan', async () => {
    reset(); emails.length = 0; process.env.STAR_PAYPAL_PLAN_ID = 'P-STAR';
    paypalTx = [];
    // es de STAR pero PayPal no lo confirma: se lanza error (el controlador responde 500 y PayPal reintenta); nunca crea nada
    await assert.rejects(() => svc.handleStarWebhook(saleEvent('FAKE')), /no confirmado/);
    assert.equal(licenses().length, 0);
    assert.equal(T('orders').length, 0);
    // Una suscripción de otro plan la atiende el flujo de siempre
    assert.equal(await svc.handleStarWebhook({ event_type: 'PAYMENT.SALE.COMPLETED', resource: { id: 'X', billing_agreement_id: 'I-OTHER' } }), false);
    // Eventos que no son de suscripción tampoco
    assert.equal(await svc.handleStarWebhook({ event_type: 'CHECKOUT.ORDER.APPROVED', resource: { id: 'O1' } }), false);
});

test('el cobro tarda en aparecer en PayPal: el webhook falla (500 y PayPal reintenta) y al reintentar registra la venta una sola vez', async () => {
    reset(); emails.length = 0; process.env.STAR_PAYPAL_PLAN_ID = 'P-STAR';
    paypalTx = [];
    await assert.rejects(() => svc.handleStarWebhook(saleEvent('S1')), /no confirmado/);
    assert.equal(licenses().length, 0);
    paypalTx = [sale('S1')];                                   // PayPal ya lo lista: llega el reintento
    assert.equal(await svc.handleStarWebhook(saleEvent('S1')), true);
    assert.equal(licenses().length, 1);
    assert.equal(await svc.handleStarWebhook(saleEvent('S1')), true);   // otro reintento: no duplica
    assert.equal(licenses().length, 1);
});

test('repaso automático: registra un cobro cuyo aviso y navegador se perdieron, una sola vez y avisando a Willie', async () => {
    reset(); emails.length = 0; process.env.STAR_PAYPAL_PLAN_ID = 'P-STAR';
    paypalTx = [sale('S1')];
    paypalEvents = [saleEvent('S1'), { event_type: 'PAYMENT.SALE.COMPLETED', resource: { id: 'OTRO', billing_agreement_id: 'I-OTHER' } }];
    const a = await svc.reconcileStarPayments();
    assert.equal(a.recovered, 1);
    assert.equal(a.failed.length, 0);
    assert.equal(licenses().length, 1);                       // la clave de la cuota 1 se creó
    assert.equal(T('star_subscription_payments').length, 1);   // y la suscripción de otro plan no se tocó
    assert.ok(emails.some((e) => /repaso automático/.test(e.subject)));
    const b = await svc.reconcileStarPayments();               // segundo repaso: no duplica nada
    assert.equal(b.recovered, 0);
    assert.equal(licenses().length, 1);
});

test('repaso automático: si PayPal aún no lista el cobro queda pendiente, avisa una sola vez y lo registra cuando aparece', async () => {
    reset(); emails.length = 0; process.env.STAR_PAYPAL_PLAN_ID = 'P-STAR';
    paypalTx = []; paypalEvents = [saleEvent('S9')];
    const a = await svc.reconcileStarPayments();
    assert.equal(a.recovered, 0);
    assert.equal(a.failed.length, 1);
    await svc.reconcileStarPayments();
    assert.equal(emails.filter((e) => /Cobro sin registrar/.test(e.subject)).length, 1);   // un solo aviso, no uno por repaso
    paypalTx = [sale('S9')];
    const c = await svc.reconcileStarPayments();
    assert.equal(c.recovered, 1);
    assert.equal(licenses().length, 1);
});

test('repaso automático: una suscripción abierta cuyo cobro no se registró se completa mirando a PayPal', async () => {
    reset(); emails.length = 0; process.env.STAR_PAYPAL_PLAN_ID = 'P-STAR';
    T('star_subscriptions').push({ subscription_id: SUB_ID, email: 'comprador@correo.com', plan_id: 'P-STAR', status: 'active', payments_count: 0, user_id: null });
    paypalTx = [sale('S1')]; paypalEvents = [];
    const a = await svc.reconcileStarPayments();
    assert.equal(a.polled, 1);
    assert.equal(a.recovered, 1);
    assert.equal(licenses().length, 1);
});

test('confirmar desde el navegador entrega la clave de la cuota 1 y es idempotente', async () => {
    reset(); emails.length = 0; process.env.STAR_PAYPAL_PLAN_ID = 'P-STAR';
    paypalTx = [sale('S1')];
    const a = await svc.confirmStarSubscription({ subscriptionId: SUB_ID, email: 'cliente@correo.com', userId: null });
    assert.equal(a.pending, false);
    assert.match(a.serialKey, /^STAR-SUB-/);
    assert.equal(a.email, 'cliente@correo.com'); // manda el correo escrito en el checkout
    const b = await svc.confirmStarSubscription({ subscriptionId: SUB_ID, email: 'cliente@correo.com', userId: null });
    assert.equal(b.serialKey, a.serialKey);
    assert.equal(licenses().length, 1);
});

test('si el correo con la clave NO le llega al cliente, la clave igual queda activa y a Willie se le avisa claramente', async () => {
    reset(); emails.length = 0; process.env.STAR_PAYPAL_PLAN_ID = 'P-STAR';
    T('products').push({ id: 5003, sales_count: 0 });
    globalThis.__failBuyerMail = true;
    try {
        paypalTx = [sale('F1')];
        assert.equal(await svc.handleStarWebhook(saleEvent('F1')), true);
        assert.equal(licenses().length, 1);                                  // la clave se creó igual
        assert.equal(licenses()[0].status, 'active');
        assert.ok(!emails.some((m) => m.to === 'comprador@correo.com'));     // al cliente no le llegó nada
        const aviso = emails.find((m) => m.to === 'willie2008garay@gmail.com');
        assert.match(aviso.subject, /CORREO NO ENVIADO/);                    // y Willie lo ve desde el asunto
        assert.match(aviso.html, /NO le llegó al cliente/);
        assert.match(aviso.html, new RegExp(licenses()[0].serial_key));      // con la clave para mandársela
    } finally { globalThis.__failBuyerMail = false; }
});

test('recordatorios: avisa 3 días y 1 día antes del próximo pago, una sola vez cada uno, y no avisa si falta mucho', async () => {
    reset(); emails.length = 0; process.env.STAR_PAYPAL_PLAN_ID = 'P-STAR';
    T('star_subscriptions').push({ subscription_id: SUB_ID, email: 'comprador@correo.com', plan_id: 'P-STAR', status: 'active', payments_count: 1, last_payment_at: new Date(Date.now() - 28 * 86400000).toISOString(), user_id: null });
    const reminders = () => emails.filter((e) => /próximo pago/.test(e.subject));

    globalThis.__nextBilling = new Date(Date.now() + 200 * 3600000).toISOString();   // falta mucho
    assert.equal((await svc.sendPaymentReminders({ force: true })).sent, 0);

    globalThis.__nextBilling = new Date(Date.now() + 60 * 3600000).toISOString();    // faltan ~2.5 días
    assert.equal((await svc.sendPaymentReminders({ force: true })).sent, 1);
    assert.equal((await svc.sendPaymentReminders({ force: true })).sent, 0);         // no repite
    assert.equal(reminders().length, 1);
    assert.match(reminders()[0].subject, /3 días/);
    assert.match(reminders()[0].html, /Cuota 2 de 3/);
    assert.match(reminders()[0].html, /993 525 005/);

    globalThis.__nextBilling = new Date(Date.now() + 20 * 3600000).toISOString();    // falta menos de 1 día
    assert.equal((await svc.sendPaymentReminders({ force: true })).sent, 1);
    assert.match(reminders()[1].subject, /1 día/);
    assert.equal((await svc.sendPaymentReminders({ force: true })).sent, 0);
    assert.equal(reminders().length, 2);
    delete globalThis.__nextBilling;
});

test('recordatorios: la cuota 3 avisa que recibe su FULL y una suscripción ya completa no recibe nada', async () => {
    reset(); emails.length = 0; process.env.STAR_PAYPAL_PLAN_ID = 'P-STAR';
    T('star_subscriptions').push({ subscription_id: SUB_ID, email: 'comprador@correo.com', plan_id: 'P-STAR', status: 'active', payments_count: 2, last_payment_at: new Date(Date.now() - 28 * 86400000).toISOString(), user_id: null });
    globalThis.__nextBilling = new Date(Date.now() + 48 * 3600000).toISOString();
    assert.equal((await svc.sendPaymentReminders({ force: true })).sent, 1);
    assert.match(emails.at(-1).html, /Cuota 3 de 3/);
    assert.match(emails.at(-1).html, /FULL/);
    reset(); emails.length = 0;
    T('star_subscriptions').push({ subscription_id: SUB_ID, email: 'comprador@correo.com', plan_id: 'P-STAR', status: 'active', payments_count: 3, last_payment_at: new Date(Date.now() - 28 * 86400000).toISOString(), user_id: null });
    assert.equal((await svc.sendPaymentReminders({ force: true })).sent, 0);
    assert.equal(emails.length, 0);
    delete globalThis.__nextBilling;
});

// ─── Correos cuando una cuota no pasa ─────────────────────────────────────────────────────────────────────────
const OWNER = 'willie2008garay@gmail.com', BUYER = 'comprador@correo.com', D = 86400000;
const toBuyer = () => emails.filter((e) => e.to === BUYER);
const toOwner = () => emails.filter((e) => e.to === OWNER);
const failEvent = (id, type = 'PAYMENT.FAILED') => ({ id, event_type: `BILLING.SUBSCRIPTION.${type}`, resource: { id: SUB_ID } });
const seedSub = (extra = {}) => {
    reset(); emails.length = 0; process.env.STAR_PAYPAL_PLAN_ID = 'P-STAR';
    T('star_subscriptions').push({ subscription_id: SUB_ID, email: BUYER, plan_id: 'P-STAR', status: 'active', payments_count: 1, last_payment_at: new Date(Date.now() - 30 * D).toISOString(), user_id: null, ...extra });
    T('star_subscription_payments').push({ sale_id: 'S1', subscription_id: SUB_ID, n: 1, license_serial: 'STAR-SUB-A', license_type: 'subscription' });
    T('plugin_licenses').push({ serial_key: 'STAR-SUB-A', plugin_name: 'STAR CHAIN', status: 'active', expires_at: new Date(Date.now() + 3 * D).toISOString() });
};

test('cuota fallida: un correo al fallar, otro a los 3 días, aviso de WhatsApp a Willie en el tercer intento y un cierre; nada se repite', async () => {
    seedSub();
    await svc.handleStarWebhook(failEvent('E1'));
    await svc.handleStarWebhook(failEvent('E1')); // PayPal repite el mismo aviso
    assert.equal(toBuyer().length, 1); assert.equal(toOwner().length, 1);
    assert.match(toBuyer()[0].subject, /No pasó el pago de tu cuota 2/);
    assert.match(toBuyer()[0].html, /32\.66 USD/); assert.match(toBuyer()[0].html, /H5DC4XHDK8H58/); assert.match(toBuyer()[0].html, /comprador%40correo\.com/);

    await svc.sendDunningFollowups(Date.now() + 2 * D);
    assert.equal(toBuyer().length, 1);
    await svc.sendDunningFollowups(Date.now() + 3.1 * D); await svc.sendDunningFollowups(Date.now() + 4 * D);
    assert.equal(toBuyer().length, 2);
    assert.match(toBuyer()[1].subject, /sigue pendiente/);

    await svc.handleStarWebhook(failEvent('E2'));
    assert.equal(toBuyer().length, 2);
    assert.doesNotMatch(toOwner().at(-1).subject, /WHATSAPP/);
    await svc.handleStarWebhook(failEvent('E3'));
    await svc.handleStarWebhook(failEvent('E4', 'SUSPENDED')); // llega junto al último fallo: no duplica el aviso
    assert.equal(toOwner().filter((e) => /ESCRÍBELE POR WHATSAPP/.test(e.subject)).length, 1);

    await svc.sendDunningFollowups(Date.now() + 6 * D); await svc.sendDunningFollowups(Date.now() + 30 * D);
    assert.equal(toBuyer().length, 3);
    assert.match(toBuyer()[2].subject, /Quieres seguir/);
});

test('cuota fallida: quien ya venía fallando de antes no recibe correos automáticos (Willie ya le escribió), pero a Willie sí se le avisa', async () => {
    seedSub({ status: 'past_due', last_failed_at: new Date(Date.now() - 5 * D).toISOString() });
    await svc.sendDunningFollowups(Date.now() + 20 * D);
    await svc.handleStarWebhook(failEvent('E1'));
    await svc.sendDunningFollowups(Date.now() + 20 * D);
    await svc.handleStarWebhook(failEvent('E9', 'CANCELLED'));
    assert.equal(toBuyer().length, 0);
    assert.equal(toOwner().length, 2);
});

test('cuota fallida: si paga (por PayPal o por fuera) no se le insiste, y si pagó por fuera Willie recibe el aviso de cancelar la suscripción', async () => {
    seedSub();
    await svc.handleStarWebhook(failEvent('E1'));
    paypalTx = [sale('S1'), sale('S2')];
    await svc.handleStarWebhook(saleEvent('S2'));
    const n = toBuyer().length;
    await svc.sendDunningFollowups(Date.now() + 20 * D);
    assert.equal(toBuyer().length, n);

    seedSub();
    await svc.handleStarWebhook(failEvent('E1'));
    T('finance_income').push({ email: 'Comprador@correo.com', product: 'STAR CHAIN · cuotas 2 y 3', source: 'manual', status: 'confirmed', occurred_at: new Date(Date.now() + 1000).toISOString() });
    await svc.sendDunningFollowups(Date.now() + 4 * D); await svc.sendDunningFollowups(Date.now() + 20 * D);
    assert.equal(toBuyer().length, 1);
    assert.equal(toOwner().filter((e) => /Cancela la suscripción/.test(e.subject)).length, 1);
    await svc.handleStarWebhook(failEvent('E5', 'CANCELLED')); // Willie la cancela: el cliente que ya pagó no recibe "tu suscripción quedó cancelada"
    assert.equal(toBuyer().length, 1);
});

test('cancelar: un solo correo, con la fecha hasta la que sirve su clave y cómo retomar', async () => {
    seedSub();
    await svc.handleStarWebhook(failEvent('E1', 'CANCELLED')); await svc.handleStarWebhook(failEvent('E1', 'CANCELLED'));
    await svc.sendDunningFollowups(Date.now() + 20 * D);
    assert.equal(toBuyer().length, 1);
    assert.match(toBuyer()[0].subject, /quedó cancelada/);
    assert.match(toBuyer()[0].html, /sigue activa hasta el/);
    assert.equal(T('star_subscriptions')[0].status, 'cancelled');
});

test('cuota fallida: si el correo no sale, el repaso lo intenta otra vez y sale una sola vez', async () => {
    seedSub();
    globalThis.__failBuyerMail = true;
    await svc.handleStarWebhook(failEvent('E1'));
    assert.equal(toBuyer().length, 0);
    globalThis.__failBuyerMail = false;
    await svc.sendDunningFollowups(); await svc.sendDunningFollowups();
    assert.equal(toBuyer().length, 1);
});

test('los avisos con algo que hacer también llegan al correo principal de Willie, y dicen qué hacer', async () => {
    seedSub();
    T('finance_settings').push({ key: 'report_email', value: { email: 'principal@correo.com' } });
    await svc.handleStarWebhook(failEvent('E1')); await svc.handleStarWebhook(failEvent('E2')); await svc.handleStarWebhook(failEvent('E3'));
    const main = emails.filter((e) => e.to === 'principal@correo.com');
    assert.equal(main.length, 3); assert.equal(toOwner().length, 3);
    assert.ok(main.every((e) => /Qué hacer/.test(e.html)));
    assert.match(main[2].subject, /ESCRÍBELE POR WHATSAPP/);
});
