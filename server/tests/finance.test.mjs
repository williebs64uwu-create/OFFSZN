// Finanzas del CRM: reglas de moneda, resumen del mes y lectura de lo que informan PayPal y Mercado Pago. Sin red.
//   node --test tests/finance.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeManualIncome, summarize, usdOf, paypalCaptureRows, mercadoPagoRow, monthRange, limaMonth, allocateSettlement, FX_DEFAULT } from '../src/shared/store/finance.js';

test('despacho manual: dólares = lo que te dieron (PayPal), soles = neto (Yape), pesos argentinos = pendiente', () => {
    const usd = normalizeManualIncome({ serial: 'EASY-FULL-AAAA', currency: 'USD', amount: 17, email: 'A@B.com', product: 'Easy Mix' }).row;
    assert.deepEqual([usd.method, usd.currency, usd.gross, usd.fee, usd.net, usd.status, usd.by_willie, usd.email], ['paypal', 'USD', 17, 1.22, 15.78, 'confirmed', true, 'a@b.com']);   // dólares por PayPal: con su comisión estimada
    const pen = normalizeManualIncome({ serial: 'K2', currency: 'PEN', amount: 65 }).row;
    assert.deepEqual([pen.method, pen.gross, pen.net, pen.status], ['yape', 65, 65, 'confirmed']);
    const ars = normalizeManualIncome({ serial: 'K3', currency: 'ARS', amount: 15000 }).row;
    assert.deepEqual([ars.method, ars.gross, ars.net, ars.status], ['mp_argentina', 15000, null, 'pending_review']);
    assert.equal(normalizeManualIncome({ serial: 'K4', currency: 'PEN', amount: 38, method: 'binance' }).row.method, 'binance'); // se puede cambiar el método
});

test('despacho manual: nunca se inventa un monto; "sin dato" queda marcado para revisar', () => {
    const nd = normalizeManualIncome({ serial: 'K5', noDetail: true }).row;
    assert.deepEqual([nd.status, nd.gross, nd.net], ['no_detail', null, null]);
    for (const bad of [{ serial: 'K', currency: 'USD', amount: 0 }, { serial: 'K', currency: 'USD', amount: 'abc' }, { serial: 'K', currency: 'EUR', amount: 5 }, { serial: '', currency: 'USD', amount: 5 }, { serial: 'K', amount: 5 }]) {
        assert.equal(normalizeManualIncome(bad).ok, false, JSON.stringify(bad));
    }
});

test('solo registrar: sin clave, referencia propia y única, fecha pasada permitida, futura no', () => {
    const now = new Date('2026-11-03T03:00:00Z');
    const a = normalizeManualIncome({ registerOnly: true, product: 'STAR CHAIN', currency: 'PEN', amount: 120, method: 'yape', occurredAt: '2026-11-03T02:00:00Z' }, now);
    assert.equal(a.ok, true);
    assert.deepEqual([a.row.source, a.row.currency, a.row.gross, a.row.net, a.row.status, a.row.by_willie, a.row.method, a.row.occurred_at], ['manual', 'PEN', 120, 120, 'confirmed', true, 'yape', '2026-11-03T02:00:00.000Z']);
    assert.match(a.row.ref, /^REG-/);
    assert.notEqual(a.row.ref, normalizeManualIncome({ registerOnly: true, product: 'STAR CHAIN', currency: 'PEN', amount: 120 }, now).row.ref); // dos registros iguales no se pisan
    assert.equal(normalizeManualIncome({ registerOnly: true, currency: 'PEN', amount: 120 }, now).ok, false); // sin producto
    assert.equal(normalizeManualIncome({ registerOnly: true, product: 'X', currency: 'PEN', amount: 120, occurredAt: '2026-11-04T00:00:00Z' }, now).ok, false); // futura
    assert.equal(normalizeManualIncome({ currency: 'PEN', amount: 120, product: 'X' }, now).ok, false); // el despacho de siempre sigue pidiendo la clave
});

test('meses en hora de Lima: el 31 oct a las 23:00 en Lima sigue siendo octubre aunque en UTC ya sea noviembre', () => {
    assert.equal(limaMonth('2026-11-01T04:00:00Z'), '2026-10');
    assert.equal(limaMonth('2026-11-01T05:00:00Z'), '2026-11');
    assert.deepEqual(monthRange('2026-10'), { month: '2026-10', from: '2026-10-01T05:00:00.000Z', to: '2026-11-01T05:00:00.000Z' });
    assert.equal(monthRange('2026-12').to, '2027-01-01T05:00:00.000Z');
});

const row = (o) => ({ status: 'confirmed', by_willie: false, fee: null, ...o });

