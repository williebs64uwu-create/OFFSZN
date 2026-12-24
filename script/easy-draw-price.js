// Precio de EASY DRAW en las páginas (solo para mostrar: el cobro lo fija server/src/shared/config/easyDrawDelivery.js).
// Oferta con fecha de fin: al pasar `until` todo vuelve solo al precio normal. Si cambias algo aquí, cambia también el servidor.
window.EASY_DRAW_PRICE = {
    regular: 27,
    sale: { price: 19, until: '2026-12-25T00:00:00-05:00' }, // solo el 24-dic, hora de Perú
    onSale: function () { return Date.now() < Date.parse(this.sale.until); },
    now: function () { return this.onSale() ? this.sale.price : this.regular; },
    // Avisa cuando termina la oferta, para que una página abierta no siga mostrando el precio viejo
    onEnd: function (fn) {
        const left = Date.parse(this.sale.until) - Date.now();
        if (left > 0 && left < 2147483647) setTimeout(fn, left + 500);
    }
};
