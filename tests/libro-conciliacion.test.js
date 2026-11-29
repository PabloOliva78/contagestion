const test = require('node:test');
const assert = require('node:assert');

const cargar = () => import('data:text/javascript,' + encodeURIComponent(require('fs').readFileSync(__dirname + '/../libro-conciliacion.js', 'utf8')));

const hojas = () => new Map([
  ['ImptoReper', [['IVA']]],
  ['CosSal', [
    [null, 'FECHA', 'SALARIOS', 'KILOMETRAJE', 'INDEMNIZACIONES', 'SS EMPRESA', 'SS EMP + TRAB', 'RETENCIONES ', 'ANTICIPOS', ' EMBARGOS', 'SEGURO', 'LIQUIDO'],
    [null, 46053, 1000, 0, 0, 300, 360, 100, 0, 0, 0, 840],
    [null, 46081, 2000, 0, 0, 600, 720, 200, 0, 0, 0, 1680],
    [null, 46112, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
  ]],
  ['ExCta4750.01', [
    [null, 'Cuenta contable:', null, 475000001],
    [null, 'Fecha', 'Asiento', 'Concepto', 'Debe', 'Haber'],
    [null, 44561, 'C2021', 'antes del arranque', 5, 0],
    [null, 46041, 'PN1000487', 'ya está con otro prefijo', 10, 0],
    [null, 46041, 'PM-200', 'dos iguales, solo hay uno', 0, 7],
    [null, 46041, 'PM-200', 'dos iguales, solo hay uno', 0, 7]
  ]]
]);

test('solo se propone lo que no está en la aplicación', async () => {
  const { analizar } = await cargar();
  const linea = (factura, extra) => Object.assign({ factura, nif: 'B1', base: 100, cuota: 21, codigo: 'R.NC.NR', ff: '2026-01-01', asiento: 'A', sentido: 'E' }, extra);
  const actual = {
    factE: [linea('F1', { asiento: 'otro', ff: '2026-02-02' }), linea('F2', { base: 90, orig: 'F2|B1|2026-01-01|100|21|R.NC.NR|A' })], factR: [],
    movs: [{ cuenta: '475000001', fecha: '2022-01-01', asiento: 'X', debe: 1, haber: 0 }, { cuenta: '475000001', fecha: '2026-01-19', asiento: 'PN-01000487', debe: 10, haber: 0 }],
    manuales: [{ cuenta: '475000001', fecha: '2026-01-19', asiento: '200', debe: 0, haber: 7 }],
    nominas: { 2026: { '01': { salarios: 999 }, '02': { c_pago: 1 } } }
  };
  const P = analizar(hojas(), actual, filas => (filas.length ? [linea('F1'), linea('F2'), linea('F3')] : null));
  assert.deepStrictEqual(P.iva.E.map(l => l.factura), ['F3'], 'ni lo ya cargado ni lo corregido a mano');
  assert.deepStrictEqual(P.extractos.nuevos.map(l => [l.asiento, l.haber]), [['PM-200', 7]]);
  assert.strictEqual(P.extractos.anteriores, 1);
  assert.deepStrictEqual(P.nominas.nuevos.map(n => [n.anio, n.mes, n.datos.ssTrab]), [[2026, '02', 120]], 'enero ya tiene datos; marzo viene vacío');
});

test('la empresa se reconoce por el NIF de la cabecera', async () => {
  const { empresaDelLibro } = await cargar();
  const h = new Map([['CosSal', [[null, 'PRUEBA S.L.'], [null, 'ES-B12345678']]]]);
  assert.strictEqual(empresaDelLibro(h, [{ nombre: 'Prueba', cif: 'B12345678' }, { nombre: 'Otra', cif: 'B2' }]).nombre, 'Prueba');
  assert.strictEqual(empresaDelLibro(h, [{ nombre: 'Otra', cif: 'B2' }]), null);
});

test('en Business Central (solo Fertinova) el IVA sale de MovimientosIVA y no se pierden apuntes idénticos', async () => {
  const { analizar, esBC, HOJAS } = await cargar();
  assert.ok(HOJAS('MovimientosIVA'));
  assert.deepStrictEqual([esBC({ nombre: 'FERTINOVA' }), esBC({ nombre: 'Otra' }), esBC({ nombre: 'Otra', datos: { programa: 'BC' } })], [true, false, true]);
  const h = hojas().set('MovimientosIVA', [['x']]);
  const l = { factura: 'V1', nif: 'B1', base: 10, cuota: 2.1, codigo: 'R.NC.NR', ff: '2026-01-01', asiento: '', sentido: 'E' };
  const actual = { factE: [], factR: [], movs: [], manuales: [], nominas: {} };
  const d365 = () => null, bc = () => [{ ...l }, { ...l }];
  assert.deepStrictEqual(analizar(h, actual, d365, bc).iva.E.map((x) => x.rep ?? 1), [1, 2]);
  assert.strictEqual(analizar(h, actual, d365, null).iva.leidas, 0, 'las demás empresas siguen leyendo ImptoReper e ImptoSopor');
  assert.strictEqual(analizar(h, { ...actual, factE: [l, { ...l, rep: 2 }] }, d365, bc).iva.E.length, 0, 'volver a cargarlo no duplica');
});
