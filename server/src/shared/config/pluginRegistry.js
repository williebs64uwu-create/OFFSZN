// ─── Registro central de plugins OFFSZN ───────────────────────────────────────
// ÚNICA fuente de verdad de: prefijo de serial, nombres aceptados, IDs de producto de la tienda y días de prueba.
// Antes esta información estaba repetida en ~10 cadenas `if (plugin_name === ...)` dentro de PluginLicensingController:
// añadir un plugin exigía tocarlas todas y era fácil dejar una sin actualizar (y una licencia de un plugin
// acababa funcionando en otro). Para añadir un plugin nuevo solo hay que añadir una entrada aquí.

function idsFromEnv(name) {
    return String(process.env[name] || '')
        .split(',')
        .map((s) => parseInt(s.trim(), 10))
        .filter((n) => Number.isFinite(n));
}

export const PLUGINS = [
    { id: 'easy-mix', prefix: 'EASY', displayName: 'Easy Mix', names: ['easy mix'], keywords: ['mix'], productIds: [899, 901], trialDays: 3, exclusive: false },
    { id: 'easy-master', prefix: 'MASTER', displayName: 'Easy Master', names: ['easy master'], keywords: ['master'], productIds: [900], trialDays: 3, exclusive: false },
    { id: 'coca-cola', prefix: 'COKE', displayName: 'Coca-Cola', dbName: 'Coca Cola', names: ['coca cola', 'coca-cola'], keywords: ['coca', 'coke'], productIds: [903], trialDays: 3, exclusive: true },
    { id: 'inka-kola', prefix: 'INKA', displayName: 'Inka Kola', names: ['inka kola'], keywords: ['inka'], productIds: [902], trialDays: 7, exclusive: true },
    { id: 'vocal-preset', prefix: 'VOCA', displayName: 'Vocal Preset', names: ['vocal preset'], keywords: ['vocal', 'voca'], productIds: [905], trialDays: 3, exclusive: true },
    { id: 'easy-pitch', prefix: 'PITCH', displayName: 'Easy Pitch', names: ['easy pitch'], keywords: ['pitch'], productIds: [906, 907], trialDays: 3, exclusive: true },
    { id: 'omni', prefix: 'OMNI', displayName: 'Omni Plugin', names: ['omni plugin', 'omni'], keywords: ['omni'], productIds: idsFromEnv('OMNI_PRODUCT_IDS').length ? idsFromEnv('OMNI_PRODUCT_IDS') : [5001], trialDays: 3, exclusive: true },
    // Easy Level (nivelador de voces con Clover): IDs de tienda con LEVEL_PRODUCT_IDS (coma-separados) cuando exista en `products`.
    { id: 'easy-level', prefix: 'LEVEL', displayName: 'Easy Level', names: ['easy level'], keywords: ['level'], productIds: idsFromEnv('LEVEL_PRODUCT_IDS'), trialDays: 3, exclusive: true },
    // Easy Deeser (de-esser por partes con Clover): IDs de tienda con DEESER_PRODUCT_IDS (coma-separados) cuando exista en `products`.
    { id: 'easy-deeser', prefix: 'DEESER', displayName: 'Easy Deeser', names: ['easy deeser', 'easy de esser', 'easy deesser'], keywords: ['deeser', 'deesser', 'de esser'], productIds: idsFromEnv('DEESER_PRODUCT_IDS'), trialDays: 3, exclusive: true },
    // Easy Clean (quitar ruido de fondo con Clover): IDs de tienda con CLEAN_PRODUCT_IDS (coma-separados) cuando exista en `products`.
    { id: 'easy-clean', prefix: 'CLEAN', displayName: 'Easy Clean', names: ['easy clean'], keywords: ['clean'], productIds: idsFromEnv('CLEAN_PRODUCT_IDS'), trialDays: 3, exclusive: true },
    // GHOST (agente de mastering): IDs de tienda con GHOST_PRODUCT_IDS (coma-separados) cuando exista en `products`.
    { id: 'ghost', prefix: 'GHOST', displayName: 'GHOST', names: ['ghost', 'offszn ghost'], keywords: ['ghost'], productIds: idsFromEnv('GHOST_PRODUCT_IDS'), trialDays: 3, exclusive: true },
    // PRESET RACK (rack que carga cadenas .fst y abre cada plugin en su ventana; antes «OFFSZN Rack»): IDs de tienda con RACK_PRODUCT_IDS.
    // Las palabras clave son específicas a propósito: «rack» suelto coincidiría con «Track» o «Drum Rack» en nombres de productos.
    { id: 'offszn-rack', prefix: 'RACK', displayName: 'PRESET RACK', names: ['preset rack', 'presetrack', 'offszn rack', 'rack', 'offszn hub'], keywords: ['preset rack', 'presetrack', 'offszn rack', 'offszn hub'], productIds: idsFromEnv('RACK_PRODUCT_IDS'), trialDays: 3, exclusive: true },
    // CASSETTE (cinta lo-fi y espacio): IDs de tienda con CASSETTE_PRODUCT_IDS (coma-separados) o default [5002].
    { id: 'cassette', prefix: 'CASSETTE', displayName: 'Cassette', names: ['cassette', 'cassette vst', 'cassette plugin'], keywords: ['cassette'], productIds: idsFromEnv('CASSETTE_PRODUCT_IDS').length ? idsFromEnv('CASSETTE_PRODUCT_IDS') : [5002], trialDays: 3, exclusive: true },
    // ORB (sintetizador con Astra, IA de sonido): IDs de tienda con ORB_PRODUCT_IDS (coma-separados). Pro/Max = suscripciones orb_pro_* / orb_max_* (ver AstraController).
    { id: 'orb', prefix: 'ORB', displayName: 'Orb', names: ['orb', 'orb synth', 'orb plugin'], keywords: ['orb'], productIds: idsFromEnv('ORB_PRODUCT_IDS'), trialDays: 3, exclusive: true },
    // CLYRA (guia de cadena de efectos con IA, plugin VST3 de efecto que se vende aparte de Orb): IDs de tienda con CLYRA_PRODUCT_IDS (coma-separados).
    { id: 'clyra', prefix: 'CLYRA', displayName: 'CLYRA', names: ['clyra', 'clyra plugin', 'clyra vst'], keywords: ['clyra'], productIds: idsFromEnv('CLYRA_PRODUCT_IDS'), trialDays: 3, exclusive: true },
    // SYNORA (plugin VST3 de instrumento: imagen y audio a MIDI, melodias, acordes y bajos; se vende aparte de Orb): IDs de tienda con SYNORA_PRODUCT_IDS (coma-separados).
    { id: 'synora', prefix: 'SYNORA', displayName: 'SYNORA', names: ['synora', 'synora plugin', 'synora vst'], keywords: ['synora'], productIds: idsFromEnv('SYNORA_PRODUCT_IDS'), trialDays: 3, exclusive: true },
    // OFFSZN WIDGET (app de escritorio para Windows: Pomodoro, convertir, grabar, notas, portapapeles; 5 USD):
    // IDs de tienda con WIDGET_PRODUCT_IDS (coma-separados) cuando exista el producto en `products`.
    // La app manda plugin_name = 'OFFSZN Widget' en /request-trial, /activate y /validate.
    // STAR CHAIN (agente de mezcla vocal STAR): IDs de tienda con STAR_PRODUCT_IDS (coma-separados) cuando exista en `products`.
    { id: 'star-chain', prefix: 'STAR', displayName: 'STAR CHAIN', names: ['star chain', 'starchain'], keywords: ['star chain', 'starchain'], productIds: idsFromEnv('STAR_PRODUCT_IDS').length ? idsFromEnv('STAR_PRODUCT_IDS') : [5003], trialDays: 3, exclusive: true },
    // DAW TO REEL (graba la ventana del DAW + audio master a MP4 vertical; solo Windows; 5 USD): IDs de tienda con REEL_PRODUCT_IDS (coma-separados) cuando exista en `products`.
    // El plugin manda plugin_name = 'DAW TO REEL' en /request-trial, /activate y /validate. Palabras clave específicas a propósito («recorder» suelto no).
    { id: 'daw-to-reel', prefix: 'REEL', displayName: 'DAW TO REEL', names: ['daw to reel', 'dawtoreel', 'offszn daw to reel'], keywords: ['daw to reel', 'dawtoreel'], productIds: idsFromEnv('REEL_PRODUCT_IDS'), trialDays: 3, exclusive: true },
    { id: 'offszn-widget', prefix: 'WIDGET', displayName: 'OFFSZN Widget', names: ['offszn widget', 'widget'], keywords: ['widget'], productIds: idsFromEnv('WIDGET_PRODUCT_IDS').length ? idsFromEnv('WIDGET_PRODUCT_IDS') : [5004], trialDays: 3, exclusive: true },
    // EASY DRAW (se dibujan efectos sobre la voz: THROW, REVERSE, STUTTER, TAPE, DEMON, DOUBLER, PHONE, DELAY, REVERB; Windows y Mac): producto 5005 de la tienda; DRAW_PRODUCT_IDS (coma-separados) manda si existe.
    // El plugin manda plugin_name = 'EASY DRAW'. Palabras clave específicas a propósito: «draw» suelto coincidiría con «withdraw», «drawing», etc.
    { id: 'easy-draw', prefix: 'DRAW', displayName: 'Easy Draw', names: ['easy draw', 'easydraw'], keywords: ['easy draw', 'easydraw'], productIds: idsFromEnv('DRAW_PRODUCT_IDS').length ? idsFromEnv('DRAW_PRODUCT_IDS') : [5005], trialDays: 3, exclusive: true },
    // EASY EQ (escucha la voz y pone la curva con un toque; Windows y Mac): producto 5006 de la tienda; EQ_PRODUCT_IDS (coma-separados) manda si existe.
    // El plugin manda plugin_name = 'EASY EQ'.
    { id: 'easy-eq', prefix: 'EQ', displayName: 'Easy EQ', names: ['easy eq', 'easyeq'], keywords: ['easy eq', 'easyeq'], productIds: idsFromEnv('EQ_PRODUCT_IDS').length ? idsFromEnv('EQ_PRODUCT_IDS') : [5006], trialDays: 3, exclusive: true },
    // EASY FLIP (efectos pintados sobre los stems; solo Windows): producto 5007 de la tienda; FLIP_PRODUCT_IDS manda si existe.
    { id: 'easy-flip', prefix: 'FLIP', displayName: 'Easy Flip', names: ['easy flip', 'easyflip'], keywords: ['easy flip', 'easyflip'], productIds: idsFromEnv('FLIP_PRODUCT_IDS').length ? idsFromEnv('FLIP_PRODUCT_IDS') : [5007], trialDays: 7, exclusive: true },
    // ISLA (isla de Windows para productores: descargar, convertir, grabar): IDs de tienda con ISLA_PRODUCT_IDS cuando exista en `products`.
    // La app manda plugin_name = 'ISLA'. Palabra clave específica a propósito: «isla» suelto coincidiría con «aislar» u otros productos.
    // fullOnly: solo licencia FULL; ni la app ni el panel pueden sacar una prueba.
    { id: 'offszn-isla', prefix: 'ISLA', displayName: 'ISLA', names: ['isla', 'offszn isla'], keywords: ['offszn isla'], productIds: idsFromEnv('ISLA_PRODUCT_IDS'), trialDays: 0, fullOnly: true, exclusive: true }
];

