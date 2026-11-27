// Conversión entre los datos de ContaGestión y un fichero SQLite (con sql.js).
// Los importes se guardan en céntimos (columnas *_cent).
(function (global) {
  const Core = typeof module !== 'undefined' ? require('./core.js') : global.Core;

  const ESQUEMA = `
    CREATE TABLE meta (clave TEXT PRIMARY KEY, valor TEXT NOT NULL);
    CREATE TABLE empresas (id INTEGER PRIMARY KEY, nombre TEXT NOT NULL, nif TEXT NOT NULL);
    CREATE TABLE cuentas (empresa_id INTEGER NOT NULL, codigo TEXT NOT NULL, nombre TEXT NOT NULL, PRIMARY KEY (empresa_id, codigo));
    CREATE TABLE asientos (id INTEGER PRIMARY KEY, empresa_id INTEGER NOT NULL, tipo TEXT NOT NULL, fecha TEXT NOT NULL, concepto TEXT NOT NULL, documento TEXT NOT NULL);
    CREATE TABLE apuntes (asiento_id INTEGER NOT NULL, linea INTEGER NOT NULL, cuenta TEXT NOT NULL, concepto TEXT NOT NULL, debe_cent INTEGER NOT NULL, haber_cent INTEGER NOT NULL, PRIMARY KEY (asiento_id, linea));
    CREATE TABLE ejercicios_cerrados (empresa_id INTEGER NOT NULL, ejercicio INTEGER NOT NULL);
    CREATE TABLE documentos (empresa_id INTEGER NOT NULL, drive_id TEXT NOT NULL, nombre TEXT NOT NULL, tipo TEXT NOT NULL, tamano INTEGER NOT NULL, ejercicio INTEGER NOT NULL, fecha TEXT NOT NULL, descripcion TEXT NOT NULL);
  `;

  // datos -> Uint8Array con el fichero SQLite.
  function escribir(SQL, datos) {
    const db = new SQL.Database();
    try {
      db.run(ESQUEMA);
      db.run('BEGIN');
      const insertar = (sql, valores) => db.run(sql, valores);
      insertar('INSERT INTO meta VALUES (?,?)', ['app', 'ContaGestion']);
      insertar('INSERT INTO meta VALUES (?,?)', ['version', '1']);
      let idAsiento = 0;
      datos.empresas.forEach((e, i) => {
        const idEmpresa = i + 1;
        insertar('INSERT INTO empresas VALUES (?,?,?)', [idEmpresa, e.nombre, e.nif || '']);
        e.cuentas.forEach(c => insertar('INSERT OR REPLACE INTO cuentas VALUES (?,?,?)', [idEmpresa, c.codigo, c.nombre]));
        e.cerrados.forEach(a => insertar('INSERT INTO ejercicios_cerrados VALUES (?,?)', [idEmpresa, a]));
        (e.documentos || []).forEach(d => insertar('INSERT INTO documentos VALUES (?,?,?,?,?,?,?,?)',
          [idEmpresa, d.driveId, d.nombre, d.tipo, d.tamano, d.ejercicio, d.fecha, d.descripcion]));
        e.asientos.slice().sort((a, b) => a.orden - b.orden).forEach(a => {
          idAsiento++;
          insertar('INSERT INTO asientos VALUES (?,?,?,?,?,?)', [idAsiento, idEmpresa, a.tipo, a.fecha, a.concepto, a.documento || '']);
          a.lineas.forEach((l, n) => insertar('INSERT INTO apuntes VALUES (?,?,?,?,?,?)', [idAsiento, n + 1, l.cuenta, l.concepto || '', l.debe, l.haber]));
        });
      });
      db.run('COMMIT');
      return db.export();
    } finally {
      db.close();
    }
  }

  // Uint8Array -> datos comprobados. Lanza un error si el fichero no es válido.
  function leer(SQL, bytes) {
    let db;
    try {
      db = new SQL.Database(bytes);
      const filas = (sql, valores) => {
        const s = db.prepare(sql);
        const lista = [];
        try {
          s.bind(valores);
          while (s.step()) lista.push(s.getAsObject());
        } finally {
          s.free();
        }
        return lista;
      };
      const app = filas("SELECT valor FROM meta WHERE clave = 'app'")[0];
      if (!app || app.valor !== 'ContaGestion') throw new Error('no es una base de datos de ContaGestión.');
      const empresas = filas('SELECT id, nombre, nif FROM empresas ORDER BY id').map(e => {
        const apuntes = new Map();
        filas(`SELECT p.asiento_id, p.cuenta, p.concepto, p.debe_cent AS debe, p.haber_cent AS haber
               FROM apuntes p JOIN asientos a ON a.id = p.asiento_id
               WHERE a.empresa_id = ? ORDER BY p.asiento_id, p.linea`, [e.id]).forEach(l => {
          if (!apuntes.has(l.asiento_id)) apuntes.set(l.asiento_id, []);
          apuntes.get(l.asiento_id).push({ cuenta: l.cuenta, concepto: l.concepto, debe: l.debe, haber: l.haber });
        });
        return {
          nombre: e.nombre, nif: e.nif,
          cuentas: filas('SELECT codigo, nombre FROM cuentas WHERE empresa_id = ? ORDER BY codigo', [e.id]),
          cerrados: filas('SELECT ejercicio FROM ejercicios_cerrados WHERE empresa_id = ?', [e.id]).map(f => f.ejercicio),
          documentos: filas('SELECT drive_id AS driveId, nombre, tipo, tamano, ejercicio, fecha, descripcion FROM documentos WHERE empresa_id = ? ORDER BY rowid', [e.id]),
          asientos: filas('SELECT id, tipo, fecha, concepto, documento FROM asientos WHERE empresa_id = ? ORDER BY id', [e.id])
            .map(a => ({ tipo: a.tipo, fecha: a.fecha, concepto: a.concepto, documento: a.documento, lineas: apuntes.get(a.id) || [] }))
        };
      });
      return Core.leerCopia({ app: 'ContaGestion', version: 1, empresas });
    } catch (e) {
      throw new Error('No se puede leer la base de datos: ' + e.message);
    } finally {
      if (db) db.close();
    }
  }

  const API = { escribir, leer };
  if (typeof module !== 'undefined') module.exports = API;
  else global.Db = API;
})(this);
