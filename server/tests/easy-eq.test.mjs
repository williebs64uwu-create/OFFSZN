// EASY EQ de punta a punta con el código real (PayPal, Yape, licencias): solo se simulan PayPal, Mercado Pago, la base y Brevo.
//   node --test --test-force-exit --experimental-test-module-mocks tests/easy-eq.test.mjs
import test, { mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// ── Base en memoria (lo justo que usan estos flujos)
let db, seq;
const reset = () => { seq = 1; db = { products: [{ id: 5006, name: 'EASY EQ', price_basic: 27, status: 'approved', producer_id: null, sales_count: 0 }], coupons: [{ code: 'TODO', applies_to: 'all', discount_percent: 50 }] }; };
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
const { EQ_WIN_URL, EQ_MAC_URL, EQ_SALE, EQ_PRICE_USD, eqPaidInFull } = await import('../src/shared/config/easyEqDelivery.js');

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
const eq = { directProductId: 5006, pluginName: 'EASY EQ', customPrice: 27, guestEmail: 'cliente@correo.com' };
const toBuyer = () => mails.filter((m) => m.to === 'cliente@correo.com');
const END = Date.parse(EQ_SALE.until), realNow = Date.now;
const at = (ms) => { Date.now = () => ms; };
beforeEach(() => { at(END + 7 * 86400000); reset(); pp = {}; mails.length = 0; ledger.length = 0; capi.length = 0; });

test('PayPal: cobra 27, da las TRES claves, UN correo con todos los instaladores, y la venta queda anotada', async () => {
    const r = await buy(eq);
    assert.equal(r.charged, '27.00');
    assert.match(r.unit.description, /EASY EQ/);
    assert.deepEqual(r.unit.payee, { merchant_id: 'MXV5F6X8JXG4S' });
    assert.match(r.payload.generatedLicenseKey, /^EQ-FULL-[0-9A-F]{8}-[0-9A-F]{8}$/);
    assert.deepEqual(db.plugin_licenses.map((l) => l.plugin_name), ['EASY EQ', 'Easy Master', 'Easy Pitch']);
    assert.ok(db.plugin_licenses.every((l) => l.max_devices === 2 && l.expires_at === null));
    assert.deepEqual(r.payload.bundle.map((b) => b.key), db.plugin_licenses.map((l) => l.serial_key));
    assert.ok(r.payload.bundle.every((b) => b.win && b.mac));
    assert.deepEqual([db.plugin_licenses[0].plugin_name, db.plugin_licenses[0].max_devices, db.plugin_licenses[0].expires_at], ['EASY EQ', 2, null]);
    assert.equal(toBuyer().length, 1);
    const m = toBuyer()[0];
    assert.equal(m.subject, '🔑 Tu EASY EQ de por vida + Easy Master y Easy Pitch');
    for (const x of [EQ_WIN_URL, EQ_MAC_URL, ...r.payload.bundle.flatMap((b) => [b.key, b.win, b.mac])]) assert.ok(m.html.includes(x), x);
    assert.ok(!/undefined|null/.test(m.html));
    assert.deepEqual([ledger.length, ledger[0].product, ledger[0].productId], [1, 'EASY EQ', 5006]);
    assert.equal(db.orders.length, 1);
    assert.equal(db.orders[0].product_id, 5006);
    assert.ok(mails.some((x) => x.to !== 'cliente@correo.com' && /EASY EQ/.test(x.subject) && /27\.00/.test(x.subject)), 'aviso de venta a Willie');
    assert.deepEqual(capi.find((e) => e.eventName === 'Purchase').customData.content_ids, ['easy_eq']);
});

test('la clave comprada se activa en 2 computadoras, no en 3, y no sirve para otro plugin', async () => {
    const key = (await buy(eq)).payload.generatedLicenseKey;
    const act = (hwid, plugin_name = 'EASY EQ') => call(activateSerial, { serial_key: key, plugin_name, hwid });
    assert.equal((await act('PC-UNO-11111111')).status, 200);
    assert.equal((await act('PC-DOS-22222222')).status, 200);
    assert.equal((await act('PC-TRES-33333333')).payload.code, 'device_limit');
    assert.equal((await act('PC-UNO-11111111')).status, 200);
    assert.equal((await act('PC-UNO-11111111', 'STAR CHAIN')).payload.code, 'wrong_product');
});

test('el precio lo fija el servidor: ni el navegador ni un cupón lo bajan', async () => {
    assert.equal((await buy({ ...eq, customPrice: 5 })).charged, '27.00');
    assert.equal((await buy({ ...eq, couponCode: 'TODO' })).charged, '27.00');
});

test('trampa: pagar un plugin barato y pedir la clave de EASY EQ o STAR CHAIN no entrega nada', async () => {
    const cheap = { directProductId: 5000, customPrice: 5, guestEmail: 'cliente@correo.com' };
    for (const target of [eq, { directProductId: 5003, pluginName: 'STAR CHAIN', guestEmail: 'cliente@correo.com' }]) {
        const r = await buy(cheap, target);
        assert.equal(r.charged, '5.00');
        assert.equal(r.payload.generatedLicenseKey, null);
    }
    assert.equal((db.plugin_licenses || []).length, 0);
    // pagar EASY EQ (27) y pedir STAR CHAIN (49) o EASY DRAW (mismo precio) tampoco, ni al revés
    const d = { directProductId: 5005, pluginName: 'EASY DRAW', guestEmail: 'cliente@correo.com' };
    for (const [a, b] of [[eq, d], [d, eq]]) assert.equal((await buy(a, b)).payload.generatedLicenseKey, null);
    assert.equal((await buy(eq, { directProductId: 5003 })).payload.generatedLicenseKey, null);
});

test('si falla un bono, EASY EQ y el otro bono igual se entregan y el correo dice cuál falta', async () => {
    const { issueDirectBonuses, directById, directBundle } = await import('../src/shared/config/directPlugins.js');
    const p = directById(5006); let tries = 0;
    const b = await issueDirectBonuses(p, async ({ pluginName }) => { if (pluginName === 'Easy Master') { tries++; throw new Error('base caída'); } return { serialKey: 'PITCH-X' }; }, { email: 'a@b.com' });
    assert.deepEqual([tries, b[0].key, b[1].key], [2, null, 'PITCH-X']);
    assert.equal(directBundle(p, 'EQ-X', b).length, 3);
    const { html } = p.email({ serialKey: 'EQ-X', bonuses: b });
    assert.ok(html.includes('EQ-X') && html.includes('PITCH-X') && /Esta clave no salió sola/.test(html));
    assert.ok(!/garant/i.test(html));
});

test('STAR CHAIN y EASY DRAW siguen sin bonos: 49 dólares y su clave STAR-FULL', async () => {
    const r = await buy({ directProductId: 5003, pluginName: 'STAR CHAIN', customPrice: 49, guestEmail: 'cliente@correo.com' });
    assert.equal(r.charged, '49.00');
    assert.match(r.payload.generatedLicenseKey, /^STAR-FULL-/);
    const d = await buy({ directProductId: 5005, pluginName: 'EASY DRAW', guestEmail: 'cliente@correo.com' });
    assert.match(d.payload.generatedLicenseKey, /^DRAW-FULL-/);
    assert.deepEqual([r.payload.bundle, d.payload.bundle, db.plugin_licenses.length], [undefined, undefined, 2]);
});

test('aviso de PayPal: "aprobado" sin cobrar no da clave; si ya se entregó, no la repite; si solo llegó el aviso, entrega una', async () => {
    const hook = (id) => call(handlePayPalWebhook, { event_type: 'CHECKOUT.ORDER.APPROVED', resource: { id } });
    const c = await call(createPayPalOrder, eq);
    await hook(c.payload.id);
    assert.equal((db.plugin_licenses || []).length, 0);
    await call(capturePayPalOrder, { ...eq, orderID: c.payload.id });
    await hook(c.payload.id);
    assert.equal(db.plugin_licenses.length, 3);
    // aviso y captura a la vez: un solo juego de claves
    const c1 = await call(createPayPalOrder, eq);
    pp[c1.payload.id].status = 'COMPLETED';
    await Promise.all([hook(c1.payload.id), call(capturePayPalOrder, { ...eq, orderID: c1.payload.id })]);
    assert.equal(db.plugin_licenses.length, 6);
    const c2 = await call(createPayPalOrder, eq);
    pp[c2.payload.id].status = 'COMPLETED';
    await hook(c2.payload.id);
    await new Promise((ok) => setTimeout(ok, 40));
    assert.equal(db.plugin_licenses.length, 9);
    assert.match(mails.at(-1).subject, /EASY EQ de por vida/);
});

test('Yape: muestra y cobra los mismos soles, entrega clave EQ, los dos instaladores y un correo', async () => {
    process.env.YAPE_EXCHANGE_RATE_PEN = '3.3';
    const q = await call(quoteYape, {}, { query: { productId: '5006', price: '27' } });
    assert.equal(q.payload.pen, 89);
    const pay = (x) => call(chargeYape, { token: 'tok', email: 'cliente@correo.com', phoneNumber: '999888777', productId: 5006, pluginName: 'EASY EQ', customPrice: 27, ...x });
    const r = await pay();
    assert.equal(mpBody.transaction_amount, 89);
    assert.match(r.payload.serialKey, /^EQ-FULL-/);
    assert.deepEqual(r.payload.bundle.map((b) => b.name), ['EASY EQ', 'Easy Master', 'Easy Pitch']);
    assert.ok(r.payload.bundle.every((b) => toBuyer()[0].html.includes(b.key)));
    assert.deepEqual([r.payload.downloads.win, r.payload.downloads.mac], [EQ_WIN_URL, EQ_MAC_URL]);
    assert.equal(toBuyer().length, 1);
    assert.ok(toBuyer()[0].html.includes(r.payload.serialKey));
    assert.equal(ledger[0].product, 'EASY EQ');
    assert.equal((await pay({ customPrice: 5 })).status, 400);
});

test('oferta con fecha de fin: cobra 19 y entrega; al terminar vuelve sola a 27', async () => {
    const quote = (price) => call(quoteYape, {}, { query: { productId: '5006', price } });
    at(END - 1000);
    const r = await buy({ ...eq, customPrice: 5 });
    assert.equal(r.charged, '19.00');
    assert.match(r.payload.generatedLicenseKey, /^EQ-FULL-/);
    assert.deepEqual([(await quote('19')).status, (await quote('27')).status], [200, 400]);
    // orden creada en oferta y cobrada justo después de medianoche: se entrega igual
    const late = await call(createPayPalOrder, eq);
    at(END + 60000);
    assert.match((await call(capturePayPalOrder, { ...eq, orderID: late.payload.id })).payload.generatedLicenseKey, /^EQ-FULL-/);
    assert.equal((await buy({ ...eq, customPrice: 19 })).charged, '27.00');
    assert.deepEqual([(await quote('19')).status, (await quote('27')).status], [200, 200]);
    at(END + 16 * 60000);
    assert.deepEqual([(await quote('19')).status, (await quote('27')).status], [400, 200]);
    assert.equal(eqPaidInFull(19, END + 2 * 86400000), false);
    Date.now = realNow;
});

test('las páginas muestran el mismo precio y la misma fecha que cobra el servidor', async () => {
    const fs = await import('node:fs');
    const window = {};
    new Function('window', fs.readFileSync(new URL('../../script/easy-eq-price.js', import.meta.url), 'utf8'))(window);
    const p = window.EASY_EQ_PRICE;
    assert.deepEqual([p.regular, p.sale.price, p.sale.until], [EQ_PRICE_USD, EQ_SALE.price, EQ_SALE.until]);
    const look = () => [p.now(), p.before(), p.onSale()];
    at(END - 1); assert.deepEqual(look(), [19, 27, true]);
    at(END); assert.deepEqual(look(), [27, null, false]);
});

test('los links del modal y del panel son los mismos que manda el correo', async () => {
    const fs = await import('node:fs');
    for (const f of ['script/plugin-checkout.js', 'owner/licencias.html']) {
        const t = fs.readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
        for (const u of [EQ_WIN_URL, EQ_MAC_URL]) assert.ok(t.includes(u), f + ' ' + u);
    }
});

test('la página manda a pagar EASY EQ, no lleva a otros productos y sus archivos existen', async () => {
    const fs = await import('node:fs');
    const root = new URL('../../', import.meta.url), t = fs.readFileSync(new URL('plugins/easy-eq.html', root), 'utf8');
    const links = [...t.matchAll(/href="(\/[^"#]*)"/g)].map((m) => m[1]);
    const buyLinks = links.filter((l) => l.startsWith('/plugins/'));
    assert.ok(buyLinks.length >= 5 && buyLinks.every((l) => l === '/plugins/checkout.html?plugin=easy-eq&amp;tier=full'), buyLinks.join());
    assert.ok(!/AAX|EASY DRAW<|star-chain/i.test(t));
    for (const f of new Set([...t.matchAll(/(?:src|poster)="\/((?:plugins|images)\/[^"?]+)"/g)].map((m) => m[1]).concat('plugins/easy-eq/og.jpg', 'plugins/easy-eq/thumb.jpg', 'plugins/easy-eq/roa-seco.mp3', 'plugins/easy-eq/roa-eq.mp3', 'plugins/easy-eq/EASY_EQ_Setup_1.0.0.exe', 'plugins/easy-eq/EASY_EQ_Mac_1.0.0.pkg')))
        assert.ok(fs.existsSync(new URL(f, root)), f);
});
