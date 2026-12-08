// Ejecutar tareas ahora (bloque 11 · Administración): una tarjeta por tarea de D365 (libros de IVA, cuentas contables, Intrastat) con su nombre y un botón.
// Al pulsarlo, el servicio local del PC (servidor-d365.js, /lanzar) abre D365, descarga lo de la empresa elegida arriba y lo deja en la carpeta de descargas de siempre
// (LIBROS IVA D365), de donde «Recoger ahora» lo carga en la app. Mismo aspecto que el Panel de programa-contabilidad. Pestaña nueva, solo administradores.
export function crearLanzar({ S, esc, render }) {
  const LOCAL = 'http://127.0.0.1:47831';
  const p2 = (n) => String(n).padStart(2, '0'), iso = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  const hoy = new Date(), mesAct = `${hoy.getFullYear()}-${p2(hoy.getMonth() + 1)}`, ant = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1), mesAnt = `${ant.getFullYear()}-${p2(ant.getMonth() + 1)}`;
  const lunes = new Date(hoy); lunes.setDate(hoy.getDate() - ((hoy.getDay() + 6) % 7) - 7); const domingo = new Date(lunes); domingo.setDate(lunes.getDate() + 6); // la semana terminada, como la tarea semanal
  const CIF_INTRASTAT = new Set(['A18341404', 'B18361329', 'B91428995']); // HER, ESP, HIS
  const TAREAS = [
    { id: 'libros', nombre: 'Libros de IVA', desc: 'Repercutido y soportado del mes, desde D365 (crea el libro, lo descarga y lo borra; no toca los meses ya liquidados).', campos: ['mes'], mes: mesAct },
    { id: 'cuentas', nombre: 'Cuentas contables', desc: 'Mayor de las cuentas 465, 470, 472, 475, 476, 477, 631, 640 y 642 en PDF, entre dos fechas.', campos: ['desde', 'hasta'], desde: iso(lunes), hasta: iso(domingo) },
    { id: 'sumas', nombre: 'Sumas y saldos', desc: 'Saldo de comprobación de D365 desde el 1 de enero hasta el último día del mes elegido; se incorpora al balance de sumas y saldos del ejercicio.', campos: ['mes'], mes: mesAnt },
    { id: 'pendientes', nombre: 'Transacciones pendientes de liquidar · proveedores', desc: 'Informe de transacciones de proveedor abiertas de D365, con vencimiento hasta el último día del mes elegido, exportado a Excel. Deja el ORIGINAL (con fecha y hora, la tarea nunca lo sobrescribe) en «pendientes\original» y una copia para ir modificando en «pendientes\trabajo». Todavía no se carga en la app.', campos: ['mes'], mes: mesAnt, sinCarga: true },
    { id: 'sii', nombre: 'SII · libros registro', desc: 'Facturas emitidas y recibidas del periodo, de la Sede de la AEAT con el certificado de la empresa (solo consulta).', campos: ['mes'], mes: mesAnt },
    { id: 'intrastat', nombre: 'Intrastat', desc: 'Intrastat del mes, solo HER, ESP e HIS.', campos: ['mes'], mes: mesAnt, solo: (e) => CIF_INTRASTAT.has(String(e.cif).toUpperCase()) },
  ];
  const E = { vals: {}, jobs: {}, error: '', timer: null, cargando: false, cargado: {}, aviso: {} };
  const val = (t, c) => E.vals[`${t.id}|${c}`] ?? t[c];
  const eleg = () => S.empresas.find((x) => x.id === S.sel);

  async function pedir(ruta) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), 15000);
    try { const r = await fetch(`${LOCAL}${ruta}`, { signal: c.signal }); const o = await r.json().catch(() => ({})); if (!r.ok) throw new Error(o.error || `El servicio contestó ${r.status}`); return o; }
    catch (e) { throw new Error(e.name === 'AbortError' ? 'El servicio del PC no contestó a tiempo.' : e.message === 'Failed to fetch' ? 'No se pudo hablar con el servicio local del PC (127.0.0.1). Solo funciona desde el PC del trabajo.' : e.message); }
    finally { clearTimeout(t); }
  }
  async function lanzar(id) {
    const e = eleg(), t = TAREAS.find((x) => x.id === id); if (!e || !t) return;
    const k = `${e.id}|${id}`, q = new URLSearchParams({ tarea: id, cif: e.cif });
    t.campos.forEach((c) => q.set(c, val(t, c)));
    E.jobs[k] = { estado: 'cola', salida: [], ficheros: [] }; E.error = ''; render();
    try { const o = await pedir(`/lanzar?${q}`); E.jobs[k].id = o.id; vigilar(); }
    catch (err) { E.jobs[k] = { estado: 'error', motivo: err.message, salida: [], ficheros: [] }; render(); }
  }
  function vigilar() {
    clearTimeout(E.timer);
    const vivos = Object.entries(E.jobs).filter(([, j]) => j.id && (j.estado === 'cola' || j.estado === 'en marcha'));
    if (!vivos.length) return;
    E.timer = setTimeout(async () => {
      let cambio = false;
      for (const [k, j] of vivos) {
        try { const o = await pedir(`/trabajo?id=${j.id}`); if (o && (o.estado !== j.estado || o.salida.length !== j.salida.length)) { E.jobs[k] = o; cambio = true; } }
        catch (err) { E.jobs[k] = { ...j, estado: 'error', motivo: err.message }; cambio = true; }
      }
      if (cambio) render();
      vigilar();
    }, 4000);
  }

  const fh = (ms) => new Date(ms).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  const fich = (j) => esc(j.ficheros.map((n) => String(n).split(/[\\/]/).pop()).join('|')); // nombres de lo descargado por esa ejecución
  function tarjeta(e, t) {
    const j = E.jobs[`${e.id}|${t.id}`], vivo = j && (j.estado === 'cola' || j.estado === 'en marcha');
    const campos = t.campos.map((c) => `<label class="dash-s">${{ mes: 'Mes', desde: 'Desde', hasta: 'Hasta' }[c]} <input ${c === 'mes' ? 'type="month"' : 'type="date"'} data-lz="${t.id}|${c}" value="${esc(val(t, c))}"${vivo ? ' disabled' : ''}></label>`).join('');
    let estado = '<div class="dash-s">&nbsp;</div>', cls = '';
    if (j?.estado === 'cola') { estado = '<div class="dash-s">⏳ En cola…</div>'; cls = ' dash-amarillo'; }
    else if (j?.estado === 'en marcha') { estado = `<div class="dash-s">⏳ En marcha desde las ${fh(j.inicio)}…</div><div class="dash-s">${esc((j.salida.at(-1) ?? '').replace(/^\S+ \[\w+\] /, '').slice(0, 90))}</div>`; cls = ' dash-amarillo'; }
    else if (j?.estado === 'hecho') { estado = `<div class="dash-s"><span class="d-ok">✓ Hecho a las ${fh(j.fin)}</span></div><div class="dash-s">${j.ficheros.length ? `${j.ficheros.length} archivo(s) en ${esc(j.carpeta)}` : 'Sin archivos nuevos (no había datos o ya estaba liquidado)'}</div>${j.ficheros.map((n) => `<div class="dash-s" style="font-size:.7rem">${esc(n)}</div>`).join('')}${j.ficheros.length && !t.sinCarga ? (E.cargado[`${e.id}|${t.id}|${j.id}`] ? '<button class="small" data-act="m-d365recogerEmp" data-emp="' + e.id + '" data-fich="' + fich(j) + '" style="color:#1a7f37;font-weight:700;border-color:#1a7f37">✓ Cargado en la app</button>' : `<button class="small" data-act="m-d365recogerEmp" data-emp="${e.id}" data-fich="${fich(j)}" data-lz-carga="${e.id}|${t.id}|${j.id}">${E.cargando ? 'Cargando…' : 'Cargar en la app (Recoger ahora)'}</button>`) + (E.aviso[`${e.id}|${t.id}|${j.id}`] ? `<div class="dash-s"><span class="${E.cargado[`${e.id}|${t.id}|${j.id}`] ? 'd-ok' : 'd-ko'}">${esc(E.aviso[`${e.id}|${t.id}|${j.id}`].msg)}</span></div>` : '') : ''}`; cls = ' dash-verde'; }
    else if (j?.estado === 'error') { estado = `<div class="dash-s"><span class="d-ko">✖ ${esc(j.motivo || 'No se pudo hacer')}</span></div>${(j.salida ?? []).slice(-3).map((l) => `<div class="dash-s" style="font-size:.7rem">${esc(l.slice(0, 140))}</div>`).join('')}`; cls = ' dash-rojo'; }
    return `<div class="dash-c${cls}" style="cursor:default"><div class="dash-t">${esc(t.nombre)}</div><div class="dash-s" style="white-space:normal">${esc(t.desc)}</div>${campos}${estado}
      <p style="margin:.4rem 0 0"><button class="small" data-lanzar="${t.id}"${vivo ? ' disabled' : ''}>${vivo ? 'En marcha…' : '▶ Ejecutar ahora'}</button></p></div>`;
  }

  function vista() {
    const e = eleg();
    if (!e) return '<div class="aviso"><p>Elija arriba una empresa: las tareas se lanzan de una en una, para la empresa elegida.</p></div>';
    const ts = TAREAS.filter((t) => !t.solo || t.solo(e));
    return `<div class="inicio"><section class="dsec"><h3>Tareas de D365 · ${esc(e.nombre)}</h3><div class="dash-g">${ts.map((t) => tarjeta(e, t)).join('')}</div></section>
      <p class="hint">Cada botón abre D365 en el PC del trabajo, hace la tarea de esta empresa y deja los archivos en <b>G:\\Mi unidad\\LIBROS IVA D365</b> (las cuentas, en su subcarpeta <b>cuentas</b>; los pendientes de proveedores, en <b>pendientes</b>). Si hay otra descarga en marcha, espera su turno. Para cargarlos en la app, pulse «Recoger ahora». Solo funciona desde el PC donde corre el servicio «Servidor D365 local».</p></div>`;
  }

  document.addEventListener('click', (ev) => { const b = ev.target.closest?.('[data-lanzar]'); if (b && !b.disabled) lanzar(b.dataset.lanzar); });
  // al pulsar «Cargar en la app» se anota qué tarjeta es; cuando «Recoger ahora» termina bien (sin falta de permiso), el botón queda en verde y negrita
  let pulsado = '';
  document.addEventListener('click', (ev) => { const b = ev.target.closest?.('[data-lz-carga]'); if (b) { pulsado = b.dataset.lzCarga; E.cargando = true; } }, true);
  document.addEventListener('d365-recogido', (ev) => { if (!pulsado) return; E.cargando = false; const msg = ev.detail?.msg ?? ''; if (!/^(Sin permiso|Elige primero)/.test(msg)) E.cargado[pulsado] = true; E.aviso[pulsado] = { msg: msg || 'Hecho' }; pulsado = ''; render(); });
  document.addEventListener('change', (ev) => { const i = ev.target.closest?.('[data-lz]'); if (i) E.vals[i.dataset.lz] = i.value; });
  return { tabs: { lanzar: ['Ejecutar tareas', 'Lanza ahora una tarea de D365 de la empresa elegida', vista, true] } };
}

