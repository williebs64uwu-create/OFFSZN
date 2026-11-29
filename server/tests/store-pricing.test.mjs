// Pruebas del motor de precios y del catálogo de la tienda Willie Inspired (sin BD ni red).
//   node --test tests/store-pricing.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveRegion, priceFor, quoteCart, trialFollowupPrice, countryFromTimezone } from '../src/shared/store/pricing.js';
import { loadCatalog, getProduct, deliverablesFor, publicProduct, activePromo } from '../src/shared/store/catalog.js';

const preset = getProduct('preset-bad-bunny');
const plantilla = getProduct('plantilla-trap-definitivo');
// Las cuentas se prueban también con productos hoy ocultos (sin archivo): aquí se tratan como activos.
const asActive = (id) => { const p = getProduct(id); return p?.status === 'hidden' && !id.startsWith('lead-') && id !== 'plugin-vocal-preset' ? { ...p, status: 'active' } : p; };


test('catálogo: une presets de artistas y productos, acepta ids antiguos', () => {
    const { products } = loadCatalog();
    assert.ok(products.length > 60);
    assert.equal(preset.delivery, 'files');
    assert.equal(getProduct('bad-bunny').id, 'preset-bad-bunny');
    assert.equal(getProduct('899').id, 'plugin-easy-mix');
    assert.equal(getProduct('bundle-all-presets').id, 'bundle-todos-los-presets');
    assert.equal(getProduct('preset-maluma'), null, 'presets sin archivo del catálogo viejo ya no se venden');
    assert.equal(getProduct('no-existe'), null);
});

test('catálogo: la API pública no expone rutas del bucket', () => {
    const pub = publicProduct(preset);
    assert.equal(pub.files, undefined);
    assert.ok(pub.fileCount >= 1);
});

test('catálogo: el pack de todos los presets entrega cada preset con archivo', () => {
    const items = deliverablesFor('bundle-todos-los-presets');
    assert.ok(items.length >= 40);
    assert.ok(items.every((p) => p.files.length));
});

test('región: Perú es base y se muestra en soles', () => {
    const r = resolveRegion({ ipCountry: 'PE', timezone: 'America/Lima' });
    assert.equal(r.tier, 'base');
    assert.equal(r.currency.code, 'PEN');
    assert.equal(priceFor(preset, r).usd, 15);
});

test('región: México es high (preset a 15 USD en todos) y se muestra en dólares', () => {
    const r = resolveRegion({ ipCountry: 'MX', timezone: 'America/Mexico_City' });
    assert.equal(r.tier, 'high');
    assert.equal(r.currency.code, 'USD');
    const p = priceFor(preset, r);
    assert.equal(p.usd, 15);
    assert.equal(p.compareAtUsd, null);
    assert.equal(p.local.currency, 'USD');
});

test('región: VPN a un país barato no baja el precio', () => {
    const r = resolveRegion({ ipCountry: 'CO', timezone: 'America/Argentina/Buenos_Aires' });
    assert.equal(r.vpnSuspected, true);
    assert.equal(r.tier, 'high');
    assert.equal(r.country, 'AR');
});

test('región: el país declarado en la cuenta no puede bajar el precio', () => {
    const r = resolveRegion({ ipCountry: 'MX', timezone: 'America/Mexico_City', declaredCountry: 'PE' });
    assert.equal(r.tier, 'high');
});

test('región: Venezuela y Cuba siempre base, aunque pague un familiar desde EE. UU.', () => {
    const r = resolveRegion({ ipCountry: 'US', timezone: 'America/New_York', declaredCountry: 'VE' });
    assert.equal(r.tier, 'base');
    assert.equal(r.country, 'VE');
    assert.equal(resolveRegion({ ipCountry: 'CU' }).tier, 'base');
});

test('región: sin datos cae en base y USD', () => {
    const r = resolveRegion({});
    assert.equal(r.tier, 'base');
    assert.equal(r.currency.code, 'USD');
    assert.equal(countryFromTimezone('Europe/Berlin'), 'DE');
    assert.equal(countryFromTimezone('Mars/Base'), null);
});

const base = resolveRegion({ ipCountry: 'PE', timezone: 'America/Lima' });
const high = resolveRegion({ ipCountry: 'US', timezone: 'America/New_York' });

test('carrito: ignora duplicados, desconocidos, lead magnets y próximos', () => {
    const q = quoteCart({
        items: [{ id: 'preset-bad-bunny' }, { id: 'preset-bad-bunny' }, { id: 'nada' }, { id: 'lead-graba-tus-maquetas' }, { id: 'plugin-vocal-preset' }],
        getProduct: asActive, region: base
    });
    assert.equal(q.lines.length, 1);
    assert.equal(q.totalUsd, 15);
    assert.deepEqual(q.errors.map((e) => e.error), ['not_found', 'not_buyable', 'not_buyable']);
});

