// EASY DRAW de punta a punta con el código real (PayPal, Yape, licencias): solo se simulan PayPal, Mercado Pago, la base y Brevo.
//   node --test --test-force-exit --experimental-test-module-mocks tests/easy-draw.test.mjs
import test, { mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// ── Base en memoria (lo justo que usan estos flujos)
let db, seq;
const reset = () => { seq = 1; db = { products: [{ id: 5005, name: 'EASY DRAW', price_basic: 27, status: 'approved', producer_id: null, sales_count: 0 }], coupons: [{ code: 'TODO', applies_to: 'all', discount_percent: 50 }] }; };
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
const { DRAW_WIN_URL, DRAW_MAC_URL, DRAW_SALE, DRAW_PRICE_USD, drawPaidInFull } = await import('../src/shared/config/easyDrawDelivery.js');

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
const draw = { directProductId: 5005, pluginName: 'EASY DRAW', customPrice: 27, guestEmail: 'cliente@correo.com' };
const toBuyer = () => mails.filter((m) => m.to === 'cliente@correo.com');
const END = Date.parse(DRAW_SALE.until), realNow = Date.now;
const at = (ms) => { Date.now = () => ms; };
beforeEach(() => { at(END + 7 * 86400000); reset(); pp = {}; mails.length = 0; ledger.length = 0; capi.length = 0; });

test('PayPal: cobra 27, da UNA clave DRAW-FULL, UN correo con los dos instaladores, y la venta queda anotada', async () => {
    const r = await buy(draw);
    assert.equal(r.charged, '27.00');
    assert.match(r.unit.description, /EASY DRAW/);
    assert.deepEqual(r.unit.payee, { merchant_id: 'MXV5F6X8JXG4S' });
    assert.match(r.payload.generatedLicenseKey, /^DRAW-FULL-[0-9A-F]{8}-[0-9A-F]{8}$/);
    assert.equal(db.plugin_licenses.length, 1);
    assert.deepEqual([db.plugin_licenses[0].plugin_name, db.plugin_licenses[0].max_devices, db.plugin_licenses[0].expires_at], ['EASY DRAW', 2, null]);
    assert.equal(toBuyer().length, 1);
    const m = toBuyer()[0];
    assert.equal(m.subject, '🔑 Tu licencia EASY DRAW de por vida + instaladores');
    for (const x of [r.payload.generatedLicenseKey, DRAW_WIN_URL, DRAW_MAC_URL]) assert.ok(m.html.includes(x), x);
    assert.ok(!/undefined|null/.test(m.html));
    assert.deepEqual([ledger.length, ledger[0].product, ledger[0].productId], [1, 'EASY DRAW', 5005]);
    assert.equal(db.orders.length, 1);
    assert.equal(db.orders[0].product_id, 5005);
    assert.ok(mails.some((x) => x.to !== 'cliente@correo.com' && /EASY DRAW/.test(x.subject) && /27\.00/.test(x.subject)), 'aviso de venta a Willie');
    assert.deepEqual(capi.find((e) => e.eventName === 'Purchase').customData.content_ids, ['easy_draw']);
});

test('la clave comprada se activa en 2 computadoras, no en 3, y no sirve para otro plugin', async () => {
    const key = (await buy(draw)).payload.generatedLicenseKey;
    const act = (hwid, plugin_name = 'EASY DRAW') => call(activateSerial, { serial_key: key, plugin_name, hwid });
    assert.equal((await act('PC-UNO-11111111')).status, 200);
    assert.equal((await act('PC-DOS-22222222')).status, 200);
    assert.equal((await act('PC-TRES-33333333')).payload.code, 'device_limit');
    assert.equal((await act('PC-UNO-11111111')).status, 200);
    assert.equal((await act('PC-UNO-11111111', 'STAR CHAIN')).payload.code, 'wrong_product');
});

test('el precio lo fija el servidor: ni el navegador ni un cupón lo bajan', async () => {
    assert.equal((await buy({ ...draw, customPrice: 5 })).charged, '27.00');
    assert.equal((await buy({ ...draw, couponCode: 'TODO' })).charged, '27.00');
});

test('trampa: pagar un plugin barato y pedir la clave de EASY DRAW o STAR CHAIN no entrega nada', async () => {
    const cheap = { directProductId: 5000, customPrice: 5, guestEmail: 'cliente@correo.com' };
    for (const target of [draw, { directProductId: 5003, pluginName: 'STAR CHAIN', guestEmail: 'cliente@correo.com' }]) {
        const r = await buy(cheap, target);
        assert.equal(r.charged, '5.00');
        assert.equal(r.payload.generatedLicenseKey, null);
    }
    assert.equal((db.plugin_licenses || []).length, 0);
    // pagar EASY DRAW (27) y pedir STAR CHAIN (49) tampoco
    assert.equal((await buy(draw, { directProductId: 5003 })).payload.generatedLicenseKey, null);
});

test('STAR CHAIN sigue igual: 49 dólares y su clave STAR-FULL', async () => {
    const r = await buy({ directProductId: 5003, pluginName: 'STAR CHAIN', customPrice: 49, guestEmail: 'cliente@correo.com' });
    assert.equal(r.charged, '49.00');
    assert.match(r.payload.generatedLicenseKey, /^STAR-FULL-/);
});

test('aviso de PayPal: "aprobado" sin cobrar no da clave; si ya se entregó, no la repite; si solo llegó el aviso, entrega una', async () => {
    const hook = (id) => call(handlePayPalWebhook, { event_type: 'CHECKOUT.ORDER.APPROVED', resource: { id } });
    const c = await call(createPayPalOrder, draw);
    await hook(c.payload.id);
    assert.equal((db.plugin_licenses || []).length, 0);
    await call(capturePayPalOrder, { ...draw, orderID: c.payload.id });
    await hook(c.payload.id);
    assert.equal(db.plugin_licenses.length, 1);
    // aviso y captura a la vez: una sola clave
    const c1 = await call(createPayPalOrder, draw);
    pp[c1.payload.id].status = 'COMPLETED';
    await Promise.all([hook(c1.payload.id), call(capturePayPalOrder, { ...draw, orderID: c1.payload.id })]);
    assert.equal(db.plugin_licenses.length, 2);
    const c2 = await call(createPayPalOrder, draw);
    pp[c2.payload.id].status = 'COMPLETED';
    await hook(c2.payload.id);
    await new Promise((ok) => setTimeout(ok, 40));
    assert.equal(db.plugin_licenses.length, 3);
    assert.match(mails.at(-1).subject, /EASY DRAW de por vida/);
});

test('Yape: muestra y cobra los mismos soles, entrega clave DRAW, los dos instaladores y un correo', async () => {
    process.env.YAPE_EXCHANGE_RATE_PEN = '3.3';
    const q = await call(quoteYape, {}, { query: { productId: '5005', price: '27' } });
    assert.equal(q.payload.pen, 89);
    const pay = (x) => call(chargeYape, { token: 'tok', email: 'cliente@correo.com', phoneNumber: '999888777', productId: 5005, pluginName: 'EASY DRAW', customPrice: 27, ...x });
    const r = await pay();
    assert.equal(mpBody.transaction_amount, 89);
    assert.match(r.payload.serialKey, /^DRAW-FULL-/);
    assert.deepEqual([r.payload.downloads.win, r.payload.downloads.mac], [DRAW_WIN_URL, DRAW_MAC_URL]);
    assert.equal(toBuyer().length, 1);
    assert.ok(toBuyer()[0].html.includes(r.payload.serialKey));
    assert.equal(ledger[0].product, 'EASY DRAW');
    assert.equal((await pay({ customPrice: 5 })).status, 400);
});

test('oferta con fecha de fin: cobra 19 y entrega; al terminar vuelve sola a 27', async () => {
    const quote = (price) => call(quoteYape, {}, { query: { productId: '5005', price } });
    at(END - 1000);
    const r = await buy({ ...draw, customPrice: 5 });
    assert.equal(r.charged, '19.00');
    assert.match(r.payload.generatedLicenseKey, /^DRAW-FULL-/);
    assert.deepEqual([(await quote('19')).status, (await quote('27')).status], [200, 400]);
    // orden creada en oferta y cobrada justo después de medianoche: se entrega igual
    const late = await call(createPayPalOrder, draw);
    at(END + 60000);
    assert.match((await call(capturePayPalOrder, { ...draw, orderID: late.payload.id })).payload.generatedLicenseKey, /^DRAW-FULL-/);
    assert.equal((await buy({ ...draw, customPrice: 19 })).charged, '27.00');
    assert.deepEqual([(await quote('19')).status, (await quote('27')).status], [200, 200]);
    at(END + 16 * 60000);
    assert.deepEqual([(await quote('19')).status, (await quote('27')).status], [400, 200]);
    assert.equal(drawPaidInFull(19, END + 2 * 86400000), false);
    Date.now = realNow;
});

test('las páginas muestran el mismo precio y la misma fecha que cobra el servidor', async () => {
    const fs = await import('node:fs');
    const window = {};
    new Function('window', fs.readFileSync(new URL('../../script/easy-draw-price.js', import.meta.url), 'utf8'))(window);
    const p = window.EASY_DRAW_PRICE;
    assert.deepEqual([p.regular, p.sale.price, p.sale.until], [DRAW_PRICE_USD, DRAW_SALE.price, DRAW_SALE.until]);
    const look = () => [p.now(), p.before(), p.banner()?.theme];
    const midnight = Date.parse('2026-12-25T00:00:00-05:00');
    at(midnight - 1); assert.deepEqual(look(), [19, 27, 'navidad']);
    at(midnight); assert.deepEqual(look(), [19, 27, 'nuevo']);
    at(END - 1); assert.deepEqual(look(), [19, 27, 'nuevo']);
    at(END); assert.deepEqual(look(), [27, 40, undefined]);
});

test('la página en inglés tiene lo mismo que la española y lleva al pago en inglés', async () => {
    const fs = await import('node:fs');
    const read = (f) => fs.readFileSync(new URL('../../plugins/' + f, import.meta.url), 'utf8');
    const es = read('easy-draw.html'), en = read('easy-draw-en.html');
    const n = (t, re) => (t.match(re) || []).length;
    for (const re of [/<section/g, /<details>/g, /class="chip/g, /<li>/g, /class="btn/g, /<script/g]) assert.equal(n(en, re), n(es, re), String(re));
    const buy = (t) => t.match(/href="\/plugins\/checkout\.html[^"]*/g);
    assert.deepEqual(buy(en), buy(es).map((h) => h + '&amp;lang=en'));
    const css = (t) => t.slice(t.indexOf('<style>'), t.indexOf('</style>'));
    assert.equal(css(en), css(es));
    for (const t of [es, en]) for (const l of ['easy-draw"', 'easy-draw-en"']) assert.ok(t.includes('href="/plugins/' + l), l);
    assert.ok(!/AAX/i.test(en));
});

