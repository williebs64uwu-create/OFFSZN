// ─── Finanzas del CRM · lectura y escritura del libro ────────────────────────────────────────────────────────────
// Regla de oro: anotar un pago NUNCA puede romper un cobro. Todo lo que se llama desde un pago pasa por funciones "seguras":
// capturan cualquier error, lo escriben en el log y devuelven un resultado; nunca lanzan.
import { supabase } from '../database/connection.js';
import { PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET, PAYPAL_ENVIRONMENT } from '../../shared/config/config.js';
import {
    FX_DEFAULT, START_AT_DEFAULT, EXPENSE_CATEGORIES, PAYPAL_WITHDRAW_DEFAULT, BINANCE_RATE_DEFAULT, monthRange, summarize, pockets, byDay, kindOf, withdrawalPen, liveBalances, goalProgress, paypalPocket, solesPocket, GOALS_DEFAULT, monthNet, cuadre, currentMonth, goalWindow, normalizeManualIncome, paypalCaptureRows, mercadoPagoRow, allocateSettlement
} from '../../shared/store/finance.js';

const PAYPAL_API = PAYPAL_ENVIRONMENT === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';

// ─── Ajustes ──────────────────────────────────────────────────────────────────────────────────────────────────
export async function getSettings() {
    const { data } = await supabase.from('finance_settings').select('key, value');
    const map = new Map((data || []).map((r) => [r.key, r.value]));
    const bank = map.get('bank_base') || { pen: 0, as_of: null };
    const yape = map.get('yape_balance') || { pen: null, as_of: null }; // SALDO YAPE: lo que de verdad hay en Yape; no es una venta y no suma a nada
    const fx = Number(map.get('fx_pen_per_usd'));
    // Retiro de PayPal (opcional en la tabla; si no está se usan 200 US$, 4 US$ y 3,3)
    const w = map.get('paypal_withdraw') || {};
    const pos = (v, d) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
    const withdraw = { threshold: pos(w.threshold, PAYPAL_WITHDRAW_DEFAULT.threshold), fee: pos(w.fee, PAYPAL_WITHDRAW_DEFAULT.fee), rate: pos(w.rate, PAYPAL_WITHDRAW_DEFAULT.rate), provision: pos(w.provision, PAYPAL_WITHDRAW_DEFAULT.provision) };
    const transfers = (Array.isArray(map.get('bank_transfers')) ? map.get('bank_transfers') : []).filter((t) => t && Number(t.pen) > 0);
    const withdrawals = (Array.isArray(map.get('paypal_withdrawals')) ? map.get('paypal_withdrawals') : []).filter((t) => t && Number(t.usd) > 0);
    const reportEmail = (map.get('report_email') || {}).email || null;
    const paypalOpeningUsd = Number((map.get('paypal_opening') || {}).usd) > 0 ? Number(map.get('paypal_opening').usd) : 0; // saldo de PayPal de antes del conteo
    const g = map.get('month_goals') || {};
    const goals = { min: pos(g.min, GOALS_DEFAULT.min), mid: pos(g.mid, GOALS_DEFAULT.mid), top: pos(g.top, GOALS_DEFAULT.top) };
    return { bank, yape, transfers, withdrawals, goals, reportEmail, paypalOpeningUsd, fx: Number.isFinite(fx) && fx > 0 ? fx : FX_DEFAULT, startAt: map.get('start_at') || START_AT_DEFAULT, withdraw, binanceRate: pos(map.get('binance_rate'), BINANCE_RATE_DEFAULT) };
}

export async function saveBank({ pen, asOf }) {
    const amount = Number(pen);
    if (!Number.isFinite(amount) || amount < 0 || amount > 100000000) throw Object.assign(new Error('Escribe el saldo en soles.'), { status: 400 });
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(asOf)) ? asOf : new Date().toISOString().slice(0, 10);
    const { error } = await supabase.from('finance_settings').upsert({ key: 'bank_base', value: { pen: Math.round(amount * 100) / 100, as_of: date, at: new Date().toISOString() }, updated_at: new Date().toISOString() }, { onConflict: 'key' });
    if (error) throw error;
    return { pen: Math.round(amount * 100) / 100, as_of: date };
}