test('carrito: 2x1 deja gratis el de igual o menor precio aunque el cliente elija el caro', () => {
    const q = quoteCart({
        items: [{ id: 'preset-bad-bunny' }, { id: 'plantilla-trap-definitivo' }],
        getProduct: asActive, region: base, offer: { type: '2x1', freeIds: ['plantilla-trap-definitivo'] }
    });
    assert.deepEqual(q.offerApplied.freeIds, ['preset-bad-bunny']);
    assert.equal(q.totalUsd, plantilla.price.base);
});

test('carrito: 2x1 respeta la elección cuando el precio es igual', () => {
    const q = quoteCart({
        items: [{ id: 'preset-bad-bunny' }, { id: 'preset-feid' }],
        getProduct: asActive, region: high, offer: { type: '2x1', freeIds: ['preset-feid'] }
    });
    assert.deepEqual(q.offerApplied.freeIds, ['preset-feid']);
    assert.equal(q.totalUsd, 15);
});

test('carrito: 2x1 con un solo producto no aplica', () => {
    const q = quoteCart({ items: [{ id: 'preset-bad-bunny' }], getProduct: asActive, region: base, offer: { type: '2x1' } });
    assert.equal(q.offerApplied, null);
    assert.equal(q.totalUsd, 15);
    assert.equal(q.errors[0].error, 'need_two_items');
});

test('carrito: bienvenida 50% con tope y solo en productos elegibles', () => {
    const q = quoteCart({
        items: [{ id: 'plantilla-grabacion-y-mezcla-profesional' }, { id: 'plantilla-trap-definitivo' }, { id: 'servicio-mezcla-de-voces' }],
        getProduct: asActive, region: base, offer: { type: 'welcome50' }
    });
    assert.equal(q.subtotalUsd, 25 + 25 + 25);
    assert.equal(q.discountUsd, 10, 'tope de 10 USD');
    assert.equal(q.totalUsd, 65);
});

test('carrito: código de oferta de prueba vencida fija el precio del plugin', () => {
    const q = quoteCart({
        items: [{ id: 'plugin-easy-master', os: 'mac' }],
        getProduct: asActive, region: high, offer: { type: 'code', productId: 'plugin-easy-master', priceUsd: 7 }
    });
    assert.equal(q.lines[0].os, 'mac');
    assert.equal(q.totalUsd, 7);
    assert.equal(q.discountUsd, 3);
});

test('carrito: cupón antiguo y total en soles', () => {
    const q = quoteCart({ items: [{ id: 'preset-definitivo' }], getProduct: asActive, region: base, offer: { type: 'coupon', code: 'willie10' } });
    assert.equal(q.totalUsd, 13.5);
    assert.equal(q.totalPen, Math.round(13.5 * 3.3), 'soles enteros, igual a lo que se muestra');
});

test('cupón VOCES = 20% (sin distinguir mayúsculas)', () => {
    const q = quoteCart({ items: [{ id: 'preset-definitivo' }], getProduct: asActive, region: base, offer: { type: 'coupon', code: 'voces' } });
    assert.equal(q.totalUsd, 12);
    assert.equal(q.discountUsd, 3);
});

test('oferta de prueba vencida según país', () => {
    assert.equal(trialFollowupPrice('US'), 15);
    assert.equal(trialFollowupPrice('MX'), 10);
    assert.equal(trialFollowupPrice('PE'), 5);
    assert.equal(trialFollowupPrice('VE'), 5);
    assert.equal(trialFollowupPrice(null), 5);
});

test('descuento por cantidad: 2 presets 10%, 3 → 20%, 4 → 25%, y avisa cuántos faltan para el siguiente nivel', () => {
    const region = resolveRegion({ ipCountry: 'PE', timezone: 'America/Lima' });
    const ids = ['preset-bad-bunny', 'preset-alejo', 'preset-remers', 'preset-jhayco'];
    const q = (n, extra = {}) => quoteCart({ items: ids.slice(0, n).map((id) => ({ id })), getProduct: asActive, region, ...extra });
    assert.equal(q(1).discountUsd, 0);
    assert.equal(q(1).volume.next.add, 1);
    assert.equal(q(2).offerApplied.type, 'volume');
    assert.equal(q(2).discountUsd, q(2).subtotalUsd * 0.1);
    assert.equal(q(3).offerApplied.percent, 20);
    assert.equal(q(4).offerApplied.percent, 25);
    assert.equal(q(4).volume.next, null);
    assert.equal(q(4).totalUsd, q(4).subtotalUsd * 0.75);
    assert.equal(q(2, { autoVolume: false }).discountUsd, 0, 'las ventas manuales del CRM no lo aplican solas');
});

