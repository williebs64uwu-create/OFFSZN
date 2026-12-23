/**
 * Promo2x1CheckoutController.js
 * =============================
 * ISOLATED checkout endpoint exclusively for the Promo 2x1 (Easy Mix + Easy Master).
 * 
 * GUARANTEES:
 * 1. Both Easy Mix and Easy Master lifetime licenses are ALWAYS generated automatically.
 * 2. Dedicated single-payee PayPal flow with no multi-merchant conflicts.
 * 3. One delivery email with both serial keys and all installer links (shared/config/promo2x1Delivery.js).
 * 4. El precio lo fija el servidor y la orden pagada tiene que ser del 2x1.
 * 5. Meta Pixel / CAPI purchase tracking deduplicated.
 */

import { recordPayPalCaptures } from '../../services/financeService.js';
import paypal from '@paypal/checkout-server-sdk';
import paypalClient from '../paypalClient.js';
import { supabase } from '../../database/connection.js';
import { generatePluginLicense } from './PluginLicensingController.js';
import { sendOffsznEmail } from '../../../shared/utils/mailer.js';
import MetaCapiService from '../../services/MetaCapiService.js';
import { PROMO_MIX, PROMO_MASTER, PROMO_PITCH, promoIsOver, promoPurchaseUnit, promoTotal, promoLabel, wantsPitch, orderHasPitch, isPromoOrder, promoOrderItems, issuePromoKeys, promoDeliveryEmail } from '../../../shared/config/promo2x1Delivery.js';

const MAIN_MERCHANT_ID = 'MXV5F6X8JXG4S';
const WILLIE_ADMIN_EMAIL = 'willie2008garay@gmail.com';

/**
 * POST /api/orders/promo-2x1/create
 * Creates a single-payee PayPal order for the 2x1 bundle.
 */
export const createPromo2x1Order = async (req, res) => {
    try {
        const userId = req.user?.userId;
        if (promoIsOver()) return res.status(410).json({ error: 'El 2x1 terminó el 31 de diciembre.' });
        const withPitch = wantsPitch(req.body);
        const validPrice = promoTotal(withPitch); // 17, o 22 con Easy Pitch: ningún otro precio existe

        const request = new paypal.orders.OrdersCreateRequest();
        request.prefer('return=representation');
        request.requestBody({
            intent: 'CAPTURE',
            purchase_units: [promoPurchaseUnit(MAIN_MERCHANT_ID, withPitch)],
            application_context: {
                brand_name: 'OFFSZN',
                shipping_preference: 'NO_SHIPPING',
                user_action: 'PAY_NOW'
            }
        });

        const order = await paypalClient.client().execute(request);
        console.log(`[Promo2x1Checkout] Order created: ${order.result.id} | Price: $${validPrice} | User: ${userId || 'guest'}`);

        // --- META CAPI: INITIATE CHECKOUT ---
        const clientIp = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket?.remoteAddress;
        const clientUserAgent = req.headers['user-agent'];
        const fbp = req.body.fbp || req.cookies?._fbp;
        const fbc = req.body.fbc || req.cookies?._fbc;
        const eventSourceUrl = req.headers.referer || req.headers.origin || 'https://offszn.lat/plugins/promo-2x1.html';

        MetaCapiService.sendEvent({
            eventName: 'InitiateCheckout',
            eventId: `initiate_checkout_${order.result.id}`,
            eventSourceUrl,
            userData: {
                clientIp,
                clientUserAgent,
                fbp,
                fbc,
                externalId: userId
            },
            customData: {
                currency: 'USD',
                value: validPrice,
                content_ids: ['promo_2x1', 'easy_mix', 'easy_master'],
                content_name: 'Promo 2x1 (Easy Mix + Easy Master)',
                content_type: 'product',
                num_items: 2
            }
        }).catch(e => console.error('[MetaCapi] Promo 2x1 InitiateCheckout error:', e));

        // Track A/B price event
        try {
            await supabase.from('ab_price_events').insert({
                plugin_name: 'Promo 2x1',
                assigned_price: validPrice,
                event_type: 'checkout_started',
                user_id: userId || null,
                metadata: { source: 'promo2x1_isolated_endpoint' }
            });
        } catch (e) { /* non-critical */ }

        return res.json({ id: order.result.id });
    } catch (err) {
        console.error('[Promo2x1Checkout] Create Order Error:', err);
        return res.status(500).json({ error: 'Error al crear orden de Promo 2x1' });
    }
};

/**
 * POST /api/orders/promo-2x1/capture
 * Captures payment, generates BOTH licenses (Easy Mix + Easy Master), logs order and sends confirmation email.
 */
