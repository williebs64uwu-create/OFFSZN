// Pagos pendientes: registrar un pago anota la venta UNA vez, crea la clave correcta y nunca duplica un cobro de PayPal.
//   node --test --experimental-test-module-mocks tests/pending-payments.test.mjs
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

const tables = {};
const T = (n) => (tables[n] ||= []);
class Query {
    constructor(t) { this.t = t; this.f = []; this.op = 'select'; }
    select() { return this; }
    order() { return this; }
    limit() { return this; }
    insert(r) { this.op = 'insert'; this.rows = [].concat(r); return this; }
    update(p) { this.op = 'update'; this.p = p; return this; }
    eq(c, v) { this.f.push((r) => r[c] === v); return this; }
    is(c, v) { this.f.push((r) => (r[c] ?? null) === v); return this; }
    lte(c, v) { this.f.push((r) => r[c] != null && String(r[c]) <= String(v)); return this; }
    gte(c, v) { this.f.push((r) => String(r[c]) >= String(v)); return this; }
    run() {
        if (this.op === 'insert') { const out = this.rows.map((r) => ({ id: `id${T(this.t).length + 1}`, ...r })); T(this.t).push(...out); return { data: out, error: null }; }
        const hit = T(this.t).filter((r) => this.f.every((x) => x(r)));
        if (this.op === 'update') hit.forEach((r) => Object.assign(r, this.p));
        return { data: hit.map((r) => ({ ...r })), error: null };
    }
    then(a, b) { return Promise.resolve(this.run()).then(a, b); }
    single() { const r = this.run(); return Promise.resolve({ ...r, data: r.data[0] ?? null }); }
    maybeSingle() { return this.single(); }
}
const booked = []; const mails = []; let bookFails = false; let keyFails = false;
mock.module('../src/infrastructure/database/connection.js', { namedExports: { supabase: { from: (t) => new Query(t) } } });
mock.module('../src/infrastructure/services/financeService.js', { namedExports: {
    getSettings: async () => ({ withdraw: { rate: 3.35 }, binanceRate: 3.4 }),
    recordManualIncome: async (r) => { if (bookFails) return { ok: false, error: 'base caída', status: 500 }; booked.push(r); return { ok: true }; }
} });
mock.module('../src/infrastructure/services/starSubscriptionService.js', { namedExports: {
    issueLicense: async ({ kind }) => { if (keyFails) throw new Error('sin base'); return kind === 'full' ? 'STAR-FULL-X' : 'STAR-SUB-X'; },
    deliverKeyEmail: async (m) => { mails.push(m); return { ok: true }; }
} });
const sent = []; let mailFails = false;
mock.module('../src/shared/utils/mailer.js', { namedExports: { sendOffsznEmail: async (m) => { if (mailFails) throw new Error('Brevo caído'); sent.push(m); } } });
const svc = await import('../src/infrastructure/services/pendingPaymentsService.js');

const reset = (extra = {}) => {
    for (const k of Object.keys(tables)) delete tables[k];
    booked.length = 0; sent.length = 0; mailFails = false; mails.length = 0; bookFails = false; keyFails = false;
    T('pending_payments').push({ id: 'p1', email: 'a@b.com', name: null, whatsapp: null, method: 'yape', paid_installments: 1, total_installments: 3, status: 'pending', due_at: '2026-12-23T17:00:00Z', license_key: 'STAR-SUB-OLD', ...extra });
};
const row = () => T('pending_payments')[0];

test('paga las 2 que faltaban: venta una vez, FULL y correo; el doble clic no repite nada', async () => {
    reset();
    const body = { installments: 2, method: 'yape', amount: 110, sendKey: true };
    const all = await Promise.allSettled([svc.markPaid('p1', body), svc.markPaid('p1', body)]);
    assert.deepEqual(all.map((r) => r.status).sort(), ['fulfilled', 'rejected']);
    assert.equal(booked.length, 1);
    assert.deepEqual([booked[0].currency, booked[0].amount, booked[0].product], ['PEN', 110, 'STAR CHAIN · cuotas 2 y 3 de 3']);
    assert.deepEqual([row().status, row().paid_installments, row().license_key], ['paid', 3, 'STAR-FULL-X']);
    assert.deepEqual(mails.map((m) => [m.to, m.kind, m.n]), [['a@b.com', 'full', 3]]);
});

test('paga solo 1: clave de un mes, sigue pendiente con fecha nueva', async () => {
    reset({ method: 'binance' });
    const out = await svc.markPaid('p1', { installments: 1, method: 'binance', amount: 55.52, sendKey: false });
    assert.deepEqual([out.kind, row().status, row().paid_installments], ['sub', 'pending', 2]);
    assert.ok(Date.parse(row().due_at) > Date.now() + 30 * 86400000);
    assert.deepEqual([booked[0].currency, booked[0].product, mails.length], ['PEN', 'STAR CHAIN · cuota 2 de 3', 0]);
});

