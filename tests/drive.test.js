const test = require('node:test');
const assert = require('node:assert');
const initSqlJs = require('../vendor/sql-wasm.js');
const Db = require('../db.js');
const Drive = require('../drive.js');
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

// Drive simulado en memoria: carpetas, ficheros y revisiones.
function falso() {
  const f = { ficheros: [], caducado: false };
  const meta = x => ({ id: x.id, name: x.name, headRevisionId: 'r' + x.revision, trashed: x.trashed });
  const nuevo = m => {
    const x = Object.assign({ id: 'f' + (f.ficheros.length + 1), revision: 0, trashed: false, parents: [], bytes: null }, m);
    f.ficheros.push(x);
    return x;
  };
  f.fetch = async (url, o) => {
    assert.strictEqual(o.headers.Authorization, 'Bearer t');
    if (f.caducado) return new Response('{}', { status: 401 });
    const u = new URL(url), metodo = o.method || 'GET', id = u.pathname.split('/files/')[1];
    const x = f.ficheros.find(y => y.id === id);
    if (u.searchParams.get('uploadType') === 'resumable') {
      const creado = nuevo(JSON.parse(o.body));
      return new Response('', { headers: { Location: 'https://www.googleapis.com/upload/drive/v3/files/' + creado.id + '?sesion=1' } });
    }
    if (metodo === 'PUT' || u.searchParams.get('uploadType') === 'media') {
      x.revision++;
      x.bytes = new Uint8Array(await o.body.arrayBuffer());
      return Response.json(meta(x));
    }
    if (metodo === 'POST') return Response.json(meta(nuevo(JSON.parse(o.body))));
    if (metodo === 'PATCH') return Response.json(meta(Object.assign(x, JSON.parse(o.body))));
    if (u.searchParams.has('q')) {
      const q = u.searchParams.get('q');
      const nombre = q.match(/name = '((?:\\.|[^'])*)'/)[1].replace(/\\(.)/g, '$1');
      const padre = (q.match(/'([^']+)' in parents/) || [])[1];
      return Response.json({ files: f.ficheros.filter(y => !y.trashed && y.name === nombre && (!padre || y.parents.includes(padre))).map(meta) });
    }
    if (!x) return new Response('{}', { status: 404 });
    if (u.searchParams.get('alt') === 'media') return new Response(x.bytes);
    return Response.json(meta(x));
  };
  f.cliente = () => Drive.crear({ carpeta: 'BASE DATOS SQLITE', nombre: 'contagestion.sqlite', token: () => 't', fetch: f.fetch });
  return f;
}

test('Drive: crea la base en su carpeta, la abre y la guarda', async () => {
  const f = falso(), a = f.cliente();
  assert.deepStrictEqual(await a.buscar(), []);
  await a.crear(new Uint8Array([1, 2]));
  await a.guardar(new Uint8Array([3, 4]));
  const b = f.cliente();
  assert.deepStrictEqual([...await b.abrir((await b.buscar())[0])], [3, 4]);
  assert.deepStrictEqual(f.ficheros.map(x => x.name), ['BASE DATOS SQLITE', 'contagestion.sqlite']);
  assert.deepStrictEqual(f.ficheros[1].parents, ['f1']);
});

test('Drive: documentos en una subcarpeta por empresa', async () => {
  const f = falso(), a = f.cliente();
  const doc = new File(['hola'], "factura d'abril.pdf", { type: 'application/pdf' });
  const id = await a.subirDocumento(doc, "Empresa 'A'");
  await a.subirDocumento(doc, "Empresa 'A'");
  const otro = f.cliente();
  await otro.subirDocumento(doc, "Empresa 'A'");
  assert.strictEqual(f.ficheros.filter(x => x.mimeType === 'application/vnd.google-apps.folder').length, 2, 'no duplica carpetas');
  assert.strictEqual(await (await a.descargarDocumento(id)).text(), 'hola');
  await a.aPapelera(id);
  assert.ok(f.ficheros.find(x => x.id === id).trashed);
});

test('Drive: no pisa lo guardado por otro equipo', async () => {
  const f = falso(), a = f.cliente(), b = f.cliente();
  await a.crear(new Uint8Array([1]));
  await b.abrir((await b.buscar())[0]);
  await b.guardar(new Uint8Array([2]));
  await assert.rejects(a.guardar(new Uint8Array([9])), { codigo: 'conflicto' });
  assert.deepStrictEqual([...f.ficheros[1].bytes], [2]);
});

test('Drive: sesión caducada y sin conexión', async () => {
  const f = falso();
  f.caducado = true;
  await assert.rejects(f.cliente().buscar(), { codigo: 'sesion' });
  await assert.rejects(Drive.crear({ carpeta: 'c', nombre: 'x', token: () => null, fetch: f.fetch }).buscar(), { codigo: 'sesion' });
  await assert.rejects(Drive.crear({ carpeta: 'c', nombre: 'x', token: () => 't', fetch: async () => { throw new TypeError(); } }).buscar(), { codigo: 'red' });
});
