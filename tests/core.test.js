const test = require('node:test');
const assert = require('node:assert');
const C = require('../core.js');
const PLAN = require('../plan.js');

let n = 0;
const asiento = (fecha, lineas, tipo = 'normal') => ({
  id: 'a' + (++n), orden: n, tipo, fecha, concepto: 'Prueba', documento: '',
  lineas: lineas.map(([cuenta, debe, haber]) => ({ cuenta, concepto: '', debe: debe * 100, haber: haber * 100 }))
});

const ejemplo = () => [
  asiento('2026-01-01', [['572', 10000, 0], ['100', 0, 10000]]),
  asiento('2026-02-01', [['600', 1000, 0], ['472', 210, 0], ['400', 0, 1210]]),
  asiento('2026-03-01', [['430', 3630, 0], ['700', 0, 3000], ['477', 0, 630]]),
  asiento('2026-04-01', [['640', 500, 0], ['572', 0, 500]]),
  asiento('2026-05-01', [['662', 100, 0], ['572', 0, 100]]),
  asiento('2026-12-31', [['6300', 350, 0], ['4752', 0, 350]])
];

test('importes en formato español', () => {
  assert.strictEqual(C.aCentimos('1.234,56'), 123456);
  assert.strictEqual(C.aCentimos('1234.5'), 123450);
  assert.strictEqual(C.aCentimos('1.000'), 100000);
  assert.strictEqual(C.aCentimos('-12,05'), -1205);
  assert.strictEqual(C.aCentimos(''), 0);
  for (const malo of ['abc', '1,234.56', '1,2,3', '12.34,5', '1,999']) assert.ok(Number.isNaN(C.aCentimos(malo)), malo);
  assert.strictEqual(C.formato(-123456789), '-1.234.567,89');
});

test('validación de asientos', () => {
  const bueno = asiento('2026-01-01', [['5720001', 10, 0], ['100', 0, 10]]);
  assert.deepStrictEqual(C.validarAsiento(bueno, PLAN), []);
  assert.match(C.validarAsiento(asiento('2026-01-01', [['572', 10, 0], ['100', 0, 9]]), PLAN)[0], /no cuadra/);
  assert.match(C.validarAsiento(asiento('2026-02-30', [['572', 1, 0], ['100', 0, 1]]), PLAN)[0], /fecha/);
  assert.match(C.validarAsiento(asiento('2026-01-01', [['999', 1, 0], ['100', 0, 1]]), PLAN)[0], /no está en el plan/);
});

test('pérdidas y ganancias', () => {
  const r = C.perdidasGanancias(ejemplo(), 2026);
  assert.strictEqual(r.explotacion, 150000);
  assert.strictEqual(r.financiero, -10000);
  assert.strictEqual(r.antesImpuestos, 140000);
  assert.strictEqual(r.resultado, 105000);
});

test('balance cuadrado y saldos según signo', () => {
  const a = ejemplo().concat(asiento('2026-06-01', [['400', 2000, 0], ['572', 0, 2000]]));
  const b = C.balance(a, 2026);
  assert.strictEqual(b.activo, b.patrimonio + b.pasivo);
  assert.ok(b.secciones.deud.cuentas.some(c => c.cuenta === '400'), 'proveedor con saldo deudor va al activo');
});

test('cierre y apertura', () => {
  const a = ejemplo();
  const antes = C.balance(a, 2026);
  const nuevos = C.asientosDeCierre(a, 2026).map((x, i) => Object.assign({ id: 'c' + i, orden: 100 + i, documento: '' }, x));
  assert.deepStrictEqual(nuevos.map(x => x.tipo), ['regularizacion', 'cierre', 'apertura']);
  for (const x of nuevos) assert.deepStrictEqual(C.validarAsiento(x, PLAN), []);
  const todos = a.concat(nuevos);
  assert.ok(C.saldos(todos, x => C.ejercicioDe(x) === 2026).every(s => s.saldo === 0));
  assert.strictEqual(C.perdidasGanancias(todos, 2026).resultado, 105000);
  for (const anio of [2026, 2027]) {
    const b = C.balance(todos, anio);
    assert.strictEqual(b.activo, antes.activo);
    assert.strictEqual(b.activo, b.patrimonio + b.pasivo);
  }
});

test('toda cuenta del plan base tiene sitio en balance o resultados', () => {
  for (const { codigo } of PLAN) {
    const a = [asiento('2026-01-01', [[codigo, 1, 0], ['572', 0, 1]])];
    const b = C.balance(a, 2026);
    assert.strictEqual(b.activo, b.patrimonio + b.pasivo, codigo);
  }
});

test('copias de seguridad', () => {
  const copia = { app: 'ContaGestion', version: 1, empresas: [{ id: '"><x', nombre: 'Demo', nif: '', cuentas: PLAN, asientos: ejemplo(), cerrados: [] }] };
  const leida = C.leerCopia(JSON.parse(JSON.stringify(copia)));
  assert.strictEqual(leida.empresas[0].id, 'e1');
  assert.strictEqual(leida.empresas[0].asientos.length, 6);
  assert.throws(() => C.leerCopia({}), /no es válida/);
  copia.empresas[0].asientos[0].lineas[0].debe += 1;
  assert.throws(() => C.leerCopia(copia), /no cuadra/);
});

test('CSV protegido frente a fórmulas', () => {
  assert.strictEqual(C.csv([['=1+1', 'a;b', '-5,00']]), "﻿'=1+1;\"a;b\";-5,00");
});
