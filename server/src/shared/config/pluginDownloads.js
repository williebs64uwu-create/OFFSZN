// Instaladores que van en el correo de la clave, por id del registro de plugins (pluginRegistry.js).
// EASY DRAW y EASY EQ no están aquí: mandan su propio correo (directPlugins.js). Las páginas, el checkout y
// owner/licencias.html llevan su propia copia: si cambias un link, cámbialo en todos.
export const PRO_TOOLS_GUIDE_URL = 'https://drive.google.com/file/d/1jmTnNYPsYQaXZ3nvHaYh5Q5t7dF5VpDE/view?usp=sharing';
export const PLUGIN_DOWNLOADS = {
    'easy-mix': { win: 'https://drive.google.com/file/d/1FXEF4CsSlClVKTZ8lzfq7027-4Pa-Jh1/view?usp=sharing', mac: 'https://drive.google.com/file/d/1Wd_NgGsuc_FG6kjQOTjnF0qIodnK-iO4/view?usp=sharing' },
    'easy-master': { win: 'https://drive.google.com/file/d/1JF4oDN_beOOxnOO5ca3TLGDCEQyOeWjh/view?usp=sharing', mac: 'https://drive.google.com/file/d/14Lc6-vOtEYgw7IbQcpBe7h2kIiGTrP6Q/view?usp=sharing' },
    'coca-cola': { win: 'https://drive.google.com/file/d/1cFKYYabnqLkVLeJDQYtWLixh93KzPwbN/view?usp=sharing', mac: 'https://drive.google.com/file/d/1741Z3uG8amQ5boK1il5Ffj136sW2WHPY/view?usp=sharing' },
    'inka-kola': { win: 'https://drive.google.com/file/d/1l7HyogeQ_Eq5QStPf3fClrtHVZaQvBRf/view?usp=sharing', mac: 'https://drive.google.com/file/d/1M_X8ChInUvE8vsw0_4FsQzGYPZfmQhSQ/view?usp=sharing' },
    'vocal-preset': { win: 'https://drive.google.com/file/d/11Zw_4w-vWUjq3b2bImlyQjO2rzXitqLO/view?usp=sharing', mac: 'https://drive.google.com/file/d/1laJdmvnab56pDSN0iAIDZXmxNwAFnh03/view?usp=sharing' },
    'easy-pitch': { win: 'https://drive.google.com/file/d/1K58LeAnNJKUVJVKZ6kmm_xI8R9XHyQ0C/view?usp=sharing', mac: 'https://drive.google.com/file/d/1Say1PQ7AqdpI_10k5IT8hqgeGvpptRNW/view?usp=sharing' },
    'omni': { win: 'https://drive.google.com/file/d/179OVCmWJowkrDiwSeFpC3lqPR7Qn_1Zk/view?usp=sharing', mac: 'https://drive.google.com/file/d/1suMJLf1y-Y06NuLetNGojvHXBt8yzz4D/view?usp=sharing' },
    'cassette': { win: 'https://drive.google.com/file/d/1-SUwo3lwjG75coa9njn6u3gQl8Hg1-Dm/view?usp=sharing', mac: null },
};

export function installerBlock(pluginId) {
    const d = PLUGIN_DOWNLOADS[pluginId];
    if (!d) return '';
    const btn = (href, label) => `<a href="${href}" target="_blank" style="display:inline-block;color:#18181a;border:2px solid #18181a;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:999px;margin:0 8px 10px 0">${label}</a>`;
    return `<p><strong>3- INSTALADORES:</strong></p><p>${btn(d.win, 'Descargar para Windows')}${d.mac ? btn(d.mac, 'Descargar para macOS') : ''}</p>`
        + (d.mac ? '' : '<p>Por ahora solo hay versión para Windows.</p>')
        + (pluginId === 'omni' ? '' : `<p>¿Usas Pro Tools? <a href="${PRO_TOOLS_GUIDE_URL}" target="_blank">Guía de instalación en Pro Tools</a>.</p>`);
}
