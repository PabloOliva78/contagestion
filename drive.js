// Acceso a Google Drive mediante la API REST (permiso drive.file: la aplicación
// solo ve las carpetas y ficheros que ella misma ha creado).
// Todo se guarda en una carpeta: la base de datos y, en subcarpetas, los documentos.
(function (global) {
  const API = 'https://www.googleapis.com/drive/v3/files';
  const SUBIDA = 'https://www.googleapis.com/upload/drive/v3/files';
  const CAMPOS = 'id,name,modifiedTime,headRevisionId';
  const TIPO = 'application/vnd.sqlite3';
  const TIPO_CARPETA = 'application/vnd.google-apps.folder';

  function fallo(codigo, mensaje) {
    return Object.assign(new Error(mensaje), { codigo });
  }

  const comillas = s => "'" + String(s).replace(/['\\]/g, '\\$&') + "'";
  const JSON_UTF8 = { 'Content-Type': 'application/json; charset=UTF-8' };

  // token(): devuelve el token de acceso vigente o null.
  function crear({ carpeta, nombre, token, fetch }) {
    let id = null;
    let revision = null;
    const carpetas = new Map();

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
      if (r.status === 404) throw fallo('noexiste', 'El fichero ya no está en Google Drive.');
      if (!r.ok) {
        let detalle = '';
        try { detalle = (await r.json()).error.message; } catch (e) { /* sin detalle */ }
        throw fallo('drive', 'Google Drive ha respondido con un error ' + r.status + '. ' + detalle);
      }
      return r;
    }

    const ruta = fileId => `${API}/${encodeURIComponent(fileId)}`;
    const datosDe = async () => (await pedir(`${ruta(id)}?fields=${CAMPOS},trashed`)).json();

    async function listar(q, orden) {
      const url = `${API}?q=${encodeURIComponent(q)}&orderBy=${encodeURIComponent(orden)}&spaces=drive&fields=files(${CAMPOS})`;
      return (await (await pedir(url)).json()).files;
    }

    // Identificador de una carpeta; la crea si no existe.
    async function idCarpeta(titulo, padre) {
      const clave = (padre || '') + '/' + titulo;
      if (carpetas.has(clave)) return carpetas.get(clave);
      let q = `name = ${comillas(titulo)} and mimeType = '${TIPO_CARPETA}' and trashed = false`;
      if (padre) q += ` and ${comillas(padre)} in parents`;
      let f = (await listar(q, 'createdTime'))[0];
      if (!f) {
        const metadatos = { name: titulo, mimeType: TIPO_CARPETA };
        if (padre) metadatos.parents = [padre];
        f = await (await pedir(`${API}?fields=id`, { method: 'POST', headers: JSON_UTF8, body: JSON.stringify(metadatos) })).json();
      }
      carpetas.set(clave, f.id);
      return f.id;
    }

    // Subida reanudable: admite ficheros grandes.
    async function subirNuevo(metadatos, contenido, tipo, campos) {
      const inicio = await pedir(`${SUBIDA}?uploadType=resumable&fields=${campos}`, {
        method: 'POST',
        headers: Object.assign({ 'X-Upload-Content-Type': tipo }, JSON_UTF8),
        body: JSON.stringify(metadatos)
      });
      const destino = inicio.headers.get('Location');
      if (!destino || !destino.startsWith('https://www.googleapis.com/')) throw fallo('drive', 'Google Drive no ha aceptado la subida.');
      return (await pedir(destino, { method: 'PUT', headers: { 'Content-Type': tipo }, body: contenido })).json();
    }

    return {
      // Bases de datos de la carpeta, la más reciente primero.
      async buscar() {
        const padre = await idCarpeta(carpeta);
        return listar(`name = ${comillas(nombre)} and ${comillas(padre)} in parents and trashed = false`, 'modifiedTime desc');
      },

      async abrir(fichero) {
        const r = await pedir(`${ruta(fichero.id)}?alt=media`);
        const bytes = new Uint8Array(await r.arrayBuffer());
        id = fichero.id;
        revision = fichero.headRevisionId;
        return bytes;
      },

      async crear(bytes) {
        const padre = await idCarpeta(carpeta);
        const f = await subirNuevo({ name: nombre, mimeType: TIPO, parents: [padre] }, new Blob([bytes]), TIPO, CAMPOS);
        id = f.id;
        revision = f.headRevisionId;
        return f;
      },

      // ¿Ha cambiado el fichero desde la última lectura o escritura? Devuelve sus datos o null.
      async cambios() {
        const f = await datosDe();
        if (f.trashed) throw fallo('noexiste', 'El fichero está en la papelera de Google Drive.');
        return f.headRevisionId === revision ? null : f;
      },

      // No sobrescribe si otro equipo ha guardado entretanto.
      async guardar(bytes) {
        if (await this.cambios()) throw fallo('conflicto', 'El fichero se ha modificado desde otro equipo o pestaña.');
        const r = await pedir(`${SUBIDA}/${encodeURIComponent(id)}?uploadType=media&fields=${CAMPOS}`, {
          method: 'PATCH', headers: { 'Content-Type': TIPO }, body: new Blob([bytes])
        });
        revision = (await r.json()).headRevisionId;
      },

      // Guarda un documento en la subcarpeta indicada. Devuelve su identificador.
      async subirDocumento(fichero, subcarpeta) {
        const padre = await idCarpeta(subcarpeta, await idCarpeta(carpeta));
        const tipo = fichero.type || 'application/octet-stream';
        return (await subirNuevo({ name: fichero.name, parents: [padre] }, fichero, tipo, 'id')).id;
      },

      async descargarDocumento(fileId) {
        return (await pedir(`${ruta(fileId)}?alt=media`)).blob();
      },

      // A la papelera de Drive (recuperable).
      async aPapelera(fileId) {
        await pedir(`${ruta(fileId)}?fields=id`, { method: 'PATCH', headers: JSON_UTF8, body: JSON.stringify({ trashed: true }) });
      }
    };
  }

  if (typeof module !== 'undefined') module.exports = { crear };
  else global.Drive = { crear };
})(this);