export const DEFAULT_PLUGIN = PLUGINS[0]; // Easy Mix: comportamiento histórico cuando no se indica plugin

// Orden de evaluación de palabras clave: los específicos primero ("Easy Master"/"Easy Pitch" contienen "easy"; "mix" va al final)
const KEYWORD_ORDER = ['offszn-rack', 'omni', 'ghost', 'daw-to-reel', 'star-chain', 'offszn-widget', 'offszn-isla', 'easy-draw', 'easy-eq', 'easy-flip', 'cassette', 'clyra', 'synora', 'orb', 'easy-clean', 'easy-deeser', 'easy-level', 'easy-pitch', 'easy-master', 'coca-cola', 'inka-kola', 'vocal-preset', 'easy-mix'];

export function normalizeName(name) {
    return String(name || '').toLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
}

// Serial canónico: PREFIJO-(FULL|TRIAL|SUB)-XXXXXXXX-XXXXXXXX
export const SERIAL_REGEX = new RegExp(`(${PLUGINS.map((p) => p.prefix).join('|')})-(FULL|TRIAL|SUB)-[A-Z0-9]{4,8}-[A-Z0-9]{4,8}`, 'i');

// Extrae el serial aunque el usuario pegue "Omni Plugin: OMNI-FULL-...". Si no hay coincidencia devuelve el texto en mayúsculas.
export function extractSerial(raw) {
    const text = String(raw || '').trim();
    const m = text.match(SERIAL_REGEX);
    return m ? m[0].toUpperCase() : text.toUpperCase();
}

