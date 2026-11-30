const test = require('node:test');
const assert = require('node:assert');

const cargar = () => import('data:text/javascript,' + encodeURIComponent(require('fs').readFileSync(__dirname + '/../quitar-excel.js', 'utf8')));

test('quita lo de Excel y deja los PDF y lo apuntado a mano', async () => {
  const { quitarDe, grupoDe } = await cargar();
  const libro = quitarDe({ tipo: 'fact-E', datos: { filas: [{ src: 'a.xlsx' }, {}, { src: 'a mano', manual: true }] } });
  assert.deepStrictEqual([libro.quita, libro.datos.filas.length], [2, 1]);
  const mayor = quitarDe({ tipo: 'may-mov', datos: { filas: [{ src: 'm.xlsx' }, { src: 'm.PDF' }, {}] } });
  assert.deepStrictEqual([mayor.quita, mayor.datos.filas.map((x) => x.src)], [1, ['m.PDF', undefined]]);
  assert.strictEqual(quitarDe({ tipo: 'may-mov', datos: { filas: [{ src: 'm.pdf' }] } }), null);
  assert.strictEqual(quitarDe({ tipo: 'fact-R', datos: { filas: [{ src: 'x.xlsx' }] } }).datos, null);
  assert.strictEqual(quitarDe({ tipo: 'arch-extractos', datos: { nombre: 'm.pdf' } }), null);
  assert.strictEqual(quitarDe({ tipo: 'arch-extractos', datos: { nombre: 'm.xlsx' } }).archivos, 1);
  const nom = quitarDe({ tipo: 'nominas', datos: { '01': { salarios: 1, _c: [], c_pago: 2 }, '02': { salarios: 3 } } });
  assert.deepStrictEqual([nom.quita, nom.datos], [2, { '01': { c_pago: 2 } }]);
  for (const tipo of ['prs', 'prspdf', 'notif', 'dua', 'ctacfg', 'liqiva', 'doc-rmca', 'iloc']) assert.strictEqual(grupoDe(tipo), null, tipo);
});

test('deshacer une la copia con lo que haya sin repetir', async () => {
  const { mezclar, quitarDe } = await cargar();
  const datos = { filas: [{ factura: 'A', src: 'a.xlsx' }, { factura: 'M', manual: true }] };
  const q = quitarDe({ tipo: 'fact-E', datos });
  assert.deepStrictEqual(mezclar('fact-E', q.datos, datos).filas.map((x) => x.factura).sort(), ['A', 'M']);
  assert.strictEqual(mezclar('fact-E', datos, datos), null);
  assert.deepStrictEqual(mezclar('nominas', { '01': { c_pago: 2 } }, { '01': { salarios: 1, c_pago: 9 } }), { '01': { salarios: 1, c_pago: 2 } });
});