// Saldo real de Yape (lo anotas tú). Es solo un dato de control: no es una venta y no entra en el neto ni en la utilidad.
// Se puede anotar el total o el reparto (Ligo, Binance y Yape): si viene el reparto, el total es la suma.
const POCKETS = ['ligo', 'binance', 'yape'];
export async function saveYapeBalance({ pen, asOf, parts }) {
    const bad = (message) => Object.assign(new Error(message), { status: 400 });
    const valid = (n) => Number.isFinite(n) && n >= 0 && n <= 100000000;
    const cents = (n) => Math.round(n * 100) / 100;
    let split = null;
    if (parts && typeof parts === 'object' && POCKETS.some((k) => String(parts[k] ?? '').trim() !== '')) {
        split = {};
        for (const k of POCKETS) { const n = Number(parts[k] || 0); if (!valid(n)) throw bad('Escribe cada saldo en soles.'); split[k] = cents(n); }
    }
    const amount = split ? cents(POCKETS.reduce((a, k) => a + split[k], 0)) : Number(pen);
    if (!split && (pen === undefined || pen === null || String(pen).trim() === '')) throw bad('Escribe el saldo de Yape en soles.');
    if (!valid(amount)) throw bad('Escribe el saldo de Yape en soles.');
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(asOf)) ? asOf : new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);
    const value = { pen: cents(amount), as_of: date, at: new Date().toISOString(), ...(split ? { parts: split } : {}) };
    const { error } = await supabase.from('finance_settings').upsert({ key: 'yape_balance', value, updated_at: new Date().toISOString() }, { onConflict: 'key' });
    if (error) throw error;
    return value;
}

// Cambio de PayPal al retirar (soles por dólar). Lo pones tú con el cambio real del día; el resto del retiro (200 US$, 4 US$, previsión desde 120) se conserva.
export async function saveWithdrawRate(rate) {
    const r = Number(rate);
    if (!Number.isFinite(r) || r < 1 || r > 10) throw Object.assign(new Error('Escribe el cambio en soles por dólar (por ejemplo 3,3292).'), { status: 400 });
    const current = (await getSettings()).withdraw;
    const value = { threshold: current.threshold, fee: current.fee, provision: current.provision, rate: Math.round(r * 10000) / 10000 };
    const { error } = await supabase.from('finance_settings').upsert({ key: 'paypal_withdraw', value, updated_at: new Date().toISOString() }, { onConflict: 'key' });
    if (error) throw error;
    return value;
}

// Dinero enviado al banco (de Yape o PayPal al banco). Se registra como movimiento, nunca como gasto: el banco no se suma solo.
async function writeTransfers(list) {
    const { error } = await supabase.from('finance_settings').upsert({ key: 'bank_transfers', value: list, updated_at: new Date().toISOString() }, { onConflict: 'key' });
    if (error) throw error;
}
export async function addBankTransfer({ pen, date, note, fee }) {
    const amount = Number(pen);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000) throw Object.assign(new Error('Escribe cuántos soles enviaste al banco.'), { status: 400 });
    const cost = fee === undefined || fee === null || String(fee).trim() === '' ? 0 : Number(fee);
    if (!Number.isFinite(cost) || cost < 0 || cost > amount) throw Object.assign(new Error('La comisión no puede ser negativa ni mayor que lo enviado.'), { status: 400 });
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(date)) ? date : new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);
    const current = (await getSettings()).transfers;
    const item = { id: `t-${Date.now().toString(36)}`, at: new Date().toISOString(), date: day, pen: Math.round(amount * 100) / 100, ...(cost > 0 ? { fee: Math.round(cost * 100) / 100 } : {}), note: String(note || '').trim().slice(0, 120) || null };
    await writeTransfers([...current, item]);
    return item;
}
export async function deleteBankTransfer(id) {
    const current = (await getSettings()).transfers;
    await writeTransfers(current.filter((t) => t.id !== String(id)));
}

