// Precio de EASY EQ en las páginas (solo para mostrar: el cobro lo fija server/src/shared/config/easyEqDelivery.js).
// Oferta con fecha de fin, igual que EASY DRAW: al pasar `until` todo vuelve solo al precio normal. Si cambias algo aquí, cambia también el servidor.
window.EASY_EQ_PRICE = {
    regular: 27,
    sale: { price: 19, until: '2027-01-01T00:00:00-05:00' }, // hasta el 31-dic a medianoche, hora de Perú
    text: '🎆 OFERTA POR AÑO NUEVO',
    before: function () { return this.onSale() ? this.regular : null; }, // precio tachado (solo durante la oferta)
    onSale: function () { return Date.now() < Date.parse(this.sale.until); },
    now: function () { return this.onSale() ? this.sale.price : this.regular; },
    // Avisa cuando termina la oferta, para que una página abierta no siga mostrando el precio viejo
    onEnd: function (fn) {
        const left = Date.parse(this.sale.until) - Date.now();
        if (left > 0 && left < 2147483647) setTimeout(fn, left + 500);
    }
};
