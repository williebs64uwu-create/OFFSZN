// ─── STAR CHAIN · IA PRO (26-nov) ───────────────────────────────────────────────────────────────────────────────
// STAR entiende lo común con sus reglas y una IA local chica. Con IA PRO, lo que no es una orden clara (frases largas, con
// «no», con pregunta, varias cosas a la vez, controles por nombre…) lo piensa Claude en la nube con todo el contexto de la cadena.
//   1. valida la licencia de STAR CHAIN y el equipo (igual que /api/plugin/validate),
//   2. mira si esa licencia tiene IA PRO (tabla star_ai_credits) y cuánto gastó este mes (star_ai_usage),
//   3. llama a Claude con la clave de OFFSZN (nunca sale del servidor) y anota el costo REAL según los tokens.
// Tope por licencia y mes en dólares de consumo: monthly_usd + extra_usd. Al llegar al tope pasa al modelo barato; al 150 % se corta.
// Variables de entorno: ANTHROPIC_API_KEY (obligatoria) · STAR_AI_MODEL (def. claude-sonnet-5-5) · STAR_AI_CHEAP_MODEL (def. claude-haiku-5-5)
import rateLimit from 'express-rate-limit';
// El SDK se carga solo cuando alguien usa la IA PRO: si no está instalado (Vercel instala el package.json de la raíz),
// el resto del servidor sigue funcionando y este endpoint responde "no está encendida".
let AnthropicSdk = null;
const loadAnthropic = async () => {
    if (!AnthropicSdk) AnthropicSdk = (await import('@anthropic-ai/sdk')).default;
    return AnthropicSdk;
};
import { supabase } from '../../database/connection.js';
import { extractSerial, findPluginBySerial } from '../../../shared/config/pluginRegistry.js';

// Precios por millón de tokens (USD): entrada, salida, lectura de caché, escritura de caché (1.25 × entrada)
const PRICES = {
    'claude-sonnet-5-5': { in: 2.0, out: 10.0, cacheRead: 0.10, cacheWrite: 2.5 },
    'claude-haiku-5-5':  { in: 0.10, out: 0.50, cacheRead: 0.01, cacheWrite: 0.125 },
    'claude-opus-5-5':   { in: 4.0, out: 20.0, cacheRead: 0.20, cacheWrite: 5.0 },
};
const MAIN_MODEL = () => process.env.STAR_AI_MODEL || 'claude-sonnet-5-5';
const CHEAP_MODEL = () => process.env.STAR_AI_CHEAP_MODEL || 'claude-haiku-5-5';
const MAX_SYSTEM = 40000, MAX_USER = 12000;

// Lo fijo del servidor (va antes del prompt que manda STAR): STAR solo hace mezcla de voz
const SERVER_RULES = 'Eres el cerebro de STAR CHAIN, un asistente de mezcla de VOZ dentro del DAW del usuario. '
    + 'Solo ayudas con su voz, su cadena de plugins y su mezcla. Si piden otra cosa, dilo en una línea y vuelve a la voz. '
    + 'Nunca digas «FL»: di «tu DAW». Di «S», nunca «eses». Responde en el mismo idioma del usuario, corto y claro.';

export const starAiLimiter = rateLimit({
    windowMs: 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false,
    message: { ok: false, code: 'rate_limited', error: 'Demasiados pedidos seguidos. Espera un momento.' },
});

const deviceIdOf = (hwid) => { const s = String(hwid || ''); const i = s.lastIndexOf('_'); return (i >= 0 ? s.slice(i + 1) : s).trim(); };
function sameDevice(stored, hwid) {
    if (!stored || !hwid) return false;
    if (stored === hwid) return true;
    const a = deviceIdOf(stored), b = deviceIdOf(hwid);
    return a.length >= 8 && a === b;
}
const monthPeriod = (d = new Date()) => d.toISOString().slice(0, 7);

export function costOf(model, usage) {
    const p = PRICES[model] || PRICES['claude-sonnet-5-5'];
    const u = usage || {};
    return ((u.input_tokens || 0) * p.in + (u.output_tokens || 0) * p.out
        + (u.cache_read_input_tokens || 0) * p.cacheRead + (u.cache_creation_input_tokens || 0) * p.cacheWrite) / 1e6;
}

// Licencia de STAR CHAIN válida para este equipo, con IA PRO → { license, credits, used, period } · o { status, body }
async function resolveStarPro(body) {
    const rawSerial = String(body?.serial_key || '').trim();
    const hwid = String(body?.hwid || '');
    if (!rawSerial || !hwid) return { status: 400, body: { ok: false, code: 'bad_request', error: 'Faltan datos.' } };
    const serial_key = extractSerial(rawSerial);
    if (findPluginBySerial(serial_key)?.id !== 'star-chain') return { status: 403, body: { ok: false, code: 'wrong_product', error: 'Esta clave no es de STAR CHAIN.' } };
    const { data: license } = await supabase.from('plugin_licenses').select('*').eq('serial_key', serial_key).maybeSingle();
    if (!license) return { status: 404, body: { ok: false, code: 'not_found', error: 'Licencia no encontrada.' } };
    if (['suspended', 'revoked', 'banned'].includes(license.status)) return { status: 403, body: { ok: false, code: 'revoked', error: 'Licencia suspendida o revocada.' } };
    if (license.expires_at && new Date(license.expires_at) < new Date()) return { status: 403, body: { ok: false, code: 'expired', error: 'Licencia expirada.' } };
    const { data: activations } = await supabase.from('plugin_activations').select('hwid').eq('license_id', license.id);
    if (!(activations || []).some((a) => sameDevice(a.hwid, hwid))) return { status: 403, body: { ok: false, code: 'device_not_registered', error: 'Este equipo no está registrado para esta licencia.' } };
    const { data: credits } = await supabase.from('star_ai_credits').select('*').eq('license_id', license.id).maybeSingle();
    if (!credits || !credits.active) return { status: 402, body: { ok: false, code: 'no_pro', error: 'Tu licencia no tiene IA PRO. Sin ella STAR usa sus reglas y la IA de tu PC.' } };
    const period = monthPeriod();
    const { data: usage } = await supabase.from('star_ai_usage').select('usd, requests').eq('license_id', license.id).eq('month', period).maybeSingle();
    return { license, credits, period, used: Number(usage?.usd || 0), requests: Number(usage?.requests || 0) };
}

