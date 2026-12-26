// Regalo de Navidad con el código real; se simulan solo la base y el correo.
//   node --test --test-force-exit --experimental-test-module-mocks tests/gift.test.mjs
import test, { mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
process.env.OFFSZN_VARIABLE_PANEL = 'clave-de-prueba-larga-123';
let db, seq, failLicense, failMail; const mails = [];
const from = (t) => {
    const rows = (db[t] ||= []); const f = []; let op = 'select', payload, one = false, head = false;
    const q = new Proxy({}, { get(_, k) {
        if (k === 'then') {
            let data, error = null;
            if (op === 'insert') {
                if (t === 'gift_claims' && rows.some((r) => r.email_norm === payload.email_norm && r.campaign === payload.campaign)) error = { code: '23505' };
                else if (t === 'plugin_licenses' && failLicense) error = { message: 'base caída' };
                else { data = [{ id: seq++, sent_count: 0, ...payload }]; rows.push(...data); }
            } else {
                data = rows.filter((r) => f.every((fn) => fn(r)));
                if (op === 'update') data.forEach((r) => Object.assign(r, payload));
                if (op === 'delete') db[t] = rows.filter((r) => !data.includes(r));
            }
            const out = head ? { count: data.length, error } : { data: one ? data?.[0] ?? null : data, error };
            return (res, rej) => Promise.resolve(out).then(res, rej);
        }
        return (a, b) => {
            if (['insert', 'update', 'delete'].includes(k)) { op = k; payload = a; }
            else if (k === 'select' && b?.head) head = true;
            else if (k === 'eq') f.push((r) => String(r[a]) === String(b));
            else if (k === 'lte') f.push((r) => r[a] <= b);
            else if (k === 'single' || k === 'maybeSingle') one = true;
            return q;
        };
    } });
    return q;
};
mock.module('../src/infrastructure/database/connection.js', { namedExports: { supabase: { from } } });
mock.module('../src/shared/utils/mailer.js', { namedExports: { sendOffsznEmail: async (m) => { if (failMail) throw new Error('Brevo caído'); mails.push(m); } } });
const { claimGift, adminListGifts, normalizeGiftEmail, giftEmail, GIFT } = await import('../src/infrastructure/http/controllers/GiftController.js');
assert.equal(GIFT.max, 1000); // tope real de la campaña
GIFT.max = 3; // para probar el tope sin crear mil pedidos
const call = async (body, fn = claimGift, headers = {}) => { let code = 200, json; await fn({ body, headers }, { status(c) { code = c; return this; }, json(j) { json = j; return this; } }); return { code, json }; };
beforeEach(() => { db = {}; seq = 1; failLicense = failMail = false; mails.length = 0; });

test('crea UNA licencia PITCH de por vida y la manda por correo, sin mostrarla en la página', async () => {
    const r = await call({ email: 'Ana@Gmail.com', name: 'Ana <b>' });
    assert.equal(r.code, 200); assert.deepEqual(r.json, { ok: true });
    const [l] = db.plugin_licenses;
    assert.match(l.serial_key, /^PITCH-FULL-[0-9A-F]{8}-[0-9A-F]{8}$/);
    assert.deepEqual([l.license_type, l.status, l.max_devices, l.plugin_name, l.expires_at], ['lifetime', 'active', 2, 'Easy Pitch', null]);
    assert.equal(mails.length, 1); assert.equal(mails[0].to, 'ana@gmail.com');
    assert.ok(mails[0].html.includes(l.serial_key) && mails[0].html.includes(GIFT.win) && mails[0].html.includes(GIFT.mac));
    assert.ok(!JSON.stringify(r.json).includes('PITCH-')); assert.ok(!mails[0].html.includes('<b>,'));
});
test('mismo correo (con puntos o +algo): no crea otra; reenvía la misma pasados 2 minutos y con tope', async () => {
    await call({ email: 'ana.perez@gmail.com' }); await call({ email: 'anaperez+2@gmail.com' });
    assert.equal(db.plugin_licenses.length, 1); assert.equal(mails.length, 1);
    for (let i = 0; i < 8; i++) { db.gift_claims[0].last_sent_at = new Date(Date.now() - 300000).toISOString(); await call({ email: 'ana.perez@gmail.com' }); }
    assert.equal(db.plugin_licenses.length, 1); assert.equal(mails.length, 4);
    assert.equal(normalizeGiftEmail('a.b+x@googlemail.com'), 'ab@gmail.com'); assert.equal(normalizeGiftEmail('a.b@hotmail.com'), 'a.b@hotmail.com');
});
test('tope de licencias: al llegar al máximo avisa y no deja registros a medias', async () => {
    for (const n of [1, 2, 3]) assert.equal((await call({ email: `u${n}@gmail.com` })).code, 200);
    const r = await call({ email: 'u4@gmail.com' });
    assert.equal(r.code, 410); assert.equal(r.json.code, 'sold_out'); assert.equal(db.plugin_licenses.length, 3); assert.equal(db.gift_claims.length, 3);
});
test('si falla el correo se puede reintentar con la misma licencia; si falla la base no queda nada', async () => {
    failMail = true; assert.equal((await call({ email: 'leo@gmail.com' })).code, 502);
    failMail = false; assert.equal((await call({ email: 'leo@gmail.com' })).code, 200);
    assert.equal(db.plugin_licenses.length, 1); assert.equal(mails.length, 1); assert.ok(mails[0].html.includes(db.plugin_licenses[0].serial_key));
    failLicense = true; assert.equal((await call({ email: 'eva@gmail.com' })).code, 500); assert.equal(db.gift_claims.length, 1);
});
test('correo malo, bot y fecha pasada', async () => {
    assert.equal((await call({ email: 'no-es-correo' })).code, 400); assert.match((await call({ email: 'x@gmial.com' })).json.error, /gmail\.com/);
    assert.equal((await call({ email: 'b@gmail.com', website: 'x' })).code, 200); assert.equal((db.plugin_licenses || []).length, 0);
    const now = Date.now; Date.now = () => GIFT.endsAt + 1000; const r = await call({ email: 'tarde@gmail.com' }); Date.now = now;
    assert.equal(r.code, 410); assert.equal(r.json.code, 'ended');
    assert.equal(new Date(GIFT.endsAt - 5 * 3600e3).toISOString().slice(0, 16), '2026-12-31T23:59');
});
test('la lista de reclamos pide la clave del panel y el correo no trae claves de otros ni «FL»', async () => {
    assert.equal((await call({}, adminListGifts)).code, 403);
    const h = giftEmail({ name: 'Ana', serial: 'PITCH-FULL-AAAA1111-BBBB2222' }); assert.ok(!/\bFL\b/.test(h)); assert.ok(h.includes('tu DAW'));
});
