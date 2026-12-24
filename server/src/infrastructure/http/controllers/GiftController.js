import crypto from 'crypto';
import { supabase } from '../../database/connection.js';
import { isAdminKey } from '../../../shared/config/adminKey.js';
import { sendOffsznEmail } from '../../../shared/utils/mailer.js';
import { checkEmail, countryOf } from '../../../shared/utils/emailValidation.js';

// ─── Regalo de Navidad 2026: EASY PITCH gratis (offszn.lat/plugins/free-navidad) ───
// Un correo = una licencia de por vida (2 equipos). La clave SOLO viaja por correo: la página nunca la muestra,
// así nadie saca licencias con correos que no son suyos.
export const GIFT = {
    campaign: 'navidad-2026',
    plugin: 'Easy Pitch',
    prefix: 'PITCH',
    endsAt: Date.parse('2027-01-01T04:59:59Z'),   // 31 de diciembre, 23:59 en Perú
    max: Number.parseInt(process.env.NAVIDAD_MAX, 10) || 150,
    win: 'https://drive.google.com/file/d/1eGO6bAmFbtDp0x1497xCbbHKt03mnwTd/view?usp=sharing',
    mac: 'https://drive.google.com/file/d/1UobiRR3G0gZUH13g9rWLWtLUGHY2T5ae/view?usp=sharing'
};
const MAX_SENDS = 4, RESEND_WAIT_MS = 2 * 60 * 1000;
const clip = (v, n) => String(v ?? '').replace(/[<>\u0000-\u001f]/g, '').slice(0, n).trim();
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ana+algo@gmail.com, a.na@gmail.com y ana@googlemail.com son la misma persona
export function normalizeGiftEmail(email) {
    let [user, domain] = String(email).toLowerCase().split('@');
    user = user.split('+')[0];
    if (domain === 'googlemail.com') domain = 'gmail.com';
    if (domain === 'gmail.com') user = user.replace(/\./g, '');
    return `${user}@${domain}`;
}

