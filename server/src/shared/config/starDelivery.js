// Entrega de STAR CHAIN después de la compra (correo de PayPal, correo de Yape).
// El modal de compra del sitio (script/plugin-checkout.js) lleva su propia copia de estos dos links: si cambias uno, cambia los tres sitios.
//   STAR_DOWNLOAD_URL / STAR_MAC_DOWNLOAD_URL (variables de Vercel) mandan sobre los links escritos aquí.

// Instalador de Windows (Google Drive: WILLIE INSPIRED / STAR CHAIN - WIN / STAR CHAIN - 29 NOVIEMBRE / STAR_CHAIN_Windows_0.2.0.zip).
const STAR_WIN_DEFAULT = 'https://drive.google.com/file/d/1Oi1kBOwc34KK9DlSONtLpn4D7YCbdobL/view?usp=sharing';

// macOS: instalador .pkg en Google Drive. Ayuda por WhatsApp si no abre.
export const STAR_MAC_URL = process.env.STAR_MAC_DOWNLOAD_URL || 'https://drive.google.com/file/d/1hUyPvpco0Ha_re8lmBmkkLORAAP7T7hn/view?usp=sharing';
export const STAR_HELP_WA = 'https://wa.me/51993525005?text=' + encodeURIComponent('Compré el STAR CHAIN y necesito ayuda con el instalador de MAC');

export const STAR_WIN_URL = process.env.STAR_DOWNLOAD_URL || STAR_WIN_DEFAULT || 'https://offszn.lat/mis-compras';
