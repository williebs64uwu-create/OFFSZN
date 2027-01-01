/* Checkout promocional del 2x1. Cobra y entrega con los mismos scripts de EASY DRAW (plugin-checkout.js y yape-checkout.js).
   Esta página solo decide si va el extra: el servidor fija el precio (17, o 22 con Easy Pitch) y entrega siempre Easy Mix y Easy Master. */
{
const PRECIO = 17, EXTRA = 5, WA = '51993525005', MP = '25 000 ARS', SOLES = { 17: 56, 22: 73 }; // soles de respaldo; manda /api/orders/yape/quote
const $ = (i) => document.getElementById(i), q = new URLSearchParams(location.search);
const total = () => PRECIO + ($('con-extra').checked ? EXTRA : 0);
const correoOk = () => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test($('correo').value.trim());
Object.assign(window, { PLUGIN_ID: 899, PLUGIN_NAME: 'Promo 2x1 (Easy Mix + Easy Master)', IS_PROMO_2X1: true, AB_VARIANT: 'checkout_promo', BUYER_EMAIL: '' });

function pedirCorreo() {
  const ok = correoOk();
  $('correo-error').hidden = ok; $('correo').setAttribute('aria-invalid', !ok);
  if (ok) window.BUYER_EMAIL = $('correo').value.trim(); else { $('correo').focus(); $('correo').scrollIntoView({ block: 'center' }); }
  return ok;
}
window.PLUGIN_BEFORE_PAY = () => { // corre con el toque real en PayPal o tarjeta
  if (!pedirCorreo()) return false;
  window.OFFSZN_TRACK_PAY_CLICK?.('PayPal');
  return true;
};
// Yape: primero el correo. Va en window y en captura para frenar antes que la ventana de Yape y el contador de clics
window.addEventListener('click', (e) => { if (e.target.closest?.('#btnYapeNow') && !pedirCorreo()) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);

const enlace = (t) => `https://wa.me/${WA}?text=${encodeURIComponent(t)}`;
function pintar() {
  const n = total(), extra = $('con-extra').checked, que = window.TEMPORADA.textos().wa + (extra ? ' con Easy Pitch' : ''), c = correoOk() ? ` Mi correo: ${$('correo').value.trim()}` : '';
  window.CURRENT_PROMO_PRICE = n; window.YAPE_FIXED_PRICE_PEN = SOLES[n];
  $('fila-extra').hidden = !extra; $('total').textContent = n + ' USD';
  $('p-yape').textContent = 'S/ ' + SOLES[n]; $('p-mp').textContent = MP + (extra ? ' + 5 USD' : ''); $('p-binance').textContent = n + ' USDT';
  $('btn-mp').href = enlace(`Hola Willie, quiero ${que} por ${MP} con Mercado Pago${extra ? ', más 5 USD de Easy Pitch' : ''}.${c}`);
  $('btn-binance').href = enlace(`Hola Willie, quiero ${que} por ${n} USDT con Binance.${c}`);
  $('ayuda').href = enlace(`Hola Willie, necesito ayuda con el pago de ${que}.`.replace("de el ", "del "));
}
$('con-extra').addEventListener('change', pintar);
$('correo').addEventListener('input', () => { if (correoOk()) { $('correo-error').hidden = true; $('correo').setAttribute('aria-invalid', false); } pintar(); });
addEventListener('temporada', pintar);
if (q.get('email')) $('correo').value = q.get('email');
pintar();
window.CHECKOUT_PROMO = { SOLES, pintar, pedirCorreo };
}
