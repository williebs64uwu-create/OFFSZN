// Paso de build en Vercel (vercel.json → buildCommand). Copia a public/ las carpetas de archivos PÚBLICOS
// para que el CDN de Vercel los sirva directo, sin pasar por la función (no gasta Fast Origin Transfer).
// - Solo estas carpetas; nunca owner/, metodo/, entregables/, server/ ni nada privado.
// - Sin .html: las páginas siguen saliendo de la función (algunas llevan datos inyectados por el servidor).
// - Los videos grandes siguen en R2 (.vercelignore los deja fuera del deploy).
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const OUT = path.join(ROOT, 'public');
const FOLDERS = ['images', 'willieimages', 'plugins', 'css', 'script', 'libs', 'components', 'recursos', 'compon'];
// Instaladores que sí se publican (los compra la gente y llegan por correo)
const INSTALLERS = /[\\/]plugins[\\/]easy-(eq|flip)[\\/][\w.]+\.(exe|pkg|rar)$/i;
const SKIP = /\.(html?|md|psd|wav|pkg|exe|zip|rar|7z|sql|log|env)$/i;

// Menú y footer: son trozos .html que las páginas piden con fetch; sin esto dan 404 en la web
const PIECES = /[\\/]components[\\/].+\.html$/i;

let files = 0;
const copied = [];
let bytes = 0;

function copyDir(src, dst) {
    for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
        if (entry.name.startsWith('.')) continue;
        const from = path.join(src, entry.name);
        const to = path.join(dst, entry.name);
        if (entry.isDirectory()) {
            copyDir(from, to);
        } else if (entry.isFile() && (!SKIP.test(entry.name) || INSTALLERS.test(from) || PIECES.test(from))) {
            fs.mkdirSync(dst, { recursive: true });
            fs.copyFileSync(from, to);
            copied.push(path.relative(OUT, to).split(path.sep).join("/"));
            files += 1;
            bytes += fs.statSync(from).size;
        }
    }
}

for (const folder of FOLDERS) {
    const src = path.join(ROOT, folder);
    if (fs.existsSync(src)) copyDir(src, path.join(OUT, folder));
}

// La función ya no lleva las imágenes: esta lista le dice qué archivos sirve el CDN (para /api/r2-public).
if (process.env.VERCEL) fs.writeFileSync(path.join(ROOT, "server", "public", "static-files.json"), JSON.stringify(copied));
console.log(`[vercel-static] ${files} archivos públicos copiados a public/ (${(bytes / 1048576).toFixed(1)} MB)`);

// Solo en el build de Vercel (nunca en la PC): las páginas piden las imágenes con ?v=ASSET_VERSION.
// Así los navegadores que guardaron un 404 viejo (cuando las imágenes fallaron) las vuelven a pedir.
// Subir ASSET_VERSION solo si otra vez quedan imágenes rotas guardadas en los navegadores.
const ASSET_VERSION = '2';
if (process.env.VERCEL) {
    const PRIVATE = /^(owner|metodo|entregables|docs|node_modules|server|scratch|cursos|Carrusel_Instagram|downloads|public|\.)/;
    const IMG_REF = /(["'`(])((?:https:\/\/offszn\.lat|(?:\.\.?\/)+)?\/?(?:images|willieimages|plugins)\/[^"'`()?#\s$]+\.(?:png|jpe?g|webp|svg|gif|ico))(?=["'`)])/gi;
    let pages = 0;
    let refs = 0;
    const bump = (file) => {
        const text = fs.readFileSync(file, 'utf8');
        let n = 0;
        let out = text.replace(IMG_REF, (_, q, url) => { n += 1; return `${q}${url}?v=${ASSET_VERSION}`; });
        // yape-checkout.js arma el logo de Yape: nueva versión para que no use el .js viejo guardado.
        out = out.replace(/yape-checkout\.js\?v=20261101_dyn(?=["'])/g, () => { n += 1; return `yape-checkout.js?v=20261101_dyn-${ASSET_VERSION}`; });
        if (n) { fs.writeFileSync(file, out); pages += 1; refs += n; }
    };
    const walk = (dir, rel) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const r = rel ? `${rel}/${entry.name}` : entry.name;
            if (!rel && PRIVATE.test(entry.name)) continue;
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(full, r);
            else if (/\.html?$/i.test(entry.name)) bump(full);
        }
    };
    walk(ROOT, '');
    // El JS y el CSS públicos que también arman rutas de imágenes (copias en public/).
    for (const folder of ['script', 'css', 'components', 'compon']) {
        const dir = path.join(OUT, folder);
        if (!fs.existsSync(dir)) continue;
        const walkCopy = (d) => {
            for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
                const full = path.join(d, entry.name);
                if (entry.isDirectory()) walkCopy(full);
                else if (/\.(js|css|html)$/i.test(entry.name)) bump(full);
            }
        };
        walkCopy(dir);
    }
    console.log(`[vercel-static] ?v=${ASSET_VERSION} en ${refs} rutas de imágenes (${pages} archivos)`);
}
