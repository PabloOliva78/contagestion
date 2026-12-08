// 4720.0: D365 deja a 0,00 el apunte de las facturas con inversión del sujeto pasivo (S.ISP.NR / S.ISP.RD). La cuota se trae del libro de IVA soportado.
// No se guarda nada ni se toca el extracto: se calcula cada vez que se enseña la cuenta.
import { claveAsiento } from './iva-cuentas.js?v=641';

const CODIGOS = new Set(['S.ISP.NR', 'S.ISP.RD']);
const r2 = (x) => Math.round(x * 100) / 100;

// lineas: apuntes de la 4720.0 (extracto y a mano) · libro: libro de IVA soportado. Devuelve los apuntes con la cuota puesta.
export function ponerCuotaIsp(lineas, libro) {
  const meses = new Set(lineas.filter((l) => !l.manual).map((l) => String(l.fecha).slice(0, 7))); // solo meses cuyo extracto está cargado
  const conImporte = new Set(lineas.filter((l) => l.debe || l.haber).map((l) => claveAsiento(l.asiento)));
  const G = new Map();
  for (const x of libro) {
    if (!CODIGOS.has(x.codigo)) continue;
    const k = claveAsiento(x.asiento);
    if (!k || conImporte.has(k) || !meses.has(String(x.fecha).slice(0, 7))) continue;
    const g = G.get(k) ?? G.set(k, { fecha: x.fecha, asiento: x.asiento, nombre: x.nombre ?? '', cuota: 0 }).get(k);
    g.cuota += +x.cuota || 0;
  }
  const nuevas = [...G].filter(([, g]) => Math.abs(g.cuota) >= 0.005).map(([k, g]) => ({
    fecha: g.fecha, cuenta: '472000000', digitos: '472000000', asiento: g.asiento, desc: `Cuota ISP traída del libro · ${g.nombre}`.trim(),
    debe: r2(g.cuota), haber: 0, firma: `isp:${k}`, editado: ['debe'],
  }));
  // y su liquidación ficticia, igual que la que ya tiene la cuenta: al haber, por el importe de esas cuotas, en los meses ya liquidados
  const liquidacion = new Map(lineas.filter((l) => l.haber > 0 && /^[A-Z]{2,4}-\d{1,6}$/.test(String(l.asiento))).map((l) => [String(l.fecha).slice(0, 7), l]));
  const porMes = new Map();
  for (const l of nuevas) { const m = String(l.fecha).slice(0, 7); porMes.set(m, (porMes.get(m) ?? 0) + l.debe); }
  const ficticias = [...porMes].filter(([m, imp]) => liquidacion.has(m) && Math.abs(imp) >= 0.005).map(([m, imp]) => ({
    fecha: liquidacion.get(m).fecha, cuenta: '472000000', digitos: '472000000', asiento: liquidacion.get(m).asiento, desc: 'Liquidación de IVA ficticia · cuotas ISP',
    debe: 0, haber: r2(imp), firma: `isp:liq:${m}`, editado: ['haber'],
  }));
  const puestos = new Set(nuevas.map((l) => claveAsiento(l.asiento)));
  return lineas.filter((l) => l.debe || l.haber || !puestos.has(claveAsiento(l.asiento))).concat(nuevas, ficticias); // si el apunte a 0,00 estaba en el extracto, se sustituye
}
