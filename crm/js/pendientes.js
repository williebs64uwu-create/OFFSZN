/* CRM · Pagos pendientes: cuotas que se cobran a mano (Yape, Binance, Mercado Pago, PayPal por link). Datos: /admin/pending-payments. */
(() => {
    'use strict';
    const C = window.CRM;
    const { $, esc, icon, api, toast } = C;
    const { card, head, empty } = C.ui;

    const METHOD = { paypal: 'PayPal', yape: 'Yape', binance: 'Binance', mp_argentina: 'Mercado Pago' };
    const TAG = { paypal: 'fx-tag--pp', yape: 'fx-tag--yp', binance: 'fx-tag--bn', mp_argentina: 'fx-tag--ar' };
    const UNIT = { paypal: 'Dólares que pagó', yape: 'Soles que pagó', binance: 'Soles que llegaron a Yape', mp_argentina: 'Pesos argentinos que pagó' };
    const options = (sel) => Object.entries(METHOD).map(([k, n]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${n}</option>`).join('');
    const money = ({ currency, amount }) => (currency === 'PEN' ? `S/ ${amount}` : currency === 'ARS' ? `${Number(amount).toLocaleString('es-AR')} ARS` : `${Number(amount).toFixed(2)} ${currency}`);
    const day = (iso) => new Date(iso).toLocaleDateString('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: 'short' });
    const dayKey = (d) => new Date(new Date(d).getTime() - 5 * 3600000).toISOString().slice(0, 10);
    const who = (r) => r.email || r.name || `+${r.whatsapp}`;
    const tag = (m) => (m ? `<span class="fx-tag ${TAG[m]}">${METHOD[m]}</span>` : '<span class="fx-tag">Sin dato</span>');
    const kpi = (l, v, f, ic) => `<div class="card kpi"><div class="kpi__top"><span>${l}</span>${icon(ic)}</div><div class="kpi__value">${v}</div><div class="kpi__foot">${f}</div></div>`;

    const due = (r) => {
        const days = Math.round((Date.parse(dayKey(r.due_at)) - Date.parse(dayKey(Date.now()))) / 86400000);
        if (days < 0) return `<span class="badge badge--destructive">Venció ${day(r.due_at)}</span>`;
        if (days === 0) return '<span class="badge badge--warning">Vence hoy</span>';
        return `<span class="badge badge--secondary">${day(r.due_at)} · en ${days} ${days === 1 ? 'día' : 'días'}</span>`;
    };

    const rowHtml = (r) => `<tr>
        <td><b>${esc(who(r))}</b>${r.name && r.email ? `<br><span class="muted small">${esc(r.name)}</span>` : ''}${r.note ? `<br><span class="muted small">${esc(r.note)}</span>` : ''}</td>
        <td>${due(r)}${r.notified_at ? `<br><span class="muted small">Avisado el ${day(r.notified_at)}</span>` : ''}</td>
        <td data-l="Pagó">${r.paid_installments} de ${r.total_installments}</td>
        <td data-l="Falta"><b>${money(r.price)}</b><br><span class="muted small">${r.price.currency === 'PEN' ? 'aprox.' : `≈ S/ ${Math.round(r.approxPen)}`}</span></td>
        <td data-l="Antes pagó por">${tag(r.method)}</td>
        <td><div class="row" style="flex-wrap:nowrap;justify-content:flex-end">
            <button class="btn btn--brand btn--sm" data-paid="${esc(r.id)}">${icon('check')} Ya pagó</button>
            ${r.email ? `<button class="btn btn--outline btn--sm" data-remind="${esc(r.id)}">${icon('send')} Enviar correo</button>` : ''}
            ${r.whatsapp ? `<a class="btn btn--outline btn--sm" target="_blank" rel="noopener" href="https://wa.me/${esc(r.whatsapp)}?text=${encodeURIComponent(r.message)}">${icon('phone')} WhatsApp</a>` : ''}
            <button class="btn btn--ghost btn--sm" data-cancel-pending="${esc(r.id)}">Quitar</button></div></td></tr>`;

    // Panel "Ya pagó": cuántas cuotas, por dónde y cuánto. El monto se llena solo y se puede corregir.
    const openPaid = (r, done) => {
        const n0 = r.remaining;
        C.sheet.open({
            title: 'Registrar pago', subtitle: esc(who(r)),
            body: `<form class="stack" id="paidForm">
                <label class="label">¿Cuántas cuotas pagó?<select class="select" name="installments">${Array.from({ length: n0 }, (_, i) => n0 - i).map((n) => `<option value="${n}">${n === n0 ? (n === 1 ? 'La última cuota' : `Las ${n} que faltaban`) : `Solo ${n}`}</option>`).join('')}</select></label>
                <label class="label">¿Por dónde pagó?<select class="select" name="method">${options(r.method || 'paypal')}</select></label>
                <label class="label"><span id="paidUnit"></span><input class="input" name="amount" type="number" step="0.01" min="0.01" required></label>
                ${r.email ? '<label class="row small" style="gap:8px"><input type="checkbox" name="sendKey" checked> Enviarle su clave por correo</label>' : '<p class="muted small">No tiene correo: te muestro la clave para que se la mandes por WhatsApp.</p>'}
                <p class="muted small" id="paidInfo"></p>
                <button class="btn btn--brand" type="submit">Registrar y crear clave</button></form>`
        });
        const f = $('#paidForm');
        const fill = () => {
            const n = Number(f.installments.value); const m = f.method.value;
            f.amount.value = r.booking[m][n - 1].amount;
            $('#paidUnit').textContent = UNIT[m];
            $('#paidInfo').textContent = `${n === n0 ? 'Recibe su licencia FULL de por vida.' : 'Recibe una clave por un mes más y sigue en la lista.'} ${m === 'mp_argentina' ? 'La venta queda pendiente hasta que lleguen los soles.' : m === 'paypal' ? 'Si PayPal ya anotó ese cobro, no se cuenta dos veces.' : 'La venta se suma a tus finanzas.'}`;
        };
        f.installments.onchange = fill; f.method.onchange = fill; fill();
        f.onsubmit = async (e) => {
            e.preventDefault();
            const btn = f.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Guardando…';
            try {
                const out = await api(`/admin/pending-payments/${r.id}/paid`, { method: 'POST', body: { installments: Number(f.installments.value), method: f.method.value, amount: Number(f.amount.value), sendKey: Boolean(f.sendKey?.checked) } });
                const mail = out.mail.ok ? `<div class="alert">${icon('check')}<div>La clave ya salió a ${esc(out.email)}.</div></div>`
                    : `<div class="alert">${icon('alert')}<div>${out.mail.skipped ? 'La clave no se envió por correo' : 'El correo falló'}: mándasela tú.</div></div>`;
                C.sheet.open({
                    title: 'Pago registrado', subtitle: esc(who(r)),
                    body: `<div class="stack">${out.serial ? `<p>${out.kind === 'full' ? 'Licencia FULL de por vida' : 'Clave por un mes más'}:</p><p class="mono" style="font-size:16px;user-select:all"><b>${esc(out.serial)}</b></p>${mail}`
                        : `<div class="alert alert--error">${icon('alert')}<div>El pago quedó anotado, pero la clave no se pudo crear. Créala en Despacho de licencia sin anotar la venta otra vez.</div></div>`}
                        <button class="btn btn--outline" data-sheet-close>Cerrar</button></div>`
                });
                done();
            } catch (err) { toast(err.message, 'error'); btn.disabled = false; btn.textContent = 'Registrar y crear clave'; }
        };
    };

    const openAdd = (done) => {
        C.sheet.open({
            title: 'Agregar pago pendiente', subtitle: 'Cliente de STAR CHAIN que paga en 3 cuotas',
            body: `<form class="stack" id="addForm">
                <label class="label">Correo<input class="input" name="email" type="email" placeholder="cliente@correo.com"></label>
                <label class="label">WhatsApp con código de país<input class="input" name="whatsapp" inputmode="tel" placeholder="51 999 999 999"></label>
                <label class="label">Nombre (opcional)<input class="input" name="name"></label>
                <label class="label">Cuotas que ya pagó<select class="select" name="paid"><option value="1">1 de 3</option><option value="2">2 de 3</option></select></label>
                <label class="label">Medio con el que paga<select class="select" name="method"><option value="">No sé</option>${options()}</select></label>
                <label class="label">Le toca pagar el<input class="input" name="dueAt" type="date" required></label>
                <label class="label">Nota (opcional)<input class="input" name="note"></label>
                <button class="btn btn--brand" type="submit">Agregar</button></form>`
        });
        $('#addForm').onsubmit = async (e) => {
            e.preventDefault();
            try { await api('/admin/pending-payments', { method: 'POST', body: Object.fromEntries(new FormData(e.target)) }); C.sheet.close(); toast('Agregado a pagos pendientes'); done(); } catch (err) { toast(err.message, 'error'); }
        };
    };

    C.pages.pendientes = {
        async render(view, token) {
            const d = await api('/admin/pending-payments');
            if (token !== C.state.routeToken) return;
            C.pendingBadge(d.pending);
            const refresh = () => { if (token === C.state.routeToken) C.pages.pendientes.render(view, token).catch((e) => toast(e.message, 'error')); };
            const sum = (list) => `S/ ${Math.round(list.reduce((a, r) => a + r.approxPen, 0)).toLocaleString('es-PE')}`;
            const people = (list) => `${list.length} ${list.length === 1 ? 'cliente' : 'clientes'}`;
            const today = dayKey(Date.now());
            const now = d.pending.filter((r) => dayKey(r.due_at) <= today);
            const month = d.pending.filter((r) => dayKey(r.due_at).slice(0, 7) <= today.slice(0, 7));
            const later = d.pending.filter((r) => !month.includes(r));
            view.innerHTML = `${head('Pagos pendientes', 'Cuotas que cobras tú. Las suscripciones de PayPal no salen aquí porque se cobran solas.', `<button class="btn btn--brand" id="pendAdd">${icon('plus')} Agregar</button>`)}
                <div class="kpis">
                    ${kpi('Por cobrar en total', sum(d.pending), `${people(d.pending)} · aproximado en soles`, 'wallet')}
                    ${kpi('Vencen hoy o ya vencieron', sum(now), people(now), 'alert')}
                    ${kpi('Hasta fin de este mes', sum(month), people(month), 'clock')}
                    ${kpi('Próximos meses', sum(later), people(later), 'trend')}
                </div>
                <div style="margin-top:16px">${card({ title: 'Quién falta', desc: 'El monto es por todas las cuotas que le faltan. Todavía no cuenta en tus finanzas.', body: d.pending.length ? `<div class="table-wrap pend-table"><table><thead><tr><th>Cliente</th><th>Le toca</th><th>Pagó</th><th>Falta</th><th>Cómo pagó antes</th><th></th></tr></thead><tbody>${d.pending.map(rowHtml).join('')}</tbody></table></div>` : empty('check', 'Nadie te debe cuotas.') })}</div>
                ${d.paid.length ? `<div style="margin-top:16px">${card({ title: 'Ya completaron', desc: people(d.paid), body: `<div class="table-wrap pend-table"><table><thead><tr><th>Cliente</th><th>Pagó el</th><th>Medio</th><th>Clave</th></tr></thead><tbody>${d.paid.map((r) => `<tr><td>${esc(who(r))}</td><td class="muted">${r.last_paid_at ? day(r.last_paid_at) : '—'}</td><td>${tag(r.last_paid_method || r.method)}</td><td class="mono small">${esc(r.license_key || '—')}</td></tr>`).join('')}</tbody></table></div>` })}</div>` : ''}`;
            const find = (id) => d.pending.find((r) => r.id === id);
            view.onclick = async (e) => {
                const paid = e.target.closest('[data-paid]'); const off = e.target.closest('[data-cancel-pending]'); const mail = e.target.closest('[data-remind]');
                if (e.target.closest('#pendAdd')) openAdd(refresh);
                if (paid) openPaid(find(paid.dataset.paid), refresh);
                if (mail) {
                    const r = find(mail.dataset.remind);
                    if (!await C.dialog({ title: '¿Enviar correo de cobro?', text: `${r.email} recibe cuánto le falta (${money(r.price)}) y todas las opciones de pago.${r.notified_at ? ` Ya se le avisó el ${day(r.notified_at)}.` : ''}`, confirm: 'Enviar' })) return;
                    mail.disabled = true;
                    try { await api(`/admin/pending-payments/${r.id}/remind`, { method: 'POST', body: { previous: r.notified_at } }); toast('Correo enviado'); refresh(); } catch (err) { toast(err.message, 'error'); mail.disabled = false; }
                }
                if (off) {
                    const r = find(off.dataset.cancelPending);
                    if (!await C.dialog({ title: '¿Quitar de la lista?', text: `${who(r)} deja de salir en pagos pendientes. Su clave y sus ventas no cambian.`, confirm: 'Quitar', danger: true })) return;
                    try { await api(`/admin/pending-payments/${r.id}`, { method: 'DELETE' }); toast('Quitado'); refresh(); } catch (err) { toast(err.message, 'error'); }
                }
            };
        }
    };
})();