test('resumen: bruto, comisión, neto y resultado; los pesos argentinos y "sin dato" no suman', () => {
    const rows = [
        row({ currency: 'USD', method: 'paypal', product: 'Easy Mix', gross: 17, fee: 1.0, net: 16 }),
        row({ currency: 'USD', method: 'paypal', product: 'Easy Mix', gross: 25, fee: 1.5, net: 23.5 }),
        row({ currency: 'PEN', method: 'yape', product: 'Easy Pitch', gross: 33.7, net: 33.7, by_willie: true }),
        row({ currency: 'ARS', method: 'mercadopago', product: 'Vocal Preset', gross: 15000, net: null, status: 'pending_review', by_willie: true }),
        row({ currency: 'USD', method: 'otro', gross: null, net: null, status: 'no_detail', by_willie: true })
    ];
    const s = summarize(rows, [{ category: 'GASEOSA', amount_pen: 5 }, { category: 'COMIDA RÁPIDA', amount_pen: 20 }], 3.37);
    assert.equal(s.income.count, 3);
    assert.equal(s.income.netUsd, 16 + 23.5 + 10);          // 33.7 soles ÷ 3.37 = 10 US$
    assert.equal(s.income.grossUsd, 17 + 25 + 10);
    assert.equal(s.income.feeUsd, 2.5);
    assert.equal(s.income.netPen, Math.round((33.7 + 39.5 * 3.37) * 100) / 100); // soles netos + dólares netos × 3.37
    assert.deepEqual([s.pendingArs.count, s.pendingArs.pesos, s.noDetail.count], [1, 15000, 1]);
    assert.equal(s.expenses.totalPen, 25);
    assert.equal(s.expenses.byCategory.find((c) => c.category === 'GASEOSA').totalPen, 5);
    assert.equal(s.result.pen, Math.round((s.income.netPen - 25) * 100) / 100);
    assert.equal(s.income.bySource.manual, 1);
    assert.equal(s.byProduct[0].product, 'Easy Mix');
    assert.equal(usdOf(rows[3]), null);
    assert.equal(FX_DEFAULT, 3.37);
});

test('PayPal: una fila por cobro con bruto, comisión y neto reales; la parte de otros productores no cuenta', () => {
    const result = {
        payer: { email_address: 'Cliente@Correo.com' },
        purchase_units: [
            { payee: { merchant_id: 'MXV5F6X8JXG4S' }, payments: { captures: [{ id: 'CAP1', status: 'COMPLETED', create_time: '2026-10-31T20:00:00Z', amount: { currency_code: 'USD', value: '17.00' }, seller_receivable_breakdown: { gross_amount: { value: '17.00' }, paypal_fee: { value: '1.03' }, net_amount: { value: '15.97' } } }] } },
            { payee: { merchant_id: 'OTRO', email_address: 'otro@x.com' }, payments: { captures: [{ id: 'CAP2', status: 'COMPLETED', amount: { currency_code: 'USD', value: '30.00' } }] } },
            { payments: { captures: [{ id: 'CAP3', status: 'PENDING', amount: { currency_code: 'USD', value: '9.00' } }] } }
        ]
    };
    const rows = paypalCaptureRows(result, { product: 'Easy Mix', productId: 899, orderId: 2300 });
    assert.equal(rows.length, 1);
    assert.deepEqual([rows[0].ref, rows[0].gross, rows[0].fee, rows[0].net, rows[0].verified, rows[0].email, rows[0].order_id], ['CAP1', 17, 1.03, 15.97, true, 'cliente@correo.com', 2300]);
});

test('Mercado Pago (Yape): soles con el neto que informa MP; un pago no aprobado no se anota', () => {
    const r = mercadoPagoRow({ id: 184149112479, status: 'approved', currency_id: 'PEN', transaction_amount: 65, date_approved: '2026-10-31T18:00:00Z', fee_details: [{ fee_payer: 'collector', amount: 2.5 }], transaction_details: { net_received_amount: 62.5 } }, { email: 'A@b.com', product: 'Easy Mix', productId: 899 });
    assert.deepEqual([r.ref, r.currency, r.gross, r.fee, r.net, r.method, r.email], ['184149112479', 'PEN', 65, 2.5, 62.5, 'yape', 'a@b.com']);
    assert.equal(mercadoPagoRow({ id: 1, status: 'rejected', transaction_amount: 65 }), null);
    // sin neto informado: bruto menos comisión
    assert.equal(mercadoPagoRow({ id: 2, status: 'approved', transaction_amount: 38, fee_details: [{ fee_payer: 'collector', amount: 1.5 }] }).net, 36.5);
});

