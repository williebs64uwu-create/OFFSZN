/* CRM · Dinero: seis pantallas separadas (Resumen, Ventas, Metas, Banco y Yape, PayPal, Gastos), cada una con una sola tarea. Los datos vienen de un solo lugar: /admin/finance. */
(() => {
    'use strict';
    const C = window.CRM;
    const { $, $$, esc, usd, num, icon, api, toast } = C;

    const pen = (n) => `S/ ${Number(n || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const pen0 = (n) => `S/ ${Math.round(Number(n || 0)).toLocaleString('es-PE')}`;
    const ars = (n) => `$ ${Number(n || 0).toLocaleString('es-AR', { maximumFractionDigits: 2 })} ARS`;
    const money = (n, cur) => (n === null || n === undefined ? '—' : cur === 'PEN' ? pen(n) : cur === 'ARS' ? ars(n) : usd(n));
    const when = (iso) => new Date(iso).toLocaleString('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).replace(',', '');
    const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    const monthLabel = (m) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
    const nowMonth = () => new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 7);
    const today = () => new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);
    // Cifra grande: el símbolo va aparte (gris) y el número recuerda su nombre para que rueden los dígitos al cambiar
    const big = (key, n, cur = 'S/') => `<span class="amt"><span class="amt__cur">${cur}</span><span class="amt__n" data-n="${key}">${(cur === 'S/' ? pen(n) : usd(n)).replace(/^[^0-9-]+/, '')}</span></span>`;
    const src = (k) => `<i class="src src--${k}"></i>`;
    const dayText = (iso) => { const [, m, dd] = iso.split('-').map(Number); return `${dd} de ${MONTHS[m - 1]}`; };
    const rate1 = (n) => String(n).replace('.', ',');
    const PAGE = 10;

    const KIND_CLASS = { 'Por revisar': 'fx-tag--warn' };
    const METHOD_CUR = { yape: 'PEN', binance: 'PEN', paypal: 'USD', mp_argentina: 'ARS' }; // cada método cobra en una sola moneda
    const METHOD_CLASS = { paypal: 'fx-tag--pp', yape: 'fx-tag--yp', binance: 'fx-tag--bn', mp_argentina: 'fx-tag--ar', mercadopago: 'fx-tag--ar' };
    const METHOD_COLOR = { paypal: 'hsl(var(--src-paypal))', yape: 'hsl(var(--src-yape))', binance: 'hsl(var(--src-binance))', mp_argentina: 'hsl(190 80% 40%)', mercadopago: 'hsl(190 80% 40%)' };
    const card = (title, desc, body, extra = '') => `<section class="card ${extra}"><div class="card__head"><div><h2 class="card__title">${title}</h2>${desc ? `<p class="card__desc">${desc}</p>` : ''}</div></div><div class="card__body">${body}</div></section>`;
    const head = (title, desc = '', actions = '') => `<div class="page-head"><div><h1>${title}</h1>${desc ? `<p>${desc}</p>` : ''}</div><div class="row">${actions}</div></div>`;
    const state = { method: 'all', kind: 'all', page: 1 };

    const status = (r) => {
        if (METHOD_CUR[r.method] && r.currency && METHOD_CUR[r.method] !== r.currency) return '<span class="badge badge--warning" title="El método y la moneda no van juntos. Corrígelo para que no se cuente mal.">⚠ Revisar moneda</span>';
        if (r.status === 'no_detail') return '<span class="badge badge--warning">Sin dato · revisar</span>';
        if (r.status === 'pending_review') return r.currency === 'ARS' ? '<span class="badge badge--warning">Pesos por confirmar</span>' : '<span class="badge badge--warning">Por revisar</span>';
        if (r.kind === 'Por revisar') return '<span class="badge badge--warning">Por revisar</span>';
        if (r.by_willie) return '<span class="badge badge--secondary">Acción de Willie</span>';
        return r.verified ? '<span class="badge badge--success">✓ Verificado</span>' : '<span class="badge badge--secondary">Sin verificar</span>';
    };

    // Mapa de calor: filas = lunes a domingo, columnas = semanas del mes. Más verde = más ingresos ese día.
    const heat = (month, days) => {
        const [y, m] = month.split('-').map(Number);
        const total = new Date(y, m, 0).getDate();
        const map = new Map(days.map((x) => [x.date, x]));
        const max = Math.max(1, ...days.map((x) => x.pen));
        const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7; // 0 = lunes
        const weeks = Math.ceil((lead + total) / 7);
        const names = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
        let rows = '';
        for (let r = 0; r < 7; r += 1) {
            let cols = '';
            for (let wk = 0; wk < weeks; wk += 1) {
                const day = wk * 7 + r - lead + 1;
                if (day < 1 || day > total) { cols += '<span class="fx-heat__c fx-l-none"></span>'; continue; }
                const x = map.get(`${month}-${String(day).padStart(2, '0')}`);
                const lvl = !x ? 0 : x.pen >= max * 0.66 ? 3 : x.pen >= max * 0.33 ? 2 : 1;
                cols += `<span class="fx-heat__c fx-l${lvl}" title="${day} de ${MONTHS[m - 1]}: ${x ? `${pen0(x.pen)} · ${x.count} ${x.count === 1 ? 'pago' : 'pagos'}` : 'sin ingresos'}">${day}</span>`;
            }
            rows += `<div class="fx-heat__row"><span class="fx-heat__lab">${names[r]}</span><div class="fx-heat__cols" style="grid-template-columns:repeat(${weeks},1fr)">${cols}</div></div>`;
        }
        return `<div class="fx-heat2">${rows}</div><div class="fx-legend muted small">Menos <i class="fx-heat__c fx-l0"></i><i class="fx-heat__c fx-l1"></i><i class="fx-heat__c fx-l2"></i><i class="fx-heat__c fx-l3"></i> Más · pasa el dedo o el mouse por un día para ver cuánto fue</div>`;
    };

    // Gráfico de barras: ventas de cada día del mes (soles netos aproximados), con el total arriba y las líneas guía
    const barsByDay = (month, days) => {
        const [y, m] = month.split('-').map(Number);
        const total = new Date(y, m, 0).getDate();
        const map = new Map(days.map((x) => [x.date, x]));
        const max = Math.max(1, ...days.map((x) => x.pen));
        const W = innerWidth < 700 ? 340 : 600; const H = 190; const padL = 40; const padB = 20; const plotH = H - padB - 10; const bw = (W - padL) / total;
        const todayKey = today();
        const grid = [0, 0.5, 1].map((f) => { const yy = H - padB - plotH * f; return `<line x1="${padL}" x2="${W}" y1="${yy}" y2="${yy}" class="fx-grid"/><text x="${padL - 6}" y="${yy + 3}" text-anchor="end" class="fx-axis">${f ? pen0(max * f).replace('S/ ', '') : '0'}</text>`; }).join('');
        let out = '';
        for (let d = 1; d <= total; d += 1) {
            const key = `${month}-${String(d).padStart(2, '0')}`;
            const x = map.get(key);
            const h = x ? Math.max(4, (plotH * x.pen) / max) : 0;
            const bx = padL + (d - 1) * bw;
            out += `<g><title>${d} de ${MONTHS[m - 1]}: ${x ? `${pen0(x.pen)} · ${x.count} ${x.count === 1 ? 'pago' : 'pagos'}` : 'sin ingresos'}</title><rect x="${bx + 2}" y="${H - padB - h}" width="${Math.max(3, bw - 5)}" height="${x ? h : 2}" rx="3" class="${x ? `fx-bar${key === todayKey ? ' fx-bar--today' : ''}` : 'fx-bar fx-bar--empty'}"/></g>`;
            if (d === 1 || d % 5 === 0) out += `<text x="${bx + bw / 2}" y="${H - 5}" text-anchor="middle" class="fx-axis">${d}</text>`;
        }
        return `<svg class="fx-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Ventas por día del mes">${grid}${out}</svg>`;
    };

    // Gráfico de línea: ventas acumuladas del mes contra las tres metas
    const goalLine = (month, days, goals, rate) => {
        const [y, m] = month.split('-').map(Number);
        const total = new Date(y, m, 0).getDate();
        const map = new Map(days.map((x) => [x.date, x.pen]));
        const W = innerWidth < 700 ? 340 : 1000; const H = innerWidth < 700 ? 220 : 280; const padL = 46; const padB = 22; const top = Math.max(goals.top * 1.05, 1);
        const X = (d) => padL + ((W - padL - 8) * (d - 1)) / Math.max(1, total - 1);
        const Y = (v) => H - padB - ((H - padB - 10) * v) / top;
        let acc = days.filter((x) => x.date < `${month}-01`).reduce((a, x) => a + x.pen, 0); const pts = []; // lo vendido antes del día 1 (31 oct) ya cuenta en la meta
        const nowDay = month === nowMonth() ? Number(today().slice(8, 10)) : total;
        for (let d = 1; d <= nowDay; d += 1) { acc += map.get(`${month}-${String(d).padStart(2, '0')}`) || 0; pts.push(`${X(d).toFixed(1)},${Y(acc).toFixed(1)}`); }
        const lines = [['min', goals.min, 'Mínimo', 'hsl(var(--muted-foreground))'], ['mid', goals.mid, 'Intermedia', 'hsl(var(--muted-foreground))'], ['top', goals.top, 'La mejor', 'hsl(var(--foreground))']]
            .map(([, v, label, col]) => `<line x1="${padL}" x2="${W - 8}" y1="${Y(v)}" y2="${Y(v)}" stroke="${col}" stroke-dasharray="5 4" stroke-width="1.5"/><text x="${padL - 6}" y="${Y(v) + 4}" text-anchor="end" class="fx-axis">${Math.round(v / 100) / 10}k</text><text x="${W - 10}" y="${Y(v) - 5}" text-anchor="end" class="fx-axis" style="fill:${col}">${label}</text>`).join('');
        const xs = [1, 8, 15, 22, total].map((d) => `<text x="${X(d)}" y="${H - 4}" text-anchor="middle" class="fx-axis">${d}</text>`).join('');
        return `<svg class="fx-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Ventas acumuladas contra las metas">${lines}${xs}<polyline points="${pts.join(' ')}" fill="none" stroke="hsl(var(--success))" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>${pts.length ? `<circle cx="${pts[pts.length - 1].split(',')[0]}" cy="${pts[pts.length - 1].split(',')[1]}" r="5" fill="hsl(var(--success))"/>` : ''}</svg><p class="muted small">La línea verde son tus ventas acumuladas del mes. Las rayas son tus tres metas.</p>`;
    };

    // De dónde vienen las ventas del mes (soles aproximados): una barra partida por método
    const origin = (d, rate) => {
        const sums = {};
        for (const r of d.income) {
            if (r.status !== 'confirmed') continue;
            let v = null;
            if (r.currency === 'PEN') v = Number(r.net); else if (r.currency === 'ARS') v = Number(r.settled_pen); else if (r.currency === 'USD') v = Number(r.net) * rate;
            if (v === null || !Number.isFinite(v)) continue;
            sums[r.method] = (sums[r.method] || 0) + v;
        }
        const list = Object.entries(sums).sort((a, b) => b[1] - a[1]);
        const total = list.reduce((a, [, v]) => a + v, 0) || 1;
        if (!list.length) return '<div class="empty"><p>Todavía no hay ventas este mes.</p></div>';
        const color = (m) => METHOD_COLOR[m] || 'hsl(var(--muted-foreground))';
        return `<div class="split">${list.map(([m, v]) => `<i style="flex:${v / total};background:${color(m)}" title="${esc(d.methods[m] || m)}: ${pen0(v)}"></i>`).join('')}</div>
            <div class="fx-origin">${list.map(([m, v]) => `<div><i class="src" style="background:${color(m)}"></i>${esc(d.methods[m] || m)}<b>${pen0(v)}</b><span class="muted small">${Math.round((v / total) * 100)}%</span></div>`).join('')}</div>`;
    };

    // A este ritmo, ¿cuánto cerrarías el mes? (solo ventas netas del mes en curso)
    const projection = (d) => {
        if (!d.goal || d.month !== nowMonth()) return null;
        const stub = d.goal.stubDays || 0; // el 31 oct también cuenta como día de este conteo
        const day = Number(today().slice(8, 10)) + stub; const [y, m] = d.month.split('-').map(Number); const total = new Date(y, m, 0).getDate() + stub;
        if (day < 3) return null;
        return Math.round((d.goal.salesNetPen / day) * total);
    };

    // Esta semana contra la anterior (7 días cada una, dentro del mes que estás viendo)
    const weekCompare = (d) => {
        const key = (off) => new Date(Date.now() - 5 * 3600000 - off * 86400000).toISOString().slice(0, 10);
        const map = new Map(d.byDay.map((x) => [x.date, x]));
        const sum = (from, to) => { let a = 0; let c = 0; for (let o = from; o <= to; o += 1) { const x = map.get(key(o)); if (x) { a += x.pen; c += x.count; } } return { pen: Math.round(a * 100) / 100, count: c }; };
        return { now: sum(0, 6), before: sum(7, 13) };
    };

    // ─── Carga única y números compartidos ──────────────────────────────────────────────────────────────────────
    async function load(view, token, title, desc) {
        const month = C.state.finMonth || nowMonth();
        if (!view.classList.contains('is-refreshing')) view.innerHTML = `${head(title, 'Cargando…')}<div class="skeleton" style="height:260px"></div>`;
        let d;
        try { d = await api(`/admin/finance?month=${month}`); } catch (e) { view.innerHTML = head(title) + `<div class="alert alert--error">${icon('alert')}<div>${esc(e.message)}</div></div>`; return null; }
        if (token !== C.state.routeToken) return null;
        const s = d.summary; const k = d.pockets; const w = d.settings.withdraw; const pp = k.paypal; const bank = d.settings.bank; const yp = d.settings.yape || {};
        const hasYape = yp.pen !== null && yp.pen !== undefined;
        const lv = d.live || { yape: { now: hasYape ? Number(yp.pen) : null, base: yp.pen, newSales: 0, newSpent: 0, newSent: 0 }, bank: { now: bank.pen, base: bank.pen, newSent: 0 } };
        const yapeNow = hasYape ? lv.yape.now : null;
        const isNow = d.month === nowMonth();
        const paypalPen = d.hand ? d.hand.paypalPen : pp.balanceUsd * w.rate;
        const inHand = (hasYape ? yapeNow : 0) + paypalPen; // lo que tienes hoy fuera del banco, sin retirar nada
        const sentPen = Number(d.transfersPen) || 0;
        const wdPen = Number(d.withdrawalsBankPen) || 0; // retiros que fueron directo al banco
        const wdAllPen = Number(d.withdrawalsPen) || 0; const wdYapePen = Number(d.withdrawalsYapePen) || 0;
        const x = { d, month, s, k, w, pp, bank, yp, hasYape, lv, yapeNow, isNow, paypalPen, inHand, sentPen, wdPen, wdAllPen, wdYapePen, monthTotal: inHand + sentPen + wdPen };
        x.alerts = s.noDetail.count ? `<div class="alert alert--warn">${icon('alert')}<div><b>${s.noDetail.count} ${s.noDetail.count === 1 ? 'despacho' : 'despachos'} sin dato de pago.</b> Revísalos en <a href="#/finanzas-ventas" style="text-decoration:underline">Ventas</a>.</div></div>` : '';
        const step = (n) => { const [y, mm] = d.month.split('-').map(Number); return new Date(Date.UTC(y, mm - 1 + n, 1)).toISOString().slice(0, 7); };
        const [prev, next] = [step(-1), step(1)];
        x.stepper = `<div class="stepper" role="group" aria-label="Mes"><button data-month="${prev}" aria-label="Mes anterior" ${prev < d.settings.startAt.slice(0, 7) ? 'disabled' : ''}>‹</button><b aria-live="polite"><span data-n="mes">${monthLabel(d.month)}</span></b><button data-month="${next}" aria-label="Mes siguiente" ${next > nowMonth() ? 'disabled' : ''}>›</button></div>`;
        x.head = head(title, desc, x.stepper);
        return x;
    }

    // Formularios y botones de cada pantalla: se conectan solo si existen en esa pantalla
    function bind(x) {
        const { d, w } = x;
        const on = (sel, fn) => { const el = $(sel); if (el) el.onsubmit = fn; };
        const submit = (path, method, body, ok) => async (e) => { e.preventDefault(); const f = new FormData(e.target); try { await api(path, { method, body: body(f) }); toast(ok); C.route(); } catch (err) { toast(err.message, 'error'); } };
        $$('[data-month]').forEach((b) => { b.onclick = () => { C.state.finMonth = b.dataset.month; state.page = 1; C.route(); }; });
        $$('[data-go]').forEach((b) => { b.onclick = () => C.go(b.dataset.go); });
        on('#arsForm', async (e) => {
            e.preventDefault(); const f = new FormData(e.target); const ids = f.getAll('ids');
            if (!ids.length) { toast('Marca al menos un pago', 'error'); return; }
            try { const r = await api('/admin/finance/settle-ars', { method: 'POST', body: { ids, label: f.get('label'), pen: f.get('pen'), ref: f.get('ref') } }); toast(r.duplicate ? 'Ese depósito ya estaba aplicado' : `${r.settled} confirmados con ${pen(r.pen)}`); C.route(); } catch (err) { toast(err.message, 'error'); }
        });
        on('#bankForm', submit('/admin/finance/bank', 'PUT', (f) => ({ pen: f.get('pen'), asOf: f.get('asOf') }), 'Saldo actualizado'));
        on('#yapeForm', submit('/admin/finance/yape', 'PUT', (f) => ({ parts: { ligo: f.get('ligo'), binance: f.get('binance'), yape: f.get('yape') }, asOf: f.get('asOf') }), 'Saldos guardados'));
        on('#rateForm', submit('/admin/finance/withdraw-rate', 'PUT', (f) => ({ rate: f.get('rate') }), 'Cambio guardado'));
        on('#transferForm', submit('/admin/finance/bank-transfers', 'POST', (f) => ({ pen: f.get('pen'), date: f.get('date'), note: f.get('note'), fee: f.get('fee') }), 'Envío al banco anotado'));
        on('#expForm', submit('/admin/finance/expenses', 'POST', (f) => ({ category: f.get('category'), amountPen: f.get('amountPen'), spentAt: f.get('spentAt'), note: f.get('note'), ref: f.get('ref') }), 'Gasto guardado'));
        const wf = $('#wdForm');
        if (wf) {
            const calc = () => {
                const usdV = Number($('#wdUsd').value) || 0; const fee = Number($('#wdFee').value) || 0; const rate = Number($('#wdRate').value) || 0;
                const soles = Math.max(0, usdV - fee) * rate;
                $('#wdPen').value = soles ? soles.toFixed(2) : '';
                const bankDest = (document.querySelector('input[name=to]:checked') || {}).value === 'bank';
                $('#wdPreview').innerHTML = soles ? (bankDest ? `PayPal baja <b>${usd(usdV)}</b> → te llegan <b>${pen(soles)}</b> y suben directo a tu banco. Yape no cambia.` : `PayPal baja <b>${usd(usdV)}</b> → te llegan <b>${pen(soles)}</b> a Yape/Ligo. Tu banco sube cuando anotes el envío.`) : '';
            };
            ['#wdUsd', '#wdFee', '#wdRate'].forEach((id) => { $(id).oninput = calc; }); $$('input[name=to]').forEach((r) => { r.onchange = calc; }); calc();
            wf.onsubmit = async (e) => {
                e.preventDefault(); const f = new FormData(wf);
                try { await api('/admin/finance/paypal-withdrawals', { method: 'POST', body: { usd: f.get('usd'), fee: f.get('fee'), rate: f.get('rate'), pen: f.get('pen'), date: f.get('date'), note: f.get('note'), to: f.get('to') } }); toast('Retiro registrado: los dólares bajaron y los soles ya cuentan'); C.route(); } catch (err) { toast(err.message, 'error'); }
            };
        }
        $$('[data-del-wd]').forEach((b) => { b.onclick = async () => { if (!confirm('¿Quitar este retiro? Los dólares vuelven a PayPal y los soles salen del banco.')) return; try { await api(`/admin/finance/paypal-withdrawals/${b.dataset.delWd}`, { method: 'DELETE' }); toast('Retiro quitado'); C.route(); } catch (err) { toast(err.message, 'error'); } }; });
        $$('[data-del-transfer]').forEach((b) => { b.onclick = async () => { if (!confirm('¿Quitar este envío al banco? (no cambia el saldo del banco)')) return; try { await api(`/admin/finance/bank-transfers/${b.dataset.delTransfer}`, { method: 'DELETE' }); toast('Envío quitado'); C.route(); } catch (err) { toast(err.message, 'error'); } }; });
        $$('[data-del-expense]').forEach((b) => { b.onclick = async () => { if (!confirm('¿Quitar este gasto?')) return; try { await api(`/admin/finance/expenses/${b.dataset.delExpense}`, { method: 'DELETE' }); toast('Gasto quitado'); C.route(); } catch (err) { toast(err.message, 'error'); } }; });
        const cat = $('#expCat'); if (cat) cat.onchange = (e) => { $('#expNote').required = e.target.value === 'SUSCRIPCIÓN IMPORTANTE'; };
        const mp = $('#mailPreview');
        if (mp) {
            mp.onclick = async () => {
                try {
                    const res = await fetch('/api/store/admin/finance/weekly-preview', { headers: { 'x-admin-key': C.key.get() } });
                    if (!res.ok) throw new Error('No se pudo armar el correo.');
                    const html = await res.text();
                    const w = window.open('', '_blank');
                    if (w) { w.document.open(); w.document.write(html); w.document.close(); } else toast('Permite las ventanas emergentes para verlo', 'error');
                } catch (err) { toast(err.message, 'error'); }
            };
            $('#mailSend').onclick = async (e) => {
                e.target.disabled = true; $('#mailMsg').textContent = 'Enviando…';
                try { const r = await api('/admin/finance/weekly-send', { method: 'POST', body: {} }); $('#mailMsg').textContent = r.ok ? `Enviado a ${r.sentTo}. Revisa tu bandeja (y spam).` : (r.error || 'No se pudo enviar.'); if (r.ok) toast('Correo enviado'); } catch (err) { $('#mailMsg').textContent = err.message; toast(err.message, 'error'); }
                e.target.disabled = false;
            };
        }
        const su = $('#simUsd');
        if (su) {
            const drawSim = () => {
                const amt = Math.max(0, Number($('#simUsd').value) || 0); const rate = Number($('#simRate').value) || w.rate;
                const net = Math.max(0, amt - w.fee); const soles = net * rate; const pct = amt > 0 ? (w.fee / amt) * 100 : 0;
                const extra = x.hasYape ? x.yapeNow : 0;
                $('#simOut').innerHTML = `
                    <div class="row between"><span>Dólares que retiras</span><b>${usd(amt)}</b></div>
                    <div class="row between muted"><span>Costo del retiro</span><b class="fx-fee">−${usd(amt ? w.fee : 0)}</b></div>
                    <div class="row between"><span>Dólares que te llegan</span><b>${usd(net)}</b></div>
                    <div class="row between muted"><span>Por el cambio de ${rate1(rate)}</span><b></b></div>
                    <div class="row between fx-total"><span>Soles que llegarían</span><b>${pen(soles)}</b></div>
                    <p class="muted small">El retiro te cuesta <b>${rate1(pct.toFixed(1))}%</b> de este monto${amt < w.threshold ? ` (a los ${w.threshold} US$ baja a ${rate1(((w.fee / w.threshold) * 100).toFixed(1))}%)` : ''}.${extra ? ` Con lo que ya tienes en soles (${pen(extra)}) tendrías <b>${pen(extra + soles)}</b>.` : ''}</p>`;
            };
            su.oninput = drawSim; $('#simRate').oninput = drawSim; drawSim();
        }
        if ($('#fxMovs')) drawMovs(d);
    }

    // Movimientos: tabla con filtros y páginas
    function drawMovs(d) {
        const methods = [...new Set(d.income.map((r) => r.method))];
        const kinds = [...new Set(d.income.map((r) => r.kind))];
        const list = d.income.filter((r) => (state.method === 'all' || r.method === state.method) && (state.kind === 'all' || r.kind === state.kind));
        const pages = Math.max(1, Math.ceil(list.length / PAGE));
        state.page = Math.min(state.page, pages);
        const slice = list.slice((state.page - 1) * PAGE, state.page * PAGE);
        const chip = (group, v, label, cur) => `<button class="chip ${cur === v ? 'is-active' : ''}" data-f="${group}" data-v="${esc(v)}">${esc(label)}</button>`;
        $('#fxMovs').innerHTML = card('Movimientos', `${list.length} ${list.length === 1 ? 'movimiento' : 'movimientos'} en ${monthLabel(d.month)} · hora de Lima`, `
            <div class="fx-filters"><div class="chips">${chip('method', 'all', 'Todos los métodos', state.method)}${methods.map((m) => chip('method', m, d.methods[m] || m, state.method)).join('')}</div>
            <div class="chips">${chip('kind', 'all', 'Todo tipo', state.kind)}${kinds.map((x) => chip('kind', x, x, state.kind)).join('')}</div></div>
            ${slice.length ? `<div class="table-wrap"><table class="fx-table"><thead><tr><th>Cuándo</th><th>Producto</th><th>Método</th><th>Bruto</th><th>Comisión</th><th>Neto</th><th>Estado</th><th></th></tr></thead><tbody>${slice.map((r) => `<tr>
                <td class="muted" data-label="Cuándo" style="white-space:nowrap">${esc(when(r.occurred_at))}</td>
                <td data-label="Producto" class="fx-prod">${esc(r.product || 'Sin nombre')} <span class="fx-tag ${KIND_CLASS[r.kind] || ''}">${esc(r.kind)}</span> <button class="fx-edit" data-edit="${esc(r.id)}" data-name="${esc(r.product || '')}" title="Corregir el nombre del producto" aria-label="Corregir el nombre del producto">✎</button><div class="muted small">${esc(r.email || '')}</div></td>
                <td data-label="Método"><span class="fx-tag ${METHOD_CLASS[r.method] || ''}">${esc(d.methods[r.method] || r.method)}</span>${r.method === 'binance' && r.net ? `<div class="muted small">≈ ${(Number(r.net) / (d.settings.binanceRate || 3.46)).toFixed(1)} USDT</div>` : ''}</td>
                <td data-label="Bruto">${money(r.gross, r.currency)}</td><td data-label="Comisión" class="${r.fee ? 'fx-fee' : 'muted'}">${r.fee === null || r.fee === undefined ? '—' : `−${money(r.fee, r.currency)}`}</td>
                <td data-label="Neto"><b class="fx-net">${r.currency === 'ARS' && r.settled_pen !== null && r.settled_pen !== undefined ? pen(r.settled_pen) : money(r.net, r.currency)}</b></td>
                <td data-label="Estado">${status(r)}</td>
                <td class="fx-act" style="white-space:nowrap">${r.method === 'paypal' && !r.by_willie && !r.verified ? `<button class="btn btn--ghost btn--sm" data-verify="${esc(r.id)}">Verificar</button> ` : ''}</td></tr>`).join('')}</tbody></table></div>`
                : '<div class="empty"><p>No hay movimientos con ese filtro.</p></div>'}
            <div class="fx-pager muted small"><span>Mostrando ${slice.length} de ${list.length}</span><span><button class="btn btn--ghost btn--sm" data-pg="-1" ${state.page <= 1 ? 'disabled' : ''}>‹</button> ${state.page} / ${pages} <button class="btn btn--ghost btn--sm" data-pg="1" ${state.page >= pages ? 'disabled' : ''}>›</button></span></div>`);
        $$('#fxMovs [data-f]').forEach((b) => { b.onclick = () => { state[b.dataset.f] = b.dataset.v; state.page = 1; drawMovs(d); }; });
        $$('#fxMovs [data-pg]').forEach((b) => { b.onclick = () => { state.page += Number(b.dataset.pg); drawMovs(d); }; });
        $$('#fxMovs [data-edit]').forEach((b) => {
            b.onclick = async () => {
                const name = window.prompt('¿Qué producto fue? (solo cambia el nombre; los montos no se tocan)', b.dataset.name || '');
                if (name === null) return;
                if (!name.trim()) { toast('Escribe un nombre', 'error'); return; }
                try { await api(`/admin/finance/income/${b.dataset.edit}`, { method: 'PATCH', body: { product: name } }); toast('Producto actualizado'); C.route(); } catch (err) { toast(err.message, 'error'); }
            };
        });
        $$('#fxMovs [data-verify]').forEach((b) => {
            b.onclick = async () => {
                b.disabled = true; b.textContent = 'Consultando…';
                try {
                    const r = await api(`/admin/finance/income/${b.dataset.verify}/verify`, { method: 'POST' });
                    toast(r.verified ? `PayPal lo confirma · neto ${usd(r.net)}` : (r.message || 'PayPal no lo confirma'), r.verified ? undefined : 'error');
                    C.route();
                } catch (err) { toast(err.message, 'error'); b.disabled = false; b.textContent = 'Verificar'; }
            };
        });
    }

    // Meta: cada raya son S/ 100. Las rayas altas marcan el mínimo, la intermedia y la mejor.
    const TICK = 100;
    const goalBar = (g, legend = true) => {
        const n = Math.round(g.goals.top / TICK); const full = Math.floor(g.salesNetPen / TICK); const rest = Math.round(((g.salesNetPen % TICK) / TICK) * 100);
        const marks = [g.goals.min, g.goals.mid, g.goals.top].map((v) => Math.round(v / TICK) - 1);
        const bars = Array.from({ length: n }, (_, i) => `<i class="${i < full ? 'on' : i === full ? 'part' : ''}${marks.includes(i) ? ' mark' : ''}"${i === full ? ` style="--p:${rest}%"` : ''}></i>`).join('');
        const lvl = (name, goal, left) => `<span>${name} <b>${pen0(goal)}</b>${left ? '' : ' ✓'}</span>`;
        return `<div class="ticks" role="img" aria-label="${pen(g.salesNetPen)} de ${pen0(g.goals.top)}">${bars}</div>${legend ? `<div class="ticks__legend">${lvl('Mínimo', g.goals.min, g.missing.min)}${lvl('Intermedia', g.goals.mid, g.missing.mid)}${lvl('La mejor', g.goals.top, g.missing.top)}</div>` : ''}`;
    };
    const goalText = (g) => (g.level === 'none' ? `Faltan ${pen(g.missing.min)} para el mínimo` : g.level === 'min' ? `Faltan ${pen(g.missing.mid)} para la intermedia` : g.level === 'mid' ? `Faltan ${pen(g.missing.top)} para la mejor` : 'Llegaste a la mejor meta');

    // Cuadre: por qué la meta y "dinero del mes total" no son el mismo número. Todo suma exacto (lo calcula el servidor).
    const cuadreCard = (x) => {
        const c = x.d.reconcile;
        if (!c || !x.hasYape) return '';
        const sg = (n) => `${n >= 0 ? '+' : '−'} ${pen(Math.abs(n))}`;
        const row = (label, v, hint, cls = '') => `<div class="fx-cuadre__row ${cls}"><span>${label}<small>${hint}</small></span><b>${v}</b></div>`;
        return `<details class="card fold"><summary>¿Por qué la meta no es igual a tu dinero del mes?</summary><div class="card__body"><p class="muted small" style="margin-bottom:6px">La meta cuenta ventas. Tu dinero del mes cuenta lo que tienes y lo que mandaste al banco, después de gastar.</p><div class="fx-cuadre">
            ${row('Meta: ventas netas', pen(c.meta), 'Después de todas las comisiones')}
            ${Math.abs(c.paypalBefore) >= 0.005 ? row('PayPal', sg(c.paypalBefore), 'Lo que ya tenías ahí de antes, el costo de cada retiro y el cambio real que te dieron') : ''}
            ${row('Yape, Ligo y Binance', sg(c.yapeAdjust), 'El saldo que anotaste, contra las ventas en soles: aquí salen tus gastos')}
            ${row('Dinero del mes', pen(c.total), `${pen(x.inHand)} en mano y ${pen(x.sentPen + x.wdPen)} que ya pasaron al banco`, 'is-total')}</div></div></details>`;
    };
    const dayLabel = (iso) => { const [, m, dd] = new Date(new Date(iso).getTime() - 5 * 3600000).toISOString().slice(0, 10).split('-').map(Number); return `${dd} de ${MONTHS[m - 1]}`; };
    // Estimado de lo que valdrán los pesos argentinos por cobrar (≈ S/ 47,5 por cada $ 25.000, como en noviembre). Solo se muestra aparte: no suma al total real.
    const ARS_PEN_EST = 0.0019;
    const arsEstPen = (d) => Math.round(((d.summary && d.summary.pendingArs && d.summary.pendingArs.pesos) || 0) * ARS_PEN_EST);
    const goalNote = (d) => `<p class="muted small" style="margin-top:12px">Ventas después de todas las comisiones${d.goal.stubDays ? `, contadas desde el ${dayLabel(d.goal.from)}` : ''}.${arsEstPen(d) ? ` Con los pesos argentinos por cobrar (≈ ${pen0(arsEstPen(d))}, estimado) serían ≈ ${pen0(d.goal.salesNetPen + arsEstPen(d))}.` : ''}</p>`;

    // Dónde está lo que tienes en mano. El reparto en soles es el que anotaste; lo que se movió después sale aparte para que siempre sume.
    const placesOf = (x) => {
        const out = [];
        if (x.hasYape) {
            const p = x.yp.parts;
            if (p) {
                out.push(['ligo', 'Ligo', p.ligo], ['binance', 'Binance', p.binance, 'Bitcoin, aproximado'], ['yape', 'Yape', p.yape]);
                const moved = Math.round((x.yapeNow - x.yp.pen) * 100) / 100;
                if (moved) out.push(['bank', 'Desde que lo anotaste', moved, 'Ventas, gastos y envíos']);
            } else out.push(['yape', 'Yape, Ligo y Binance', x.yapeNow]);
        }
        out.push(['paypal', 'PayPal', x.paypalPen, usd(x.pp.balanceUsd)]);
        return out;
    };
    const splitBar = (list) => `<div class="split" aria-hidden="true">${list.filter(([, , v]) => v > 0).map(([k, , v]) => `<i class="src--${k}" style="flex:${v}"></i>`).join('')}</div>`;
    const upcomingText = (x) => {
        const list = (x.lv.yape.upcoming || []);
        if (!list.length) return '';
        const tomorrow = new Date(Date.now() + 19 * 3600000).toISOString().slice(0, 10);
        return list.map((e) => `${e.date === tomorrow ? 'Mañana' : `El ${dayText(e.date)}`} salen <b>${pen(e.pen)}</b> (${esc(String(e.note || e.category || 'gasto').split(' (')[0])}).`).join(' ');
    };

    // ─── Inicio: el panel único con las tarjetas y los gráficos ────────────────────────────────────────────────
    const ACTIONS = [['ventas', 'plus', 'Venta', true], ['finanzas-gastos', 'cart', 'Gasto'], ['finanzas-retiro', 'send', 'Retiro de PayPal'], ['finanzas-envio', 'wallet', 'Envío al banco']];
    const hello = () => { const h = new Date(Date.now() - 5 * 3600000).getUTCHours(); return h < 5 || h >= 19 ? 'Buenas noches' : h < 12 ? 'Buenos días' : 'Buenas tardes'; };
    const homePanel = {
        async render(view, token) {
            const todayText = new Date().toLocaleDateString('es-PE', { timeZone: 'America/Lima', weekday: 'long', day: 'numeric', month: 'long' });
            const x = await load(view, token, `${hello()}, Willie`, todayText);
            if (!x) return;
            const { d, w, lv, sentPen, wdPen, isNow } = x;
            const proj = projection(d); const wk = weekCompare(d); const diff = wk.now.pen - wk.before.pen;
            const places = placesOf(x); const pesos = d.summary.pendingArs;
            const month = MONTHS[Number(d.month.slice(5, 7)) - 1];
            const cell = (go, name, value, foot) => `<button data-go="${go}"><span class="strip__name">${name}</span><span class="strip__v">${value}</span><small>${foot}</small></button>`;
            const feed = feedOf(d).slice(0, 6);
            view.innerHTML = `${x.head}
                <div class="fx-actions">${ACTIONS.map(([k, ic, t, main]) => `<button class="btn ${main ? 'btn--brand' : 'btn--outline'}" data-go="${k}">${icon(ic)} ${t}</button>`).join('')}</div>
                ${x.alerts}
                <section class="card money">
                    <div class="money__side">
                        <h2 class="money__label" style="font-weight:400">Dinero en mano</h2>
                        <div class="money__big">${big('en-mano', x.inHand)}</div>
                        ${splitBar(places)}
                        <div class="places">${places.map(([k, name, v, foot]) => `<button class="place" data-go="${k === 'paypal' ? 'finanzas-paypal' : 'finanzas-banco'}"><span class="place__name">${src(k)}${name}</span><span class="place__v">${big(`lugar-${k}`, v)}</span>${foot ? `<small>${foot}</small>` : ''}</button>`).join('')}</div>
                        <p class="money__note">${x.hasYape ? '' : 'Anota tu saldo en Banco y Yape para ver el total. '}${upcomingText(x)}</p>
                    </div>
                    <div class="money__side">
                        <h2 class="money__label" style="font-weight:400">${isNow ? `Dinero de ${month}` : `Ventas netas de ${month}`}</h2>
                        <div class="money__big">${isNow ? big('del-mes', x.monthTotal) : big('del-mes', d.goal ? d.goal.salesNetPen : 0)}</div>
                        ${isNow ? `<p class="money__note" style="margin:-10px 0 22px"><b>${pen(x.inHand)}</b> en mano y <b>${pen(sentPen + wdPen)}</b> que ya mandaste al banco.</p>` : ''}
                        ${d.goal ? `<div class="money__label" style="margin:auto 0 10px"><span>Meta: ${pen(d.goal.salesNetPen)} en ventas</span><span>${goalText(d.goal)}</span></div>${goalBar(d.goal)}${proj ? `<p class="money__note">A este ritmo cerrarías ${month} en ≈ <b>${pen0(proj)}</b> de ventas.</p>` : ''}` : ''}
                    </div>
                </section>
                <section class="card strip">
                    ${cell('finanzas-banco', `${src('bank')}Banco`, big('banco', lv.bank.now), 'Tu dinero guardado')}
                    ${cell('finanzas-envio', `Enviado al banco en ${month}`, big('enviado', sentPen + wdPen), `${d.transfers.length} ${d.transfers.length === 1 ? 'envío' : 'envíos'}`)}
                    ${pesos.count ? cell('finanzas-ventas', 'Pesos argentinos por cobrar', `≈ ${big('pesos', arsEstPen(d)).replace('.00<', '<')}`, `${ars(pesos.pesos)} en ${pesos.count} ${pesos.count === 1 ? 'pago' : 'pagos'}. Todavía no suman`) : cell('finanzas-ventas', `Ventas de ${month}`, num(d.summary.income.count), 'Ver todas')}
                    ${isNow ? cell('finanzas-ventas', 'Últimos 7 días', big('semana', wk.now.pen), wk.before.pen > 0 ? `<span class="${diff >= 0 ? 'fx-net' : 'fx-fee'}">${diff >= 0 ? '↑' : '↓'} ${pen0(Math.abs(diff))}</span> que los 7 anteriores` : `${wk.now.count} ventas`) : cell('finanzas-gastos', `Gastos de ${month}`, big('gastos', d.summary.expenses.totalPen), 'Ver la lista')}
                </section>
                <div class="grid grid-2">
                    ${card('Ventas por día', `${d.summary.income.count} ventas en ${month}`, barsByDay(d.month, d.byDay))}
                    ${card('Por dónde te pagaron', `Ventas netas de ${month}`, origin(d, w.rate))}
                </div>
                <div class="grid grid-2" style="align-items:start">
                    <section class="card"><div class="card__head"><h2 class="card__title">Últimos movimientos</h2><button class="btn btn--ghost btn--sm" data-go="finanzas-movimientos">Ver todos</button></div><div class="card__body" style="padding-top:6px">${feed.length ? feedHtml(feed) : '<div class="empty"><p>Todavía no hay movimientos este mes.</p></div>'}</div></section>
                    <div class="stack" style="gap:16px">
                        ${cuadreCard(x)}
                        ${card('Correo semanal', d.settings.reportEmail ? `Cada lunes a las 8:00 am te llega cómo vas, a ${esc(d.settings.reportEmail)}.` : 'Todavía no hay un correo guardado.', `<div class="row"><button class="btn btn--outline" id="mailPreview">Ver cómo se ve</button><button class="btn btn--outline" id="mailSend" ${d.settings.reportEmail ? '' : 'disabled'}>Enviármelo ahora</button></div>
                            <p class="muted small" id="mailMsg" style="margin-top:8px"></p>`)}
                    </div>
                </div>`;
            bind(x);
        }
    };

    // ─── 2. Ventas y movimientos ───────────────────────────────────────────────────────────────────────────────
    C.pages['finanzas-ventas'] = {
        async render(view, token) {
            const x = await load(view, token, 'Ventas', 'Cada venta real: bruto (lo que pagó el cliente), comisión y neto (lo que te queda).');
            if (!x) return;
            const { d } = x;
            view.innerHTML = `${x.head}${x.alerts}
                <div id="fxMovs"></div>
                <div class="grid grid-2">
                    ${card('Ventas por día', `${monthLabel(d.month)} · más verde = más ingresos`, heat(d.month, d.byDay))}
                    ${card('De dónde vienen', `${monthLabel(d.month)} · en soles`, origin(d, x.w.rate))}
                </div>
                ${d.pendingArs.length ? card('Pesos argentinos por confirmar', 'Cuando llegan los soles se reparten entre estos pagos. El depósito no se anota como venta nueva.', `<form id="arsForm" class="stack">
                    <div class="table-wrap"><table><thead><tr><th></th><th>Cuándo</th><th>Correo</th><th>Producto</th><th>Pesos</th></tr></thead><tbody>${d.pendingArs.map((r) => `<tr><td><input type="checkbox" name="ids" value="${esc(r.id)}" checked></td><td class="muted">${esc(when(r.occurred_at))}</td><td>${esc(r.email || '—')}</td><td>${esc(r.product || 'Sin nombre')}</td><td><b>${ars(r.gross)}</b></td></tr>`).join('')}</tbody></table></div>
                    <div class="row" style="flex-wrap:wrap"><input class="input" name="label" value="Depósito de Sayko" style="flex:1;min-width:180px"><input class="input" name="pen" type="number" step="0.01" min="0.01" placeholder="Soles que llegaron" required style="width:170px"><input class="input" name="ref" placeholder="N° de operación (Yape)" style="width:190px"></div>
                    <button class="btn btn--brand" type="submit">Confirmar con este depósito</button></form>`) : ''}`;
            bind(x);
        }
    };

    // ─── 3. Metas ──────────────────────────────────────────────────────────────────────────────────────────────
    C.pages['finanzas-metas'] = {
        async render(view, token) {
            const x = await load(view, token, 'Metas', 'Qué tan cerca estás de tu meta del mes. Se mide con tus ventas netas del mes, después de todas las comisiones.');
            if (!x) return;
            const { d, w } = x; const g = d.goal;
            view.innerHTML = `${x.head}
                ${card('Tu meta de ' + monthLabel(d.month), 'Cada raya son S/ 100 en ventas.', `
                    <div class="row between" style="align-items:baseline;flex-wrap:wrap"><span class="kpi__value">${big('meta', g.salesNetPen)}</span><span class="muted">${goalText(g)}</span></div>
                    <div style="margin-top:14px">${goalBar(g, false)}</div>
                    ${goalNote(d)}
                    <div class="fx-levels">
                        <div class="fx-level ${g.level !== 'none' ? 'is-done' : ''}"><b>Mínimo</b><span>${pen0(g.goals.min)}</span><small>${g.missing.min ? `faltan ${pen0(g.missing.min)}` : 'logrado ✓'}</small></div>
                        <div class="fx-level ${g.level === 'mid' || g.level === 'top' ? 'is-done' : ''}"><b>Intermedia</b><span>${pen0(g.goals.mid)}</span><small>${g.missing.mid ? `faltan ${pen0(g.missing.mid)}` : 'logrado ✓'}</small></div>
                        <div class="fx-level ${g.level === 'top' ? 'is-done' : ''}"><b>La mejor</b><span>${pen0(g.goals.top)}+</span><small>${g.missing.top ? `faltan ${pen0(g.missing.top)}` : 'logrado ✓'}</small></div>
                    </div>`)}
                ${cuadreCard(x)}
                ${card('Cómo vas día a día', `${monthLabel(d.month)} · ventas acumuladas contra tus metas`, goalLine(d.month, g.byDay || d.byDay, g.goals, w.rate))}`;
            bind(x);
        }
    };

    // ─── 4. Banco y Yape ───────────────────────────────────────────────────────────────────────────────────────
    C.pages['finanzas-banco'] = {
        async render(view, token) {
            const x = await load(view, token, 'Banco y Yape', 'Dónde está tu dinero en soles. Para mover dinero usa las acciones: Envío al banco y Retiro de PayPal.');
            if (!x) return;
            const { d, k, bank, yp, hasYape, lv, yapeNow, sentPen, wdPen } = x;
            const places = placesOf(x).filter(([key]) => key !== 'paypal');
            const moved = lv.yape.newSales || lv.yape.newFromPaypal || lv.yape.newSpent || lv.yape.newSent;
            const solesCount = Object.keys(k.soles.byMethod).length;
            const solesLines = Object.entries(k.soles.byMethod).map(([m, v]) => `<div class="row between"><span>${esc(d.methods[m] || m)}</span><b>${pen(v)}</b></div>`).join('');
            view.innerHTML = `${x.head}
                <div class="grid grid-2">
                    ${card(`${src('bank')} Banco`, 'Tu dinero guardado. Sube con lo que anotas como enviado al banco.', `<div class="kpi__value">${big('banco', lv.bank.now)}</div><p class="muted small">${lv.bank.newSent ? `Tenías ${pen(bank.pen)} el ${bank.as_of ? dayText(bank.as_of) : '—'} y llegaron ${pen(lv.bank.newSent)} después.` : `Anotado el ${bank.as_of ? dayText(bank.as_of) : '—'}.`}</p>
                        <details style="margin-top:10px"><summary class="muted small" style="cursor:pointer">Actualizar saldo del banco</summary>
                        <form id="bankForm" class="stack" style="margin-top:10px"><div class="row"><input class="input" name="pen" type="number" step="0.01" min="0" placeholder="Saldo en soles" required style="flex:1"><input class="input" name="asOf" type="date" value="${today()}" style="width:auto"></div><button class="btn btn--outline" type="submit">Guardar saldo</button></form></details>`)}
                    ${card('Yape, Ligo y Binance', hasYape ? `Lo anotaste el ${dayText(yp.as_of)}. Las ventas, los gastos y los envíos nuevos lo mueven solos.` : 'Anótalo abajo para ver tu saldo.', `<div class="kpi__value">${hasYape ? big('soles', yapeNow) : '—'}</div>
                        ${hasYape ? `<div style="margin-top:14px">${splitBar(places)}</div><div class="fx-origin">${places.map(([k, name, v]) => `<div>${src(k)}${name}<b>${pen(v)}</b></div>`).join('')}</div>` : ''}
                        ${upcomingText(x) ? `<p class="muted small">${upcomingText(x)}</p>` : ''}
                        ${moved ? `<p class="muted small">Desde que lo anotaste: ventas +${pen(lv.yape.newSales)}, retiros de PayPal +${pen(lv.yape.newFromPaypal)}, gastos −${pen(lv.yape.newSpent)}, enviado al banco −${pen(lv.yape.newSent)}.</p>` : ''}
                        <details style="margin-top:10px"><summary class="muted small" style="cursor:pointer">Anotar lo que tienes hoy</summary>
                        <form id="yapeForm" class="stack" style="margin-top:10px"><div class="row" style="align-items:flex-end;flex-wrap:nowrap">${[['ligo', 'Ligo'], ['binance', 'Binance'], ['yape', 'Yape']].map(([k, n]) => `<label class="label grow" style="min-width:0">${n}<input class="input" name="${k}" type="number" inputmode="decimal" step="0.01" min="0" placeholder="0.00" required value="${yp.parts ? yp.parts[k] : ''}"></label>`).join('')}</div><label class="label">Fecha<input class="input" name="asOf" type="date" value="${today()}"></label><button class="btn btn--brand" type="submit">Guardar saldos</button></form></details>
                        <details style="margin-top:8px"><summary class="muted small" style="cursor:pointer">Ventas en soles desde el 31 de octubre</summary><div class="stack" style="margin-top:8px;gap:4px">${solesCount ? solesLines : '<p class="muted small">Sin cobros en soles todavía.</p>'}</div></details>`)}
                </div>
                ${card('Llegó al banco este mes', `${monthLabel(d.month)} · no es gasto: es dinero que pasó a tu banco`, `<div class="row between" style="align-items:baseline"><span class="kpi__value">${big('enviado', sentPen + wdPen)}</span><span class="muted small">${pen(sentPen)} desde Yape/Ligo${wdPen ? ` + ${pen(wdPen)} de PayPal directo` : ''}</span></div>
                    <div class="row" style="margin-top:12px;flex-wrap:wrap"><button class="btn btn--outline" data-go="finanzas-envio">Anotar un envío al banco</button><button class="btn btn--outline" data-go="finanzas-retiro">Registrar un retiro de PayPal</button><button class="btn btn--ghost" data-go="finanzas-movimientos">Ver el detalle ›</button></div>`)}`;
            bind(x);
        }
    };

    // ─── 5. PayPal ─────────────────────────────────────────────────────────────────────────────────────────────
    C.pages['finanzas-paypal'] = {
        async render(view, token) {
            const x = await load(view, token, 'PayPal', 'Tus dólares y cuántos soles te llegarían. Para simular o registrar un retiro usa la acción Retiro de PayPal.');
            if (!x) return;
            const { w, pp } = x;
            view.innerHTML = `${x.head}
                <div class="grid grid-2">
                    ${card(`${src('paypal')} Saldo de PayPal`, `Dólares ya sin comisión · retiro cada ${w.threshold} US$`, `<div class="kpi__value">${big('paypal-usd', pp.balanceUsd, 'US$')}</div>
                        <div class="bar" style="margin:10px 0 6px"><i style="width:${Math.max(2, Math.round(pp.progress * 100))}%"></i></div>
                        <p class="muted small">${pp.blocks ? `${pp.blocks} ${pp.blocks === 1 ? 'retiro listo' : 'retiros listos'} (−${usd(pp.withdrawCostUsd)} de costo) · ` : ''}faltan <b>${usd(pp.remainingUsd)}</b> para el siguiente retiro de ${w.threshold} US$</p>
                        <p class="small" style="margin-top:6px">Si lo cambias hoy: <b>≈ ${pen(pp.nowPen)}</b> (ya con el −${usd(pp.nowCostUsd)} del retiro y el cambio de ${rate1(w.rate)}). Si esperas a los ${w.threshold} US$ el retiro cuesta menos en porcentaje.</p>
                        <div class="row" style="margin-top:10px"><button class="btn btn--brand" data-go="finanzas-retiro">Simular o registrar un retiro</button></div>
                        <details style="margin-top:10px"><summary class="muted small" style="cursor:pointer">Cambiar el cambio de PayPal (hoy ${rate1(w.rate)})</summary>
                        <form id="rateForm" class="stack" style="margin-top:10px"><input class="input" name="rate" type="number" step="0.0001" min="1" placeholder="Ej. 3.3292" value="${w.rate}" required><button class="btn btn--outline" type="submit">Guardar cambio</button></form></details>`)}
                    ${card('De lo que pagaron a tus soles', 'Paso a paso, en dólares.', `
                        <div class="fx-steps">
                            <div class="row between"><span>Lo que pagaron los clientes (bruto)</span><b>${usd(pp.grossUsd)}</b></div>
                            <div class="row between muted"><span>Comisiones de PayPal</span><b class="fx-fee">−${usd(pp.feeUsd)}</b></div>
                            ${pp.withdrawnUsd ? `<div class="row between muted"><span>Ya retirado (convertido a soles)</span><b>−${usd(pp.withdrawnUsd)}</b></div>` : ''}
                            <div class="row between"><span>Saldo en PayPal</span><b>${usd(pp.balanceUsd)}</b></div>
                            <div class="row between muted"><span>Costo del retiro (hoy)</span><b class="fx-fee">−${usd(pp.nowCostUsd)}</b></div>
                            <div class="row between"><span>Dólares que te llegan</span><b>${usd(Math.max(0, pp.balanceUsd - pp.nowCostUsd))}</b></div>
                            <div class="row between muted"><span>Por el cambio de ${rate1(w.rate)}</span><b></b></div>
                            <div class="row between fx-total"><span>Soles si lo cambias hoy</span><b>${pen(pp.nowPen)}</b></div>
                        </div>`)}
                </div>`;
            bind(x);
        }
    };

    // ─── Acción: Retiro de PayPal (simular y registrar) ─────────────────────────────────────────────────────────
    C.pages['finanzas-retiro'] = {
        async render(view, token) {
            const x = await load(view, token, 'Retiro de PayPal', 'Los dólares de PayPal se convierten en soles. No es pérdida: es cambio de moneda.');
            if (!x) return;
            const { d, w, pp } = x;
            const list = d.withdrawals || [];
            view.innerHTML = `${x.head}
                <div class="grid grid-2">
                    ${card('① Simular', 'Solo para ver cuánto te llegaría. No guarda nada.', `
                        <div class="fx-sim">
                            <div class="fx-sim__in">
                                <label class="small muted">Dólares a retirar<input class="input" id="simUsd" type="number" step="0.01" min="0" value="${Math.floor(pp.balanceUsd * 100) / 100}"></label>
                                <label class="small muted">Cambio del día (soles por dólar)<input class="input" id="simRate" type="number" step="0.0001" min="0" value="${w.rate}"></label>
                            </div>
                            <div class="fx-steps" id="simOut"></div>
                        </div>`)}
                    ${card('② Registrar un retiro', 'Cuando ya lo hiciste en PayPal. Los dólares bajan y los soles suben donde elijas.', `
                        <form id="wdForm" class="stack">
                            <div class="row"><label class="label grow">Dólares que retiraste<input class="input" name="usd" id="wdUsd" type="number" step="0.01" min="0.01" required value="${Math.floor(pp.balanceUsd * 100) / 100}"></label>
                            <label class="label grow">Costo del retiro (US$)<input class="input" name="fee" id="wdFee" type="number" step="0.01" min="0" value="${w.fee}"></label></div>
                            <div class="row"><label class="label grow">Cambio que te dio PayPal<input class="input" name="rate" id="wdRate" type="number" step="0.0001" min="0" value="${w.rate}"></label>
                            <label class="label grow">Soles que te llegaron<input class="input" name="pen" id="wdPen" type="number" step="0.01" min="0.01" required><span class="field-hint">Se calcula solo; corrígelo si te llegó otro monto.</span></label></div>
                            <fieldset class="fx-dest"><legend class="small muted">¿A dónde llegaron los soles?</legend>
                                <label class="fx-dest__opt"><input type="radio" name="to" value="yape" checked> <span><b>A Yape / Ligo</b><small>Lo normal: ahí se juntan con tu saldo y luego anotas el envío al banco.</small></span></label>
                                <label class="fx-dest__opt"><input type="radio" name="to" value="bank"> <span><b>Directo al banco</b><small>Solo si los mandaste al banco sin pasar por Yape/Ligo.</small></span></label></fieldset>
                            <div class="row"><label class="label grow">Fecha<input class="input" name="date" type="date" value="${today()}"></label>
                            <label class="label grow">Nota (opcional)<input class="input" name="note" maxlength="120" placeholder="Ej. retiro a Ligo"></label></div>
                            <div class="fx-wd-preview muted small" id="wdPreview"></div>
                            <button class="btn btn--brand" type="submit">Registrar retiro</button>
                        </form>`)}
                </div>
                ${card('Retiros de ' + monthLabel(d.month), list.length ? `${list.length} ${list.length === 1 ? 'retiro' : 'retiros'} · ${pen(x.wdAllPen)} convertidos a soles` : 'Todavía no registraste retiros este mes', list.length ? `<div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Dólares</th><th>Costo</th><th>Cambio</th><th>Soles</th><th>Llegaron a</th><th></th></tr></thead><tbody>${list.map((t) => `<tr><td class="muted" style="white-space:nowrap">${dayText(t.date)}</td><td>−${usd(t.usd)}</td><td class="fx-fee">−${usd(t.fee)}</td><td>${rate1(t.rate)}</td><td><b class="fx-net">+${pen(t.pen)}</b></td><td>${t.to === 'bank' ? 'Banco' : 'Yape / Ligo'}</td><td><button class="fx-edit" data-del-wd="${esc(t.id)}" title="Quitar este retiro" aria-label="Quitar este retiro">✕</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty"><p>Aquí saldrán tus retiros de PayPal.</p></div>')}`;
            bind(x);
        }
    };

    // ─── Acción: Envío al banco (de Yape al banco) ─────────────────────────────────────────────────────────────
    C.pages['finanzas-envio'] = {
        async render(view, token) {
            const x = await load(view, token, 'Envío al banco', 'Cuando pasas soles de tu Yape al banco. No es gasto: el dinero sigue siendo tuyo, solo cambió de lugar.');
            if (!x) return;
            const { d, sentPen } = x;
            view.innerHTML = `${x.head}
                <div class="grid grid-2">
                    ${card('Anotar un envío', 'Baja tu Yape y sube tu banco.', `<form id="transferForm" class="stack"><div class="row"><input class="input" name="pen" type="number" step="0.01" min="0.01" placeholder="Soles enviados al banco" required style="flex:1"><input class="input" name="date" type="date" value="${today()}" style="width:auto"></div><input class="input" name="fee" type="number" step="0.01" min="0" placeholder="Comisión en soles (opcional, ej. 3,54)"><span class="muted small">Si te cobraron comisión, sale de tu Yape/Ligo y no llega al banco.</span><input class="input" name="note" placeholder="Nota (opcional)"><button class="btn btn--brand" type="submit">${icon('plus')} Anotar envío</button></form>`)}
                    ${card('Enviado este mes', `${monthLabel(d.month)} · desde Yape`, `<div class="row between" style="align-items:baseline"><span class="kpi__value">${big('enviado', sentPen)}</span><span class="muted small">${(d.transfers || []).length} ${(d.transfers || []).length === 1 ? 'envío' : 'envíos'}</span></div>
                        ${(d.transfers || []).map((t) => `<div class="fx-feed__row"><div class="fx-feed__txt"><b>${dayText(t.date)}</b><div class="muted small">${esc(t.note || 'Envío al banco')}</div></div><div class="fx-feed__amt"><b>${pen(t.pen)}</b>${t.fee ? `<div class="small fx-fee">+${pen(t.fee)} de comisión</div>` : ''}</div><button class="fx-edit" data-del-transfer="${esc(t.id)}" title="Quitar este envío" aria-label="Quitar este envío">✕</button></div>`).join('') || '<p class="muted small">Todavía no anotaste envíos este mes.</p>'}`)}
                </div>`;
            bind(x);
        }
    };

    // ─── Movimientos: todo lo que pasó con el dinero, en una sola lista ─────────────────────────────────────────
    const catName = (c) => String(c).charAt(0) + String(c).slice(1).toLowerCase();
    const isLater = (e) => String(e.spent_at) > today(); // anotado por adelantado: todavía no sale de tu saldo
    const FEED = { todo: 'Todo', venta: 'Ventas', retiro: 'Retiros de PayPal', envio: 'Envíos al banco', gasto: 'Gastos' };
    const feedOf = (d) => {
        const out = [];
        for (const r of d.income) {
            const show = r.currency === 'ARS' && r.settled_pen !== null && r.settled_pen !== undefined ? pen(r.settled_pen) : money(r.net ?? r.gross, r.currency);
            out.push({ t: Date.parse(r.occurred_at), kind: 'venta', color: 'green', icon: 'trend', title: r.product || 'Venta', sub: `${d.methods[r.method] || r.method}${r.email ? ` · ${r.email}` : ''}`, amount: `+ ${show}`, cls: 'fx-net', tag: r.kind, tagCls: KIND_CLASS[r.kind] || '' });
        }
        for (const t of d.withdrawals || []) out.push({ t: Date.parse(t.at || `${t.date}T12:00:00-05:00`), kind: 'retiro', color: 'pp', icon: 'send', title: t.to === 'bank' ? 'Retiro de PayPal → banco' : 'Retiro de PayPal → Yape / Ligo', sub: `−${usd(t.usd)} · costo −${usd(t.fee)} · cambio ${rate1(t.rate)}${t.note ? ` · ${t.note}` : ''}`, amount: `+ ${pen(t.pen)} ${t.to === 'bank' ? 'al banco' : 'a Yape'}`, cls: 'fx-net', tag: 'Conversión', tagCls: 'fx-tag--pp' });
        for (const t of d.transfers || []) out.push({ t: Date.parse(t.at || `${t.date}T12:00:00-05:00`), kind: 'envio', color: 'gray', icon: 'wallet', title: 'Envío de Yape → banco', sub: `${t.note || 'Dinero que pasó a tu banco'}${t.fee ? ` · comisión ${pen(t.fee)}` : ''}`, amount: `${pen(t.pen)} al banco`, cls: '', tag: 'No es gasto', tagCls: '' });
        for (const e of d.expenses) out.push({ t: Date.parse(e.created_at || `${e.spent_at}T12:00:00-05:00`), kind: 'gasto', color: 'red', icon: 'cart', title: catName(e.category), sub: e.note || 'Gasto en soles', amount: `− ${pen(e.amount_pen)}`, cls: 'fx-fee', tag: isLater(e) ? 'Por pagar' : 'Gasto', tagCls: isLater(e) ? 'fx-tag--warn' : '', day: isLater(e) ? dayText(e.spent_at) : null });
        return out.sort((a, b) => b.t - a.t);
    };
    const feedHtml = (list) => `<div class="fx-feed">${list.map((m) => `<div class="fx-feed__row"><span class="fx-feed__ic fx-feed__ic--${m.color}">${icon(m.icon)}</span><div class="fx-feed__txt"><b>${esc(m.title)}</b> ${m.tag ? `<span class="fx-tag ${m.tagCls}">${esc(m.tag)}</span>` : ''}<div class="muted small">${esc(m.sub)}</div></div><div class="fx-feed__amt"><b class="${m.cls}">${esc(m.amount)}</b><div class="muted small">${m.day ? esc(m.day) : esc(when(new Date(m.t).toISOString()))}</div></div></div>`).join('')}</div>`;
    C.pages['finanzas-movimientos'] = {
        async render(view, token) {
            const x = await load(view, token, 'Movimientos', 'Todo lo que pasó con tu dinero, de lo más nuevo a lo más viejo.');
            if (!x) return;
            const { d } = x;
            const all = feedOf(d);
            const draw = () => {
                const cur = state.feed || 'todo';
                const list = all.filter((m) => cur === 'todo' || m.kind === cur);
                $('#fxFeed').innerHTML = card('Movimientos', `${list.length} en ${monthLabel(d.month)} · hora de Lima`, `
                    <div class="fx-filters"><div class="chips">${Object.entries(FEED).map(([k, n]) => `<button class="chip ${cur === k ? 'is-active' : ''}" data-feed="${k}">${n}</button>`).join('')}</div></div>
                    ${list.length ? feedHtml(list) : '<div class="empty"><p>No hay movimientos con ese filtro.</p></div>'}`);
                $$('#fxFeed [data-feed]').forEach((b) => { b.onclick = () => { state.feed = b.dataset.feed; draw(); }; });
            };
            view.innerHTML = `${x.head}${x.alerts}<div id="fxFeed"></div>`;
            draw();
            bind(x);
        }
    };

    // ─── 6. Gastos ─────────────────────────────────────────────────────────────────────────────────────────────
    C.pages['finanzas-gastos'] = {
        async render(view, token) {
            const x = await load(view, token, 'Gastos', 'Siempre en soles. Cada gasto baja tu Yape el día que lo pagas; si le pones una fecha futura, espera hasta ese día.');
            if (!x) return;
            const { d, s } = x;
            view.innerHTML = `${x.head}
                <div class="kpis"><div class="card kpi"><div class="kpi__top"><span>Gastos de ${monthLabel(d.month)}</span>${icon('cart')}</div><div class="kpi__value">${big('gastos', s.expenses.totalPen)}</div><div class="kpi__foot">${s.expenses.totalPen ? s.expenses.byCategory.filter((c) => c.count).map((c) => `${c.category.toLowerCase()} ${pen(c.totalPen)}`).join(' · ') : 'Sin gastos este mes'}</div></div></div>
                <div class="grid grid-2">
                    ${card('Registrar un gasto', 'Gaseosa, comida rápida o suscripción importante.', `<form id="expForm" class="stack">
                        <select class="select" name="category" id="expCat">${d.categories.map((c) => `<option value="${esc(c)}">${esc(catName(c))}</option>`).join('')}</select>
                        <div class="row"><input class="input" name="amountPen" type="number" step="0.01" min="0.01" placeholder="Monto en soles" required style="flex:1"><input class="input" name="spentAt" type="date" value="${today()}" style="width:auto"></div>
                        <input class="input" name="note" id="expNote" placeholder="Nota (en suscripción importante: cuál es)">
                        <input class="input" name="ref" placeholder="N° de operación (opcional, evita duplicados)">
                        <button class="btn btn--brand" type="submit">${icon('plus')} Guardar gasto</button></form>`)}
                    ${card('Lista de gastos', `${d.expenses.length} en ${monthLabel(d.month)}`, d.expenses.length ? `<div class="fx-feed">${d.expenses.map((e) => `<div class="fx-feed__row"><div class="fx-feed__txt"><b>${esc(catName(e.category))}</b>${isLater(e) ? ' <span class="fx-tag fx-tag--warn">Por pagar</span>' : ''}<div class="muted small">${dayText(e.spent_at)}${e.note ? `. ${esc(e.note)}` : ''}</div></div><div class="fx-feed__amt"><b>${pen(e.amount_pen)}</b></div><button class="fx-edit" data-del-expense="${esc(e.id)}" title="Quitar este gasto" aria-label="Quitar este gasto">✕</button></div>`).join('')}</div>` : '<div class="empty"><p>Sin gastos este mes.</p></div>')}
                </div>`;
            bind(x);
        }
    };
    // El Resumen del inicio es ahora el panel único de dinero. El panel de antes (clientes, embudo, países) se conserva como "Analítica".
    if (C.pages.dashboard && !C.pages.analitica) C.pages.analitica = C.pages.dashboard;
    C.pages.dashboard = homePanel;
    C.pages.finanzas = homePanel; // por si alguien tiene guardado el enlace de antes
})();