test('PayPal ya anotado sin cliente: se le pone el correo en vez de contarlo dos veces', async () => {
    reset();
    T('finance_income').push({ id: 'f1', source: 'paypal', currency: 'USD', status: 'confirmed', gross: '32.66', email: null, occurred_at: new Date().toISOString() });
    const out = await svc.markPaid('p1', { installments: 2, method: 'paypal', amount: 32.66 });
    assert.equal(out.linked, true);
    assert.equal(booked.length, 0);
    assert.equal(T('finance_income')[0].email, 'a@b.com');
});

test('si no se pudo anotar la venta, el pago vuelve a quedar pendiente y no se crea clave', async () => {
    reset(); bookFails = true;
    await assert.rejects(svc.markPaid('p1', { installments: 2, method: 'yape', amount: 110 }), /base caída/);
    assert.deepEqual([row().status, row().paid_installments, row().license_key], ['pending', 1, 'STAR-SUB-OLD']);
});

test('si falla la clave, la venta queda anotada y se avisa', async () => {
    reset(); keyFails = true;
    const out = await svc.markPaid('p1', { installments: 2, method: 'yape', amount: 110, sendKey: true });
    assert.deepEqual([out.serial, out.mail.ok, booked.length], [null, false, 1]);
});

test('rechaza datos malos', async () => {
    reset();
    for (const b of [{ installments: 3, method: 'yape', amount: 1 }, { installments: 1, method: 'otro', amount: 1 }, { installments: 1, method: 'yape', amount: 0 }]) await assert.rejects(svc.markPaid('p1', b));
    await assert.rejects(svc.addPending({ paid: 1, dueAt: '2027-01-01' }), /correo o el WhatsApp/);
    assert.equal(booked.length, 0);
});

test('la lista calcula lo que falta y su valor en soles', async () => {
    reset();
    T('finance_income').push({ currency: 'ARS', status: 'confirmed', gross: 100000, settled_pen: 200 });
    T('pending_payments').push({ ...row(), id: 'p2', method: 'mp_argentina' }, { ...row(), id: 'p3', method: null }, { ...row(), id: 'p4', status: 'cancelled' });
    const { pending } = await svc.listPending();
    assert.deepEqual(pending.map((r) => [r.id, r.price.currency, r.price.amount, r.approxPen]), [['p1', 'PEN', 110, 110], ['p2', 'ARS', 50000, 100], ['p3', 'USD', 32.66, 109.41]]);
    assert.match(pending[0].message, /Yape: S\/ 110 aprox/);
});

test('correo de cobro: todas las opciones, con el correo y el medio en cada enlace de WhatsApp', async () => {
    reset({ due_at: new Date().toISOString() });
    await svc.sendReminder('p1');
    const { to, subject, html } = sent[0];
    assert.deepEqual([to, subject], ['a@b.com', 'STAR CHAIN · Tu clave vence hoy']);
    const texts = [...html.matchAll(/wa\.me\/51993525005\?text=([^"]+)/g)].map((m) => decodeURIComponent(m[1]));
    assert.deepEqual(texts, [
        'Hola Willie, soy a@b.com. Quiero pagar las 2 cuotas de STAR CHAIN por Yape.', 'Hola Willie, soy a@b.com. Ya pagué las 2 cuotas de STAR CHAIN por PayPal.',
        'Hola Willie, soy a@b.com. Quiero pagar las 2 cuotas de STAR CHAIN por Binance.', 'Hola Willie, soy a@b.com. Quiero pagar las 2 cuotas de STAR CHAIN por Mercado Pago.']);
    assert.match(html, /ncp\/payment\/H5DC4XHDK8H58/);
    await assert.rejects(svc.sendReminder('p1'), /ya se envió/);
    await svc.sendReminder('p1', row().notified_at);
    assert.equal(sent.length, 2);
});

test('programados: solo salen los que tocan, una vez; si falla se reintenta', async () => {
    const past = new Date(Date.now() - 60000).toISOString();
    reset({ remind_at: past });
    T('pending_payments').push({ ...row(), id: 'p2', remind_at: null }, { ...row(), id: 'p3', remind_at: new Date(Date.now() + 9e6).toISOString() }, { ...row(), id: 'p4', status: 'paid' });
    mailFails = true;
    assert.equal(await svc.sendDueReminders(), 0);
    assert.equal(row().notified_at, null);
    mailFails = false;
    assert.equal(await svc.sendDueReminders(), 1);
    assert.equal(await svc.sendDueReminders(), 0);
    assert.equal(sent.length, 1);
});