// Retiros de PayPal: los dólares bajan de PayPal y los soles netos van directo al banco (no pasan por Yape). Es conversión de moneda, no pérdida.
async function writeWithdrawals(list) {
    const { error } = await supabase.from('finance_settings').upsert({ key: 'paypal_withdrawals', value: list, updated_at: new Date().toISOString() }, { onConflict: 'key' });
    if (error) throw error;
}
export async function addPayPalWithdrawal({ usd, fee, rate, pen, date, note, to }) {
    const settings = await getSettings();
    const dollars = Number(usd);
    if (!Number.isFinite(dollars) || dollars <= 0 || dollars > 1000000) throw Object.assign(new Error('Escribe cuántos dólares retiraste de PayPal.'), { status: 400 });
    const cost = Number.isFinite(Number(fee)) && String(fee).trim() !== '' ? Number(fee) : settings.withdraw.fee;
    const change = Number.isFinite(Number(rate)) && Number(rate) > 0 ? Number(rate) : settings.withdraw.rate;
    const received = Number.isFinite(Number(pen)) && String(pen).trim() !== '' ? Number(pen) : withdrawalPen(dollars, cost, change);
    if (!(received > 0)) throw Object.assign(new Error('Escribe cuántos soles te llegaron.'), { status: 400 });
    const all = await supabase.from('finance_income').select('*').gte('occurred_at', settings.startAt).limit(20000);
    if (all.error) throw all.error;
    const balance = paypalPocket(all.data || [], settings.withdraw, settings.withdrawals, settings.paypalOpeningUsd).balanceUsd;
    if (dollars > balance + 5) throw Object.assign(new Error(`En el CRM PayPal tiene ${balance.toFixed(2)} US$; no puedes retirar ${dollars.toFixed(2)} US$. Revisa el monto.`), { status: 400 });
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(date)) ? date : new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);
    const item = { id: `w-${Date.now().toString(36)}`, at: new Date().toISOString(), date: day, usd: Math.round(dollars * 100) / 100, fee: Math.round(cost * 100) / 100, rate: Math.round(change * 10000) / 10000, pen: Math.round(received * 100) / 100, to: to === 'bank' ? 'bank' : 'yape', note: String(note || '').trim().slice(0, 120) || null };
    await writeWithdrawals([...settings.withdrawals, item]);
    return item;
}
export async function deletePayPalWithdrawal(id) {
    const current = (await getSettings()).withdrawals;
    await writeWithdrawals(current.filter((t) => t.id !== String(id)));
}

// Corregir el nombre del producto y la nota de un ingreso (nunca toca montos ni el método). Sirve para resolver los "Por revisar".
export async function updateIncomeLabel(id, { product, note }) {
    const patch = {};
    if (product !== undefined) { const t = String(product || '').trim().slice(0, 120); if (!t) throw Object.assign(new Error('Escribe qué producto fue.'), { status: 400 }); patch.product = t; }
    if (note !== undefined) patch.note = String(note || '').trim().slice(0, 300) || null;
    if (!Object.keys(patch).length) throw Object.assign(new Error('No hay nada que cambiar.'), { status: 400 });
    const { data, error } = await supabase.from('finance_income').update(patch).eq('id', String(id).slice(0, 64)).select('id, product, note').maybeSingle();
    if (error) throw error;
    if (!data) throw Object.assign(new Error('Ese pago no existe.'), { status: 404 });
    return data;
}

// Nombre del producto que se vendió en una orden: solo lo tuyo (producto sin productor = plugin de OFFSZN, o de tu cuenta).
const ownerIds = () => String(process.env.OFFSZN_OWNER_PRODUCER_IDS || '0382a813-85c7-46c3-8d2c-61a5692adffd').split(',').map((x) => x.trim()).filter(Boolean);
export function productLabel(cartItems = []) {
    const all = (cartItems || []).filter((i) => i?.product);
    const own = all.filter((i) => !i.product.producer_id || ownerIds().includes(String(i.product.producer_id)));
    const use = own.length ? own : all;
    return { product: use.map((i) => i.product.name).filter(Boolean).join(' + ') || null, productId: use.length === 1 && Number.isFinite(Number(use[0].product.id)) ? Number(use[0].product.id) : null };
}

