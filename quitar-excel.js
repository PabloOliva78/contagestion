// Entrada de información · Quitar de una empresa todo lo cargado desde Excel (o CSV), dejando los PDF y lo apuntado a mano.
// Primero enseña lo que hay, antes de borrar descarga una copia y desde esa copia se puede deshacer. No borra ningún archivo guardado en Drive.
const esExcel = (nombre) => /\.(xlsx|xlsm|xlsb|xls|csv|txt)$/i.test(String(nombre ?? '').trim());
const esPdf = (nombre) => /\.pdf$/i.test(String(nombre ?? '').trim());

export const GRUPOS = [
  { k: 'iva', t: 'Libros de IVA (facturas emitidas y recibidas)', u: 'líneas' },
  { k: 'sii', t: 'Descargas del SII', u: 'líneas' },
  { k: 'ext', t: 'Extractos de cuentas cargados desde Excel', u: 'apuntes' },
  { k: 'nom', t: 'Nóminas (costes salariales)', u: 'meses', nota: 'incluye lo corregido a mano en esos meses' },
  { k: 'sys', t: 'Balances de sumas y saldos', u: 'balances' },
  { k: 'int', t: 'Intrastat', u: 'líneas' },
  { k: 'lis', t: 'Listados de clientes y proveedores', u: 'fichas' },
  { k: 'otr', t: 'Movimientos del modelo 592 y del A22', u: 'bloques' },
  { k: 'tpr', t: 'Transacciones de proveedores', u: 'líneas', nota: 'lleva sus marcas y observaciones: marque la casilla solo si quiere perderlas', no: true },
];
const ARCHIVOS = { 'arch-emitidas': 'iva', 'arch-recibidas': 'iva', 'arch-sii': 'sii', 'arch-extractos': 'ext', 'arch-nominas': 'nom', 'arch-sys': 'sys' };

export function grupoDe(tipo) {
  if (ARCHIVOS[tipo]) return ARCHIVOS[tipo];
  if (tipo === 'fact-E' || tipo === 'fact-R') return 'iva';
  if (/^sii-/.test(tipo) || tipo === 'siiquit') return 'sii';
  if (tipo === 'fact-cli' || tipo === 'fact-prov') return 'lis';
  if (tipo === 'm592-mov' || tipo === 'a22src') return 'otr';
  return { 'may-mov': 'ext', nominas: 'nom', sys: 'sys', intra: 'int', 'fact-tprov': 'tpr' }[tipo] ?? null;
}

// Qué hacer con un registro: null = no se toca; { quita, archivos, datos } con datos = null (se borra entero) o lo que queda.
export function quitarDe(r) {
  const d = r.datos ?? {}, filas = Array.isArray(d.filas) ? d.filas : [];
  const parte = (queda) => {
    const quita = filas.length - queda.length;
    return quita ? { quita, datos: queda.length ? { ...d, filas: queda } : null } : null;
  };
  if (ARCHIVOS[r.tipo]) return esPdf(d.nombre) ? null : { quita: 0, archivos: 1, datos: null };
  if (r.tipo === 'fact-E' || r.tipo === 'fact-R') return parte(filas.filter((l) => l.manual || l.src === 'a mano' || esPdf(l.src)));
  if (r.tipo === 'may-mov') return parte(filas.filter((l) => !esExcel(l.src))); // los de PDF y los que no dicen de qué archivo vienen se quedan
  if (r.tipo === 'fact-cli' || r.tipo === 'fact-prov') return parte(filas.filter((l) => l.manual));
  if (r.tipo === 'fact-tprov') return filas.length ? { quita: filas.length, datos: null } : null;
  if (/^sii-/.test(r.tipo) || r.tipo === 'siiquit') return { quita: /^sii-[ER]$/.test(r.tipo) ? filas.length : 0, datos: null };
  if (r.tipo === 'sys') return { quita: 1, datos: null };
  if (r.tipo === 'm592-mov' || r.tipo === 'a22src') return { quita: 1, datos: null };
  if (r.tipo === 'intra') return d.rows?.length ? { quita: d.rows.length, datos: { ...d, rows: [] } } : null;
  if (r.tipo === 'nominas') {
    let quita = 0; const queda = {};
    for (const [mes, v] of Object.entries(d)) {
      if (!/^\d\d$/.test(mes) || !v || typeof v !== 'object') { queda[mes] = v; continue; }
      const resto = Object.fromEntries(Object.entries(v).filter(([k]) => k.startsWith('c_'))); // la conciliación de la Seguridad Social se queda
      if (Object.keys(resto).length < Object.keys(v).length) quita++;
      if (Object.keys(resto).length) queda[mes] = resto;
    }
    return quita ? { quita, datos: Object.keys(queda).length ? queda : null } : null;
  }
  return null;
}
// conciliaciones que creó la carga de un balance y que nadie ha completado después
export const conciliacionDeBalance = (c) => c.fuente === 'Balance de sumas y saldos' && !Number(c.importe_oficial) && !c.justificada && !c.notas;

