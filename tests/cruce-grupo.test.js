const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');

const modulo = (nombre, quitar) => { let t = fs.readFileSync(__dirname + '/../' + nombre, 'utf8'); if (quitar) t = t.replace(quitar, ''); return import('data:text/javascript,' + encodeURIComponent(t)); };
const l = (nif, factura, fecha, base, ff) => ({ nif, factura, fecha, ff: ff ?? fecha, base, cuota: base / 10 });

test('cruce del grupo: la recibida en 2026 que la emisora tiene en 2025 se empareja en los dos años', async () => {
  const { cruzarPar } = await modulo('cruce-grupo.js');
  const E = [l('B2', 'A/1/25', '2025-12-30', 100), l('B2', '7', '2025-05-01', 50), l('B2', 'A/9/26', '2026-01-08', 100)];
  const R = [l('A1', 'A/1/25', '2026-01-09', 100, '2025-12-30'), l('A1', '7', '2025-05-01', 50), l('A1', '7', '2026-02-01', 50)];
  const de = (ej) => cruzarPar(E, R, 'A1', 'B2', ej).map((f) => [f.e?.factura ?? null, f.r?.factura ?? null, !!f.otroAnio, !!f.otroN]);
  assert.deepStrictEqual(de(2026), [['A/9/26', null, false, false], ['A/1/25', 'A/1/25', true, false], [null, '7', false, false]], 'la repetida del 7 sigue saliendo');
  assert.deepStrictEqual(de(2025), [['A/1/25', 'A/1/25', true, false], ['7', '7', false, false]]);
  const distinta = cruzarPar([l('B2', '5', '2025-12-01', 100)], [l('A1', '5', '2026-01-01', 90)], 'A1', 'B2', 2026);
  assert.deepStrictEqual(distinta.map((f) => [f.e, !!f.r]), [[null, true]], 'con otro importe no se da por buena');
});

test('espejo: la recibida del ejercicio emitida el año anterior coincide', async () => {
  const { cruzar } = await modulo('espejo.js', /^import .*$/m);
  const f = (k, fecha, base) => ({ k, num: k, fecha, base, cuota: 0, ret: 0 });
  const emi = [f('A1', '2025-12-30', 100), f('A9', '2026-01-08', 100)], rec = [f('A1', '2026-01-09', 100)];
  assert.deepStrictEqual(cruzar(emi, rec, 2026, '').map((x) => [x.a?.k ?? null, x.b?.k ?? null, x.st]), [['A1', 'A1', 'ok'], ['A9', null, 'ko']]);
  assert.deepStrictEqual(cruzar(emi, rec, 2025, '').map((x) => [x.a.k, x.b.k, x.st, x.txt]), [['A1', 'A1', 'ok', 'Coincide: emitida en 2025, registrada en 2026']]);
  assert.strictEqual(cruzar(emi, rec, 2026, '01').length, 2);
});