// ─── Escritura segura de ingresos ─────────────────────────────────────────────────────────────────────────────
// (source, ref) es único: el mismo pago anotado dos veces (captura + webhook + reintento) queda una sola vez.
export async function recordIncome(rows) {
    const list = [].concat(rows || []).filter(Boolean);
    if (!list.length) return { ok: true, saved: 0 };
    try {
        const { data, error } = await supabase.from('finance_income').upsert(list, { onConflict: 'source,ref', ignoreDuplicates: true }).select('id');
        if (error) throw error;
        return { ok: true, saved: data?.length || 0 };
    } catch (e) {
        console.error('[Finance] No se pudo anotar el ingreso (el cobro NO se afecta):', e.message, list.map((r) => `${r.source}:${r.ref}`).join(','));
        return { ok: false, saved: 0, error: e.message };
    }
}

export const recordPayPalCaptures = (result, ctx) => {
    try { return recordIncome(paypalCaptureRows(result, ctx)); } catch (e) { console.error('[Finance] captura de PayPal ilegible:', e.message); return Promise.resolve({ ok: false, saved: 0 }); }
};
export const recordMercadoPago = (payment, ctx) => {
    try { return recordIncome(mercadoPagoRow(payment, ctx)); } catch (e) { console.error('[Finance] pago de Mercado Pago ilegible:', e.message); return Promise.resolve({ ok: false, saved: 0 }); }
};

// Despacho manual desde el panel de licencias ("Acción de Willie"). Devuelve el error de validación para mostrarlo en el panel.
export async function recordManualIncome(input) {
    const parsed = normalizeManualIncome(input);
    if (!parsed.ok) return { ok: false, error: parsed.error, status: 400 };
    const res = await recordIncome(parsed.row);
    return res.ok ? { ok: true, row: parsed.row, duplicate: res.saved === 0 } : { ok: false, error: 'No se pudo guardar el registro.', status: 500 };
}

// ─── Lectura ──────────────────────────────────────────────────────────────────────────────────────────────────
const sinceStart = (range, startAt) => ({ from: new Date(Math.max(Date.parse(range.from), Date.parse(startAt))).toISOString(), to: range.to });

