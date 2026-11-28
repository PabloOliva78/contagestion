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

  // El administrador no pisa lo que ha guardado el gestor: se combina.
  await bien(db.from('empresas').update({ notas: 'x' }).eq('id', e.id));
  await db.sincronizar();
  assert.strictEqual(db.pendiente(), false);
  assert.strictEqual((await bien(db.from('registros').select('*'))).length, 1);

  const admin = await entrar(f);
  await bien(admin.from('profiles').update({ activo: false }).eq('id', OTRO));
  b = await entrar(f, OTRO);
  assert.deepStrictEqual(await bien(b.from('empresas').select('*')), []);
});

test('copia local: solo se descarga lo que ha cambiado', async () => {
  const f = crearFalso(), { db, e } = await conEmpresa(f);
  await bien(db.from('registros').insert({ empresa_id: e.id, tipo: 'fact-E', datos: { filas: [1] } }));
  await db.sincronizar();

  const guardado = new Map();
  const cache = {
    leer: async id => guardado.get(id), guardar: async (id, revision, bytes) => { guardado.set(id, { revision, bytes }); },
    borrar: async () => guardado.clear()
  };
  let descargas = 0;
  const abrir = async () => {
    const real = f.fetch(ADMIN);
    const x = crearNube({
      fetch: (url, o) => { if (url.includes('alt=media')) descargas++; return real(url, o); }, motor: initSqlJs, espera: 5, cache,
      pedirToken: async () => ({ token: 't', caduca: Date.now() + 60000 })
    });
    assert.strictEqual((await x.auth.signInWithGoogle()).error, null);
    await new Promise(ok => setTimeout(ok, 100)); // descarga adelantada de libros
    return x;
  };
  const una = await abrir();
  assert.strictEqual(descargas, 2, 'base y libro, la primera vez');
  const libro = await bien(una.from('registros').select('id,datos').eq('tipo', 'fact-E').single());
  await bien(una.from('registros').update({ datos: { filas: [2] } }).eq('id', libro.id));
  await una.sincronizar();

  descargas = 0;
  const dos = await abrir();
  assert.deepStrictEqual((await bien(dos.from('registros').select('datos').eq('id', libro.id).single())).datos.filas, [2]);
  assert.strictEqual(descargas, 0, 'sin cambios no se descarga nada');

  await bien(db.from('empresas').update({ notas: 'otra' }).eq('id', e.id));
  const tres = await entrar(f);
  await bien(tres.from('empresas').update({ notas: 'cambiada fuera' }).eq('id', e.id));
  await tres.sincronizar();
  const cuatro = await abrir();
  assert.strictEqual(descargas, 1, 'solo la base cambiada');
  assert.strictEqual((await bien(cuatro.from('empresas').select('*')))[0].notas, 'cambiada fuera');
  await cuatro.olvidar();
  assert.strictEqual(guardado.size, 0);
});

test('importar espera a que se vuelva a conectar si caduca la sesión', { timeout: 5000 }, async () => {
  const f = crearFalso();
  let db, cortes = 0;
  db = crearNube({
    fetch: f.fetch(ADMIN), motor: initSqlJs, espera: 5, reintento: 5,
    pedirToken: async () => { f.caducado = false; return { token: 't', caduca: Date.now() + 60000 }; },
    avisar: ({ error }) => {
      if (error && error.code === 'sesion' && f.caducado) { cortes++; f.caducado = false; setTimeout(() => db.auth.signInWithGoogle(), 10); f.caducado = true; }
    }
  });
  await db.auth.signInWithGoogle();
  const archivos = Array.from({ length: 60 }, (_, i) => ({ path: `e-1/${i}.pdf`, blob: async () => { if (i === 30) f.caducado = true; return new Blob(['pdf' + i]); } }));
  const r = await db.importar({ empresas: [{ id: 'e-1', nombre: 'Importada' }] }, archivos);
  assert.ok(cortes > 0, 'se ha cortado la sesión');
  assert.deepStrictEqual([r.hechas.archivos, r.avisos], [60, []]);
  const otra = await entrar(f);
  for (const i of [0, 30, 59]) assert.strictEqual(await (await bien(otra.storage.from('documentos').download(`e-1/${i}.pdf`))).text(), 'pdf' + i);
  assert.strictEqual(f.ficheros.filter(x => x.name.endsWith('.pdf') && x.bytes).length, 60, 'sin duplicados');
});

test('un libro que no llegó a subirse no bloquea y se repone al importar', async () => {
  const f = crearFalso(), db = await entrar(f);
  const copiaBD = {
    empresas: [{ id: 'e-1', nombre: 'Importada' }],
    registros: [{ id: 'r-1', empresa_id: 'e-1', tipo: 'prs', datos: { a: 1 } }, { id: 'r-2', empresa_id: 'e-1', tipo: 'sii-cab-R', datos: { filas: [7] } }]
  };
  await db.importar(copiaBD);
  const orden = f.ficheros.map(x => x.name);
  assert.ok(orden.indexOf('libro-r-2.sqlite') < orden.indexOf('datos.sqlite'), 'los libros antes que la base');
  f.ficheros.find(x => x.name === 'libro-r-2.sqlite').trashed = true;

  const otra = await entrar(f);
  assert.deepStrictEqual((await bien(otra.from('registros').select('id,datos'))).map(r => r.id), ['r-1']);
  assert.strictEqual((await otra.from('registros').select('id,datos').eq('id', 'r-2').maybeSingle()).error.code, 'noexiste');
  const r = await otra.importar(copiaBD);
  assert.strictEqual(r.hechas.registros, 1);
  const fin = await entrar(f);
  assert.deepStrictEqual((await bien(fin.from('registros').select('datos').eq('id', 'r-2').single())).datos.filas, [7]);
});