const statusBody = (acc) => {
    const limit = Number(acc.credits.monthly_usd || 0) + Number(acc.credits.extra_usd || 0);
    return { plan: acc.credits.plan, limit_usd: limit, used_usd: Math.round(acc.used * 10000) / 10000, left_pct: limit > 0 ? Math.max(0, Math.round((1 - acc.used / limit) * 100)) : 0, period: acc.period };
};

// POST /api/plugin/star/ai/status  { serial_key, hwid }
export const starAiStatus = async (req, res) => {
    try {
        const acc = await resolveStarPro(req.body);
        if (acc.status) return res.status(acc.status === 402 ? 200 : acc.status).json(acc.status === 402 ? { ok: true, plan: 'none' } : acc.body);
        return res.json({ ok: true, ...statusBody(acc) });
    } catch (e) {
        console.error('[StarAI status]', e?.message || e);
        return res.status(500).json({ ok: false, code: 'server_error', error: 'Error interno.' });
    }
};

// POST /api/plugin/star/ai  { serial_key, hwid, system, user }  →  { ok, text, model, ...estado }
export const starAiAsk = async (req, res) => {
    let Anthropic = null;
    try {
        const apiKey = process.env.ANTHROPIC_API_KEY;
        if (!apiKey) return res.status(503).json({ ok: false, code: 'not_configured', error: 'La IA PRO aún no está encendida en el servidor.' });
        const acc = await resolveStarPro(req.body);
        if (acc.status) return res.status(acc.status).json(acc.body);
        const limit = Number(acc.credits.monthly_usd || 0) + Number(acc.credits.extra_usd || 0);
        if (acc.used >= limit * 1.5) return res.status(402).json({ ok: false, code: 'credits_out', error: 'Se acabaron tus créditos de IA PRO de este mes. Sigo con mis reglas y la IA de tu PC.', ...statusBody(acc) });
        const model = acc.used >= limit ? CHEAP_MODEL() : MAIN_MODEL();

        const system = String(req.body?.system || '').slice(0, MAX_SYSTEM);
        const user = String(req.body?.user || '').slice(0, MAX_USER);
        if (!user.trim()) return res.status(400).json({ ok: false, code: 'bad_request', error: 'Falta el pedido.' });

        try { Anthropic = await loadAnthropic(); }
        catch { return res.status(503).json({ ok: false, code: 'not_configured', error: 'La IA PRO aún no está encendida en el servidor.' }); }
        const client = new Anthropic({ apiKey });
        const params = {
            model,
            max_tokens: 1500,
            system: [
                { type: 'text', text: SERVER_RULES },
                { type: 'text', text: system || 'Responde con JSON {"say": "...", "actions": []}.', cache_control: { type: 'ephemeral' } },   // el prompt de STAR casi no cambia: se cachea
            ],
            output_config: { effort: 'low' },
            messages: [{ role: 'user', content: user }],
        };
        // Sonnet / Opus: si un filtro rechaza el pedido, el servidor de Anthropic lo reintenta solo en otro modelo
        const useFallback = model !== CHEAP_MODEL();
        const response = useFallback
            ? await client.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
            : await client.messages.create(params);

        const usd = costOf(response.model || model, response.usage);
        await supabase.rpc('star_ai_add_usage', { p_license: acc.license.id, p_month: acc.period, p_usd: usd, p_in: response.usage?.input_tokens || 0, p_out: response.usage?.output_tokens || 0 });
        acc.used += usd;
        if (response.stop_reason === 'refusal') return res.json({ ok: false, code: 'refusal', error: 'No pude responder eso. Dímelo de otra forma.', ...statusBody(acc) });
        const text = (response.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
        return res.json({ ok: true, text, model: response.model || model, cost_usd: Math.round(usd * 1e6) / 1e6, ...statusBody(acc) });
    } catch (e) {
        if (Anthropic && e instanceof Anthropic.RateLimitError) return res.status(429).json({ ok: false, code: 'busy', error: 'La IA está ocupada. Prueba en unos segundos.' });
        if (Anthropic && e instanceof Anthropic.APIError) { console.error('[StarAI]', e.status, e.message); return res.status(502).json({ ok: false, code: 'provider_error', error: 'La IA no respondió. Sigo con mis reglas.' }); }
        console.error('[StarAI]', e?.message || e);
        return res.status(500).json({ ok: false, code: 'server_error', error: 'Error interno.' });
    }
};
