// Catálogo de productos que se cobran con Polar. Los IDs NO son secretos (el secreto es POLAR_ACCESS_TOKEN).
// Para agregar un producto: créalo en Polar, copia su ID y añade una línea aquí.
export const POLAR_CATALOG = {
    'offszn-10': { productId: '3ee2b5e9-5939-4692-9f0c-c5e04833ad7c', name: 'OFFSZN 10', priceUsd: 10, note: 'Producto de prueba', successPath: '/polar-test' },
    'star-chain': { productId: 'adf412a8-fbf6-4a33-8c0e-dede0297f575', name: 'STAR CHAIN', priceUsd: 49, note: 'Licencia FULL (pago único)', successPath: '/plugins/checkout', plugin: 'STAR CHAIN', shopProductId: 5003 },
    // Easy Mix $17 (precio único para todos). El ID del producto de Polar PRODUCCIÓN se pone en la variable POLAR_PRODUCT_EASY_MIX (Vercel):
    // sin ella el producto no se ofrece y la página queda como siempre. Los instaladores son los mismos de PayPal/Yape.
    'easy-mix': {
        productId: process.env.POLAR_PRODUCT_EASY_MIX || '8b421a55-4e57-4188-8809-a32fb911008a', name: 'Easy Mix', priceUsd: 17, note: 'Licencia FULL (pago único)', successPath: '/plugins/easy-mix', plugin: 'Easy Mix', shopProductId: 899,
        downloads: { win: 'https://drive.google.com/file/d/1FXEF4CsSlClVKTZ8lzfq7027-4Pa-Jh1/view?usp=sharing', mac: 'https://drive.google.com/file/d/1Wd_NgGsuc_FG6kjQOTjnF0qIodnK-iO4/view?usp=sharing' },
        helpUrl: 'https://wa.me/51993525005?text=' + encodeURIComponent('Compré Easy Mix y necesito ayuda con el instalador')
    }
};

export const polarProduct = (slug) => (Object.prototype.hasOwnProperty.call(POLAR_CATALOG, slug) ? POLAR_CATALOG[slug] : null);

// Para el webhook: busca un producto del catálogo por su ID de Polar.
export const polarProductById = (id) => (id ? Object.values(POLAR_CATALOG).find((p) => p.productId && p.productId === id) || null : null);
