// Cruce de facturas del grupo: empareja lo que la empresa A emite a B con lo que B tiene en Recibidas de A.
const r2 = (x) => Math.round((Number(x) || 0) * 100 + (x < 0 ? -1e-9 : 1e-9)) / 100 + 0;
const nifN = (n) => String(n ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^ES(?=[A-Z0-9]{9}$)/, '');
const facN = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^0+/, '');
const espCruce = (l) => /\.I\.(ALQ|INT)/i.test(String(l.codigo ?? ''));
const anioDe = (l) => String(l.fecha ?? '').slice(0, 4);
const iguales = (a, b) => Math.abs(a.base - b.base) < 0.01 && Math.abs(a.cuota - b.cuota) < 0.01;

// facturas de un libro con una empresa del grupo, agrupadas por nº de factura (si una factura trae línea especial de alquiler o intereses, solo cuenta esa, como en el 232)
export function facturasCon(libro, nifOtra, ej) {
  const L = (libro ?? []).filter((l) => anioDe(l) === String(ej) && nifN(l.nif) === nifOtra), M = new Map();
  const conEsp = new Set(L.filter(espCruce).map((l) => facN(l.factura)));
  L.forEach((l) => {
    const k = facN(l.factura) || `s/n ${l.asiento ?? ''}`; if (conEsp.has(k) && !espCruce(l)) return;
    const o = M.get(k) ?? { k, factura: String(l.factura ?? '').trim(), fecha: l.ff || l.fecha, anio: String(ej), base: 0, cuota: 0 };
    o.base = r2(o.base + (+l.base || 0)); o.cuota = r2(o.cuota + (+l.cuota || 0)); M.set(k, o);
  });
  return [...M.values()];
}

// emitidas = libro de Emitidas de A; recibidas = libro de Recibidas de B. Devuelve las parejas { e, r, otroN, otroAnio } del ejercicio.
export function cruzarPar(emitidas, recibidas, nifA, nifB, ej) {
  const LE = (emitidas ?? []).filter((l) => nifN(l.nif) === nifB), LR = (recibidas ?? []).filter((l) => nifN(l.nif) === nifA);
  const em = facturasCon(LE, nifB, ej), re = facturasCon(LR, nifA, ej);
  const rs = new Map(re.map((x) => [x.k, x])), filas = [];
  em.forEach((x) => { const y = rs.get(x.k); if (y) rs.delete(x.k); filas.push({ e: x, r: y ?? null }); });
  const solasR = [...rs.values()];
  // la misma factura (número e importes) registrada en el otro lado en otro año: p. ej. emitida en 2025 y contabilizada por la receptora en 2026
  const otrosAnios = (L, nif) => [...new Set(L.map(anioDe))].filter((a) => a && a !== String(ej)).flatMap((a) => facturasCon(L, nif, a));
  if (solasR.length || filas.some((f) => !f.r)) {
    const oE = otrosAnios(LE, nifB), oR = otrosAnios(LR, nifA), clave = (x) => `${x.anio}|${x.k}`;
    const conPareja = (L) => new Set(L.map(clave)); // las que ya tienen la suya en su propio año no sirven para otra (así se ven los registros repetidos)
    const usadasR = conPareja(oR), usadasE = conPareja(oE);
    const buscar = (x, otras, usadas) => (x.k.startsWith('s/n ') ? -1 : otras.findIndex((y) => y.k === x.k && iguales(x, y) && !usadas.has(clave(y))));
    for (let i = solasR.length - 1; i >= 0; i--) {
      const j = buscar(solasR[i], oE, usadasR); if (j < 0) continue;
      filas.push({ e: oE.splice(j, 1)[0], r: solasR.splice(i, 1)[0], otroAnio: true });
    }
    filas.filter((f) => !f.r).forEach((f) => { const j = buscar(f.e, oR, usadasE); if (j >= 0) { f.r = oR.splice(j, 1)[0]; f.otroAnio = true; } });
  }
  // sin el mismo nº de factura: se empareja por el mismo importe (posible factura registrada con otro número)
  filas.filter((f) => !f.r).forEach((f) => { const i = solasR.findIndex((y) => iguales(f.e, y)); if (i >= 0) { f.r = solasR.splice(i, 1)[0]; f.otroN = true; } });
  solasR.forEach((y) => filas.push({ e: null, r: y }));
  return filas;
}
