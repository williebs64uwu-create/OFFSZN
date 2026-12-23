/* Página del 2x1: videos, carrusel y barra fija. El pago está en /plugins/checkout-promo */
{
const $ = (i) => document.getElementById(i), MEDIA = $('vid-mix').getAttribute('src').replace(/easy-mix\.mp4$/, '');
/* videos: suenan al tocar */
document.querySelectorAll('[data-video]').forEach((b) => { const v = $(b.dataset.video);
  b.onclick = () => v.paused ? v.play().catch(() => {}) : v.pause();
  v.onplay = () => b.parentElement.classList.add('suena'); v.onpause = v.onended = () => b.parentElement.classList.remove('suena'); });
$('oir-master').onclick = () => { $('vid-mix').pause(); $('v-titulo').textContent = 'Easy Master';
  $('v-cuerpo').innerHTML = `<video src="${MEDIA}easy-master.mp4" poster="${MEDIA}easy-master.jpg" controls playsinline autoplay style="width:100%;max-height:60vh;border-radius:12px;background:#000;display:block"></video>`; $('ventana').showModal(); };
$('v-cerrar').onclick = () => $('ventana').close();
$('ventana').addEventListener('close', () => { $('v-cuerpo').innerHTML = ''; });

/* carrusel automático: capturas recortadas de la página de Easy Mix, sin nombres, fotos ni comprobantes */
const DICHOS = [
  [1, 640, 449, 'bro lo acabo de probar con unas voces que ya tenía grabadas. está increíble. es muy fácil de entender y usar. todo lo que probé funciona bien sobre todo lo de poner la voz al frente'],
  [2, 640, 440, 'había probado la versión de prueba del plugin y me encantó por lo completo que es. Más que nada la eliminación de ruido y la perilla de quitar cartón'],
  [8, 288, 232, 'Súper bueno el plugin hrno. Sisi suena muy bien rey. Ya tengo un tema listo con el plug'],
  [3, 350, 269, 'no presenta latencia al momento de grabar las voces, y incluye la función de equilibrar voz que siento que la deja sonando una chimba. es muy intuitivo bro. 10/10'],
  [4, 640, 287, 'El plugin es muy bueno hermano. Probé la demo y dije tengo que comprar el plugin si o si'],
  [5, 640, 452, 'el poder hacer un preset vocal bastante más fácil que con plugins distintos y en solo uno, me ayuda bastante con la facilidad y ahorrándome bastante tiempo de trabajo'],
  [6, 640, 368, 'lokazo bro. 10/10. Easy mix nomás bro. Está perfecto'],
  [7, 640, 332, 'Genial muchísimas gracias! El plugin esta tremendo. logra un buen sonido con parámetros fáciles de entender. no genera latencia']
];
const c = $('carrusel');
const tira = (copia) => DICHOS.map(([n, w, h, t]) => `<li${copia ? ' aria-hidden="true"' : ''}><img src="${MEDIA}dicho-${n}.webp" width="${w}" height="${h}" loading="lazy" alt="${copia ? '' : 'Mensaje de un usuario: ' + t}"></li>`).join('');
c.innerHTML = tira() + tira(true); // la segunda tira hace que la vuelta no se note
let quieto = matchMedia('(prefers-reduced-motion:reduce)').matches, tocado = 0, antes = 0, x = 0, visible = false;
const pausa = $('pausa'), rotulo = () => { pausa.textContent = quieto ? 'Mover' : 'Pausar'; };
pausa.onclick = () => { quieto = !quieto; tocado = 0; rotulo(); }; rotulo();
['pointerdown', 'touchstart', 'wheel', 'keydown'].forEach((e) => c.addEventListener(e, () => { tocado = Date.now() + 3500; }, { passive: true }));
const verCarrusel = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }); verCarrusel.observe(c);
(function mover(t) {
  const dt = Math.min(60, t - antes || 0); antes = t;
  const vuelta = c.children[DICHOS.length].offsetLeft - c.children[0].offsetLeft;
  if (visible && !quieto && Date.now() > tocado) { x += dt * .035; if (x >= vuelta) x -= vuelta; c.scrollLeft = x; } else x = c.scrollLeft % (vuelta || 1);
  requestAnimationFrame(mover);
})(0);

/* barra fija: solo cuando no se ve otro botón de compra */
const visibles = new Set();
const ojo = new IntersectionObserver((es) => { es.forEach((e) => e.isIntersecting ? visibles.add(e.target) : visibles.delete(e.target)); $('barra').classList.toggle('ver', !visibles.size); });
[document.querySelector('#entrada .cta'), $('cierre'), $('temporada')].forEach((e) => ojo.observe(e));
}
