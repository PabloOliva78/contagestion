const test = require('node:test');
const assert = require('node:assert');

const cargar = () => import('data:text/javascript,' + encodeURIComponent(require('fs').readFileSync(__dirname + '/../tipos.js', 'utf8')));

test('cada año tiene su tipo y el cambio de año respeta el anterior', async () => {
  const { tipoEn, periodoPrevio, sinFrecuencias } = await cargar();
  const e = { tipoBase: 'PYME', tipo: 'GE', tipos: { 2026: 'GE' } };
  assert.deepStrictEqual([tipoEn(e, 2025), tipoEn(e, 2026), tipoEn(e, 2027)], ['PYME', 'GE', 'PYME']);
  assert.deepStrictEqual(periodoPrevio(e, 2026, '01'), [2025, '4T'], 'enero mensual viene del 4T de un año trimestral');
  assert.deepStrictEqual(periodoPrevio(e, 2027, '1T'), [2026, '12'], '1T trimestral viene de diciembre de un año mensual');
  assert.deepStrictEqual(periodoPrevio(e, 2026, '05'), [2026, '04']);
  assert.deepStrictEqual(periodoPrevio(e, 2025, '3T'), [2025, '2T']);
  assert.deepStrictEqual(periodoPrevio({}, 2026, '1T'), [2025, '4T']);
  assert.strictEqual(periodoPrevio(e, 2026, 'A'), null);
  assert.deepStrictEqual(sinFrecuencias({ 2026: { f: { 303: 'T' }, m: ['x'] }, 2025: { f: { 303: 'M' } } }, 2026), { 2026: { f: {}, m: ['x'] }, 2025: { f: { 303: 'M' } } });
  assert.strictEqual(sinFrecuencias({}, 2026), null);
});
