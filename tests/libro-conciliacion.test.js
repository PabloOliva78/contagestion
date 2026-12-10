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

const lectores = () => import('file:///' + (__dirname + '/../lectores.js').replace(/\\/g, '/'));

test('Business Central: el asiento es el «Nº mov.» y se completa en lo ya cargado sin duplicar', async () => {
  const { analizar } = await cargar();
  const { leerLibroBC, completarNumeroMov } = await lectores();
  const filas = [['Nº mov.', 'Grupo contable IVA negocio', 'Grupo contable IVA prod.', 'Fecha de IVA', 'Nº documento', 'Tipo', 'Base Imponible', '% IVA', 'Cuota Impuesto', 'CIF/NIF', 'Factura', 'Conversion D365'],
    [6683, 'NAC', 'IVA21', 45664, 'D1', 'Venta', -100, 21, -21, 'B1', 'V1', 'R.NC.NR'],
    [6684, 'NAC', 'IVA21', 45664, 'D1', 'Venta', -100, 21, -21, 'B1', 'V1', 'R.NC.NR']];
  const leidas = leerLibroBC(filas);
  assert.deepStrictEqual(leidas.map((l) => l.asiento), ['6683', '6684']);
  const vieja = { ...leidas[0], asiento: '' };
  const editada = { ...leidas[1], asiento: '', nombre: 'corregido', cuota: 20, orig: ['V1', 'B1', leidas[1].ff, 100, 21, 'R.NC.NR', ''].join('|') };
  const M = completarNumeroMov([vieja, editada], leidas);
  assert.deepStrictEqual([M.get(vieja).asiento, M.get(editada).asiento, M.get(editada).cuota], ['6683', '6684', 20]);
  assert.ok(M.get(editada).orig.endsWith('|6684'));
  assert.strictEqual(completarNumeroMov([...M.values()], leidas).size, 0);
  const h = new Map([['MovimientosIVA', filas]]), base = { movs: [], manuales: [], nominas: {} };
  const ver = (factE) => analizar(h, { ...base, factE, factR: [] }, () => null, leerLibroBC, completarNumeroMov).iva;
  assert.deepStrictEqual([ver([vieja, editada]).completar, ver([vieja, editada]).E.length], [2, 0]);
  assert.deepStrictEqual([ver([...M.values()]).completar, ver([...M.values()]).E.length], [0, 0]);
  assert.deepStrictEqual(ver([vieja]).E.map((l) => l.asiento), ['6684'], 'la que faltaba entra con su número');
  assert.deepStrictEqual(ver([{ ...leidas[1] }]).E.map((l) => l.asiento), ['6683']);
});

test('el 303 cuenta los servicios de Business Central («.SR») en la casilla de su código', async () => {
  const { calcular303 } = await lectores();
  const l = (codigo, base, cuota) => ({ codigo, base, cuota, fecha: '2025-02-01', factura: codigo, nif: 'B1' });
  const c = calcular303([l('R.NC.NR', 100, 21), l('R.NC.NR.SR', 50, 10.5), l('R.NC.SR', 10, 0.4)], [l('S.NC.NR.SR', 200, 42), l('I.PR.GN', 100, -15)], 2025, '1T');
  assert.deepStrictEqual([c.G.rg21.cuota, c.G.rg4.cuota, c.G.ded.cuota, c.devengado, c.deducir], [31.5, 0.4, 42, 31.9, 42]);
  assert.deepStrictEqual(c.detalle.map((d) => d.codigo), ['R.NC.NR', 'R.NC.NR.SR', 'R.NC.SR', 'S.NC.NR.SR']);
});

test('dos líneas con el mismo «Nº mov.»: entra la que falta', async () => {
  const { analizar } = await cargar();
  const { leerLibroBC, completarNumeroMov } = await lectores();
  const filas = [['Nº mov.', 'Grupo contable IVA negocio', 'Grupo contable IVA prod.', 'Fecha de IVA', 'Nº documento', 'Tipo', 'Base Imponible', '% IVA', 'Cuota Impuesto', 'CIF/NIF', 'Factura', 'Conversion D365'],
    [8250, 'NAC', 'IRPF.PROF', 45819, 'D1', 'Compra', 750, 19, -112.5, 'B1', '779', 'I.PR.GN'],
    [8250, 'NAC', 'NO SUJETO', 45819, 'D1', 'Compra', -112.5, 0, 0, 'B1', '779', 'S.NAC.NS']];
  const [ret, ns] = leerLibroBC(filas), h = new Map([['MovimientosIVA', filas]]), base = { movs: [], manuales: [], nominas: {}, factE: [] };
  const ver = (factR) => analizar(h, { ...base, factR }, () => null, leerLibroBC, completarNumeroMov).iva.R.map((x) => x.codigo);
  assert.deepStrictEqual(ver([ret]), ['S.NAC.NS']);
  assert.deepStrictEqual(ver([ret, ns]), []);
  assert.deepStrictEqual(ver([ret, { ...ns, base: 99 }]), [], 'la corregida a mano no vuelve a entrar');
});

test('las facturas anuladas en el SII no cuentan en la conciliación', async () => {
  const { conciliarSiiCompleta } = await lectores();
  const libro = [{ sentido: 'R', factura: 'A1', nif: 'B1', fecha: '2026-01-05', base: 100, cuota: 21, codigo: 'S.NC.NR' }];
  const s = (base, estado) => ({ sentido: 'R', factura: 'A1', nif: 'B1', fecha: '2026-01-05', ej: 2026, per: '1T', base, cuota: base * 0.21, estado });
  const sii = [s(100, 'Correcta'), s(-100, 'Anulada')];
  const c = conciliarSiiCompleta('R', libro, sii, 2026, '1T');
  assert.deepStrictEqual([c.cuadra, c.ts.base, c.ts.cuota], [true, 100, 21]);
});

