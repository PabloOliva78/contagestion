// Conecta la capa de datos (nube.js) con el navegador: acceso de Google, aviso de guardado
// y el nombre "supabase" que usa la aplicación.
(function () {
  const PERMISO = 'https://www.googleapis.com/auth/drive';

  function pedirToken() {
    return new Promise((resolver, rechazar) => {
      if (!window.google || !window.google.accounts) {
        rechazar(new Error('No se ha podido cargar el acceso de Google. Revise la conexión o el bloqueador de anuncios y recargue la página.'));
        return;
      }
      window.google.accounts.oauth2.initTokenClient({
        client_id: window.CONFIG.googleClientId,
        scope: PERMISO,
        callback: r => {
          if (r.error || !window.google.accounts.oauth2.hasGrantedAllScopes(r, PERMISO)) rechazar(new Error('No se ha concedido el permiso de Google Drive.'));
          else resolver({ token: r.access_token, caduca: Date.now() + (Number(r.expires_in) - 60) * 1000 });
        },
        error_callback: e => rechazar(new Error(e.type === 'popup_failed_to_open'
          ? 'El navegador ha bloqueado la ventana de Google: permita las ventanas emergentes.'
          : 'No se ha completado el inicio de sesión de Google.'))
      }).requestAccessToken();
    });
  }

  let sql = null;
  const motor = async () => sql || (sql = await window.initSqlJs({ locateFile: f => 'vendor/' + f }));

  // Banda inferior: guardando / guardado / error.
  let oculta = null;
  function avisar({ pendiente, error }) {
    let b = document.getElementById('nube-estado');
    if (!b) {
      b = document.createElement('div');
      b.id = 'nube-estado';
      b.className = 'no-print';
      b.setAttribute('role', 'status');
      b.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:100000;max-width:min(560px,92vw);padding:8px 14px;border-radius:8px;font:14px/1.4 system-ui,sans-serif;box-shadow:0 2px 10px rgba(0,0,0,.25)';
      document.body.appendChild(b);
    }
    clearTimeout(oculta);
    b.hidden = false;
    b.style.background = error ? '#fdeae8' : pendiente ? '#fff4da' : '#e6f4ea';
    b.style.color = '#1c2624';
    b.textContent = error ? 'Cambios sin guardar. ' + error.message + ' ' : pendiente ? 'Guardando en Drive…' : 'Guardado en Drive';
    if (error) {
      const accion = document.createElement('button');
      accion.textContent = error.code === 'sesion' ? 'Volver a conectar' : error.code === 'conflicto' ? 'Recargar (se pierde lo no guardado)' : 'Reintentar';
      accion.onclick = () => {
        if (error.code === 'conflicto') { window.removeEventListener('beforeunload', protege); location.reload(); }
        else if (error.code === 'sesion') window.cliente.auth.signInWithGoogle().then(r => { if (r.error) alert(r.error.message); });
        else window.cliente.sincronizar();
      };
      b.appendChild(accion);
    } else if (!pendiente) oculta = setTimeout(() => (b.hidden = true), 2500);
  }

  // Copia local de las bases (IndexedDB): solo se vuelve a descargar lo que ha cambiado en Drive.
  const COPIA = 'cg-cache-drive';
  let abierta = null;
  function abrir() {
    if (!abierta) {
      abierta = new Promise((ok, mal) => {
        const r = indexedDB.open(COPIA, 1);
        r.onupgradeneeded = () => r.result.createObjectStore('f');
        r.onsuccess = () => {
          r.result.onversionchange = () => { r.result.close(); abierta = null; };
          ok(r.result);
        };
        r.onerror = () => { abierta = null; mal(r.error); };
      });
    }
    return abierta;
  }
  const operar = (modo, fn) => abrir().then(d => new Promise((ok, mal) => {
    const t = d.transaction('f', modo), q = fn(t.objectStore('f'));
    t.oncomplete = () => ok(q.result);
    t.onerror = t.onabort = () => mal(t.error);
  }));
  const cache = {
    leer: id => operar('readonly', a => a.get(id)),
    guardar: (id, revision, bytes) => operar('readwrite', a => a.put({ revision, bytes }, id)),
    borrar: () => new Promise(ok => {
      const r = indexedDB.deleteDatabase(COPIA);
      r.onsuccess = r.onerror = r.onblocked = () => ok();
    })
  };

  const cliente = window.Nube.crearNube({
    fetch: window.fetch.bind(window), motor, pedirToken, avisar, cache,
    carpeta: window.CONFIG.carpeta, direccion: location.origin + location.pathname
  });
  window.cliente = cliente;
  window.supabase = { createClient: () => cliente };

  function protege(ev) {
    if (cliente.pendiente()) { ev.preventDefault(); ev.returnValue = ''; }
  }
  window.addEventListener('beforeunload', protege);
})();