export async function monthData(month) {
    const settings = await getSettings();
    const range = monthRange(month);
    const { from, to } = sinceStart(range, settings.startAt);
    const [income, spent] = await Promise.all([
        supabase.from('finance_income').select('*').gte('occurred_at', from).lt('occurred_at', to).order('occurred_at', { ascending: false }).limit(5000),
        supabase.from('finance_expenses').select('*').gte('spent_at', range.from.slice(0, 10)).lt('spent_at', range.to.slice(0, 10)).order('spent_at', { ascending: false }).limit(2000)
    ]);
    if (income.error) throw income.error;
    if (spent.error) throw spent.error;
    const pendingArs = await listPendingArs();
    const rows = (income.data || []).map((r) => ({ ...r, kind: kindOf(r) }));
    const summary = summarize(rows, spent.data || [], settings.fx);
    // Bolsillos: el saldo de PayPal se junta mes a mes (el retiro es por cada 200 US$), así que se calcula desde el inicio del conteo.
    const all = await supabase.from('finance_income').select('*').gte('occurred_at', settings.startAt).limit(20000);
    if (all.error) throw all.error;
    const pk = pockets(all.data || [], settings.bank.pen, settings.withdraw, summary.expenses.totalPen, null, settings.withdrawals, settings.paypalOpeningUsd);
    const real = pockets(rows, settings.bank.pen, settings.withdraw, summary.expenses.totalPen, pk.paypal).real; // bruto vs neto real del mes
    const transfers = settings.transfers.filter((t) => String(t.date).startsWith(range.month));
    const transfersPen = Math.round(transfers.reduce((a, t) => a + Number(t.pen), 0) * 100) / 100;
    // Todos los gastos del conteo: liveBalances separa los de antes de la foto de Yape (ya descontados) y los anotados por adelantado
    const spentAll = await supabase.from('finance_expenses').select('amount_pen, created_at, spent_at, category, note').gte('created_at', settings.startAt).limit(5000);
    if (spentAll.error) throw spentAll.error;
    const live = liveBalances({ income: all.data || [], expenses: spentAll.data || [], transfers: settings.transfers, withdrawals: settings.withdrawals, yape: settings.yape, bank: settings.bank });
    const withdrawals = settings.withdrawals.filter((t) => String(t.date).startsWith(range.month));
    const withdrawalsPen = Math.round(withdrawals.reduce((a, t) => a + Number(t.pen), 0) * 100) / 100;
    const wSum = (list) => Math.round(list.reduce((a, t) => a + Number(t.pen), 0) * 100) / 100;
    const withdrawalsYapePen = wSum(withdrawals.filter((t) => (t.to || 'yape') === 'yape')); // llegaron a Yape/Ligo
    const withdrawalsBankPen = wSum(withdrawals.filter((t) => t.to === 'bank')); // fueron directo al banco
    // Meta del mes: ventas netas del mes (Yape y Binance en soles + PayPal ya sin comisión, sin el costo de retiro) contra el mínimo, el intermedio y el mejor
    // La meta cuenta desde el inicio del conteo (31 oct) en el primer mes, y va después de TODAS las comisiones (igual que el dinero para depositar)
    const gw = goalWindow(range.month, settings.startAt);
    const goalRows = (all.data || []).filter((r) => Date.parse(r.occurred_at) >= Date.parse(gw.from) && Date.parse(r.occurred_at) < Date.parse(gw.to));
    const mn = monthNet(goalRows, pk.paypal, settings.withdraw);
    const goal = gw.skip ? null : { ...goalProgress(mn.netPen, settings.goals), sentToBankPen: Math.round((transfersPen + withdrawalsBankPen) * 100) / 100, paypalPen: mn.paypalPen, solesPen: mn.solesPen, from: gw.from, stubDays: gw.stubDays, byDay: byDay(goalRows, settings.withdraw.rate) };
    // Dinero en mano: Yape, Ligo y Binance + los dólares de PayPal al cambio (el costo del retiro solo existe si retiras)
    const paypalPen = Math.round(pk.paypal.balanceUsd * settings.withdraw.rate * 100) / 100;
    const hand = { paypalPen, pen: live.yape.now === null ? null : Math.round((live.yape.now + paypalPen) * 100) / 100 };
    const reconcile = !gw.skip && range.month === currentMonth()
        ? cuadre({ netPen: mn.netPen, paypalPen: mn.paypalPen, solesPen: mn.solesPen, yapeNow: live.yape.now, paypalNowPen: paypalPen, sentPen: transfersPen, withdrawnPen: withdrawalsPen, withdrawnYapePen: withdrawalsYapePen })
        : null;
    return { settings, month: range.month, income: rows, transfers, transfersPen, withdrawals, withdrawalsPen, withdrawalsYapePen, withdrawalsBankPen, live, hand, goal, reconcile, expenses: spent.data || [], pendingArs, summary, pockets: { ...pk, real }, byDay: byDay(rows, settings.withdraw.rate) };
}

// Ingresos desde el inicio del conteo (los usa el Resumen del CRM).
export async function incomeSince(fromIso) {
    const settings = await getSettings();
    const from = new Date(Math.max(Date.parse(fromIso || settings.startAt), Date.parse(settings.startAt))).toISOString();
    const { data, error } = await supabase.from('finance_income').select('*').gte('occurred_at', from).order('occurred_at', { ascending: true }).limit(20000);
    if (error) throw error;
    return { rows: data || [], fx: settings.fx };
}

