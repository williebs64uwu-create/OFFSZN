// Bajas de correo y ownedProducts (base falsa en memoria, sin red).
//   node --test --experimental-test-module-mocks tests/email-foundations.test.mjs
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { collectOwned, pluginsInText } from '../src/shared/store/ownedProducts.js';

const tables = {}; let broken = null;
class Q {
    constructor(t) { this.t = t; this.f = []; this.op = 'select'; }
    select() { return this; }
    upsert(row) { this.op = 'upsert'; this.row = row; return this; }
    update(p) { this.op = 'update'; this.p = p; return this; }
    delete() { this.op = 'delete'; return this; }
    eq(c, v) { this.f.push((r) => r[c] === v); return this; }
    in(c, a) { this.f.push((r) => a.includes(r[c])); return this; }
    ilike(c, v) { const x = v.replace(/\\(.)/g, '$1').toLowerCase(); this.f.push((r) => String(r[c] ?? '').toLowerCase() === x); return this; }
    maybeSingle() { this.one = true; return this; }
    then(ok, ko) {
        if (broken === this.t) return Promise.resolve({ data: null, error: { message: 'caída' } }).then(ok, ko);
        const all = (tables[this.t] ||= []), hit = all.filter((r) => this.f.every((f) => f(r)));
        if (this.op === 'upsert' && !all.some((r) => r.email === this.row.email)) all.push({ ...this.row });
        if (this.op === 'update') hit.forEach((r) => Object.assign(r, this.p));
        if (this.op === 'delete') tables[this.t] = all.filter((r) => !hit.includes(r));
        return Promise.resolve({ data: this.one ? hit[0] ?? null : hit, error: null }).then(ok, ko);
    }
}
mock.module('../src/infrastructure/database/connection.js', { namedExports: { supabase: { from: (t) => new Q(t) } } });
const { ownedProducts } = await import('../src/infrastructure/services/ownedProductsService.js');
const { unsubscribe } = await import('../src/infrastructure/http/controllers/StoreController.js');
const { signEmail } = await import('../src/infrastructure/services/storeService.js');
const { isSuppressed } = await import('../src/infrastructure/services/emailSuppressionService.js');
const call = async (query) => { const r = { code: 200, status(c) { this.code = c; return this; }, send(b) { this.body = b; return this; } }; await unsubscribe({ query }, r); return r; };

test('la baja se guarda aunque la persona no sea cliente, y no dice "listo" si no se pudo guardar', async () => {
    const e = 'nadie@x.com', t = signEmail(e);
    assert.equal((await call({ e: 'Nadie@X.com', t })).code, 200);
    assert.equal(await isSuppressed('NADIE@x.com'), true);
    assert.equal((await call({ e, t })).code, 200); // repetirla no falla
    assert.equal(tables.email_suppressions.length, 1);
    assert.equal((await call({ e, t: 'x'.repeat(32) })).code, 400);
    broken = 'email_suppressions';
    const bad = await call({ e: 'otro@x.com', t: signEmail('otro@x.com') });
    broken = null;
    assert.equal(bad.code, 500); assert.doesNotMatch(bad.body, /Listo/);
});

test('plugins en el texto de una venta: promos con dos, cuotas, y sin confundir presets ni beats', () => {
    assert.deepEqual(pluginsInText('Promo 2x1 (Easy Mix + Easy Master)').sort(), ['easy-master', 'easy-mix']);
    assert.deepEqual(pluginsInText('STAR CHAIN · cuota 1 de 3 (Payhip)'), ['star-chain']);
    assert.deepEqual(pluginsInText('EASY DRAW · parte 1 de 2'), ['easy-draw']);
    assert.deepEqual(pluginsInText('Vocal Preset'), ['vocal-preset']);
    for (const t of ['Duki Vocal Preset', 'Rio Da Yung OG Type Beat - "GHOST MOVE"', 'PRESET DE EASY KID', 'MIX Y MASTER', 'Venta Payhip (producto por confirmar)']) assert.deepEqual(pluginsInText(t), [], t);
});

test('lo que NO cuenta como tenerlo: pruebas, licencias revocadas, descargas gratis y compras sin terminar', () => {
    const o = collectOwned({
        licenses: [{ serial_key: 'EASY-TRIAL-AAAA-BBBB', license_type: 'trial', status: 'active' }, { serial_key: 'MASTER-FULL-AAAA-BBBB', license_type: 'lifetime', status: 'revoked' }],
        orderItems: [{ product_id: 503, price_at_purchase: 0, license_name: null }],
        storeOrders: [{ status: 'pending', lines: [{ id: 'plugin-easy-mix', title: 'Easy Mix' }] }],
        income: [{ product: 'Easy Pitch', status: 'no_detail' }], subscriptions: [{ payments_count: 0 }]
    });
    assert.equal(o.plugins.size, 0); assert.equal(o.products.size, 0);
});

test('ownedProducts une las cinco tablas, sin importar mayúsculas, y encuentra licencias sin cuenta por la clave de la venta', async () => {
    Object.assign(tables, {
        users: [{ id: 'u1', email: 'Ana_B@x.com' }],
        plugin_licenses: [{ user_id: 'u1', serial_key: 'EASY-FULL-AAAA-BBBB', license_type: 'lifetime', status: 'active' }, { user_id: null, serial_key: 'DRAW-FULL-AAAA-BBBB', license_type: 'lifetime', status: 'active' }],
        orders: [{ id: 1, guest_email: 'ana_b@x.com', status: 'completed' }],
        order_items: [{ order_id: 1, product_id: 900, price_at_purchase: 0, license_name: 'lifetime_bonus_2x1' }],
        finance_income: [{ email: 'ana_b@x.com', product: 'Pago Binance (producto por confirmar)', status: 'confirmed', ref: 'DRAW-FULL-AAAA-BBBB' }],
        store_orders: [{ email: 'ana_b@x.com', status: 'completed', lines: [{ id: 'preset-duki', title: 'Duki Vocal Preset' }] }],
        star_subscriptions: [{ email: 'ana_b@x.com', payments_count: 1, status: 'cancelled' }], pending_payments: []
    });
    const o = await ownedProducts('ANA_B@x.com');
    assert.deepEqual([...o.plugins].sort(), ['easy-draw', 'easy-master', 'easy-mix', 'star-chain']);
    assert.ok(o.products.has('preset-duki'));
    broken = 'finance_income'; await assert.rejects(ownedProducts('ana_b@x.com')); broken = null; // sin datos completos, no hay oferta
});