test('pesos argentinos: cuentan solo cuando llegan los soles; el depósito se reparte exacto entre los pagos', () => {
    const pending = [{ id: 'a', gross: 15000 }, { id: 'b', gross: 30000 }, { id: 'c', gross: 15000 }];
    const out = allocateSettlement(pending, 100);
    assert.deepEqual(out.allocations.map((a) => a.settled_pen), [25, 50, 25]);
    const odd = allocateSettlement([{ id: 'a', gross: 1 }, { id: 'b', gross: 1 }, { id: 'c', gross: 1 }], 100); // 33.33 + 33.33 + 33.34
    assert.equal(odd.allocations.reduce((a, x) => a + x.settled_pen, 0).toFixed(2), '100.00');
    assert.equal(allocateSettlement([], 100).ok, false);
    assert.equal(allocateSettlement(pending, 0).ok, false);

    const ars = (o) => ({ status: 'pending_review', by_willie: true, currency: 'ARS', method: 'mp_argentina', product: 'Easy Mix', fee: null, net: null, ...o });
    const pend = summarize([ars({ gross: 15000 })], [], 3.37);
    assert.deepEqual([pend.income.count, pend.pendingArs.count, pend.income.netPen], [0, 1, 0]);   // pendiente: no suma
    const done = summarize([ars({ gross: 15000, status: 'confirmed', settled_pen: 101.1 })], [], 3.37);
    assert.deepEqual([done.income.count, done.income.netPen, done.income.netUsd, done.pendingArs.count], [1, 101.1, 30, 0]); // confirmado: 101.1 soles ÷ 3.37 = 30 US$
    assert.equal(done.income.byCurrency.ARS.settledPen, 101.1);
    assert.equal(usdOf(ars({ gross: 15000 })), null);
});

// ─── Bolsillos, retiro de PayPal y servicios ───────────────────────────────────────────────────────────────────
import { paypalPocket, pockets, kindOf, byDay, liveBalances, goalProgress, withdrawalPen, estimatePayPalFee, currencyMismatch, monthNet, cuadre, goalWindow } from '../src/shared/store/finance.js';
const ppRow = (net, fee = 0) => ({ status: 'confirmed', method: 'paypal', currency: 'USD', gross: net + fee, fee, net });
test('PayPal por debajo de 120 US$: solo se convierte a 3,3, sin costo de retiro', () => {
    const p = paypalPocket([ppRow(46.05, 2.95), ppRow(15.78, 1.22)]);
    assert.equal(p.balanceUsd, 61.83); assert.equal(p.blocks, 0); assert.equal(p.withdrawCostUsd, 0); assert.equal(p.provisional, false);
    assert.equal(p.estPen, Math.round(61.83 * 3.3 * 100) / 100); assert.equal(p.remainingUsd, 138.17);
});
test('PayPal entre 120 y 200 US$: se prevé el costo de 4 US$ (previsión, no es retiro real)', () => {
    const p = paypalPocket([ppRow(138.96, 10.37)]);
    assert.equal(p.provisional, true); assert.equal(p.provisionUsd, 4); assert.equal(p.blocks, 0); assert.equal(p.withdrawCostUsd, 0);
    assert.equal(p.estPen, Math.round((138.96 - 4) * 3.3 * 100) / 100);   // ≈ 445,37 (tu demostración: 449,44 con 3,3292)
});
test('PayPal con 200 US$: se descuentan 4 US$ y se cambia a 3,3 (646,80 soles)', () => {
    const p = paypalPocket([ppRow(200)]);
    assert.equal(p.blocks, 1); assert.equal(p.withdrawCostUsd, 4); assert.equal(p.estPen, 646.8);
});
test('PayPal con 250 US$: el retiro cuenta solo por los 200 completos', () => {
    const p = paypalPocket([ppRow(250)]);
    assert.equal(p.estPen, Math.round((196 * 3.3 + 50 * 3.3) * 100) / 100); assert.equal(p.provisional, false);
});
test('Bolsillos: Yape y Binance no pagan retiro; el banco no se mueve', () => {
    const rows = [ppRow(100, 5), { status: 'confirmed', method: 'yape', currency: 'PEN', gross: 50, net: 50 }, { status: 'confirmed', method: 'binance', currency: 'PEN', gross: 45, net: 45 }, { status: 'pending_review', method: 'binance', currency: 'PEN', gross: 85, net: 85 }];
    const k = pockets(rows, 27000, undefined, 3);
    assert.equal(k.bankPen, 27000); assert.equal(k.soles.netPen, 95); assert.equal(k.paypal.balanceUsd, 100);
    assert.equal(k.real.netPen, 330 + 95); assert.equal(k.real.grossPen, Math.round((105 * 3.3 + 95) * 100) / 100); assert.equal(k.real.resultPen, 422);
});
test('Servicios, Payhip y plugins se reconocen por el nombre', () => {
    assert.equal(kindOf({ product: 'MIX Y MASTER' }), 'Servicio');
    assert.equal(kindOf({ product: 'Pago directo BINANCE - MEZCLA, MASTER Y BEAT' }), 'Servicio');
    assert.equal(kindOf({ product: 'Easy Mix' }), 'Plugin');
    assert.equal(kindOf({ product: 'Preset de Omar Courtz (Payhip)' }), 'Payhip');
    assert.equal(kindOf({ product: 'BEAT REMAKE' }), 'Servicio');
});
test('Ingresos por día en hora de Lima', () => {
    const d = byDay([{ status: 'confirmed', currency: 'PEN', net: 50, occurred_at: '2026-11-04T03:03:00Z' }, { status: 'confirmed', currency: 'USD', net: 10, occurred_at: '2026-11-03T20:00:00Z' }]);
    assert.deepEqual(d.map((x) => [x.date, x.pen]), [['2026-11-03', 83]]);
});
test('Un cobro en soles "por revisar" no se confunde con pesos argentinos por confirmar', () => {
    const s = summarize([{ status: 'pending_review', currency: 'PEN', gross: 85, net: 85, method: 'binance' }, { status: 'pending_review', currency: 'ARS', gross: 15000, method: 'mp_argentina' }], [], 3.37);
    assert.equal(s.pendingArs.count, 1); assert.equal(s.pendingArs.pesos, 15000);
});

