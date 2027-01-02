// Finanzas del CRM (funciones puras, sin red ni base de datos).
// Un pago real = una fila del libro de ingresos. Soles = dinero NETO; dólares = lo que PayPal informa (bruto, comisión, neto);
// pesos argentinos = pendientes de confirmar a fin de mes (no entran en los totales hasta entonces).

export const FX_DEFAULT = 3.37; // soles por dólar, solo para mostrar equivalencias
export const START_AT_DEFAULT = '2026-10-31T05:00:00.000Z'; // 31 oct 2026 00:00 hora de Lima: desde aquí se cuenta todo
export const EXPENSE_CATEGORIES = ['GASEOSA', 'COMIDA RÁPIDA', 'SUSCRIPCIÓN IMPORTANTE'];
export const CURRENCIES = ['USD', 'PEN', 'ARS'];
export const METHODS = ['paypal', 'yape', 'mercadopago', 'mp_argentina', 'binance', 'transferencia', 'otro'];
export const METHOD_LABEL = { paypal: 'PayPal', yape: 'Yape', mercadopago: 'Mercado Pago', mp_argentina: 'Mercado Pago → Yape (Argentina)', binance: 'Binance → Yape', transferencia: 'Transferencia', otro: 'Otro' };
// Método que se propone según la moneda al despachar a mano: dólares = PayPal, soles = Yape, pesos argentinos = Mercado Pago.
export const DEFAULT_METHOD = { USD: 'paypal', PEN: 'yape', ARS: 'mp_argentina' };

// Retiro de PayPal: se retira cada vez que se juntan 200 US$; PayPal cobra 4 US$ por retiro y cambia a 3,3 soles por dólar.
// Solo el dinero que llega por PayPal pasa por esto. Yape, Binance y el banco no tienen retiro.
// Desde 120 US$ ya se descuenta el costo de 4 US$ como previsión (así la utilidad no sale inflada); a los 200 US$ es el retiro real.
export const PAYPAL_WITHDRAW_DEFAULT = { threshold: 200, fee: 4, rate: 3.3, provision: 120 };

// Servicios que das a mano (mezcla, master, beats...). Se reconocen por el nombre del producto.
export const SERVICES = ['MIX Y MASTER', 'MEZCLA, MIX, MASTER', 'BEAT REMAKE', 'PRESET PERSONALIZADO'];
const SERVICE_RE = /mezcla|\bmaster\b|beat remake|preset personalizado/i;
const PLUGIN_RE = /easy (mix|master|pitch|level|deeser|clean|draw|eq|flip)|promo 2\s*[x×]\s*1|star chain|cassette|coca|inka|omni|widget|ghost|\borb\b|plugin/i;
export function kindOf(row) {
    const p = String(row?.product || '');
    if (PLUGIN_RE.test(p)) return 'Plugin';          // primero los plugins: "Easy Master" no es el servicio "master"
    if (SERVICE_RE.test(p)) return 'Servicio';
    if (/payhip/i.test(p)) return 'Payhip';
    if (/preset/i.test(p)) return 'Preset';
    if (/por confirmar|usd extra/i.test(p)) return 'Por revisar';
    return 'Otro';
}

// Cada método cobra en UNA moneda: Yape y Binance llegan en soles, PayPal en dólares, Mercado Pago Argentina en pesos.
// Anotar un cobro con un método y una moneda que no van juntos (por ejemplo, Yape en dólares) cuenta mal el dinero.
export const METHOD_CURRENCY = { yape: 'PEN', binance: 'PEN', paypal: 'USD', mp_argentina: 'ARS' };
const CURRENCY_NAME = { PEN: 'soles', USD: 'dólares', ARS: 'pesos argentinos' };
export const currencyMismatch = (method, currency) => Boolean(METHOD_CURRENCY[method] && currency && METHOD_CURRENCY[method] !== currency);

// Binance: el dinero final es Yape en soles. Los USDT solo se muestran aproximados (soles ÷ este cambio, que sale de tus cobros reales ≈ 3,46).
export const BINANCE_RATE_DEFAULT = 3.46;

// Comisión de PayPal de tu cuenta por cobro: 5,4% + US$ 0,30. Coincide con los cobros reales: 10 → 0,84 · 16,33 → 1,18 · 17 → 1,22 · 40 → 2,46 · 49 → 2,95.
// Solo se usa para cobros que anotas a mano y todavía no aparecen en PayPal; cuando sabes el monto real lo escribes y manda el real.
export const PAYPAL_FEE_PCT = 0.054;
export const PAYPAL_FEE_FIXED = 0.30;
export const estimatePayPalFee = (gross) => (Number(gross) > 0 ? Math.round((Number(gross) * PAYPAL_FEE_PCT + PAYPAL_FEE_FIXED) * 100) / 100 : 0);

