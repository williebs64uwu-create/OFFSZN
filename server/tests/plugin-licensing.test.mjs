// Pruebas de los endpoints REALES de licencias de plugins (activate / validate / request-trial / admin) contra un Supabase
// simulado en memoria. No toca la base de datos ni el correo.
//   npm run test:licensing        (node --test --experimental-test-module-mocks)
import test, { mock, before } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

// ── Entorno de prueba: clave de firma y clave de administrador propias ────────────────────────────────────────────
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
process.env.PLUGIN_PRIVATE_KEY = privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
process.env.OFFSZN_VARIABLE_PANEL = 'clave-de-prueba';
process.env.OMNI_PRODUCT_IDS = '';               // Omni aún sin producto en la tienda
process.env.REEL_PRODUCT_IDS = '7788';             // DAW TO REEL: id de producto de prueba
process.env.WIDGET_PRODUCT_IDS = '7777';         // OFFSZN Widget: id de producto de prueba
process.env.DRAW_PRODUCT_IDS = '7778';           // EASY DRAW: id de producto de prueba

// ── Supabase en memoria (solo lo que usa PluginLicensingController) ───────────────────────────────────────────────
function makeFakeSupabase() {
    const db = { plugin_licenses: [], plugin_activations: [], users: [], orders: [], order_items: [] };
    let nextId = 1;

    class Query {
        constructor(table) { this.table = table; this.op = 'select'; this.filters = []; this.cols = '*'; this.max = Infinity; this.mode = 'many'; }
        select(cols = '*') { this.cols = cols; return this; }
        insert(row) { this.op = 'insert'; this.row = row; return this; }
        update(patch) { this.op = 'update'; this.patch = patch; return this; }
        delete() { this.op = 'delete'; return this; }
        eq(c, v) { this.filters.push(['eq', c, v]); return this; }
        ilike(c, p) { this.filters.push(['ilike', c, p]); return this; }
        in(c, arr) { this.filters.push(['in', c, arr]); return this; }
        gte() { return this; } order() { return this; } range() { return this; }
        limit(n) { this.max = n; return this; }
        single() { this.mode = 'single'; return this._run(); }
        maybeSingle() { this.mode = 'maybe'; return this._run(); }
        then(res, rej) { return this._run().then(res, rej); }

        _embed(row) {
            if (this.table === 'plugin_activations' && String(this.cols).includes('plugin_licenses')) {
                return { ...row, plugin_licenses: db.plugin_licenses.find((l) => l.id === row.license_id) };
            }
            return row;
        }
        _get(row, col) { return col.split('.').reduce((o, k) => (o == null ? undefined : o[k]), row); }
        _match(row) {
            return this.filters.every(([kind, col, val]) => {
                const v = this._get(row, col);
                if (kind === 'eq') return v === val;
                if (kind === 'in') return val.includes(v);
                if (kind === 'ilike') {
                    const re = new RegExp('^' + String(val).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*') + '$', 'i');
                    return re.test(String(v ?? ''));
                }
                return true;
            });
        }
        async _run() {
            const rows = db[this.table] || (db[this.table] = []);
            let result;
            if (this.op === 'insert') {
                const r = { id: nextId++, created_at: new Date().toISOString(), ...this.row };
                rows.push(r);
                result = [r];
            } else {
                const matched = rows.map((r) => this._embed(r)).filter((r) => this._match(r));
                if (this.op === 'update') { matched.forEach((m) => Object.assign(rows.find((r) => r.id === m.id), this.patch)); result = matched; }
                else if (this.op === 'delete') { matched.forEach((m) => rows.splice(rows.findIndex((r) => r.id === m.id), 1)); result = matched; }
                else result = matched.slice(0, this.max);
            }
            if (this.mode === 'single') return result.length ? { data: result[0], error: null } : { data: null, error: { message: 'no rows' } };
            if (this.mode === 'maybe') return { data: result[0] ?? null, error: null };
            return { data: result, error: null };
        }
    }
    return { db, client: { from: (t) => new Query(t) } };
}

const fake = makeFakeSupabase();
mock.module(new URL('../src/infrastructure/database/connection.js', import.meta.url).href, { namedExports: { supabase: fake.client } });
mock.module(new URL('../src/shared/utils/mailer.js', import.meta.url).href, { namedExports: { sendOffsznEmail: async () => {} } });

let C;   // controller
before(async () => { C = await import('../src/infrastructure/http/controllers/PluginLicensingController.js'); });

// ── Utilidades ────────────────────────────────────────────────────────────────────────────────────────────────────
async function call(handler, body) {
    const res = { code: 200, body: null, status(c) { this.code = c; return this; }, json(o) { this.body = o; return this; } };
    await handler({ body, query: {}, headers: {} }, res);
    return res;
}
const ADMIN = 'clave-de-prueba';
async function newKey(plugin, extra = {}) {
    const r = await call(C.adminGenerateFullKey, { admin_key: ADMIN, plugin_name: plugin, ...extra });
    assert.equal(r.code, 200, JSON.stringify(r.body));
    return r.body.serial_key;
}
const HW = (name, id) => `${name}_${id}`;
const DEV_A = 'a1b2c3d4e5f60718', DEV_B = 'b1b2c3d4e5f60718', DEV_C = 'c1b2c3d4e5f60718';
function verifyV2(r, { serial, hwid, nonce }) {
    const b = r.body;
    const payload = ['v2', serial, b.license_type, b.expires_at, hwid, nonce, b.server_time, b.status].join('|');
    return crypto.verify(null, Buffer.from(payload, 'utf8'), publicKey, Buffer.from(b.signature_v2, 'hex'));
}

// ── Registro de plugins ───────────────────────────────────────────────────────────────────────────────────────────
test('registro: prefijos, nombres y serial pegado con texto', async () => {
    const R = await import('../src/shared/config/pluginRegistry.js');
    assert.equal(R.prefixForName('Omni Plugin'), 'OMNI');
    assert.equal(R.prefixForName('OMNI PLUGIN'), 'OMNI');
    assert.equal(R.prefixForName('EASY PITCH'), 'PITCH');
    assert.equal(R.prefixForName('Easy Master'), 'MASTER');
    assert.equal(R.prefixForName('COCA COLA'), 'COKE');
    assert.equal(R.prefixForName('INKA KOLA'), 'INKA');
    assert.equal(R.prefixForName('Vocal Preset'), 'VOCA');
    assert.equal(R.prefixForName('Easy Mix'), 'EASY');
    assert.equal(R.prefixForName(''), 'EASY');
    assert.equal(R.findPluginBySerial('OMNI-FULL-AB12CD34-EF56AB78').id, 'omni');
    assert.equal(R.findPluginBySerial('PITCH-TRIAL-AB12CD34-EF56AB78').id, 'easy-pitch');
    assert.equal(R.extractSerial('Omni Plugin: omni-full-ab12cd34-ef56ab78 '), 'OMNI-FULL-AB12CD34-EF56AB78');
    assert.equal(R.extractSerial('basura'), 'BASURA');
    // Los prefijos no se pisan entre sí
    const prefixes = R.PLUGINS.map((p) => p.prefix);
    assert.equal(new Set(prefixes).size, prefixes.length);
});

// ── Omni: generación y activación ─────────────────────────────────────────────────────────────────────────────────
test('admin genera clave OMNI-FULL y queda registrada como "Omni Plugin"', async () => {
    const serial = await newKey('Omni Plugin');
    assert.match(serial, /^OMNI-FULL-[A-F0-9]{8}-[A-F0-9]{8}$/);
    assert.equal(fake.db.plugin_licenses.find((l) => l.serial_key === serial).plugin_name, 'Omni Plugin');
    const denied = await call(C.adminGenerateFullKey, { admin_key: 'mala', plugin_name: 'Omni Plugin' });
    assert.equal(denied.code, 403);
});

test('activar Omni: OK, firma v2 verificable con la clave pública, atada a hwid y nonce', async () => {
    const serial = await newKey('Omni Plugin');
    const hwid = HW('PC-WILLIE', DEV_A), nonce = 'nonce-123';
    const r = await call(C.activateSerial, { serial_key: serial, hwid, plugin_name: 'Omni Plugin', nonce, device_name: 'PC-WILLIE' });
    assert.equal(r.code, 200, JSON.stringify(r.body));
    assert.equal(r.body.license_type, 'lifetime');
    assert.equal(r.body.status, 'active');
    assert.equal(r.body.nonce, nonce);
    assert.ok(verifyV2(r, { serial, hwid, nonce }), 'la firma v2 debe verificar');
    // Cambiar cualquier dato invalida la firma (un servidor falso no puede reciclar la respuesta)
    assert.ok(!verifyV2(r, { serial, hwid: HW('PC-WILLIE', DEV_B), nonce }));
    assert.ok(!verifyV2(r, { serial, hwid, nonce: 'otro' }));
});

test('una licencia de Omni NO sirve en otros plugins (y viceversa)', async () => {
    const omni = await newKey('Omni Plugin');
    const pitch = await newKey('Easy Pitch');
    const mix = await newKey('Easy Mix');
    const hwid = HW('PC', DEV_A);

    for (const other of ['Easy Pitch', 'EASY MIX', 'EASY MASTER', 'INKA KOLA', 'COCA COLA', 'Vocal Preset']) {
        const r = await call(C.activateSerial, { serial_key: omni, hwid, plugin_name: other });
        assert.equal(r.code, 403, `Omni no debe activarse en ${other}`);
        assert.equal(r.body.code, 'wrong_product');
    }
    const a = await call(C.activateSerial, { serial_key: pitch, hwid, plugin_name: 'Omni Plugin' });
    assert.equal(a.code, 403); assert.equal(a.body.code, 'wrong_product');
    const b = await call(C.activateSerial, { serial_key: mix, hwid, plugin_name: 'Omni Plugin' });
    assert.equal(b.code, 403); assert.equal(b.body.code, 'wrong_product');
    // Un plugin sin nombre reconocible tampoco puede usar una licencia exclusiva
    const c = await call(C.activateSerial, { serial_key: omni, hwid, plugin_name: 'Plugin Raro' });
    assert.equal(c.code, 403);
    // Y con su propio nombre sí
    const ok = await call(C.activateSerial, { serial_key: omni, hwid, plugin_name: 'OMNI PLUGIN' });
    assert.equal(ok.code, 200);
});

// ── Easy Level ────────────────────────────────────────────────────────────────────────────────────────────────────
test('Easy Level: prefijo LEVEL, clave propia, firma v2 y exclusiva (no sirve en otros plugins ni al revés)', async () => {
    const R = await import('../src/shared/config/pluginRegistry.js');
    assert.equal(R.prefixForName('EASY LEVEL'), 'LEVEL');
    assert.equal(R.prefixForName('Easy Level'), 'LEVEL');
    assert.equal(R.findPluginBySerial('LEVEL-FULL-AB12CD34-EF56AB78').id, 'easy-level');
    assert.equal(R.extractSerial('Easy Level: level-trial-ab12cd34-ef56ab78'), 'LEVEL-TRIAL-AB12CD34-EF56AB78');

    const level = await newKey('Easy Level');
    assert.match(level, /^LEVEL-FULL-[A-F0-9]{8}-[A-F0-9]{8}$/);
    const hwid = HW('PC-WILLIE', DEV_A), nonce = 'n-level';
    const ok = await call(C.activateSerial, { serial_key: level, hwid, plugin_name: 'EASY LEVEL', nonce });
    assert.equal(ok.code, 200, JSON.stringify(ok.body));
    assert.ok(verifyV2(ok, { serial: level, hwid, nonce }));
    const v = await call(C.validateLicense, { serial_key: level, hwid, plugin_name: 'EASY LEVEL', nonce: 'n2' });
    assert.equal(v.code, 200, JSON.stringify(v.body));

    for (const other of ['Easy Pitch', 'EASY MIX', 'Omni Plugin']) {
        const r = await call(C.activateSerial, { serial_key: level, hwid, plugin_name: other });
        assert.equal(r.code, 403, `Easy Level no debe activarse en ${other}`); assert.equal(r.body.code, 'wrong_product');
    }
    const pitch = await newKey('Easy Pitch');
    const x = await call(C.activateSerial, { serial_key: pitch, hwid, plugin_name: 'EASY LEVEL' });
    assert.equal(x.code, 403); assert.equal(x.body.code, 'wrong_product');
});

// ── Easy Deeser ───────────────────────────────────────────────────────────────────────────────────────────────────
test('Easy Deeser: prefijo DEESER, clave propia, firma v2 y exclusiva (no sirve en otros plugins ni al revés)', async () => {
    const R = await import('../src/shared/config/pluginRegistry.js');
    assert.equal(R.prefixForName('EASY DEESER'), 'DEESER');
    assert.equal(R.prefixForName('Easy De-Esser'), 'DEESER');
    assert.equal(R.findPluginBySerial('DEESER-FULL-AB12CD34-EF56AB78').id, 'easy-deeser');
    assert.equal(R.extractSerial('Easy Deeser: deeser-trial-ab12cd34-ef56ab78'), 'DEESER-TRIAL-AB12CD34-EF56AB78');

    const key = await newKey('Easy Deeser');
    assert.match(key, /^DEESER-FULL-[A-F0-9]{8}-[A-F0-9]{8}$/);
    const hwid = HW('PC-WILLIE', DEV_A), nonce = 'n-deeser';
    const ok = await call(C.activateSerial, { serial_key: key, hwid, plugin_name: 'EASY DEESER', nonce });
    assert.equal(ok.code, 200, JSON.stringify(ok.body));
    assert.ok(verifyV2(ok, { serial: key, hwid, nonce }));
    const v = await call(C.validateLicense, { serial_key: key, hwid, plugin_name: 'EASY DEESER', nonce: 'n3' });
    assert.equal(v.code, 200, JSON.stringify(v.body));
    for (const other of ['Easy Level', 'Easy Pitch', 'EASY MIX', 'Omni Plugin']) {
        const r = await call(C.activateSerial, { serial_key: key, hwid, plugin_name: other });
        assert.equal(r.code, 403, `Easy Deeser no debe activarse en ${other}`); assert.equal(r.body.code, 'wrong_product');
    }
    const level = await newKey('Easy Level');
    const x = await call(C.activateSerial, { serial_key: level, hwid, plugin_name: 'EASY DEESER' });
    assert.equal(x.code, 403); assert.equal(x.body.code, 'wrong_product');
    const fixed = await call(C.adminGenerateFullKey, { admin_key: ADMIN, plugin_name: 'Easy Deeser', serial_key: 'LEVEL-FULL-1234ABCD-5678ABCD' });
    assert.match(fixed.body.serial_key, /^DEESER-FULL-[A-F0-9]{8}-[A-F0-9]{8}$/);
});

// ── Easy Clean ────────────────────────────────────────────────────────────────────────────────────────────────────
test('Easy Clean: prefijo CLEAN, clave propia, firma v2 y exclusiva (no sirve en otros plugins ni al revés)', async () => {
    const R = await import('../src/shared/config/pluginRegistry.js');
    assert.equal(R.prefixForName('EASY CLEAN'), 'CLEAN');
    assert.equal(R.findPluginBySerial('CLEAN-FULL-AB12CD34-EF56AB78').id, 'easy-clean');
    assert.equal(R.extractSerial('Easy Clean: clean-trial-ab12cd34-ef56ab78'), 'CLEAN-TRIAL-AB12CD34-EF56AB78');

    const key = await newKey('Easy Clean');
    assert.match(key, /^CLEAN-FULL-[A-F0-9]{8}-[A-F0-9]{8}$/);
    const hwid = HW('PC-WILLIE', DEV_A), nonce = 'n-clean';
    const ok = await call(C.activateSerial, { serial_key: key, hwid, plugin_name: 'EASY CLEAN', nonce });
    assert.equal(ok.code, 200, JSON.stringify(ok.body));
    assert.ok(verifyV2(ok, { serial: key, hwid, nonce }));
    const v = await call(C.validateLicense, { serial_key: key, hwid, plugin_name: 'EASY CLEAN', nonce: 'n4' });
    assert.equal(v.code, 200, JSON.stringify(v.body));
    for (const other of ['Easy Deeser', 'Easy Level', 'Easy Pitch', 'EASY MIX', 'Omni Plugin']) {
        const r = await call(C.activateSerial, { serial_key: key, hwid, plugin_name: other });
        assert.equal(r.code, 403, `Easy Clean no debe activarse en ${other}`); assert.equal(r.body.code, 'wrong_product');
    }
    const deeser = await newKey('Easy Deeser');
    const x = await call(C.activateSerial, { serial_key: deeser, hwid, plugin_name: 'EASY CLEAN' });
    assert.equal(x.code, 403); assert.equal(x.body.code, 'wrong_product');
    const fixed = await call(C.adminGenerateFullKey, { admin_key: ADMIN, plugin_name: 'Easy Clean', serial_key: 'EASY-FULL-1234ABCD-5678ABCD' });
    assert.match(fixed.body.serial_key, /^CLEAN-FULL-[A-F0-9]{8}-[A-F0-9]{8}$/);
});

// ── GHOST ─────────────────────────────────────────────────────────────────────────────────────────────────────────
test('GHOST: prefijo GHOST, firma v2 y exclusiva (no sirve en otros plugins ni al revés)', async () => {
    const R = await import('../src/shared/config/pluginRegistry.js');
    assert.equal(R.prefixForName('GHOST'), 'GHOST');
    assert.equal(R.findPluginBySerial('GHOST-FULL-AB12CD34-EF56AB78').id, 'ghost');
    assert.equal(R.extractSerial('GHOST: ghost-trial-ab12cd34-ef56ab78'), 'GHOST-TRIAL-AB12CD34-EF56AB78');

    const key = await newKey('GHOST');
    assert.match(key, /^GHOST-FULL-[A-F0-9]{8}-[A-F0-9]{8}$/);
    const hwid = HW('PC-WILLIE', DEV_A), nonce = 'n-ghost';
    const ok = await call(C.activateSerial, { serial_key: key, hwid, plugin_name: 'GHOST', nonce });
    assert.equal(ok.code, 200, JSON.stringify(ok.body));
    assert.ok(verifyV2(ok, { serial: key, hwid, nonce }));
    const v = await call(C.validateLicense, { serial_key: key, hwid, plugin_name: 'GHOST', nonce: 'n5' });
    assert.equal(v.code, 200, JSON.stringify(v.body));
    for (const other of ['Easy Clean', 'Easy Deeser', 'Easy Level', 'Easy Pitch', 'EASY MIX', 'Omni Plugin']) {
        const r = await call(C.activateSerial, { serial_key: key, hwid, plugin_name: other });
        assert.equal(r.code, 403, `GHOST no debe activarse en ${other}`); assert.equal(r.body.code, 'wrong_product');
    }
    const clean = await newKey('Easy Clean');
    const x = await call(C.activateSerial, { serial_key: clean, hwid, plugin_name: 'GHOST' });
    assert.equal(x.code, 403); assert.equal(x.body.code, 'wrong_product');
    const fixed = await call(C.adminGenerateFullKey, { admin_key: ADMIN, plugin_name: 'GHOST', serial_key: 'EASY-FULL-1234ABCD-5678ABCD' });
    assert.match(fixed.body.serial_key, /^GHOST-FULL-[A-F0-9]{8}-[A-F0-9]{8}$/);
});

// ── CASSETTE ──────────────────────────────────────────────────────────────────────────────────────────────────────
test('CASSETTE: prefijo CASSETTE, firma v2 y exclusiva (no sirve en otros plugins ni al revés)', async () => {
    const R = await import('../src/shared/config/pluginRegistry.js');
    assert.equal(R.prefixForName('Cassette'), 'CASSETTE');
    assert.equal(R.prefixForName('CASSETTE'), 'CASSETTE');
    assert.equal(R.findPluginBySerial('CASSETTE-FULL-AB12CD34-EF56AB78').id, 'cassette');
    assert.equal(R.extractSerial('Cassette: cassette-trial-ab12cd34-ef56ab78'), 'CASSETTE-TRIAL-AB12CD34-EF56AB78');

    const key = await newKey('Cassette');
    assert.match(key, /^CASSETTE-FULL-[A-F0-9]{8}-[A-F0-9]{8}$/);
    const hwid = HW('PC-WILLIE', DEV_A), nonce = 'n-cassette';
    const ok = await call(C.activateSerial, { serial_key: key, hwid, plugin_name: 'CASSETTE', nonce });
    assert.equal(ok.code, 200, JSON.stringify(ok.body));
    assert.ok(verifyV2(ok, { serial: key, hwid, nonce }));
    const v = await call(C.validateLicense, { serial_key: key, hwid, plugin_name: 'CASSETTE', nonce: 'n6' });
    assert.equal(v.code, 200, JSON.stringify(v.body));
    for (const other of ['Easy Clean', 'Easy Deeser', 'Easy Level', 'Easy Pitch', 'EASY MIX', 'Omni Plugin', 'GHOST']) {
        const r = await call(C.activateSerial, { serial_key: key, hwid, plugin_name: other });
        assert.equal(r.code, 403, `CASSETTE no debe activarse en ${other}`); assert.equal(r.body.code, 'wrong_product');
    }
    const ghost = await newKey('GHOST');
    const x = await call(C.activateSerial, { serial_key: ghost, hwid, plugin_name: 'CASSETTE' });
    assert.equal(x.code, 403); assert.equal(x.body.code, 'wrong_product');
    const fixed = await call(C.adminGenerateFullKey, { admin_key: ADMIN, plugin_name: 'Cassette', serial_key: 'EASY-FULL-1234ABCD-5678ABCD' });
    assert.match(fixed.body.serial_key, /^CASSETTE-FULL-[A-F0-9]{8}-[A-F0-9]{8}$/);
});

// ── OFFSZN WIDGET ─────────────────────────────────────────────────────────────────────────────────────────────────
test('OFFSZN Widget: prefijo WIDGET, prueba de 3 días, firma v2 y exclusiva (no sirve en otros plugins ni al revés)', async () => {
    const R = await import('../src/shared/config/pluginRegistry.js');
    assert.equal(R.prefixForName('OFFSZN Widget'), 'WIDGET');
    assert.equal(R.prefixForName('offszn-widget'), 'WIDGET');
    assert.equal(R.findPluginBySerial('WIDGET-FULL-AB12CD34-EF56AB78').id, 'offszn-widget');
    assert.equal(R.extractSerial('OFFSZN Widget: widget-trial-ab12cd34-ef56ab78'), 'WIDGET-TRIAL-AB12CD34-EF56AB78');
    // el plugin "Rack" (palabra clave "hub") y los demás no se confunden con el widget
    assert.equal(R.findPluginByName('OFFSZN Rack').id, 'offszn-rack');

    // compra: el checkout reconoce el producto por ID (WIDGET_PRODUCT_IDS) o por nombre
    assert.equal(R.isProductOfPlugin('offszn-widget', { id: 7777, name: 'lo-que-sea' }), true);
    assert.equal(R.isProductOfPlugin('offszn-widget', { id: '7777' }), true);
    assert.equal(R.isProductOfPlugin('offszn-widget', { name: 'OFFSZN Widget (Windows)' }), true);
    assert.equal(R.isProductOfPlugin('offszn-widget', { id: 899, name: 'Easy Mix' }), false);
    assert.equal(R.isProductOfPlugin('offszn-widget', { id: 5002, name: 'Cassette VST' }), false);
    assert.equal(R.firstProductIdOf('offszn-widget'), 7777);

    // clave completa (la que se emite al comprar)
    const key = await newKey('OFFSZN Widget');
    assert.match(key, /^WIDGET-FULL-[A-F0-9]{8}-[A-F0-9]{8}$/);
    const hwid = HW('PC-WILLIE', DEV_A), nonce = 'n-widget';
    const ok = await call(C.activateSerial, { serial_key: key, hwid, plugin_name: 'OFFSZN Widget', nonce });
    assert.equal(ok.code, 200, JSON.stringify(ok.body));
    assert.ok(verifyV2(ok, { serial: key, hwid, nonce }));
    const v = await call(C.validateLicense, { serial_key: key, hwid, plugin_name: 'OFFSZN Widget', nonce: 'n-widget-2' });
    assert.equal(v.code, 200, JSON.stringify(v.body));
    for (const other of ['Easy Clean', 'Easy Pitch', 'EASY MIX', 'Omni Plugin', 'GHOST', 'Cassette']) {
        const r = await call(C.activateSerial, { serial_key: key, hwid, plugin_name: other });
        assert.equal(r.code, 403, `WIDGET no debe activarse en ${other}`); assert.equal(r.body.code, 'wrong_product');
    }
    const ghost = await newKey('GHOST');
    const x = await call(C.activateSerial, { serial_key: ghost, hwid, plugin_name: 'OFFSZN Widget' });
    assert.equal(x.code, 403); assert.equal(x.body.code, 'wrong_product');

    // prueba gratis: una por equipo, clave WIDGET-TRIAL, arranca al activar
    const hwidT = HW('PC-NUEVO', DEV_B);
    const t = await call(C.requestTrial, { hwid: hwidT, device_name: 'PC-NUEVO', plugin_name: 'OFFSZN Widget' });
    assert.equal(t.code, 200, JSON.stringify(t.body));
    assert.match(t.body.serial_key, /^WIDGET-TRIAL-[A-F0-9]{8}-[A-F0-9]{8}$/);
    const ta = await call(C.activateSerial, { serial_key: t.body.serial_key, hwid: hwidT, plugin_name: 'OFFSZN Widget', nonce: 'n-trial' });
    assert.equal(ta.code, 200, JSON.stringify(ta.body));
    assert.equal(ta.body.license_type, 'trial');
    assert.ok(verifyV2(ta, { serial: t.body.serial_key, hwid: hwidT, nonce: 'n-trial' }));
});

// ── EASY DRAW ───────────────────────────────────────────────────────────────────────────────────────────────────
test('EASY DRAW: prefijo DRAW, prueba de 3 días, firma v2 y exclusiva (no sirve en otros plugins ni al revés)', async () => {
    const R = await import('../src/shared/config/pluginRegistry.js');
    assert.equal(R.prefixForName('EASY DRAW'), 'DRAW');          // el nombre exacto que manda el plugin
    assert.equal(R.prefixForName('Easy Draw'), 'DRAW');
    assert.equal(R.prefixForName('easydraw'), 'DRAW');
    assert.equal(R.findPluginBySerial('DRAW-FULL-AB12CD34-EF56AB78').id, 'easy-draw');
    assert.equal(R.extractSerial('Easy Draw: draw-trial-ab12cd34-ef56ab78'), 'DRAW-TRIAL-AB12CD34-EF56AB78');
    // «draw» suelto en otro nombre no se confunde con EASY DRAW, y los demás siguen siendo los suyos
    assert.notEqual(R.findPluginByName('Withdraw tool')?.id, 'easy-draw');
    assert.equal(R.findPluginByName('Easy Pitch').id, 'easy-pitch');
    assert.equal(R.findPluginByName('Easy Mix').id, 'easy-mix');
    assert.equal(R.findPluginByName('EASY DRAW').id, 'easy-draw');

    // compra: el checkout reconoce el producto por ID (DRAW_PRODUCT_IDS) o por nombre
    assert.equal(R.isProductOfPlugin('easy-draw', { id: 7778, name: 'lo-que-sea' }), true);
    assert.equal(R.isProductOfPlugin('easy-draw', { name: 'EASY DRAW (Windows)' }), true);
    assert.equal(R.isProductOfPlugin('easy-draw', { id: 899, name: 'Easy Mix' }), false);
    assert.equal(R.isProductOfPlugin('easy-draw', { id: 5000, name: 'Easy Pitch' }), false);
    assert.equal(R.firstProductIdOf('easy-draw'), 7778);

    // clave completa (la que se emite al comprar o desde el panel)
    const key = await newKey('Easy Draw');
    assert.match(key, /^DRAW-FULL-[A-F0-9]{8}-[A-F0-9]{8}$/);
    const hwid = HW('PC-WILLIE', DEV_A), nonce = 'n-draw';
    const ok = await call(C.activateSerial, { serial_key: key, hwid, plugin_name: 'EASY DRAW', nonce });
    assert.equal(ok.code, 200, JSON.stringify(ok.body));
    assert.ok(verifyV2(ok, { serial: key, hwid, nonce }));
    const v = await call(C.validateLicense, { serial_key: key, hwid, plugin_name: 'EASY DRAW', nonce: 'n-draw-2' });
    assert.equal(v.code, 200, JSON.stringify(v.body));
    for (const other of ['Easy Clean', 'Easy Pitch', 'EASY MIX', 'Omni Plugin', 'GHOST', 'Cassette', 'OFFSZN Widget']) {
        const r = await call(C.activateSerial, { serial_key: key, hwid, plugin_name: other });
        assert.equal(r.code, 403, `DRAW no debe activarse en ${other}`); assert.equal(r.body.code, 'wrong_product');
    }
    const pitch = await newKey('Easy Pitch');
    const x = await call(C.activateSerial, { serial_key: pitch, hwid, plugin_name: 'EASY DRAW' });
    assert.equal(x.code, 403); assert.equal(x.body.code, 'wrong_product');

    // prueba gratis: una por equipo, clave DRAW-TRIAL, arranca al activar
    const hwidT = HW('PC-NUEVO', 'd1b2c3d4e5f60718');
    const t = await call(C.requestTrial, { hwid: hwidT, device_name: 'PC-NUEVO', plugin_name: 'EASY DRAW' });
    assert.equal(t.code, 200, JSON.stringify(t.body));
    assert.match(t.body.serial_key, /^DRAW-TRIAL-[A-F0-9]{8}-[A-F0-9]{8}$/);
    const ta = await call(C.activateSerial, { serial_key: t.body.serial_key, hwid: hwidT, plugin_name: 'EASY DRAW', nonce: 'n-trial' });
    assert.equal(ta.code, 200, JSON.stringify(ta.body));
    assert.equal(ta.body.license_type, 'trial');
    assert.ok(verifyV2(ta, { serial: t.body.serial_key, hwid: hwidT, nonce: 'n-trial' }));
});

// ── ISLA ────────────────────────────────────────────────────────────────────────────────────────────────────────
test('ISLA: prefijo ISLA, solo FULL (sin prueba), firma v2 y exclusiva (no sirve en otros plugins ni al revés)', async () => {
    const R = await import('../src/shared/config/pluginRegistry.js');
    assert.equal(R.prefixForName('ISLA'), 'ISLA');
    assert.equal(R.findPluginBySerial('ISLA-FULL-AB12CD34-EF56AB78').id, 'offszn-isla');
    assert.equal(R.extractSerial('ISLA: isla-trial-ab12cd34-ef56ab78'), 'ISLA-TRIAL-AB12CD34-EF56AB78');
    // «isla» dentro de otro nombre no se confunde con ISLA
    assert.notEqual(R.findPluginByName('Aislador de voz')?.id, 'offszn-isla');
    assert.equal(R.findPluginByName('OFFSZN Widget').id, 'offszn-widget');

    const key = await newKey('ISLA');
    assert.match(key, /^ISLA-FULL-[A-F0-9]{8}-[A-F0-9]{8}$/);
    const hwid = HW('PC-WILLIE', DEV_A), nonce = 'n-isla';
    const ok = await call(C.activateSerial, { serial_key: key, hwid, plugin_name: 'ISLA', nonce });
    assert.equal(ok.code, 200, JSON.stringify(ok.body));
    assert.ok(verifyV2(ok, { serial: key, hwid, nonce }));
    const v = await call(C.validateLicense, { serial_key: key, hwid, plugin_name: 'ISLA', nonce: 'n-isla-2' });
    assert.equal(v.code, 200, JSON.stringify(v.body));
    for (const other of ['Easy Pitch', 'EASY MIX', 'GHOST', 'STAR CHAIN', 'OFFSZN Widget', 'DAW TO REEL']) {
        const r = await call(C.activateSerial, { serial_key: key, hwid, plugin_name: other });
        assert.equal(r.code, 403, `ISLA no debe activarse en ${other}`); assert.equal(r.body.code, 'wrong_product');
    }
    const widget = await newKey('OFFSZN Widget');
    const x = await call(C.activateSerial, { serial_key: widget, hwid, plugin_name: 'ISLA' });
    assert.equal(x.code, 403); assert.equal(x.body.code, 'wrong_product');

    // sin prueba: ni desde la app ni desde el panel
    const t = await call(C.requestTrial, { hwid: HW('PC-NUEVO', DEV_C), device_name: 'PC-NUEVO', plugin_name: 'ISLA' });
    assert.equal(t.code, 403); assert.equal(t.body.code, 'no_trial');
    const p = await call(C.adminGenerateFullKey, { admin_key: 'clave-de-prueba', plugin_name: 'ISLA', license_type: 'trial' });
    assert.equal(p.code, 400); assert.equal(p.body.code, 'no_trial');
});

// ── DAW TO REEL ─────────────────────────────────────────────────────────────────────────────────────────────────
test('DAW TO REEL: prefijo REEL, prueba de 3 días, firma v2 y exclusiva (no sirve en otros plugins ni al revés)', async () => {
    const R = await import('../src/shared/config/pluginRegistry.js');
    assert.equal(R.prefixForName('DAW TO REEL'), 'REEL');
    assert.equal(R.prefixForName('daw-to-reel'), 'REEL');
    assert.equal(R.findPluginBySerial('REEL-FULL-AB12CD34-EF56AB78').id, 'daw-to-reel');
    assert.equal(R.extractSerial('DAW TO REEL: reel-trial-ab12cd34-ef56ab78'), 'REEL-TRIAL-AB12CD34-EF56AB78');
    assert.equal(R.isProductOfPlugin('daw-to-reel', { id: 7788, name: 'x' }), true);
    assert.equal(R.isProductOfPlugin('daw-to-reel', { name: 'DAW TO REEL (Windows)' }), true);
    assert.equal(R.isProductOfPlugin('daw-to-reel', { id: 899, name: 'Easy Mix' }), false);
    // otros plugins no se confunden con DAW TO REEL
    assert.equal(R.findPluginByName('OFFSZN Rack').id, 'offszn-rack');
    assert.equal(R.findPluginByName('Easy Master').id, 'easy-master');

    const key = await newKey('DAW TO REEL');
    assert.match(key, /^REEL-FULL-[A-F0-9]{8}-[A-F0-9]{8}$/);
    const hwid = HW('PC-WILLIE', DEV_A), nonce = 'n-rec';
    const ok = await call(C.activateSerial, { serial_key: key, hwid, plugin_name: 'DAW TO REEL', nonce });
    assert.equal(ok.code, 200, JSON.stringify(ok.body));
    assert.ok(verifyV2(ok, { serial: key, hwid, nonce }));
    const v = await call(C.validateLicense, { serial_key: key, hwid, plugin_name: 'DAW TO REEL', nonce: 'n-rec-2' });
    assert.equal(v.code, 200, JSON.stringify(v.body));
    for (const other of ['Easy Clean', 'Easy Pitch', 'EASY MIX', 'Omni Plugin', 'GHOST', 'Cassette', 'OFFSZN Widget']) {
        const r = await call(C.activateSerial, { serial_key: key, hwid, plugin_name: other });
        assert.equal(r.code, 403, `REEL no debe activarse en ${other}`); assert.equal(r.body.code, 'wrong_product');
    }
    const ghost = await newKey('GHOST');
    const x = await call(C.activateSerial, { serial_key: ghost, hwid, plugin_name: 'DAW TO REEL' });
    assert.equal(x.code, 403); assert.equal(x.body.code, 'wrong_product');

    const hwidT = HW('PC-NUEVO', DEV_C);
    const t = await call(C.requestTrial, { hwid: hwidT, device_name: 'PC-NUEVO', plugin_name: 'DAW TO REEL' });
    assert.equal(t.code, 200, JSON.stringify(t.body));
    assert.match(t.body.serial_key, /^REEL-TRIAL-[A-F0-9]{8}-[A-F0-9]{8}$/);
    const ta = await call(C.activateSerial, { serial_key: t.body.serial_key, hwid: hwidT, plugin_name: 'DAW TO REEL', nonce: 'n-trial-rec' });
    assert.equal(ta.code, 200, JSON.stringify(ta.body));
    assert.equal(ta.body.license_type, 'trial');
    assert.ok(verifyV2(ta, { serial: t.body.serial_key, hwid: hwidT, nonce: 'n-trial-rec' }));
});

test('admin: si el panel manda un serial con el prefijo de otro plugin, el servidor lo corrige', async () => {
    const r = await call(C.adminGenerateFullKey, { admin_key: ADMIN, plugin_name: 'Easy Level', serial_key: 'EASY-FULL-1234ABCD-5678ABCD' });
    assert.equal(r.code, 200);
    assert.match(r.body.serial_key, /^LEVEL-FULL-[A-F0-9]{8}-[A-F0-9]{8}$/);
    // y el serial propio del plugin se respeta tal cual (paneles que ya generan el prefijo correcto)
    const ok = await call(C.adminGenerateFullKey, { admin_key: ADMIN, plugin_name: 'Easy Level', serial_key: 'level-full-aaaa1111-bbbb2222' });
    assert.equal(ok.body.serial_key, 'LEVEL-FULL-AAAA1111-BBBB2222');
    const mix = await call(C.adminGenerateFullKey, { admin_key: ADMIN, plugin_name: 'Easy Mix', serial_key: 'EASY-FULL-CAFE0001-CAFE0002' });
    assert.equal(mix.body.serial_key, 'EASY-FULL-CAFE0001-CAFE0002');
});

test('regresión: los demás plugins siguen activando con su propio nombre', async () => {
    for (const name of ['Easy Pitch', 'Easy Mix', 'Easy Master', 'Inka Kola', 'Coca Cola', 'Vocal Preset']) {
        const serial = await newKey(name);
        const r = await call(C.activateSerial, { serial_key: serial, hwid: HW('PC', DEV_A), plugin_name: name.toUpperCase() });
        assert.equal(r.code, 200, `${name}: ${JSON.stringify(r.body)}`);
    }
});

test('límite de dispositivos y reactivación en el mismo equipo (renombrado de PC)', async () => {
    const serial = await newKey('Omni Plugin', { max_devices: 2 });
    const activate = (hwid) => call(C.activateSerial, { serial_key: serial, hwid, plugin_name: 'Omni Plugin' });
    assert.equal((await activate(HW('PC1', DEV_A))).code, 200);
    assert.equal((await activate(HW('PC2', DEV_B))).code, 200);
    const third = await activate(HW('PC3', DEV_C));
    assert.equal(third.code, 403); assert.equal(third.body.code, 'device_limit');
    // Mismo equipo con otro nombre: NO gasta cupo ni se rechaza
    assert.equal((await activate(HW('NOMBRE-NUEVO', DEV_A))).code, 200);
    assert.equal(fake.db.plugin_activations.filter((a) => a.license_id === fake.db.plugin_licenses.find((l) => l.serial_key === serial).id).length, 2);
});

test('activar: serial inexistente, revocado y mal formado', async () => {
    const r404 = await call(C.activateSerial, { serial_key: 'OMNI-FULL-00000000-00000000', hwid: HW('PC', DEV_A), plugin_name: 'Omni Plugin' });
    assert.equal(r404.code, 404); assert.equal(r404.body.code, 'not_found');
    const serial = await newKey('Omni Plugin');
    fake.db.plugin_licenses.find((l) => l.serial_key === serial).status = 'revoked';
    const rev = await call(C.activateSerial, { serial_key: serial, hwid: HW('PC', DEV_A), plugin_name: 'Omni Plugin' });
    assert.equal(rev.code, 403); assert.equal(rev.body.code, 'revoked');
    assert.equal((await call(C.activateSerial, { hwid: HW('PC', DEV_A) })).code, 400);
});

// ── Omni: validación (auditoría de 5 h) ───────────────────────────────────────────────────────────────────────────
test('validar: válida solo en el equipo activado, con firma v2', async () => {
    const serial = await newKey('Omni Plugin');
    const hwid = HW('PC-WILLIE', DEV_A);
    await call(C.activateSerial, { serial_key: serial, hwid, plugin_name: 'Omni Plugin' });

    const ok = await call(C.validateLicense, { serial_key: serial, hwid, plugin_name: 'Omni Plugin', nonce: 'n-1' });
    assert.equal(ok.code, 200); assert.equal(ok.body.valid, true);
    assert.ok(verifyV2(ok, { serial, hwid, nonce: 'n-1' }));

    // Mismo equipo, PC renombrado
    assert.equal((await call(C.validateLicense, { serial_key: serial, hwid: HW('OTRO-NOMBRE', DEV_A), plugin_name: 'Omni Plugin' })).code, 200);

    // Otro equipo que nunca activó → definitivo: device_not_registered
    const other = await call(C.validateLicense, { serial_key: serial, hwid: HW('PC-AJENO', DEV_B), plugin_name: 'Omni Plugin' });
    assert.equal(other.code, 403); assert.equal(other.body.code, 'device_not_registered');

    // Sin plugin_name (cliente antiguo) sigue funcionando
    assert.equal((await call(C.validateLicense, { serial_key: serial, hwid })).code, 200);
});

test('validar: not_found, revoked, expired, wrong_product, datos faltantes', async () => {
    const hwid = HW('PC', DEV_A);
    const nf = await call(C.validateLicense, { serial_key: 'OMNI-FULL-11111111-22222222', hwid, plugin_name: 'Omni Plugin' });
    assert.equal(nf.code, 404); assert.equal(nf.body.code, 'not_found');

    const serial = await newKey('Omni Plugin');
    await call(C.activateSerial, { serial_key: serial, hwid, plugin_name: 'Omni Plugin' });
    const lic = fake.db.plugin_licenses.find((l) => l.serial_key === serial);

    const wrong = await call(C.validateLicense, { serial_key: serial, hwid, plugin_name: 'Easy Pitch' });
    assert.equal(wrong.code, 403); assert.equal(wrong.body.code, 'wrong_product');

    lic.expires_at = new Date(Date.now() - 86400000).toISOString();
    const exp = await call(C.validateLicense, { serial_key: serial, hwid, plugin_name: 'Omni Plugin' });
    assert.equal(exp.code, 403); assert.equal(exp.body.code, 'expired');
    lic.expires_at = null;

    lic.status = 'suspended';
    const rev = await call(C.validateLicense, { serial_key: serial, hwid, plugin_name: 'Omni Plugin' });
    assert.equal(rev.code, 403); assert.equal(rev.body.code, 'revoked');

    assert.equal((await call(C.validateLicense, { serial_key: serial })).code, 400);
});

test('validar NO registra dispositivos ni arranca contadores (solo audita)', async () => {
    const serial = await newKey('Omni Plugin', { license_type: 'trial' });
    const before = fake.db.plugin_activations.length;
    const r = await call(C.validateLicense, { serial_key: serial, hwid: HW('PC', DEV_A), plugin_name: 'Omni Plugin' });
    assert.equal(r.code, 403); assert.equal(r.body.code, 'device_not_registered');
    assert.equal(fake.db.plugin_activations.length, before);
    assert.equal(fake.db.plugin_licenses.find((l) => l.serial_key === serial).expires_at, null);
});

// ── Pruebas gratuitas ─────────────────────────────────────────────────────────────────────────────────────────────
test('trial: una por equipo y por plugin, para siempre; renombrar el PC no la resetea', async () => {
    const t1 = await call(C.requestTrial, { hwid: HW('PC-1', DEV_A), plugin_name: 'Omni Plugin' });
    assert.equal(t1.code, 200); assert.match(t1.body.serial_key, /^OMNI-TRIAL-/);

    // Mismo equipo (otro nombre): devuelve LA MISMA prueba, no una nueva
    const t2 = await call(C.requestTrial, { hwid: HW('PC-RENOMBRADO', DEV_A), plugin_name: 'Omni Plugin' });
    assert.equal(t2.body.serial_key, t1.body.serial_key);

    // Otro plugin en el mismo equipo: prueba independiente
    const tp = await call(C.requestTrial, { hwid: HW('PC-1', DEV_A), plugin_name: 'Easy Pitch' });
    assert.match(tp.body.serial_key, /^PITCH-TRIAL-/);

    // Expirada: no hay segunda oportunidad
    fake.db.plugin_licenses.find((l) => l.serial_key === t1.body.serial_key).expires_at = new Date(Date.now() - 1000).toISOString();
    const t3 = await call(C.requestTrial, { hwid: HW('PC-OTRO-NOMBRE', DEV_A), plugin_name: 'Omni Plugin' });
    assert.equal(t3.code, 403); assert.equal(t3.body.trial_expired, true);
});

test('trial por clave: arranca al activar (3 días; Inka 7) y un equipo con prueba previa no usa otra clave', async () => {
    const k1 = await newKey('Omni Plugin', { license_type: 'trial' });
    const a1 = await call(C.activateSerial, { serial_key: k1, hwid: HW('PC', DEV_C), plugin_name: 'Omni Plugin' });
    assert.equal(a1.code, 200);
    const days = Math.round((new Date(a1.body.expires_at) - Date.now()) / 86400000);
    assert.equal(days, 3);

    const k2 = await newKey('Omni Plugin', { license_type: 'trial' });
    const a2 = await call(C.activateSerial, { serial_key: k2, hwid: HW('PC-NUEVO-NOMBRE', DEV_C), plugin_name: 'Omni Plugin' });
    assert.equal(a2.code, 403); assert.equal(a2.body.code, 'trial_used');

    const inka = await newKey('Inka Kola', { license_type: 'trial' });
    const ai = await call(C.activateSerial, { serial_key: inka, hwid: HW('PC', DEV_B), plugin_name: 'INKA KOLA' });
    assert.equal(Math.round((new Date(ai.body.expires_at) - Date.now()) / 86400000), 7);

    // Las pruebas exigen un HWID real
    const k3 = await newKey('Omni Plugin', { license_type: 'trial' });
    assert.equal((await call(C.activateSerial, { serial_key: k3, plugin_name: 'Omni Plugin' })).code, 400);
});

// ── Web: generar licencia tras comprar ────────────────────────────────────────────────────────────────────────────
test('generate-web de plugin sin producto configurado no emite licencias', async () => {
    const res = { code: 200, body: null, status(c) { this.code = c; return this; }, json(o) { this.body = o; return this; } };
    await C.generateWebLicense({ body: { plugin_name: 'Easy Level' }, user: { id: 'u1' } }, res);
    assert.equal(res.code, 403);
    assert.match(res.body.error, /no está disponible/i);
    const res2 = { code: 200, body: null, status(c) { this.code = c; return this; }, json(o) { this.body = o; return this; } };
    await C.generateWebLicense({ body: { plugin_name: 'Plugin Inventado' }, user: { id: 'u1' } }, res2);
    assert.equal(res2.code, 400);
});

// ── STAR CHAIN ────────────────────────────────────────────────────────────────────────────────────────────────────
test('STAR CHAIN: prefijo STAR, clave propia, firma v2 y exclusiva (no sirve en otros plugins)', async () => {
    const R = await import('../src/shared/config/pluginRegistry.js');
    assert.equal(R.prefixForName('STAR CHAIN'), 'STAR');
    assert.equal(R.prefixForName('StarChain'), 'STAR');
    assert.equal(R.findPluginBySerial('STAR-FULL-AB12CD34-EF56AB78').id, 'star-chain');
    assert.equal(R.extractSerial('STAR CHAIN: star-full-ab12cd34-ef56ab78 '), 'STAR-FULL-AB12CD34-EF56AB78');

    const serial = await newKey('STAR CHAIN');
    assert.match(serial, /^STAR-FULL-[A-F0-9]{8}-[A-F0-9]{8}$/);
    assert.equal(fake.db.plugin_licenses.find((l) => l.serial_key === serial).plugin_name, 'STAR CHAIN');

    const hwid = HW('PC-WILLIE', DEV_A), nonce = 'nonce-star';
    const ok = await call(C.activateSerial, { serial_key: serial, hwid, plugin_name: 'STAR CHAIN', nonce });
    assert.equal(ok.code, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.license_type, 'lifetime');
    assert.ok(verifyV2(ok, { serial, hwid, nonce }), 'la firma v2 debe verificar');
    assert.ok(!verifyV2(ok, { serial, hwid: HW('PC-WILLIE', DEV_B), nonce }));

    for (const other of ['Easy Pitch', 'Omni Plugin', 'GHOST', 'EASY MIX', 'OFFSZN Widget']) {
        const r = await call(C.activateSerial, { serial_key: serial, hwid, plugin_name: other });
        assert.equal(r.code, 403, `STAR CHAIN no debe activarse en ${other}`);
        assert.equal(r.body.code, 'wrong_product');
    }
    const pitch = await newKey('Easy Pitch');
    const back = await call(C.activateSerial, { serial_key: pitch, hwid, plugin_name: 'STAR CHAIN' });
    assert.equal(back.code, 403); assert.equal(back.body.code, 'wrong_product');
});

test('STAR CHAIN: límite de equipos, renombrar el PC no gasta cupo y la auditoría exige equipo registrado', async () => {
    const serial = await newKey('STAR CHAIN', { max_devices: 2 });
    const act = (name, id) => call(C.activateSerial, { serial_key: serial, hwid: HW(name, id), plugin_name: 'STAR CHAIN', nonce: 'n' });
    assert.equal((await act('PC-1', DEV_A)).code, 200);
    assert.equal((await act('PC-RENOMBRADO', DEV_A)).code, 200, 'mismo equipo con otro nombre: no es un equipo nuevo');
    assert.equal((await act('PC-2', DEV_B)).code, 200);
    const third = await act('PC-3', DEV_C);
    assert.equal(third.code, 403); assert.equal(third.body.code, 'device_limit');
    const audit = (id) => call(C.validateLicense, { serial_key: serial, hwid: HW('X', id), plugin_name: 'STAR CHAIN', nonce: 'a' });
    assert.equal((await audit(DEV_B)).code, 200);
    const stranger = await audit(DEV_C);
    assert.equal(stranger.code, 403); assert.equal(stranger.body.code, 'device_not_registered');
});

test('STAR CHAIN: sin HWID no se activa (antes todas las PCs sin hwid compartían un solo cupo); Easy Mix antiguo sí puede', async () => {
    const star = await newKey('STAR CHAIN', { max_devices: 1 });
    const r = await call(C.activateSerial, { serial_key: star, plugin_name: 'STAR CHAIN', nonce: 'x' });
    assert.equal(r.code, 400); assert.equal(r.body.code, 'bad_request');
    assert.equal(fake.db.plugin_activations.filter((a) => a.hwid === 'device-no-hwid').length, 0);
    const pitch = await newKey('Easy Pitch');
    assert.equal((await call(C.activateSerial, { serial_key: pitch, plugin_name: 'Easy Pitch' })).code, 400);
    const mix = await newKey('Easy Mix');
    assert.equal((await call(C.activateSerial, { serial_key: mix, plugin_name: 'Easy Mix' })).code, 200, 'cliente antiguo de Easy Mix sigue funcionando');
});

test('STAR CHAIN: la prueba NO se pide desde el plugin: solo con una clave TRIAL (3 días desde que se activa, 1 equipo)', async () => {
    const r = await call(C.requestTrial, { hwid: HW('PC-A', DEV_C), device_name: 'PC-A', plugin_name: 'STAR CHAIN' });
    assert.equal(r.code, 403); assert.equal(r.body.trial_key_required, true);
    const key = await newKey('STAR CHAIN', { license_type: 'trial' });
    assert.match(key, /^STAR-TRIAL-[A-F0-9]{8}-[A-F0-9]{8}$/);
    const a = await call(C.activateSerial, { serial_key: key, hwid: HW('PC-A', DEV_C), plugin_name: 'STAR CHAIN', nonce: 'n1' });
    assert.equal(a.code, 200, JSON.stringify(a.body)); assert.equal(a.body.license_type, 'trial');
    const days = (new Date(a.body.expires_at) - Date.now()) / 86400000;
    assert.ok(days > 2.9 && days < 3.1, 'prueba de 3 días');
    const other = await call(C.activateSerial, { serial_key: key, hwid: HW('PC-B', DEV_B), plugin_name: 'STAR CHAIN', nonce: 'n2' });
    assert.notEqual(other.code, 200, 'la clave TRIAL es de un solo equipo');
    // Una prueba de STAR CHAIN no sirve en otro plugin
    const wrong = await call(C.activateSerial, { serial_key: key, hwid: HW('PC-A', DEV_C), plugin_name: 'Easy Pitch' });
    assert.equal(wrong.code, 403); assert.equal(wrong.body.code, 'wrong_product');
});

// ── PRESET RACK (antes «OFFSZN Rack») ─────────────────────────────────────────────────────────────────────────────
test('PRESET RACK: prefijo RACK, nombres exactos y palabras clave que NO se confunden con «Track» ni «Drum Rack»', async () => {
    const R = await import('../src/shared/config/pluginRegistry.js');
    assert.equal(R.prefixForName('PRESET RACK'), 'RACK');
    assert.equal(R.findPluginByName('PRESET RACK').id, 'offszn-rack');
    assert.equal(R.findPluginByName('Preset Rack (Windows)').id, 'offszn-rack');
    assert.equal(R.findPluginByName('OFFSZN Rack').id, 'offszn-rack');
    assert.equal(R.findPluginBySerial('RACK-FULL-AB12CD34-EF56AB78').id, 'offszn-rack');
    assert.equal(R.extractSerial('Tu clave: rack-trial-ab12cd34-ef56ab78'), 'RACK-TRIAL-AB12CD34-EF56AB78');
    // productos de la tienda que contienen «rack» NO emiten licencia de PRESET RACK
    assert.notEqual(R.findPluginByName('Drum Track Pack')?.id, 'offszn-rack');
    assert.notEqual(R.findPluginByName('Drum Rack Kit')?.id, 'offszn-rack');
    assert.equal(R.isProductOfPlugin('offszn-rack', { id: 899, name: 'Easy Mix' }), false);
    assert.equal(R.isProductOfPlugin('offszn-rack', { name: 'Preset Rack' }), true);
    // exclusiva: una clave RACK no sirve en otro plugin y al revés
    assert.equal(R.checkProductMatch({ serial: 'RACK-FULL-AB12CD34-EF56AB78', requestedPluginName: 'Easy Pitch' }).ok, false);
    assert.equal(R.checkProductMatch({ serial: 'PITCH-FULL-AB12CD34-EF56AB78', requestedPluginName: 'PRESET RACK' }).ok, false);
    assert.equal(R.checkProductMatch({ serial: 'RACK-FULL-AB12CD34-EF56AB78', requestedPluginName: 'PRESET RACK' }).ok, true);
});

test('PRESET RACK: la prueba NO se pide desde el plugin; una clave RACK-TRIAL da 3 días en 1 equipo y una FULL activa con firma', async () => {
    const r = await call(C.requestTrial, { hwid: HW('PC-A', DEV_C), device_name: 'PC-A', plugin_name: 'PRESET RACK' });
    assert.equal(r.code, 403); assert.equal(r.body.trial_key_required, true);
    const key = await newKey('PRESET RACK', { license_type: 'trial' });
    assert.match(key, /^RACK-TRIAL-[A-F0-9]{8}-[A-F0-9]{8}$/);
    const a = await call(C.activateSerial, { serial_key: key, hwid: HW('PC-A', DEV_C), plugin_name: 'PRESET RACK', nonce: 'n1' });
    assert.equal(a.code, 200, JSON.stringify(a.body)); assert.equal(a.body.license_type, 'trial');
    const days = (new Date(a.body.expires_at) - Date.now()) / 86400000;
    assert.ok(days > 2.9 && days < 3.1, 'prueba de 3 días');
    const other = await call(C.activateSerial, { serial_key: key, hwid: HW('PC-B', DEV_B), plugin_name: 'PRESET RACK', nonce: 'n2' });
    assert.notEqual(other.code, 200, 'la clave TRIAL es de un solo equipo');
    const wrong = await call(C.activateSerial, { serial_key: key, hwid: HW('PC-A', DEV_C), plugin_name: 'STAR CHAIN' });
    assert.equal(wrong.code, 403); assert.equal(wrong.body.code, 'wrong_product');
});

// ── SYNORA (plugin VST3 de instrumento: imagen/audio a MIDI y melodias; se vende aparte de Orb) ──
test('SYNORA: prefijo SYNORA, clave propia, firma v2, prueba de 3 dias y exclusiva (no sirve en Orb ni en otros)', async () => {
    const R = await import('../src/shared/config/pluginRegistry.js');
    assert.equal(R.prefixForName('SYNORA'), 'SYNORA');
    assert.equal(R.findPluginBySerial('SYNORA-FULL-AB12CD34-EF56AB78').id, 'synora');
    assert.equal(R.findPluginByName('Synora Plugin').id, 'synora');
    assert.equal(R.findPluginByName('Orb').id, 'orb', 'Orb no se confunde con SYNORA');
    assert.equal(R.extractSerial('SYNORA: synora-full-ab12cd34-ef56ab78 '), 'SYNORA-FULL-AB12CD34-EF56AB78');
    assert.equal(R.PLUGINS.find((p) => p.id === 'synora').trialDays, 3);

    const serial = await newKey('SYNORA');
    assert.match(serial, /^SYNORA-FULL-[A-F0-9]{8}-[A-F0-9]{8}$/);
    assert.equal(fake.db.plugin_licenses.find((l) => l.serial_key === serial).plugin_name, 'SYNORA');

    const hwid = HW('PC-WILLIE', DEV_A), nonce = 'nonce-synora';
    const ok = await call(C.activateSerial, { serial_key: serial, hwid, plugin_name: 'SYNORA', nonce });
    assert.equal(ok.code, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.license_type, 'lifetime');
    assert.ok(verifyV2(ok, { serial, hwid, nonce }), 'la firma v2 debe verificar');

    for (const other of ['Orb', 'Easy Pitch', 'Omni Plugin', 'GHOST', 'STAR CHAIN']) {
        const r = await call(C.activateSerial, { serial_key: serial, hwid, plugin_name: other });
        assert.equal(r.code, 403, `SYNORA no debe activarse en ${other}`);
        assert.equal(r.body.code, 'wrong_product');
    }
    for (const name of ['Orb']) {
        const otherKey = await newKey(name);
        const back = await call(C.activateSerial, { serial_key: otherKey, hwid, plugin_name: 'SYNORA' });
        assert.equal(back.code, 403, `la clave de ${name} no debe activar SYNORA`); assert.equal(back.body.code, 'wrong_product');
    }
});

// ── CLYRA (plugin VST3 de efecto que se vende aparte de Orb) ───────────────────
test('CLYRA: prefijo CLYRA, clave propia, firma v2 y exclusiva (no sirve en Orb ni en otros plugins)', async () => {
    const R = await import('../src/shared/config/pluginRegistry.js');
    assert.equal(R.prefixForName('CLYRA'), 'CLYRA');
    assert.equal(R.findPluginBySerial('CLYRA-FULL-AB12CD34-EF56AB78').id, 'clyra');
    assert.equal(R.findPluginByName('Orb').id, 'orb', 'Orb no se confunde con CLYRA');
    assert.equal(R.extractSerial('CLYRA: clyra-full-ab12cd34-ef56ab78 '), 'CLYRA-FULL-AB12CD34-EF56AB78');

    const serial = await newKey('CLYRA');
    assert.match(serial, /^CLYRA-FULL-[A-F0-9]{8}-[A-F0-9]{8}$/);
    assert.equal(fake.db.plugin_licenses.find((l) => l.serial_key === serial).plugin_name, 'CLYRA');

    const hwid = HW('PC-WILLIE', DEV_A), nonce = 'nonce-clyra';
    const ok = await call(C.activateSerial, { serial_key: serial, hwid, plugin_name: 'CLYRA', nonce });
    assert.equal(ok.code, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.license_type, 'lifetime');
    assert.ok(verifyV2(ok, { serial, hwid, nonce }), 'la firma v2 debe verificar');

    for (const other of ['Orb', 'Easy Pitch', 'Omni Plugin', 'GHOST', 'STAR CHAIN']) {
        const r = await call(C.activateSerial, { serial_key: serial, hwid, plugin_name: other });
        assert.equal(r.code, 403, `CLYRA no debe activarse en ${other}`);
        assert.equal(r.body.code, 'wrong_product');
    }
    const orbKey = await newKey('Orb');
    const back = await call(C.activateSerial, { serial_key: orbKey, hwid, plugin_name: 'CLYRA' });
    assert.equal(back.code, 403); assert.equal(back.body.code, 'wrong_product');
});