test('Neto real de un mes: reparte en proporción el costo de retiro del saldo total de PayPal', () => {
    const all = [ppRow(50), ppRow(88.96)];                  // 138,96 en total → previsión de 4 US$
    const allPp = paypalPocket(all);
    const mes = pockets([ppRow(50)], 0, undefined, 0, allPp).real;
    assert.equal(mes.netPen, Math.round((50 * 3.3 - 4 * 3.3 * (50 / 138.96)) * 100) / 100);
});

test('Dinero para depositar: se cambia todo el saldo hoy con un retiro de 4 US$, aunque no llegue a 200', () => {
    const p = paypalPocket([ppRow(138.96, 10.37)], { threshold: 200, fee: 4, rate: 3.3292, provision: 120 });
    assert.equal(p.nowCostUsd, 4); assert.equal(p.nowPen, Math.round((138.96 - 4) * 3.3292 * 100) / 100);   // ≈ 449,31
    assert.equal(paypalPocket([ppRow(2)]).nowPen, 0);      // menos que el costo del retiro: no queda nada
    assert.equal(paypalPocket([]).nowCostUsd, 0);
});

const yapeSnap = { pen: 287.5, as_of: '2026-11-04', at: '2026-11-04T15:50:00Z' };
const bankSnap = { pen: 27000, as_of: '2026-11-02' };
test('Saldos vivos: una venta nueva en Yape sube el saldo de Yape; lo anterior a la foto no se cuenta dos veces', () => {
    const antes = { status: 'confirmed', currency: 'PEN', net: 50, occurred_at: '2026-11-04T03:03:00Z' };
    const nueva = { status: 'confirmed', currency: 'PEN', net: 70, occurred_at: '2026-11-04T20:00:00Z' };
    const k = liveBalances({ income: [antes, nueva], yape: yapeSnap, bank: bankSnap, transfers: [{ date: '2026-11-02', pen: 113 }] });
    assert.equal(k.yape.newSales, 70); assert.equal(k.yape.now, 357.5);
    assert.equal(k.bank.now, 27000);            // los 113 son de antes de la foto del banco
});
test('Saldos vivos: gasto nuevo baja Yape; un envío nuevo baja Yape y sube el banco', () => {
    const k = liveBalances({ expenses: [{ amount_pen: 3, created_at: '2026-11-03T15:38:00Z' }, { amount_pen: 5, created_at: '2026-11-05T12:00:00Z' }],
        transfers: [{ at: '2026-11-05T13:00:00Z', date: '2026-11-05', pen: 200 }], yape: yapeSnap, bank: bankSnap });
    assert.equal(k.yape.newSpent, 5); assert.equal(k.yape.newSent, 200); assert.equal(k.yape.now, 82.5);
    assert.equal(k.bank.now, 27200);
});
test('Saldos vivos: un gasto anotado por adelantado no baja Yape hasta que llega su día', () => {
    const claude = { amount_pen: 86, created_at: '2026-12-26T00:06:51Z', spent_at: '2026-12-26', category: 'SUSCRIPCIÓN IMPORTANTE', note: 'Claude' };
    const comida = { amount_pen: 26, created_at: '2026-12-26T00:04:50Z', spent_at: '2026-12-25' }; // antes de la foto: ya descontada
    const yape = { pen: 1009.34, as_of: '2026-12-25', at: '2026-12-26 00:06:50.019902+00' };
    const hoy = liveBalances({ expenses: [claude, comida], yape, now: Date.parse('2026-12-26T00:20:00Z') }).yape; // 25-dic, 19:20 en Lima
    assert.deepEqual([hoy.now, hoy.newSpent, hoy.upcomingPen], [1009.34, 0, 86]);
    assert.deepEqual(hoy.upcoming, [{ date: '2026-12-26', pen: 86, category: 'SUSCRIPCIÓN IMPORTANTE', note: 'Claude' }]);
    const manana = liveBalances({ expenses: [claude, comida], yape, now: Date.parse('2026-12-26T05:00:00Z') }).yape; // 26-dic, 00:00 en Lima
    assert.deepEqual([manana.now, manana.newSpent, manana.upcomingPen], [923.34, 86, 0]);
    // si vuelve a anotar el saldo antes de pagarlo, el gasto igual sale cuando llega su día
    const refoto = { pen: 1000, as_of: '2026-12-25', at: '2026-12-26T02:00:00Z' };
    assert.equal(liveBalances({ expenses: [claude], yape: refoto, now: Date.parse('2026-12-26T15:00:00Z') }).yape.now, 914);
});
test('Meta del mes: mínimo 3.500, intermedia 4.000, la mejor 5.000', () => {
    assert.equal(goalProgress(707.65).level, 'none'); assert.equal(goalProgress(707.65).missing.min, 2792.35);
    assert.equal(goalProgress(3500).level, 'min'); assert.equal(goalProgress(4200).level, 'mid'); assert.equal(goalProgress(5100).level, 'top'); assert.equal(goalProgress(9000).pct, 100);
});

