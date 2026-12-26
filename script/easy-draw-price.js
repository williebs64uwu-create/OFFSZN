// Precio de EASY DRAW en las páginas (solo para mostrar: el cobro lo fija server/src/shared/config/easyDrawDelivery.js).
// Oferta con fecha de fin: al pasar `until` todo vuelve solo al precio normal. Si cambias algo aquí, cambia también el servidor.
window.EASY_DRAW_PRICE = {
    regular: 27,
    sale: { price: 19, until: '2027-01-01T00:00:00-05:00' }, // hasta el 31-dic a medianoche, hora de Perú
    // Banner de la página: se usa el primero que no haya terminado; el último dura hasta el fin de la oferta
    banners: [
        { theme: 'navidad', text: '🎄 OFERTA DE NAVIDAD', en: '🎄 CHRISTMAS SALE', until: '2026-12-25T00:00:00-05:00' },
        { theme: 'nuevo', text: '🎆 OFERTA POR AÑO NUEVO', en: '🎆 NEW YEAR SALE', until: '2027-01-01T00:00:00-05:00' }
    ],
    banner: function () { return this.onSale() ? this.banners.find(function (b) { return Date.now() < Date.parse(b.until); }) || null : null; },
    before: function () { return this.onSale() ? this.regular : 40; }, // precio tachado
    onSale: function () { return Date.now() < Date.parse(this.sale.until); },
    now: function () { return this.onSale() ? this.sale.price : this.regular; },
    // Avisa cuando termina la oferta, para que una página abierta no siga mostrando el precio viejo
    onEnd: function (fn) {
        const left = Date.parse(this.sale.until) - Date.now();
        if (left > 0 && left < 2147483647) setTimeout(fn, left + 500);
    }
};
