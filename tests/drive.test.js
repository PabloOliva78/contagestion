const test = require('node:test');
const assert = require('node:assert');
const initSqlJs = require('../vendor/sql-wasm.js');
const Db = require('../db.js');
const Drive = require('../drive.js');
const crearFalso = require('./drive-falso.js');
const PLAN = require('../plan.js');

const ejemplo = () => ({
  app: 'ContaGestion', version: 1,
  empresas: [{
    id: 'e1', nombre: "Empresa de prueba 'ñ'", nif: 'B00000000', cuentas: PLAN, cerrados: [2025],
    documentos: [{ driveId: 'abc_-123', nombre: 'factura.pdf', tipo: 'application/pdf', tamano: 2048, ejercicio: 2026, fecha: '2026-03-02', descripcion: '' }],
    asientos: [{
      id: 'a1', orden: 1, tipo: 'normal', fecha: '2026-03-01', concepto: 'Importe grande', documento: 'F-1',
      lineas: [
        { cuenta: '572', concepto: '', debe: 123456789012, haber: 0 },
        { cuenta: '100', concepto: 'x', debe: 0, haber: 123456789012 }
      ]
    }]
  }, { id: 'e2', nombre: 'Vacía', nif: '', cuentas: [], cerrados: [], asientos: [], documentos: [] }]
});

test('SQLite: se guarda y se lee igual', async () => {
  const SQL = await initSqlJs();
  const bytes = Db.escribir(SQL, ejemplo());
  assert.strictEqual(Buffer.from(bytes.slice(0, 15)).toString(), 'SQLite format 3');
  const leido = Db.leer(SQL, bytes);
  const esperado = ejemplo();
  esperado.empresas[0].cuentas = esperado.empresas[0].cuentas.slice().sort((a, b) => (a.codigo < b.codigo ? -1 : 1));
  assert.deepStrictEqual(leido, esperado);
});

test('SQLite: rechaza ficheros ajenos', async () => {
  const SQL = await initSqlJs();
  assert.throws(() => Db.leer(SQL, new Uint8Array([1, 2, 3, 4])), /No se puede leer/);
  const otra = new SQL.Database();
  otra.run('CREATE TABLE t (x)');
  assert.throws(() => Db.leer(SQL, otra.export()), /No se puede leer/);
});

const CORREO_A = 'admin@ejemplo.test', CORREO_B = 'otro@ejemplo.test';
function entorno() {
  const f = crearFalso();
  f.cliente = (correo = CORREO_A) => Drive.crear({ carpeta: 'BASE DATOS SQLITE', nombre: 'contagestion.sqlite', token: () => 't', fetch: f.fetch(correo) });
  return f;
}
const bytes = (...n) => new Uint8Array(n);

test('Drive: una carpeta y una base por empresa', async () => {
  const f = entorno(), a = f.cliente();
  const r = await a.crearEmpresa("Empresa 'A'", bytes(1));
  await a.crearEmpresa('Empresa B', bytes(2));
  assert.strictEqual(r.rol, 'admin');
  assert.deepStrictEqual(f.ficheros.map(x => x.name), ['BASE DATOS SQLITE', "Empresa 'A'", 'contagestion.sqlite', 'Empresa B', 'contagestion.sqlite']);
  await assert.rejects(a.crearEmpresa('Empresa B', bytes(3)), { codigo: 'existe' });
  await a.guardar(r, bytes(9));
  const lista = await f.cliente().listarEmpresas();
  assert.strictEqual(lista.length, 2);
  assert.deepStrictEqual([...await a.leer(lista[0].fichero)], [9]);
});

test('Drive: acceso y roles', async () => {
  const f = entorno(), a = f.cliente(), b = f.cliente(CORREO_B);
  const r = await a.crearEmpresa('A', bytes(1));
  await a.crearEmpresa('Privada', bytes(1));
  assert.deepStrictEqual(await b.listarEmpresas(), [], 'sin acceso no ve nada');

  await a.darAcceso(r.carpeta, CORREO_B, 'reader');
  let [suya] = await b.listarEmpresas();
  assert.strictEqual(suya.rol, 'consulta');
  assert.strictEqual(suya.propietario, CORREO_A);
  await assert.rejects(b.guardar(suya, bytes(7)), { codigo: 'permiso' });
  await assert.rejects(b.darAcceso(r.carpeta, 'x@ejemplo.test', 'writer'), { codigo: 'permiso' });

  await a.darAcceso(r.carpeta, CORREO_B.toUpperCase(), 'writer');
  assert.strictEqual((await a.permisos(r.carpeta)).length, 2, 'cambia el rol sin duplicar');
  [suya] = await b.listarEmpresas();
  assert.strictEqual(suya.rol, 'gestor');
  await b.guardar(suya, bytes(8));
  await assert.rejects(a.guardar(r, bytes(9)), { codigo: 'conflicto' });
  await assert.rejects(b.papeleraEmpresa(r.carpeta), { codigo: 'permiso' });
  await assert.rejects(a.darAcceso(r.carpeta, CORREO_B, 'owner'), /Rol no válido/);

  const [, permiso] = await a.permisos(r.carpeta);
  await a.quitarAcceso(r.carpeta, permiso.id);
  assert.deepStrictEqual(await b.listarEmpresas(), []);
});

test('Drive: documentos solo dentro de su empresa', async () => {
  const f = entorno(), a = f.cliente();
  const r = await a.crearEmpresa('A', bytes(1)), otra = await a.crearEmpresa('B', bytes(1));
  const id = await a.subirDocumento(new File(['hola'], "factura d'abril.pdf", { type: 'application/pdf' }), r.carpeta);
  assert.strictEqual(await (await a.descargarDocumento(id, r.carpeta)).text(), 'hola');
  await assert.rejects(a.descargarDocumento(id, otra.carpeta), { codigo: 'ajeno' });
  await assert.rejects(a.aPapelera(id, otra.carpeta), { codigo: 'ajeno' });
  await a.aPapelera(id, r.carpeta);
  assert.ok(f.ficheros.find(x => x.id === id).trashed);
  await a.papeleraEmpresa(otra.carpeta);
  assert.strictEqual((await a.listarEmpresas()).length, 1);
});

test('Drive: localiza la base de la versión anterior sin crear nada', async () => {
  const f = entorno(), a = f.cliente();
  assert.strictEqual(await a.antigua(), null);
  assert.strictEqual(f.ficheros.length, 0);
});

test('Drive: sesión caducada y sin conexión', async () => {
  const f = entorno();
  f.caducado = true;
  await assert.rejects(f.cliente().listarEmpresas(), { codigo: 'sesion' });
  await assert.rejects(Drive.crear({ carpeta: 'c', nombre: 'x', token: () => null, fetch: f.fetch(CORREO_A) }).listarEmpresas(), { codigo: 'sesion' });
  await assert.rejects(Drive.crear({ carpeta: 'c', nombre: 'x', token: () => 't', fetch: async () => { throw new TypeError(); } }).listarEmpresas(), { codigo: 'red' });
});
