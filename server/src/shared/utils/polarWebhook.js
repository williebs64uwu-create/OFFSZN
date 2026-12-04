// Verificación de firma de los webhooks de Polar (Standard Webhooks). Sin dependencias.
// Firma = base64( HMAC-SHA256( `${webhook-id}.${webhook-timestamp}.${cuerpo crudo}` ) ), header "webhook-signature" = "v1,<firma> v1,<otra>".
// La clave depende de cuándo se creó el secreto del endpoint (ver doc de Polar):
//   - desde el 8-sep-2026: Standard Webhooks → base64 decodificado de lo que va después de "whsec_"
//   - antes:               HMAC original      → los bytes UTF-8 del texto completo "whsec_..."
// Como no sabemos cuál toca, se prueban las dos (igual que los SDK oficiales de Polar).
import crypto from 'node:crypto';

const TOLERANCE_SECONDS = 5 * 60;

export function candidateKeys(secret) {
    const s = String(secret || '');
    if (!s) return [];
    const keys = [Buffer.from(s, 'utf8')];
    const b64 = s.startsWith('whsec_') ? s.slice(6) : s;
    try {
        const decoded = Buffer.from(b64, 'base64');
        if (decoded.length) keys.unshift(decoded);
    } catch { /* secreto no es base64: queda solo la clave UTF-8 */ }
    return keys;
}

/** @returns {{ok: boolean, reason?: string}} */
export function verifyPolarSignature({ rawBody, headers, secret, now = Date.now() }) {
    const id = headers['webhook-id'];
    const ts = headers['webhook-timestamp'];
    const sigHeader = headers['webhook-signature'];
    if (!id || !ts || !sigHeader) return { ok: false, reason: 'faltan cabeceras' };
    if (!secret) return { ok: false, reason: 'sin secreto configurado' };
    const tsNum = Number(ts);
    if (!Number.isFinite(tsNum) || Math.abs(now / 1000 - tsNum) > TOLERANCE_SECONDS) return { ok: false, reason: 'timestamp fuera de rango' };
    const body = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody ?? ''), 'utf8');
    const signed = Buffer.concat([Buffer.from(`${id}.${ts}.`, 'utf8'), body]);
    const given = String(sigHeader).split(' ').map((p) => p.trim()).filter((p) => p.startsWith('v1,')).map((p) => p.slice(3));
    for (const key of candidateKeys(secret)) {
        const expected = crypto.createHmac('sha256', key).update(signed).digest();
        for (const g of given) {
            const gBuf = Buffer.from(g, 'base64');
            if (gBuf.length === expected.length && crypto.timingSafeEqual(gBuf, expected)) return { ok: true };
        }
    }
    return { ok: false, reason: 'firma inválida' };
}
