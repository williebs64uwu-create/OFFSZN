{
const { SOLES, pintar } = window.CHECKOUT_PROMO;
[17, 22].forEach((n) => fetch(`/api/orders/yape/quote?productId=899&price=${n}&promo=1`).then((r) => r.json()).then((d) => { if (d.success) { SOLES[n] = d.pen; pintar(); } }).catch(() => {}));
setTimeout(() => { document.getElementById('pp-falla').hidden = !!document.querySelector('#plugin-paypal-button-container iframe') || document.documentElement.dataset.temporada === 'fin'; }, 9000);
window.STAR_UPSELL = { from: 'promo-2x1', title: 'Ya puedes mezclar y masterizar. STAR CHAIN te arma la cadena de voz.' };
window.POST_SALE_UPSELL = window.showStarUpsell; // al terminar la compra, igual que EASY DRAW
}