test('dos sesiones: se combinan los cambios y solo se avisa si chocan', async () => {
  const f = crearFalso(), { db: a, e } = await conEmpresa(f);
  await bien(a.from('registros').insert([
    { id: 'r1', empresa_id: e.id, tipo: 'prs', datos: { v: 1 } },
    { id: 'r2', empresa_id: e.id, tipo: 'prs', datos: { v: 1 } },
    { id: 'r3', empresa_id: e.id, tipo: 'prs', datos: { v: 1 } },
    { id: 'l1', empresa_id: e.id, tipo: 'fact-E', datos: { filas: [1] } }
  ]));
  await bien(a.from('leyes').upsert({ id: 'iva', nombre: 'Ley', datos: {} }));
  await a.sincronizar();
  const b = await entrar(f);

  await bien(a.from('registros').update({ datos: { v: 'a' } }).eq('id', 'r1'));
  await bien(a.from('registros').delete().eq('id', 'r3'));
  await bien(a.from('registros').update({ datos: { filas: [2] } }).eq('id', 'l1'));
  await bien(a.from('leyes').upsert({ id: 'rf', nombre: 'Reglamento', datos: {} }));
  await a.sincronizar();

  await bien(b.from('registros').update({ datos: { v: 'b' } }).eq('id', 'r2'));
  await bien(b.from('registros').insert({ id: 'r4', empresa_id: e.id, tipo: 'prs', datos: { v: 'b' } }));
  await bien(b.from('leyes').upsert({ id: 'cc', nombre: 'Otra', datos: {} }));
  await b.sincronizar();
  assert.strictEqual(b.pendiente(), false);

  const c = await entrar(f);
  const filas = await bien(c.from('registros').select('id,datos').order('id'));
  assert.deepStrictEqual(filas.map(r => [r.id, r.datos.v || r.datos.filas[0]]), [['l1', 2], ['r1', 'a'], ['r2', 'b'], ['r4', 'b']]);
  assert.strictEqual((await bien(c.from('leyes').select('*'))).length, 3);
  assert.deepStrictEqual((await bien(b.from('registros').select('datos').eq('id', 'l1').single())).datos.filas, [2], 'relee el libro cambiado');

  // La misma fila cambiada en las dos: se avisa y no se pisa.
  await bien(c.from('registros').update({ datos: { v: 'c' } }).eq('id', 'r1'));
  await c.sincronizar();
  await bien(b.from('registros').update({ datos: { v: 'otra' } }).eq('id', 'r1'));
  await b.sincronizar();
  assert.strictEqual(b.pendiente(), true);
  assert.strictEqual((await bien((await entrar(f)).from('registros').select('datos').eq('id', 'r1').single())).datos.v, 'c');
});

test('copia automática: un solo fichero, una al día, sin pisar una buena con menos datos', async () => {
  const f = crearFalso();
  const abrir = async () => {
    const x = crearNube({
      fetch: f.fetch(ADMIN), motor: initSqlJs, espera: 5, empaquetar: async t => new Blob([JSON.stringify(t)]),
      pedirToken: async () => ({ token: 't', caduca: Date.now() + 60000 })
    });
    await x.auth.signInWithGoogle();
    return x;
  };
  const db = await abrir();
  await bien(db.from('empresas').insert({ id: 'e-1', nombre: 'Alfa' }));
  await bien(db.from('registros').insert([1, 2, 3, 4, 5, 6].map(i => ({ id: 'r' + i, empresa_id: 'e-1', tipo: 'prs', datos: { i } }))));
  await bien(db.from('registros').insert({ id: 'l1', empresa_id: 'e-1', tipo: 'fact-E', datos: { filas: [7] } }));
  const copias = () => f.ficheros.filter(x => x.name === 'copia-automatica.zip');
  const leer = () => JSON.parse(Buffer.from(copias()[0].bytes).toString());

  assert.strictEqual((await (await abrir()).copiaAutomatica()).hecha, false, 'sin empresas guardadas todavía no hay copia');
  await db.sincronizar();
  const otra = await abrir();
  assert.strictEqual((await otra.copiaAutomatica()).hecha, true);
  assert.deepStrictEqual(leer().registros.find(r => r.id === 'l1').datos.filas, [7], 'lleva los libros completos');
  assert.strictEqual((await otra.copiaAutomatica()).motivo, 'reciente');

  await bien(otra.from('registros').update({ datos: { i: 100 } }).eq('id', 'r1'));
  assert.strictEqual((await otra.copiaAutomatica({ forzar: true })).hecha, true);
  assert.strictEqual(copias().length, 1, 'se sustituye, no se acumulan');
  assert.strictEqual(leer().registros.find(r => r.id === 'r1').datos.i, 100);

  await bien(otra.from('registros').delete().in('id', ['r2', 'r3', 'r4', 'r5']));
  copias()[0].modificado = new Date(Date.now() - 2 * 86400000).toISOString();
  assert.match((await otra.copiaAutomatica()).motivo, /la copia anterior tiene/);
  assert.strictEqual(leer().registros.length, 7);

  // La copia sirve para recuperar lo borrado.
  const r = await otra.importar(leer());
  assert.strictEqual(r.hechas.registros, 4);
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
