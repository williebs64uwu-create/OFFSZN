import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { verifyPolarSignature } from '../src/shared/utils/polarWebhook.js';
import { processOrderPaid } from '../src/infrastructure/http/routes/polar-webhook.routes.js';

const STAR_ID = 'adf412a8-fbf6-4a33-8c0e-dede0297f575';
const sign = (key, id, ts, body) => 'v1,' + crypto.createHmac('sha256', key).update(`${id}.${ts}.${body}`).digest('base64');
const hdrs = (sig, id = 'evt_1', ts = String(Math.floor(Date.now() / 1000))) => ({ 'webhook-id': id, 'webhook-timestamp': ts, 'webhook-signature': sig });

test('firma: esquema Standard Webhooks (whsec_ en base64)', () => {
    const raw = crypto.randomBytes(24); const secret = 'whsec_' + raw.toString('base64');
    const body = '{"type":"order.paid"}'; const ts = String(Math.floor(Date.now() / 1000));
    assert.equal(verifyPolarSignature({ rawBody: Buffer.from(body), headers: hdrs(sign(raw, 'evt_1', ts, body), 'evt_1', ts), secret }).ok, true);
});
test('firma: esquema original (bytes UTF-8 del texto whsec_...)', () => {
    const secret = 'whsec_abcDEF123456'; const body = '{"a":1}'; const ts = String(Math.floor(Date.now() / 1000));
    assert.equal(verifyPolarSignature({ rawBody: Buffer.from(body), headers: hdrs(sign(Buffer.from(secret), 'evt_1', ts, body), 'evt_1', ts), secret }).ok, true);
});
test('firma: cuerpo alterado, secreto equivocado, viejo y sin cabeceras se rechazan', () => {
    const raw = crypto.randomBytes(24); const secret = 'whsec_' + raw.toString('base64');
    const body = '{"x":1}'; const ts = String(Math.floor(Date.now() / 1000)); const good = sign(raw, 'evt_1', ts, body);
    assert.equal(verifyPolarSignature({ rawBody: Buffer.from('{"x":2}'), headers: hdrs(good, 'evt_1', ts), secret }).ok, false);
    assert.equal(verifyPolarSignature({ rawBody: Buffer.from(body), headers: hdrs(good, 'evt_1', ts), secret: 'whsec_otro' }).ok, false);
    const old = String(Math.floor(Date.now() / 1000) - 3600);
    assert.equal(verifyPolarSignature({ rawBody: Buffer.from(body), headers: hdrs(sign(raw, 'evt_1', old, body), 'evt_1', old), secret }).ok, false);
    assert.equal(verifyPolarSignature({ rawBody: Buffer.from(body), headers: {}, secret }).ok, false);
    assert.equal(verifyPolarSignature({ rawBody: Buffer.from(body), headers: hdrs(good, 'evt_1', ts), secret: '' }).ok, false);
});

function fakeDeps({ existing = null, licenseFails = false } = {}) {
    const calls = { licenses: [], orders: [], emails: [] };
    const q = (table) => ({
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: existing, error: null }) }) }),
        insert: (row) => { calls.orders.push([table, row]); return { select: () => ({ single: async () => ({ data: { id: 77 }, error: null }) }) }; }
    });
    return {
        calls,
        supabase: { from: (t) => q(t) },
        generatePluginLicense: async (a) => { if (licenseFails) throw new Error('boom'); calls.licenses.push(a); return { serialKey: 'STAR-FULL-AAAA-BBBB' }; },
        sendOffsznEmail: async (m) => { calls.emails.push(m); }
    };
}
const order = (o = {}) => ({ id: 'ord_1', product_id: STAR_ID, currency: 'usd', total_amount: 4900, customer: { email: 'Cliente@Test.com' }, ...o });

test('order.paid STAR CHAIN: crea licencia, orden y manda correo con serial', async () => {
    const d = fakeDeps(); const out = await processOrderPaid(order(), d);
    assert.equal(out.status, 200);
    assert.equal(d.calls.licenses.length, 1); assert.equal(d.calls.licenses[0].pluginName, 'STAR CHAIN'); assert.equal(d.calls.licenses[0].userEmail, null);
    assert.equal(d.calls.orders[0][1].transaction_id, 'POLAR-ord_1'); assert.equal(d.calls.orders[0][1].guest_email, 'cliente@test.com');
    const buyer = d.calls.emails.find((e) => e.to === 'cliente@test.com');
    assert.match(buyer.html, /STAR-FULL-AAAA-BBBB/);
});
test('reenvío del mismo pago: no entrega dos veces', async () => {
    const d = fakeDeps({ existing: { id: 1 } }); const out = await processOrderPaid(order(), d);
    assert.equal(out.status, 200); assert.equal(d.calls.licenses.length, 0); assert.equal(d.calls.emails.length, 0);
});
test('producto que no es del catálogo con entrega: se ignora (202)', async () => {
    const d = fakeDeps(); const out = await processOrderPaid(order({ product_id: '3ee2b5e9-5939-4692-9f0c-c5e04833ad7c' }), d);
    assert.equal(out.status, 202); assert.equal(d.calls.licenses.length, 0);
});
test('si falla la licencia responde 500 (Polar reintenta) y no guarda orden', async () => {
    const d = fakeDeps({ licenseFails: true }); const out = await processOrderPaid(order(), d);
    assert.equal(out.status, 500); assert.equal(d.calls.orders.length, 0);
});
