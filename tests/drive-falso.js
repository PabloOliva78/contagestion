// Google Drive simulado en memoria, con dueños, permisos por carpeta y revisiones.
// Sirve para las pruebas en Node y en el navegador.
(function (global) {
  function crear(ficheros = [], persistir = () => {}) {
    const f = { ficheros, caducado: false };
    const permisoDe = (x, correo) => {
      for (let y = x; y; y = f.ficheros.find(z => z.id === y.parents[0])) {
        if (y.owner === correo) return 'owner';
        const p = y.permisos.find(q => q.emailAddress === correo);
        if (p) return p.role;
      }
      return null;
    };
    const meta = (x, correo) => ({
      id: x.id, name: x.name, headRevisionId: 'r' + x.revision, appProperties: x.appProperties, modifiedTime: x.modificado, trashed: x.trashed, parents: x.parents,
      ownedByMe: x.owner === correo, owners: [{ emailAddress: x.owner }],
      capabilities: { canEdit: ['owner', 'writer'].includes(permisoDe(x, correo)) }
    });
    const nuevo = (m, correo) => {
      const x = Object.assign({ parents: [] }, m, { id: 'f' + (f.ficheros.length + 1), revision: 0, trashed: false, bytes: null, owner: correo, permisos: [] });
      f.ficheros.push(x);
      return x;
    };
    const no = estado => new Response(JSON.stringify({ error: { message: 'no permitido' } }), { status: estado });

    // fetch tal como lo vería el usuario indicado.
    f.fetch = correo => async (url, o = {}) => {
      if (f.caducado) return no(401);
      const u = new URL(url), metodo = o.method || 'GET';
      if (u.pathname.endsWith('/about')) return Response.json({ user: { emailAddress: correo, displayName: correo.split('@')[0] } });
      const [id, sub, idPermiso] = (u.pathname.split('/files/')[1] || '').split('/');
      const x = f.ficheros.find(y => y.id === id);
      if (id && (!x || !permisoDe(x, correo))) return no(404);
      const puede = y => ['owner', 'writer'].includes(permisoDe(y, correo));
      const json = d => { persistir(); return Response.json(d); };

      if (sub === 'permissions') {
        if (metodo === 'GET') return Response.json({ permissions: [{ id: 'o', type: 'user', role: 'owner', emailAddress: x.owner }, ...x.permisos] });
        if (x.owner !== correo) return no(403);
        if (metodo === 'POST') x.permisos.push(Object.assign({ id: 'p' + (x.permisos.length + 1) }, JSON.parse(o.body)));
        else if (metodo === 'PATCH') Object.assign(x.permisos.find(p => p.id === idPermiso), JSON.parse(o.body));
        else { x.permisos = x.permisos.filter(p => p.id !== idPermiso); persistir(); return new Response(null, { status: 204 }); }
        return json({ id: 'p' });
      }
      if (u.searchParams.get('uploadType') === 'resumable' && metodo === 'PATCH') {
        if (!puede(x)) return no(403);
        Object.assign(x, JSON.parse(o.body));
        return new Response('', { headers: { Location: 'https://www.googleapis.com/upload/drive/v3/files/' + x.id + '?sesion=1' } });
      }
      if (u.searchParams.get('uploadType') === 'resumable') {
        const m = JSON.parse(o.body);
        const padre = f.ficheros.find(y => y.id === (m.parents || [])[0]);
        if (padre && !puede(padre)) return no(403);
        const c = nuevo(m, correo);
        persistir();
        return new Response('', { headers: { Location: 'https://www.googleapis.com/upload/drive/v3/files/' + c.id + '?sesion=1' } });
      }
      if (metodo === 'PUT' || u.searchParams.get('uploadType') === 'media') {
        if (!puede(x)) return no(403);
        x.revision++;
        x.modificado = new Date().toISOString();
        x.bytes = new Uint8Array(await o.body.arrayBuffer());
        return json(meta(x, correo));
      }
      if (metodo === 'POST') return json(meta(nuevo(JSON.parse(o.body), correo), correo));
      if (metodo === 'PATCH') {
        const m = JSON.parse(o.body);
        if (m.trashed ? x.owner !== correo : !puede(x)) return no(403);
        Object.assign(x, m);
        return json(meta(x, correo));
      }
      if (u.searchParams.has('q')) {
        const q = u.searchParams.get('q');
        const nombre = (q.match(/name = '((?:\\.|[^'])*)'/) || [])[1];
        const padre = (q.match(/'([^']+)' in parents/) || [])[1];
        const enPapelera = y => y.trashed || f.ficheros.some(z => z.id === y.parents[0] && enPapelera(z));
        return Response.json({ files: f.ficheros.filter(y =>
          permisoDe(y, correo) && !enPapelera(y) &&
          (!nombre || y.name === nombre.replace(/\\(.)/g, '$1')) &&
          (!padre || y.parents.includes(padre)) &&
          (!q.includes("'me' in owners") || y.owner === correo) &&
          (!q.includes('appProperties') || (y.appProperties || {}).contagestion === (q.match(/value='([^']+)'/) || [])[1])
        ).map(y => meta(y, correo)) });
      }
      if (u.searchParams.get('alt') === 'media') return new Response(x.bytes);
      return Response.json(meta(x, correo));
    };
    return f;
  }

  if (typeof module !== 'undefined') module.exports = crear;
  else global.DriveFalso = crear;
})(this);