test('Retiro de PayPal: los dólares bajan, no es pérdida; los soles = (dólares − 4) × cambio', () => {
    assert.equal(withdrawalPen(139, 4, 3.3292), 449.44);          // tu captura de retiro
    const antes = paypalPocket([ppRow(138.96, 10.37)]);
    const despues = paypalPocket([ppRow(138.96, 10.37)], undefined, [{ usd: 138.96 }]);
    assert.equal(antes.balanceUsd, 138.96); assert.equal(despues.balanceUsd, 0); assert.equal(despues.withdrawnUsd, 138.96); assert.equal(despues.nowPen, 0);
    assert.equal(paypalPocket([ppRow(100)], undefined, [{ usd: 250 }]).balanceUsd, 0);   // nunca negativo
});
test('Retiro de PayPal: sube el banco y NO toca Yape', () => {
    const k = liveBalances({ yape: yapeSnap, bank: bankSnap, withdrawals: [{ at: '2026-11-06T12:00:00Z', date: '2026-11-06', usd: 139, pen: 449.44, to: 'bank' }] });
    assert.equal(k.bank.now, 27449.44); assert.equal(k.bank.newFromPaypal, 449.44); assert.equal(k.yape.now, 287.5);
});

// ─── Correo semanal ───────────────────────────────────────────────────────────────────────────────────────────
import { weekStats, renderWeeklyEmail } from '../src/shared/store/weeklyReport.js';
test('Correo semanal: esta semana contra la anterior, lo más vendido y de dónde vino', () => {
    const now = Date.parse('2026-11-09T15:00:00Z');
    const rows = [
        { status: 'confirmed', currency: 'PEN', net: 50, method: 'yape', product: 'Easy Mix', occurred_at: '2026-11-08T03:00:00Z' },
        { status: 'confirmed', currency: 'USD', net: 15.78, method: 'paypal', product: 'Easy Mix', occurred_at: '2026-11-07T20:00:00Z' },
        { status: 'confirmed', currency: 'PEN', net: 100, method: 'yape', product: 'STAR CHAIN', occurred_at: '2026-11-01T20:00:00Z' },   // semana anterior
        { status: 'pending_review', currency: 'ARS', gross: 15000, method: 'mp_argentina', product: 'X', occurred_at: '2026-11-08T10:00:00Z' }  // no suma
    ];
    const w = weekStats(rows, 3.3, now, { yape: 'Yape', paypal: 'PayPal' });
    assert.equal(w.count, 2); assert.equal(w.pen, Math.round((50 + 15.78 * 3.3) * 100) / 100); assert.equal(w.prevPen, 100);
    assert.equal(w.products[0].name, 'Easy Mix'); assert.equal(w.methods[0].method, 'paypal');
});
test('Correo semanal: el HTML trae los números y escapa el texto', () => {
    const goal = { salesNetPen: 707.65, goals: { min: 3500, mid: 4000, top: 5000 }, level: 'none', pct: 14, missing: { min: 2792.35, mid: 3292.35, top: 4292.35 } };
    const { subject, html } = renderWeeklyEmail({ rangeText: 'Del 3 al 9 de noviembre', monthLabel: 'noviembre 2026', available: 736.81, monthTotal: 849.81, sentToBank: 113, bank: 27000, yape: 287.5, paypalUsd: 138.96, paypalNowPen: 449.31, paypalProgress: 0.69, paypalRemainingUsd: 61.04, paypalThreshold: 200,
        goal, projection: 5307, pending: 1, crmUrl: 'https://offszn.lat/crm', week: { pen: 705, count: 10, prevPen: 0, prevCount: 0, avgTicket: 70.5, best: { date: '2026-11-03', pen: 300 }, products: [{ name: '<b>Easy</b> Mix', pen: 300 }], methods: [{ method: 'paypal', label: 'PayPal', pen: 337.65 }] } });
    assert.match(subject, /en mano/); assert.match(html, /736,81|736\.81/); assert.match(html, /27,000\.00|27\.000,00|27,000/); assert.ok(!html.includes('<b>Easy</b> Mix')); assert.match(html, /&lt;b&gt;Easy/);
    assert.match(html, /1 pago por revisar/); assert.match(html, /Abrir mi panel/);
});

