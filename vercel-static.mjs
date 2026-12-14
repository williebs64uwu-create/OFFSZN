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
const SKIP = /\.(html?|md|psd|wav|pkg|exe|zip|rar|7z|sql|log|env)$/i;

let files = 0;
let bytes = 0;

function copyDir(src, dst) {
    for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
        if (entry.name.startsWith('.')) continue;
        const from = path.join(src, entry.name);
        const to = path.join(dst, entry.name);
        if (entry.isDirectory()) {
            copyDir(from, to);
        } else if (entry.isFile() && !SKIP.test(entry.name)) {
            fs.mkdirSync(dst, { recursive: true });
            fs.copyFileSync(from, to);
            files += 1;
            bytes += fs.statSync(from).size;
        }
    }
}

for (const folder of FOLDERS) {
    const src = path.join(ROOT, folder);
    if (fs.existsSync(src)) copyDir(src, path.join(OUT, folder));
}

console.log(`[vercel-static] ${files} archivos públicos copiados a public/ (${(bytes / 1048576).toFixed(1)} MB)`);
