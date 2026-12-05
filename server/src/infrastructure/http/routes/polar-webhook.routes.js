// Webhook de Polar: cuando un pago con tarjeta se confirma (order.paid) entrega la licencia de STAR CHAIN.
// Variables de entorno (Vercel): POLAR_WEBHOOK_SECRET (el "whsec_..." del endpoint; nunca en el repo).
// Endpoint en Polar: POST https://offszn.lat/api/polar/webhook  ·  evento: order.paid
// Debe montarse ANTES de express.json(): la firma se calcula sobre el cuerpo crudo.
import { verifyPolarSignature } from '../../../shared/utils/polarWebhook.js';
import { polarProductById } from '../../../shared/store/polarCatalog.js';
import { STAR_WIN_URL, STAR_MAC_URL, STAR_HELP_WA } from '../../../shared/config/starDelivery.js';

const ADMIN_EMAIL = 'willie2008garay@gmail.com';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function realDeps() {
    const [{ supabase }, { generatePluginLicense }, { sendOffsznEmail }] = await Promise.all([
        import('../../database/connection.js'),
        import('../controllers/PluginLicensingController.js'),
        import('../../../shared/utils/mailer.js')
    ]);
    return { supabase, generatePluginLicense, sendOffsznEmail };
}

export function buyerEmailHtml({ pluginName, serialKey, downloads = { win: STAR_WIN_URL, mac: STAR_MAC_URL }, helpUrl = STAR_HELP_WA }) {
    return `
    <div style="font-family: Arial, sans-serif; font-size: 15px; line-height: 1.6; color: #333; max-width: 560px;">
        <p>¡Gracias por tu compra! 🎉</p>
        <p>Estos son los datos para activar <strong>${esc(pluginName)}</strong> en tu DAW:</p>
        <p>1- SERIAL KEY: <strong style="font-family: monospace; font-size: 16px;">${esc(serialKey)}</strong></p>
        <p>2- TIPO DE LICENCIA: <strong>FULL (2 computadoras)</strong></p>
        <p style="margin: 22px 0 8px;"><strong>Descarga el instalador:</strong></p>
        <p>
            <a href="${esc(downloads.win)}" style="display:inline-block;background:#111;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;margin-right:8px;">Windows</a>
            <a href="${esc(downloads.mac)}" style="display:inline-block;background:#111;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;">macOS</a>
        </p>
        <p>¿Algo no abre? <a href="${esc(helpUrl)}">Escríbele a Willie por WhatsApp</a>.</p>
        <p>- Soporte de OFFSZN</p>
    </div>`;
}

/**
 * Procesa un order.paid ya verificado. Devuelve { status, body } para responder a Polar.
 * 2xx = no reintentar (listo o ignorado). 5xx = Polar reintentará (solo si NO se entregó nada).
 */
export async function processOrderPaid(order, deps) {
    const item = polarProductById(order?.product_id);
    if (!item?.plugin) return { status: 202, body: { ignored: 'producto sin entrega automática' } };
    const email = String(order?.customer?.email || '').trim().toLowerCase();
    if (!email) {
        console.error('[PolarWebhook] order.paid sin correo del cliente, orden', order?.id);
        return { status: 202, body: { ignored: 'sin correo' } };
    }
    const { supabase, generatePluginLicense, sendOffsznEmail } = deps;
    const transactionId = `POLAR-${order.id}`;

    // Idempotencia: Polar puede reenviar el mismo pago; si la orden ya está registrada, no se entrega dos veces.
    const { data: existing, error: lookupErr } = await supabase.from('orders').select('id').eq('transaction_id', transactionId).maybeSingle();
    if (lookupErr) {
        console.error('[PolarWebhook] no se pudo revisar duplicados:', lookupErr.message);
        return { status: 500, body: { error: 'reintentar' } };
    }
    if (existing) return { status: 200, body: { duplicate: true } };

    // 1) Licencia (sin correo propio: mandamos uno solo, con serial + instaladores).
    let serialKey;
    try {
        const lic = await generatePluginLicense({ licenseType: 'lifetime', userEmail: null, userId: null, pluginName: item.plugin });
        serialKey = lic?.serialKey;
    } catch (e) {
        console.error('[PolarWebhook] error creando la licencia:', e.message);
        return { status: 500, body: { error: 'reintentar' } }; // nada entregado → Polar reintenta
    }
    if (!serialKey) return { status: 500, body: { error: 'reintentar' } };

    // 2) Orden (de aquí en adelante la licencia ya existe: NO devolver 5xx para no duplicarla).
    try {
        const { data: row, error } = await supabase.from('orders').insert({
            user_id: null, total_price: item.priceUsd, amount: item.priceUsd, status: 'completed',
            guest_email: email, product_id: item.shopProductId ?? null, transaction_id: transactionId
        }).select('id').single();
        if (error) throw error;
        if (row?.id && item.shopProductId) {
            await supabase.from('order_items').insert({ order_id: row.id, product_id: item.shopProductId, price_at_purchase: item.priceUsd, quantity: 1, license_name: 'lifetime' });
        }
    } catch (e) {
        console.error(`[PolarWebhook] licencia ${serialKey} entregada pero NO se pudo guardar la orden ${transactionId}:`, e.message);
    }

    // 3) Correo al comprador y aviso a Willie (si falla el correo, queda en el log con el serial).
    try {
        await sendOffsznEmail({ to: email, subject: `Tus datos de activación - ${item.plugin}`, html: buyerEmailHtml({ pluginName: item.plugin, serialKey, ...(item.downloads ? { downloads: item.downloads } : {}), ...(item.helpUrl ? { helpUrl: item.helpUrl } : {}) }), fromName: 'Soporte OFFSZN', type: 'transactional' });
    } catch (e) {
        console.error(`[PolarWebhook] no se pudo enviar el correo a ${email} (serial ${serialKey}):`, e.message);
    }
    try {
        const paid = typeof order.total_amount === 'number' ? `${(order.total_amount / 100).toFixed(2)} ${String(order.currency || '').toUpperCase()}` : '';
        await sendOffsznEmail({
            to: ADMIN_EMAIL, fromName: 'OFFSZN Ventas', subject: `💳 [POLAR · TARJETA] ${item.plugin} — ${paid}`,
            html: `<p>Cobro con tarjeta (Polar): <b>${esc(email)}</b> compró <b>${esc(item.plugin)}</b> por <b>${esc(paid)}</b>.</p><p>Serial: <code>${esc(serialKey)}</code><br>Orden Polar: <code>${esc(order.id)}</code></p>`
        });
    } catch (e) {
        console.warn('[PolarWebhook] aviso a Willie no enviado:', e.message);
    }
    return { status: 200, body: { delivered: true } };
}

export async function polarWebhookHandler(req, res) {
    const rawBody = req.body; // Buffer (express.raw)
    const check = verifyPolarSignature({ rawBody, headers: req.headers, secret: process.env.POLAR_WEBHOOK_SECRET });
    if (!check.ok) {
        console.warn('[PolarWebhook] rechazado:', check.reason);
        return res.status(403).json({ error: 'firma no válida' });
    }
    let event;
    try { event = JSON.parse(Buffer.from(rawBody).toString('utf8')); } catch { return res.status(400).json({ error: 'cuerpo inválido' }); }
    if (event?.type !== 'order.paid') return res.status(202).json({ ignored: event?.type || 'desconocido' });
    try {
        const out = await processOrderPaid(event.data, await realDeps());
        return res.status(out.status).json(out.body);
    } catch (e) {
        console.error('[PolarWebhook] error inesperado:', e);
        return res.status(500).json({ error: 'reintentar' });
    }
}