test('meta del mes = ventas netas después de TODAS las comisiones y cuadra con el dinero para depositar (datos reales del 5 nov)', () => {
    const w = { threshold: 200, fee: 4, rate: 3.3292, provision: 120 };
    const pp = (net, at) => ({ status: 'confirmed', method: 'paypal', currency: 'USD', net, gross: net, fee: 0, occurred_at: at });
    const pen = (net, method, at) => ({ status: 'confirmed', method, currency: 'PEN', net, gross: net, occurred_at: at });
    const all = [pp(37.54, '2026-10-31T22:24:55Z'), pen(85, 'binance', '2026-11-01T16:07:00Z'), pen(70, 'binance', '2026-11-01T17:47:00Z'), pp(15.78, '2026-11-01T23:01:29Z'), pp(8.66, '2026-11-01T23:07:06Z'), pp(15.15, '2026-11-02T00:17:28Z'), pp(46.05, '2026-11-02T21:24:52Z'),
        pen(120, 'yape', '2026-11-03T03:00:40Z'), pp(15.78, '2026-11-03T22:39:59Z'), pen(45, 'binance', '2026-11-04T00:27:00Z'), pen(50, 'yape', '2026-11-04T03:03:37Z'), pp(9.16, '2026-11-05T00:58:10Z')];
    const nov = all.filter((r) => r.occurred_at >= '2026-11-01T05:00:00Z');
    const pk = paypalPocket(all, w, []);
    const mn = monthNet(nov, pk, w);
    assert.equal(pk.balanceUsd, 148.12); assert.equal(pk.nowPen, 479.8);
    assert.equal(mn.solesPen, 370); assert.equal(mn.paypalPen, 358.2); assert.equal(mn.netPen, 728.2); // PayPal ya con la comisión y su parte del costo de retiro
    const live = liveBalances({ income: all, transfers: [{ date: '2026-11-02', pen: 113 }], yape: { pen: 287.5, at: '2026-11-04T15:50:00Z' }, bank: { pen: 27000, as_of: '2026-11-02' } });
    const c = cuadre({ netPen: mn.netPen, paypalPen: mn.paypalPen, solesPen: mn.solesPen, yapeNow: live.yape.now, paypalNowPen: pk.nowPen, sentPen: 113 });
    assert.equal(live.yape.now + pk.nowPen, 767.3); // dinero para depositar
    assert.deepEqual([c.meta, c.paypalBefore, c.yapeAdjust, c.total], [728.2, 121.6, 30.5, 880.3]); // dinero del mes total
    assert.equal(c.check, c.total); // las piezas suman exacto
    assert.equal(cuadre({ netPen: 1, paypalPen: 1, solesPen: 0, yapeNow: null, paypalNowPen: 0 }), null); // sin saldo de Yape no hay cuadre
});

test('la meta de noviembre cuenta desde el 31 de octubre (inicio del conteo) y octubre no muestra meta', () => {
    const start = '2026-10-31T05:00:00.000Z';
    const nov = goalWindow('2026-11', start);
    assert.deepEqual([nov.from, nov.to, nov.stubDays, nov.skip], ['2026-10-31T05:00:00.000Z', '2026-12-01T05:00:00.000Z', 1, false]);
    assert.equal(goalWindow('2026-10', start).skip, true); // el 31 oct ya está dentro de la meta de noviembre
    const dic = goalWindow('2026-12', start);
    assert.deepEqual([dic.from, dic.stubDays, dic.skip], ['2026-12-01T05:00:00.000Z', 0, false]); // los meses siguientes son normales
    const mitad = goalWindow('2026-12', '2026-11-01T05:00:00.000Z'); // conteo que arranca el día 1: no hay "arranque" que mover
    assert.deepEqual([mitad.from, mitad.skip], ['2026-12-01T05:00:00.000Z', false]);
});