test('SII: empareja el mismo número escrito con puntos o ceros delante, solo si coinciden NIF e importes', async () => {
  const { conciliarSiiCompleta } = await lectores();
  const l = (factura, nif, base) => ({ sentido: 'R', factura, nif, fecha: '2026-07-05', base, cuota: base / 10, codigo: 'S.NC.RD' });
  const s = (factura, nif, base) => ({ sentido: 'R', factura, nif, fecha: '2026-07-05', ej: 2026, per: '3T', base, cuota: base / 10, estado: 'Correcta' });
  const c = conciliarSiiCompleta('R', [l('2600385', 'B1', 100), l('30014047', 'B2', 200), l('55', 'B3', 10), l('77', 'B4', 10)],
    [s('2.600.385', 'B1', 100), s('0030014047', 'B2', 200), s('0.55', 'B9', 10), s('7.7', 'B4', 11)], 2026, '3T');
  assert.deepStrictEqual([c.A.map((x) => x.fac), c.B.map((x) => x.fac), c.C.length], [['55', '77'], ['0.55', '7.7'], 0]);
});

test('SII trimestral: un mes de recibidas se concilia con su trimestre', async () => {
  const { conciliarSiiCompleta, periodoSii } = await lectores();
  const libro = ['2026-07-05', '2026-09-20'].map((fecha, i) => ({ sentido: 'R', factura: 'F' + i, nif: 'B1', fecha, base: 100, cuota: 21, codigo: 'S.NC.NR' }));
  const sii = libro.map((l) => ({ ...l, ej: 2026, per: '3T', estado: 'Correcta' }));
  assert.deepStrictEqual([periodoSii(sii, 2026, '08'), periodoSii(sii, 2025, '08'), periodoSii([{ sentido: 'R', ej: 2026, per: '08' }], 2026, '08')], ['3T', '08', '08']);
  const c = conciliarSiiCompleta('R', libro, sii, 2026, '07');
  assert.deepStrictEqual([c.cuadra, c.ts.cuota, c.tc.cuota], [true, 42, 42]);
});

// ---- SII (caracterización): fijan lo que hace hoy conciliarSiiCompleta antes de reordenarla por dentro ----
const libE = (factura, base, cuota, codigo = 'R.NAC.GN', fecha = '2026-03-05') => ({ sentido: 'E', factura, nif: 'B1', fecha, base, cuota, codigo });
const siiE = (factura, base, cuota, fecha = '2026-03-05') => ({ sentido: 'E', factura, nif: 'B1', fecha, ej: 2026, per: '03', base, cuota, estado: 'Correcta' });

test('SII (caracterización): margen de 0,10 € por factura', async () => {
  const { conciliarSiiCompleta } = await lectores();
  const ok = conciliarSiiCompleta('E', [libE('F1', 100, 21)], [siiE('F1', 100.09, 21.09)], 2026, '03');
  const ko = conciliarSiiCompleta('E', [libE('F1', 100, 21)], [siiE('F1', 100.2, 21)], 2026, '03');
  assert.deepStrictEqual([ok.cuadra, ok.C.length, ok.cents.length], [true, 0, 1]);
  assert.deepStrictEqual([ko.cuadra, ko.C.length], [false, 1]);
  assert.deepStrictEqual([ok.motivo, ko.motivo], ['', 'Dif. base -0,20 · 1 con importe distinto']); // el veredicto y su motivo salen del propio resultado
});

test('SII (caracterización): una factura y su abono solo en contabilidad se anulan y cuadran', async () => {
  const { conciliarSiiCompleta } = await lectores();
  const c = conciliarSiiCompleta('E', [libE('F1', 100, 21), libE('F2', -100, -21)], [], 2026, '03');
  assert.deepStrictEqual([c.cuadra, c.anuladas, c.comp, c.A.length], [true, 2, 0, 2]);
});

test('SII (caracterización): una factura que falta en el SII descuadra y cuenta como sin emparejar', async () => {
  const { conciliarSiiCompleta } = await lectores();
  const c = conciliarSiiCompleta('E', [libE('F1', 100, 21), libE('F2', 50, 10.5)], [siiE('F1', 100, 21)], 2026, '03');
  assert.deepStrictEqual([c.cuadra, c.A.map((x) => x.fac), c.B.length, c.comp], [false, ['F2'], 0, 0]); // comp solo se calcula cuando cuadra
});

test('SII (caracterización): las no sujetas (R.NAC.NS) solo cuentan si el SII declara la factura', async () => {
  const { conciliarSiiCompleta } = await lectores();
  const sin = conciliarSiiCompleta('E', [libE('N1', 50, 0, 'R.NAC.NS')], [], 2026, '03');
  const con = conciliarSiiCompleta('E', [libE('N1', 50, 0, 'R.NAC.NS')], [siiE('N1', 50, 0)], 2026, '03');
  assert.deepStrictEqual([sin.cuadra, sin.tc.n, con.tc.n, con.cuadra], [true, 0, 1, false]);
});

test('SII (caracterización): los códigos fuera del SII y las fechas fuera del periodo no cuentan', async () => {
  const { conciliarSiiCompleta } = await lectores();
  const c = conciliarSiiCompleta('E', [libE('F1', 100, 21), libE('F2', 70, 0, 'R.UE.VA'), libE('F3', 30, 6.3, 'R.NAC.GN', '2026-04-02')], [siiE('F1', 100, 21)], 2026, '03');
  assert.deepStrictEqual([c.cuadra, c.tc.n, c.tc.base], [true, 1, 100]);
});