export const MAIN_MERCHANT_ID = 'MXV5F6X8JXG4S';
export const MAIN_MERCHANT_EMAIL = 'willie2008garay@gmail.com';

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const num = (v) => (v === null || v === undefined || v === '' ? null : (Number.isFinite(Number(v)) ? Number(v) : null));

// ─── Meses en hora de Lima (UTC-5, sin horario de verano) ─────────────────────────────────────────────────────
export const limaMonth = (iso) => new Date(new Date(iso).getTime() - 5 * 3600000).toISOString().slice(0, 7);
export const currentMonth = (now = Date.now()) => limaMonth(new Date(now).toISOString());
export function monthRange(month) {
    const m = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(month)) ? month : currentMonth();
    const [y, mo] = m.split('-').map(Number);
    const next = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`;
    return { month: m, from: `${m}-01T05:00:00.000Z`, to: `${next}-01T05:00:00.000Z` };
}

// ─── Pago manual al despachar una licencia ("Acción de Willie") ────────────────────────────────────────────────
// USD → lo que te dieron (PayPal): bruto = neto. Soles → neto (Yape). Pesos argentinos → pendiente de confirmar.
// "Sin dato" → queda marcado para revisarlo después; nunca se inventa un monto.
export function normalizeManualIncome(input = {}, now = new Date()) {
    // "Solo registrar" (venta cobrada a mano, sin despacho): no hay clave, así que la referencia se genera sola y cada registro es único.
    const registerOnly = Boolean(input.registerOnly);
    const serial = registerOnly
        ? `REG-${now.getTime().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`
        : String(input.serial || '').trim();
    if (!serial) return { ok: false, error: 'Falta la clave que se despachó.' };
    if (registerOnly && !String(input.product || '').trim()) return { ok: false, error: 'Escribe qué producto se vendió.' };
    if (input.occurredAt && Date.parse(input.occurredAt) > now.getTime() + 10 * 60000) return { ok: false, error: 'La fecha no puede ser futura.' };
    const email = String(input.email || '').trim().toLowerCase() || null;
    const base = {
        source: 'manual', ref: serial.slice(0, 120), email, product: String(input.product || '').trim().slice(0, 120) || null,
        product_id: Number.isFinite(Number(input.productId)) ? Number(input.productId) : null,
        occurred_at: input.occurredAt && !Number.isNaN(Date.parse(input.occurredAt)) ? new Date(input.occurredAt).toISOString() : now.toISOString(),
        by_willie: true, verified: false, fee: null, note: String(input.note || '').trim().slice(0, 300) || null
    };
    if (input.noDetail) {
        return { ok: true, row: { ...base, method: METHODS.includes(input.method) ? input.method : 'otro', currency: CURRENCIES.includes(input.currency) ? input.currency : 'USD', gross: null, net: null, status: 'no_detail' } };
    }
    const currency = String(input.currency || '').toUpperCase();
    if (!CURRENCIES.includes(currency)) return { ok: false, error: 'Elige la moneda: USD, soles o pesos argentinos.' };
    const amount = num(input.amount);
    if (amount === null || amount <= 0 || amount > 1000000) return { ok: false, error: 'Escribe el precio dado (mayor que 0).' };
    const method = METHODS.includes(input.method) ? input.method : DEFAULT_METHOD[currency];
    if (currencyMismatch(method, currency)) {
        const want = METHOD_CURRENCY[method];
        return { ok: false, error: `${METHOD_LABEL[method]} se cobra en ${CURRENCY_NAME[want]}: cambia la moneda a ${CURRENCY_NAME[want]} (o elige otro método). Así no se cuenta mal el dinero.` };
    }
    const gross = r2(amount);
    if (currency === 'ARS') return { ok: true, row: { ...base, method, currency, gross, net: null, status: 'pending_review' } };
    if (currency === 'USD' && method === 'paypal') {
        const given = input.fee === undefined || input.fee === null || String(input.fee).trim() === '' ? null : num(input.fee);
        if (given !== null && (given < 0 || given >= gross)) return { ok: false, error: 'La comisión de PayPal no puede ser negativa ni mayor que el cobro.' };
        const fee = given !== null ? r2(given) : estimatePayPalFee(gross);
        const note = given !== null ? base.note : [base.note, `Comisión ESTIMADA de PayPal (5,4% + 0,30): ${fee.toFixed(2)} US$. Cámbiala si sabes la real.`].filter(Boolean).join(' · ').slice(0, 300);
        return { ok: true, row: { ...base, note, method, currency, gross, fee, net: r2(gross - fee), status: 'confirmed' } };
    }
    return { ok: true, row: { ...base, method, currency, gross, net: gross, status: 'confirmed' } };
}

// ─── Equivalencias ────────────────────────────────────────────────────────────────────────────────────────────
// Valor en dólares de lo que ya cuenta (confirmado). Soles: neto ÷ tipo de cambio. Sin dato o pesos argentinos: no cuentan todavía.
export function usdOf(row, fx = FX_DEFAULT, field = 'net') {
    if (!row || row.status !== 'confirmed') return null;
    // Pesos argentinos ya confirmados: valen los soles que de verdad llegaron (bruto = neto, no se conoce otro dato).
    if (row.currency === 'ARS') { const settled = num(row.settled_pen); return settled === null ? null : r2(settled / fx); }
    const v = num(row[field] ?? (field === 'net' ? row.gross : null));
    if (v === null) return null;
    if (row.currency === 'USD') return r2(v);
    if (row.currency === 'PEN') return r2(v / fx);
    return null;
}

// Ingresos del libro con la forma que usa el Resumen del CRM. Solo lo confirmado; pesos argentinos y "sin dato" no cuentan todavía.
export function incomeAsOrders(rows = [], fx = FX_DEFAULT) {
    const out = [];
    for (const r of rows) {
        const gross = usdOf(r, fx, 'gross');
        const net = usdOf(r, fx, 'net');
        if (gross === null || net === null) continue;
        out.push({
            status: 'completed', created_at: r.occurred_at, total_usd: gross, net_usd: net, country: null, payment_method: r.method,
            offer_type: null, utm: { utm_source: r.by_willie ? 'acción de Willie' : (r.source || 'directo') }, lines: [{ id: r.product_id, title: r.product || 'Sin nombre' }]
        });
    }
    return out;
}

// ─── Bolsillos: dónde está el dinero ─────────────────────────────────────────────────────────────────────────
// PayPal (dólares, con retiro), soles (Yape, Binance y pesos ya confirmados; ya son netos) y banco (fijo, lo editas tú).
// El retiro solo cuenta por cada 200 US$ completos: ahí se descuentan 4 US$ y se cambia a 3,3. Lo que no llega a 200 solo se convierte.
export function paypalPocket(rows = [], w = PAYPAL_WITHDRAW_DEFAULT, withdrawals = [], openingUsd = 0) {
    const t = { count: 0, grossUsd: 0, feeUsd: 0, balanceUsd: 0 };
    for (const r of rows) {
        if (r.status !== 'confirmed' || r.method !== 'paypal' || r.currency !== 'USD') continue;
        const net = num(r.net); if (net === null) continue;
        t.count += 1; t.balanceUsd = r2(t.balanceUsd + net); t.feeUsd = r2(t.feeUsd + (num(r.fee) || 0)); t.grossUsd = r2(t.grossUsd + (num(r.gross) ?? net));
    }
    // Retiros ya hechos: los dólares salen de PayPal (se convirtieron en soles que fueron directo al banco). No es una pérdida.
    t.ledgerUsd = t.balanceUsd;
    t.withdrawnUsd = r2((withdrawals || []).reduce((a, x) => a + (num(x.usd) || 0), 0));
    t.openingUsd = r2(num(openingUsd) || 0); // saldo que ya tenías antes del 31-oct: está en PayPal pero no es una venta
    t.balanceUsd = r2(Math.max(0, t.balanceUsd + t.openingUsd - t.withdrawnUsd));
    const blocks = Math.floor(t.balanceUsd / w.threshold);
    const leftUsd = r2(t.balanceUsd - blocks * w.threshold);
    // Lo que sobra después de los retiros completos: desde 120 US$ se prevé el costo de 4 US$ (previsión); por debajo no se descuenta nada.
    const provisional = leftUsd >= w.provision && leftUsd < w.threshold;
    const provisionUsd = provisional ? w.fee : 0;
    const estPen = r2(blocks * (w.threshold - w.fee) * w.rate + Math.max(0, leftUsd - provisionUsd) * w.rate);
    return { ...t, ...w, blocks, leftUsd, provisional, provisionUsd, withdrawCostUsd: r2(blocks * w.fee), remainingUsd: r2(Math.max(0, w.threshold - leftUsd)), progress: Math.min(1, leftUsd / w.threshold), estPen,
        // Si cambias TODO el saldo hoy: un retiro, con su costo de 4 US$ (aunque no llegue a 200). Es el "dinero para depositar" de PayPal.
        nowCostUsd: t.balanceUsd > 0 ? w.fee : 0, nowPen: t.balanceUsd > w.fee ? r2((t.balanceUsd - w.fee) * w.rate) : 0 };
}

export function solesPocket(rows = []) {
    const t = { count: 0, grossPen: 0, netPen: 0, byMethod: {} };
    for (const r of rows) {
        if (r.status !== 'confirmed') continue;
        let net = null; let gross = null;
        if (r.currency === 'PEN') { net = num(r.net); gross = num(r.gross) ?? net; } else if (r.currency === 'ARS') { net = num(r.settled_pen); gross = net; }
        if (net === null) continue;
        t.count += 1; t.netPen = r2(t.netPen + net); t.grossPen = r2(t.grossPen + gross);
        t.byMethod[r.method] = r2((t.byMethod[r.method] || 0) + net);
    }
    return t;
}

// Resumen de bolsillos y de bruto vs neto REAL en soles (después de comisiones de PayPal y del retiro).
// Si se pasa `allPaypal` (el bolsillo de PayPal desde el inicio), el costo de retiro de ese saldo se reparte en proporción entre los pagos de `rows`
// (así el neto de un solo mes también descuenta la previsión, aunque ese mes solo no llegue a 120 US$).
export function pockets(rows = [], bankPen = 0, w = PAYPAL_WITHDRAW_DEFAULT, expensesPen = 0, allPaypal = null, withdrawals = [], openingUsd = 0) {
    const paypal = paypalPocket(rows, w, withdrawals, openingUsd);
    const soles = solesPocket(rows);
    let ppEst = paypal.estPen;
    if (allPaypal && allPaypal.balanceUsd > 0) {
        const costUsd = allPaypal.withdrawCostUsd + allPaypal.provisionUsd;
        ppEst = r2(paypal.balanceUsd * w.rate - costUsd * w.rate * (paypal.balanceUsd / allPaypal.balanceUsd));
    }
    const grossPen = r2(paypal.grossUsd * w.rate + soles.grossPen);
    const netPen = r2(ppEst + soles.netPen);
    return { bankPen: r2(bankPen), paypal, soles, real: { grossPen, netPen, lostPen: r2(grossPen - netPen), resultPen: r2(netPen - expensesPen) } };
}

// Ingresos por día (hora de Lima), en soles reales aproximados: sirve para el mapa de calor.
export function byDay(rows = [], rate = PAYPAL_WITHDRAW_DEFAULT.rate) {
    const m = new Map();
    for (const r of rows) {
        if (r.status !== 'confirmed') continue;
        let pen = null;
        if (r.currency === 'PEN') pen = num(r.net); else if (r.currency === 'ARS') pen = num(r.settled_pen); else if (r.currency === 'USD') { const n = num(r.net); pen = n === null ? null : n * rate; }
        if (pen === null) continue;
        const d = new Date(new Date(r.occurred_at).getTime() - 5 * 3600000).toISOString().slice(0, 10);
        const x = m.get(d) || { date: d, count: 0, pen: 0 }; x.count += 1; x.pen = r2(x.pen + pen); m.set(d, x);
    }
    return [...m.values()].sort((a, b) => a.date.localeCompare(b.date));
}

// ─── Saldos que se mueven solos ───────────────────────────────────────────────────────────────────────────────
// SALDO YAPE y BANCO son fotos que tú anotas (con su fecha y hora). Desde esa foto, lo nuevo se suma o se resta solo:
//   Yape  = foto + cobros en soles nuevos (Yape, Binance, pesos ya confirmados) + retiros de PayPal que llegaron a Yape/Ligo − gastos nuevos − envíos al banco nuevos (con su comisión)
//   Banco = foto + envíos al banco nuevos + retiros de PayPal que fueron directo al banco
// Un gasto anotado por adelantado (con fecha de mañana o después) no baja el saldo hasta que llega ese día: mientras tanto sale en "upcoming".
// Lo que ya pasó antes de la foto no se vuelve a contar. Sin hora guardada, la foto vale hasta el final de su día (hora de Lima).
const endOfDayLima = (date) => (date ? Date.parse(`${date}T23:59:59-05:00`) : 0);
const snapAt = (snap) => (snap && snap.at && !Number.isNaN(Date.parse(snap.at)) ? Date.parse(snap.at) : endOfDayLima(snap && snap.as_of));
export function liveBalances({ income = [], expenses = [], transfers = [], withdrawals = [], yape = null, bank = null, now = Date.now() } = {}) {
    const afterYape = snapAt(yape); const afterBank = snapAt(bank);
    const newer = (t, since) => (t.at ? Date.parse(t.at) > since : endOfDayLima(t.date) > since);
    const sales = solesPocket(income.filter((r) => r.occurred_at && Date.parse(r.occurred_at) > afterYape));
    // El gasto sale del saldo cuando se anota o, si es por adelantado, al empezar su día (hora de Lima)
    const leavesAt = (e) => Math.max(Date.parse(e.created_at), e.spent_at ? Date.parse(`${String(e.spent_at).slice(0, 10)}T00:00:00-05:00`) : 0);
    const newSpending = expenses.filter((e) => e.created_at && leavesAt(e) > afterYape);
    const total = (list) => r2(list.reduce((a, e) => a + (num(e.amount_pen) || 0), 0));
    const upcoming = newSpending.filter((e) => leavesAt(e) > now && leavesAt(e) > Date.parse(e.created_at));
    const spentNew = total(newSpending.filter((e) => !upcoming.includes(e)));
    // Un envío al banco puede tener comisión: de Yape/Ligo sale lo enviado MÁS la comisión; al banco llega solo lo enviado.
    const sentYape = r2(transfers.filter((t) => newer(t, afterYape)).reduce((a, t) => a + (num(t.pen) || 0) + (num(t.fee) || 0), 0));
    const sentBank = r2(transfers.filter((t) => newer(t, afterBank)).reduce((a, t) => a + (num(t.pen) || 0), 0));
    // Retiros de PayPal: los soles llegan a Yape/Ligo (lo normal: ahí se juntan y luego pasas al banco) o directo al banco.
    const toYape = (t) => (t.to || 'yape') === 'yape';
    const wYape = r2((withdrawals || []).filter((t) => toYape(t) && newer(t, afterYape)).reduce((a, t) => a + (num(t.pen) || 0), 0));
    const wBank = r2((withdrawals || []).filter((t) => !toYape(t) && newer(t, afterBank)).reduce((a, t) => a + (num(t.pen) || 0), 0));
    const hasYape = yape && num(yape.pen) !== null;
    return {
        yape: { base: hasYape ? num(yape.pen) : null, newSales: sales.netPen, newFromPaypal: wYape, newSpent: spentNew, upcomingPen: total(upcoming), upcoming: upcoming.map((e) => ({ date: String(e.spent_at).slice(0, 10), pen: num(e.amount_pen) || 0, category: e.category || null, note: e.note || null })), newSent: sentYape, now: hasYape ? r2(num(yape.pen) + sales.netPen + wYape - spentNew - sentYape) : null },
        bank: { base: num(bank && bank.pen) ?? 0, newSent: r2(sentBank + wBank), newFromPaypal: wBank, now: r2((num(bank && bank.pen) ?? 0) + sentBank + wBank) }
    };
}

// ─── Meta del mes (en soles, ventas netas): mínimo ≈ US$ 1.000, intermedia y la mejor ──────────────────────────
export const GOALS_DEFAULT = { min: 3500, mid: 4000, top: 5000 };
export function goalProgress(salesNetPen, goals = GOALS_DEFAULT) {
    const v = r2(salesNetPen);
    const level = v >= goals.top ? 'top' : v >= goals.mid ? 'mid' : v >= goals.min ? 'min' : 'none';
    return { salesNetPen: v, goals, level, pct: Math.min(100, Math.round((v / goals.top) * 100)), missing: { min: r2(Math.max(0, goals.min - v)), mid: r2(Math.max(0, goals.mid - v)), top: r2(Math.max(0, goals.top - v)) } };
}

// ─── Ventana de la meta ──────────────────────────────────────────────────────────────────────────────────────────
// Normalmente es el mes. Pero el conteo empezó los últimos días de un mes (31 oct): ese dinero ya entró a tu cuenta, así que cuenta
// en la meta del mes siguiente (noviembre) y no se muestra en la del mes anterior. Solo aplica si el conteo arrancó en los últimos 7 días del mes.
export function goalWindow(month, startAt = START_AT_DEFAULT) {
    const r = monthRange(month);
    const startMonth = limaMonth(startAt);
    const nextFrom = Date.parse(monthRange(startMonth).to);
    const days = (nextFrom - Date.parse(startAt)) / 86400000;
    const stub = days > 0 && days <= 7 ? Math.round(days) : 0;
    if (stub && r.month === startMonth) return { month: r.month, from: r.from, to: r.to, stubDays: 0, skip: true };
    if (stub && r.month === limaMonth(new Date(nextFrom).toISOString())) return { month: r.month, from: new Date(startAt).toISOString(), to: r.to, stubDays: stub, skip: false };
    return { month: r.month, from: r.from, to: r.to, stubDays: 0, skip: false };
}

// ─── Meta del mes = ventas netas DESPUÉS de todas las comisiones ───────────────────────────────────────────────
// Lo mismo que el "dinero para depositar": PayPal ya sin su comisión y con el costo del retiro (4 US$) repartido en proporción entre
// los cobros de PayPal (los de este mes son una parte del saldo). Yape, Binance y pesos ya confirmados llegan netos.
export function monthNet(rows = [], allPaypal = null, w = PAYPAL_WITHDRAW_DEFAULT) {
    const month = paypalPocket(rows, w, []);
    const soles = solesPocket(rows);
    const total = allPaypal && allPaypal.balanceUsd > 0 ? allPaypal.balanceUsd : 0;
    const share = total > 0 ? Math.min(1, month.balanceUsd / total) : 0;
    const costUsd = total > 0 ? allPaypal.nowCostUsd * share : 0; // el mismo costo que descuenta el "dinero para depositar"
    const paypalPen = r2(month.balanceUsd * w.rate - costUsd * w.rate);
    return { paypalPen, solesPen: soles.netPen, netPen: r2(paypalPen + soles.netPen), paypalUsd: month.balanceUsd, costUsd: r2(costUsd) };
}

// Cuadre: por qué la meta (ventas netas de este mes) no es igual a "dinero del mes total" (lo que tienes + lo que ya mandaste al banco).
//   dinero del mes total = meta + PayPal de antes del mes + ajuste de Yape (saldo que ya tenías antes del mes menos los gastos)
export function cuadre({ netPen, paypalPen, solesPen, yapeNow, paypalNowPen, sentPen = 0, withdrawnPen = 0, withdrawnYapePen = 0 } = {}) {
    if (yapeNow === null || yapeNow === undefined) return null;
    const paypalBefore = r2(paypalNowPen + withdrawnPen - paypalPen); // lo que sigue en PayPal y NO es venta de este mes
    const yapeAdjust = r2(yapeNow + sentPen - solesPen - withdrawnYapePen); // Yape hoy + lo enviado al banco, contra las ventas en soles del mes (sin lo que llegó de PayPal)
    const total = r2(yapeNow + paypalNowPen + sentPen + (withdrawnPen - withdrawnYapePen)); // lo que llegó a Yape ya está en yapeNow
    return { meta: r2(netPen), paypalBefore, yapeAdjust, total, check: r2(netPen + paypalBefore + yapeAdjust) };
}

// Retiro de PayPal: los soles que llegan = (dólares − costo del retiro) × cambio. Si PayPal te dio otro monto, ese es el que vale.
export function withdrawalPen(usd, fee, rate) {
    const u = num(usd) || 0;
    return r2(Math.max(0, u - (num(fee) || 0)) * (num(rate) || 0));
}

// ─── Resumen de un mes ────────────────────────────────────────────────────────────────────────────────────────
export function summarize(rows = [], expenses = [], fx = FX_DEFAULT) {
    const t = { count: 0, grossUsd: 0, feeUsd: 0, netUsd: 0, netPen: 0 };
    const byMethod = new Map();
    const byProduct = new Map();
    const bySource = { auto: 0, manual: 0 };
    const ars = { count: 0, pesos: 0 };
    const noDetail = { count: 0 };
    const cur = { USD: { count: 0, gross: 0, fee: 0, net: 0 }, PEN: { count: 0, net: 0 }, ARS: { count: 0, pesos: 0, settledPen: 0 } };

    for (const r of rows) {
        if (r.status === 'no_detail') { noDetail.count += 1; continue; }
        if (r.status === 'pending_review') { if (r.currency === 'ARS') { ars.count += 1; ars.pesos = r2(ars.pesos + (num(r.gross) || 0)); } continue; } // solo los pesos argentinos esperan el depósito
        const netUsd = usdOf(r, fx, 'net');
        if (netUsd === null) continue;
        const grossUsd = usdOf(r, fx, 'gross') ?? netUsd;
        const feeUsd = r.currency === 'USD' ? r2(num(r.fee) || 0) : r2((num(r.fee) || 0) / fx);
        t.count += 1; t.grossUsd = r2(t.grossUsd + grossUsd); t.feeUsd = r2(t.feeUsd + feeUsd); t.netUsd = r2(t.netUsd + netUsd);
        t.netPen = r2(t.netPen + (r.currency === 'PEN' ? num(r.net) || 0 : r.currency === 'ARS' ? num(r.settled_pen) || 0 : netUsd * fx));
        if (r.currency === 'USD') { cur.USD.count += 1; cur.USD.gross = r2(cur.USD.gross + (num(r.gross) || 0)); cur.USD.fee = r2(cur.USD.fee + (num(r.fee) || 0)); cur.USD.net = r2(cur.USD.net + (num(r.net) || 0)); }
        else if (r.currency === 'ARS') { cur.ARS.count += 1; cur.ARS.pesos = r2(cur.ARS.pesos + (num(r.gross) || 0)); cur.ARS.settledPen = r2(cur.ARS.settledPen + (num(r.settled_pen) || 0)); }
        else { cur.PEN.count += 1; cur.PEN.net = r2(cur.PEN.net + (num(r.net) || 0)); }
        if (r.by_willie) bySource.manual += 1; else bySource.auto += 1;
        const m = byMethod.get(r.method) || { method: r.method, label: METHOD_LABEL[r.method] || r.method, count: 0, netUsd: 0 };
        m.count += 1; m.netUsd = r2(m.netUsd + netUsd); byMethod.set(r.method, m);
        const pk = r.product || 'Sin nombre';
        const p = byProduct.get(pk) || { product: pk, count: 0, netUsd: 0 };
        p.count += 1; p.netUsd = r2(p.netUsd + netUsd); byProduct.set(pk, p);
    }

    const spent = { totalPen: 0, byCategory: EXPENSE_CATEGORIES.map((c) => ({ category: c, totalPen: 0, count: 0 })) };
    for (const e of expenses) {
        const amount = num(e.amount_pen) || 0;
        spent.totalPen = r2(spent.totalPen + amount);
        const c = spent.byCategory.find((x) => x.category === e.category);
        if (c) { c.totalPen = r2(c.totalPen + amount); c.count += 1; }
    }

    const resultPen = r2(t.netPen - spent.totalPen);
    return {
        fx, income: { ...t, byCurrency: cur, bySource },
        byMethod: [...byMethod.values()].sort((a, b) => b.netUsd - a.netUsd),
        byProduct: [...byProduct.values()].sort((a, b) => b.netUsd - a.netUsd),
        pendingArs: ars, noDetail, expenses: spent,
        result: { pen: resultPen, usd: r2(resultPen / fx) }
    };
}

// ─── Lo que informa PayPal al cobrar ──────────────────────────────────────────────────────────────────────────
// En el marketplace cada productor cobra en su propia parte del pedido (reference_id "payee_<id 8>_xxxx").
// La respuesta de captura de PayPal a veces NO trae "payee": entonces se mira el reference_id, y si no es tu parte, no cuenta.
const ownUnit = (unit) => {
    const payee = unit?.payee;
    if (payee && (payee.merchant_id || payee.email_address)) {
        return payee.merchant_id === MAIN_MERCHANT_ID || String(payee.email_address || '').toLowerCase() === MAIN_MERCHANT_EMAIL;
    }
    const ref = /^payee_(.{1,8})_/.exec(String(unit?.reference_id || ''));
    if (ref) return ref[1] === MAIN_MERCHANT_ID.slice(0, 8);
    return true; // pedidos de un solo cobrador (tienda, promos, Coca-Cola): todo es tuyo
};

// Si una parte del cobro es de un socio (Coca-Cola), el neto es solo lo que te queda a ti.
const ownNet = (net, partnerOwed) => (net === null ? null : r2(net - (num(partnerOwed) || 0)));

// Orden de PayPal ya capturada → una fila por cobro que llegó a tu cuenta (las partes de otros productores no cuentan).
export function paypalCaptureRows(result, ctx = {}) {
    const rows = [];
    for (const unit of result?.purchase_units || []) {
        if (!ownUnit(unit)) continue;
        for (const cap of unit.payments?.captures || []) {
            if (String(cap.status).toUpperCase() !== 'COMPLETED') continue;
            const b = cap.seller_receivable_breakdown || {};
            const gross = num(b.gross_amount?.value ?? cap.amount?.value);
            const fee = num(b.paypal_fee?.value);
            const net = num(b.net_amount?.value);
            rows.push({
                source: ctx.source || 'paypal', ref: String(cap.id), occurred_at: cap.create_time || new Date().toISOString(),
                email: String(ctx.email || result?.payer?.email_address || '').toLowerCase() || null,
                product: ctx.product || null, product_id: ctx.productId ?? null, method: 'paypal', currency: String(cap.amount?.currency_code || 'USD').toUpperCase(),
                gross, fee, net: ownNet(net ?? (gross !== null && fee !== null ? r2(gross - fee) : null), ctx.partnerOwed),
                status: 'confirmed', verified: true, by_willie: false, note: ctx.partnerOwed ? `${ctx.note ? `${ctx.note} · ` : ''}Incluye ${ctx.partnerOwed} US$ del socio a pagar` : (ctx.note || null), order_id: ctx.orderId ?? null
            });
        }
    }
    return rows;
}

// Evento PAYMENT.SALE.COMPLETED de PayPal (respaldo del webhook cuando el cliente cerró la pestaña antes de confirmar).
// Sale del aviso, no de una consulta a PayPal: queda sin verificar hasta que lo verifiques en el CRM.
export function paypalSaleEventRow(resource, ctx = {}) {
    if (!resource?.id) return null;
    const gross = num(resource.amount?.total ?? resource.amount?.value);
    const fee = num(resource.transaction_fee?.value);
    if (gross === null) return null;
    return {
        source: 'paypal', ref: String(resource.id), occurred_at: resource.create_time || new Date().toISOString(), email: String(ctx.email || '').toLowerCase() || null,
        product: ctx.product || null, product_id: ctx.productId ?? null, method: 'paypal', currency: String(resource.amount?.currency || resource.amount?.currency_code || 'USD').toUpperCase(),
        gross, fee, net: fee === null ? null : r2(gross - fee), status: 'confirmed', verified: false, by_willie: false, note: 'Anotado por el aviso de PayPal', order_id: ctx.orderId ?? null
    };
}

// Pago aprobado de Mercado Pago (Yape) → una fila en soles con el neto que MP informa.
export function mercadoPagoRow(payment, ctx = {}) {
    if (!payment || String(payment.status) !== 'approved' || payment.id === undefined || payment.id === null) return null;
    if (String(payment.id).startsWith('TEST_MP_')) return null; // pagos de simulación nunca son dinero real
    const gross = num(payment.transaction_amount);
    const fee = r2((payment.fee_details || []).filter((f) => !f.fee_payer || f.fee_payer === 'collector').reduce((a, f) => a + (num(f.amount) || 0), 0));
    const reported = num(payment.transaction_details?.net_received_amount);
    const net = reported ?? (gross !== null ? r2(gross - fee) : null);
    return {
        source: ctx.source || 'yape_web', ref: String(payment.id), occurred_at: payment.date_approved || payment.date_created || new Date().toISOString(),
        email: String(ctx.email || payment.payer?.email || '').toLowerCase() || null, product: ctx.product || null, product_id: ctx.productId ?? null,
        method: 'yape', currency: String(payment.currency_id || 'PEN').toUpperCase(), gross, fee: fee || null, net,
        status: 'confirmed', verified: true, by_willie: false, note: ctx.note || null, order_id: ctx.orderId ?? null
    };
}

// ─── Depósito en soles que confirma pagos en pesos argentinos ─────────────────────────────────────────────────
// Los soles se reparten entre los pagos en proporción a sus pesos; el último absorbe el redondeo para que sumen exacto.
export function allocateSettlement(pending = [], totalPen) {
    const total = r2(totalPen);
    const rows = (pending || []).filter((r) => (num(r.gross) || 0) > 0);
    if (!(total > 0)) return { ok: false, error: 'Escribe los soles que llegaron (mayor que 0).' };
    if (!rows.length) return { ok: false, error: 'No hay pagos en pesos por confirmar.' };
    const pesos = rows.reduce((a, r) => a + Number(r.gross), 0);
    let given = 0;
    const out = rows.map((r, i) => {
        const part = i === rows.length - 1 ? r2(total - given) : r2((total * Number(r.gross)) / pesos);
        given = r2(given + part);
        return { id: r.id, settled_pen: part };
    });
    return { ok: true, allocations: out, pesos: r2(pesos) };
}