test('meta de noviembre desde el 31 oct = S/ 848.14 y cuadra con el dinero del mes total (US$ 10 de Yan Block ya como Payhip: neto 8.66)', () => {
    const w = { threshold: 200, fee: 4, rate: 3.3292, provision: 120 };
    const pp = (net, at) => ({ status: 'confirmed', method: 'paypal', currency: 'USD', net, gross: net, fee: 0, occurred_at: at });
    const pen = (net, method, at) => ({ status: 'confirmed', method, currency: 'PEN', net, gross: net, occurred_at: at });
    const all = [pp(37.54, '2026-10-31T22:24:55Z'), pen(85, 'binance', '2026-11-01T16:07:00Z'), pen(70, 'binance', '2026-11-01T17:47:00Z'), pp(15.78, '2026-11-01T23:01:29Z'), pp(8.66, '2026-11-01T23:07:06Z'), pp(15.15, '2026-11-02T00:17:28Z'), pp(46.05, '2026-11-02T21:24:52Z'),
        pen(120, 'yape', '2026-11-03T03:00:40Z'), pp(15.78, '2026-11-03T22:39:59Z'), pen(45, 'binance', '2026-11-04T00:27:00Z'), pen(50, 'yape', '2026-11-04T03:03:37Z'), pp(8.66, '2026-11-05T00:58:10Z')];
    const gw = goalWindow('2026-11', '2026-10-31T05:00:00.000Z');
    const rows = all.filter((r) => Date.parse(r.occurred_at) >= Date.parse(gw.from) && Date.parse(r.occurred_at) < Date.parse(gw.to));
    const pk = paypalPocket(all, w, []);
    const mn = monthNet(rows, pk, w);
    assert.equal(pk.balanceUsd, 147.62); assert.equal(pk.nowPen, 478.14);
    assert.deepEqual([mn.paypalPen, mn.solesPen, mn.netPen], [478.14, 370, 848.14]);
    const live = liveBalances({ income: all, transfers: [{ date: '2026-11-02', pen: 113 }], yape: { pen: 287.5, at: '2026-11-04T15:50:00Z' }, bank: { pen: 27000, as_of: '2026-11-02' } });
    const c = cuadre({ netPen: mn.netPen, paypalPen: mn.paypalPen, solesPen: mn.solesPen, yapeNow: live.yape.now, paypalNowPen: pk.nowPen, sentPen: 113 });
    assert.deepEqual([c.meta, c.paypalBefore, c.yapeAdjust, c.total], [848.14, 0, 30.5, 878.64]); // solo queda el saldo de Yape que anotas tú
    assert.equal(live.yape.now + pk.nowPen, 765.64); // dinero para depositar
});

// ─── A dónde llegan los soles del retiro: Yape/Ligo (normal) o directo al banco ────────────────────────────────
test('Retiro que llega a Yape/Ligo: sube Yape (no el banco) y el envío posterior de 1.000 mueve Yape → banco', () => {
    const k = liveBalances({ yape: yapeSnap, bank: bankSnap, withdrawals: [{ at: '2026-11-07T23:21:00Z', date: '2026-11-07', usd: 200, pen: 650.72 }],
        transfers: [{ at: '2026-11-07T23:59:00Z', date: '2026-11-07', pen: 1000 }] });
    assert.equal(k.yape.newFromPaypal, 650.72); assert.equal(k.yape.now, Math.round((287.5 + 650.72 - 1000) * 100) / 100);   // −61,78 si no hubo más ventas
    assert.equal(k.bank.now, 28000);                      // 27.000 + 1.000, NO + 650,72 otra vez
});
test('Retiro directo al banco: sube el banco y no toca Yape', () => {
    const k = liveBalances({ yape: yapeSnap, bank: bankSnap, withdrawals: [{ at: '2026-11-07T23:21:00Z', date: '2026-11-07', usd: 200, pen: 650.72, to: 'bank' }] });
    assert.equal(k.bank.now, 27650.72); assert.equal(k.yape.now, 287.5);
});
test('Cuadre: con retiro a Yape/Ligo, todo suma exacto y no se cuenta dos veces', () => {
    import('../src/shared/store/finance.js').then(({ cuadre }) => {
        const c = cuadre({ netPen: 1243.31, paypalPen: 600, solesPen: 643.31, yapeNow: 93.35, paypalNowPen: 49.34, sentPen: 1113, withdrawnPen: 650.72, withdrawnYapePen: 650.72 });
        assert.equal(c.total, Math.round((93.35 + 49.34 + 1113) * 100) / 100);
        assert.equal(Math.round(c.check * 100), Math.round(c.total * 100));
    });
});

// ─── Comisión de PayPal en cobros anotados a mano, y saldo inicial ─────────────────────────────────────────────
test('La comisión estimada (5,4% + 0,30) coincide con tus cobros reales de PayPal', () => {
    for (const [gross, fee] of [[10, 0.84], [16.33, 1.18], [17, 1.22], [40, 2.46], [49, 2.95]]) assert.equal(estimatePayPalFee(gross), fee, `cobro de ${gross}`);
});
test('Venta manual por PayPal en dólares: la comisión real que escribes manda; si no, se estima y se avisa en la nota', () => {
    const real = normalizeManualIncome({ registerOnly: true, product: 'Preset', currency: 'USD', amount: 10, method: 'paypal', fee: 1.34 }).row;
    assert.deepEqual([real.gross, real.fee, real.net], [10, 1.34, 8.66]); assert.ok(!/ESTIMADA/.test(real.note || ''));
    const est = normalizeManualIncome({ registerOnly: true, product: 'Preset', currency: 'USD', amount: 40, method: 'paypal' }).row;
    assert.deepEqual([est.fee, est.net], [2.46, 37.54]); assert.match(est.note, /ESTIMADA/);
    assert.equal(normalizeManualIncome({ registerOnly: true, product: 'X', currency: 'USD', amount: 10, method: 'paypal', fee: 11 }).ok, false);   // comisión mayor que el cobro
    const sol = normalizeManualIncome({ registerOnly: true, product: 'X', currency: 'PEN', amount: 50 }).row;
    assert.deepEqual([sol.fee, sol.net], [null, 50]);                                                                                          // soles: neto, sin comisión
});
test('Saldo inicial de PayPal: cuenta en el saldo (0,55 US$ que ya tenías) pero no es una venta', () => {
    const rows = [ppRow(100)];
    const sin = paypalPocket(rows); const con = paypalPocket(rows, undefined, [], 0.55);
    assert.equal(sin.balanceUsd, 100); assert.equal(con.balanceUsd, 100.55); assert.equal(con.openingUsd, 0.55);
    assert.equal(con.grossUsd, sin.grossUsd);                         // las ventas no cambian
    assert.equal(paypalPocket(rows, undefined, [{ usd: 100.55 }], 0.55).balanceUsd, 0);
});

