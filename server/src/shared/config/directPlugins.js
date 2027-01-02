// Plugins de compra directa: 100% OFFSZN, pago único, sin cupones y sin Polar. El servidor pone el precio y manda UN correo con la clave y los dos instaladores.
// Para vender otro así: su módulo de entrega, su fila aquí y su fila en pluginRegistry.js. PayPal, Yape y Meta salen de esta lista.
import { isProductOfPlugin, firstProductIdOf } from './pluginRegistry.js';
import { DRAW_NAME, DRAW_DOWNLOADS, drawPriceNow, drawYapePrices, drawPaidInFull, drawDeliveryEmail } from './easyDrawDelivery.js';
import { EQ_NAME, EQ_DOWNLOADS, EQ_BONUSES, eqPriceNow, eqYapePrices, eqPaidInFull, eqDeliveryEmail } from './easyEqDelivery.js';
import { FLIP_NAME, FLIP_DOWNLOADS, flipPriceNow, flipYapePrices, flipPaidInFull, flipDeliveryEmail } from './easyFlipDelivery.js';

export const DIRECT_PLUGINS = [
    { id: 'easy-draw', name: DRAW_NAME, metaId: 'easy_draw', text: /easy\s*draw/i, downloads: DRAW_DOWNLOADS, priceNow: drawPriceNow, yapePrices: drawYapePrices, paidInFull: drawPaidInFull, email: drawDeliveryEmail },
    { id: 'easy-eq', name: EQ_NAME, metaId: 'easy_eq', text: /easy\s*eq\b/i, downloads: EQ_DOWNLOADS, priceNow: eqPriceNow, yapePrices: eqYapePrices, paidInFull: eqPaidInFull, email: eqDeliveryEmail, bonuses: EQ_BONUSES },
    { id: 'easy-flip', name: FLIP_NAME, metaId: 'easy_flip', text: /easy\s*flip/i, downloads: FLIP_DOWNLOADS, priceNow: flipPriceNow, yapePrices: flipYapePrices, paidInFull: flipPaidInFull, email: flipDeliveryEmail }
];
const orNull = (p) => p || null;
// Por ID de la tienda (lo único que vale para poner precio)
export const directById = (id) => orNull(DIRECT_PLUGINS.find((p) => isProductOfPlugin(p.id, { id })));
// Por ID o nombre, como el resto de plugins al entregar
export const directByItem = ({ id, name }) => orNull(DIRECT_PLUGINS.find((p) => isProductOfPlugin(p.id, { id, name })));
// Por lo que dice la orden de PayPal (descripción o nombre de los artículos)
export const directByText = (...texts) => orNull(DIRECT_PLUGINS.find((p) => texts.some((t) => p.text.test(String(t || '')))));
export const directByName = (name) => orNull(DIRECT_PLUGINS.find((p) => p.name === name));
export const directProductIdOf = (p) => firstProductIdOf(p.id);

// Claves de los bonos de un plugin (hoy solo EASY EQ). Cada una se intenta dos veces y por separado: si una falla, lo demás igual se entrega y se avisa al cliente.
export async function issueDirectBonuses(plugin, generate, { email, userId = null }) {
    const out = [];
    for (const { name, note, downloads } of plugin?.bonuses || []) {
        let key = null;
        for (let i = 0; i < 2 && !key; i++) {
            try { key = (await generate({ licenseType: 'lifetime', userEmail: email, userId, pluginName: name, notify: false }))?.serialKey || null; }
            catch (e) { console.error(`[${plugin.name}] No se pudo crear la clave del bono ${name} (intento ${i + 1}):`, e.message); }
        }
        if (!key) console.error(`[${plugin.name}] 🚨 Falta la clave del bono ${name} para ${email}`);
        out.push({ name, note, key, win: downloads.win, mac: downloads.mac });
    }
    return out;
}
// Lo que muestra la pantalla de compra lista (script/bundle-success.js). null si el plugin no lleva bonos.
export const directBundle = (plugin, serialKey, bonuses) => (serialKey && bonuses.length ? [{ name: plugin.name, key: serialKey, win: plugin.downloads.win, mac: plugin.downloads.mac }, ...bonuses.map(({ name, key, win, mac }) => ({ name, key, win, mac }))] : null);
