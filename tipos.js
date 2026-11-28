// Tipo de empresa por ejercicio: 'GE' liquida por meses y 'PYME' por trimestres.
// Manda lo puesto para ese año (registro «tipoej», en e.tipos); si no, el tipo por defecto de la ficha (e.tipoBase).
export const tipoEn = (e, anio) => e?.tipos?.[anio] || e?.tipoBase || e?.tipo || null;

// Periodo anterior al que se liquida. Al saltar de año se usa el último periodo según el tipo que tenía la empresa ese año
// (si no tiene tipo, se mantiene el mismo reparto, meses o trimestres).
export function periodoPrevio(e, anio, periodo) {
  const trim = /^[1-4]T$/.test(periodo);
  if (!trim && !/^\d\d$/.test(periodo)) return null;
  const n = trim ? Number(periodo[0]) : Number(periodo);
  if (n > 1) return [anio, trim ? `${n - 1}T` : String(n - 1).padStart(2, '0')];
  const tipo = tipoEn(e, anio - 1);
  const antesTrim = tipo ? tipo === 'PYME' : trim;
  return [anio - 1, antesTrim ? '4T' : '12'];
}

// Al cambiar el tipo de un año, las frecuencias elegidas a mano en «Liquidaciones» de ese año dejan de valer.
export function sinFrecuencias(datos, anio) {
  if (!datos?.[anio]?.f || !Object.keys(datos[anio].f).length) return null;
  return { ...datos, [anio]: { ...datos[anio], f: {} } };
}