export function findPluginBySerial(serial) {
    const s = String(serial || '').toUpperCase();
    if (s.startsWith('EASY-PITCH')) return PLUGINS.find((p) => p.id === 'easy-pitch'); // formato histórico
    if (s.startsWith('EASY-MASTER')) return PLUGINS.find((p) => p.id === 'easy-master');
    // EASY es el prefijo de Easy Mix; los demás son inequívocos
    return PLUGINS.find((p) => s.startsWith(p.prefix + '-')) || null;
}

// Coincidencia exacta por nombre normalizado y, si no, por palabra clave (compatibilidad con nombres antiguos del plugin).
export function findPluginByName(name) {
    const n = normalizeName(name);
    if (!n) return null;
    const exact = PLUGINS.find((p) => p.names.includes(n) || normalizeName(p.displayName) === n);
    if (exact) return exact;
    for (const id of KEYWORD_ORDER) {
        const p = PLUGINS.find((x) => x.id === id);
        if (p.keywords.some((k) => n.includes(k))) return p;
    }
    return null;
}

// ¿Este producto de la tienda es el plugin `pluginId`? Por ID de producto (WIDGET_PRODUCT_IDS, etc.) o por nombre.
// Lo usan los checkouts (PayPal/Yape) para decidir qué licencia emitir sin repetir cadenas de `includes(...)`.
export function isProductOfPlugin(pluginId, { name, id } = {}) {
    const p = PLUGINS.find((x) => x.id === pluginId);
    if (!p) return false;
    const n = Number.parseInt(id, 10);
    if (Number.isFinite(n) && p.productIds.includes(n)) return true;
    return findPluginByName(name)?.id === p.id;
}