// ---------- deshacer: se une lo de la copia con lo que haya ahora, sin repetir ----------
const CLAVE = {
  'fact-E': (l) => [l.factura, l.nif, l.base, l.cuota, l.codigo].join('|'),
  'may-mov': (l) => [l.cuenta, l.fecha, l.asiento, l.debe, l.haber, l.desc].join('|'),
  'sii-E': (l) => [l.factura, l.nif, l.ej, l.per].join('|'),
};
CLAVE['fact-R'] = CLAVE['fact-E']; CLAVE['sii-R'] = CLAVE['sii-E'];
function unir(hay, copia, clave) {
  const quedan = new Map();
  hay.forEach((x) => { const k = clave(x); quedan.set(k, (quedan.get(k) || 0) + 1); });
  return hay.concat(copia.filter((x) => { const k = clave(x), n = quedan.get(k) || 0; if (n) quedan.set(k, n - 1); return !n; }));
}
// datos que deben quedar en un registro que sigue existiendo; null = no hay nada que añadirle
export function mezclar(tipo, actual, copia) {
  if (Array.isArray(copia?.filas)) {
    if (/^sii-cab-/.test(tipo)) return null;
    const filas = unir(actual?.filas ?? [], copia.filas, CLAVE[tipo] ?? ((x) => x.k ?? JSON.stringify(x)));
    return filas.length > (actual?.filas?.length ?? 0) ? { ...actual, filas } : null;
  }
  if (tipo === 'intra') {
    const rows = unir(actual?.rows ?? [], copia?.rows ?? [], (x) => JSON.stringify(x));
    return rows.length > (actual?.rows?.length ?? 0) ? { ...actual, rows } : null;
  }
  if (tipo === 'nominas') {
    const datos = { ...actual }; let cambia = false;
    for (const [mes, v] of Object.entries(copia ?? {})) {
      const m = v && typeof v === 'object' && !Array.isArray(v) ? { ...v, ...(datos[mes] ?? {}) } : datos[mes] ?? v;
      if (JSON.stringify(m) !== JSON.stringify(datos[mes])) { datos[mes] = m; cambia = true; }
    }
    return cambia ? datos : null;
  }
  return null;
}

