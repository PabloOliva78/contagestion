import test from 'node:test';
import assert from 'node:assert';
import { leerLibroIVA } from '../lectores.js';

const cab = ['Asiento', 'Documento', 'Fecha', 'Fecha de la factura', 'NIF', 'Nombre', 'Origen', 'Valor', 'Importe de impuestos', 'Código de impuestos', 'Tipo de libro'];
const fila = (asiento, doc, base, pct, cuota, cod, libro) => [asiento, doc, '2026-11-05', '2026-11-05', 'FR12345678', 'PROVEEDOR', base, pct, cuota, cod, libro];

test('libro de IVA: el autorrepercutido va al repercutido y con el signo de su gemelo del soportado', () => {
  const r = leerLibroIVA([cab,
    fila('HER-1', 'F1', 1000, 21, 210, 'S.UE.NR', 'Impuestos soportados'), // gemelo del soportado (positivo)
    fila('HER-1', 'F1', 1000, 21, -210, 'R.UE.NR', 'Impuestos soportados'), // llega en el soportado y con la cuota en negativo
    fila('HER-2', 'F2', -500, 21, -105, 'S.NC.NR', 'Impuestos soportados'),
    fila('HER-2', 'F2', 500, 21, 105, 'S.NC.ISP.A', 'Impuestos soportados'), // abono: el gemelo es negativo
  ]);
  const por = (cod) => r.find((l) => l.codigo === cod);
  assert.strictEqual(por('R.UE.NR').sentido, 'E');
  assert.strictEqual(por('R.UE.NR').cuota, 210);
  assert.strictEqual(por('R.UE.NR').base, 1000);
  assert.strictEqual(por('S.UE.NR').sentido, 'R');
  assert.strictEqual(por('S.NC.ISP.A').sentido, 'E');
  assert.strictEqual(por('S.NC.ISP.A').base, -500);
  assert.strictEqual(por('S.NC.ISP.A').cuota, -105);
  assert.strictEqual(por('S.NC.ISP.A').pct, -21);
});

test('libro de IVA: I.ALQ e I.INT según el tipo de libro y erratas de código', () => {
  const r = leerLibroIVA([cab,
    fila('HER-3', 'A1', 1000, 19, 190, 'I.ALQ', 'Impuestos repercutidos'),
    fila('HER-4', 'A2', 1000, 19, 190, 'I.INT', 'Impuestos soportados'),
    fila('HER-5', 'A3', 100, 0, 0, 'I.DVE', 'Impuestos soportados'),
    fila('HER-6', 'A4', 1000, 21, 210, 'R.NC.NR', 'Impuestos repercutidos'),
  ]);
  assert.deepStrictEqual(r.filter((l) => /ALQ|INT/.test(l.codigo)).map((l) => [l.codigo, l.sentido]), [['R.I.ALQ', 'E'], ['I.INT', 'R']]);
  assert.ok(r.some((l) => l.codigo === 'I.DV.E'));
  assert.ok(!r.some((l) => '_tl' in l));
});
