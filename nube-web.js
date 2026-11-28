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

  // Panel con barra de avance y tiempo restante, para las tareas largas.
  let panel = null, partes = null, quitar = null, marcas = [], tareaActual = '';
  function crearPanel() {
    const nodo = (padre, estilo) => {
      const n = document.createElement('div');
      n.style.cssText = estilo;
      padre.appendChild(n);
      return n;
    };
    panel = nodo(document.body, 'position:fixed;right:12px;bottom:64px;z-index:100000;width:min(340px,92vw);box-sizing:border-box;padding:12px 14px;border:1px solid #d6d6db;border-radius:10px;background:#fff;color:#1c2624;font:13px/1.5 system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.2)');
    panel.className = 'no-print';
    panel.setAttribute('role', 'status');
    const titulo = nodo(panel, 'font-weight:600');
    const cifras = nodo(panel, 'display:flex;justify-content:space-between;color:#5c6360;margin:4px 0');
    const cuenta = nodo(cifras, ''), porciento = nodo(cifras, '');
    const carril = nodo(panel, 'height:8px;border-radius:4px;background:#e8e8ec;overflow:hidden');
    const barra = nodo(carril, 'height:8px;width:0;background:#1d9e75');
    partes = { titulo, cuenta, porciento, barra, nota: nodo(panel, 'color:#5c6360;margin-top:6px') };
  }
  // Tiempo restante según el ritmo del último minuto.
  function restante(hechas, total) {
    const ahora = Date.now();
    marcas.push([ahora, hechas]);
    while (marcas.length > 2 && ahora - marcas[0][0] > 60000) marcas.shift();
    const [antes, entonces] = marcas[0];
    if (ahora - antes < 5000 || hechas <= entonces) return '';
    const segundos = (total - hechas) * (ahora - antes) / (hechas - entonces) / 1000;
    if (segundos < 60) return 'Queda menos de un minuto';
    const minutos = Math.round(segundos / 60);
    return minutos < 60 ? `Quedan unos ${minutos} minutos` : `Quedan unas ${Math.floor(minutos / 60)} h ${minutos % 60} min`;
  }
  function progreso(p) {
    clearTimeout(quitar);
    if (!p || !p.total) {
      if (panel) panel.hidden = true;
      return;
    }
    if (!panel) crearPanel();
    if (p.tarea !== tareaActual || p.pausa) { tareaActual = p.tarea; marcas = []; }
    const fin = p.hechas >= p.total, pc = Math.floor(p.hechas / p.total * 100), n = x => x.toLocaleString('es-ES');
    panel.hidden = false;
    partes.titulo.textContent = p.tarea;
    partes.cuenta.textContent = `${n(p.hechas)} de ${n(p.total)}`;
    partes.porciento.textContent = pc + ' %';
    partes.barra.style.width = pc + '%';
    partes.barra.style.background = p.pausa ? '#c98a16' : '#1d9e75';
    partes.nota.textContent = p.pausa ? 'En pausa: pulse «Volver a conectar».' : fin ? 'Terminado' : restante(p.hechas, p.total) || 'Calculando el tiempo…';
    if (fin) quitar = setTimeout(() => (panel.hidden = true), 2500);
  }

  // Copia de seguridad automática: un ZIP con las tablas, en el formato de «Importar una copia».
  async function empaquetar(tablas) {
    if (!window.JSZip) throw new Error('No se ha cargado la librería de compresión.');
    const zip = new window.JSZip();
    for (const [nombre, filas] of Object.entries(tablas)) zip.file(nombre + '.json', JSON.stringify(filas));
    zip.file('LEEME.txt', `Copia automática de ContaGestión\r\nFecha: ${new Date().toLocaleString('es-ES')}\r\nLos documentos (PDF, Excel) no van aquí: están en las carpetas de cada empresa.\r\n`);
    return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  }

  const cliente = window.Nube.crearNube({
    fetch: window.fetch.bind(window), motor, pedirToken, avisar, cache, progreso, empaquetar,
    // Se han combinado cambios hechos en otra sesión: la aplicación vuelve a leerlos.
    fusionado: () => window.dispatchEvent(new Event('nube-cambios')),
    carpeta: window.CONFIG.carpeta, direccion: location.origin + location.pathname
  });
  window.cliente = cliente;
  window.supabase = { createClient: () => cliente };

  function protege(ev) {
    if (cliente.pendiente()) { ev.preventDefault(); ev.returnValue = ''; }
  }
  window.addEventListener('beforeunload', protege);

  // Se comprueba a los dos minutos de entrar y después cada hora; solo se copia si la última tiene más de un día.
  // El resultado queda en window.copiaEstado para enseñarlo en Administración › Copia de seguridad.
  async function copiar(forzar) {
    try {
      const r = await cliente.copiaAutomatica({ forzar });
      if (r.motivo !== 'ahora no se puede') window.copiaEstado = r;
      return r;
    } catch (e) {
      window.copiaEstado = { hecha: false, motivo: e.message };
      return window.copiaEstado;
    }
  }
  window.hacerCopia = () => copiar(true);
  cliente.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_IN') setTimeout(() => copiar(false), 120000); });
  setInterval(() => copiar(false), 3600000);
})();