const EN_LINEA = 'display:inline-flex;flex-direction:row;align-items:center;gap:.5rem;margin:0';
export function crearQuitarExcel({ db, S, esc, render, cargar, puede, empresa, olvidar }) {
  const E = { id: null, ocupado: false, msg: '', error: '', hecho: '', plan: null, marca: {}, confirma: '' };
  const reiniciar = () => Object.assign(E, { id: S.sel, msg: '', error: '', hecho: '', plan: null, marca: Object.fromEntries(GRUPOS.map((g) => [g.k, !g.no])), confirma: '' });
  const paso = (t) => { E.msg = t; render(); };
  const palabra = (e) => String(e?.siglas || e?.nombre || '').trim().toUpperCase();
  const comprobar = ({ data, error }) => { if (error) throw new Error(error.message); return data; };

  async function leer(empresaId) {
    const lista = comprobar(await db.from('registros').select('id,tipo,ejercicio').eq('empresa_id', empresaId)).filter((r) => grupoDe(r.tipo));
    const cambios = [];
    for (const [i, x] of lista.entries()) {
      paso(`Mirando lo que hay: ${i + 1} de ${lista.length}…`);
      const r = comprobar(await db.from('registros').select('id,empresa_id,tipo,ejercicio,datos').eq('id', x.id).maybeSingle());
      const q = r && quitarDe(r);
      if (q) cambios.push({ g: grupoDe(r.tipo), r: JSON.parse(JSON.stringify(r)), ...q });
    }
    const conc = comprobar(await db.from('conciliaciones').select('*').eq('empresa_id', empresaId)).filter(conciliacionDeBalance);
    return { cambios, conc };
  }

  async function mirar() {
    if (E.ocupado || !S.sel) return;
    reiniciar(); E.ocupado = true; render();
    try { E.plan = await leer(S.sel); } catch (err) { E.error = err.message; }
    E.ocupado = false; E.msg = ''; render();
  }

  async function descargar(e, cambios, conc) {
    const ahora = new Date(), sello = ahora.toISOString().slice(0, 16).replace(/[:T]/g, '-');
    const texto = JSON.stringify({ copia: 'quitar-excel', empresa: { id: e.id, nombre: e.nombre, cif: e.cif }, fecha: ahora.toISOString(), registros: cambios.map((c) => c.r), conciliaciones: conc });
    const zip = new window.JSZip(); zip.file('quitado.json', texto);
    const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
    const nombre = `copia-antes-de-quitar-${palabra(e).replace(/[^A-Z0-9]+/g, '-')}-${sello}.zip`;
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: nombre });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    return nombre;
  }

  async function quitar() {
    const e = empresa();
    if (E.ocupado || !E.plan || !puede() || !e || e.id !== E.id || E.confirma.trim().toUpperCase() !== palabra(e)) return;
    E.ocupado = true; E.error = ''; E.hecho = '';
    try {
      if (!window.JSZip) throw new Error('No se cargó la librería de compresión (JSZip). Recarga la página.');
      const plan = await leer(e.id); // se vuelve a leer: se quita lo que hay ahora
      const cambios = plan.cambios.filter((c) => E.marca[c.g]), conc = E.marca.sys ? plan.conc : [];
      if (!cambios.length && !conc.length) throw new Error('No hay nada marcado que quitar.');
      paso('Descargando la copia…');
      const copia = await descargar(e, cambios, conc);
      // primero los datos y al final la lista de archivos: si algo falla, al repetirlo se sigue viendo de dónde venían
      const orden = [...cambios].sort((a, b) => (a.archivos || 0) - (b.archivos || 0));
      for (const [i, c] of orden.entries()) {
        paso(`Quitando: ${i + 1} de ${orden.length}…`);
        const q = c.datos ? db.from('registros').update({ datos: c.datos }) : db.from('registros').delete();
        comprobar(await q.eq('id', c.r.id));
      }
      for (const c of conc) comprobar(await db.from('conciliaciones').delete().eq('id', c.id));
      E.plan = null; E.confirma = '';
      E.hecho = `Quitados los datos de Excel de ${e.nombre}. Se ha descargado «${copia}»: guárdela por si quiere deshacerlo.`;
    } catch (err) { E.error = `${err.message}${/nada marcado/.test(err.message) ? '' : ' Si se ha quedado a medias, la copia descargada permite recuperarlo.'}`; }
    paso('Actualizando la pantalla…');
    olvidar(e.id);
    await cargar();
    E.ocupado = false; E.msg = ''; render();
  }

  async function deshacer(fichero) {
    const e = empresa();
    if (E.ocupado || !puede() || !e) return;
    reiniciar(); E.ocupado = true;
    try {
      paso('Leyendo la copia…');
      const zip = await window.JSZip.loadAsync(fichero), f = zip.file('quitado.json');
      const C = f ? JSON.parse(await f.async('string')) : null;
      if (C?.copia !== 'quitar-excel') throw new Error('Ese archivo no es una copia de «Quitar los datos de Excel».');
      if (C.empresa.id !== e.id) throw new Error(`La copia es de ${C.empresa.nombre}: elija esa empresa y vuelva a intentarlo.`);
      if (!confirm(`¿Recuperar en ${e.nombre} lo quitado el ${new Date(C.fecha).toLocaleString('es-ES')}?`)) { E.ocupado = false; E.msg = ''; return void render(); }
      let n = 0;
      for (const [i, r] of C.registros.entries()) {
        paso(`Recuperando: ${i + 1} de ${C.registros.length}…`);
        const mismos = comprobar(await db.from('registros').select('id,ejercicio').eq('empresa_id', e.id).eq('tipo', r.tipo));
        // el mismo registro u otro que ocupa su sitio (un libro o las nóminas de un año se vuelven a crear al cargar de nuevo)
        const otro = mismos.find((x) => x.id === r.id) ?? (ARCHIVOS[r.tipo] ? null : mismos.find((x) => x.ejercicio === r.ejercicio));
        if (!otro) { comprobar(await db.from('registros').insert({ id: r.id, empresa_id: e.id, tipo: r.tipo, ejercicio: r.ejercicio, datos: r.datos })); n++; continue; }
        const ya = comprobar(await db.from('registros').select('datos').eq('id', otro.id).maybeSingle());
        const datos = mezclar(r.tipo, ya?.datos, r.datos);
        if (datos) { comprobar(await db.from('registros').update({ datos }).eq('id', otro.id)); n++; }
      }
      const hay = new Set(comprobar(await db.from('conciliaciones').select('id').eq('empresa_id', e.id)).map((c) => c.id));
      for (const c of C.conciliaciones ?? []) if (!hay.has(c.id)) { const { diferencia, ...fila } = c; comprobar(await db.from('conciliaciones').insert(fila)); n++; }
      E.hecho = `Recuperado: ${n} bloques de datos de ${e.nombre}.`;
    } catch (err) { E.error = err.message; }
    olvidar(e.id);
    await cargar();
    E.ocupado = false; E.msg = ''; render();
  }

  function tabla() {
    const { cambios, conc } = E.plan, e = empresa();
    const filas = GRUPOS.map((g) => {
      const C = cambios.filter((c) => c.g === g.k), n = C.reduce((a, c) => a + c.quita, 0), a = C.reduce((s, c) => s + (c.archivos || 0), 0), k = g.k === 'sys' ? conc.length : 0;
      if (!C.length && !k) return '';
      return `<tr><td style="text-align:left"><label style="${EN_LINEA}"><input type="checkbox" style="width:auto;margin:0" data-qx="marca" value="${g.k}"${E.marca[g.k] ? ' checked' : ''}${E.ocupado ? ' disabled' : ''}> <span>${g.t}</span></label>${g.nota ? ` <span class="hint">(${g.nota})</span>` : ''}</td><td class="num">${n ? `${n.toLocaleString('es-ES')} ${g.u}` : ''}${k ? ` · ${k} saldos en conciliaciones` : ''}</td><td class="num">${a ? `${a} archivos` : ''}</td></tr>`;
    }).join('');
    if (!filas) return '<p class="d-ok">✓ Esta empresa no tiene nada cargado desde Excel.</p>';
    return `<div class="wrap"><table class="tabla" style="width:auto"><thead><tr><th>Qué se quita</th><th>Datos</th><th>De la lista de archivos</th></tr></thead><tbody>${filas}</tbody></table></div>
      <p style="margin:.6rem 0"><label style="${EN_LINEA}"><span>Para confirmar, escriba <b>${esc(palabra(e))}</b>:</span> <input style="width:auto" data-qx="confirma" value="${esc(E.confirma)}" autocomplete="off" autocapitalize="characters" size="${Math.max(12, palabra(e).length + 2)}"${E.ocupado ? ' disabled' : ''}></label>
      <button class="small danger" data-qx-act="quitar"${E.ocupado || E.confirma.trim().toUpperCase() !== palabra(e) ? ' disabled' : ''}>Quitar los datos marcados de ${esc(palabra(e))}</button></p>`;
  }
  function panel() {
    const e = empresa();
    if (!puede() || !e) return '';
    if (E.id !== S.sel && !E.ocupado) reiniciar();
    const abierto = E.plan || E.msg || E.error || E.hecho;
    return `<section class="dsec no-print"><details${abierto ? ' open' : ''}><summary><b>Quitar los datos de Excel de ${esc(e.nombre)}</b> (se quedan los PDF)</summary>
      <p class="hint">Borra de esta empresa, de todos los ejercicios, lo que se cargó desde Excel o CSV. Se conservan los PDF y lo que se sacó de ellos (impuestos presentados, extractos en PDF, DUA, notificaciones…), lo apuntado a mano y los archivos guardados en Drive. Antes de borrar se descarga una copia para poder deshacerlo.</p>
      <p><button class="small" data-qx-act="mirar"${E.ocupado ? ' disabled' : ''}>Ver qué hay</button></p>
      ${E.msg ? `<p class="dash-s">⏳ ${esc(E.msg)} No cierre ni cambie de empresa.</p>` : ''}${E.error ? `<p class="d-ko">✖ ${esc(E.error)}</p>` : ''}${E.hecho ? `<p class="d-ok">✓ ${esc(E.hecho)}</p>` : ''}
      ${E.plan ? tabla() : ''}
      <p class="hint">Deshacer: elija la copia descargada (antes de volver a cargar los Excel). <input type="file" style="width:auto" accept=".zip" data-qx="copia"${E.ocupado ? ' disabled' : ''}></p></details></section>`;
  }
  document.addEventListener('change', (ev) => {
    const t = ev.target;
    if (t.dataset?.qx === 'marca') E.marca[t.value] = t.checked;
    else if (t.dataset?.qx === 'copia' && t.files[0]) deshacer(t.files[0]);
  });
  document.addEventListener('input', (ev) => { // sin redibujar: se perdería lo que se está escribiendo
    if (ev.target.dataset?.qx !== 'confirma') return;
    E.confirma = ev.target.value;
    const b = document.querySelector('[data-qx-act="quitar"]');
    if (b) b.disabled = E.confirma.trim().toUpperCase() !== palabra(empresa());
  });
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest?.('[data-qx-act]'); if (!b) return;
    if (b.dataset.qxAct === 'mirar') mirar(); else quitar();
  });
  return { panel };
}