test('los links del modal y del panel son los mismos que manda el correo', async () => {
    const fs = await import('node:fs');
    for (const f of ['script/plugin-checkout.js', 'owner/licencias.html']) {
        const t = fs.readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
        for (const u of [DRAW_WIN_URL, DRAW_MAC_URL]) assert.ok(t.includes(u), f + ' ' + u);
    }
});

test('el correo de compra lleva el manual de Pro Tools', async () => {
    const { drawDeliveryEmail, DRAW_PROTOOLS_URL } = await import('../src/shared/config/easyDrawDelivery.js');
    const { html } = drawDeliveryEmail({ serialKey: 'DRAW-FULL-AAAA1111-BBBB2222' });
    assert.ok(html.includes(DRAW_PROTOOLS_URL) && html.includes('¿Usas Pro Tools?'));
    assert.equal(html.split('Español / English').length - 1, 3); // las tres guías avisan que también están en inglés
});

test('el correo de compra lleva las dos guías, la clave real y los pasos en orden', async () => {
    const { drawDeliveryEmail, DRAW_INSTALL_URL, DRAW_FL_URL } = await import('../src/shared/config/easyDrawDelivery.js');
    const { html } = drawDeliveryEmail({ serialKey: 'DRAW-FULL-AAAA1111-BBBB2222' });
    const at = [DRAW_WIN_URL, DRAW_MAC_URL, DRAW_INSTALL_URL, 'DRAW-FULL-AAAA1111-BBBB2222', DRAW_FL_URL].map((x) => html.indexOf(x));
    assert.ok(at.every((n, i) => n > 0 && (!i || n > at[i - 1])), at.join());
    assert.ok(!/EJEMPLO|CLAVE\}|undefined|\$\{/.test(html));
});