// Colores claros a propósito: Gmail a veces quita los fondos oscuros. Links de Drive a la vista.
export function giftEmail({ name, serial }) {
    const link = (label, url) => `<tr><td style="padding:12px 0 0;font-family:Arial,sans-serif;font-size:14px;line-height:1.5;color:#17191d"><b>${label}:</b><br><a href="${url}" style="color:#b8116d;text-decoration:underline;word-break:break-all;font-size:13px">${url}</a></td></tr>`;
    const step = (n, t) => `<tr><td width="26" valign="top" style="padding:0 0 9px;font-family:Arial,sans-serif;font-size:14px;font-weight:bold;color:#b8116d">${n}.</td><td style="padding:0 0 9px;font-family:Arial,sans-serif;font-size:14px;line-height:1.5;color:#333333">${t}</td></tr>`;
    return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:0;background:#ffffff">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff"><tr><td align="center" style="padding:28px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:540px">
<tr><td style="font-family:Arial,sans-serif;font-size:24px;font-weight:bold;color:#17191d;padding:0 0 8px">Feliz navidad 🎄</td></tr>
<tr><td style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55;color:#333333;padding:0 0 20px">${name ? `${esc(name)}, a` : 'A'}quí tienes tu EASY PITCH gratis. Es un autotune para cantar en vivo, sin latencia: grabas y te escuchas afinado.</td></tr>
<tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f6f6f7" style="background:#f6f6f7;border:1px solid #e4e4e7;border-radius:14px"><tr><td style="padding:20px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td style="font-family:Arial,sans-serif;font-size:13px;color:#52525b;padding:0 0 8px">Tu licencia, de por vida y para 2 equipos</td></tr>
<tr><td bgcolor="#ffffff" align="center" style="background:#ffffff;border:2px dashed #f5389f;border-radius:10px;padding:14px 8px;font-family:Consolas,'Courier New',monospace;font-size:17px;font-weight:bold;letter-spacing:.5px;color:#17191d">${esc(serial)}</td></tr>
${link('Descargar para Windows', GIFT.win)}
${link('Descargar para Mac', GIFT.mac)}
</table></td></tr></table></td></tr>
<tr><td style="padding:22px 0 6px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${step(1, 'Cierra tu DAW.')}
${step(2, 'Descarga y abre el instalador. En Windows, si sale el aviso azul: «Más información» y luego «Ejecutar de todas formas». En Mac, si no te deja abrirlo: Ajustes del Sistema, Privacidad y seguridad, y abajo «Abrir de todos modos».')}
${step(3, 'Abre tu DAW, busca EASY PITCH y ponlo en la pista de tu voz.')}
${step(4, 'Pega tu licencia y listo. Ten internet al activarla.')}
</table></td></tr>
<tr><td style="font-family:Arial,sans-serif;font-size:13px;line-height:1.5;color:#52525b;padding:4px 0 0">Tu licencia es personal, no la compartas. Si algo no te funciona, escríbeme a williebeatsyt@gmail.com.</td></tr>
<tr><td style="font-family:Arial,sans-serif;font-size:13px;font-weight:bold;color:#17191d;padding:14px 0 0">Willie, OFFSZN</td></tr>
</table></td></tr></table></body></html>`;
}

const deliver = async (claim) => {
    await sendOffsznEmail({ to: claim.email, subject: 'Tu EASY PITCH gratis 🎄', html: giftEmail({ name: claim.name, serial: claim.serial_key }), fromName: 'Willie OFFSZN' });
    await supabase.from('gift_claims').update({ sent_count: (claim.sent_count || 0) + 1, last_sent_at: new Date().toISOString() }).eq('id', claim.id);
};
const MAIL_FAILED = 'Tu licencia ya está lista, pero el correo no salió. Dale otra vez en un minuto.';

// ─── POST /api/regalo ─ { email, name }
export const claimGift = async (req, res) => {
    try {
        const b = req.body || {};
        if (b.website) return res.json({ ok: true });   // honeypot
        if (Date.now() > GIFT.endsAt) return res.status(410).json({ error: 'El regalo terminó el 31 de diciembre.', code: 'ended' });

        const checked = await checkEmail(b.email);
        if (checked.error) return res.status(400).json({ error: checked.error });
        const email = checked.email, email_norm = normalizeGiftEmail(email), name = clip(b.name, 40) || null;

        const { data: found, error: findErr } = await supabase.from('gift_claims').select('*').eq('campaign', GIFT.campaign).eq('email_norm', email_norm).maybeSingle();
        if (findErr) throw findErr;
        if (found) {
            if (!found.serial_key) return res.status(409).json({ error: 'Tu licencia se está creando. Prueba en un minuto.' });
            const recent = found.last_sent_at && Date.now() - Date.parse(found.last_sent_at) < RESEND_WAIT_MS;
            if (!recent && (found.sent_count || 0) < MAX_SENDS) {
                try { await deliver(found); } catch (e) { console.error('[Regalo] reenvío:', e?.message || e); return res.status(502).json({ error: MAIL_FAILED }); }
            }
            return res.json({ ok: true, already: true });
        }

        // 1) Reservar el lugar (el correo es único por campaña: dos clics a la vez no crean dos licencias)
        const { data: claim, error: claimErr } = await supabase.from('gift_claims')
            .insert({ campaign: GIFT.campaign, email, email_norm, name, country: countryOf(req) }).select('*').single();
        if (claimErr?.code === '23505') return res.json({ ok: true, already: true });
        if (claimErr) throw claimErr;
        const release = () => supabase.from('gift_claims').delete().eq('id', claim.id);

        // 2) Tope: cuenta los que llegaron antes (incluido este)
        const { count, error: countErr } = await supabase.from('gift_claims').select('id', { count: 'exact', head: true }).eq('campaign', GIFT.campaign).lte('id', claim.id);
        if (countErr || count > GIFT.max) {
            await release();
            if (countErr) throw countErr;
            return res.status(410).json({ error: 'Ya se entregaron todas las licencias de regalo.', code: 'sold_out' });
        }

        // 3) Licencia de por vida
        const part = () => crypto.randomBytes(4).toString('hex').toUpperCase();
        const serial_key = `${GIFT.prefix}-FULL-${part()}-${part()}`;
        const { data: lic, error: licErr } = await supabase.from('plugin_licenses')
            .insert({ serial_key, license_type: 'lifetime', status: 'active', expires_at: null, max_devices: 2, plugin_name: GIFT.plugin }).select('id').single();
        if (licErr) { await release(); throw licErr; }
        const { error: linkErr } = await supabase.from('gift_claims').update({ license_id: lic.id, serial_key }).eq('id', claim.id);
        if (linkErr) { await supabase.from('plugin_licenses').delete().eq('id', lic.id); await release(); throw linkErr; }

        // 4) Correo. Si falla, el registro queda y al volver a intentar se manda la MISMA licencia.
        try { await deliver({ ...claim, serial_key }); } catch (e) { console.error('[Regalo] correo:', e?.message || e); return res.status(502).json({ error: MAIL_FAILED }); }
        return res.json({ ok: true });
    } catch (e) {
        console.error('[Regalo]', e?.message || e);
        return res.status(500).json({ error: 'No pudimos registrarte. Intenta otra vez.' });
    }
};

// ─── GET /api/regalo/admin/list ─ quién reclamó (misma clave de los paneles owner)
export const adminListGifts = async (req, res) => {
    if (!isAdminKey(req.headers['x-admin-key'])) return res.status(403).json({ error: 'Unauthorized' });
    const { data, error } = await supabase.from('gift_claims').select('id,created_at,email,name,country,serial_key,sent_count,last_sent_at').eq('campaign', GIFT.campaign).order('id', { ascending: false }).limit(1000);
    if (error) return res.status(500).json({ error: error.message });
    return res.json({ total: data.length, max: GIFT.max, items: data });
};
