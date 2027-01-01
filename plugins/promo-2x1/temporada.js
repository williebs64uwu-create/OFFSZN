/* OFFSZN · banner del 2x1
   El 2x1 es permanente: se ve "normal", sin reloj porque no tiene cierre.
   Para una oferta con cierre real: pon su tema y su FIN aquí, y la misma fecha en server/src/shared/config/promo2x1Delivery.js. */
(function () {
  const TEMA = 'normal', FIN = null; // ej.: 'navidad' y Date.parse('2027-12-26T00:00:00-05:00'); al llegar al FIN vuelve a "normal"
  const TXT = {
    navidad: {
      titulo: 'Oferta de Navidad', sub: '',
      pestana: 'Oferta de Navidad 2x1: Easy Mix + Easy Master | OFFSZN',
      regalo: 'Regalo de Navidad',
      wa: 'la oferta de Navidad 2x1 (Easy Mix + Easy Master)'
    },
    anonuevo: {
      titulo: 'Oferta de Año Nuevo', sub: '',
      pestana: 'Oferta de Año Nuevo 2x1: Easy Mix + Easy Master | OFFSZN',
      regalo: 'Regalo de Año Nuevo',
      wa: 'la oferta de Año Nuevo 2x1 (Easy Mix + Easy Master)'
    },
    normal: {
      titulo: 'Oferta 2x1', sub: '',
      pestana: 'Oferta 2x1: Easy Mix + Easy Master gratis | OFFSZN',
      regalo: 'De regalo',
      wa: 'el 2x1 (Easy Mix + Easy Master)'
    },
    fin: {
      titulo: 'El 2x1 terminó', sub: 'Easy Mix sigue disponible en su página.',
      pestana: 'Easy Mix + Easy Master | OFFSZN', regalo: '', wa: 'Easy Mix'
    }
  };
  let forzada = null;
  const actual = () => forzada || (FIN && Date.now() < FIN ? TEMA : 'normal');

  // Dibujo original en SVG: pinos y edificios hechos con barras de medidor de volumen.
  const n = (x) => Math.round(x * 10) / 10;
  const azar = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const rect = (x, y, w, h, c, r) => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${r ?? 1.5}" fill="${c}"/>`;

  function navidad(W, H) {
    const r = azar(11), COL = ['#ffd25e', '#5fb8ff', '#ff8a5c', '#d08cff'];
    let s = `<path d="M0 ${H - 44}Q${W * .25} ${H - 74} ${W * .52} ${H - 42}T${W} ${H - 56}V${H}H0Z" fill="#6f0a1a"/>`;
    const pino = (x, base, h) => {
      const f = Math.round(h / 8); let t = rect(x - 2.5, base - 6, 5, 8, '#3a1a12');
      for (let i = 0; i < f; i++) {
        const w = 6 + (i / (f - 1)) * h * .62;
        t += rect(x - w / 2, base - h + i * 8 - 2, w, 5.6, '#1f8a5b', 2.4);
        if (i > 0) t += rect(x - w / 2 + (i * 7) % Math.max(4, w - 6), base - h + i * 8 - 1.2, 5, 4, COL[i % 4], 2);
      }
      return t + `<circle cx="${n(x)}" cy="${n(base - h - 6)}" r="3.6" fill="#fff"/>`;
    };
    const lado = Math.min(W * .22, 330);
    for (let x = 14, i = 0; x < lado; x += 34 + r() * 14, i++) {
      const h = Math.max(26, (W > 760 ? 70 : 36) - i * 8 + r() * 8);
      s += pino(x, H - 15 - r() * 4, h) + pino(W - x, H - 15 - r() * 4, h - 6 + r() * 8);
    }
    s += `<path d="M0 ${H - 18}Q${W * .2} ${H - 30} ${W * .45} ${H - 17}T${W} ${H - 22}V${H}H0Z" fill="#fff6ee"/>`;
    // guirnalda: la cuerda cae entre ganchos y cada foco cuelga de ella
    const tramos = Math.max(3, Math.round(W / 150)), paso = W / tramos;
    let cuerda = '', focos = '';
    for (let t = 0; t < tramos; t++) {
      const x0 = t * paso, caida = 22 + (t % 2) * 7;
      cuerda += `M${n(x0)} 4Q${n(x0 + paso / 2)} ${4 + caida * 2} ${n(x0 + paso)} 4`;
      for (let k = 1; k < 6; k++) {
        const u = k / 6, x = x0 + paso * u, y = 4 + caida * 4 * u * (1 - u), c = COL[(t * 5 + k) % 4];
        focos += `<g class="t-foco" style="animation-delay:-${n(r() * 2.6)}s"><circle cx="${n(x)}" cy="${n(y + 9)}" r="9" fill="${c}" opacity=".22"/><path d="M${n(x)} ${n(y + 2)}c5 3 5 12 0 14c-5-2-5-11 0-14z" fill="${c}"/></g>${rect(x - 1.8, y - 1, 3.6, 4, '#2b0a10', 1)}`;
      }
    }
    s += `<path d="${cuerda}" fill="none" stroke="#2b0a10" stroke-width="1.6"/>${focos}`;
    for (let i = 0; i < Math.round(W / 24); i++) s += `<circle class="t-nieve" cx="${n(r() * W)}" cy="0" r="${n(1 + r() * 1.5)}" fill="#fff" opacity="${n(.4 + r() * .4)}" style="animation-duration:${n(8 + r() * 8)}s;animation-delay:-${n(r() * 14)}s"/>`;
    return s;
  }

  function anonuevo(W, H) {
    const r = azar(29); let s = '';
    for (let i = 0; i < Math.round(W / 16); i++) s += `<circle cx="${n(r() * W)}" cy="${n(r() * H * .7)}" r="${n(.6 + r() * .8)}" fill="#fff" opacity="${n(.3 + r() * .5)}"/>`;
    // fuegos artificiales: un ecualizador en círculo
    const fuego = (x, y, R, c, c2, d) => {
      let g = '';
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * Math.PI * 2, l = R * (.55 + .45 * Math.abs(Math.sin(i * 1.9))), a0 = R * .24;
        g += `<path d="M${n(x + Math.cos(a) * a0)} ${n(y + Math.sin(a) * a0)}L${n(x + Math.cos(a) * l)} ${n(y + Math.sin(a) * l)}" stroke="${i % 2 ? c : c2}"/>`;
      }
      return `<g class="t-rayo" stroke-width="2.6" stroke-linecap="round" style="animation-delay:-${d}s"><circle cx="${n(x)}" cy="${n(y)}" r="${n(R)}" fill="none"/>${g}</g>`;
    };
    const m = W > 760, R = m ? 74 : 31;
    s += fuego(W * (m ? .13 : .09), H * (m ? .4 : .1), R, '#ffb21f', '#fff1c4', 1.6) + fuego(W * (m ? .87 : .92), H * (m ? .34 : .11), R * .95, '#ff6a3d', '#ffd25e', 2.6);
    s += fuego(W * (m ? .22 : .5), H * (m ? .16 : .085), R * .62, '#5fb8ff', '#e3f3ff', .6);
    if (m) s += fuego(W * .795, H * .74, R * .5, '#d08cff', '#f3e3ff', 3.4);
    // ciudad: barras de volumen con la punta encendida
    for (let x = 2, i = 0; x < W; x += 11, i++) {
      const borde = Math.abs(x / W - .5) * 2, h = 10 + (12 + borde * 30) * (.35 + .65 * Math.abs(Math.sin(i * 1.31) * Math.cos(i * .47)));
      const seg = Math.max(2, Math.floor(h / 6));
      for (let k = 0; k < seg; k++) s += rect(x, H - 5 - k * 6, 8, 4.4, k === seg - 1 ? '#ffb21f' : '#2b3a86', 1);
    }
    return s;
  }

  // todo el año: un medidor de volumen que sube hacia los lados y deja libre el título
  function normal(W, H) {
    const r = azar(17), COL = ['#7a3a06', '#a95508', '#d9780a', '#ff9f0a', '#ffc35c']; let s = '';
    for (let x = 3, i = 0; x < W; x += 13, i++) {
      const borde = Math.pow(Math.abs(x / W - .5) * 2, 1.7), alto = H * (.1 + borde * .62) * (.45 + .55 * Math.abs(Math.sin(i * 1.31) * Math.cos(i * .47))) + 6;
      const seg = Math.max(2, Math.round(alto / 8)); let g = '';
      for (let k = 0; k < seg; k++) g += rect(x, H - 6 - k * 8, 9, 5.6, COL[Math.min(4, Math.floor(k / seg * 5))], 1.5);
      s += `<g class="t-barra" style="animation-delay:-${n(r() * 3)}s;animation-duration:${n(1.8 + r() * 1.6)}s">${g}</g>`;
    }
    return s;
  }

  let caja, reloj, pintada = '';
  function escena() {
    const svg = caja.querySelector('.t-escena'); if (!svg) return;
    const W = caja.clientWidth, H = caja.clientHeight, k = caja.dataset.t + W + 'x' + H;
    if (k === pintada || !W) return; pintada = k;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = ({ navidad, anonuevo, normal })[caja.dataset.t](W, H);
  }
  function tic() {
    if (caja && caja.dataset.t !== actual()) return pintar();
    if (!reloj) return;
    const q = Math.max(0, Math.floor((FIN - Date.now()) / 1000));
    [Math.floor(q / 86400), Math.floor(q / 3600) % 24, Math.floor(q / 60) % 60, q % 60].forEach((v, i) => { reloj[i].textContent = i ? String(v).padStart(2, '0') : v; });
  }
  function pintar() {
    const t = actual(), x = TXT[t];
    caja.dataset.t = t; document.documentElement.dataset.temporada = t; pintada = '';
    caja.innerHTML = (t === 'fin' ? '' : '<svg class="t-escena" aria-hidden="true" preserveAspectRatio="none"></svg>') +
      `<p class="t-titulo">${x.titulo}</p>` + (x.sub ? `<p class="t-sub">${x.sub}</p>` : '') + (!FIN || t !== TEMA ? '' :
      '<div class="t-reloj" role="timer" aria-label="Tiempo que queda de la oferta"><span><b></b>días</span><span><b></b>horas</span><span><b></b>min</span><span><b></b>seg</span></div>');
    reloj = FIN && t === TEMA ? caja.querySelectorAll('.t-reloj b') : null;
    document.title = x.pestana;
    document.querySelectorAll('[data-temporada]').forEach((e) => { const v = x[e.dataset.temporada]; if (v != null) e.textContent = v; });
    escena(); tic();
    window.dispatchEvent(new CustomEvent('temporada', { detail: { temporada: t, textos: x } }));
  }
  window.TEMPORADA = { actual, textos: () => TXT[actual()], ver: (t) => { forzada = TXT[t] ? t : null; pintar(); } };
  function iniciar() {
    caja = document.getElementById('temporada'); if (!caja) return;
    const p = new URLSearchParams(location.search).get('temporada'); if (TXT[p]) forzada = p; // ?temporada=anonuevo para revisar
    pintar(); setInterval(tic, 1000);
    const ro = new ResizeObserver(escena); ro.observe(caja);
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', iniciar) : iniciar();
})();
