// Capa de datos de ContaGestión: ofrece a la aplicación la misma interfaz que el cliente
// de Supabase (db.from, db.storage, db.auth) pero guarda todo en Google Drive.
//
//   BASE DATOS SQLITE/
//     comun.sqlite                 leyes y lista de avisos (comunes a las empresas)
//     <empresa>/
//       datos.sqlite               ficha, obligaciones, conciliaciones, registros, historial
//       libro-<id>.sqlite          un fichero por libro grande (IVA, SII, extractos...)
//       <documentos>
//
// Compartir la carpeta de una empresa da acceso a ella: editor = gestor, lector = consulta.
// Las consultas se resuelven en memoria; los cambios se suben a Drive en segundo plano.
(function (global) {
  const API = 'https://www.googleapis.com/drive/v3/files';
  const SUBIDA = 'https://www.googleapis.com/upload/drive/v3/files';
  const ABOUT = 'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName)';
  const CARPETA = 'application/vnd.google-apps.folder';
  const SQLITE = 'application/vnd.sqlite3';
  const CAMPOS = 'id,name,headRevisionId,ownedByMe,capabilities(canEdit),parents,appProperties,modifiedTime';
  const TABLAS = ['empresas', 'obligaciones', 'conciliaciones', 'registros', 'auditoria'];
  const COMUNES = ['leyes', 'avisos_plazos'];
  const HISTORIAL_MAX = 500;
  const SUBIDA_DIRECTA = 5 * 1024 * 1024;
  const UN_DIA = 24 * 60 * 60 * 1000;

  const esPesado = t => /^(fact-|sii-)/.test(t || '') || ['may-mov', 'm592-mov', 'a22src', 'intra'].includes(t);
  const copia = v => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
  const ahora = () => new Date().toISOString();
  const comillas = s => "'" + String(s).replace(/['\\]/g, '\\$&') + "'";
  const fallo = (mensaje, codigo) => Object.assign(new Error(mensaje), { code: codigo });
  const centimos = n => Math.round((Number(n) || 0) * 100);

  // ---------- Ficheros SQLite ----------
  // Cada tabla se guarda como (id, fila en JSON).
  function escribirSqlite(SQL, tablas) {
    const db = new SQL.Database();
    try {
      db.run('BEGIN');
      db.run('CREATE TABLE meta (clave TEXT PRIMARY KEY, valor TEXT NOT NULL)');
      db.run("INSERT INTO meta VALUES ('app', 'ContaGestion')");
      for (const [nombre, filas] of Object.entries(tablas)) {
        if (!/^[a-z_]+$/.test(nombre)) throw fallo('Tabla no válida.');
        db.run(`CREATE TABLE "${nombre}" (id TEXT PRIMARY KEY, fila TEXT NOT NULL)`);
        const s = db.prepare(`INSERT OR REPLACE INTO "${nombre}" VALUES (?, ?)`);
        for (const f of filas) s.run([String(f.id), JSON.stringify(f)]);
        s.free();
      }
      db.run('COMMIT');
      return db.export();
    } finally {
      db.close();
    }
  }

  function leerSqlite(SQL, bytes) {
    const db = new SQL.Database(bytes);
    try {
      const consulta = sql => (db.exec(sql)[0] || { values: [] }).values;
      if ((consulta("SELECT valor FROM meta WHERE clave = 'app'")[0] || [])[0] !== 'ContaGestion') throw fallo('No es una base de datos de ContaGestión.');
      const tablas = {};
      for (const [nombre] of consulta("SELECT name FROM sqlite_master WHERE type = 'table' AND name <> 'meta'")) {
        if (!/^[a-z_]+$/.test(nombre)) continue;
        tablas[nombre] = consulta(`SELECT fila FROM "${nombre}" ORDER BY rowid`).map(v => JSON.parse(v[0]));
      }
      return tablas;
    } finally {
      db.close();
    }
  }

  // ---------- Nube ----------
  // Ejecuta fn sobre cada elemento, con un máximo de "n" a la vez; conserva el orden de los resultados.
  async function enParalelo(lista, n, fn) {
    const salida = new Array(lista.length);
    let siguiente = 0, error = null;
    await Promise.all(Array.from({ length: Math.min(n, lista.length) }, async () => {
      while (siguiente < lista.length && !error) {
        const i = siguiente++;
        try { salida[i] = await fn(lista[i]); } catch (e) { error = error || e; }
      }
    }));
    if (error) throw error;
    return salida;
  }

  // ---------- Combinar cambios de dos sesiones ----------
  // "foto" es cómo estaban las filas la última vez que se leyeron o guardaron: dice quién ha cambiado cada una.
  const huella = f => JSON.stringify(Object.assign({}, f, { updated_at: undefined }));
  const fotografiar = tablas => new Map(Object.entries(tablas).map(([t, filas]) => [t, new Map(filas.map(f => [String(f.id), huella(f)]))]));
  const choque = () => fallo('Otro usuario o equipo ha cambiado el mismo dato. Recargue la página para ver sus cambios.', 'conflicto');

  function fusionar(tabla, antes = new Map(), local = [], remoto = []) {
    // Las dos sesiones han tocado la misma fila: en los datos comunes gana la más reciente; el resto se avisa.
    const disputa = (l, r) => {
      if (tabla === 'archivos' || tabla === 'auditoria') return r;
      if (COMUNES.includes(tabla) && l && r) return String(l.updated_at || '') > String(r.updated_at || '') ? l : r;
      throw choque();
    };
    const mias = new Map(local.map(f => [String(f.id), f])), suyas = new Set(), salida = [];
    for (const r of remoto) {
      const id = String(r.id), l = mias.get(id), a = antes.get(id), hr = huella(r);
      suyas.add(id);
      if (!l) {
        if (a === undefined) salida.push(r);                         // nueva en la otra sesión
        else if (a !== hr && tabla !== 'archivos') salida.push(disputa(null, r)); // borrada aquí, cambiada allí
      } else if (huella(l) === hr || a === hr) salida.push(l);       // solo ha cambiado aquí (o nadie)
      else if (a === huella(l)) salida.push(r);                      // solo ha cambiado allí
      else salida.push(disputa(l, r));
    }
    for (const l of local) {
      const id = String(l.id), a = antes.get(id);
      if (suyas.has(id)) continue;
      if (a === undefined) salida.push(l);                           // nueva aquí
      else if (a !== huella(l) && tabla !== 'auditoria') salida.push(disputa(l, null)); // borrada allí, cambiada aquí
    }
    if (tabla !== 'auditoria') return salida;
    return salida.sort((a, b) => String(a.fecha).localeCompare(String(b.fecha))).slice(-HISTORIAL_MAX);
  }

  // opciones: fetch, motor() -> sql.js, pedirToken() -> {token, caduca}, carpeta, avisar(estado), espera (ms),
  // cache (opcional): copia local de las bases { leer(id) -> {revision, bytes}, guardar(id, revision, bytes), borrar() }
  function crearNube(opciones) {
    const raizNombre = opciones.carpeta || 'BASE DATOS SQLITE';
    const avisar = opciones.avisar || (() => {});
    // Avance de las tareas largas: { tarea, hechas, total, pausa } o null si se interrumpe.
    const progresar = opciones.progreso || (() => {});
    let enDocumentos = false;
    const espera = opciones.espera == null ? 700 : opciones.espera;

    let acceso = null;         // { token, caduca } solo en memoria
    let usuario = null;        // { id, email, nombre }
    let SQL = null;
    let empresas = new Map();  // id de empresa -> unidad
    let comun = null;          // { fichero, revision, tablas, propia }
    let comunes = [];          // ficheros comunes compartidos por otros (solo lectura)
    let permisos = new Map();  // id de empresa -> lista de permisos (solo propias)
    const oyentes = [];
    const sucias = new Set();  // claves pendientes de subir
    let temporizador = null, cola = Promise.resolve(), errorSubida = null, subiendo = 0;

    // ----- Drive -----
    const token = () => (acceso && Date.now() < acceso.caduca ? acceso.token : null);

    async function pedir(url, o = {}) {
      const t = token();
      if (!t) throw fallo('La sesión de Google ha caducado.', 'sesion');
      let r;
      try {
        r = await opciones.fetch(url, Object.assign({ cache: 'no-store' }, o, { headers: Object.assign({ Authorization: 'Bearer ' + t }, o.headers) }));
      } catch (e) {
        throw fallo('No hay conexión con Google Drive.', 'red');
      }
      if (r.status === 401) {
        acceso = null;
        throw fallo('La sesión de Google ha caducado.', 'sesion');
      }
      if (r.status === 404) throw fallo('El fichero ya no está en Google Drive o no tiene acceso.', 'noexiste');
      if (!r.ok) {
        let detalle = '';
        try { detalle = (await r.json()).error.message; } catch (e) { /* sin detalle */ }
        throw fallo('Google Drive ha respondido con un error ' + r.status + '. ' + detalle, r.status === 403 ? 'permiso' : 'drive');
      }
      return r;
    }
    const JSONH = { 'Content-Type': 'application/json; charset=UTF-8' };
    const ruta = id => `${API}/${encodeURIComponent(id)}`;
    async function listar(q) {
      const todos = [];
      let pagina = '';
      do {
        const r = await (await pedir(`${API}?q=${encodeURIComponent(q)}&pageSize=500&spaces=drive&fields=${encodeURIComponent('nextPageToken,files(' + CAMPOS + ')')}${pagina ? '&pageToken=' + encodeURIComponent(pagina) : ''}`)).json();
        todos.push(...r.files);
        pagina = r.nextPageToken;
      } while (pagina);
      return todos;
    }
    const cambiar = (id, m) => pedir(`${ruta(id)}?fields=id`, { method: 'PATCH', headers: JSONH, body: JSON.stringify(m) });
    const bajar = async id => new Uint8Array(await (await pedir(`${ruta(id)}?alt=media`)).arrayBuffer());
    async function crearCarpeta(nombre, padre, propiedades) {
      const m = { name: nombre, mimeType: CARPETA, writersCanShare: false };
      if (padre) m.parents = [padre];
      if (propiedades) m.appProperties = propiedades;
      return (await (await pedir(`${API}?fields=id`, { method: 'POST', headers: JSONH, body: JSON.stringify(m) })).json()).id;
    }
    // ----- Copia local -----
    // Una base solo se descarga si ha cambiado en Drive desde la última vez (se compara la revisión).
    let sinCache = false;
    const enVuelo = new Map();
    async function guardarCopia(id, revision, bytes) {
      if (!opciones.cache || sinCache || !revision) return;
      try { await opciones.cache.guardar(id, revision, bytes); } catch (e) { /* sin espacio: se sigue sin copia */ }
    }
    async function leerCopia(id, revision) {
      if (!opciones.cache || sinCache || !revision) return null;
      try {
        const c = await opciones.cache.leer(id);
        return c && c.revision === revision ? c.bytes : null;
      } catch (e) { return null; }
    }
    function bajarBase(id, revision) {
      const clave = id + '|' + revision;
      if (!enVuelo.has(clave)) {
        enVuelo.set(clave, (async () => {
          let bytes = await leerCopia(id, revision);
          if (!bytes) {
            bytes = await bajar(id);
            await guardarCopia(id, revision, bytes);
          }
          return bytes;
        })().finally(() => enVuelo.delete(clave)));
      }
      return enVuelo.get(clave);
    }
    async function olvidar() {
      sinCache = true;
      try { if (opciones.cache) await opciones.cache.borrar(); } catch (e) { /* nada que borrar */ }
    }

    let raizId = null;
    async function raiz() {
      if (raizId) return raizId;
      const f = (await listar(`name = ${comillas(raizNombre)} and mimeType = '${CARPETA}' and trashed = false and 'me' in owners`))[0];
      raizId = f ? f.id : await crearCarpeta(raizNombre);
      return raizId;
    }
    async function crearFichero(metadatos, contenido, tipo) {
      const inicio = await pedir(`${SUBIDA}?uploadType=resumable&fields=${encodeURIComponent(CAMPOS)}`, {
        method: 'POST', headers: Object.assign({ 'X-Upload-Content-Type': tipo }, JSONH), body: JSON.stringify(metadatos)
      });
      const destino = inicio.headers.get('Location');
      if (!destino || !destino.startsWith('https://www.googleapis.com/')) throw fallo('Google Drive no ha aceptado la subida.', 'drive');
      return (await pedir(destino, { method: 'PUT', headers: { 'Content-Type': tipo }, body: contenido })).json();
    }
    async function actualizarFichero(id, contenido, tipo, metadatos) {
      const destino = `${SUBIDA}/${encodeURIComponent(id)}`;
      // La subida directa de Drive está pensada para ficheros de hasta 5 MB.
      if (!metadatos && (contenido.size || 0) <= SUBIDA_DIRECTA) {
        return (await pedir(`${destino}?uploadType=media&fields=headRevisionId`, {
          method: 'PATCH', headers: { 'Content-Type': tipo }, body: contenido
        })).json();
      }
      const inicio = await pedir(`${destino}?uploadType=resumable&fields=headRevisionId`, {
        method: 'PATCH', headers: Object.assign({ 'X-Upload-Content-Type': tipo }, JSONH), body: JSON.stringify(metadatos || {})
      });
      const sesion = inicio.headers.get('Location');
      if (!sesion || !sesion.startsWith('https://www.googleapis.com/')) throw fallo('Google Drive no ha aceptado la subida.', 'drive');
      return (await pedir(sesion, { method: 'PUT', headers: { 'Content-Type': tipo }, body: contenido })).json();
    }
    // Sube una base de datos sin pisar lo que haya guardado otro usuario.
    async function subirBase(u, tablas, nombre, padre, marca) {
      const contenido = escribirSqlite(SQL, tablas);
      const bytes = new Blob([contenido]);
      const foto = u.foto ? fotografiar(tablas) : null;
      if (!u.fichero) {
        const m = { name: nombre, mimeType: SQLITE, parents: [padre] };
        if (marca) m.appProperties = marca;
        const f = await crearFichero(m, bytes, SQLITE);
        u.fichero = f.id;
        u.revision = f.headRevisionId;
        if (foto) u.foto = foto;
        await guardarCopia(u.fichero, u.revision, contenido);
        return;
      }
      const actual = await (await pedir(`${ruta(u.fichero)}?fields=headRevisionId,trashed`)).json();
      if (actual.trashed) throw fallo('El fichero está en la papelera de Google Drive.', 'noexiste');
      if (actual.headRevisionId !== u.revision) throw fallo('Otro usuario o equipo ha guardado antes. Recargue la página para ver sus cambios.', 'conflicto');
      u.revision = (await actualizarFichero(u.fichero, bytes, SQLITE)).headRevisionId;
      if (foto) u.foto = foto;
      await guardarCopia(u.fichero, u.revision, contenido);
    }

    // ----- Carga -----
    function unidadVacia(idEmpresa) {
      const tablas = {};
      TABLAS.forEach(t => (tablas[t] = []));
      tablas.archivos = [];
      return { id: idEmpresa, carpeta: null, fichero: null, revision: null, propia: true, editable: true, tablas, libros: new Map(), foto: new Map() };
    }

    async function cargarTodo() {
      SQL = SQL || await opciones.motor();
      const nuevas = new Map();
      const carpetas = await listar(`appProperties has { key='contagestion' and value='empresa2' } and mimeType = '${CARPETA}' and trashed = false`);
      // Varias empresas a la vez.
      let abiertas = 0;
      const avance = () => progresar({ tarea: 'Abriendo las empresas', hechas: abiertas, total: carpetas.length });
      avance();
      const leidas = await enParalelo(carpetas, 6, async c => {
        const ficheros = await listar(`${comillas(c.id)} in parents and trashed = false`);
        const base = ficheros.find(f => f.name === 'datos.sqlite');
        const leida = base ? { c, ficheros, base, tablas: leerSqlite(SQL, await bajarBase(base.id, base.headRevisionId)) } : null;
        abiertas++;
        avance();
        return leida;
      }).catch(e => { progresar(null); throw e; });
      for (const leida of leidas) {
        if (!leida) continue;
        const { c, ficheros, base, tablas } = leida;
        const e = (tablas.empresas || [])[0];
        if (!e) continue;
        const u = unidadVacia(e.id);
        Object.assign(u, { marcada: true, carpeta: c.id, fichero: base.id,revision: base.headRevisionId, propia: !!c.ownedByMe, editable: !!(base.capabilities && base.capabilities.canEdit) });
        Object.assign(u.tablas, tablas);
        u.foto = fotografiar(u.tablas);
        // Los libros grandes se descargan solo cuando se consultan.
        for (const r of u.tablas.registros) {
          if (!r._libro) continue;
          const f = ficheros.find(x => x.name === 'libro-' + r.id + '.sqlite');
          u.libros.set(r.id, { fichero: f ? f.id : null, revision: f ? f.headRevisionId : null, datos: undefined });
        }
        nuevas.set(e.id, u);
      }
      empresas = nuevas;

      comun = { fichero: null, revision: null, tablas: { leyes: [], avisos_plazos: [] }, foto: new Map() };
      comunes = [];
      const ficherosComunes = await listar("appProperties has { key='contagestion' and value='comun' } and trashed = false");
      const contenidos = await enParalelo(ficherosComunes, 4, f => bajarBase(f.id, f.headRevisionId));
      for (const [i, f] of ficherosComunes.entries()) {
        const tablas = leerSqlite(SQL, contenidos[i]);
        if (f.ownedByMe && !comun.fichero) Object.assign(comun, { fichero: f.id, revision: f.headRevisionId, tablas: Object.assign(comun.tablas, tablas), foto: fotografiar(tablas) });
        else if (!f.ownedByMe) comunes.push({ fichero: f.id, tablas });
      }

      permisos = new Map();
      await enParalelo([...empresas.values()].filter(u => u.propia), 6, async u => permisos.set(u.id, await listarPermisos(u.carpeta)));
      sucias.clear();
      errorSubida = null;
    }

    // Tras entrar, deja en la copia local los libros grandes para que las pantallas abran sin esperar.
    function adelantar() {
      if (!opciones.cache) return Promise.resolve();
      const quien = usuario;
      const libros = [...empresas.values()].flatMap(u => [...u.libros.values()]).filter(l => l.fichero);
      return enParalelo(libros, 3, async l => {
        if (usuario !== quien || sinCache || !token()) return;
        try { await bajarBase(l.fichero, l.revision); } catch (e) { /* se descargará al abrir la pantalla */ }
      });
    }

    const listarPermisos = async carpeta => (await (await pedir(`${ruta(carpeta)}/permissions?pageSize=100&fields=permissions(id,type,role,emailAddress,displayName)`)).json()).permissions;

    // ----- Guardado en segundo plano -----
    const estado = () => avisar({ pendiente: sucias.size > 0 || subiendo > 0, error: errorSubida });

    function marcar(clave) {
      sucias.add(clave);
      estado();
      clearTimeout(temporizador);
      // Al importar se guarda por tandas, no tras cada fila o documento.
      if (!importando) temporizador = setTimeout(() => sincronizar(), espera);
    }

    function sincronizar() {
      clearTimeout(temporizador);
      cola = cola.then(async () => {
        errorSubida = null;
        // Los libros antes que la base que los cita.
        const tanda = [...sucias].sort().reverse();
        const medir = tanda.length > 2 && !enDocumentos;
        for (const [n, clave] of tanda.entries()) {
          if (medir) progresar({ tarea: 'Guardando en Drive', hechas: n, total: tanda.length });
          const [tipo, idE, idR] = clave.split('|');
          sucias.delete(clave);
          subiendo++;
          estado();
          try {
            if (tipo === 'a') await subirEmpresa(idE);
            else if (tipo === 'b') await subirLibro(idE, idR);
            else if (tipo === 'c') await subirComun();
          } catch (e) {
            sucias.add(clave);
            errorSubida = e;
          } finally {
            subiendo--;
          }
          if (errorSubida) break;
        }
        if (medir) progresar(errorSubida ? null : { tarea: 'Guardando en Drive', hechas: tanda.length, total: tanda.length });
        estado();
      });
      return cola;
    }

    // Crea la carpeta de una empresa nueva y su base de datos.
    // La carpeta se marca al final: la empresa solo aparece cuando su base está completa.
    async function asegurarEmpresa(u) {
      if (u.marcada) return;
      const e = u.tablas.empresas[0];
      if (!u.carpeta) u.carpeta = await crearCarpeta((e.nombre || 'Empresa') + (e.cif ? ' ' + e.cif : ''), await raiz());
      if (!u.fichero) {
        // Primero los libros: la base nunca debe citar uno que no se ha subido.
        for (const [id, libro] of u.libros) {
          if (libro.fichero || libro.datos === undefined) continue;
          const clave = 'b|' + u.id + '|' + id;
          sucias.delete(clave);
          try {
            await subirBase(libro, { libro: [{ id, datos: libro.datos }] }, 'libro-' + id + '.sqlite', u.carpeta);
          } catch (err) {
            sucias.add(clave);
            throw err;
          }
        }
        await subirBase(u, u.tablas, 'datos.sqlite', u.carpeta);
      }
      await cambiar(u.carpeta, { appProperties: { contagestion: 'empresa2' } });
      permisos.set(u.id, await listarPermisos(u.carpeta));
      u.marcada = true;
    }
    async function subirEmpresa(id) {
      const u = empresas.get(id);
      if (!u) return;
      await asegurarEmpresa(u);
      await combinando(() => subirBase(u, u.tablas, 'datos.sqlite', u.carpeta), () => fusionarEmpresa(u));
    }
    // Si otra sesión ha guardado antes, se combinan sus cambios con los de aquí y se vuelve a intentar.
    async function combinando(subir, combinar) {
      for (let intento = 1; ; intento++) {
        try {
          return await subir();
        } catch (e) {
          if (e.code !== 'conflicto' || intento > 3) throw e;
          await combinar();
        }
      }
    }
    async function leerActual(u) {
      const meta = await (await pedir(`${ruta(u.fichero)}?fields=headRevisionId`)).json();
      return { revision: meta.headRevisionId, tablas: leerSqlite(SQL, await bajar(u.fichero)) };
    }
    function aplicarFusion(u, actual, nombres) {
      // Primero se calcula todo: si hay un choque no se cambia nada.
      const unidas = nombres.map(t => [t, fusionar(t, u.foto.get(t), u.tablas[t], actual.tablas[t])]);
      unidas.forEach(([t, filas]) => (u.tablas[t] = filas));
      u.foto = fotografiar(actual.tablas);
      u.revision = actual.revision;
    }
    async function fusionarEmpresa(u) {
      const actual = await leerActual(u);
      const ficheros = await listar(`${comillas(u.carpeta)} in parents and trashed = false`);
      aplicarFusion(u, actual, [...TABLAS, 'archivos']);
      const vivos = new Set();
      for (const r of u.tablas.registros) {
        if (!r._libro) continue;
        vivos.add(r.id);
        const f = ficheros.find(x => x.name === 'libro-' + r.id + '.sqlite');
        const libro = u.libros.get(r.id);
        // Un libro cambiado en la otra sesión se vuelve a leer, salvo que aquí tenga cambios pendientes.
        if (!libro || (f && libro.revision !== f.headRevisionId && !sucias.has('b|' + u.id + '|' + r.id))) {
          u.libros.set(r.id, { fichero: f ? f.id : null, revision: f ? f.headRevisionId : null, datos: undefined });
        }
      }
      for (const id of [...u.libros.keys()]) if (!vivos.has(id)) u.libros.delete(id);
      if (opciones.fusionado) opciones.fusionado();
    }
    async function subirLibro(idE, idR) {
      const u = empresas.get(idE);
      const libro = u && u.libros.get(idR);
      if (!libro || libro.datos === undefined) return;
      await asegurarEmpresa(u);
      await combinando(
        () => subirBase(libro, { libro: [{ id: idR, datos: libro.datos }] }, 'libro-' + idR + '.sqlite', u.carpeta),
        async () => {
          // Un libro no se puede combinar: solo se sigue si en Drive ya está igual que aquí.
          const actual = await leerActual(libro);
          const suyo = ((actual.tablas.libro || [])[0] || {}).datos;
          if (JSON.stringify(suyo) !== JSON.stringify(libro.datos)) throw choque();
          libro.revision = actual.revision;
        });
    }
    async function subirComun() {
      const padre = await raiz();
      await combinando(
        () => subirBase(comun, comun.tablas, 'comun.sqlite', padre, { contagestion: 'comun' }),
        async () => {
          aplicarFusion(comun, await leerActual(comun), COMUNES);
          if (opciones.fusionado) opciones.fusionado();
        });
    }

    async function cargarLibro(u, r) {
      const libro = u.libros.get(r.id);
      if (!libro) return {};
      if (libro.datos === undefined) {
        if (!libro.fichero) throw fallo('Falta el fichero de un libro (' + r.tipo + ') en Drive.', 'noexiste');
        const bytes = await bajarBase(libro.fichero, libro.revision);
        // Otra pantalla puede haberlo leído (o cambiado) mientras tanto.
        if (libro.datos === undefined) libro.datos = ((leerSqlite(SQL, bytes).libro || [])[0] || { datos: {} }).datos;
      }
      return libro.datos;
    }

    // ----- Usuarios (a partir de los permisos de las carpetas propias) -----
    function miRol() {
      const lista = [...empresas.values()];
      if (!lista.length || lista.some(u => u.propia)) return 'admin';
      return lista.some(u => u.editable) ? 'gestor' : 'consulta';
    }
    function perfiles() {
      const yo = { id: usuario.email, email: usuario.email, nombre: usuario.nombre, rol: miRol(), activo: true, created_at: '0' };
      const otros = new Map();
      for (const lista of permisos.values()) {
        for (const p of lista) {
          const correo = (p.emailAddress || '').toLowerCase();
          if (p.type !== 'user' || p.role === 'owner' || !correo || correo === yo.id) continue;
          const o = otros.get(correo) || { id: correo, email: correo, nombre: p.displayName || correo, rol: 'consulta', activo: true, created_at: '1' + correo };
          if (p.role === 'writer') o.rol = 'gestor';
          otros.set(correo, o);
        }
      }
      return [yo, ...otros.values()];
    }
    function asignaciones() {
      const filas = [];
      for (const u of empresas.values()) {
        if (!u.propia) { filas.push({ empresa_id: u.id, user_id: usuario.email }); continue; }
        for (const p of permisos.get(u.id) || []) if (p.type === 'user' && p.role !== 'owner' && p.emailAddress) filas.push({ empresa_id: u.id, user_id: p.emailAddress.toLowerCase() });
      }
      return filas;
    }
    const permisoDe = (idEmpresa, correo) => (permisos.get(idEmpresa) || []).find(p => (p.emailAddress || '').toLowerCase() === correo);
    const ROL_DRIVE = rol => (rol === 'consulta' ? 'reader' : 'writer');

    async function ponerPermiso(u, correo, rol) {
      const previo = permisoDe(u.id, correo);
      if (previo && previo.role === 'owner') return;
      const base = `${ruta(u.carpeta)}/permissions`;
      if (previo) await pedir(`${base}/${encodeURIComponent(previo.id)}?fields=id`, { method: 'PATCH', headers: JSONH, body: JSON.stringify({ role: ROL_DRIVE(rol) }) });
      else await pedir(`${base}?fields=id&emailMessage=${encodeURIComponent('Le han dado acceso a una empresa en ContaGestión: ' + (opciones.direccion || ''))}`,
        { method: 'POST', headers: JSONH, body: JSON.stringify({ type: 'user', role: ROL_DRIVE(rol), emailAddress: correo }) });
      permisos.set(u.id, await listarPermisos(u.carpeta));
    }
    async function quitarPermiso(u, correo) {
      const p = permisoDe(u.id, correo);
      if (!p || p.role === 'owner') return;
      await pedir(`${ruta(u.carpeta)}/permissions/${encodeURIComponent(p.id)}`, { method: 'DELETE' });
      permisos.set(u.id, await listarPermisos(u.carpeta));
    }
    // Las leyes cargadas son comunes: se comparte el fichero en lectura.
    async function compartirComun(correo) {
      if (!comun.fichero) await subirComun();
      const base = `${ruta(comun.fichero)}/permissions`;
      const lista = await listarPermisos(comun.fichero);
      if (!lista.some(p => (p.emailAddress || '').toLowerCase() === correo)) {
        await pedir(`${base}?fields=id&sendNotificationEmail=false`, { method: 'POST', headers: JSONH, body: JSON.stringify({ type: 'user', role: 'reader', emailAddress: correo }) });
      }
    }
    const resultado = async fn => {
      try { return { data: await fn(), error: null }; } catch (e) { return { data: null, error: { message: e.message, code: e.code } }; }
    };
    const usuarios = {
      // Da acceso a las empresas indicadas y lo retira del resto de empresas propias.
      asignar: (correo, ids, rol) => resultado(async () => {
        correo = String(correo).trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) throw fallo('Indique un correo de Google válido.');
        if (correo === usuario.email) throw fallo('No puede cambiar su propio acceso.');
        await sincronizar();
        const actual = rol || (perfiles().find(p => p.id === correo) || {}).rol || 'consulta';
        for (const u of empresas.values()) {
          if (!u.propia) continue;
          if (ids.includes(u.id)) await ponerPermiso(u, correo, actual === 'admin' ? 'gestor' : actual);
          else await quitarPermiso(u, correo);
        }
        if (ids.length) await compartirComun(correo);
        return true;
      })
    };

    async function cambiarPerfil(correo, cambios) {
      if (correo === usuario.email) throw fallo('No puede cambiar su propio rol: es el propietario de sus empresas.');
      for (const u of empresas.values()) {
        if (!u.propia || !permisoDe(u.id, correo)) continue;
        if (cambios.activo === false) await quitarPermiso(u, correo);
        else if (cambios.rol) await ponerPermiso(u, correo, cambios.rol);
      }
    }

    // ----- Consultas -----
    function filasDe(tabla) {
      if (tabla === 'profiles') return perfiles();
      if (tabla === 'empresa_usuarios') return asignaciones();
      if (COMUNES.includes(tabla)) {
        const porId = new Map();
        for (const c of [...comunes, comun]) for (const f of c.tablas[tabla] || []) {
          const v = porId.get(String(f.id));
          if (!v || String(f.updated_at || '') >= String(v.updated_at || '')) porId.set(String(f.id), f);
        }
        return [...porId.values()];
      }
      if (!TABLAS.includes(tabla)) throw fallo('relation "' + tabla + '" does not exist', '42P01');
      const todas = [];
      for (const u of empresas.values()) todas.push(...u.tablas[tabla]);
      return todas;
    }

    const comoPatron = p => new RegExp('^' + String(p).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.') + '$', 's');

    function escribible(idEmpresa) {
      const u = empresas.get(idEmpresa);
      if (!u) throw fallo('La empresa no existe o no tiene acceso.');
      if (!u.editable) throw fallo('Solo tiene permiso de consulta en esta empresa.', '42501');
      return u;
    }

    function anotar(u, tabla, operacion, antes, despues) {
      if (tabla !== 'registros' && tabla !== 'empresas') return;
      const f = despues || antes;
      const tipo = tabla === 'empresas' ? 'empresa' : f.tipo;
      const limpio = v => {
        if (!v || esPesado(tipo)) return null;
        const x = tabla === 'registros' ? v.datos : Object.assign({}, v, { datos: Object.assign({}, v.datos, { logo: undefined }) });
        return JSON.stringify(x || null).length > 20000 ? null : copia(x);
      };
      const h = u.tablas.auditoria;
      h.push({
        id: Date.now().toString(36) + '-' + String(h.length).padStart(5, '0'), fecha: ahora(), usuario_id: usuario.email, usuario: usuario.nombre || usuario.email,
        tabla, operacion, registro_id: f.id, empresa_id: u.id, tipo, ejercicio: f.ejercicio == null ? null : f.ejercicio,
        antes: limpio(antes), despues: limpio(despues)
      });
      if (h.length > HISTORIAL_MAX) h.splice(0, h.length - HISTORIAL_MAX);
    }

    function completar(tabla, f) {
      if (tabla === 'conciliaciones') f.diferencia = (centimos(f.saldo_contable) - centimos(f.importe_oficial)) / 100;
      return f;
    }
    const DEFECTOS = {
      empresas: () => ({ datos: {} }),
      obligaciones: () => ({ estado: 'pendiente' }),
      conciliaciones: () => ({ saldo_contable: 0, importe_oficial: 0, justificada: false }),
      registros: () => ({ datos: {}, ejercicio: null }),
      leyes: () => ({}), avisos_plazos: () => ({})
    };

    function insertar(tabla, nueva) {
      const f = Object.assign(DEFECTOS[tabla] ? DEFECTOS[tabla]() : {}, copia(nueva));
      if (f.id == null) f.id = global.crypto.randomUUID();
      if (!f.created_at) f.created_at = ahora();
      let u;
      if (tabla === 'empresas') {
        if (empresas.has(f.id)) throw fallo('duplicate key value violates unique constraint', '23505');
        u = unidadVacia(f.id);
        f.created_by = usuario.email;
        empresas.set(f.id, u);
      } else u = escribible(f.empresa_id);
      if (u.tablas[tabla].some(x => x.id === f.id)) throw fallo('duplicate key value violates unique constraint', '23505');
      completar(tabla, f);
      if (tabla === 'registros') {
        f.updated_at = ahora();
        if (esPesado(f.tipo)) {
          if (u.tablas.registros.some(x => x.tipo === f.tipo)) throw fallo('duplicate key value violates unique constraint "registros_libro_unico"', '23505');
          u.libros.set(f.id, { fichero: null, revision: null, datos: f.datos });
          delete f.datos;
          f._libro = true;
          marcar('b|' + u.id + '|' + f.id);
        }
      }
      u.tablas[tabla].push(f);
      anotar(u, tabla, 'INSERT', null, f);
      marcar('a|' + u.id);
      return f;
    }

    async function modificar(tabla, f, cambios) {
      const u = escribible(tabla === 'empresas' ? f.id : f.empresa_id);
      const nuevos = copia(cambios);
      delete nuevos.id;
      if (nuevos.empresa_id && nuevos.empresa_id !== f.empresa_id) throw fallo('No se puede mover un registro a otra empresa.');
      const antes = copia(f);
      if (f._libro && 'datos' in nuevos) {
        const libro = u.libros.get(f.id);
        libro.datos = nuevos.datos;
        delete nuevos.datos;
        marcar('b|' + u.id + '|' + f.id);
      }
      Object.assign(f, nuevos);
      completar(tabla, f);
      if (tabla === 'registros') f.updated_at = ahora();
      if (JSON.stringify(antes) !== JSON.stringify(f)) anotar(u, tabla, 'UPDATE', antes, f);
      marcar('a|' + u.id);
      return f;
    }

    async function borrar(tabla, f) {
      const u = escribible(tabla === 'empresas' ? f.id : f.empresa_id);
      if (tabla === 'empresas') {
        if (!u.propia) throw fallo('Solo el propietario puede eliminar la empresa.', '42501');
        await sincronizar();
        if (u.carpeta) await cambiar(u.carpeta, { trashed: true });
        empresas.delete(u.id);
        permisos.delete(u.id);
        for (const c of [...sucias]) if (c.split('|')[1] === u.id) sucias.delete(c);
        return;
      }
      const i = u.tablas[tabla].indexOf(f);
      if (i < 0) return;
      u.tablas[tabla].splice(i, 1);
      if (f._libro) {
        const libro = u.libros.get(f.id);
        u.libros.delete(f.id);
        sucias.delete('b|' + u.id + '|' + f.id);
        await cola;
        if (libro && libro.fichero) await cambiar(libro.fichero, { trashed: true }).catch(() => {});
      }
      anotar(u, tabla, 'DELETE', f, null);
      marcar('a|' + u.id);
    }

    function consulta(tabla) {
      const q = { op: 'select', filtros: [], orden: [], columnas: '*', devolver: false, rango: null, limite: null, una: null, valores: null };
      const api = {
        select(c) { if (q.op === 'select') q.columnas = c || '*'; else { q.devolver = true; q.columnas = c || '*'; } return api; },
        insert(v) { q.op = 'insert'; q.valores = v; return api; },
        update(v) { q.op = 'update'; q.valores = v; return api; },
        upsert(v) { q.op = 'upsert'; q.valores = v; return api; },
        delete() { q.op = 'delete'; return api; },
        eq(c, v) { q.filtros.push([c, x => x != null && String(x) === String(v)]); return api; },
        is(c, v) { q.filtros.push([c, x => (v === null ? x == null : x === v)]); return api; },
        in(c, v) { const s = new Set(v.map(String)); q.filtros.push([c, x => s.has(String(x))]); return api; },
        like(c, p) { const r = comoPatron(p); q.filtros.push([c, x => r.test(x || '')]); return api; },
        not(c, op, v) {
          if (op === 'like') { const r = comoPatron(v); q.filtros.push([c, x => !r.test(x || '')]); }
          else if (op === 'in') { const s = new Set(String(v).replace(/^\(|\)$/g, '').split(',').map(t => t.replace(/^"|"$/g, ''))); q.filtros.push([c, x => !s.has(String(x))]); }
          else if (op === 'is') q.filtros.push([c, x => (v === null ? x != null : x !== v)]);
          else q.filtros.push([c, x => String(x) !== String(v)]);
          return api;
        },
        order(c, o = {}) { q.orden.push([c, o.ascending !== false, o.nullsFirst]); return api; },
        range(a, b) { q.rango = [a, b]; return api; },
        limit(n) { q.limite = n; return api; },
        single() { q.una = 'una'; return api; },
        maybeSingle() { q.una = 'quizas'; return api; },
        then(bien, mal) { return ejecutar(tabla, q).then(bien, mal); }
      };
      return api;
    }

    async function salida(tabla, q, filas) {
      const columnas = q.columnas.split(',').map(s => s.trim()).filter(Boolean);
      const todas = columnas.includes('*');
      const lista = [];
      for (const f of filas) {
        const v = {};
        if (todas) Object.assign(v, f);
        else for (const c of columnas) {
          // Sin updated_at las cachés del navegador de la aplicación quedan desactivadas.
          if (c === 'updated_at' && tabla === 'registros') throw fallo('column registros.updated_at does not exist', '42703');
          v[c] = f[c] === undefined ? null : f[c];
        }
        if (f._libro && (todas || columnas.includes('datos'))) {
          try {
            v.datos = await cargarLibro(empresas.get(f.empresa_id), f);
          } catch (e) {
            // En un listado, un libro que falta no debe impedir ver todo lo demás.
            if (e.code !== 'noexiste' || q.una) throw e;
            console.warn(e.message);
            continue;
          }
        }
        delete v._libro;
        lista.push(copia(v));
      }
      if (q.una) {
        if (lista.length > 1 || (!lista.length && q.una === 'una')) throw fallo('JSON object requested, multiple (or no) rows returned', 'PGRST116');
        return lista[0] || null;
      }
      return lista;
    }

    async function ejecutar(tabla, q) {
      try {
        if (!usuario) throw fallo('No hay sesión.', 'sesion');
        const coincide = f => q.filtros.every(([c, fn]) => fn(f[c]));
        if (q.op === 'select') {
          let filas = filasDe(tabla).filter(coincide);
          for (const [c, asc, nulosPrimero] of q.orden.slice().reverse()) {
            const primero = nulosPrimero === undefined ? !asc : nulosPrimero;
            filas = filas.slice().sort((a, b) => {
              const x = a[c], y = b[c];
              if (x == null || y == null) return x == null && y == null ? 0 : (x == null) === primero ? -1 : 1;
              const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x) < String(y) ? -1 : String(x) > String(y) ? 1 : 0;
              return asc ? r : -r;
            });
          }
          if (q.rango) filas = filas.slice(q.rango[0], q.rango[1] + 1);
          if (q.limite != null) filas = filas.slice(0, q.limite);
          return { data: await salida(tabla, q, filas), error: null };
        }
        let afectadas = [];
        if (tabla === 'empresa_usuarios') throw fallo('El acceso se gestiona desde Usuarios.');
        if (tabla === 'profiles') {
          if (q.op !== 'update') throw fallo('Operación no admitida.');
          for (const p of perfiles().filter(coincide)) await cambiarPerfil(p.id, q.valores);
        } else if (tabla === 'auditoria') throw fallo('El historial no se puede modificar.', '42501');
        else if (COMUNES.includes(tabla)) {
          if (miRol() === 'consulta') throw fallo('Solo tiene permiso de consulta.', '42501');
          const t = comun.tablas[tabla] || (comun.tablas[tabla] = []);
          if (q.op === 'delete') comun.tablas[tabla] = t.filter(f => !coincide(f));
          else if (q.op === 'update') t.filter(coincide).forEach(f => { Object.assign(f, copia(q.valores)); afectadas.push(f); });
          else for (const v of [].concat(q.valores)) {
            const i = t.findIndex(f => String(f.id) === String(v.id));
            if (i >= 0 && q.op === 'insert') throw fallo('duplicate key value violates unique constraint', '23505');
            const f = Object.assign({}, i >= 0 ? t[i] : {}, copia(v));
            if (!f.updated_at) f.updated_at = ahora();
            if (i >= 0) t[i] = f; else t.push(f);
            afectadas.push(f);
          }
          marcar('c');
        } else if (q.op === 'insert') {
          for (const v of [].concat(q.valores)) afectadas.push(insertar(tabla, v));
        } else if (q.op === 'upsert') {
          for (const v of [].concat(q.valores)) {
            const f = v.id != null && filasDe(tabla).find(x => x.id === v.id);
            afectadas.push(f ? await modificar(tabla, f, v) : insertar(tabla, v));
          }
        } else {
          if (!q.filtros.length) throw fallo('Falta el filtro de la operación.');
          for (const f of filasDe(tabla).filter(coincide)) {
            if (q.op === 'update') afectadas.push(await modificar(tabla, f, q.valores));
            else await borrar(tabla, f);
          }
        }
        return { data: q.devolver ? await salida(tabla, q, afectadas) : null, error: null };
      } catch (e) {
        return { data: null, error: { message: e.message, code: e.code } };
      }
    }

    // ----- Documentos -----
    function unidadDeRuta(path) {
      const u = empresas.get(String(path).split('/')[0]);
      if (!u) throw fallo('La empresa del documento no existe o no tiene acceso.');
      return u;
    }
    const archivo = path => unidadDeRuta(path).tablas.archivos.find(a => a.id === path);
    async function bajarArchivo(path) {
      const a = archivo(path);
      if (!a) throw fallo('Object not found', '404');
      const meta = await (await pedir(`${ruta(a.drive)}?fields=parents`)).json();
      if (!(meta.parents || []).includes(unidadDeRuta(path).carpeta)) throw fallo('El fichero ya no está en la carpeta de la empresa.');
      return new Blob([await (await pedir(`${ruta(a.drive)}?alt=media`)).arrayBuffer()], { type: a.tipo });
    }
    const almacen = {
      upload: (path, fichero, o = {}) => resultado(async () => {
        const u = unidadDeRuta(path);
        escribible(u.id);
        // Solo se espera al guardado si la carpeta de la empresa aún se está creando.
        if (!u.marcada) {
          await sincronizar();
          await asegurarEmpresa(u);
        }
        const tipo = fichero.type || o.contentType || 'application/octet-stream';
        const previo = archivo(path);
        if (previo && !o.upsert) throw fallo('The resource already exists', '409');
        if (previo) {
          await actualizarFichero(previo.drive, fichero, tipo);
          previo.tipo = tipo;
        } else {
          const nombre = String(path).split('/').slice(1).join(' · ');
          const f = await crearFichero({ name: nombre, parents: [u.carpeta] }, fichero, tipo);
          u.tablas.archivos.push({ id: path, drive: f.id, tipo });
        }
        marcar('a|' + u.id);
        return { path };
      }),
      download: path => resultado(() => bajarArchivo(path)),
      createSignedUrl: path => resultado(async () => ({ signedUrl: URL.createObjectURL(await bajarArchivo(path)) })),
      remove: paths => resultado(async () => {
        for (const path of paths) {
          const u = unidadDeRuta(path);
          escribible(u.id);
          const a = archivo(path);
          if (!a) continue;
          // Solo el propietario puede enviar un fichero a la papelera; si no, se quita de la lista.
          await cambiar(a.drive, { trashed: true }).catch(e => { if (!['permiso', 'noexiste'].includes(e.code)) throw e; });
          u.tablas.archivos.splice(u.tablas.archivos.indexOf(a), 1);
          marcar('a|' + u.id);
        }
        return paths;
      })
    };

    // ----- Sesión -----
    const sesion = () => (usuario ? { user: { id: usuario.email, email: usuario.email } } : null);
    const emitir = ev => oyentes.forEach(f => f(ev, sesion()));
    const auth = {
      async getSession() { return { data: { session: sesion() }, error: null }; },
      onAuthStateChange(f) { oyentes.push(f); return { data: { subscription: { unsubscribe() {} } } }; },
      signInWithGoogle: () => resultado(async () => {
        acceso = await opciones.pedirToken();
        if (usuario) { estado(); if (sucias.size) await sincronizar(); return true; }
        const yo = (await (await pedir(ABOUT)).json()).user;
        usuario = { id: yo.emailAddress.toLowerCase(), email: yo.emailAddress.toLowerCase(), nombre: yo.displayName || yo.emailAddress };
        sinCache = false;
        try { await cargarTodo(); } catch (e) { usuario = null; throw e; }
        emitir('SIGNED_IN');
        adelantar().catch(() => {});
        return true;
      }),
      async signInWithPassword() { return { error: { message: 'Use el acceso con Google.' } }; },
      async signUp() { return { data: {}, error: { message: 'Use el acceso con Google.' } }; },
      async signOut() {
        // No se cierra (tampoco por inactividad) a mitad de una importación.
        if (importando) return { error: { message: 'Hay una importación en curso.' } };
        await sincronizar();
        if (sucias.size) return { error: { message: 'Hay cambios sin guardar.' } };
        usuario = null; acceso = null; empresas = new Map(); permisos = new Map();
        emitir('SIGNED_OUT');
        return { error: null };
      }
    };

    // ----- Copia de seguridad automática -----
    // Un solo fichero en la carpeta de datos, que cada copia nueva sustituye. Tiene el formato que admite «Importar una copia».
    // Los documentos no se incluyen: ya están en Drive. opciones.empaquetar(tablas) -> Blob
    let copiando = null;
    async function ultimaCopia() {
      return (await listar("appProperties has { key='contagestion' and value='copia' } and trashed = false and 'me' in owners"))[0] || null;
    }
    function copiaAutomatica({ forzar = false } = {}) {
      if (!copiando) copiando = hacerCopia(forzar).finally(() => (copiando = null));
      return copiando;
    }
    async function hacerCopia(forzar) {
      const nada = (motivo, previa) => ({ hecha: false, motivo, fecha: previa ? previa.modifiedTime : null });
      if (!opciones.empaquetar || !usuario || !token() || importando || miRol() !== 'admin' || !empresas.size) return nada('ahora no se puede');
      const previa = await ultimaCopia();
      if (previa && !forzar && Date.now() - Date.parse(previa.modifiedTime) < UN_DIA) return nada('reciente', previa);
      await sincronizar();
      if (sucias.size) return nada('hay cambios sin guardar', previa);
      const tablas = { empresas: [], obligaciones: [], conciliaciones: [], registros: [], auditoria: [] };
      for (const u of empresas.values()) {
        for (const t of ['empresas', 'obligaciones', 'conciliaciones', 'auditoria']) tablas[t].push(...u.tablas[t]);
        for (const r of u.tablas.registros) {
          if (!r._libro) { tablas.registros.push(r); continue; }
          const libro = u.libros.get(r.id);
          let datos = libro && libro.datos;
          if (datos === undefined) {
            // Si falta un libro no se hace la copia: sustituiría una buena por otra incompleta.
            if (!libro || !libro.fichero) return nada('falta el fichero de un libro (' + r.tipo + ')', previa);
            datos = leerSqlite(SQL, await bajarBase(libro.fichero, libro.revision)).libro[0].datos;
          }
          const fila = Object.assign({}, r, { datos });
          delete fila._libro;
          tablas.registros.push(fila);
        }
      }
      tablas.leyes = filasDe('leyes');
      const filas = tablas.empresas.length + tablas.obligaciones.length + tablas.conciliaciones.length + tablas.registros.length;
      const antes = Number(previa && previa.appProperties && previa.appProperties.filas) || 0;
      // Protección: si de pronto faltan muchos datos, se conserva la copia anterior hasta que alguien lo confirme.
      if (!forzar && filas < antes * 0.8) return nada(`hay ${filas} datos y la copia anterior tiene ${antes}`, previa);
      const contenido = await opciones.empaquetar(tablas);
      const marca = { contagestion: 'copia', filas: String(filas) };
      if (previa) await actualizarFichero(previa.id, contenido, 'application/zip', { appProperties: marca });
      else await crearFichero({ name: 'copia-automatica.zip', parents: [await raiz()], appProperties: marca }, contenido, 'application/zip');
      return { hecha: true, filas, fecha: ahora() };
    }

    // ----- Importar una copia de seguridad de la aplicación anterior -----
    // tablas: { empresas, obligaciones, conciliaciones, registros }; archivos: [{ path, blob }]
    let importando = false;
    async function importar(tablas, archivos = [], progreso = () => {}) {
      importando = true;
      try {
        return await volcar(tablas, archivos, progreso);
      } catch (e) {
        progresar(null);
        throw e;
      } finally {
        importando = false;
        enDocumentos = false;
      }
    }
    // Un registro ya anotado cuyo libro no llegó a subirse se completa con el de la copia.
    function reponerLibro(fila) {
      const u = empresas.get(fila.empresa_id);
      const libro = u && u.libros.get(fila.id);
      if (!libro || !u.editable || libro.fichero || libro.datos !== undefined || fila.datos === undefined) return false;
      libro.datos = copia(fila.datos);
      marcar('b|' + u.id + '|' + fila.id);
      return true;
    }
    async function volcar(tablas, archivos, progreso) {
      const hechas = { empresas: 0, obligaciones: 0, conciliaciones: 0, registros: 0, archivos: 0 }, avisos = [];
      for (const tabla of ['empresas', 'obligaciones', 'conciliaciones', 'registros']) {
        const filas = tablas[tabla] || [];
        const ya = new Set(filasDe(tabla).map(f => String(f.id)));
        for (let i = 0; i < filas.length; i++) {
          if (ya.has(String(filas[i].id))) {
            if (tabla === 'registros' && reponerLibro(filas[i])) hechas.registros++;
            continue;
          }
          progreso(`${tabla}: ${i + 1} de ${filas.length}`);
          try { insertar(tabla, filas[i]); hechas[tabla]++; } catch (e) { avisos.push(`${tabla} ${filas[i].id}: ${e.message}`); }
        }
      }
      progreso('Guardando en Drive…');
      await guardarTodo(progreso);
      let vistos = 0;
      const avance = pausa => progresar({ tarea: 'Importando documentos', hechas: vistos, total: archivos.length, pausa: !!pausa });
      enDocumentos = true;
      if (archivos.length) avance();
      // Varios documentos a la vez.
      await enParalelo(archivos, 4, async ({ path, blob }) => {
        if (!(empresas.has(path.split('/')[0]) && archivo(path))) {
          const contenido = await blob();
          for (let intento = 1; ; intento++) {
            if (!token()) {
              avance(true);
              await esperarSesion(progreso);
              avance();
            }
            const r = await almacen.upload(path, contenido);
            if (!r.error) {
              hechas.archivos++;
              // Cada tanto se anota lo subido, para no repetirlo si se interrumpe.
              if (hechas.archivos % 25 === 0) await sincronizar();
              break;
            }
            if (r.error.code === 'sesion') { intento--; continue; }
            const pasajero = ['red', 'drive'].includes(r.error.code) || /rate limit/i.test(r.error.message);
            if (!pasajero || intento >= 5) { avisos.push(path + ': ' + r.error.message); break; }
            await pausa(reintento * intento);
          }
        }
        progreso(`Documentos: ${++vistos} de ${archivos.length}`);
        avance();
      });
      enDocumentos = false;
      await guardarTodo(progreso);
      return { hechas, avisos };
    }

    const pausa = ms => new Promise(ok => setTimeout(ok, ms));
    const reintento = opciones.reintento == null ? 1500 : opciones.reintento;
    // La sesión de Google dura una hora: al caducar, la importación espera a que se vuelva a conectar y sigue.
    async function esperarSesion(progreso) {
      if (token()) return;
      const aviso = fallo('La sesión de Google ha caducado. Pulse «Volver a conectar» para seguir importando.', 'sesion');
      while (!token()) {
        errorSubida = aviso;
        estado();
        progreso('En pausa: pulse «Volver a conectar» (abajo a la derecha) para seguir.');
        await pausa(reintento);
      }
      errorSubida = null;
      estado();
    }
    async function guardarTodo(progreso) {
      for (;;) {
        await esperarSesion(progreso);
        await sincronizar();
        if (!errorSubida) return;
        if (errorSubida.code !== 'sesion') throw errorSubida;
      }
    }

    return {
      from: consulta,
      storage: { from: () => almacen },
      auth,
      usuarios,
      importar,
      sincronizar,
      olvidar,
      copiaAutomatica,
      ultimaCopia,
      pendiente: () => importando || sucias.size > 0 || subiendo > 0
    };
  }

  if (typeof module !== 'undefined') module.exports = { crearNube, escribirSqlite, leerSqlite };
  else global.Nube = { crearNube };
})(typeof globalThis !== 'undefined' ? globalThis : this);
