// D365 deja a 0,00 el apunte del IVA soportado de la inversión del sujeto pasivo (S.ISP.NR / S.ISP.RD, cuenta 4720.0) y de las adquisiciones
// intracomunitarias (S.UE.*, cuenta 4722.0). La cuota se trae del libro de IVA soportado.
// No se guarda nada ni se toca el extracto: se calcula cada vez que se enseña la cuenta.
import { claveAsiento, COD_4722 } from './iva-cuentas.js?v=641';

export const CUOTAS = {
  c472000: { cuenta: '472000000', codigos: new Set(['S.ISP.NR', 'S.ISP.RD']), que: 'ISP', pre: 'isp:' },
  c472200: { cuenta: '472200000', codigos: new Set(COD_4722), que: 'intracomunitaria', pre: 'isp:ue:' },
};
const r2 = (x) => Math.round(x * 100) / 100;

// Los apuntes que faltan (cuotas y liquidación ficticia) de las dos cuentas, para la conciliación con los libros. mayor: todo el extracto.
export function apuntesQueFaltan(mayor, libro) {
  const ext = mayor.filter((l) => String(l.digitos).startsWith('472'));
  return Object.keys(CUOTAS).flatMap((k) => {
    const propias = ext.filter((l) => (k === 'c472000' ? String(l.digitos).startsWith('4720') : l.digitos === CUOTAS[k].cuenta));
    return ponerCuotaIsp(propias, libro, ext, k).filter((l) => String(l.firma ?? '').startsWith('isp:'));
  });
}

// lineas: apuntes de la cuenta (extracto y a mano) · libro: libro de IVA soportado · extracto: apuntes de todas las 472 (dicen qué meses están cargados y
// cuál es el asiento de liquidación, porque la 4722.0 puede venir entera a 0,00). Devuelve los apuntes de la cuenta con la cuota puesta.
export function ponerCuotaIsp(lineas, libro, extracto = lineas, k = 'c472000') {
  const { cuenta, codigos, que, pre } = CUOTAS[k];
  const meses = new Set(extracto.filter((l) => !l.manual).map((l) => String(l.fecha).slice(0, 7))); // solo meses cuyo extracto está cargado
  const conImporte = new Set(lineas.filter((l) => l.debe || l.haber).map((l) => claveAsiento(l.asiento)));
  const G = new Map();
  for (const x of libro) {
    if (!codigos.has(x.codigo)) continue;
    const a = claveAsiento(x.asiento);
    if (!a || conImporte.has(a) || !meses.has(String(x.fecha).slice(0, 7))) continue;
    const g = G.get(a) ?? G.set(a, { fecha: x.fecha, asiento: x.asiento, nombre: x.nombre ?? '', cuota: 0 }).get(a);
    g.cuota += +x.cuota || 0;
  }
  const nuevas = [...G].filter(([, g]) => Math.abs(g.cuota) >= 0.005).map(([a, g]) => ({
    fecha: g.fecha, cuenta, digitos: cuenta, asiento: g.asiento, desc: `Cuota ${que} traída del libro · ${g.nombre}`.trim(),
    debe: r2(g.cuota), haber: 0, firma: `${pre}${a}`, editado: ['debe'],
  }));
  // y su liquidación ficticia, igual que la que ya tiene la cuenta: al haber, por el importe de esas cuotas, en los meses ya liquidados
  const liquidacion = new Map(extracto.filter((l) => l.haber > 0 && /^[A-Z]{2,4}-\d{1,6}$/.test(String(l.asiento))).map((l) => [String(l.fecha).slice(0, 7), l]));
  const porMes = new Map();
  for (const l of nuevas) { const m = String(l.fecha).slice(0, 7); porMes.set(m, (porMes.get(m) ?? 0) + l.debe); }
  const ficticias = [...porMes].filter(([m, imp]) => liquidacion.has(m) && Math.abs(imp) >= 0.005).map(([m, imp]) => ({
    fecha: liquidacion.get(m).fecha, cuenta, digitos: cuenta, asiento: liquidacion.get(m).asiento, desc: `Liquidación de IVA ficticia · cuotas ${que}`,
    debe: 0, haber: r2(imp), firma: `${pre}liq:${m}`, editado: ['haber'],
  }));
  const puestos = new Set(nuevas.map((l) => claveAsiento(l.asiento)));
  return lineas.filter((l) => l.debe || l.haber || !puestos.has(claveAsiento(l.asiento))).concat(nuevas, ficticias); // si el apunte a 0,00 estaba en el extracto, se sustituye
}
