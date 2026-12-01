const test = require('node:test');
const assert = require('node:assert');
const mod = () => import('../iva-cuentas.js');
const ap = (digitos, asiento, debe, haber, fecha = '2026-03-10', desc = '') => ({ digitos, cuenta: digitos, asiento, debe, haber, fecha, desc });
const li = (asiento, codigo, cuota, fecha = '2026-03-10') => ({ asiento, codigo, cuota, base: 0, fecha, factura: asiento, nombre: 'P' });

test('472200001: al cargar el PDF el asiento 01… al debe lleva el prefijo DUA', async () => {
  const { prefijoAsiento } = await import('../lectores.js');
  const l = (debe, haber, asiento) => prefijoAsiento({ digitos: '472200001', asiento, debe, haber, desc: '' }, 'HER');
  assert.deepStrictEqual([l(10, 0, '01019417'), l(0, 10, 'HER-4670'), l(0, 10, '01019418')], ['DUA-01019417', 'HER-4670', '01019418']);
});

test('PDF de D365: el asiento partido en dos líneas se junta', async () => {
  const { leerMayorPdf } = await import('../lectores.js');
  const t = (x, y, str) => ({ x, y, str });
  const r = leerMayorPdf([[t(40, 500, '10/03/2026'), t(148, 500, 'MAX-'), t(280, 500, '472000000'), t(500, 500, 'EUR'), t(520, 500, '5,00'), t(540, 500, '0,00'), t(560, 500, '5,00'), t(580, 500, '0,00'), t(148, 490, '110010270'), t(400, 490, 'Factura')]]);
  assert.strictEqual(r[0].asiento, 'MAX-110010270');
});

test('472 / 477: cada cuenta se compara solo con sus códigos del libro', async () => {
  const { conciliarIva } = await mod();
  const mayor = [ap('472000000', 'MAX-110000001', 21, 0), ap('472000000', '110000002', 10, 0), ap('472200000', 'MAX-110000003', 42, 0), ap('472200001', 'DUA-110000004', 100, 0), ap('472000000', 'MAX-110000005', 5, 0)];
  const libro = [li('MAX-110000001', 'S.NC.NR', 21), li('MAX-110000001', 'I.PR.SR', -15), li('MAX-110000002', 'S.ISP.NR', 10.5), li('MAX-110000003', 'S.UE.NR', 42), li('MAX-110000004', 'DUA', 100), li('MAX-110000006', 'S.NC.RD', 3), li('MAX-110000007', 'S.NC.EX', 0)];
  const r = (k) => conciliarIva(k, mayor, libro, 2026, '2026-01-01', '2026-12-31');
  const nac = r('4720');
  assert.deepStrictEqual(nac.filas.map((f) => [f.asiento, f.est, f.dif]), [['MAX-110000001', 'ok', 0], ['MAX-110000002', 'dif', -0.5], ['MAX-110000005', 'cta', 5], ['MAX-110000006', 'libro', -3]]);
  const { COD_4720 } = await mod();
  assert.strictEqual(COD_4720.length, 10);
  assert.strictEqual(conciliarIva('4720', [], [li('MAX-110000008', 'S.NC.EX.RARO', 1)], 2026, '2026-01-01', '2026-12-31').filas.length, 0);
  assert.deepStrictEqual(r('4722').filas.map((f) => f.est), ['ok']);
  assert.deepStrictEqual(r('47221').filas.map((f) => f.est), ['ok']);
});

test('472 / 477: aparta liquidación y apertura, deja fuera los códigos de otras cuentas y avisa de la otra cuenta', async () => {
  const { conciliarIva } = await mod();
  const mayor = [ap('477000000', 'MAX-100000001', 0, 21), ap('477000000', 'MAX-110000002', 0, 8), ap('477000000', 'MAX-4130', 29, 0, '2026-03-31'), ap('475000001', 'MAX-4130', 0, 29, '2026-03-31'), ap('477000000', 'C2025', 0, 99, '2026-01-01'), ap('472000000', 'MAX-110000009', 7, 0)];
  const E = [li('MAX-100000001', 'R.NC.NR', 21), li('MAX-110000002', 'R.UE.NR', -8)];
  const x = conciliarIva('477', mayor, E, 2026, '2026-01-01', '2026-03-31');
  assert.deepStrictEqual(x.filas.map((f) => f.est), ['ok', 'cta']);
  assert.deepStrictEqual([x.liq.n, x.liq.imp, x.aper.n, x.tot.cuota, x.tot.imp, x.tot.dif], [1, -29, 1, 21, 29, 8]);
  const y = conciliarIva('4722', mayor, [li('MAX-110000009', 'S.UE.NR', 7)], 2026, '2026-01-01', '2026-03-31');
  assert.deepStrictEqual([y.filas[0].est, y.filas[0].otra], ['libro', '472000000']);
});
