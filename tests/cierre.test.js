const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');

test('cierre: con el periodo 3T se revisa el trimestre entero', async () => {
  const codigo = fs.readFileSync(__dirname + '/../cierre.js', 'utf8').replace(/^import .*$/m, 'const leerRegistro = async (db, u, id, tipo) => ({ data: { datos: { filas: db[tipo] ?? [] } } });');
  const { crearCierre } = await import('data:text/javascript,' + encodeURIComponent(codigo));
  globalThis.document ??= { addEventListener() {} };
  const emp = { id: 1, nombre: 'X' }, l = (fecha) => ({ fecha });
  const db = { 'fact-E': [l('2026-07-05'), l('2026-09-01')], 'fact-R': [l('2026-08-01')], 'sii-R': [{ ej: 2026, per: '3T' }] };
  const S = { ejercicio: 2026, periodo: '3T', registros: [], empresas: [emp] }, pedidos = [];
  const C = crearCierre({ db, S, esc: String, render() {}, empOrden: () => [emp], obDelMes: () => [], estadoOb: () => 'ok', hoyUtc: () => 0, empresa: () => emp,
    rangoPeriodo: (ej, p) => (/T/.test(p) ? { desde: ej + '-07-01', hasta: ej + '-09-30' } : { desde: ej + '-' + p + '-01', hasta: ej + '-' + p + '-31' }),
    conciliar: (s, a, b, ej, p) => { pedidos.push(s + p); return { cuadra: true }; } });
  await C.resumir(emp);
  const it = Object.fromEntries(C.comprobar(emp, '3T').it.map((x) => [x[0], x[2]]));
  assert.deepStrictEqual([it['Libro IVA emitidas'], it['Libro IVA recibidas'], it['SII recibidas cargado'], it['Conciliación SII–libro recibidas']], ['2 facturas', '1 facturas', '1 facturas', 'cuadra']);
  assert.ok(pedidos.includes('R3T'));
});
