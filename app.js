// Pantallas de ContaGestión. Cada empresa se guarda en un fichero SQLite de Google Drive.
(function () {
  const C = window.Core;
  const CLAVE_ANTIGUA = 'contagestion.v1'; // datos de la primera versión, en el navegador
  const PERMISO = 'https://www.googleapis.com/auth/drive';
  const PESTANAS = [
    ['asiento', 'Nuevo asiento'], ['diario', 'Diario'], ['mayor', 'Mayor'], ['sumas', 'Sumas y saldos'],
    ['balance', 'Balance'], ['pyg', 'Pérdidas y ganancias'], ['plan', 'Plan de cuentas'], ['documentos', 'Documentos'], ['usuarios', 'Usuarios'], ['ajustes', 'Empresas y copias']
  ];
  const ROLES = { admin: 'Administrador', gestor: 'Gestor', consulta: 'Consulta' };

  const $ = s => document.querySelector(s);
  const vista = $('#vista');
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const eur = c => C.formato(c);
  const eurONada = c => (c ? C.formato(c) : '');
  const hoy = () => {
    const d = new Date();
    return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  };
  const fechaEs = f => f.split('-').reverse().join('/');

  // ---------- Datos y sincronización con Google Drive ----------
  // Cada empresa tiene su propia base de datos en Drive. refs: id de empresa -> carpeta, fichero,
  // revisión, rol del usuario y última versión guardada.
  const vacios = () => ({ app: 'ContaGestion', version: 1, empresas: [] });
  let datos = vacios();
  const refs = new Map();
  let ilegibles = [];      // empresas que no se han podido abrir
  const estado = { empresa: null, ejercicio: new Date().getFullYear(), pestana: 'asiento', cuentaMayor: '', borrador: null };

  let sql = null;          // motor SQLite
  let acceso = null;       // { token, caduca } solo en memoria
  let conectado = false;   // true cuando las empresas están cargadas
  let pendiente = false;   // hay cambios sin subir
  let guardando = false;
  let ocupado = 0;         // operaciones largas en curso (documentos, empresas)
  let subiendo = false;    // hay documentos subiéndose

  const drive = window.Drive.crear({
    carpeta: window.CONFIG.carpeta,
    nombre: window.CONFIG.fichero,
    token: () => (acceso && Date.now() < acceso.caduca ? acceso.token : null),
    fetch: window.fetch.bind(window)
  });

  const indicar = texto => ($('#guardado').textContent = texto);

  function pedirAcceso() {
    return new Promise((resolver, rechazar) => {
      if (!window.google || !window.google.accounts) {
        rechazar(new Error('No se ha podido cargar el acceso de Google. Revise la conexión o el bloqueador de anuncios y recargue la página.'));
        return;
      }
      window.google.accounts.oauth2.initTokenClient({
        client_id: window.CONFIG.googleClientId,
        scope: PERMISO,
        callback: r => {
          if (r.error || !window.google.accounts.oauth2.hasGrantedAllScopes(r, PERMISO)) {
            rechazar(new Error('No se ha concedido el permiso de Google Drive.'));
            return;
          }
          acceso = { token: r.access_token, caduca: Date.now() + (Number(r.expires_in) - 60) * 1000 };
          resolver();
        },
        error_callback: e => rechazar(new Error(e.type === 'popup_failed_to_open'
          ? 'El navegador ha bloqueado la ventana de Google: permita las ventanas emergentes.'
          : 'No se ha completado el inicio de sesión de Google.'))
      }).requestAccessToken();
    });
  }

  async function motorSql() {
    if (!sql) sql = await window.initSqlJs({ locateFile: f => 'vendor/' + f });
    return sql;
  }

  // Datos guardados por la primera versión en este navegador, si los hay.
  function datosAntiguos() {
    try {
      const texto = localStorage.getItem(CLAVE_ANTIGUA);
      const d = texto ? C.leerCopia(JSON.parse(texto)) : null;
      return d && d.empresas.length ? d : null;
    } catch (e) {
      return null;
    }
  }

  const nombreCarpeta = e => (e.nombre + (e.nif ? ' ' + e.nif : '')).trim();
  const foto = e => JSON.stringify(Object.assign({}, e, { id: undefined }));
  const baseDeDatos = e => window.Db.escribir(sql, { empresas: [e] });
  const ref = () => refs.get(estado.empresa) || null;
  const puedeEditar = () => !!ref() && ref().rol !== 'consulta';
  const esAdmin = () => !!ref() && ref().rol === 'admin';
  const empresaPorCarpeta = carpeta => datos.empresas.find(e => refs.get(e.id).carpeta === carpeta) || null;

  async function crearEmpresa(e, titulo) {
    const r = await drive.crearEmpresa(titulo || nombreCarpeta(e), baseDeDatos(e));
    e.id = nuevoId('e', datos.empresas);
    r.guardado = foto(e);
    datos.empresas.push(e);
    refs.set(e.id, r);
    return e;
  }

  // Carga todas las empresas propias y compartidas, conservando si se puede la seleccionada.
  async function cargarEmpresas() {
    await motorSql();
    const seleccionada = ref() && ref().carpeta;
    const cargadas = [], fallidas = [];
    for (const r of await drive.listarEmpresas()) {
      try {
        const e = window.Db.leer(sql, await drive.leer(r.fichero)).empresas[0];
        if (!e) throw new Error('la base de datos está vacía.');
        cargadas.push({ e, r });
      } catch (error) {
        if (error.codigo === 'sesion' || error.codigo === 'red') throw error;
        fallidas.push(Object.assign({ motivo: error.message }, r));
      }
    }
    cargadas.sort((a, b) => a.e.nombre.localeCompare(b.e.nombre, 'es'));
    datos = vacios();
    refs.clear();
    ilegibles = fallidas;
    cargadas.forEach(({ e, r }, i) => {
      e.id = 'e' + (i + 1);
      r.guardado = foto(e);
      datos.empresas.push(e);
      refs.set(e.id, r);
    });
    const misma = seleccionada && empresaPorCarpeta(seleccionada);
    if (!misma || (estado.borrador && estado.borrador.id)) estado.borrador = null;
    estado.empresa = misma ? misma.id : datos.empresas[0] ? datos.empresas[0].id : null;
    if (!estado.empresa) estado.pestana = 'ajustes';
  }

  // La versión anterior guardaba todas las empresas en un fichero: se separan, sin borrarlo.
  async function migrar() {
    const antiguo = await drive.antigua();
    if (!antiguo) return false;
    await motorSql();
    const usados = new Set();
    for (const e of window.Db.leer(sql, await drive.leer(antiguo.id)).empresas) {
      let titulo = nombreCarpeta(e);
      for (let n = 2; usados.has(titulo); n++) titulo = nombreCarpeta(e) + ' (' + n + ')';
      usados.add(titulo);
      try {
        await drive.crearEmpresa(titulo, baseDeDatos(e));
      } catch (error) {
        if (error.codigo !== 'existe') throw error; // ya separada en un intento anterior
      }
    }
    await drive.renombrar(antiguo.id, 'contagestion-version-anterior.sqlite');
    return true;
  }

  async function conectar() {
    await pedirAcceso();
    indicar('Abriendo…');
    const migrado = await migrar();
    await cargarEmpresas();
    conectado = true;
    const antiguos = !datos.empresas.length && !ilegibles.length && datosAntiguos();
    if (antiguos && confirm('Hay datos guardados en este navegador. ¿Copiarlos a Google Drive?')) {
      for (const e of antiguos.empresas) await crearEmpresa(e);
      estado.empresa = datos.empresas[0].id;
    }
    indicar('Guardado en Drive');
    ir(!estado.empresa ? 'ajustes' : puedeEditar() ? 'asiento' : 'diario');
    if (ilegibles.length) avisar('No se han podido abrir: ' + ilegibles.map(x => x.nombreCarpeta + ' (' + x.motivo + ')').join('; '), true);
    else if (migrado) avisar('Cada empresa tiene ahora su propia base de datos. La anterior se conserva como contagestion-version-anterior.sqlite.');
  }

  async function recargar() {
    await cargarEmpresas();
    pendiente = false;
    indicar('Guardado en Drive');
    pintar();
  }

  function guardar() {
    pendiente = true;
    sincronizar();
  }

  // Sube las empresas modificadas, de una en una; si falla, los cambios se conservan en memoria.
  async function sincronizar() {
    if (guardando || !pendiente || !conectado) return;
    guardando = true;
    indicar('Guardando…');
    let actual = null;
    try {
      while (pendiente) {
        pendiente = false;
        for (const e of datos.empresas.slice()) {
          const r = refs.get(e.id);
          if (!r || r.rol === 'consulta') continue;
          const version = foto(e);
          if (version === r.guardado) continue;
          actual = e;
          await drive.guardar(r, baseDeDatos(e));
          r.guardado = version;
        }
      }
      indicar('Guardado en Drive');
      if ($('#aviso').dataset.sync) $('#aviso').hidden = true;
    } catch (e) {
      pendiente = true;
      indicar('⚠ Cambios sin guardar');
      const boton = (accion, texto) => `<button data-accion="${accion}">${texto}</button>`;
      const botones = e.codigo === 'sesion' ? boton('reconectar', 'Volver a conectar')
        : ['conflicto', 'permiso', 'noexiste'].includes(e.codigo) ? boton('recargar', 'Descartar mis cambios y recargar')
        : boton('reintentar', 'Reintentar');
      avisar('Cambios sin guardar' + (actual ? ' en ' + actual.nombre : '') + '. ' + e.message, true, botones + boton('copia', 'Descargar copia'));
    } finally {
      guardando = false;
    }
  }

  // Al volver a la pestaña se cargan los cambios de otros usuarios y los accesos nuevos o retirados.
  async function comprobarCambios() {
    const libre = () => conectado && !pendiente && !guardando && !ocupado && !subiendo;
    if (!libre() || document.visibilityState !== 'visible') return;
    try {
      const lista = await drive.listarEmpresas();
      const conocidas = [...refs.values(), ...ilegibles];
      const igual = lista.length === conocidas.length && lista.every(n =>
        conocidas.some(r => r.carpeta === n.carpeta && r.revision === n.revision && r.rol === n.rol));
      if (!igual && libre()) {
        await recargar();
        avisar('Se han cargado cambios guardados por otro usuario o equipo.');
      }
    } catch (e) { /* se informará al guardar */ }
  }

  const empresa = () => datos.empresas.find(e => e.id === estado.empresa) || null;
  const nuevoId = (prefijo, lista) => prefijo + (lista.reduce((m, x) => Math.max(m, Number(x.id.slice(1)) || 0), 0) + 1);
  const mapaCuentas = () => new Map(empresa().cuentas.map(c => [c.codigo, c.nombre]));
  const cerrado = anio => empresa().cerrados.includes(anio);

  // botones: HTML fijo de la aplicación (avisos de sincronización); el texto nunca se interpreta.
  function avisar(texto, esError, botones) {
    const a = $('#aviso');
    a.textContent = texto;
    if (botones) a.insertAdjacentHTML('beforeend', botones);
    a.dataset.sync = botones ? '1' : '';
    a.className = esError ? 'mal' : '';
    a.hidden = false;
    clearTimeout(avisar.t);
    if (!esError) avisar.t = setTimeout(() => (a.hidden = true), 4000);
  }

  function descargar(nombre, contenido, tipo) {
    const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
    const a = document.createElement('a');
    a.href = url;
    a.download = nombre.replace(/[\\/:*?"<>|]+/g, '_');
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const exportarCsv = (informe, filas) =>
    descargar(informe + ' ' + empresa().nombre + ' ' + estado.ejercicio + '.csv', C.csv(filas), 'text/csv;charset=utf-8');

  // ---------- Armazón ----------
  function pintar() {
    const e = empresa();
    $('#empresa').innerHTML = datos.empresas.length
      ? datos.empresas.map(x => `<option value="${esc(x.id)}"${x.id === estado.empresa ? ' selected' : ''}>${esc(x.nombre)}</option>`).join('')
      : '<option>Sin empresas</option>';
    const actual = new Date().getFullYear();
    const anios = new Set([actual - 1, actual, actual + 1, estado.ejercicio]);
    if (e) e.asientos.forEach(a => anios.add(C.ejercicioDe(a)));
    $('#ejercicio').innerHTML = [...anios].sort().map(a => `<option${a === estado.ejercicio ? ' selected' : ''}>${a}</option>`).join('');
    // Cada rol ve solo lo que puede usar.
    if (e && ((estado.pestana === 'usuarios' && !esAdmin()) || (estado.pestana === 'asiento' && !puedeEditar()))) estado.pestana = 'diario';
    if (!e && estado.pestana !== 'ajustes') estado.pestana = 'ajustes';
    const visible = id => !e || !((id === 'usuarios' && !esAdmin()) || (id === 'asiento' && !puedeEditar()));
    $('#menu').innerHTML = PESTANAS.filter(([id]) => visible(id)).map(([id, n]) =>
      `<button data-pestana="${id}"${conectado && id === estado.pestana ? ' aria-current="page"' : ''}${!conectado || (!e && id !== 'ajustes') ? ' disabled' : ''}>${n}</button>`).join('');
    $('#empresa').disabled = $('#ejercicio').disabled = !conectado;
    if (conectado) VISTAS[estado.pestana](); else vistaConexion();
  }

  function vistaConexion() {
    vista.innerHTML = window.CONFIG.googleClientId ? `
      <div class="tarjeta"><h2>Conectar con Google Drive</h2>
        <p>Los datos y documentos de sus empresas se guardan en la carpeta <code>${esc(window.CONFIG.carpeta)}</code> de su Google Drive. También verá las empresas que otros usuarios compartan con usted.</p>
        <p class="nota">Google pedirá permiso para ver y modificar los ficheros de su Drive: es necesario para abrir las empresas compartidas. ContaGestión solo actúa sobre sus propias carpetas.</p>
        <button class="principal" data-accion="conectar">Iniciar sesión con Google</button>
      </div>` : `
      <div class="tarjeta"><h2>Falta configurar el acceso a Google Drive</h2>
        <p>Se hace una sola vez. Siga las instrucciones del apartado <em>Configurar Google Drive</em> del fichero README y escriba el identificador de cliente en <code>config.js</code>.</p>
      </div>`;
  }

  function ir(pestana) {
    estado.pestana = pestana;
    $('#aviso').hidden = true;
    pintar();
  }

  const titulo = (texto, botones) => `<div class="barra"><h2>${esc(texto)} · ${esc(empresa().nombre)} · ${estado.ejercicio}</h2>${puedeEditar() ? '' : '<span class="nota">Solo consulta</span>'}${botones ? `<span class="fin">${botones}</span>` : ''}</div>`;
  const BOTONES_INFORME = '<button data-accion="csv">Exportar CSV</button> <button data-accion="imprimir">Imprimir / PDF</button>';
  let csvActual = null;

  // ---------- Nuevo asiento ----------
  const lineaVacia = () => ({ cuenta: '', concepto: '', debe: '', haber: '' });
  function borradorNuevo() {
    const fecha = estado.ejercicio === new Date().getFullYear() ? hoy() : estado.ejercicio + '-01-01';
    return { id: null, fecha, concepto: '', documento: '', lineas: [lineaVacia(), lineaVacia()] };
  }

  function vistaAsiento() {
    const b = estado.borrador || (estado.borrador = borradorNuevo());
    const opciones = empresa().cuentas.slice().sort((x, y) => x.codigo.localeCompare(y.codigo))
      .map(c => `<option value="${esc(c.codigo)}">${esc(c.nombre)}</option>`).join('');
    vista.innerHTML = titulo(b.id ? 'Modificar asiento' : 'Nuevo asiento') + `
      <form id="form-asiento" class="tarjeta" novalidate>
        <div class="barra">
          <label class="campo">Fecha<input type="date" name="fecha" value="${esc(b.fecha)}"></label>
          <label class="campo ancho">Concepto<input name="concepto" value="${esc(b.concepto)}"></label>
          <label class="campo">Documento<input name="documento" value="${esc(b.documento)}"></label>
        </div>
        <datalist id="cuentas">${opciones}</datalist>
        <div class="tabla"><table>
          <thead><tr><th style="width:22%">Cuenta</th><th>Concepto del apunte (opcional)</th><th class="num">Debe</th><th class="num">Haber</th><th></th></tr></thead>
          <tbody>${b.lineas.map((l, i) => `
            <tr data-linea="${i}">
              <td><input list="cuentas" data-campo="cuenta" value="${esc(l.cuenta)}" inputmode="numeric" autocomplete="off" aria-label="Cuenta"><div class="nombre"></div></td>
              <td><input data-campo="concepto" value="${esc(l.concepto)}" aria-label="Concepto del apunte"></td>
              <td><input class="num" data-campo="debe" value="${esc(l.debe)}" inputmode="decimal" aria-label="Debe"></td>
              <td><input class="num" data-campo="haber" value="${esc(l.haber)}" inputmode="decimal" aria-label="Haber"></td>
              <td><button type="button" data-accion="quitar-linea" title="Quitar apunte">✕</button></td>
            </tr>`).join('')}
            <tr class="total"><td colspan="2" id="cuadre"></td><td class="num" id="t-debe"></td><td class="num" id="t-haber"></td><td></td></tr>
          </tbody>
        </table></div>
        <div class="barra" style="margin:14px 0 0">
          <button type="button" data-accion="anadir-linea">Añadir apunte</button>
          <button type="button" data-accion="cuadrar">Cuadrar último apunte</button>
          <span class="fin">
            <button type="button" data-accion="descartar">${b.id ? 'Cancelar' : 'Limpiar'}</button>
            <button type="submit" class="principal">Guardar asiento</button>
          </span>
        </div>
      </form>
      <p class="nota">Los importes admiten el formato 1.234,56. El nombre de una subcuenta no creada se toma de su cuenta superior.</p>`;
    refrescarAsiento();
  }

  function refrescarAsiento() {
    const mapa = mapaCuentas();
    let debe = 0, haber = 0, malos = false;
    document.querySelectorAll('[data-linea]').forEach(tr => {
      const l = estado.borrador.lineas[tr.dataset.linea];
      const nombre = /^\d{3,12}$/.test(l.cuenta) ? C.nombreCuenta(mapa, l.cuenta) : null;
      const caja = tr.querySelector('.nombre');
      caja.textContent = l.cuenta ? nombre || 'Cuenta no reconocida' : '';
      caja.classList.toggle('mal', !!l.cuenta && !nombre);
      const d = C.aCentimos(l.debe), h = C.aCentimos(l.haber);
      if (isNaN(d) || isNaN(h)) malos = true;
      debe += d || 0;
      haber += h || 0;
    });
    $('#t-debe').textContent = eur(debe);
    $('#t-haber').textContent = eur(haber);
    const c = $('#cuadre');
    c.textContent = malos ? 'Hay importes no válidos' : debe === haber ? 'Asiento cuadrado' : 'Diferencia: ' + eur(debe - haber);
    c.className = !malos && debe === haber ? 'bien' : 'mal';
  }

  function guardarAsiento() {
    if (!puedeEditar()) return;
    const e = empresa();
    const b = estado.borrador;
    const lineas = b.lineas
      .filter(l => l.cuenta || l.debe || l.haber || l.concepto)
      .map(l => ({ cuenta: l.cuenta.trim(), concepto: l.concepto.trim(), debe: C.aCentimos(l.debe), haber: C.aCentimos(l.haber) }));
    const previo = b.id ? e.asientos.find(a => a.id === b.id) : null;
    const asiento = { fecha: b.fecha, concepto: b.concepto.trim(), documento: b.documento.trim(), tipo: previo ? previo.tipo : 'normal', lineas };
    const errores = C.validarAsiento(asiento, e.cuentas);
    if (!errores.length && cerrado(C.ejercicioDe(asiento))) errores.push('El ejercicio ' + C.ejercicioDe(asiento) + ' está cerrado.');
    if (errores.length) { avisar(errores.join(' '), true); return; }
    if (previo) Object.assign(previo, asiento);
    else {
      const id = nuevoId('a', e.asientos);
      e.asientos.push(Object.assign({ id, orden: Number(id.slice(1)) }, asiento));
    }
    estado.ejercicio = C.ejercicioDe(asiento);
    estado.borrador = null;
    guardar();
    if (previo) ir('diario');
    else {
      pintar();
      estado.borrador.fecha = asiento.fecha;
      pintar();
    }
    avisar('Asiento registrado.');
  }

  // ---------- Diario ----------
  function vistaDiario() {
    const mapa = mapaCuentas();
    const lista = C.diario(empresa().asientos, estado.ejercicio);
    const bloqueo = cerrado(estado.ejercicio) || !puedeEditar();
    csvActual = ['Diario', [['Asiento', 'Fecha', 'Documento', 'Concepto', 'Cuenta', 'Nombre', 'Debe', 'Haber']].concat(
      ...lista.map(a => a.lineas.map(l => [a.numero, fechaEs(a.fecha), a.documento, l.concepto || a.concepto, l.cuenta, C.nombreCuenta(mapa, l.cuenta), eur(l.debe), eur(l.haber)])))];
    let debe = 0, haber = 0;
    const filas = lista.map(a => `
      <tr class="cabecera"><td colspan="2">Asiento ${a.numero} · ${fechaEs(a.fecha)} · ${esc(a.concepto)}${a.documento ? ' · ' + esc(a.documento) : ''}</td>
        <td colspan="2" class="num">${bloqueo || a.tipo === 'regularizacion' || a.tipo === 'cierre' ? '' :
          `<button class="enlace no-imprimir" data-accion="editar" data-id="${esc(a.id)}">Modificar</button> <button class="enlace no-imprimir mal" data-accion="borrar" data-id="${esc(a.id)}">Eliminar</button>`}</td></tr>
      ${a.lineas.map(l => {
        debe += l.debe; haber += l.haber;
        return `<tr><td>${esc(l.cuenta)}</td><td>${esc(C.nombreCuenta(mapa, l.cuenta))}${l.concepto ? ` <span class="nombre">— ${esc(l.concepto)}</span>` : ''}</td><td class="num">${eurONada(l.debe)}</td><td class="num">${eurONada(l.haber)}</td></tr>`;
      }).join('')}`).join('');
    vista.innerHTML = titulo('Diario', BOTONES_INFORME) + (lista.length ? `
      <div class="tarjeta tabla"><table><thead><tr><th>Cuenta</th><th>Nombre</th><th class="num">Debe</th><th class="num">Haber</th></tr></thead>
      <tbody>${filas}<tr class="total"><td colspan="2">Totales</td><td class="num">${eur(debe)}</td><td class="num">${eur(haber)}</td></tr></tbody></table></div>`
      : '<p class="tarjeta">No hay asientos en este ejercicio.</p>');
  }

  // ---------- Mayor ----------
  function vistaMayor() {
    const mapa = mapaCuentas();
    const lista = C.diario(empresa().asientos, estado.ejercicio);
    const usadas = C.saldos(lista).map(s => s.cuenta);
    if (!usadas.includes(estado.cuentaMayor)) estado.cuentaMayor = usadas[0] || '';
    const cuenta = estado.cuentaMayor;
    let saldo = 0;
    const movimientos = [];
    for (const a of lista) {
      for (const l of a.lineas) {
        if (l.cuenta !== cuenta) continue;
        saldo += l.debe - l.haber;
        movimientos.push({ a, l, saldo });
      }
    }
    csvActual = ['Mayor ' + cuenta, [['Fecha', 'Asiento', 'Documento', 'Concepto', 'Debe', 'Haber', 'Saldo']].concat(
      movimientos.map(m => [fechaEs(m.a.fecha), m.a.numero, m.a.documento, m.l.concepto || m.a.concepto, eur(m.l.debe), eur(m.l.haber), eur(m.saldo)]))];
    vista.innerHTML = titulo('Mayor', BOTONES_INFORME) + (usadas.length ? `
      <div class="barra"><label class="campo ancho">Cuenta<select id="cuenta-mayor">${usadas.map(c => `<option value="${esc(c)}"${c === cuenta ? ' selected' : ''}>${esc(c)} · ${esc(C.nombreCuenta(mapa, c))}</option>`).join('')}</select></label></div>
      <div class="tarjeta tabla"><h3 style="margin-top:0">${esc(cuenta)} · ${esc(C.nombreCuenta(mapa, cuenta))}</h3>
      <table><thead><tr><th>Fecha</th><th>Asiento</th><th>Concepto</th><th class="num">Debe</th><th class="num">Haber</th><th class="num">Saldo</th></tr></thead>
      <tbody>${movimientos.map(m => `<tr><td>${fechaEs(m.a.fecha)}</td><td>${m.a.numero}</td><td>${esc(m.l.concepto || m.a.concepto)}</td><td class="num">${eurONada(m.l.debe)}</td><td class="num">${eurONada(m.l.haber)}</td><td class="num">${eur(m.saldo)}</td></tr>`).join('')}</tbody></table>
      <p class="nota">Saldo positivo: deudor. Saldo negativo: acreedor.</p></div>`
      : '<p class="tarjeta">No hay movimientos en este ejercicio.</p>');
  }

  // ---------- Sumas y saldos ----------
  function vistaSumas() {
    const mapa = mapaCuentas();
    // Sin regularización ni cierre, para que el balance siga siendo útil tras cerrar.
    const filas = C.saldos(empresa().asientos, a => C.ejercicioDe(a) === estado.ejercicio && a.tipo !== 'regularizacion' && a.tipo !== 'cierre');
    const t = filas.reduce((s, f) => {
      s.debe += f.debe; s.haber += f.haber; s.deudor += Math.max(f.saldo, 0); s.acreedor += Math.max(-f.saldo, 0);
      return s;
    }, { debe: 0, haber: 0, deudor: 0, acreedor: 0 });
    const celdas = f => [f.cuenta, C.nombreCuenta(mapa, f.cuenta), eur(f.debe), eur(f.haber), eur(Math.max(f.saldo, 0)), eur(Math.max(-f.saldo, 0))];
    csvActual = ['Sumas y saldos', [['Cuenta', 'Nombre', 'Sumas Debe', 'Sumas Haber', 'Saldo deudor', 'Saldo acreedor']].concat(filas.map(celdas))];
    vista.innerHTML = titulo('Sumas y saldos', BOTONES_INFORME) + (filas.length ? `
      <div class="tarjeta tabla"><table><thead><tr><th>Cuenta</th><th>Nombre</th><th class="num">Debe</th><th class="num">Haber</th><th class="num">Deudor</th><th class="num">Acreedor</th></tr></thead>
      <tbody>${filas.map(f => `<tr><td><button class="enlace" data-accion="ver-mayor" data-id="${esc(f.cuenta)}">${esc(f.cuenta)}</button></td><td>${esc(C.nombreCuenta(mapa, f.cuenta))}</td><td class="num">${eur(f.debe)}</td><td class="num">${eur(f.haber)}</td><td class="num">${eurONada(Math.max(f.saldo, 0))}</td><td class="num">${eurONada(Math.max(-f.saldo, 0))}</td></tr>`).join('')}
      <tr class="total"><td colspan="2">Totales</td><td class="num">${eur(t.debe)}</td><td class="num">${eur(t.haber)}</td><td class="num">${eur(t.deudor)}</td><td class="num">${eur(t.acreedor)}</td></tr></tbody></table></div>`
      : '<p class="tarjeta">No hay movimientos en este ejercicio.</p>');
  }

  // ---------- Balance ----------
  function vistaBalance() {
    const mapa = mapaCuentas();
    const b = C.balance(empresa().asientos, estado.ejercicio);
    const nombre = c => c.nombre || C.nombreCuenta(mapa, c.cuenta);
    const filasCsv = [['Masa', 'Epígrafe', 'Cuenta', 'Nombre', 'Importe']];
    const tabla = (tituloTabla, masas, total) => {
      const cuerpo = Object.values(b.secciones).filter(s => masas.includes(s.masa) && s.cuentas.length).map(s => {
        s.cuentas.forEach(c => filasCsv.push([tituloTabla, s.nombre, c.cuenta, nombre(c), eur(c.importe)]));
        return `<tr class="cabecera"><td>${s.nombre}</td><td class="num">${eur(s.total)}</td></tr>` +
          s.cuentas.map(c => `<tr class="detalle"><td>${esc(c.cuenta)} ${esc(nombre(c))}</td><td class="num">${eur(c.importe)}</td></tr>`).join('');
      }).join('');
      return `<div class="tarjeta tabla"><h3 style="margin-top:0">${tituloTabla}</h3><table><tbody>${cuerpo}<tr class="total"><td>Total</td><td class="num">${eur(total)}</td></tr></tbody></table></div>`;
    };
    const activo = tabla('Activo', ['activo'], b.activo);
    const pasivo = tabla('Patrimonio neto y pasivo', ['patrimonio', 'pasivo'], b.patrimonio + b.pasivo);
    csvActual = ['Balance', filasCsv];
    const dif = b.activo - b.patrimonio - b.pasivo;
    vista.innerHTML = titulo('Balance de situación', BOTONES_INFORME) +
      `<p class="${dif ? 'mal' : 'bien'}">${dif ? 'El balance no cuadra: ' + eur(dif) : 'El balance cuadra.'}</p><div class="dos">${activo}${pasivo}</div>`;
  }

  // ---------- Pérdidas y ganancias ----------
  function vistaPyg() {
    const mapa = mapaCuentas();
    const r = C.perdidasGanancias(empresa().asientos, estado.ejercicio);
    const filasCsv = [['Epígrafe', 'Cuenta', 'Nombre', 'Importe']];
    const total = (n, v) => { filasCsv.push([n, '', '', eur(v)]); return `<tr class="total"><td>${n}</td><td class="num">${eur(v)}</td></tr>`; };
    const bloque = id => r.lineas.filter(l => l.bloque === id).map(l => {
      filasCsv.push([l.nombre, '', '', eur(l.importe)]);
      l.cuentas.forEach(c => filasCsv.push([l.nombre, c.cuenta, C.nombreCuenta(mapa, c.cuenta), eur(c.importe)]));
      return `<tr class="cabecera"><td>${l.nombre}</td><td class="num">${eur(l.importe)}</td></tr>` +
        l.cuentas.map(c => `<tr class="detalle"><td>${esc(c.cuenta)} ${esc(C.nombreCuenta(mapa, c.cuenta))}</td><td class="num">${eur(c.importe)}</td></tr>`).join('');
    }).join('');
    const cuerpo = bloque('explotacion') + total('A) Resultado de explotación', r.explotacion) +
      bloque('financiero') + total('B) Resultado financiero', r.financiero) +
      total('C) Resultado antes de impuestos', r.antesImpuestos) +
      bloque('impuesto') + total('D) Resultado del ejercicio', r.resultado);
    csvActual = ['Perdidas y ganancias', filasCsv];
    vista.innerHTML = titulo('Pérdidas y ganancias', BOTONES_INFORME) +
      `<div class="tarjeta tabla"><table><tbody>${cuerpo}</tbody></table><p class="nota">Ingresos en positivo y gastos en negativo.</p></div>`;
  }

  // ---------- Plan de cuentas ----------
  function vistaPlan() {
    const cuentas = empresa().cuentas.slice().sort((a, b) => a.codigo.localeCompare(b.codigo));
    csvActual = ['Plan de cuentas', [['Cuenta', 'Nombre']].concat(cuentas.map(c => [c.codigo, c.nombre]))];
    vista.innerHTML = titulo('Plan de cuentas', '<button data-accion="csv">Exportar CSV</button>') + `
      ${puedeEditar() ? `<form id="form-cuenta" class="tarjeta barra">
        <label class="campo">Código (3 a 12 cifras)<input name="codigo" required pattern="\\d{3,12}" inputmode="numeric"></label>
        <label class="campo ancho">Nombre<input name="nombre" required></label>
        <button class="principal">Añadir o renombrar</button>
      </form>` : ''}
      <div class="barra"><label class="campo ancho">Buscar<input id="buscar" placeholder="Código o nombre"></label></div>
      <div class="tarjeta tabla"><table><thead><tr><th>Cuenta</th><th>Nombre</th><th></th></tr></thead>
      <tbody id="lista-cuentas">${cuentas.map(c => `<tr><td>${esc(c.codigo)}</td><td>${esc(c.nombre)}</td><td class="num">${puedeEditar() ? `<button class="enlace mal" data-accion="borrar-cuenta" data-id="${esc(c.codigo)}">Eliminar</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
  }

  // ---------- Documentos ----------
  const tamanoLegible = n => (n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(1).replace('.', ',') + ' MB');

  function vistaDocumentos() {
    const lista = empresa().documentos.filter(d => d.ejercicio === estado.ejercicio).slice().reverse();
    vista.innerHTML = titulo('Documentos') + `
      ${puedeEditar() ? `<form id="form-documentos" class="tarjeta barra">
        <label class="campo">Ficheros (Excel, PDF, Word…)<input type="file" name="ficheros" multiple required></label>
        <label class="campo ancho">Descripción (opcional)<input name="descripcion"></label>
        <button class="principal"${subiendo ? ' disabled' : ''}>Subir a Drive</button>
      </form>
      <p class="nota">Se guardan en la carpeta de la empresa en Google Drive y quedan anotados en el ejercicio ${estado.ejercicio}.</p>` : ''}
      ${lista.length ? `<div class="tarjeta tabla"><table><thead><tr><th>Fichero</th><th>Descripción</th><th>Subido</th><th class="num">Tamaño</th><th></th></tr></thead>
      <tbody>${lista.map(d => `<tr><td>${esc(d.nombre)}</td><td>${esc(d.descripcion)}</td><td>${d.fecha ? esc(fechaEs(d.fecha)) : ''}</td><td class="num">${tamanoLegible(d.tamano)}</td>
        <td class="num"><button class="enlace" data-accion="bajar-documento" data-id="${esc(d.driveId)}">Descargar</button>
        <a href="https://drive.google.com/file/d/${esc(d.driveId)}/view" target="_blank" rel="noopener noreferrer">Abrir en Drive</a>
        ${esAdmin() ? `<button class="enlace mal" data-accion="borrar-documento" data-id="${esc(d.driveId)}">Eliminar</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="tarjeta">No hay documentos en este ejercicio.</p>'}`;
  }

  async function subirDocumentos(ficheros, descripcion) {
    if (subiendo || !puedeEditar()) return;
    const anio = estado.ejercicio, carpeta = ref().carpeta;
    let hechos = 0;
    subiendo = true;
    if (estado.pestana === 'documentos') pintar();
    try {
      for (const f of ficheros) {
        avisar('Subiendo ' + (hechos + 1) + ' de ' + ficheros.length + ': ' + f.name);
        const driveId = await drive.subirDocumento(f, carpeta);
        // Los datos pueden haberse recargado mientras se subía.
        const e = empresaPorCarpeta(carpeta);
        if (!e) throw new Error('La empresa ya no existe; el fichero ha quedado en Drive.');
        e.documentos.push({ driveId, nombre: f.name, tipo: f.type, tamano: f.size, ejercicio: anio, fecha: hoy(), descripcion });
        hechos++;
        guardar();
      }
      avisar(hechos === 1 ? 'Documento guardado en Drive.' : hechos + ' documentos guardados en Drive.');
    } catch (e) {
      avisar('Subidos ' + hechos + ' de ' + ficheros.length + '. ' + e.message, true,
        e.codigo === 'sesion' ? '<button data-accion="reconectar">Volver a conectar</button>' : '');
    } finally {
      subiendo = false;
      if (estado.pestana === 'documentos') pintar();
    }
  }

  const errorDrive = e => avisar(e.message, true, e.codigo === 'sesion' ? '<button data-accion="reconectar">Volver a conectar</button>' : '');

  // ---------- Usuarios y roles ----------
  const NOMBRE_PERMISO = { owner: 'Administrador (propietario)', writer: 'Gestor', reader: 'Consulta', commenter: 'Consulta' };

  function vistaUsuarios() {
    const carpeta = ref().carpeta;
    vista.innerHTML = titulo('Usuarios') + `
      <form id="form-usuario" class="tarjeta barra">
        <label class="campo ancho">Correo de Google del usuario<input type="email" name="correo" required></label>
        <label class="campo">Rol<select name="rol"><option value="reader">Consulta (solo ver)</option><option value="writer">Gestor (ver y modificar)</option></select></label>
        <label class="campo">Empresas<select name="alcance"><option value="una">Solo ${esc(empresa().nombre)}</option><option value="todas">Todas las que administro</option></select></label>
        <button class="principal">Dar acceso</button>
      </form>
      <p class="nota">Google envía un correo al usuario. Mientras la aplicación esté en prueba, añádalo además en
        <a href="https://console.cloud.google.com/auth/audience" target="_blank" rel="noopener noreferrer">Google Cloud → Público → Usuarios de prueba</a> o no podrá entrar.</p>
      <div class="tarjeta tabla" id="usuarios">Cargando usuarios…</div>`;
    drive.permisos(carpeta).then(lista => {
      const caja = $('#usuarios');
      if (!caja || estado.pestana !== 'usuarios' || !ref() || ref().carpeta !== carpeta) return;
      caja.innerHTML = `<table><thead><tr><th>Usuario</th><th>Rol en ${esc(empresa().nombre)}</th><th></th></tr></thead><tbody>${lista.map(u => `
        <tr><td>${esc(u.emailAddress || u.displayName || 'Cualquiera con el enlace')}</td>
          <td>${u.type === 'user' && u.role !== 'owner' ? `<select data-permiso="${esc(u.id)}" aria-label="Rol"><option value="reader"${u.role !== 'writer' ? ' selected' : ''}>Consulta</option><option value="writer"${u.role === 'writer' ? ' selected' : ''}>Gestor</option></select>` : esc(NOMBRE_PERMISO[u.role] || u.role)}</td>
          <td class="num">${u.role !== 'owner' ? `<button class="enlace mal" data-accion="quitar-acceso" data-id="${esc(u.id)}">Quitar acceso</button>` : ''}</td></tr>`).join('')}</tbody></table>`;
    }).catch(error => {
      const caja = $('#usuarios');
      if (caja) caja.textContent = 'No se han podido leer los usuarios.';
      errorDrive(error);
    });
  }

  async function darAcceso(f) {
    const correo = f.elements.correo.value.trim(), rol = f.elements.rol.value;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) { avisar('Indique un correo válido.', true); return; }
    const destinos = f.elements.alcance.value === 'todas' ? datos.empresas.filter(e => refs.get(e.id).rol === 'admin') : [empresa()];
    if (!confirm('¿Dar acceso de ' + (rol === 'writer' ? 'Gestor' : 'Consulta') + ' a ' + correo + ' en: ' + destinos.map(e => e.nombre).join(', ') + '?')) return;
    const boton = f.querySelector('button');
    boton.disabled = true;
    let hechas = 0;
    try {
      for (const e of destinos) {
        await drive.darAcceso(refs.get(e.id).carpeta, correo, rol,
          'Le han dado acceso a una empresa en ContaGestión: ' + location.origin + location.pathname);
        hechas++;
      }
      pintar();
      avisar('Acceso concedido a ' + correo + '.');
    } catch (error) {
      boton.disabled = false;
      avisar('Acceso concedido en ' + hechas + ' de ' + destinos.length + ' empresas. ' + error.message, true);
    }
  }

  // ---------- Empresas y copias ----------
  function vistaAjustes() {
    const e = empresa();
    const anio = estado.ejercicio;
    let cierre = '';
    if (e && puedeEditar()) {
      cierre = `<div class="tarjeta"><h3 style="margin-top:0">Cierre del ejercicio ${anio}</h3>` + (cerrado(anio)
        ? `<p>El ejercicio está cerrado.</p><button data-accion="reabrir" class="peligro">Reabrir ejercicio ${anio}</button>`
        : `<p class="nota">Genera los asientos de regularización y cierre, y el de apertura de ${anio + 1}. Puede reabrirse.</p><button data-accion="cerrar" class="principal">Cerrar ejercicio ${anio}</button>`) + '</div>';
    }
    vista.innerHTML = `<h2>Empresas y copias</h2>
      ${datos.empresas.length ? '' : '<p>Para empezar, cree su primera empresa o restaure una copia de seguridad.</p>'}
      <form id="form-empresa" class="tarjeta barra">
        <label class="campo ancho">Nombre de la nueva empresa<input name="nombre" required></label>
        <label class="campo">NIF<input name="nif"></label>
        <button class="principal">Crear empresa</button>
      </form>
      ${datos.empresas.length ? `<div class="tarjeta tabla"><table><thead><tr><th>Empresa</th><th>NIF</th><th>Su rol</th><th class="num">Asientos</th><th></th></tr></thead><tbody>
        ${datos.empresas.map(x => {
          const r = refs.get(x.id);
          return `<tr><td>${esc(x.nombre)}</td><td>${esc(x.nif)}</td><td>${ROLES[r.rol]}${r.rol !== 'admin' && r.propietario ? ` <span class="nombre">(de ${esc(r.propietario)})</span>` : ''}</td><td class="num">${x.asientos.length}</td><td class="num">${r.rol === 'admin' ? `<button class="enlace mal" data-accion="borrar-empresa" data-id="${esc(x.id)}">Eliminar</button>` : ''}</td></tr>`;
        }).join('')}
      </tbody></table></div>` : ''}
      ${cierre}
      <div class="tarjeta"><h3 style="margin-top:0">Copia de seguridad</h3>
        <p class="nota">Cada empresa tiene su base de datos <code>${esc(window.CONFIG.fichero)}</code> en su carpeta de Google Drive. Conviene descargar una copia de vez en cuando.</p>
        <div class="barra">
          <button data-accion="copia"${datos.empresas.length ? '' : ' disabled'}>Descargar copia (JSON)</button>
          <button data-accion="copia-sqlite">Descargar SQLite</button>
          <label class="campo">Restaurar copia (sustituye las empresas incluidas en ella)<input type="file" id="restaurar" accept=".json,application/json"></label>
        </div>
      </div>`;
  }

  const VISTAS = { asiento: vistaAsiento, diario: vistaDiario, mayor: vistaMayor, sumas: vistaSumas, balance: vistaBalance, pyg: vistaPyg, plan: vistaPlan, documentos: vistaDocumentos, usuarios: vistaUsuarios, ajustes: vistaAjustes };

  // ---------- Acciones ----------
  const ACCIONES = {
    csv: () => exportarCsv(csvActual[0], csvActual[1]),
    imprimir: () => window.print(),
    'anadir-linea': () => { estado.borrador.lineas.push(lineaVacia()); vistaAsiento(); },
    'quitar-linea': (_, boton) => {
      const lineas = estado.borrador.lineas;
      lineas.splice(Number(boton.closest('tr').dataset.linea), 1);
      while (lineas.length < 2) lineas.push(lineaVacia());
      vistaAsiento();
    },
    cuadrar: () => {
      const lineas = estado.borrador.lineas;
      const ultima = lineas[lineas.length - 1];
      const dif = lineas.slice(0, -1).reduce((t, l) => t + (C.aCentimos(l.debe) || 0) - (C.aCentimos(l.haber) || 0), 0);
      ultima.debe = dif < 0 ? C.formato(-dif) : '';
      ultima.haber = dif > 0 ? C.formato(dif) : '';
      vistaAsiento();
    },
    descartar: () => {
      const editando = estado.borrador.id;
      estado.borrador = null;
      if (editando) ir('diario'); else pintar();
    },
    editar: id => {
      const a = empresa().asientos.find(x => x.id === id);
      estado.borrador = {
        id, fecha: a.fecha, concepto: a.concepto, documento: a.documento,
        lineas: a.lineas.map(l => ({ cuenta: l.cuenta, concepto: l.concepto, debe: eurONada(l.debe), haber: eurONada(l.haber) }))
      };
      ir('asiento');
    },
    borrar: id => {
      if (!confirm('¿Eliminar este asiento? No se puede deshacer.')) return;
      empresa().asientos = empresa().asientos.filter(a => a.id !== id);
      if (estado.borrador && estado.borrador.id === id) estado.borrador = null;
      guardar(); pintar();
    },
    'ver-mayor': cuenta => { estado.cuentaMayor = cuenta; ir('mayor'); },
    'borrar-cuenta': codigo => {
      const e = empresa();
      const resto = e.cuentas.filter(c => c.codigo !== codigo);
      const huerfano = e.asientos.some(a => a.lineas.some(l => !C.nombreCuenta(resto, l.cuenta)));
      if (huerfano) { avisar('La cuenta ' + codigo + ' tiene movimientos: no se puede eliminar.', true); return; }
      if (!confirm('¿Eliminar la cuenta ' + codigo + '?')) return;
      e.cuentas = resto;
      guardar(); pintar();
    },
    'borrar-empresa': id => {
      const e = datos.empresas.find(x => x.id === id), r = refs.get(id);
      if (r.rol !== 'admin') return;
      if (!confirm('¿Eliminar la empresa "' + e.nombre + '"? Su carpeta, con la base de datos y los documentos, irá a la papelera de Google Drive y dejarán de verla los demás usuarios.')) return;
      ocupado++;
      drive.papeleraEmpresa(r.carpeta).then(() => {
        const actual = empresaPorCarpeta(r.carpeta);
        if (!actual) return;
        datos.empresas = datos.empresas.filter(x => x !== actual);
        refs.delete(actual.id);
        if (estado.empresa === actual.id) { estado.empresa = datos.empresas[0] ? datos.empresas[0].id : null; estado.borrador = null; }
        pintar();
        avisar('Empresa enviada a la papelera.');
      }).catch(errorDrive).finally(() => ocupado--);
    },
    'quitar-acceso': idPermiso => {
      if (!confirm('¿Quitar el acceso de este usuario a ' + empresa().nombre + '?')) return;
      drive.quitarAcceso(ref().carpeta, idPermiso).then(() => { pintar(); avisar('Acceso retirado.'); }).catch(errorDrive);
    },
    cerrar: () => {
      const e = empresa(), anio = estado.ejercicio;
      if (e.asientos.some(a => C.ejercicioDe(a) === anio + 1 && a.tipo === 'apertura')) { avisar('Ya existe un asiento de apertura en ' + (anio + 1) + '.', true); return; }
      if (cerrado(anio + 1)) { avisar('El ejercicio ' + (anio + 1) + ' está cerrado: reábralo antes.', true); return; }
      const nuevos = C.asientosDeCierre(e.asientos, anio);
      if (!nuevos.length) { avisar('No hay saldos que cerrar en ' + anio + '.', true); return; }
      if (!confirm('¿Cerrar el ejercicio ' + anio + '?')) return;
      for (const a of nuevos) {
        const id = nuevoId('a', e.asientos);
        e.asientos.push(Object.assign({ id, orden: Number(id.slice(1)), documento: '' }, a));
      }
      if (!C.nombreCuenta(e.cuentas, '129')) e.cuentas.push({ codigo: '129', nombre: 'Resultado del ejercicio' });
      e.cerrados.push(anio);
      estado.borrador = null;
      guardar(); pintar(); avisar('Ejercicio ' + anio + ' cerrado.');
    },
    reabrir: () => {
      const e = empresa(), anio = estado.ejercicio;
      if (cerrado(anio + 1)) { avisar('Reabra primero el ejercicio ' + (anio + 1) + '.', true); return; }
      if (!confirm('¿Reabrir ' + anio + '? Se eliminan la regularización, el cierre y la apertura de ' + (anio + 1) + '.')) return;
      e.asientos = e.asientos.filter(a => !(
        (C.ejercicioDe(a) === anio && (a.tipo === 'regularizacion' || a.tipo === 'cierre')) ||
        (C.ejercicioDe(a) === anio + 1 && a.tipo === 'apertura')));
      e.cerrados = e.cerrados.filter(x => x !== anio);
      estado.borrador = null;
      guardar(); pintar();
    },
    'bajar-documento': driveId => {
      const d = empresa().documentos.find(x => x.driveId === driveId);
      drive.descargarDocumento(driveId, ref().carpeta).then(b => descargar(d.nombre, b, d.tipo)).catch(errorDrive);
    },
    'borrar-documento': driveId => {
      const e = empresa(), d = e.documentos.find(x => x.driveId === driveId);
      if (!confirm('¿Enviar "' + d.nombre + '" a la papelera de Google Drive?')) return;
      const quitar = () => {
        for (const x of datos.empresas) x.documentos = x.documentos.filter(y => y.driveId !== driveId);
        guardar(); pintar();
      };
      drive.aPapelera(driveId, ref().carpeta).then(quitar).catch(err => {
        if (!['noexiste', 'ajeno', 'permiso'].includes(err.codigo)) return errorDrive(err);
        quitar();
        if (err.codigo === 'permiso') avisar('Se ha quitado de la lista, pero el fichero es de otro usuario y sigue en Drive.', true);
      });
    },
    copia: () => descargar('ContaGestion copia ' + hoy() + '.json', JSON.stringify(datos, null, 1), 'application/json'),
    'copia-sqlite': () => descargar('ContaGestion copia ' + hoy() + '.sqlite', window.Db.escribir(sql, datos), 'application/vnd.sqlite3'),
    conectar: (_, boton) => {
      boton.disabled = true;
      return conectar().catch(e => { indicar(''); avisar(e.message, true); }).finally(() => (boton.disabled = false));
    },
    reconectar: () => pedirAcceso().then(sincronizar).catch(e => avisar(e.message, true, '<button data-accion="reconectar">Volver a conectar</button><button data-accion="copia">Descargar copia</button>')),
    reintentar: () => sincronizar(),
    recargar: () => {
      if (!confirm('Se perderán los cambios que no se han guardado. ¿Continuar?')) return;
      recargar().then(() => ($('#aviso').hidden = true)).catch(e => avisar(e.message, true, '<button data-accion="recargar">Reintentar</button><button data-accion="copia">Descargar copia</button>'));
    }
  };

  document.addEventListener('click', ev => {
    const boton = ev.target.closest('button');
    if (!boton) return;
    if (boton.dataset.pestana) ir(boton.dataset.pestana);
    else if (boton.dataset.accion) ACCIONES[boton.dataset.accion](boton.dataset.id, boton);
  });

  document.addEventListener('input', ev => {
    const t = ev.target;
    if (t.closest('#form-asiento')) {
      const tr = t.closest('[data-linea]');
      if (tr) estado.borrador.lineas[tr.dataset.linea][t.dataset.campo] = t.value;
      else estado.borrador[t.name] = t.value;
      refrescarAsiento();
    } else if (t.id === 'buscar') {
      const q = t.value.trim().toLowerCase();
      document.querySelectorAll('#lista-cuentas tr').forEach(tr => {
        tr.hidden = !(tr.cells[0].textContent + ' ' + tr.cells[1].textContent).toLowerCase().includes(q);
      });
    }
  });

  document.addEventListener('change', ev => {
    const t = ev.target;
    if (t.id === 'empresa') { estado.empresa = t.value; estado.borrador = null; ir(estado.pestana); }
    else if (t.id === 'ejercicio') { estado.ejercicio = Number(t.value); estado.borrador = null; ir(estado.pestana); }
    else if (t.id === 'cuenta-mayor') { estado.cuentaMayor = t.value; vistaMayor(); }
    else if (t.id === 'restaurar' && t.files[0]) restaurar(t.files[0]);
    else if (t.dataset.permiso) {
      drive.cambiarRol(ref().carpeta, t.dataset.permiso, t.value)
        .then(() => avisar('Rol cambiado.'))
        .catch(error => { pintar(); errorDrive(error); });
    }
  });

  // Sustituye las empresas incluidas en la copia (o las crea). Las demás no se tocan.
  async function restaurar(fichero) {
    ocupado++;
    try {
      const copia = C.leerCopia(JSON.parse(await fichero.text()));
      if (!confirm('Se sustituirán los datos de: ' + copia.empresas.map(e => e.nombre).join(', ') + '. ¿Continuar?')) return pintar();
      const omitidas = [];
      for (const nueva of copia.empresas) {
        const actual = datos.empresas.find(e => nombreCarpeta(e) === nombreCarpeta(nueva));
        if (!actual) { await crearEmpresa(nueva); continue; }
        if (refs.get(actual.id).rol === 'consulta') { omitidas.push(actual.nombre); continue; }
        // Los documentos subidos después de la copia siguen en la lista.
        const enCopia = new Set(nueva.documentos.map(d => d.driveId));
        const documentos = nueva.documentos.concat(actual.documentos.filter(d => !enCopia.has(d.driveId)));
        Object.assign(actual, nueva, { id: actual.id, documentos });
      }
      if (!empresa() && datos.empresas.length) estado.empresa = datos.empresas[0].id;
      estado.borrador = null;
      guardar(); pintar();
      avisar(omitidas.length ? 'Copia restaurada salvo (solo consulta): ' + omitidas.join(', ') : 'Copia restaurada.', omitidas.length > 0);
      // El fichero cargado también se conserva en Drive.
      drive.subirCopia(fichero).catch(errorDrive);
    } catch (e) {
      pintar();
      avisar(e instanceof SyntaxError ? 'El fichero no es una copia válida.' : e.message, true);
    } finally {
      ocupado--;
    }
  }

  async function nuevaEmpresa(f) {
    const nombre = f.elements.nombre.value.trim();
    if (!nombre) return;
    const e = { nombre, nif: f.elements.nif.value.trim().toUpperCase(), cuentas: window.PLAN_BASE.map(c => Object.assign({}, c)), asientos: [], cerrados: [], documentos: [] };
    const boton = f.querySelector('button');
    boton.disabled = true;
    ocupado++;
    try {
      await crearEmpresa(e);
      estado.empresa = e.id;
      estado.borrador = null;
      ir('asiento'); avisar('Empresa creada con el plan de cuentas base.');
    } catch (error) {
      boton.disabled = false;
      errorDrive(error);
    } finally {
      ocupado--;
    }
  }

  document.addEventListener('submit', ev => {
    ev.preventDefault();
    const f = ev.target;
    if (f.id === 'form-asiento') guardarAsiento();
    else if (f.id === 'form-documentos') {
      const ficheros = [...f.elements.ficheros.files];
      if (!ficheros.length) { avisar('Elija al menos un fichero.', true); return; }
      subirDocumentos(ficheros, f.elements.descripcion.value.trim());
    }
    else if (f.id === 'form-usuario') darAcceso(f);
    else if (f.id === 'form-empresa') nuevaEmpresa(f);
    else if (f.id === 'form-cuenta' && puedeEditar()) {
      const codigo = f.elements.codigo.value.trim(), nombre = f.elements.nombre.value.trim();
      if (!/^\d{3,12}$/.test(codigo) || !nombre) { avisar('Indique un código de 3 a 12 cifras y un nombre.', true); return; }
      const c = empresa().cuentas.find(x => x.codigo === codigo);
      if (c) c.nombre = nombre; else empresa().cuentas.push({ codigo, nombre });
      guardar(); pintar(); avisar('Cuenta guardada.');
    }
  });

  document.addEventListener('visibilitychange', comprobarCambios);
  window.addEventListener('beforeunload', ev => {
    if (pendiente || guardando || subiendo || ocupado) { ev.preventDefault(); ev.returnValue = ''; }
  });

  pintar();
})();