// ─── Gastos (siempre en soles) ────────────────────────────────────────────────────────────────────────────────
export async function addExpense({ category, amountPen, note, spentAt, ref }) {
    const cat = String(category || '').toUpperCase();
    if (!EXPENSE_CATEGORIES.includes(cat)) throw Object.assign(new Error('Elige una categoría: Gaseosa, Comida rápida o Suscripción importante.'), { status: 400 });
    const amount = Number(amountPen);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 10000000) throw Object.assign(new Error('Escribe el monto en soles (mayor que 0).'), { status: 400 });
    const text = String(note || '').trim().slice(0, 200);
    if (cat === 'SUSCRIPCIÓN IMPORTANTE' && !text) throw Object.assign(new Error('Escribe cuál es la suscripción.'), { status: 400 });
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(spentAt)) ? spentAt : new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);
    const { data, error } = await supabase.from('finance_expenses').insert({ category: cat, amount_pen: Math.round(amount * 100) / 100, note: text || null, spent_at: date, ref: String(ref || '').trim().slice(0, 60) || null }).select('*').single();
    if (error) { if (error.code === '23505') throw Object.assign(new Error('Ese gasto ya estaba registrado (mismo número de operación).'), { status: 409 }); throw error; }
    return data;
}

export async function deleteExpense(id) {
    const { error } = await supabase.from('finance_expenses').delete().eq('id', String(id).slice(0, 64));
    if (error) throw error;
}

// ─── Pesos argentinos por confirmar ──────────────────────────────────────────────────────────────────────────────
export async function listPendingArs() {
    const { data, error } = await supabase.from('finance_income').select('*').eq('currency', 'ARS').eq('status', 'pending_review').order('occurred_at', { ascending: true }).limit(2000);
    if (error) throw error;
    return data || [];
}

// Llegaron soles (ej. "Depósito de Sayko"): se reparten entre los pagos en pesos elegidos (o todos los pendientes) y pasan a contar como neto.
// El depósito NO se anota como venta nueva. Con número de operación, el mismo depósito no se aplica dos veces.
export async function settleArs({ label, pen, ref, ids, note }) {
    const name = String(label || '').trim().slice(0, 80) || 'Depósito';
    const opRef = String(ref || '').trim().slice(0, 60) || null;
    if (opRef) {
        const { data: dup } = await supabase.from('finance_deposits').select('id').eq('ref', opRef).maybeSingle();
        if (dup) return { ok: true, duplicate: true };
    }
    const pending = await listPendingArs();
    const wanted = Array.isArray(ids) && ids.length ? ids.map(String) : null;
    const chosen = wanted ? pending.filter((r) => wanted.includes(String(r.id))) : pending;
    const plan = allocateSettlement(chosen, pen);
    if (!plan.ok) throw Object.assign(new Error(plan.error), { status: 400 });
    const penAmount = Math.round(Number(pen) * 100) / 100;
    const { error } = await supabase.from('finance_deposits').insert({ label: name, pen: penAmount, ref: opRef, income_ids: chosen.map((r) => r.id), note: String(note || '').trim().slice(0, 200) || null });
    if (error) { if (error.code === '23505') return { ok: true, duplicate: true }; throw error; }
    const at = new Date().toISOString();
    for (const a of plan.allocations) {
        const row = chosen.find((r) => r.id === a.id);
        const text = `${row.note ? `${row.note} · ` : ''}${name}: S/ ${a.settled_pen.toFixed(2)}`;
        const { error: upErr } = await supabase.from('finance_income').update({ status: 'confirmed', settled_pen: a.settled_pen, settled_at: at, note: text }).eq('id', a.id);
        if (upErr) throw upErr;
    }
    return { ok: true, settled: plan.allocations.length, pen: penAmount, pesos: plan.pesos };
}

