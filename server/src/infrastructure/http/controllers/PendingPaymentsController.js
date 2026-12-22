// ─── CRM · Pagos pendientes ──────────────────────────────────────────────────────────────────────────────────────
import { listPending, addPending, cancelPending, markPaid, sendReminder } from '../../services/pendingPaymentsService.js';

const fail = (res, e) => { if (!e.status) console.error('[Pendientes]', e); return res.status(e.status || 500).json({ error: e.message || 'Error' }); };
const run = (fn) => async (req, res) => { try { return res.json({ ok: true, ...(await fn(req)) }); } catch (e) { return fail(res, e); } };

// GET /admin/pending-payments
export const pendingList = run(() => listPending());
// POST /admin/pending-payments { email, name, whatsapp, method, dueAt, paid, note }
export const pendingAdd = run(async (req) => ({ item: await addPending(req.body || {}) }));
// POST /admin/pending-payments/:id/paid { installments, method, amount, sendKey } → anota la venta y crea la clave
export const pendingPaid = run((req) => markPaid(req.params.id, req.body || {}));
// POST /admin/pending-payments/:id/remind { previous } → correo de cobro con todas las opciones de pago
export const pendingRemind = run((req) => sendReminder(req.params.id, req.body?.previous));
// DELETE /admin/pending-payments/:id → lo saca de la lista (no borra ventas ni claves)
export const pendingCancel = run(async (req) => { await cancelPending(req.params.id); return {}; });
