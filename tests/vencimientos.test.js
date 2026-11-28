const test = require('node:test');
const assert = require('node:assert');

const cargar = () => import('data:text/javascript,' + encodeURIComponent(require('fs').readFileSync(__dirname + '/../vencimientos.js', 'utf8')));
const D = s => Date.parse(s + 'T00:00:00Z');
const ev = (fecha, extra) => Object.assign({ fecha: D(fecha), t: 'plazo', txt: 'Mod. 303 · 10/2026', emp: 'Alfa, S.L.', id: 'a', pres: false }, extra);

test('pendientes: vencido y próximo, sin lo presentado', async () => {
  const { pendientes } = await cargar();
  const L = pendientes([ev('2026-11-20'), ev('2026-12-05', { id: 'b' }), ev('2026-12-30'), ev('2026-12-01', { pres: true }), ev('2026-11-20', { t: 'dom' }), ev('2026-01-01')], D('2026-11-28'), 90, 15);
  assert.deepStrictEqual(L.map(o => o.fecha), [D('2026-11-20'), D('2026-12-05')]);
});

test('ics: agrupa empresas, escapa y parte las líneas', async () => {
  const { crearIcs } = await cargar();
  const ics = crearIcs([ev('2026-12-30'), ev('2026-12-30', { emp: 'Beta; Fertilizantes de nombre larguísimo para obligar a partir la línea', id: 'b' })], new Date('2026-11-28T10:00:00Z'));
  assert.strictEqual(ics.match(/BEGIN:VEVENT/g).length, 1);
  assert.match(ics, /DTSTART;VALUE=DATE:20261230\r\nDTEND;VALUE=DATE:20261231/);
  const seguido = ics.replace(/\r\n /g, '');
  assert.match(seguido, /\(2 empresas\)/);
  assert.ok(seguido.includes('Alfa\\, S.L.\\nBeta\\; Fertilizantes'));
  assert.ok(ics.split('\r\n').every(l => Buffer.byteLength(l) <= 75));
});