// Primer ID de producto configurado de un plugin (o null si aún no existe en la tienda).
export function firstProductIdOf(pluginId) {
    return PLUGINS.find((x) => x.id === pluginId)?.productIds[0] ?? null;
}

export function prefixForName(name) {
    return (findPluginByName(name) || DEFAULT_PLUGIN).prefix;
}

// Resuelve el plugin de una licencia guardada: el prefijo del serial manda; el nombre registrado es respaldo.
export function resolveLicensePlugin(license) {
    return findPluginBySerial(license?.serial_key) || findPluginByName(license?.plugin_name) || null;
}

// ¿Puede esta licencia usarse en el plugin que la solicita?
//  · Ambos identificados y distintos            → wrong_product ("no pertenece a X")
//  · Plugin solicitante desconocido y licencia de un plugin exclusivo → wrong_product ("exclusiva para Y")
//  · En cualquier otro caso                     → ok
// (Sin nombre solicitado no se restringe: clientes antiguos que no envían plugin_name siguen funcionando.)
export function checkProductMatch({ serial, licensePluginName, requestedPluginName }) {
    if (!String(requestedPluginName || '').trim()) return { ok: true };

    const licPlugin = findPluginBySerial(serial) || findPluginByName(licensePluginName);
    const reqPlugin = findPluginByName(requestedPluginName);

    if (licPlugin && reqPlugin && licPlugin.id !== reqPlugin.id) {
        return { ok: false, code: 'wrong_product', message: `Esta licencia no pertenece a ${reqPlugin.displayName}.` };
    }
    if (licPlugin && !reqPlugin && licPlugin.exclusive) {
        return { ok: false, code: 'wrong_product', message: `Esta licencia es exclusiva para ${licPlugin.displayName} y no sirve para otros plugins.` };
    }
    return { ok: true };
}