test('idioma: quien paga en inglés recibe el correo y las guías en inglés; cualquier otro valor sale en español, y nada más cambia', async () => {
    const { DRAW_GUIDES_EN, DRAW_INSTALL_URL } = await import('../src/shared/config/easyDrawDelivery.js');
    const en = await buy(draw, { ...draw, lang: 'en' });
    const m = toBuyer()[0];
    assert.equal(toBuyer().length, 1);
    assert.equal(en.charged, '27.00');
    assert.match(en.payload.generatedLicenseKey, /^DRAW-FULL-[0-9A-F]{8}-[0-9A-F]{8}$/);
    assert.equal(m.subject, '🔑 Your lifetime EASY DRAW license + installers');
    for (const x of [en.payload.generatedLicenseKey, DRAW_WIN_URL, DRAW_MAC_URL, ...Object.values(DRAW_GUIDES_EN)]) assert.ok(m.html.includes(x), x);
    assert.ok(!m.html.includes(DRAW_INSTALL_URL) && !/undefined|null|\$\{|Descarga |Instálalo/.test(m.html));
    for (const lang of [undefined, 'es', 'EN', 'fr', '', null, 7, ['en'], { a: 1 }, '<b>']) {
        reset(); pp = {}; mails.length = 0;
        const r = await buy(draw, { ...draw, lang });
        assert.deepEqual([r.status, r.charged, db.plugin_licenses.length, toBuyer().length], [200, '27.00', 1, 1], String(lang));
        assert.equal(toBuyer()[0].subject, '🔑 Tu licencia EASY DRAW de por vida + instaladores', String(lang));
        assert.ok(toBuyer()[0].html.includes(r.payload.generatedLicenseKey));
    }
});

test('al terminar la compra se avisa que revise bandeja, Promociones y Spam, también en inglés', async () => {
    const fs = await import('node:fs');
    const read = (f) => fs.readFileSync(new URL('../../script/' + f, import.meta.url), 'utf8');
    for (const f of ['plugin-checkout.js', 'yape-checkout.js', 'star-subscription.js', 'polar-checkout.js']) assert.match(read(f), /Revisa tu bandeja, Promociones y Spam/, f);
    const en = read('checkout-en.js');
    for (const t of ["'Revisa tu bandeja, Promociones y Spam': 'Check your inbox, Promotions and Spam'", "'Tu clave también te llega a': ", "'Tu clave también te llega a tu correo.': ", "window.CHECKOUT_LANG = 'en'"]) assert.ok(en.includes(t), t);
    // El aviso real: correo escapado, sin correo no queda una frase a medias
    const src = read('plugin-checkout.js').replace(/document\.addEventListener\('DOMContentLoaded'[\s\S]*$/, '');
    const { mailNote } = new Function('window', 'document', src + '; return PluginDirectCheckout.prototype;')({}, {});
    assert.match(mailNote.call({ sentTo: 'a@b.co' }), /Tu clave también te llega a<\/span> <strong>a@b\.co<\/strong>/);
    assert.match(mailNote.call({ sentTo: '' }, true), /Tus claves también te llegan a tu correo\.<\/span><\/p>/);
    assert.ok(!/<img/.test(mailNote.call({ sentTo: '<img/onerror=1>@b.co' })));
});