test('descuento por cantidad: no se acumula con otras ofertas ni toca productos que no son presets', () => {
    const region = resolveRegion({ ipCountry: 'PE', timezone: 'America/Lima' });
    const two = [{ id: 'preset-bad-bunny' }, { id: 'preset-alejo' }];
    const withOffer = quoteCart({ items: two, getProduct: asActive, region, offer: { type: 'coupon', code: 'WILLIE10' } });
    assert.equal(withOffer.offerApplied.type, 'coupon');
    const mixed = quoteCart({ items: [...two, { id: 'plugin-easy-mix' }], getProduct: asActive, region });
    const presetsOnly = quoteCart({ items: two, getProduct: asActive, region });
    assert.equal(mixed.discountUsd, presetsOnly.discountUsd, 'el plugin no suma ni recibe descuento');
});

test('pesos argentinos: 1 USD = 1500 ARS en el total para Mercado Pago', () => {
    const region = resolveRegion({ ipCountry: 'PE', timezone: 'America/Lima' });
    const q = quoteCart({ items: [{ id: 'preset-bad-bunny' }], getProduct: asActive, region });
    assert.equal(q.totalArs, q.totalUsd * 1500);
});

test('cupón vs descuento por cantidad: gana el que más ahorra, nunca se acumulan', () => {
    const region = resolveRegion({ ipCountry: 'PE', timezone: 'America/Lima' });
    const three = [{ id: 'preset-bad-bunny' }, { id: 'preset-alejo' }, { id: 'preset-bhavi' }];
    const weak = quoteCart({ items: three, getProduct: asActive, region, offer: { type: 'coupon', code: 'WILLIE10' } });
    assert.equal(weak.offerApplied.type, 'volume', 'el 20% por cantidad supera al 10% del cupón');
    assert.ok(weak.errors.some((e) => e.error === 'volume_better'));
    assert.equal(weak.discountUsd, weak.subtotalUsd * 0.2);
    const strong = quoteCart({ items: three, getProduct: asActive, region, offer: { type: 'coupon', code: 'VOCES' } });
    assert.equal(strong.discountUsd, strong.subtotalUsd * 0.2, 'VOCES 20% empata con el 20% por cantidad: no se acumulan');
    const one = quoteCart({ items: [{ id: 'preset-bad-bunny' }], getProduct: asActive, region, offer: { type: 'coupon', code: 'WILLIE10' } });
    assert.equal(one.offerApplied.type, 'coupon', 'con un solo preset el cupón sí aplica');
    const bad = quoteCart({ items: three, getProduct: asActive, region, offer: { type: 'coupon', code: 'NOEXISTE' } });
    assert.ok(bad.errors.some((e) => e.error === 'invalid_coupon'));
});

const bf = { type: '2x1', category: 'presets', label: 'BF' };

test('promo: 2 presets sin código = 1 gratis; 1 preset paga completo', () => {
    const two = quoteCart({ items: [{ id: 'preset-bad-bunny' }, { id: 'preset-feid' }], getProduct, region: base, promo: bf });
    assert.equal(two.totalUsd, 15);
    assert.equal(two.lines.filter((l) => l.free).length, 1);
    assert.equal(quoteCart({ items: [{ id: 'preset-feid' }], getProduct, region: base, promo: bf }).totalUsd, 15);
});

test('promo: no regala plugins y gana a cupón y descuento por cantidad', () => {
    const plug = quoteCart({ items: [{ id: 'plugin-easy-mix' }, { id: 'plugin-easy-master' }], getProduct, region: base, promo: bf });
    assert.equal(plug.discountUsd, 0);
    const items = ['preset-bad-bunny', 'preset-feid', 'preset-duki', 'preset-roa'].map((id) => ({ id }));
    const q = quoteCart({ items, getProduct, region: base, promo: bf, offer: { type: 'coupon', code: 'WILLIE10' } });
    assert.equal(q.totalUsd, 30);
    assert.equal(q.offerApplied.promo, 'BF');
});

test('catálogo: lo oculto no se puede comprar y la promo respeta sus fechas', () => {
    const q = quoteCart({ items: [{ id: 'preset-yeat' }, { id: 'plantilla-trap-definitivo' }], getProduct, region: base });
    assert.equal(q.lines.length, 0);
    assert.ok(activePromo(Date.parse('2026-11-27T12:00:00-05:00')));
    assert.equal(activePromo(Date.parse('2026-12-01T12:00:00-05:00')), null);
});

test('precio único: un país caro paga lo mismo que Perú en todo el catálogo', () => {
    for (const p of loadCatalog().products) assert.equal(priceFor(p, high).usd, priceFor(p, base).usd, p.id);
});

test('portadas de ImageKit: artistas y fichas nuevas las usan; las nuevas siguen ocultas', () => {
    assert.match(getProduct('preset-cero').media.cover, /ik\.imagekit\.io/);
    for (const id of ['preset-myke-towers', 'plantilla-dancehall', 'plugin-star-chain', 'plugin-easy-level']) {
        assert.equal(getProduct(id).status, 'hidden', id);
        assert.match(getProduct(id).media.cover || 'https://ik.imagekit.io/pendiente', /ik\.imagekit\.io/, id);
    }
});
