const test = require('node:test');
const assert = require('node:assert');
const initSqlJs = require('../vendor/sql-wasm.js');
const { crearNube } = require('../nube.js');
const crearFalso = require('./drive-falso.js');

const ADMIN = 'admin@ejemplo.test', OTRO = 'otro@ejemplo.test';

async function entrar(f, correo = ADMIN) {
  const db = crearNube({
    fetch: f.fetch(correo), motor: initSqlJs, espera: 5,
    pedirToken: async () => ({ token: 't', caduca: Date.now() + 60000 })
  });
  const r = await db.auth.signInWithGoogle();
  assert.strictEqual(r.error, null);
  return db;
}
const bien = async q => {
  const r = await q;
  assert.strictEqual(r.error, null, r.error && r.error.message);
  return r.data;
};
async function conEmpresa(f) {
  const db = await entrar(f);
  await bien(db.from('empresas').insert({ nombre: 'Alfa', cif: 'B1' }));
  const [e] = await bien(db.from('empresas').select('*'));
  return { db, e };
}

test('guarda en Drive y se recupera al volver a entrar', async () => {
  const f = crearFalso(), { db, e } = await conEmpresa(f);
  await bien(db.from('obligaciones').insert([
    { empresa_id: e.id, area: 'fiscal', nombre: '303', vencimiento: '2026-04-20' },
    { empresa_id: e.id, area: 'fiscal', nombre: 'sin fecha', vencimiento: null }
  ]));
  await bien(db.from('conciliaciones').insert({ empresa_id: e.id, ejercicio: 2026, periodo: '1T', cuenta: '4750', concepto: 'x', saldo_contable: 100.3, importe_oficial: 0.1 }));
  await bien(db.from('registros').insert({ empresa_id: e.id, tipo: 'prs', ejercicio: 2026, datos: { modelo: '303' } }));
  await bien(db.from('registros').insert({ empresa_id: e.id, tipo: 'fact-E', datos: { filas: [1, 2, 3] } }));
  await db.sincronizar();
  assert.strictEqual(db.pendiente(), false);
  assert.ok(f.ficheros.some(x => x.name === 'datos.sqlite'));
  assert.ok(f.ficheros.some(x => /^libro-.+\.sqlite$/.test(x.name)));

  const otra = await entrar(f);
  assert.strictEqual((await bien(otra.from('empresas').select('*').order('nombre')))[0].cif, 'B1');
  const obl = await bien(otra.from('obligaciones').select('*').order('vencimiento', { nullsFirst: false }));
  assert.deepStrictEqual(obl.map(o => [o.nombre, o.estado]), [['303', 'pendiente'], ['sin fecha', 'pendiente']]);
  assert.strictEqual((await bien(otra.from('conciliaciones').select('*')))[0].diferencia, 100.2);
  const ligeros = await bien(otra.from('registros').select('id,tipo,datos').not('tipo', 'in', '(fact-E,intra)').not('tipo', 'like', 'sii-raw-%'));
  assert.deepStrictEqual(ligeros.map(r => r.tipo), ['prs']);
  const libro = await bien(otra.from('registros').select('id,datos').eq('empresa_id', e.id).eq('tipo', 'fact-E').order('id').limit(1).maybeSingle());
  assert.deepStrictEqual(libro.datos.filas, [1, 2, 3]);

  await bien(otra.from('registros').update({ datos: { filas: [9] } }).eq('id', libro.id));
  await otra.sincronizar();
  const tercera = await entrar(f);
  assert.deepStrictEqual((await bien(tercera.from('registros').select('*').eq('id', libro.id).maybeSingle())).datos.filas, [9]);
});

test('consultas: unicidad de libros, filtros y borrado', async () => {
  const f = crearFalso(), { db, e } = await conEmpresa(f);
  await bien(db.from('registros').insert({ empresa_id: e.id, tipo: 'sii-E', datos: {} }));
  assert.strictEqual((await db.from('registros').insert({ empresa_id: e.id, tipo: 'sii-E', datos: {} })).error.code, '23505');
  assert.match((await db.from('registros').select('id,updated_at')).error.message, /updated_at/);
  assert.ok((await db.from('registros').delete()).error, 'no borra sin filtro');
  assert.strictEqual((await db.from('registros').select('*').eq('id', 'no').single()).error.code, 'PGRST116');
  await bien(db.from('registros').delete().eq('tipo', 'sii-E'));
  assert.deepStrictEqual(await bien(db.from('registros').select('*')), []);
  await bien(db.from('leyes').upsert({ id: 'iva', nombre: 'Ley', datos: { a: 1 } }));
  await bien(db.from('leyes').upsert({ id: 'iva', nombre: 'Ley', datos: { a: 2 } }));
  assert.strictEqual((await bien(db.from('leyes').select('*').eq('id', 'iva').maybeSingle())).datos.a, 2);
  assert.ok((await bien(db.from('auditoria').select('*').order('fecha', { ascending: false }))).length >= 2);
});