export const capturePromo2x1Order = async (req, res) => {
    try {
        const userId = req.user?.userId;
        const orderID = req.body.orderID;

        if (!orderID) {
            return res.status(400).json({ error: 'Falta orderID' });
        }

        // 0. Antes de cobrar: la orden tiene que ser del 2x1 y por el precio completo. Si no lo es, no se cobra ni se entrega nada.
        const { result: pending } = await paypalClient.client().execute(new paypal.orders.OrdersGetRequest(orderID));
        if (!isPromoOrder(pending)) {
            console.error(`[Promo2x1Checkout] La orden ${orderID} no es del 2x1: no se cobra`);
            return res.status(400).json({ error: 'Esta orden no es del 2x1. Recarga la página e inténtalo de nuevo.' });
        }

        const withPitch = orderHasPitch(pending); // lo dice la orden pagada, no el navegador
        const validPrice = promoTotal(withPitch);

        // 1. Capture PayPal Payment
        const request = new paypal.orders.OrdersCaptureRequest(orderID);
        request.requestBody({});

        const response = await paypalClient.client().execute(request);
        const captureStatus = response.result.status;

        if (captureStatus !== 'COMPLETED') {
            console.error(`[Promo2x1Checkout] Capture not completed: ${captureStatus}`);
            return res.status(400).json({ error: 'El pago no se completó', status: captureStatus });
        }

        const payerEmail = req.body.guestEmail || response.result.payer?.email_address;
        const payerName = response.result.payer?.name?.given_name || 'Productor';
        const capturedAmount = parseFloat(response.result.purchase_units?.[0]?.payments?.captures?.[0]?.amount?.value || validPrice);

        console.log(`[Promo2x1Checkout] ✅ Payment captured: $${capturedAmount} from ${payerEmail} (${payerName})`);

        // Libro de finanzas: bruto, comisión y neto reales que informa PayPal. Nunca rompe el cobro.
        await recordPayPalCaptures(response.result, { email: payerEmail, product: promoLabel(withPitch), productId: 899 });

        // 2. Log the sale first: así el aviso de PayPal sabe que ya se está entregando y no da claves de más
        let orderId = null;
        try {
            const { data: orderData, error: orderErr } = await supabase.from('orders').insert({
                user_id: userId || null,
                total_price: capturedAmount,
                amount: capturedAmount,
                status: 'completed',
                guest_email: payerEmail,
                product_id: 899, // Primary product Easy Mix
                transaction_id: orderID
            }).select('id').single();

            if (orderErr) {
                console.error('[Promo2x1Checkout] Supabase order insert error:', orderErr);
            } else {
                orderId = orderData?.id;
                if (orderId) {
                    await supabase.from('order_items').insert(promoOrderItems(orderId, capturedAmount, withPitch));
                }
            }
        } catch (dbErr) {
            console.error('[Promo2x1Checkout] DB insert error:', dbErr);
        }

        // 3. ALWAYS Generate BOTH Licenses (Easy Mix + Easy Master Lifetime)
        const keys = await issuePromoKeys(generatePluginLicense, { email: payerEmail, userId, withPitch });
        const { mixKey, masterKey, pitchKey, complete } = keys;
        if (!complete) console.error(`[Promo2x1Checkout] 🚨 Orden ${orderID}: faltan claves (mix=${Boolean(mixKey)}, master=${Boolean(masterKey)}, pitch=${withPitch ? Boolean(pitchKey) : 'no pidió'})`);
        const combinedKeyString = `Easy Mix: ${mixKey || 'PENDIENTE'} | Easy Master (REGALO): ${masterKey || 'PENDIENTE'}` + (withPitch ? ` | Easy Pitch: ${pitchKey || 'PENDIENTE'}` : '');

        // Un solo correo con las dos claves, ANTES de responder para que Vercel no lo corte. Nunca rompe el cobro: también salen en pantalla.
        if (payerEmail) await sendOffsznEmail({ to: payerEmail, ...promoDeliveryEmail(keys), fromName: 'OFFSZN' })
            .catch((e) => console.error('[Promo2x1Checkout] Correo de entrega no enviado:', e.message));

        // 4. Track A/B conversion
        try {
            await supabase.from('ab_price_events').insert({
                plugin_name: 'Promo 2x1',
                assigned_price: capturedAmount,
                event_type: 'purchase_completed',
                user_id: userId || null,
                metadata: {
                    mix_key: mixKey,
                    master_key: masterKey,
                    payer_email: payerEmail,
                    source: 'promo2x1_isolated_endpoint'
                }
            });
        } catch (e) { /* non-critical */ }

        // 5. Aviso de venta a Willie (Non-blocking)
        (async () => {
            try {
                // Notify Admin (Willie)
                const incomingAffiliate = (req.body.affiliate || '').toString().trim().toLowerCase();
                let affiliateInfo = null;

                if (incomingAffiliate) {
                    let commUSD = 0;
                    if (capturedAmount >= 15) commUSD = 5.00;
                    else if (capturedAmount >= 10) commUSD = 2.00;
                    else commUSD = Math.round(capturedAmount * 0.20 * 100) / 100;

                    const netUSD = Math.max(0, capturedAmount - commUSD);
                    affiliateInfo = {
                        name: incomingAffiliate.toUpperCase(),
                        commission: commUSD,
                        net: netUSD
                    };
                }

                const referralBanner = affiliateInfo ? `
                    <div style="background:#1e1b4b; border:1px solid #6366f1; border-radius:10px; padding:16px; margin:0 0 16px;">
                        <p style="color:#a5b4fc; font-size:0.8rem; text-transform:uppercase; letter-spacing:1px; margin:0 0 6px; font-weight:700;">🎯 VENTA POR REFERIDO</p>
                        <p style="color:#ffffff; font-size:1rem; margin:0 0 8px;">Afiliado: <b style="color:#38bdf8;">${affiliateInfo.name}</b></p>
                        <div style="display:flex; gap:16px; font-size:0.9rem;">
                            <div><span style="color:#94a3b8;">Pagar a ${affiliateInfo.name}:</span> <b style="color:#f43f5e;">$${affiliateInfo.commission.toFixed(2)} USD</b></div>
                            <div><span style="color:#94a3b8;">Tu Neto (Willie):</span> <b style="color:#10B981;">$${affiliateInfo.net.toFixed(2)} USD</b></div>
                        </div>
                    </div>
                ` : '';

                const alerta = complete ? '' : '🚨 FALTA UNA CLAVE, mándala a mano · ';
                const promoSubject = alerta + (affiliateInfo 
                    ? `🔥 Venta Promo 2x1! [REFERIDO: ${affiliateInfo.name}] — $${capturedAmount.toFixed(2)} USD`
                    : `🔥 Venta Promo 2x1: $${capturedAmount.toFixed(2)} USD (${payerEmail})`);

                await sendOffsznEmail({
                    to: WILLIE_ADMIN_EMAIL,
                    subject: promoSubject,
                    html: `
                        <div style="font-family: system-ui; max-width: 500px; padding: 24px; background: #0a0a0a; color: #fff; border-radius: 12px; border: 1px solid rgba(255,255,255,0.08);">
                            <h2 style="color: #ff9f0a; margin: 0 0 12px;">Nueva Venta Promo 2x1</h2>
                            ${referralBanner}
                            <p><b>Cliente:</b> ${payerName} (${payerEmail})</p>
                            <p><b>Total Cobrado:</b> $${capturedAmount.toFixed(2)} USD</p>
                            <p><b>Easy Mix Key (Oficial FULL):</b> <code>${mixKey || 'NO SE CREÓ'}</code></p>
                            <p><b>Easy Master Key (Oficial FULL):</b> <code>${masterKey || 'NO SE CREÓ'}</code></p>
                            ${withPitch ? `<p><b>Easy Pitch Key (extra):</b> <code>${pitchKey || 'NO SE CREÓ'}</code></p>` : ''}
                            <p><b>PayPal Order ID:</b> <code>${orderID}</code></p>
                        </div>
                    `,
                    fromName: 'OFFSZN Sales'
                });
            } catch (emailErr) {
                console.error('[Promo2x1Checkout] Email notification error:', emailErr);
            }
        })();

        // 6. Meta CAPI Purchase Event
        (async () => {
            try {
                const clientIp = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket?.remoteAddress;
                const clientUserAgent = req.headers['user-agent'];
                const fbp = req.body.fbp || req.cookies?._fbp;
                const fbc = req.body.fbc || req.cookies?._fbc;
                const eventSourceUrl = req.headers.referer || req.headers.origin || 'https://offszn.lat/plugins/promo-2x1.html';

                await MetaCapiService.sendEvent({
                    eventName: 'Purchase',
                    eventId: `purchase_${orderID}`,
                    eventSourceUrl,
                    userData: {
                        email: payerEmail,
                        clientIp,
                        clientUserAgent,
                        fbp,
                        fbc,
                        externalId: userId
                    },
                    customData: {
                        currency: 'USD',
                        value: capturedAmount,
                        content_ids: ['promo_2x1', 'easy_mix', 'easy_master'],
                        contents: [
                            { id: 'easy_mix', quantity: 1, item_price: capturedAmount },
                            { id: 'easy_master', quantity: 1, item_price: 0 }
                        ],
                        content_type: 'product',
                        content_name: 'Promo 2x1 (Easy Mix + Easy Master)',
                        order_id: orderID,
                        num_items: 2
                    }
                });
            } catch (capiErr) {
                console.error('[MetaCapi] Promo 2x1 Purchase error:', capiErr);
            }
        })();

        // 7. Response for Frontend Modal
        return res.json({
            status: 'COMPLETED',
            id: orderID,
            isPromo2x1: true,
            generatedLicenseKey: combinedKeyString,
            serialKey: mixKey,
            bonusSerialKey: masterKey,
            extraSerialKey: pitchKey,
            keys: [{ plugin: 'Easy Mix', key: mixKey }, { plugin: 'Easy Master (REGALO)', key: masterKey }, ...(withPitch ? [{ plugin: 'Easy Pitch', key: pitchKey }] : [])],
            downloads: {
                win: PROMO_MIX.win,
                mac: PROMO_MIX.mac,
                masterWin: PROMO_MASTER.win,
                masterMac: PROMO_MASTER.mac,
                ...(withPitch ? { pitchWin: PROMO_PITCH.win, pitchMac: PROMO_PITCH.mac } : {})
            },
            message: 'Promo 2x1 purchase completed successfully'
        });

    } catch (err) {
        console.error('[Promo2x1Checkout] Capture Error:', err);
        return res.status(500).json({ error: 'Error al capturar pago de Promo 2x1' });
    }
};
