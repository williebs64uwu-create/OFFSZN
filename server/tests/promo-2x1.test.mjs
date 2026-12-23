// 2x1 (Easy Mix + Easy Master) de punta a punta con el código real (PayPal, Yape, licencias): solo se simulan PayPal, Mercado Pago, la base y Brevo.
//   node --test --test-force-exit --experimental-test-module-mocks tests/promo-2x1.test.mjs
import test, { mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// ── Base en memoria (lo justo que usan estos flujos)
let db, seq, failPlugin = null;
const reset = () => { seq = 1; db = { products: [{ id: 899, name: 'Easy Mix', price_basic: 10, status: 'approved', producer_id: null, sales_count: 0 }], coupons: [{ code: 'TODO', applies_to: 'all', discount_percent: 50 }] }; };
const from = (t) => {
    const rows = (db[t] ||= []); const f = []; let op = 'select', payload, one = false;
    const q = new Proxy({}, { get(_, k) {
        if (k === 'then') {
            let data;
            if (op === 'insert' && t === 'plugin_licenses' && payload.plugin_name === failPlugin) return (res, rej) => Promise.resolve({ data: null, error: new Error('base caída') }).then(res, rej);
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
let pp; const captured = [];
mock.module('../src/infrastructure/http/paypalClient.js', { defaultExport: { client: () => ({ execute: async (rq) => {
    if (/capture/.test(rq.path)) {
        const o = pp[decodeURIComponent(rq.path).match(/orders\/([^/]+)\//)[1]]; o.status = 'COMPLETED'; captured.push(o.id);
        return { result: { id: o.id, status: 'COMPLETED', payer: { email_address: 'cuenta@paypal.com' }, purchase_units: o.units.map((u) => ({ payments: { captures: [{ id: 'C1', amount: u.amount }] } })) } };
    }
    if (rq.verb === 'GET') { const o = pp[rq.path.match(/orders\/([^/?]+)/)[1]]; return { result: { id: o.id, status: o.status, purchase_units: o.units } }; }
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

const { createPromo2x1Order, capturePromo2x1Order } = await import('../src/infrastructure/http/controllers/Promo2x1CheckoutController.js');
const { createPayPalOrder, capturePayPalOrder, handlePayPalWebhook } = await import('../src/infrastructure/http/controllers/PayPalController.js');
const { chargeYape, quoteYape } = await import('../src/infrastructure/http/controllers/YapeController.js');
const { activateSerial } = await import('../src/infrastructure/http/controllers/PluginLicensingController.js');
const { PROMO_MIX, PROMO_MASTER, PROMO_PITCH, promoIsOver } = await import('../src/shared/config/promo2x1Delivery.js');

const call = async (fn, body, extra = {}) => {
    let status = 200, payload;
    const res = { status(c) { status = c; return this; }, json(p) { payload = p; return this; } };
    await fn({ body, headers: {}, cookies: {}, query: {}, ip: '1.1.1.1', ...extra }, res);
    await new Promise((r) => setTimeout(r, 20));
    return { status, payload };
};
const promo = { directProductId: 899, isPromo2x1: true, pluginName: 'Promo 2x1 (Easy Mix + Easy Master)', customPrice: 17, guestEmail: 'cliente@correo.com' };
const buy = async (create = promo, capture = create, [mk, cap] = [createPromo2x1Order, capturePromo2x1Order]) => {
    const c = await call(mk, create);
    assert.equal(c.status, 200, JSON.stringify(c.payload));
    return { id: c.payload.id, charged: pp[c.payload.id].units[0].amount.value, ...(await call(cap, { ...capture, orderID: c.payload.id })) };
};
const toBuyer = () => mails.filter((m) => m.to === 'cliente@correo.com');
const toWillie = () => mails.filter((m) => m.to !== 'cliente@correo.com' && m.to !== 'cuenta@paypal.com');
const names = () => (db.plugin_licenses || []).map((l) => l.plugin_name).sort();
const hook = async (id, type = 'CHECKOUT.ORDER.APPROVED') => { await call(handlePayPalWebhook, { event_type: type, resource: { id } }); await new Promise((ok) => setTimeout(ok, 40)); };
beforeEach(() => { reset(); pp = {}; mails.length = 0; ledger.length = 0; capi.length = 0; captured.length = 0; failPlugin = null; });

test('PayPal: cobra 17 y entrega SIEMPRE Easy Mix y Easy Master, en pantalla y en UN correo con los 4 instaladores', async () => {
    const r = await buy();
    assert.equal(r.charged, '17.00');
    assert.match(r.payload.generatedLicenseKey, /^Easy Mix: EASY-FULL-[0-9A-F]{8}-[0-9A-F]{8} \| Easy Master \(REGALO\): MASTER-FULL-[0-9A-F]{8}-[0-9A-F]{8}$/);
    assert.deepEqual(names(), ['Easy Master', 'Easy Mix']);
    for (const l of db.plugin_licenses) assert.deepEqual([l.max_devices, l.expires_at, l.license_type], [2, null, 'lifetime']);
    assert.equal(toBuyer().length, 1);
    const m = toBuyer()[0];
    assert.equal(m.subject, '🔑 Tus 2 licencias de por vida: Easy Mix + Easy Master');
    for (const x of [r.payload.serialKey, r.payload.bonusSerialKey, ...Object.values(PROMO_MIX), ...Object.values(PROMO_MASTER)]) assert.ok(m.html.includes(x), x);
    assert.ok(!/undefined|null|Easy Pitch/.test(m.html));
    assert.deepEqual([ledger.length, ledger[0].product, ledger[0].productId], [1, 'Promo 2x1 (Easy Mix + Easy Master)', 899]);
    assert.equal(db.orders.length, 1);
    assert.deepEqual(db.order_items.map((i) => i.product_id), [899, 900]);
    assert.ok(toWillie().some((x) => /Venta Promo 2x1: \$17\.00/.test(x.subject)));
});

test('con el extra: cobra 22 y suma la clave de Easy Pitch', async () => {
    const r = await buy({ ...promo, customPrice: 22 });
    assert.equal(r.charged, '22.00');
    assert.deepEqual(names(), ['Easy Master', 'Easy Mix', 'Easy Pitch']);
    assert.match(r.payload.generatedLicenseKey, / \| Easy Pitch: PITCH-FULL-/);
    assert.match(toBuyer()[0].subject, /Tus 3 licencias/);
    for (const x of [r.payload.extraSerialKey, ...Object.values(PROMO_PITCH)]) assert.ok(toBuyer()[0].html.includes(x));
    assert.deepEqual(db.order_items.map((i) => i.price_at_purchase), [17, 0, 5]);
});

test('el precio lo fija el servidor: 5, 10, 25, vacío o texto cobran 17', async () => {
    for (const customPrice of [5, 10, 25, undefined, 'gratis', -1]) assert.equal((await buy({ ...promo, customPrice })).charged, '17.00');
});

test('nadie puede quitar Easy Mix ni quedarse solo con Easy Master', async () => {
    for (const x of [{ directProductId: 900 }, { pluginName: 'Easy Master 2x1' }, { items: ['Easy Master'], removeMix: true, product_id: 900 }]) {
        reset();
        const r = await buy({ ...promo, ...x });
        assert.equal(r.charged, '17.00');
        assert.deepEqual(names(), ['Easy Master', 'Easy Mix']);
    }
});

test('trampa: una orden barata de otro plugin no da el 2x1 y ni siquiera se cobra', async () => {
    const cheap = await call(createPayPalOrder, { directProductId: 5000, customPrice: 5, pluginName: 'Easy Pitch' });
    assert.equal(cheap.status, 200, JSON.stringify(cheap.payload));
    for (const fn of [capturePromo2x1Order, capturePayPalOrder]) assert.equal((await call(fn, { ...promo, orderID: cheap.payload.id })).status, 400);
    assert.deepEqual([captured.length, names().length], [0, 0]);
});

test('trampa: pagar 17 y decir al final que pediste el extra no da Easy Pitch', async () => {
    await buy(promo, { ...promo, customPrice: 22 });
    assert.deepEqual(names(), ['Easy Master', 'Easy Mix']);
});

test('la ruta general de PayPal manda el 2x1 a la misma puerta', async () => {
    const r = await buy({ ...promo, customPrice: 5 }, undefined, [createPayPalOrder, capturePayPalOrder]);
    assert.equal(r.charged, '17.00');
    assert.deepEqual(names(), ['Easy Master', 'Easy Mix']);
});

test('aviso de PayPal: "aprobado" sin cobrar no regala nada; cobrado sin captura da LAS DOS; nunca repite', async () => {
    const c = await call(createPromo2x1Order, promo);
    await hook(c.payload.id);
    assert.deepEqual(names(), []);                                   // antes: aquí salía una clave de Easy Master sin pagar
    await call(capturePromo2x1Order, { ...promo, orderID: c.payload.id });
    await hook(c.payload.id);
    assert.deepEqual(names(), ['Easy Master', 'Easy Mix']);
    const c2 = await call(createPromo2x1Order, promo);
    pp[c2.payload.id].status = 'COMPLETED';
    await hook(c2.payload.id, 'CHECKOUT.ORDER.COMPLETED');
    assert.deepEqual(names(), ['Easy Master', 'Easy Master', 'Easy Mix', 'Easy Mix']);
    assert.match(mails.at(-1).subject, /Easy Mix \+ Easy Master/);
    const c3 = await call(createPromo2x1Order, promo);
    await Promise.all([hook(c3.payload.id), call(capturePromo2x1Order, { ...promo, orderID: c3.payload.id })]);
    assert.equal(names().length, 6);
});

test('si una clave falla, la otra sale igual, el cliente lo sabe y a Willie le llega la alerta', async () => {
    failPlugin = 'Easy Mix';
    const r = await buy();
    assert.equal(r.status, 200);
    assert.match(r.payload.generatedLicenseKey, /^Easy Mix: PENDIENTE \| Easy Master \(REGALO\): MASTER-FULL-/);
    assert.match(toBuyer()[0].html, /Esta clave no salió sola/);
    assert.ok(toWillie().some((x) => /FALTA UNA CLAVE/.test(x.subject)));
});

test('Yape: muestra y cobra lo mismo, dos claves, un correo; con extra, tres; otro precio se rechaza', async () => {
    process.env.YAPE_EXCHANGE_RATE_PEN = '3.3';
    const pen = async (price) => (await call(quoteYape, {}, { query: { productId: '899', price, promo: '1' } })).payload.pen;
    assert.deepEqual([await pen('17'), await pen('22')], [56, 73]);
    const pay = (x) => call(chargeYape, { ...promo, token: 'tok', email: 'cliente@correo.com', phoneNumber: '999888777', productId: 899, ...x });
    const r = await pay();
    assert.equal(mpBody.transaction_amount, 56);
    assert.deepEqual(names(), ['Easy Master', 'Easy Mix']);
    assert.ok(r.payload.serialKey.startsWith('EASY-FULL-') && r.payload.bonusSerialKey.startsWith('MASTER-FULL-'));
    assert.equal(toBuyer().length, 1);
    for (const k of [r.payload.serialKey, r.payload.bonusSerialKey]) assert.ok(toBuyer()[0].html.includes(k));
    assert.deepEqual(db.order_items.map((i) => i.product_id), [899, 900]);
    const e = await pay({ customPrice: 22 });
    assert.equal(mpBody.transaction_amount, 73);
    assert.ok(e.payload.extraSerialKey.startsWith('PITCH-FULL-') && e.payload.downloads.pitchWin);
    for (const customPrice of [5, 10, 25]) assert.equal((await pay({ customPrice })).status, 400);
});

test('las dos claves se activan, cada una en su plugin y en 2 computadoras', async () => {
    const r = await buy();
    const act = (serial_key, plugin_name, hwid) => call(activateSerial, { serial_key, plugin_name, hwid });
    for (const [key, name, other] of [[r.payload.serialKey, 'Easy Mix', 'Easy Master'], [r.payload.bonusSerialKey, 'Easy Master', 'Easy Mix']]) {
        assert.equal((await act(key, name, 'PC-UNO-11111111')).status, 200);
        assert.equal((await act(key, name, 'PC-DOS-22222222')).status, 200);
        assert.equal((await act(key, name, 'PC-TRES-33333333')).payload.code, 'device_limit');
        assert.equal((await act(key, other, 'PC-UNO-11111111')).payload.code, 'wrong_product');
    }
});

test('Easy Mix solo sigue igual: 17 dólares, su clave y sin Easy Master', async () => {
    const r = await buy({ directProductId: 899, pluginName: 'Easy Mix', customPrice: 17, guestEmail: 'cliente@correo.com' }, undefined, [createPayPalOrder, capturePayPalOrder]);
    assert.equal(r.charged, '17.00');
    assert.deepEqual(names(), ['Easy Mix']);
});

test('se cierra solo el 1 de enero a las 00:00 de Lima', async (t) => {
    assert.equal(promoIsOver(Date.parse('2026-12-31T23:59:59-05:00')), false);
    assert.equal(promoIsOver(Date.parse('2027-01-01T00:00:00-05:00')), true);
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-01-01T00:00:01-05:00') });
    const res = await call(createPromo2x1Order, promo);
    const q = await call(quoteYape, {}, { query: { productId: '899', price: '17', promo: '1' } });
    assert.deepEqual([res.status, q.status], [410, 400]);
});

test('los links de las ventanas de compra son los mismos del correo', async () => {
    const fs = await import('node:fs');
    const id = (u) => u.match(/\/d\/([^/]+)/)[1];
    for (const f of ['script/plugin-checkout.js', 'script/yape-checkout.js']) {
        const t = fs.readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
        for (const u of [...Object.values(PROMO_MIX), ...Object.values(PROMO_MASTER)]) assert.ok(t.includes(id(u)), f + ' ' + u);
    }
});
