// Diseño y animaciones de Programa Contabilidad para los impresos 111, 115, 123, 303 y 349.
// Solo retoca la apariencia después de pintar: agrupa cada sección en su recuadro y anima casillas y filas. No toca cálculos ni datos.
export function activarModelosAeat(raiz) {
  const MODELOS = new Set(['111', '115', '123', '303', '349']);
  let antes = {}, claveAntes = '';
  const quieto = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  // cada título de sección y lo que le sigue pasan a un recuadro redondeado
  function agrupar(f) {
    let caja = null;
    for (const h of [...f.children]) {
      if (h.classList.contains('f303-sec')) { caja = document.createElement('div'); caja.className = 'asec'; h.before(caja); caja.append(h); } else if (caja) caja.append(h);
    }
  }
  // el importe sube contando hasta su valor (como al abrir el modelo en Programa Contabilidad)
  function contar(el, texto) {
    const fin = parseFloat(texto.replace(/\./g, '').replace(',', '.'));
    if (!fin) return;
    const t0 = performance.now(), fmt = (n) => n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' });
    const paso = (t) => { const k = Math.min(1, (t - t0) / 500); el.textContent = k < 1 ? fmt(fin * (1 - (1 - k) ** 3)) : texto; if (k < 1) requestAnimationFrame(paso); };
    requestAnimationFrame(paso);
  }

  function vestir() {
    for (const f of raiz.querySelectorAll('.f303:not([data-apc])')) {
      f.dataset.apc = '1';
      const n = f.querySelector(':scope > .f303-top .mod b')?.textContent.trim();
      if (!MODELOS.has(n)) continue;
      f.classList.add('apc', `apc-${n}`);
      f.parentElement.classList.add('apc-zona');
      agrupar(f);
      // 349: números de casilla del resumen (la cuarta fila queda sin número: no es exactamente la casilla 04)
      if (n === '349') f.querySelectorAll('.bx > b:empty').forEach((b, i) => { if (i < 3) b.textContent = `0${i + 1}`; });
      // misma empresa, modelo y periodo = se ha editado algo (destello en lo que cambie); si no, se acaba de abrir (entrada escalonada)
      const clave = [n, ...[...f.querySelectorAll('.idbox span')].map((s) => s.textContent)].join('|');
      const abre = clave !== claveAntes, ahora = {};
      f.querySelectorAll('.bx').forEach((bx, i) => {
        const v = bx.querySelector(':scope > .v'), txt = v ? v.textContent : bx.querySelector('input')?.value ?? '';
        ahora[i] = txt;
        if (quieto()) return;
        if (abre) { if (v && /,\d\d$/.test(txt)) contar(v, txt); } else if (antes[i] !== undefined && antes[i] !== txt) bx.classList.add('fl');
      });
      antes = ahora; claveAntes = clave;
      if (abre && !quieto()) {
        f.classList.add('apc-anim');
        setTimeout(() => f.classList.remove('apc-anim'), 800);
        [...f.parentElement.querySelectorAll('tbody tr')].slice(0, 24).forEach((tr, i) => { tr.classList.add('apc-rin'); tr.style.animationDelay = `${i * 30}ms`; });
      }
    }
    if (!raiz.querySelector('.f303.apc')) { claveAntes = ''; raiz.querySelectorAll('.apc-zona').forEach((z) => z.classList.remove('apc-zona')); }
  }

  new MutationObserver(vestir).observe(raiz, { childList: true, subtree: true });
  vestir();

  // casilla elegida (pulso) y onda al pulsar casillas y botones
  raiz.addEventListener('pointerdown', (ev) => {
    const el = ev.target.closest?.('.apc .bx, .apc-zona button');
    if (!el) return;
    if (el.classList.contains('bx')) { el.closest('.apc').querySelectorAll('.bx.sel').forEach((x) => x.classList.remove('sel')); el.classList.add('sel'); }
    if (quieto() || el.disabled) return;
    const r = el.getBoundingClientRect(), d = Math.max(r.width, r.height) * 2, s = document.createElement('span');
    s.className = 'apc-onda';
    s.style.cssText = `width:${d}px;height:${d}px;left:${ev.clientX - r.left - d / 2}px;top:${ev.clientY - r.top - d / 2}px`;
    el.append(s);
    setTimeout(() => s.remove(), 600);
  });
}