// ─── Verificación contra PayPal (solo lectura) ────────────────────────────────────────────────────────────────
async function paypalToken() {
    if (!PAYPAL_CLIENT_ID || !PAYPAL_CLIENT_SECRET) throw new Error('PayPal no está configurado en el servidor.');
    const res = await fetch(`${PAYPAL_API}/v1/oauth2/token`, {
        method: 'POST', headers: { Authorization: `Basic ${Buffer.from(`${PAYPAL_CLIENT_ID}:${PAYPAL_CLIENT_SECRET}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials'
    });
    const data = await res.json();
    if (!data.access_token) throw new Error('PayPal rechazó las credenciales del servidor.');
    return data.access_token;
}

// Vuelve a preguntarle a PayPal por un cobro ya anotado: confirma que existe y corrige bruto, comisión y neto si cambiaron.
export async function verifyPayPalIncome(id) {
    const { data: row, error } = await supabase.from('finance_income').select('*').eq('id', String(id).slice(0, 64)).maybeSingle();
    if (error) throw error;
    if (!row) throw Object.assign(new Error('Ese pago no existe.'), { status: 404 });
    if (row.method !== 'paypal' || row.by_willie) throw Object.assign(new Error('Solo se pueden verificar los cobros automáticos de PayPal.'), { status: 400 });
    const res = await fetch(`${PAYPAL_API}/v2/payments/captures/${encodeURIComponent(row.ref)}`, { headers: { Authorization: `Bearer ${await paypalToken()}` } });
    if (!res.ok) return { ok: false, verified: false, message: 'PayPal no reconoce este cobro.' };
    const cap = await res.json();
    const b = cap.seller_receivable_breakdown || {};
    const patch = { verified: String(cap.status).toUpperCase() === 'COMPLETED' };
    if (b.gross_amount?.value) patch.gross = Number(b.gross_amount.value);
    if (b.paypal_fee?.value) patch.fee = Number(b.paypal_fee.value);
    if (b.net_amount?.value) patch.net = Number(b.net_amount.value);
    await supabase.from('finance_income').update(patch).eq('id', row.id);
    return { ok: true, verified: patch.verified, status: cap.status, gross: patch.gross ?? row.gross, fee: patch.fee ?? row.fee, net: patch.net ?? row.net };
}

// ─── Avisos (webhook) de PayPal: registra los eventos de suscripción de STAR CHAIN sin buscarlos a mano ───────────
export const WEBHOOK_URL = 'https://offszn.lat/api/orders/paypal-webhook';
export const WEBHOOK_EVENTS = [
    'PAYMENT.SALE.COMPLETED', 'BILLING.SUBSCRIPTION.PAYMENT.FAILED', 'BILLING.SUBSCRIPTION.CANCELLED', 'BILLING.SUBSCRIPTION.SUSPENDED', 'BILLING.SUBSCRIPTION.EXPIRED'
];

export async function setupPayPalWebhook() {
    const headers = { Authorization: `Bearer ${await paypalToken()}`, 'Content-Type': 'application/json' };
    const listRes = await fetch(`${PAYPAL_API}/v1/notifications/webhooks`, { headers });
    const list = await listRes.json();
    if (!listRes.ok) throw new Error(list.message || 'PayPal no dejó leer los webhooks de esta app.');
    const existing = (list.webhooks || []).find((w) => String(w.url).replace(/\/$/, '') === WEBHOOK_URL);
    const events = WEBHOOK_EVENTS.map((name) => ({ name }));
    if (!existing) {
        const res = await fetch(`${PAYPAL_API}/v1/notifications/webhooks`, { method: 'POST', headers, body: JSON.stringify({ url: WEBHOOK_URL, event_types: events }) });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || 'PayPal no dejó crear el webhook.');
        return { created: true, id: data.id, events: (data.event_types || []).map((e) => e.name) };
    }
    const have = new Set((existing.event_types || []).map((e) => e.name));
    const merged = [...new Set([...have, ...WEBHOOK_EVENTS])]; // se conservan los que ya tenía
    if (merged.length === have.size) return { created: false, id: existing.id, events: [...have], unchanged: true };
    const res = await fetch(`${PAYPAL_API}/v1/notifications/webhooks/${existing.id}`, {
        method: 'PATCH', headers, body: JSON.stringify([{ op: 'replace', path: '/event_types', value: merged.map((name) => ({ name })) }])
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || 'PayPal no dejó actualizar los eventos.');
    return { created: false, id: existing.id, events: (data.event_types || events).map((e) => e.name) };
}
