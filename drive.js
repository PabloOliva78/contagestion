// Acceso a Google Drive mediante la API REST.
// Cada empresa es una carpeta (marcada con appProperties) que contiene su base de datos
// y sus documentos. Compartir la carpeta da acceso a la empresa; Google hace cumplir el rol:
// propietario = administrador, editor = gestor, lector = consulta.
// La aplicación tiene permiso sobre todo el Drive: aquí solo se toca lo propio de ContaGestión.
(function (global) {
  const API = 'https://www.googleapis.com/drive/v3/files';
  const SUBIDA = 'https://www.googleapis.com/upload/drive/v3/files';
  const TIPO = 'application/vnd.sqlite3';
  const TIPO_CARPETA = 'application/vnd.google-apps.folder';
  const CAMPOS = 'id,name,headRevisionId,ownedByMe,capabilities(canEdit),owners(emailAddress),parents,trashed';
  const MARCA = { contagestion: 'empresa' };

  function fallo(codigo, mensaje) {
    return Object.assign(new Error(mensaje), { codigo });
  }

  const comillas = s => "'" + String(s).replace(/['\\]/g, '\\$&') + "'";
  const JSON_UTF8 = { 'Content-Type': 'application/json; charset=UTF-8' };
  const ref = (carpeta, f) => ({
    carpeta, fichero: f.id, revision: f.headRevisionId,
    rol: f.ownedByMe ? 'admin' : f.capabilities && f.capabilities.canEdit ? 'gestor' : 'consulta',
    propietario: (f.owners && f.owners[0] && f.owners[0].emailAddress) || ''
  });

  // token(): devuelve el token de acceso vigente o null.
  function crear({ carpeta, nombre, token, fetch }) {
    async function pedir(url, opciones = {}) {
      const t = token();
      if (!t) throw fallo('sesion', 'La sesión de Google ha caducado.');
      let r;
      try {
        r = await fetch(url, Object.assign({ cache: 'no-store' }, opciones, {
          headers: Object.assign({ Authorization: 'Bearer ' + t }, opciones.headers)
        }));
      } catch (e) {
        throw fallo('red', 'No hay conexión con Google Drive.');
      }
      if (r.status === 401) throw fallo('sesion', 'La sesión de Google ha caducado.');
      if (r.status === 404) throw fallo('noexiste', 'El fichero ya no está en Google Drive o no tiene acceso.');
      if (!r.ok) {
        let detalle = '';
        try { detalle = (await r.json()).error.message; } catch (e) { /* sin detalle */ }
        if (r.status === 403 && !/rate|quota|limit/i.test(detalle)) throw fallo('permiso', 'Google Drive no le permite hacer esto. ' + detalle);
        throw fallo('drive', 'Google Drive ha respondido con un error ' + r.status + '. ' + detalle);
      }
      return r;
    }

    const ruta = id => `${API}/${encodeURIComponent(id)}`;
    const datosDe = async (id, campos = CAMPOS) => (await pedir(`${ruta(id)}?fields=${encodeURIComponent(campos)}`)).json();
    const cambiar = (id, metadatos, parametros = '') =>
      pedir(`${ruta(id)}?fields=id${parametros}`, { method: 'PATCH', headers: JSON_UTF8, body: JSON.stringify(metadatos) });

    async function listar(q, orden = 'name') {
      const todos = [];
      let pagina = '';
      do {
        const url = `${API}?q=${encodeURIComponent(q)}&orderBy=${encodeURIComponent(orden)}&pageSize=200&spaces=drive` +
          `&fields=${encodeURIComponent('nextPageToken,files(' + CAMPOS + ')')}${pagina ? '&pageToken=' + encodeURIComponent(pagina) : ''}`;
        const r = await (await pedir(url)).json();
        todos.push(...r.files);
        pagina = r.nextPageToken;
      } while (pagina);
      return todos;
    }

    // Carpeta propia con ese nombre; con crearla = false devuelve null si no existe.
    async function idCarpeta(titulo, padre, crearla = true) {
      let q = `name = ${comillas(titulo)} and mimeType = '${TIPO_CARPETA}' and trashed = false and 'me' in owners`;
      if (padre) q += ` and ${comillas(padre)} in parents`;
      const f = (await listar(q, 'createdTime'))[0];
      if (f) return f.id;
      if (!crearla) return null;
      const metadatos = { name: titulo, mimeType: TIPO_CARPETA };
      if (padre) metadatos.parents = [padre];
      return (await (await pedir(`${API}?fields=id`, { method: 'POST', headers: JSON_UTF8, body: JSON.stringify(metadatos) })).json()).id;
    }

    const baseDe = async idPadre =>
      (await listar(`name = ${comillas(nombre)} and ${comillas(idPadre)} in parents and trashed = false`, 'createdTime'))[0] || null;

    // Subida reanudable: admite ficheros grandes.
    async function subirNuevo(metadatos, contenido, tipo) {
      const inicio = await pedir(`${SUBIDA}?uploadType=resumable&fields=${encodeURIComponent(CAMPOS)}`, {
        method: 'POST',
        headers: Object.assign({ 'X-Upload-Content-Type': tipo }, JSON_UTF8),
        body: JSON.stringify(metadatos)
      });
      const destino = inicio.headers.get('Location');
      if (!destino || !destino.startsWith('https://www.googleapis.com/')) throw fallo('drive', 'Google Drive no ha aceptado la subida.');
      return (await pedir(destino, { method: 'PUT', headers: { 'Content-Type': tipo }, body: contenido })).json();
    }

    // Impide actuar sobre ficheros que no estén en la carpeta de la empresa.
    async function comprobarDentro(id, idEmpresa) {
      const f = await datosDe(id, 'id,parents');
      if (!(f.parents || []).includes(idEmpresa)) throw fallo('ajeno', 'El fichero ya no está en la carpeta de la empresa.');
    }

    const permisosDe = id => `${ruta(id)}/permissions`;

    return {
      // Empresas propias y compartidas conmigo.
      async listarEmpresas() {
        const carpetas = await listar(
          `appProperties has { key='contagestion' and value='empresa' } and mimeType = '${TIPO_CARPETA}' and trashed = false`);
        const lista = [];
        for (const c of carpetas) {
          const f = await baseDe(c.id);
          if (f) lista.push(Object.assign(ref(c.id, f), { nombreCarpeta: c.name }));
        }
        return lista;
      },

      async leer(id) {
        return new Uint8Array(await (await pedir(`${ruta(id)}?alt=media`)).arrayBuffer());
      },

      // Crea la carpeta y la base de datos de una empresa propia.
      async crearEmpresa(titulo, bytes) {
        const id = await idCarpeta(titulo, await idCarpeta(carpeta));
        if (await baseDe(id)) throw fallo('existe', 'Ya existe la empresa "' + titulo + '" en su Drive.');
        const f = await subirNuevo({ name: nombre, mimeType: TIPO, parents: [id], writersCanShare: false }, new Blob([bytes]), TIPO);
        // Se marca al final: la empresa solo aparece cuando su base de datos está completa.
        await cambiar(id, { appProperties: MARCA, writersCanShare: false });
        return ref(id, f);
      },

      // No sobrescribe si otro usuario ha guardado entretanto.
      async guardar(r, bytes) {
        const actual = await datosDe(r.fichero);
        if (actual.trashed) throw fallo('noexiste', 'La base de datos está en la papelera de Google Drive.');
        if (actual.headRevisionId !== r.revision) throw fallo('conflicto', 'La empresa se ha modificado desde otro equipo o usuario.');
        const resp = await pedir(`${SUBIDA}/${encodeURIComponent(r.fichero)}?uploadType=media&fields=headRevisionId`, {
          method: 'PATCH', headers: { 'Content-Type': TIPO }, body: new Blob([bytes])
        });
        r.revision = (await resp.json()).headRevisionId;
      },

      async subirDocumento(fichero, idEmpresa) {
        const tipo = fichero.type || 'application/octet-stream';
        return (await subirNuevo({ name: fichero.name, parents: [idEmpresa] }, fichero, tipo)).id;
      },

      async subirCopia(fichero) {
        const id = await idCarpeta('Copias restauradas', await idCarpeta(carpeta));
        return this.subirDocumento(fichero, id);
      },

      async descargarDocumento(id, idEmpresa) {
        await comprobarDentro(id, idEmpresa);
        return (await pedir(`${ruta(id)}?alt=media`)).blob();
      },

      // A la papelera de Drive (recuperable).
      async aPapelera(id, idEmpresa) {
        await comprobarDentro(id, idEmpresa);
        await cambiar(id, { trashed: true });
      },

      async papeleraEmpresa(idEmpresa) {
        await cambiar(idEmpresa, { trashed: true });
      },

      // ---------- Usuarios ----------
      async permisos(idEmpresa) {
        const url = `${permisosDe(idEmpresa)}?pageSize=100&fields=permissions(id,type,role,emailAddress,displayName)`;
        return (await (await pedir(url)).json()).permissions;
      },

      // Da acceso (o cambia el rol si ya lo tenía). rol: 'writer' o 'reader'.
      async darAcceso(idEmpresa, correo, rol, mensaje) {
        if (rol !== 'writer' && rol !== 'reader') throw fallo('drive', 'Rol no válido.');
        const previo = (await this.permisos(idEmpresa)).find(x => (x.emailAddress || '').toLowerCase() === correo.toLowerCase());
        if (previo) {
          if (previo.role === 'owner') throw fallo('permiso', 'Ese usuario es el propietario.');
          return this.cambiarRol(idEmpresa, previo.id, rol);
        }
        await pedir(`${permisosDe(idEmpresa)}?fields=id&emailMessage=${encodeURIComponent(mensaje || '')}`, {
          method: 'POST', headers: JSON_UTF8, body: JSON.stringify({ type: 'user', role: rol, emailAddress: correo })
        });
      },

      async cambiarRol(idEmpresa, idPermiso, rol) {
        if (rol !== 'writer' && rol !== 'reader') throw fallo('drive', 'Rol no válido.');
        await pedir(`${permisosDe(idEmpresa)}/${encodeURIComponent(idPermiso)}?fields=id`, {
          method: 'PATCH', headers: JSON_UTF8, body: JSON.stringify({ role: rol })
        });
      },

      async quitarAcceso(idEmpresa, idPermiso) {
        await pedir(`${permisosDe(idEmpresa)}/${encodeURIComponent(idPermiso)}`, { method: 'DELETE' });
      },

      // ---------- Versión anterior (un único fichero con todas las empresas) ----------
      async antigua() {
        const raiz = await idCarpeta(carpeta, null, false);
        return raiz ? baseDe(raiz) : null;
      },

      async renombrar(id, titulo) {
        await cambiar(id, { name: titulo });
      }
    };
  }

  if (typeof module !== 'undefined') module.exports = { crear };
  else global.Drive = { crear };
})(this);
