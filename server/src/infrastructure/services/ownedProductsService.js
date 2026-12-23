// ─── ownedProducts(email): lo que esa persona ya tiene, uniendo licencias, pedidos, finanzas, tienda y cuotas ─────
import { supabase as realSupabase } from '../database/connection.js';
import { collectOwned } from '../../shared/store/ownedProducts.js';

// Si alguna tabla no se puede leer, lanza: es preferible no enviar una oferta que ofrecer algo ya comprado.
const rows = async (query) => { const { data, error } = await query; if (error) throw new Error(error.message); return data || []; };
const likeSafe = (s) => s.replace(/[\\%_]/g, '\\$&'); // "_" es comodín en ILIKE y es común en correos

export async function ownedProducts(email, supabase = realSupabase) {
    const e = String(email || '').trim().toLowerCase();
    if (!e) return { plugins: new Set(), products: new Set() };
    const like = likeSafe(e);
    const users = await rows(supabase.from('users').select('id').ilike('email', like));
    const ids = users.map((u) => u.id);
    const [byUser, guestOrders, userOrders, income, storeOrders, subscriptions, delivered] = await Promise.all([
        ids.length ? rows(supabase.from('plugin_licenses').select('serial_key, plugin_name, license_type, status').in('user_id', ids)) : [],
        rows(supabase.from('orders').select('id').ilike('guest_email', like).eq('status', 'completed')),
        ids.length ? rows(supabase.from('orders').select('id').in('user_id', ids).eq('status', 'completed')) : [],
        rows(supabase.from('finance_income').select('product, product_id, status, ref').ilike('email', like)),
        rows(supabase.from('store_orders').select('status, lines').ilike('email', like)),
        rows(supabase.from('star_subscriptions').select('payments_count, status').ilike('email', like)),
        rows(supabase.from('pending_payments').select('license_key').ilike('email', like))
    ]);
    // La mayoría de licencias FULL no tienen cuenta: se llega a ellas por la clave anotada en la venta o en el cobro pendiente.
    const serials = [...new Set([...income.map((i) => i.ref), ...delivered.map((p) => p.license_key)].filter((s) => /-(FULL|SUB)-/.test(s || '')))];
    const bySerial = serials.length ? await rows(supabase.from('plugin_licenses').select('serial_key, plugin_name, license_type, status').in('serial_key', serials)) : [];
    const orderIds = [...new Set([...guestOrders, ...userOrders].map((o) => o.id))];
    const orderItems = orderIds.length ? await rows(supabase.from('order_items').select('product_id, price_at_purchase, license_name').in('order_id', orderIds)) : [];
    return collectOwned({ licenses: [...byUser, ...bySerial], orderItems, income, storeOrders, subscriptions });
}
