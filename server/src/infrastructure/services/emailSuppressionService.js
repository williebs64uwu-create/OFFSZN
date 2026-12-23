// ─── Bajas de correos de promoción (tabla email_suppressions) ────────────────────────────────────────────────────
// Vale para cualquier correo, aunque la persona no exista en store_customers. No afecta claves, recibos ni cuotas.
import { supabase as realSupabase } from '../database/connection.js';

const clean = (e) => String(e || '').trim().toLowerCase();

// Lanza si no se pudo guardar: nunca se le dice "listo" a alguien cuya baja se perdió.
export async function suppressEmail(email, source = 'link', supabase = realSupabase) {
    const { error } = await supabase.from('email_suppressions').upsert({ email: clean(email), source }, { onConflict: 'email', ignoreDuplicates: true });
    if (error) throw new Error(error.message);
}

export async function unsuppressEmail(email, supabase = realSupabase) {
    const { error } = await supabase.from('email_suppressions').delete().eq('email', clean(email));
    if (error) throw new Error(error.message);
}

// Lanza si no se puede leer: ante la duda no se envía ninguna promoción.
export async function isSuppressed(email, supabase = realSupabase) {
    const { data, error } = await supabase.from('email_suppressions').select('email').eq('email', clean(email)).maybeSingle();
    if (error) throw new Error(error.message);
    return Boolean(data);
}