// ─── Reglas: cada método cobra en su moneda; clasificación de productos ───────────────────────────────────────
test('Yape en dólares NO se puede anotar (el caso de S/ 140 que salía como US$ 140)', () => {
    const bad = normalizeManualIncome({ serial: 'STAR-FULL-X', currency: 'USD', method: 'yape', amount: 140, product: 'STAR CHAIN' });
    assert.equal(bad.ok, false); assert.match(bad.error, /Yape se cobra en soles/);
    assert.equal(normalizeManualIncome({ registerOnly: true, product: 'X', currency: 'PEN', method: 'paypal', amount: 10 }).ok, false);   // PayPal en soles
    assert.equal(normalizeManualIncome({ registerOnly: true, product: 'X', currency: 'USD', method: 'binance', amount: 20 }).ok, false);  // Binance se anota en soles
    assert.equal(normalizeManualIncome({ serial: 'K', currency: 'PEN', method: 'yape', amount: 140 }).ok, true);
    assert.equal(normalizeManualIncome({ serial: 'K2', currency: 'ARS', amount: 15000 }).row.method, 'mp_argentina');                  // sin método: se elige el de la moneda
    assert.equal(currencyMismatch('yape', 'USD'), true); assert.equal(currencyMismatch('transferencia', 'USD'), false);
});
test('Clasificación: Easy Master y Promo 2x1 son plugins; los presets tienen su etiqueta; los servicios siguen siendo servicios', () => {
    assert.equal(kindOf({ product: 'Promo 2x1 (Easy Mix + Easy Master)' }), 'Plugin');
    assert.equal(kindOf({ product: 'Easy Master' }), 'Plugin');
    assert.equal(kindOf({ product: 'MIX Y MASTER' }), 'Servicio');
    assert.equal(kindOf({ product: 'PRESET PERSONALIZADO' }), 'Servicio');
    assert.equal(kindOf({ product: 'Omar Courtz Vocal Preset + Hades 66 Vocal Preset' }), 'Preset');
    assert.equal(kindOf({ product: 'PRESET DE BAD BUNNY' }), 'Preset');
    assert.equal(kindOf({ product: 'Preset de Omar Courtz (Payhip)' }), 'Payhip');
});

test('Envío al banco con comisión: de Yape/Ligo sale lo enviado + la comisión; al banco llega solo lo enviado', () => {
    const k = liveBalances({ yape: yapeSnap, bank: bankSnap, transfers: [{ at: '2026-11-19T05:08:00Z', date: '2026-11-19', pen: 1000, fee: 3.54 }] });
    assert.equal(k.yape.now, Math.round((287.5 - 1003.54) * 100) / 100);
    assert.equal(k.bank.now, 28000);                       // 27.000 + 1.000, la comisión no llega al banco
});

test('Marketplace: la parte del productor NO se anota como tu venta aunque PayPal no mande "payee" (caso EXTRAÑOS US$ 20 + tu comisión US$ 1)', () => {
    const cap = (id, gross, fee) => ({ id, status: 'COMPLETED', amount: { value: String(gross), currency_code: 'USD' }, seller_receivable_breakdown: { gross_amount: { value: String(gross) }, paypal_fee: { value: String(fee) }, net_amount: { value: String(gross - fee) } } });
    const result = { purchase_units: [
        { reference_id: 'payee_QWERTY12_ab12', payments: { captures: [cap('PROD', 20, 1.38)] } },
        { reference_id: 'payee_MXV5F6X8_cd34', payments: { captures: [cap('MINE', 1, 0.35)] } }
    ] };
    const rows = paypalCaptureRows(result, { product: 'Beat' });
    assert.deepEqual(rows.map((r) => r.ref), ['MINE']);
    // con payee explícito sigue igual; sin reference_id ni payee (tienda/promos) todo es tuyo
    assert.equal(paypalCaptureRows({ purchase_units: [{ payee: { merchant_id: 'OTRO' }, payments: { captures: [cap('X', 5, 0.5)] } }] }).length, 0);
    assert.equal(paypalCaptureRows({ purchase_units: [{ payee: { merchant_id: 'MXV5F6X8JXG4S' }, payments: { captures: [cap('Y', 5, 0.5)] } }] }).length, 1);
    assert.equal(paypalCaptureRows({ purchase_units: [{ reference_id: 'default', payments: { captures: [cap('Z', 17, 1.22)] } }] }).length, 1);
});
