// Plugins de compra directa: 100% OFFSZN, pago único, sin cupones y sin Polar. El servidor pone el precio y manda UN correo con la clave y los dos instaladores.
// Para vender otro así: su módulo de entrega, su fila aquí y su fila en pluginRegistry.js. PayPal, Yape y Meta salen de esta lista.
import { isProductOfPlugin, firstProductIdOf } from './pluginRegistry.js';
import { DRAW_NAME, DRAW_DOWNLOADS, drawPriceNow, drawYapePrices, drawPaidInFull, drawDeliveryEmail } from './easyDrawDelivery.js';
import { EQ_NAME, EQ_DOWNLOADS, eqPriceNow, eqYapePrices, eqPaidInFull, eqDeliveryEmail } from './easyEqDelivery.js';

export const DIRECT_PLUGINS = [
    { id: 'easy-draw', name: DRAW_NAME, metaId: 'easy_draw', text: /easy\s*draw/i, downloads: DRAW_DOWNLOADS, priceNow: drawPriceNow, yapePrices: drawYapePrices, paidInFull: drawPaidInFull, email: drawDeliveryEmail },
    { id: 'easy-eq', name: EQ_NAME, metaId: 'easy_eq', text: /easy\s*eq\b/i, downloads: EQ_DOWNLOADS, priceNow: eqPriceNow, yapePrices: eqYapePrices, paidInFull: eqPaidInFull, email: eqDeliveryEmail }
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
