// ¿Qué tiene ya una persona? Funciones puras: reciben filas de las 5 tablas y devuelven los plugins (id del registro) y productos de la tienda.
import { PLUGINS, normalizeName, resolveLicensePlugin } from '../config/pluginRegistry.js';

// Nombres de un texto libre de venta ("Promo 2x1 (Easy Mix + Easy Master)", "STAR CHAIN · cuota 1 de 3 (Payhip)").
// Los nombres de una sola palabra (GHOST, Orb…) y "Vocal Preset" solo valen si son el nombre completo: si no, un beat "GHOST MOVE"
// o el "Duki Vocal Preset" se tomarían por esos plugins.
export function pluginsInText(text) {
    const full = normalizeName(text);
    const base = normalizeName(String(text || '').replace(/\(.*?\)/g, ' ').split('·')[0]);
    return PLUGINS.filter((p) => [...p.names, normalizeName(p.displayName)].some((n) =>
        base === n || (n.includes(' ') && n !== 'vocal preset' && new RegExp(`(^|[^\\p{L}\\p{N}])${n}($|[^\\p{L}\\p{N}])`, 'u').test(full)))).map((p) => p.id);
}
const pluginsByProductId = (id) => PLUGINS.filter((p) => p.productIds.includes(Number(id))).map((p) => p.id);

export function collectOwned({ licenses = [], orderItems = [], income = [], storeOrders = [], subscriptions = [] }) {
    const plugins = new Set(), products = new Set();
    const add = (ids) => ids.forEach((id) => plugins.add(id));
    for (const l of licenses) {
        if (l.license_type === 'trial' || l.status === 'revoked') continue; // una prueba no es tenerlo
        const p = resolveLicensePlugin(l);
        if (p) plugins.add(p.id);
    }
    for (const i of orderItems) {
        if (!(Number(i.price_at_purchase) > 0) && !/^lifetime/.test(i.license_name || '')) continue; // descargas gratis
        products.add(String(i.product_id));
        add(pluginsByProductId(i.product_id));
    }
    for (const f of income) {
        if (!['confirmed', 'pending_review'].includes(f.status)) continue;
        if (f.product_id) { products.add(String(f.product_id)); add(pluginsByProductId(f.product_id)); }
        add(pluginsInText(f.product));
    }
    for (const o of storeOrders) {
        if (o.status !== 'completed') continue;
        for (const l of o.lines || []) { products.add(String(l.id)); add(pluginsInText(l.title)); if (PLUGINS.some((p) => `plugin-${p.id}` === l.id)) plugins.add(l.id.slice(7)); }
    }
    // Quien pagó alguna cuota tiene su propio camino (terminar de pagarlas): no se le ofrece STAR CHAIN de nuevo.
    if (subscriptions.some((s) => (s.payments_count || 0) >= 1)) plugins.add('star-chain');
    return { plugins, products };
}
