// EASY FLIP de punta a punta con el código real (PayPal, Yape, licencias): solo se simulan PayPal, Mercado Pago, la base y Brevo.
//   node --test --test-force-exit --experimental-test-module-mocks tests/easy-flip.test.mjs
import test, { mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// ── Base en memoria (lo justo que usan estos flujos)
let db, seq;
const reset = () => { seq = 1; db = { products: [{ id: 5007, name: 'EASY FLIP', price_basic: 19, status: 'approved', producer_id: null, sales_count: 0 }], coupons: [{ code: 'TODO', applies_to: 'all', discount_percent: 50 }] }; };
const from = (t) => {
    const rows = (db[t] ||= []); const f = []; let op = 'select', payload, one = false;
    const q = new Proxy({}, { get(_, k) {
        if (k === 'then') {
            let data;
            if (op === 'insert') { data = [].concat(payload).map((r) => ({ id: seq++, ...r })); rows.push(...data); }
            else { data = rows.filter((r) => f.every((fn) => fn(r))); if (op === 'update') data.forEach((r) => Object.assign(r, payload)); }
            const out = one ? { data: data[0] ?? null, error: null } : { data, error: null };
            return (res, rej) => Promise.resolve(out).then(res, rej);
        }
        return (a, b) => {
            if (k === 'insert' || k === 'update' || k === 'upsert') { op = k === 'update' ? 'update' : 'insert'; payload = a; }
            else if (k === 'eq') f.push((r) => String(r[a]) === String(b));
            else if (k === 'in') f.push((r) => b.map(String).includes(String(r[a])));
            else if (k === 'single' || k === 'maybeSingle') one = true;
            return q;
        };
    } });
    return q;
};
mock.module('../src/infrastructure/database/connection.js', { namedExports: { supabase: { from, rpc: async () => ({ data: null, error: null }) } } });

const mails = [];
mock.module('../src/shared/utils/mailer.js', { namedExports: { sendOffsznEmail: async (m) => { mails.push(m); } } });
mock.module('../src/infrastructure/services/MetaCapiService.js', { defaultExport: { sendEvent: async (e) => { capi.push(e); } } });
const capi = [];
const ledger = [];
mock.module('../src/infrastructure/services/financeService.js', { namedExports: {
    recordMercadoPago: async (p, c) => { ledger.push(c); }, recordPayPalCaptures: async (r, c) => { ledger.push(c); }, recordIncome: async () => {},
    productLabel: (items) => ({ product: items[0]?.product?.name, productId: items[0]?.product?.id }) } });
mock.module('../src/infrastructure/services/starSubscriptionService.js', { namedExports: { handleStarWebhook: async () => false, getStarCouponPercent: async () => 0, issueLicense: async () => 'STAR-SUB-T' } });
mock.module('../src/infrastructure/services/beatpostService.js', { namedExports: { handleWebhook: async () => false } });
mock.module('../src/infrastructure/services/r2-storage.service.js', { namedExports: { getPresignedDownloadUrl: async () => '' } });

// ── PayPal falso: recuerda la orden que creó el servidor y la cobra
let pp;
mock.module('../src/infrastructure/http/paypalClient.js', { defaultExport: { client: () => ({ execute: async (rq) => {
    if (/capture/.test(rq.path)) {
        const o = pp[decodeURIComponent(rq.path).match(/orders\/([^/]+)\//)[1]]; o.status = 'COMPLETED';
        return { result: { id: o.id, status: 'COMPLETED', payer: { email_address: 'cuenta@paypal.com' }, purchase_units: o.units.map((u) => ({ payments: { captures: [{ id: 'C1', amount: u.amount }] } })) } };
    }
    const id = 'O' + (Object.keys(pp).length + 1); pp[id] = { id, status: 'APPROVED', units: rq.body.purchase_units };
    return { result: { id } };
} }) } });
process.env.MERCADOPAGO_ACCESS_TOKEN = 'APP_USR-test';
process.env.PAYPAL_WEBHOOK_WAIT_MS = '10';
let mpBody;
globalThis.fetch = async (url, opts) => {
    const u = String(url);
    if (u.includes('/oauth2/token')) return { ok: true, json: async () => ({ access_token: 't' }) };
    const m = u.match(/checkout\/orders\/(\w+)/);
    if (m) { const o = pp[m[1]]; return { ok: true, json: async () => ({ id: o.id, status: o.status, payer: { email_address: 'cuenta@paypal.com' }, purchase_units: o.units }) }; }
    if (u.includes('mercadopago')) { mpBody = JSON.parse(opts.body); return { ok: true, json: async () => ({ id: 9, status: 'approved' }) }; }
    throw new Error('fetch inesperado: ' + u);
};

const { createPayPalOrder, capturePayPalOrder, handlePayPalWebhook } = await import('../src/infrastructure/http/controllers/PayPalController.js');
const { chargeYape, quoteYape } = await import('../src/infrastructure/http/controllers/YapeController.js');
const { activateSerial } = await import('../src/infrastructure/http/controllers/PluginLicensingController.js');
const { FLIP_WIN_URL } = await import('../src/shared/config/easyFlipDelivery.js');
const call = async (fn, body, extra = {}) => {
    let status = 200, payload;
    const res = { status(c) { status = c; return this; }, json(p) { payload = p; return this; } };
    await fn({ body, headers: {}, cookies: {}, query: {}, ip: '1.1.1.1', ...extra }, res);
    await new Promise((r) => setTimeout(r, 20));   // avisos que se mandan después de responder
    return { status, payload };
};
const buy = async (create, capture = create) => {
    const c = await call(createPayPalOrder, create);
    assert.equal(c.status, 200, JSON.stringify(c.payload));
    return { id: c.payload.id, charged: pp[c.payload.id].units[0].amount.value, unit: pp[c.payload.id].units[0], ...(await call(capturePayPalOrder, { ...capture, orderID: c.payload.id })) };
};
const flip = { directProductId: 5007, pluginName: 'EASY FLIP', customPrice: 19, guestEmail: 'cliente@correo.com' };
const toBuyer = () => mails.filter((m) => m.to === 'cliente@correo.com');
beforeEach(() => { reset(); pp = {}; mails.length = 0; ledger.length = 0; capi.length = 0; });

test('PayPal: cobra 19, da una clave FLIP-FULL y un correo con el instalador', async () => {
    const r = await buy(flip);
    assert.equal(r.charged, '19.00');
    assert.match(r.payload.generatedLicenseKey, /^FLIP-FULL-[0-9A-F]{8}-[0-9A-F]{8}$/);
    assert.deepEqual(db.plugin_licenses.map((l) => [l.plugin_name, l.max_devices, l.expires_at]), [['EASY FLIP', 2, null]]);
    assert.equal(toBuyer().length, 1);
    assert.ok(toBuyer()[0].html.includes(FLIP_WIN_URL) && toBuyer()[0].html.includes(r.payload.generatedLicenseKey));
    assert.ok(!/undefined|null/.test(toBuyer()[0].html));
    assert.deepEqual([ledger.length, ledger[0].product, ledger[0].productId], [1, 'EASY FLIP', 5007]);
});
test('el precio lo pone el servidor y pagar barato no da la clave de FLIP', async () => {
    assert.equal((await buy({ ...flip, customPrice: 1, couponCode: 'TODO' })).charged, '19.00');
    db.plugin_licenses = [];
    const r = await buy({ directProductId: 5000, customPrice: 5, guestEmail: 'cliente@correo.com' }, flip);
    assert.equal(r.payload.generatedLicenseKey, null);
});
test('la clave se activa en 2 computadoras y no sirve para otro plugin', async () => {
    const key = (await buy(flip)).payload.generatedLicenseKey;
    const act = (hwid, plugin_name = 'EASY FLIP') => call(activateSerial, { serial_key: key, plugin_name, hwid });
    assert.equal((await act('PC-UNO-11111111')).status, 200);
    assert.equal((await act('PC-DOS-22222222')).status, 200);
    assert.equal((await act('PC-TRES-33333333')).payload.code, 'device_limit');
    assert.equal((await act('PC-UNO-11111111', 'EASY EQ')).payload.code, 'wrong_product');
});
test('Yape: 63 soles y entrega la clave', async () => {
    process.env.YAPE_EXCHANGE_RATE_PEN = '3.3';
    assert.equal((await call(quoteYape, {}, { query: { productId: '5007', price: '19' } })).payload.pen, 63);
    const r = await call(chargeYape, { token: 'tok', email: 'cliente@correo.com', phoneNumber: '999888777', productId: 5007, pluginName: 'EASY FLIP', customPrice: 19 });
    assert.equal(mpBody.transaction_amount, 63);
    assert.match(r.payload.serialKey, /^FLIP-FULL-/);
});