test('documentos', async () => {
  const f = crearFalso(), { db, e } = await conEmpresa(f);
  const path = e.id + '/2026/factura.pdf';
  await bien(db.storage.from('documentos').upload(path, new Blob(['uno'], { type: 'application/pdf' }), { upsert: true }));
  await bien(db.storage.from('documentos').upload(path, new Blob(['dos'], { type: 'application/pdf' }), { upsert: true }));
  await db.sincronizar();
  const otra = await entrar(f);
  assert.strictEqual(await (await bien(otra.storage.from('documentos').download(path))).text(), 'dos');
  await bien(otra.storage.from('documentos').remove([path]));
  assert.ok((await otra.storage.from('documentos').download(path)).error);
});

test('usuarios y roles', async () => {
  const f = crearFalso(), { db, e } = await conEmpresa(f);
  await bien(db.from('empresas').insert({ nombre: 'Privada' }));
  await bien(db.from('leyes').upsert({ id: 'iva', nombre: 'Ley', datos: {} }));
  await bien(db.usuarios.asignar(OTRO, [e.id], 'consulta'));

  let b = await entrar(f, OTRO);
  assert.deepStrictEqual((await bien(b.from('empresas').select('*'))).map(x => x.nombre), ['Alfa']);
  assert.strictEqual((await bien(b.from('profiles').select('*').eq('id', OTRO).maybeSingle())).rol, 'consulta');
  assert.strictEqual((await bien(b.from('leyes').select('*'))).length, 1);
  assert.strictEqual((await b.from('registros').insert({ empresa_id: e.id, tipo: 'prs' })).error.code, '42501');
  assert.ok((await b.usuarios.asignar('x@ejemplo.test', [e.id], 'gestor')).data);
  assert.strictEqual(f.ficheros.find(x => x.name.startsWith('Alfa')).permisos.length, 1, 'quien no es propietario no comparte');

  await bien(db.from('profiles').update({ rol: 'gestor' }).eq('id', OTRO));
  b = await entrar(f, OTRO);
  await bien(b.from('registros').insert({ empresa_id: e.id, tipo: 'prs', datos: { de: 'gestor' } }));
  await b.sincronizar();
  assert.strictEqual(b.pendiente(), false);

  // El administrador no pisa lo que ha guardado el gestor.
  await bien(db.from('empresas').update({ notas: 'x' }).eq('id', e.id));
  await db.sincronizar();
  assert.strictEqual(db.pendiente(), true);

  const admin = await entrar(f);
  await bien(admin.from('profiles').update({ activo: false }).eq('id', OTRO));
  b = await entrar(f, OTRO);
  assert.deepStrictEqual(await bien(b.from('empresas').select('*')), []);
});

test('borrar empresa e importar copia', async () => {
  const f = crearFalso(), { db, e } = await conEmpresa(f);
  await db.sincronizar();
  await bien(db.from('empresas').delete().eq('id', e.id));
  assert.deepStrictEqual(await bien((await entrar(f)).from('empresas').select('*')), []);

  let cierre;
  const r = await db.importar({
    empresas: [{ id: 'e-1', nombre: 'Importada', datos: {} }],
    obligaciones: [{ id: 'o-1', empresa_id: 'e-1', area: 'fiscal', nombre: '111' }],
    registros: [{ id: 'r-1', empresa_id: 'e-1', tipo: 'intra', datos: { n: 1 } }, { id: 'r-2', empresa_id: 'no-existe', tipo: 'prs', datos: {} }]
  }, [{ path: 'e-1/a.pdf', blob: async () => new Blob(['pdf']) }], () => { cierre = cierre || db.auth.signOut(); });
  assert.match((await cierre).error.message, /importación/, 'no se cierra la sesión importando');
  assert.deepStrictEqual(r.hechas, { empresas: 1, obligaciones: 1, conciliaciones: 0, registros: 1, archivos: 1 });
  assert.strictEqual(r.avisos.length, 1);
  const otra = await entrar(f);
  assert.strictEqual((await bien(otra.from('registros').select('*').eq('id', 'r-1').single())).datos.n, 1);
  assert.strictEqual(await (await bien(otra.storage.from('documentos').download('e-1/a.pdf'))).text(), 'pdf');
});
