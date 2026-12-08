import { ponerCandado } from './candado.js?v=674';
import { crearVistaModulos } from './vista-modulos.js?v=665';
import { activarModelosAeat } from './modelos-aeat.js?v=670';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js?v=600';
import { sinFrecuencias } from './tipos.js?v=618';
import { crearModulos } from './modulos.js?v=676';

const limpiarCache = () => window.cliente?.olvidar(); // borra la copia local de las bases
// Restos de las cachés de la versión anterior
try { ['cg-cache-libros', 'cg-cache-registros'].forEach((n) => indexedDB.deleteDatabase(n)); } catch { /* sin almacenamiento */ }
import { activarRedimension, activarCajas, activarAlineacion, activarImprimir } from './tablas.js?v=14';
import { crearHistorial } from './historial.js?v=609';
import { crearCopia } from './copia.js?v=611';
import { crearTareas } from './tareas.js?v=662';
import { crearLanzar } from './lanzar.js?v=673';
import { crearExplicaciones } from './explicaciones.js?v=2';
import { crearReglas } from './reglas.js?v=1';
import { activarSubrayadoManual } from './subrayadoman.js?v=5';
import { activarExportar, activarAvisoSesion } from './herramientas.js?v=6';

// La sesión vive solo en la pestaña (sessionStorage): al abrir una nueva sesión del navegador vuelve a pedir usuario y contraseña
const db = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { storage: window.sessionStorage, persistSession: true, autoRefreshToken: true } });
// «Liquidación de IVA hecha»: los meses marcados quedan bloqueados (candado.js)
let avisoCandado = null;
ponerCandado(db, (emp) => new Set(S.registros.find((r) => r.tipo === 'liqiva' && r.empresa_id === emp)?.datos?.meses ?? []),
  (texto) => { clearTimeout(avisoCandado); avisoCandado = setTimeout(() => { render(); alert(texto); }, 400); });
// ...y se cierra tras 30 minutos sin tocar nada (o cuando el usuario la cierra)
const INACTIVIDAD_MS = 30 * 60 * 1000;
let ultimaActividad = Date.now();
['click', 'keydown', 'mousemove', 'scroll', 'touchstart'].forEach((ev) => window.addEventListener?.(ev, () => { ultimaActividad = Date.now(); }, { passive: true }));
setInterval?.(async () => {
  if (Date.now() - ultimaActividad < INACTIVIDAD_MS) return;
  ultimaActividad = Date.now();
  const { data } = await db.auth.getSession();
  if (data?.session) await db.auth.signOut();
}, 30000)?.unref?.();
const root = document.getElementById('app');
activarModelosAeat(root);

const AREAS = { fiscal: 'Fiscal', contable: 'Contable', laboral: 'Laboral', mercantil: 'Registro Mercantil' };
const ESTADOS = { pendiente: 'Pendiente', en_curso: 'En curso', presentado: 'Presentado' };
const ROLES = { admin: 'Administrador', gestor: 'Gestor', consulta: 'Consulta' };

const S = {
  perfil: null, empresas: [], obligaciones: [], conciliaciones: [], registros: [], usuarios: [], asign: [],
  tab: 'ini', filtro: { area: '', estado: '' },
  ejercicio: new Date().getFullYear(), periodo: '', // periodo '' = todo el ejercicio
  sel: '', menu: false, grp: -1, cargando: false, // empresa elegida ('' = todas) y grupo de pestañas abierto
};
let uidActual = null;
S.zooms = (() => { try { return JSON.parse(localStorage.getItem('zoom-pestanas') || '{}') || {}; } catch { return {}; } })(); // tamaño de cada pestaña y de sus tablas
// «Ajustar a pantalla» por pestaña: 'ancho' (que quepa en ancho) o 'pantalla' (en ancho y alto, sin barras); se recalcula al abrir la pestaña, al cargar datos y al cambiar el tamaño de la ventana
S.ajustes = (() => { try { return JSON.parse(localStorage.getItem('zoom-ajuste') || '{}') || {}; } catch { return {}; } })();
S.zAuto = {}; // último zoom calculado para cada pestaña con ajuste (para que no parpadee al redibujar)
const zoomDe = () => (S.ajustes[S.tab] && S.zAuto[S.tab] ? S.zAuto[S.tab] : Math.min(2, Math.max(0.5, Number(S.zooms[S.tab]) || 1)));
// ancho y tamaño del texto de los formularios de los modelos (111, 115, 303, 349, 583…), de cada pestaña
S.formas = (() => { try { return JSON.parse(localStorage.getItem('forma-modelos') || '{}') || {}; } catch { return {}; } })();
const formaDe = () => {
  const f = S.formas[S.tab] ?? {}, c = (k) => (Number(f[k]) > 0 ? Math.round(Number(f[k])) : undefined); // c1, c2, c3: ancho de las columnas de casillas (arrastrando el borde con el ratón)
  return { w: Math.min(2600, Math.max(500, Number(f.w) || 1200)), t: Math.min(2, Math.max(0.6, Number(f.t) || 1)), c1: c('c1'), c2: c('c2'), c3: c('c3') };
};
const formaVars = () => { const f = formaDe(); return `--f-w:${f.w}px;--f-t:${f.t}${[1, 2, 3].map((n) => (f[`c${n}`] ? `;--fc${n}:${f[`c${n}`]}px` : '')).join('')}`; };
activarRedimension(root, () => S.tab);
activarExportar(); activarAvisoSesion(INACTIVIDAD_MS); // herramientas del armazón: exportar la pestaña abierta y aviso de sesión a punto de caducar
activarAlineacion(root); activarImprimir(root); activarCajas(root, () => S.tab); // ancho de los cuadros blancos de cada apartado, arrastrando su borde derecho // columnas de todas las tablas redimensionables con el ratón

const esc = (s) => String(s ?? '').replace(/[&<>"']/g,
  (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const puedeEditar = () => ['admin', 'gestor'].includes(S.perfil?.rol);
const esAdmin = () => S.perfil?.rol === 'admin';
const hoy = () => new Date().toISOString().slice(0, 10);
const fmt = (d) => (d ? d.split('-').reverse().join('/') : '');
const empNombre = (id) => S.empresas.find((e) => e.id === id)?.nombre ?? '—';
// Logos en logos/<CIF>.jpg; si no existe el archivo, la imagen se oculta.
const logoHtml = (e, cls = 'logo') => (e?.datos?.logo
  ? `<img class="${cls}" src="${esc(e.datos.logo)}" alt="">` : e?.cif
    ? `<img class="${cls}" src="logos/${esc(e.cif)}.jpg?v=6" alt="" onerror="this.style.visibility='hidden'">` : `<span class="${cls}"></span>`);

// Orden y nombre con que se muestran las empresas en el desplegable (se reconocen por el nombre guardado)
const ORDEN_EMP = [['HEROGRA FERTILIZANTES S.A.', /herogra\s+fertiliz/i], ['HEROGRA ESPECIALES', /herogra\s+especiales/i], ['HISPALENSE DE LIQUIDOS S.L', /hispalense/i],
  ['MAXLOGTRANS S.L.', /maxlogtrans/i], ['LYS DEL SUR S.L.', /lys\s*del\s*sur|lysur/i], ['GESUFER S.L.', /gesufer|gesti[oó]n unificada/i], ['FERTINOVA S.L.', /fertinova/i],
  ['PRODUFER S.L.', /produfer/i], ['FERTICRONOS S.L.', /ferticronos/i], ['TECNOPLUS SOLUBLES S.L.', /tecnoplus/i], ['BISAR AGROINNOVATION S.L.', /bisar/i],
  ['MOTRILEÑA DE LIQUIDOS S.L.', /motrile/i], ['FARM CHEMICALS FGA S.L.', /farm\s*chemicals/i], ['PASEO DE CENES S.L.', /paseo|cenes/i]];
// si el nombre guardado no encaja con el patrón, se reconoce por la sigla (mismo orden que ORDEN_EMP)
const ORDEN_SIG = ['HER', 'ESP', 'HIS', 'MAX', 'LYS', 'GRU', 'FER', 'PDF', 'FTC', 'TCP', 'BSR', 'MOT', 'FCH', 'PAS'];
const idxEmp = (e) => { const i = ORDEN_EMP.findIndex(([, re]) => re.test(e?.nombre ?? '')); return i >= 0 ? i : ORDEN_SIG.indexOf(String(e?.siglas ?? '').toUpperCase()); };
const etiquetaEmp = (e) => { const i = idxEmp(e); return i < 0 ? e.nombre : `${i + 1}.- ${ORDEN_EMP[i][0]}`; };
const nombreEmp = (e) => { const i = idxEmp(e); return i < 0 ? (e?.nombre ?? '') : ORDEN_EMP[i][0]; }; // nombre de la empresa tal como se ve en la aplicación (sin el número)

function empresaSelector() {
  const e = S.empresas.find((x) => x.id === S.sel);
  const lista = [...S.empresas].sort((a, b) => (idxEmp(a) < 0 ? 99 : idxEmp(a)) - (idxEmp(b) < 0 ? 99 : idxEmp(b)));
  const item = (x) => `<button class="sel-op${x?.id === S.sel || (!x && !S.sel) ? ' on' : ''}" data-sel="${x ? x.id : ''}"><span><b>${esc(x ? etiquetaEmp(x) : 'Todas las empresas')}</b></span></button>`;
  return `<div class="sel"><button class="sel-btn" data-act="menu"><span>${esc(e ? etiquetaEmp(e) : 'Todas las empresas')}</span> ▾</button>
    ${S.menu ? `<div class="sel-menu">${item(null)}${lista.map(item).join('')}</div>` : ''}</div>`;
}

const opts = (obj, sel) => Object.entries(obj)
  .map(([k, v]) => `<option value="${k}"${k === sel ? ' selected' : ''}>${esc(v)}</option>`).join('');

// ---------- Datos ----------
// Los registros se piden por tandas ordenadas por id; las facturas (libros de IVA y SII) pesan mucho y se piden aparte, solo al abrir su pestaña
async function pedirRegistros() {
  const out = [];
  for (let d = 0; ; d += 1000) {
    const { data, error } = await db.from('registros').select('id,empresa_id,tipo,ejercicio,datos').not('tipo', 'in', '(fact-E,fact-R,fact-prov,fact-cli,fact-tprov,sii-E,sii-R,may-mov,m592-mov,a22src,intra)')
      .not('tipo', 'like', 'sii-raw-%').order('id').range(d, d + 999);
    if (error || !data) { if (error) console.warn('registros:', error.message); break; }
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}

async function cargar() {
  const [e, o, c, r] = await Promise.all([
    db.from('empresas').select('*').order('nombre'),
    db.from('obligaciones').select('*').order('vencimiento', { nullsFirst: false }),
    db.from('conciliaciones').select('*'),
    // las facturas (libros de IVA y SII) pesan mucho: se piden aparte, solo al abrir su pestaña
    pedirRegistros(),
  ]);
  S.empresas = e.data ?? [];
  S.obligaciones = o.data ?? [];
  S.conciliaciones = c.data ?? [];
  S.registros = r;
  if (!S.empresas.some((x) => x.id === S.sel)) S.sel = '';
  if (esAdmin()) {
    const [u, a] = await Promise.all([
      db.from('profiles').select('*').order('created_at'),
      db.from('empresa_usuarios').select('*'),
    ]);
    S.usuarios = u.data ?? [];
    S.asign = a.data ?? [];
  }
}

async function run(promesa) {
  const { error } = await promesa;
  if (error) { alert(error.message); return false; }
  await cargar();
  render();
  return true;
}

// Cambios llegados de otra sesión (la capa de datos ya los ha combinado): se vuelven a leer y se redibuja
let tCambios = 0;
window.addEventListener('nube-cambios', () => { clearTimeout(tCambios); tCambios = setTimeout(async () => { if (!S.perfil?.activo || S.cargando) return; await cargar(); render(); }, 1500); });

// ---------- Arranque / sesión ----------
async function boot() {
  const { data: { session } } = await db.auth.getSession();
  uidActual = session?.user?.id ?? null;
  if (!session) { S.perfil = null; return renderLogin(); }
  const { data: perfil, error } = await db.from('profiles').select('*').eq('id', uidActual).maybeSingle();
  if (error || !perfil) return renderLogin('No se pudo cargar el perfil.');
  S.perfil = perfil;
  if (!perfil.activo) return renderPendiente();
  S.cargando = true; render(); // se enseña ya la pantalla y los datos llegan después
  await cargar();
  if (!S.sel) S.sel = S.empresas.find((e) => /herogra\s+fertiliz/i.test(e.nombre ?? ''))?.id ?? ''; // al arrancar, siempre Herogra Fertilizantes
  S.cargando = false; render();
}

db.auth.onAuthStateChange((ev, session) => {
  const uid = session?.user?.id ?? null;
  if (ev === 'SIGNED_IN' && uid) { try { const u = localStorage.getItem('cg-cache-uid'); if (u && u !== uid) limpiarCache(); localStorage.setItem('cg-cache-uid', uid); } catch { /* sin almacenamiento */ } } // otro usuario: se borra lo guardado del anterior
  if (ev === 'SIGNED_OUT' || (ev === 'SIGNED_IN' && uid !== uidActual)) { M.limpiarAvisoD365?.(true); setTimeout(boot, 0); } // sesión nueva: sin avisos de la anterior
});

// ---------- Pantallas ----------
// Se entra con la cuenta de Google: los datos se leen de su Drive y de lo que otros hayan compartido.
function renderLogin(msg = '') {
  root.innerHTML = `<main class="login"><div class="card">
    <img class="login-logo" src="logos/po-asesoria.svg?v=1" alt="Asesoría PO">
    <h1>Gestión fiscal, contable y laboral</h1>
    <p class="hint">Los datos se guardan en la carpeta «BASE DATOS SQLITE» de Google Drive. Google pedirá permiso para ver y modificar sus ficheros: es necesario para abrir las empresas compartidas.</p>
    <p class="err" id="msg">${esc(msg)}</p>
    <button class="primary" id="entrar">Iniciar sesión con Google</button>
  </div></main>`;
  const b = root.querySelector('#entrar'), m = root.querySelector('#msg');
  b.onclick = async () => {
    b.disabled = true; m.textContent = ''; b.textContent = 'Abriendo los datos de Drive…';
    const { error } = await db.auth.signInWithGoogle();
    if (error) { m.textContent = error.message; b.disabled = false; b.textContent = 'Iniciar sesión con Google'; }
  };
}
function renderPendiente() {
  root.innerHTML = `<main class="login"><div class="card"><h1>Cuenta pendiente de activación</h1>
    <p>Su cuenta (${esc(S.perfil.email)}) existe, pero un administrador debe activarla y asignarle empresas.</p>
    <button id="out">Salir</button></div></main>`;
  root.querySelector('#out').onclick = () => { limpiarCache(); try { localStorage.removeItem('cg-cache-uid'); } catch { /* sin almacenamiento */ } db.auth.signOut(); };
}

// Pestañas agrupadas como en la aplicación de impuestos: id → [título, subtítulo, vista, soloAdmin]
const GRUPOS = [
  // [título, pestañas, logo, subtítulo del panel]
  ['1.- INFORMACIÓN TRIBUTARIA', ['cmg', 'it', 'r111', 'r115', 'r123', 'pres', 'liq', 'venc', 'calf', 'avisos', 'iloc', 'dua', 'chkf', 'umbr','otros'],
    'aeat', 'Modelos presentados, liquidaciones, pagos y calendario.'],
  ['2.- INFORMACIÓN REGISTRO MERCANTIL', ['dreg', 'trl', 'acc', 'rmca', 'rmesc', 'rmactas', 'rmsocios', 'rmlibros', 'rmobl'],
    'rm', 'Datos registrales, titularidad, cuentas depositadas, actas, socios y libros.'],
  ['3.- INFORMACIÓN EMPRESA', ['asi', 'rev', 'chk', 'opemp', 'ficha'], 'emp', 'Entrada de apuntes, archivos cargados, checking de lo declarado y opciones de las empresas.'],
  ['4.- MODELOS TRIBUTARIOS', ['mod111', 'mod115', 'mod123', 'mod200', 'mod202', 'mod303', 'mod349', 'mod347', 'mod583', 'mod592', 'moda22', 'mod180', 'mod190', 'mod193', 'mod232', 'mod390', 'mod390c','modintra'],
    'aeat', 'Retenciones, IVA, sociedades, Intrastat y el resto de modelos.'],
  ['5.- CUENTAS CONTABLES', ['c4650','c4700', 'c4709', 'c472000', 'c472200', 'c472201', 'c473001', 'c473002', 'c473003', 'c473004', 'c473000', 'c4730', 'c4745', 'c4750', 'c475010', 'c47511', 'c47512', 'c47513', 'c47514', 'c4752', 'c4760', 'c477000', 'c6400', 'c6420', 'c6310'], 'pgc', 'Extracto y resumen por periodo de cada cuenta: 465, 47x, 631, 640 y 642.'],
  ['6.- SII – SUMINISTRO INMEDIATO INFORMACIÓN', ['siie', 'siir', 'concsiie', 'concsiir', 'fe', 'fr', 'siiplazo'], 'sii', 'Facturas emitidas y recibidas frente al SII de la AEAT.'],
  ['7.- ESTADOS FINANCIEROS', ['ca', 'bss', 'bsit', 'pyg', 'tef'], 'ef', 'Cuentas anuales, balance de sumas y saldos, balance de situación, pérdidas y ganancias y tipo efectivo.'],
  ['8.- CONCILIACIONES FISCALES', ['au111', 'au115', 'au123', 'au303', 'ivadif', 'civa', 'c349i', 'c202', 'c200', 'c592', 'c583', 'c232', 'cruce', 'c631', 'cva', 'conc', 'adif', 'cis', 'concall', 'explic'], 'conc', 'Conciliaciones de los modelos y de las cuentas con los impuestos, retenciones y cálculo del Impuesto sobre Sociedades.'],
  ['9.- INFORMACIÓN SEGURIDAD SOCIAL', ['nom', 'nommes', 'cssoc', 'cnom', 'ssobl'], 'tgss', 'Nóminas, Seguridad Social y obligaciones laborales.'],
  ['10.- EXENCIONES Y LEYES', ['leyiva', 'leyrfac', 'leyexen', 'leyrev', 'leyfac', 'leyask'], 'ley', 'Ley 37/1992 del IVA y Reglamento de facturación: lo más importante, exenciones, revisión de las facturas emitidas y recibidas y consulta.'],
  ['11.- ADMINISTRACIÓN', ['vistas', 'usuarios', 'envio', 'hist', 'copia', 'tareas', 'lanzar', 'certret', 'chklib', 'lt'], 'adm', 'Usuarios, roles y acceso a las empresas, certificados de retenciones, errores en los libros y liquidaciones tributarias.'],
  ['12.- PROVEEDORES', ['cli', 'prov', 'tprov'], 'prov', 'Listados de proveedores y clientes del ERP con su país, y seguimiento de las transacciones pendientes de proveedores.'],
  ['13.- CBAM', ['cbamimp', 'cbaminst', 'cbamemi', 'cbamedua', 'cbamcalc', 'cbamaut', 'cbaminf', 'cbamcal', 'cbamdoc'], 'cbam', 'Mecanismo de Ajuste en Frontera por Carbono: importaciones de los DUA, operadores e instalaciones, emisiones, certificados e informe trimestral.'],
  ['ASISTENTE', ['cierre', 'exped', 'notif', 'reqres', 'vies', 'camblib', 'plazoded', 'devol', 'espejo', 'reglas'], 'asis', 'Cierre y expediente, notificaciones y requerimientos, controles de IVA, espejo del grupo y reglas aprendidas.'],
];
// Pestañas de conciliación: su botón de imprimir saca el resumen en A4 apaisado, ajustado a una hoja
const CONC_TABS = new Set(['au111', 'au115', 'au123', 'au303', 'ivadif', 'c349i', 'c202', 'c200', 'c592', 'c583', 'c232', 'cruce', 'c631', 'chklib', 'cva', 'conc', 'rsop', 'adif', 'cis', 'concall', 'civa', 'certret', 'concsiie', 'concsiir', 'cssoc']);
const TABS = {
  calf: ['Calendario Fiscal', 'Plazos y domiciliaciones', () => vistaObligaciones()],
  chkf: ['Checking Fiscal', 'Obligaciones, plazos y límites', () => vistaObligaciones({ area: 'fiscal' })],
  rmobl: ['Plazos registrales', 'Libros y depósito de cuentas', () => vistaObligaciones({ area: 'mercantil' })],
  ficha: ['Ficha de la empresa', 'Datos y resumen', () => vistaFicha()],
  opemp: ['Opciones Empresa', 'Sigla, tipo, programa, banco y logo', () => vistaEmpresas()],
  ssobl: ['Obligaciones laborales', 'RLC/RNT y nóminas', () => vistaObligaciones({ area: 'laboral' })],
  concall: ['Todas las conciliaciones', 'Todas las cuentas', () => vistaConciliaciones()],
  vistas: ['Vistas', 'Menú y tipo de letra', () => vistaVistas()],
  usuarios: ['Usuarios y roles', 'Accesos y empresas', () => vistaUsuarios(), true],
};
const AREA_TAB = { chkf: 'fiscal', rmobl: 'mercantil', ssobl: 'laboral' };

// Insignias de las fichas del menú: pendientes en rojo, al día en verde.
const pendObl = (area) => {
  const n = S.obligaciones.filter((o) => (!S.sel || o.empresa_id === S.sel) && (!area || o.area === area)
    && o.estado !== 'presentado' && delPeriodo(o)).length;
  return n ? { t: `${n} pendientes`, c: 'rojo' } : { t: 'Al día', c: 'verde' };
};
const badgeConc = (cuentas) => {
  if (!S.sel) return { t: 'Por empresa' };
  const l = S.conciliaciones.filter((c) => c.empresa_id === S.sel && c.ejercicio === Number(S.ejercicio)
    && (!cuentas || cuentas.some((p) => c.cuenta.startsWith(p))));
  const n = l.filter((c) => estadoConc(c) === 'Descuadre').length;
  return n ? { t: `${n} descuadres`, c: 'rojo' } : l.length ? { t: 'Todo cuadra', c: 'verde' } : { t: 'Sin datos' };
};
const BADGES_APP = {
  calf: () => pendObl(''), chkf: () => pendObl('fiscal'), rmobl: () => pendObl('mercantil'), ssobl: () => pendObl('laboral'),
  ficha: () => ({ t: 'Por empresa' }), opemp: () => ({ t: `${S.empresas.length} empresas` }),
  concall: () => badgeConc(null),
  usuarios: () => ({ t: `${S.usuarios.length} usuarios` }),
};
const insignia = (id) => {
  const b = (BADGES_APP[id] ?? M.badges[id])?.();
  return b ? `<span class="badge ${b.c ?? ''}">${esc(b.t)}</span>` : '';
};
const ICONOS = { aeat: 'png', rm: 'png', pgc: 'jpg', sii: 'png', tgss: 'png', emp: 'svg', ef: 'svg', conc: 'svg', ley: 'svg', adm: 'svg', prov: 'svg', cbam: 'svg', asis: 'svg' };
const iconoGrupo = (k) => (k === 'emp' && S.sel ? logoHtml(S.empresas.find((x) => x.id === S.sel), 'gico') // «Información empresa»: el logo de la empresa elegida
  : k ?`<img class="gico" src="logos/grupo-${k}.${ICONOS[k]}?v=11" alt="" onerror="this.remove()">` : '');

// Organización del menú (Administración › Vistas): '' = por bloques (la de siempre); 'modulos' = por módulos (vista-modulos.js)
const MENUS = [['', 'Por bloques (la de siempre)'], ['modulos', 'Por módulos']];
const porModulos = () => { try { return localStorage.getItem('cg-organizacion') === 'modulos'; } catch { return false; } };
const VM = crearVistaModulos({ S, TABS, esc: (x) => esc(x), insignia: (id) => insignia(id), visible: (id) => !!TABS[id] && (!TABS[id][3] || esAdmin()) && (!TABS[id][4] || TABS[id][4]()) });
// Bloques: píldoras en la barra izquierda (no se despliegan); al pulsar uno, sus pestañas salen en un panel arriba, centrado, donde antes estaba la fila de bloques
function gruposVisibles() {
  return GRUPOS.map(([tit, ids, ico, sub], i) => ({ i, tit, ico, sub, ids: ids.filter((id) => (!TABS[id][3] || esAdmin()) && (!TABS[id][4] || TABS[id][4]())) }))
    .filter((g) => g.ids.length);
}
function vistaVistas() {
  return `<section class="dsec"><h3>Organización del menú</h3>
    ${MENUS.map(([id, nombre]) => `<label class="vistas-chk"><input type="radio" name="menuApp" data-menuvista="${id}"${(porModulos() ? 'modulos' : '') === id ? ' checked' : ''}> <b>${nombre}</b></label>`).join('')}
    <p class="hint">«Por módulos»: Agencia Tributaria, Seguridad Social, Administración, Contabilidad, Registro Mercantil y Auditoría arriba; las pestañas a la izquierda y las subpestañas sobre el contenido. Las pantallas son las mismas.</p></section>
    <section class="dsec"><h3>Tipo de letra</h3>
    ${LETRAS.map(([id, nombre]) => `<label class="vistas-chk"><input type="radio" name="letraApp" data-letra="${id}"${letraApp() === id ? ' checked' : ''}> <b>${nombre}</b></label>`).join('')}
    <p class="hint">Pathway Gothic es una letra estrecha, para que quepan más datos. Se aplica a toda la aplicación.</p>
    <p class="hint">La elección se recuerda en este navegador.</p></section>`;
}
// Tipo de letra (se elige en Administración › Vistas): '' = la normal
const LETRAS = [['', 'Letra normal'], ['pathway', 'Pathway Gothic (compacta, la de partida)']];
const letraApp = () => { try { const v = localStorage.getItem('imp-letra'); if (v === null) return 'pathway'; return LETRAS.some(([id]) => id === v) ? v : ''; } catch { return 'pathway'; } };
const aplicarLetra = () => { const cl = document.body.classList; [...cl].filter((c) => c.startsWith('letra-')).forEach((c) => cl.remove(c)); if (letraApp()) cl.add('letra-' + letraApp()); };
aplicarLetra();
// Los bloques van en la barra izquierda y las pestañas del bloque como tarjetas sobre el contenido (diseño claro)
const menuNuevo = () => true;
const vistaClara = () => true;
// Nombres cortos de los bloques en la vista clara (mismo orden que GRUPOS)
const GRUPOS_CORTO = ['Información tributaria', 'Registro Mercantil', 'Información empresa', 'Modelos tributarios', 'Cuentas contables', 'SII', 'Estados financieros',
  'Conciliaciones fiscales', 'Seguridad Social', 'Exenciones y leyes', 'Administración', 'Proveedores', 'CBAM', 'Asistente'];
// Tamaño de las pestañas (vista nueva): ancho y texto, común a todas las del bloque; se cambia arrastrando el borde derecho (ancho) o el inferior (texto) y se recuerda en este navegador
let TP = {}; try { TP = JSON.parse(localStorage.getItem('imp-tpill') || '{}') ?? {}; } catch { TP = {}; }
const tpCfg = (i) => ({ w: null, t: 1, ...(TP[i] ?? {}) }); // w null = todas en una sola línea, repartiéndose el ancho
const tpGuarda = () => { try { localStorage.setItem('imp-tpill', JSON.stringify(TP)); } catch { /* sin almacenamiento */ } };
// Menú lateral plegado (solo los iconos): se recuerda en este navegador
function menuPlegado() { try { return localStorage.getItem('cg-menu') === 'plegado'; } catch { return false; } }
function bloquesLat() {
  if (!menuNuevo()) return '';
  if (porModulos()) return VM.izquierda();
  const orden = (g) => (vistaClara() && g.i === 11 ? 9.5 : g.i); // vista clara: «Proveedores y clientes» va antes que «Administración»
  return `<nav class="bl-wrap"><div class="bl-nav">${gruposVisibles().sort((a, b) => orden(a) - orden(b)).map((g) => `<button class="gpill${g.ids.includes(S.tab) ? ' act' : ''}${S.grp === g.i ? ' abierto' : ''}" data-grp="${g.i}" title="${esc(GRUPOS_CORTO[g.i] ?? g.tit)}">
      ${iconoGrupo(g.ico)}<span><b>${esc(vistaClara() ? (GRUPOS_CORTO[g.i] ?? g.tit) : g.tit)}</b>${g.ids.includes(S.tab) ? `<small>${esc(TABS[S.tab][0])}</small>` : ''}</span></button>`).join('')}</div></nav>`;
}
function tabsNav() {
  if (porModulos()) return VM.arriba();
  const grupos = gruposVisibles();
  // vista nueva: las pestañas quedan fijas arriba y siempre visibles (las del bloque pulsado o, si no, las del bloque de la pestaña abierta)
  const abierto = grupos.find((g) => g.i === S.grp) ?? (menuNuevo() ? grupos.find((g) => g.ids.includes(S.tab)) : null);
  // vista nueva: las pestañas del bloque abierto salen solas, como píldoras, arriba y centradas (sin panel detrás)
  const c = abierto ? tpCfg(abierto.i) : null, rz = '<span class="tp-rz w" data-tprz="w" title="Arrastra para cambiar el ancho de todas las pestañas del bloque (doble clic: restablecer)"></span><span class="tp-rz t" data-tprz="t" title="Arrastra para cambiar el tamaño del texto de todas las pestañas del bloque (doble clic: restablecer)"></span>';
  return `<div class="tabs-wrap tw-nuevo">${abierto ? `<div class="tpills${abierto.ids.length > 6 ? ' compacto' : ''}${c.w ? ' fijo' : ''}${c.a === 'l' ? ' al-l' : c.a === 'r' ? ' al-r' : ''}" data-g="${abierto.i}" style="${c.w ? `--pw:${c.w}px;` : ''}--pt:${c.t};--emp:${S.sel ? M.colorEmp(S.sel) : '#14286a'}">${abierto.ids.map((id) => `<button class="tpill${id === S.tab ? ' on' : ''}" data-tab="${id}">
        <b>${esc(TABS[id][0])}</b><small>${esc(TABS[id][1])}</small>${insignia(id)}${rz}</button>`).join('')}</div>` : ''}</div>`;
}

// Años del desplegable de ejercicio: el actual más 1 y los 7 anteriores (y el elegido, si queda fuera).
function ejercicios() {
  const y = new Date().getFullYear();
  const a = new Set([Number(S.ejercicio)]);
  for (let i = y + 1; i >= y - 7; i--) a.add(i);
  return [...a].sort((p, q) => q - p);
}

// Periodos que tiene cada empresa: sus 12 meses (grandes) o sus 4 trimestres (pymes); todas tienen además el anual (valor vacío). Sin empresa elegida salen meses y trimestres.
const MESES_N = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const MM12 = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
const periodosDe = (e) => (!e ? [...MM12, '1T', '2T', '3T', '4T'] : e.tipo === 'PYME' ? ['1T', '2T', '3T', '4T'] : MM12);
const etiquetaPeriodo = (p) => (/^\d\d$/.test(p) ? `${p} · ${MESES_N[+p - 1]}` : `${p[0]}º trimestre (${p})`);

// El tipo de empresa (GE mensual / PYME trimestral) puede cambiar de un ejercicio a otro: si hay un registro «tipoej» de ese ejercicio manda; si no, vale el de la ficha (tipoBase)
function aplicarTipoEjercicio() {
  const ej = Number(S.ejercicio);
  S.empresas.forEach((e) => {
    if (!('tipoBase' in e)) e.tipoBase = e.tipo ?? null;
    e.tipos = Object.fromEntries(S.registros.filter((x) => x.tipo === 'tipoej' && x.empresa_id === e.id && /^(GE|PYME)$/.test(x.datos?.tipo ?? '')).map((x) => [x.ejercicio, x.datos.tipo])); // todos los años, para los cálculos que miran otro ejercicio
    e.tipo = e.tipos[ej] ?? e.tipoBase;
  });
}
// Bloque 6 (SII): cada tabla va en su globo; las columnas de diferencias y las filas de TOTAL toman la vista nueva (amarillo, borde fino) y los ceros salen como «-».
// Se marca desde aquí, sobre lo ya dibujado, para que valga igual en las siete pestañas del bloque.
const CONC8_TABS = new Set(['au111', 'au115', 'au123', 'au303', 'ivadif', 'civa', 'c349i', 'c202', 'c200', 'c592', 'c583', 'c232', 'cruce', 'c631', 'chklib', 'cva', 'conc', 'rsop', 'adif', 'cis', 'concall']);
const SII_TABS = new Set(['siie', 'siir', 'concsiie', 'concsiir', 'fe', 'fr', 'siiplazo', 'cssoc']);
function aplicarVistaSii() {
  const v = root.querySelector('.vista.bl-sii'); if (!v) return;
  v.querySelectorAll('table').forEach((tabla) => {
    const fila = tabla.tHead?.rows[tabla.tHead.rows.length - 1];
    if (fila) {
      let c = 0; const dif = new Set();
      [...fila.cells].forEach((th) => { const cs = th.colSpan || 1; if (cs === 1 && /^(Dif\.|Diferencia)/i.test(th.textContent.trim())) dif.add(c); c += cs; });
      if (dif.size) {
        tabla.classList.add('vsii'); c = 0;
        [...fila.cells].forEach((th) => { if (dif.has(c)) th.classList.add('col-dif'); c += th.colSpan || 1; });
        [...tabla.tBodies].forEach((tb) => [...tb.rows].forEach((tr) => { let k = 0; [...tr.cells].forEach((td) => { if ((td.colSpan || 1) === 1 && dif.has(k)) td.classList.add('col-dif'); k += td.colSpan || 1; }); }));
      }
    }
    [...tabla.tBodies].forEach((tb) => [...tb.rows].forEach((tr) => { if (/^TOTAL/i.test(tr.cells[0]?.textContent.trim() ?? '')) { tr.classList.add('ttot'); tabla.classList.add('vsii'); } }));
    tabla.querySelectorAll('td.num').forEach((td) => { if (!td.children.length && td.textContent.trim() === '0,00') td.textContent = '-'; });
  });
}
// Escribir sin que nada te lo quite: si la pantalla se redibuja (p. ej. al terminar de guardar otro campo) mientras estás escribiendo, el campo
// vuelve con lo escrito, el cursor donde estaba y sin seleccionarse entero (que era lo que hacía que lo siguiente que tecleabas lo borrara).
const CAMPO_TXT = 'input:not([type=file]):not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]), textarea';
const clavesCampo = (el) => [...el.attributes].filter((a) => a.name.startsWith('data-')).map((a) => [a.name, a.value]);
const mismosCampos = (k) => [...root.querySelectorAll(k.tag)].filter((x) => x.id === k.id && x.name === k.name && k.attrs.every(([nm, v]) => x.getAttribute(nm) === v));
function guardarCampoActivo() {
  const ae = document.activeElement;
  if (!ae || !root.contains(ae) || !ae.matches?.(CAMPO_TXT) || ae.readOnly || ae.disabled) return null;
  const k = { tag: ae.tagName.toLowerCase(), id: ae.id, name: ae.name, attrs: clavesCampo(ae) };
  let ini = null, fin = null; try { ini = ae.selectionStart; fin = ae.selectionEnd; } catch { /* tipo sin selección */ }
  return { ...k, idx: mismosCampos(k).indexOf(ae), valor: ae.value, ini, fin };
}
function devolverCampoActivo(g) {
  if (!g || g.idx < 0) return false;
  const el = mismosCampos(g)[g.idx];
  if (!el || el.readOnly || el.disabled) return false;
  if (el.value !== g.valor) el.value = g.valor;
  el.focus({ preventScroll: true });
  try { if (g.ini !== null) el.setSelectionRange(g.ini, g.fin); } catch { /* tipo sin selección */ }
  return true;
}
function render() {
  const campoActivo = guardarCampoActivo();
  aplicarTipoEjercicio();
  if (S.tab !== 'ini') M.limpiarAvisoD365?.(); // el aviso de lo recogido de D365 se quita al salir de Inicio
  if (S.tab !== 'leyfac') M.limpiarRevFactura?.(); // la factura de «Revisión factura AEAT» se borra en cuanto se sale de la pestaña
  if (!TABS[S.tab] || (TABS[S.tab][3] && !esAdmin())) S.tab = 'ini';
  const e = S.empresas.find((x) => x.id === S.sel);
  if (S.periodo && !periodosDe(e).includes(S.periodo)) S.periodo = ''; // el periodo elegido tiene que ser de esta empresa (meses o trimestres)
  const per = S.periodo ? (PERIODOS[S.periodo] ?? S.periodo) : 'Todo el ejercicio';
  const scrollTablas = [...root.querySelectorAll('.wrap')].map((w) => [w.scrollLeft, w.scrollTop]); // al redibujar, las tablas anchas no vuelven al principio
  const listas = ['#fcTabla', '.tercero-tabla'].map((q) => { const x = root.querySelector(q); return x ? [q, x.scrollLeft, x.scrollTop, S.tab, S.sel] : null; }).filter(Boolean); // listas con desplazamiento propio (Emitidas, Recibidas, Proveedores, Clientes)
  const clara = vistaClara(); // vista clara: la cabecera va arriba a todo el ancho (fuera de la zona principal) y lleva el logo de la empresa delante del de PO
  const version = new URL(import.meta.url).searchParams.get('v') ?? '—';
  const cabHtml = `<header class="doc"><div class="doc-l">${clara
    ? `${e ? logoHtml(e, 'logo-aside logo-emp') : ''}<img class="logo-prog" src="logos/po-icono.svg?v=1" alt="PO Asesoría"><b class="logo-txt"><small>Asesoría</small>Fiscal<br>y contable</b>
        <div><p class="doc-sub">Empresa · NIF</p><p class="doc-emp">${e ? esc(nombreEmp(e)) : 'Todas las empresas'}</p>
        <p class="doc-per">${e ? esc(e.cif) : ''}${S.cargando ? ' · <span>Cargando datos…</span>' : ''}</p></div>`
    : `<img class="logo-prog" src="logos/po-icono.svg?v=1" alt="PO Asesoría"><b class="logo-txt">FISCAL<br>Y CONTABLE</b>
        <div>
        <p class="doc-emp">${e ? `${esc(e.nombre)} · NIF ${esc(e.cif)}` : 'Todas las empresas'}</p>
        <p class="doc-sub">Inicio · grupos de pestañas</p>
        <p class="doc-per">Ejercicio ${esc(S.ejercicio)} · ${esc(per)}${S.cargando ? ' · <span>Cargando datos…</span>' : ''}</p></div>`}</div>
        <h2>CONTAGESTIÓN</h2>
        <div class="doc-r"><div class="doc-sel no-print">
          <div class="two">
            <label>Ejercicio<select data-glob="ejercicio">${ejercicios().map((y) =>
    `<option${y === Number(S.ejercicio) ? ' selected' : ''}>${y}</option>`).join('')}</select></label>
            <label>Periodo<select data-glob="periodo">${periodosDe(e).map((p) => `<option value="${p}"${p === S.periodo ? ' selected' : ''}>${etiquetaPeriodo(p)}</option>`).join('')}<option value=""${S.periodo ? '' : ' selected'}>Anual (todo el ejercicio)</option></select></label>
          </div>
          <div class="lbl">Empresa${empresaSelector()}</div></div><img class="logo-cab logo-hg" src="logos/herogra-group.jpg?v=1" alt="Herogra Group"><div><span>${clara ? 'Fecha' : 'Fecha del documento'}</span><b>${fmt(hoy())}</b></div></div></header>`;
  const usuario = S.perfil.email || S.perfil.nombre || '';
  root.innerHTML = `<div class="layout${porModulos() ? ' v-modulos' : ''}${clara ? ' v-clara' : ''}${menuPlegado() ? ' menu-plegado' : ''}">${clara ? cabHtml : ''}
    <aside class="lat${menuNuevo() ? ' lat-nuevo' : ''}" style="--emp:${S.sel ? M.colorEmp(S.sel) : '#0071e3'}">
      <div>${clara ? '<h1>Conciliación fiscal-contable</h1>' : `${e ? logoHtml(e, 'logo-aside') : ''}<h1>CONCILIACIÓN FISCAL – CONTABLE</h1>`}</div>
      <button class="plegar no-print" data-act="plegar" title="${menuPlegado() ? 'Desplegar el menú' : 'Plegar el menú'}" aria-expanded="${!menuPlegado()}">${menuPlegado() ? '»' : '« Plegar menú'}</button>
      ${bloquesLat()}
      ${puedeEditar() ? `<input type="file" id="archIn" multiple hidden>
        <input type="file" id="carpetaIn" webkitdirectory multiple hidden>
        <span class="hint" id="pdfEstado"></span>` : ''}
      <div class="lat-ctl">
      <div class="exp-c no-print"><button class="small" data-act="buscar" title="Buscar una pantalla (Ctrl+K)" style="grid-column:1 / -1;flex:1">🔍 Buscar pantalla (Ctrl+K)</button></div>
      <div class="zoom-c no-print" title="Tamaño de esta pestaña y de sus tablas (cada pestaña guarda el suyo)"><span>Tamaño pestaña</span><button data-zoom="-" title="Reducir">−</button><button data-zoom="0" title="Volver al 100 %">${Math.round(zoomDe() * 100)} %</button><button data-zoom="+" title="Aumentar">+</button></div>
      <div class="zoom-c no-print" title="Ajusta esta pestaña a la pantalla (un solo zoom para toda la pestaña, que se recuerda). Vuelve a pulsarlo para quitarlo."><span>Ajustar a pantalla</span><button data-zoom="ancho" class="${S.ajustes[S.tab] === 'ancho' ? 'on' : ''}" title="Que quepa en ancho">↔ Ancho</button><button data-zoom="pantalla" class="${S.ajustes[S.tab] === 'pantalla' ? 'on' : ''}" title="Que quepa en ancho y en alto, sin barras">⤢ Pantalla</button></div>
      ${menuNuevo() && !porModulos() ? (() => { const gs = gruposVisibles(), g = gs.find((x) => x.i === S.grp) ?? gs.find((x) => x.ids.includes(S.tab)), a = g ? (tpCfg(g.i).a ?? 'c') : 'c';
    return `<div class="zoom-c no-print" title="Alineación del texto de las píldoras de las pestañas (todas las del bloque)"><span>Texto pestañas</span>${[['l', 'Izquierda', '⇤'], ['c', 'Centro', '↔'], ['r', 'Derecha', '⇥']].map(([k, n, s]) => `<button data-talin="${k}" title="${n}"${a === k ? ' class="on"' : ''}>${s}</button>`).join('')}</div>`; })() : ''}
      ${/^mod/.test(S.tab) ? `<div class="zoom-c no-print" title="Ancho del formulario del modelo"><span>Ancho modelo</span><button data-forma="w-" title="Más estrecho">−</button><button data-forma="w0" title="Volver a 1200 px">${formaDe().w} px</button><button data-forma="w+" title="Más ancho">+</button></div>
      <div class="zoom-c no-print" title="Tamaño del texto del formulario del modelo"><span>Texto modelo</span><button data-forma="t-" title="Texto más pequeño">−</button><button data-forma="t0" title="Volver al 100 %">${Math.round(formaDe().t * 100)} %</button><button data-forma="t+" title="Texto más grande">+</button></div>` : ''}
      <div id="progSub" class="prog-sub no-print">${progHtml()}</div>
      <div class="exp-c no-print"><button class="small" data-exportar="xlsx" title="Exporta a Excel las tablas de la pestaña abierta">⬇ Exportar a Excel</button> ${CONC_TABS.has(S.tab) ? '<button class="small" data-exportar="pdf" data-apaisado="1" title="Imprime el resumen en A4 apaisado, ajustado a una sola hoja. Para PDF elige «Guardar como PDF» como destino">Imprimir / PDF apaisado (1 hoja)</button>' : '<button class="small" data-exportar="pdf" title="Abre la impresión: elige «Guardar como PDF»">Imprimir / PDF</button>'}</div>
      </div>
      ${clara ? `<div class="lat-pie"><span class="pie-av">${esc(usuario.replace(/[^a-záéíóúñ]/gi, '').slice(0, 2).toUpperCase())}</span><span class="pie-tx"><b title="${esc(usuario)}">${esc(usuario)}</b><small>${ROLES[S.perfil.rol]}</small><small>Versión ${version}</small></span>
        <button id="out" class="small">Salir</button></div>`
    : `<div class="lat-pie">${esc(S.perfil.nombre || S.perfil.email)}<br><span class="chip">${ROLES[S.perfil.rol]}</span><br><span class="hint" style="color:#b9c4dc;font-size:.72rem">Versión ${version}</span>
        <button id="out" class="small">Salir</button></div>`}
    </aside>
    <main class="princ">
      ${clara ? '' : cabHtml}
      ${tabsNav()}
      <section class="vista${['siie', 'siir'].includes(S.tab) ? ' fijo-sii' : ''}${SII_TABS.has(S.tab) ? ' bl-sii' : ''}${CONC8_TABS.has(S.tab) ? ' bl-conc' : ''}" style="zoom:${zoomDe()};--z:${zoomDe()};${formaVars()}"><h3 class="tab-tit">${esc(TABS[S.tab][0])} <small>${esc(TABS[S.tab][1])}</small></h3>${TABS[S.tab][2]()}</section>
    </main></div>`;
  root.querySelectorAll('.wrap').forEach((w, i) => { if (scrollTablas[i]) { w.scrollLeft = scrollTablas[i][0]; w.scrollTop = scrollTablas[i][1]; } });
  const cab = root.querySelector('header.doc');
  if (cab) root.querySelector('.layout').style.setProperty('--hh', `${cab.offsetHeight}px`); // la cabecera queda fija y las pestañas se pegan debajo
  alinearPanel();
  ajustarInicio();
  ajustarZoom();
  aplicarVistaSii();
  if (!devolverCampoActivo(campoActivo)) restaurarFoco();
  // se vuelve a la misma altura de la lista (si es la misma pestaña y empresa); se hace al final, después de ajustar tamaños y devolver el cursor
  listas.forEach(([q, x, y, tab, sel]) => { const el = tab === S.tab && sel === S.sel && root.querySelector(q); if (el) { el.scrollLeft = x; el.scrollTop = y; } });
}

// Ajustar a pantalla: mide la pestaña a tamaño 100 % y busca el zoom con el que cabe (en ancho, o en ancho y alto). Es un solo zoom para toda la pestaña.
function ajustarZoom() {
  const modo = S.ajustes[S.tab], v = root.querySelector('.vista');
  if (!modo || !v) return;
  v.style.zoom = 1; v.style.setProperty('--z', 1);
  const vr = v.getBoundingClientRect();
  let need = v.scrollWidth;
  v.querySelectorAll('.wrap, .scroll390, table').forEach((e) => { if (e.closest('.v390-t.ancha')) return; /* esa tabla ya se ajusta sola al ancho */ const r = e.getBoundingClientRect(); need = Math.max(need, Math.ceil(r.left - vr.left + Math.max(e.scrollWidth, r.width))); });
  let z = Math.min(1, v.clientWidth / Math.max(need, 1));
  if (modo === 'pantalla') {
    const libre = innerHeight - vr.top - 8, alto = Math.max(v.scrollHeight, 1);
    z = Math.min(z, libre / alto);
  }
  z = Math.max(0.4, Math.round(z * 100) / 100);
  S.zAuto[S.tab] = z;
  v.style.zoom = z; v.style.setProperty('--z', z);
  const b = root.querySelector('.zoom-c button[data-zoom="0"]'); if (b) b.textContent = `${Math.round(z * 100)} %`;
}
let tReaj = 0;
window.addEventListener('resize', () => { clearTimeout(tReaj); tReaj = setTimeout(ajustarZoom, 150); });

// Pantalla de inicio: la letra se ajusta al ancho y al alto de la ventana para que quepa sin barra de desplazamiento vertical
function ajustarInicio() {
  const el = root.querySelector('.inicio');
  if (!el) return;
  let tb = Math.min(innerWidth * 0.0085, 20);
  for (let i = 0; i < 30; i++) {
    el.style.setProperty('--ini', `${tb}px`);
    if (document.documentElement.scrollHeight <= innerHeight + 1 || tb <= 6.5) break;
    tb *= 0.95;
  }
}
window.addEventListener('resize', () => ajustarInicio());

// Celdas de importes editables: el foco sobrevive a los redibujados y se navega con flechas, Intro y tabulador
let focoCelda = null;
const ATTR_CELDA = ['data-prs', 'data-nom', 'data-id', 'data-fce', 'data-sie', 'data-il'];
// Impuestos locales: doble clic en una fila con PDF lo abre
root.addEventListener('dblclick', (ev) => { const du = ev.target.closest?.('[data-duasel]'); if (du && !ev.target.closest('button,select')) { ev.preventDefault(); M.duaAbrir(du.dataset.duasel); return; }
  const pa = ev.target.closest?.('[data-prsabrir]'); if (pa && !ev.target.closest('select,button')) { ev.preventDefault(); M.abrirPrs(pa.dataset.prsabrir, ev.ctrlKey); return; }
  const nt = ev.target.closest?.('[data-ntpdf]'); if (nt && !ev.target.closest('select,button,textarea,input')) { ev.preventDefault(); M.abrirArch(nt.dataset.ntpdf); return; }
  const tr = ev.target.closest?.('[data-ilpdf]'); if (tr && !ev.target.closest('select,button')) { ev.preventDefault(); M.abrirArch(tr.dataset.ilpdf); } });
function restaurarFoco() {
  if (!focoCelda || (document.activeElement && document.activeElement !== document.body)) return;
  const i = [...root.querySelectorAll(`input[${focoCelda.a}]`)].find((x) => x.getAttribute(focoCelda.a) === focoCelda.v);
  if (i) { i.focus({ preventScroll: true }); i.select?.(); }
}
root.addEventListener('focusin', (ev) => {
  const i = ev.target;
  const a = i?.matches?.('td.in input') ? ATTR_CELDA.find((x) => i.hasAttribute(x)) : null;
  focoCelda = a ? { a, v: i.getAttribute(a) } : null;
});
function celdaVecina(inp, dr, dc) {
  const td = inp.closest('td'), tr = td.parentElement, filas = [...tr.parentElement.rows];
  let r = filas.indexOf(tr), c = td.cellIndex;
  for (;;) {
    if (dr) r += dr; else c += dc;
    const f = filas[r];
    if (!f || c < 0 || c >= f.cells.length) return null;
    const x = f.cells[c].querySelector('input');
    if (x) return x;
  }
}
const todoSel = (i) => i.selectionStart === 0 && i.selectionEnd === i.value.length; // al entrar en una celda se selecciona todo: así las flechas laterales también pasan a la vecina
root.addEventListener('keydown', (ev) => {
  const i = ev.target;
  if (!i?.matches?.('td.in input') || ev.ctrlKey || ev.altKey || ev.metaKey) return;
  const k = ev.key;
  let dest = null;
  if (k === 'ArrowDown' || (k === 'Enter' && !ev.shiftKey)) dest = celdaVecina(i, 1, 0);
  else if (k === 'ArrowUp' || (k === 'Enter' && ev.shiftKey)) dest = celdaVecina(i, -1, 0);
  else if (k === 'ArrowRight' && (i.selectionStart === i.value.length || todoSel(i))) dest = celdaVecina(i, 0, 1);
  else if (k === 'ArrowLeft' && (i.selectionEnd === 0 || todoSel(i))) dest = celdaVecina(i, 0, -1);
  else return;
  ev.preventDefault();
  if (dest) { dest.focus(); dest.select?.(); }
});

// Números de las tablas (todas las pestañas): los importes van a la derecha, con separador de miles y decimales; los porcentajes, centrados y sin ceros decimales (21,00 → 21; los recargos 5,2 · 1,4 · 0,5 se quedan).
// Columna de importes = la que tiene algún número con coma decimal; no se tocan las de números sin decimales (años, cuentas, n.º de facturas) ni las tablas campo/valor.
const N_DEC = /^[-−+]?\s?(\d{1,3}(\.\d{3})+|\d+),\d+(\s?€)?$/; // importe con coma decimal: 1.234,5 · 1234,50 €
const N_ENT = /^[-−+]?\s?(\d{1,3}(\.\d{3})+|\d+)(\s?€)?$/; // entero: 1234 · 1.234
const N_PUNTO = /^[-−+]?\d+\.\d{1,2}$/; // decimal con punto, sin formato: 1234.5
const N_VACIO = /^[-–—]?$/;
const N_PCT = /^[-−+]?\s?\d+(,\d+)?\s?%?$/; // porcentaje: 21,00 · 5,2 % · 84
const N_CAB_PCT = /%|porcentaje|^(tipos?|tipo (iva|irpf|re|ret\.?|retenci[oó]n|recargo)|recargo|coef\.?|coeficiente)$/i;
function numFormato(t) {
  const euro = /€/.test(t), neg = /^[-−]/.test(t);
  let s = t.replace(/[€\s+−-]/g, '');
  s = N_PUNTO.test(t) ? s : s.replace(/\./g, '').replace(',', '.');
  const dec = (s.split('.')[1] ?? '').length, v = Number(s);
  if (!Number.isFinite(v)) return t;
  const f = new Intl.NumberFormat('es-ES', { useGrouping: 'always', minimumFractionDigits: 2, maximumFractionDigits: Math.max(2, dec) }).format(v);
  return `${neg && v ? '-' : ''}${f}${euro ? ' €' : ''}`;
}
const pctFormato = (t) => t.replace(/,(\d*?)0+(?=\s?%?$)/, (m, d) => (d ? `,${d}` : '')); // quita los ceros decimales del final
const soloTexto = (c) => c.childNodes.length === 1 && c.firstChild.nodeType === 3; // solo se reescribe la celda que es texto puro
function alinearNumeros(raiz) {
  raiz.querySelectorAll('table').forEach((tb) => {
    if (tb.classList.contains('kv')) return;
    const filas = [...tb.rows];
    if (filas.some((r) => [...r.cells].some((c) => c.rowSpan > 1))) return; // con celdas combinadas en vertical no se sabe la columna
    const cols = [];
    filas.forEach((r) => { let k = 0; [...r.cells].forEach((c) => {
      const col = (cols[k] ??= { pct: false, imp: false, celdas: [] }), t = c.textContent.trim();
      if (c.colSpan === 1) {
        if (c.tagName === 'TH') { if (N_CAB_PCT.test(t)) col.pct = true; }
        else { if (/\d\s?%$/.test(t)) col.pct = true; if (N_DEC.test(t) || N_DEC.test(c.querySelector('input')?.value?.trim() ?? '')) col.imp = true; col.celdas.push(c); }
      }
      k += c.colSpan; }); });
    cols.forEach((col) => { if (!col.imp && !col.pct) return; col.celdas.forEach((c) => {
      const inp = c.querySelector('input'), t = c.textContent.trim();
      if (col.pct) { // porcentajes: al centro
        if (inp || !N_PCT.test(t)) return;
        c.classList.add('n-cen');
        if (soloTexto(c) && t.includes(',')) { const f = pctFormato(t); if (f !== t) c.firstChild.nodeValue = f; }
        return;
      }
      if (inp) { const v = inp.value.trim(); if (N_DEC.test(v) || N_ENT.test(v) || N_VACIO.test(v)) inp.classList.add('n-der'); return; }
      if (!(N_DEC.test(t) || N_ENT.test(t) || N_PUNTO.test(t) || N_VACIO.test(t))) return;
      c.classList.add('n-der');
      if (N_VACIO.test(t) || !soloTexto(c)) return;
      const f = numFormato(t); if (f !== t) c.firstChild.nodeValue = f;
    }); });
  });
}
// Se repasa cada vez que cambia el contenido de la pestaña (también cuando una tabla se redibuja sola), una vez por fotograma
let numPend = false;
new MutationObserver((ms) => {
  if (numPend || !ms.some((m) => m.target === root || m.target.closest?.('.vista'))) return;
  numPend = true;
  requestAnimationFrame(() => { numPend = false; const v = root.querySelector('.vista'); if (v) { try { alinearNumeros(v); } catch (e) { console.warn('números:', e.message); } } });
}).observe(root, { childList: true, subtree: true });

function refrescarTabs() {
  const w = root.querySelector('.tabs-wrap'), b = root.querySelector('.bl-wrap');
  if (!w) return;
  w.outerHTML = tabsNav();
  if (b) b.outerHTML = bloquesLat();
  alinearPanel();
}

// El panel de pestañas sale arriba, centrado en la pantalla (donde antes estaba la fila de bloques)
function alinearPanel() {
  const p = root.querySelector('.gpanel'), pill = root.querySelector('.gpill.abierto'), wrap = root.querySelector('.tabs-wrap');
  if (wrap) { const h = () => document.documentElement?.style?.setProperty('--tabsH', `${wrap.offsetHeight}px`); h(); window.addEventListener?.('resize', h, { once: true }); }
  if (!p?.style || !pill || !wrap) return;
  const ancho = Math.min(wrap.clientWidth - 48, 1100);
  p.style.width = `${ancho}px`;
  p.style.marginRight = '0';
  p.style.marginLeft = `${Math.min(Math.max(pill.offsetLeft - 8, 24), Math.max(24, wrap.clientWidth - ancho - 24))}px`;
}

function vistaFicha() {
  const e = S.empresas.find((x) => x.id === S.sel);
  if (!e) return '<p class="vacio">Elija una empresa en el desplegable de la izquierda.</p>';
  const obl = S.obligaciones.filter((o) => o.empresa_id === e.id);
  const pend = obl.filter((o) => o.estado !== 'presentado').length;
  const venc = obl.filter((o) => o.vencimiento && o.vencimiento < hoy() && o.estado !== 'presentado').length;
  const conc = S.conciliaciones.filter((c) => c.empresa_id === e.id && c.ejercicio === Number(S.ejercicio));
  const desc = conc.filter((c) => estadoConc(c) === 'Descuadre').length;
  return `<div class="ficha"><div>${logoHtml(e, 'logo-ficha')}</div><dl>
    <dt>Razón social</dt><dd>${esc(e.nombre)}</dd><dt>CIF</dt><dd>${esc(e.cif)}</dd>
    <dt>Siglas</dt><dd>${esc(e.siglas)}</dd><dt>Tipo</dt><dd>${esc(e.tipo)}</dd>
    <dt>Obligaciones pendientes</dt><dd>${pend}${venc ? ` · <span class="rojo">${venc} vencidas</span>` : ''}</dd>
    <dt>Conciliaciones ${esc(S.ejercicio)}</dt><dd>${conc.length}${desc ? ` · <span class="rojo">${desc} con descuadre</span>` : ''}</dd>
    <dt>Notas</dt><dd>${esc(e.notas)}</dd></dl>
    ${puedeEditar() ? `<button class="primary" data-act="edit-emp" data-id="${e.id}">Editar ficha</button>` : ''}</div>`;
}

// Las obligaciones con periodo "AAAA" o "AAAA-xx" se filtran por ejercicio y periodo; el resto siempre se ve.
function delPeriodo(o) {
  const m = /^(\d{4})(?:-(.+))?$/.exec(o.periodo ?? '');
  if (!m) return true;
  if (m[1] !== String(S.ejercicio)) return false;
  return !S.periodo || !m[2] || m[2] === S.periodo;
}

function vistaObligaciones({ area = '' } = {}) {
  const f = { ...S.filtro, empresa: S.sel, area: area || S.filtro.area };
  const lista = S.obligaciones.filter((o) => delPeriodo(o) &&
    (!f.empresa || o.empresa_id === f.empresa) && (!f.area || o.area === f.area) && (!f.estado || o.estado === f.estado));
  const filas = lista.map((o) => {
    const vencida = o.vencimiento && o.vencimiento < hoy() && o.estado !== 'presentado';
    return `<tr class="${vencida ? 'vencida' : o.estado === 'presentado' ? 'fila-ok' : ''}">
      <td>${esc(empNombre(o.empresa_id))}</td><td>${AREAS[o.area]}</td>
      <td>${esc(o.nombre)}<br><small>${esc(o.notas)}</small></td><td>${esc(o.periodo)}</td>
      <td>${fmt(o.vencimiento)}${vencida ? ' ⚠' : ''}</td>
      <td>${puedeEditar()
        ? `<select data-estado="${o.id}">${opts(ESTADOS, o.estado)}</select>`
        : ESTADOS[o.estado]}</td>
      <td class="acciones">${puedeEditar()
        ? `<button class="small" data-act="edit-obl" data-id="${o.id}">Editar</button>
           <button class="small danger" data-act="del-obl" data-id="${o.id}">Borrar</button>` : ''}</td></tr>`;
  }).join('');
  return `<div class="bar">
    ${area ? '' : `<label>Área<select data-filtro="area"><option value="">Todas</option>${opts(AREAS, f.area)}</select></label>`}
    <label>Estado<select data-filtro="estado"><option value="">Todos</option>${opts(ESTADOS, f.estado)}</select></label>
    <span class="space"></span>
    ${puedeEditar() && S.empresas.length ? `<button data-act="calendario">Calendario estándar</button>
      <button class="primary" data-act="new-obl">Nueva obligación</button>` : ''}</div>
    ${lista.length ? `<div class="wrap"><table class="tabla"><thead><tr><th>Empresa</th><th>Área</th><th>Obligación</th>
      <th>Periodo</th><th>Vence</th><th>Estado</th><th></th></tr></thead><tbody>${filas}</tbody></table></div>`
      : '<p class="vacio">No hay obligaciones que mostrar.</p>'}`;
}

// Programa contable de cada empresa: D365 salvo Fertinova (Business Central, un solo libro de IVA con ventas y compras)
const PROGRAMAS = { D365: 'D365', BC: 'Business Central' };
const programaDe = (e) => e?.datos?.programa || (/fertinova/i.test(e?.nombre ?? '') ? 'BC' : 'D365');
async function guardarEmpCampo(clave, valor) {
  const [id, campo] = clave.split('|');
  const e = S.empresas.find((x) => x.id === id);
  if (!e) return;
  const cambio = campo === 'siglas' ? { siglas: nul(valor.trim().toUpperCase()) } : campo === 'tipo' ? { tipo: nul(valor) }
    : { datos: { ...(e.datos ?? {}), [campo]: valor.trim() } };
  const { error } = await db.from('empresas').update(cambio).eq('id', id);
  if (error) return void alert(error.message);
  await cargar(); render();
}
// Tipo de un año concreto ('' = el de la ficha). Se quitan además las frecuencias mensual o trimestral fijadas a mano en las liquidaciones de ese año.
async function guardarTipoAnio(clave, tipo) {
  const [id, anio] = clave.split('|'), y = Number(anio);
  const reg = S.registros.find((r) => r.tipo === 'tipoej' && r.empresa_id === id && r.ejercicio === y);
  const { error } = reg ? await db.from('registros').update({ datos: { tipo } }).eq('id', reg.id)
    : await db.from('registros').insert({ empresa_id: id, tipo: 'tipoej', ejercicio: y, datos: { tipo } });
  if (error) return void alert(error.message);
  const liq = S.registros.find((r) => r.tipo === 'liqtrib' && r.empresa_id === id), datos = sinFrecuencias(liq?.datos, y);
  if (datos) { const r = await db.from('registros').update({ datos }).eq('id', liq.id); if (r.error) alert(r.error.message); }
  await cargar(); render();
}
function tablaTiposPorAnio(lista) {
  const ed = puedeEditar(), hoyA = new Date().getFullYear(), anios = [...new Set([hoyA + 1, hoyA, hoyA - 1, hoyA - 2, hoyA - 3, hoyA - 4, Number(S.ejercicio)])].sort((a, b) => a - b);
  const NOMBRE = { GE: 'GE (mensual)', PYME: 'Pyme (trimestral)' };
  const celda = (e, y) => {
    const puesto = e.tipos?.[y] ?? '', base = NOMBRE[e.tipoBase] ?? '—';
    if (!ed) return esc(NOMBRE[puesto] ?? base);
    return `<select data-tipoano="${e.id}|${y}" aria-label="Tipo de ${esc(e.nombre)} en ${y}"><option value="">Defecto: ${e.tipoBase === 'GE' ? 'GE' : e.tipoBase === 'PYME' ? 'Pyme' : '—'}</option>${Object.entries(NOMBRE).map(([k, t]) => `<option value="${k}"${k === puesto ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
  };
  return `<h4 style="margin:1.2rem 0 .4rem">Tipo de empresa en cada año</h4>
    <div class="wrap"><table class="tabla"><thead><tr><th>Empresa</th>${anios.map((y) => `<th${y === Number(S.ejercicio) ? ' title="Ejercicio abierto"' : ''}>${y}${y === Number(S.ejercicio) ? ' ●' : ''}</th>`).join('')}</tr></thead>
    <tbody>${lista.map((e) => `<tr><td>${esc(etiquetaEmp(e))}</td>${anios.map((y) => `<td>${celda(e, y)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <p class="hint">GE liquida por meses (01 a 12) y Pyme por trimestres (1T a 4T). Al abrir un ejercicio, los periodos, los modelos, el calendario y los vencimientos se adaptan a lo puesto ese año. «Defecto» usa la columna «Tipo por defecto» de la tabla de arriba.</p>`;
}
// Logo elegido a mano: se reduce a 240 px de alto y se guarda en la ficha de la empresa (si no hay, se usa logos/NIF.jpg)
async function subirLogo(id, file) {
  const e = S.empresas.find((x) => x.id === id);
  if (!e || !file) return;
  try {
    const img = await createImageBitmap(file), k = Math.min(1, 240 / img.height), cv = document.createElement('canvas');
    cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
    const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(img, 0, 0, cv.width, cv.height);
    await guardarEmpDatos(e, { ...(e.datos ?? {}), logo: cv.toDataURL('image/jpeg', 0.85) });
  } catch (err) { alert(`No se pudo leer la imagen: ${err.message}`); }
}
async function guardarEmpDatos(e, datos) {
  const { error } = await db.from('empresas').update({ datos }).eq('id', e.id);
  if (error) return void alert(error.message);
  await cargar(); render();
}
function vistaEmpresas() {
  const ed = puedeEditar();
  const cel = (e, campo, v, ph = '') => (ed ? `<input class="emp-in" data-empf="${e.id}|${campo}" value="${esc(v ?? '')}" placeholder="${ph}">` : esc(v ?? ''));
  const sel = (e, campo, ops, v) => (ed ? `<select data-empf="${e.id}|${campo}">${Object.entries(ops).map(([k, t]) => `<option value="${k}"${k === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>` : esc(ops[v] ?? v ?? ''));
  const TIPOS = { '': '—', GE: 'Gran empresa (mensual)', PYME: 'Pyme (trimestral)' };
  const filas = [...S.empresas].sort((a, b) => (idxEmp(a) < 0 ? 99 : idxEmp(a)) - (idxEmp(b) < 0 ? 99 : idxEmp(b))).map((e) => `<tr><td><div class="emp">${logoHtml(e)}${esc(etiquetaEmp(e))}</div></td><td>${esc(e.cif)}</td>
    <td>${cel(e, 'siglas', e.siglas, 'Sigla')}</td><td>${sel(e, 'tipo', TIPOS, e.tipoBase ?? e.tipo ?? '')}</td><td>${sel(e, 'programa', PROGRAMAS, programaDe(e))}</td><td>${cel(e, 'banco', e.datos?.banco, 'Banco')}</td>
    <td class="acciones">${ed ? `<label class="small lbl-btn" title="Cambiar el logo">Logo<input type="file" accept="image/*" data-emplogo="${e.id}" hidden></label>${e.datos?.logo ? `<button class="small" data-act="emp-logodel" data-id="${e.id}" title="Quitar el logo cambiado">sin logo</button>` : ''}` : ''}</td>
    <td class="acciones">${ed ? `<button class="small" data-act="edit-emp" data-id="${e.id}">Editar</button>` : ''}${esAdmin() ? `<button class="small danger" data-act="del-emp" data-id="${e.id}" title="Borrar">✕</button>` : ''}</td></tr>`).join('');
  return `<div class="bar"><span class="space"></span>
    ${ed ? '<button class="primary" data-act="new-emp">Nueva empresa</button>' : ''}</div>
    ${S.empresas.length ? `<div class="wrap"><table class="tabla"><thead><tr><th>Empresa</th><th>NIF</th><th>Sigla</th><th>Tipo por defecto</th><th>Programa</th><th>Banco</th><th>Logo</th><th></th></tr></thead>
      <tbody>${filas}</tbody></table></div>
      <p class="hint">La sigla es la que usan los asientos de liquidación (HER, ESP…). Programa contable: D365, y Business Central en Fertinova (su libro de IVA trae ventas y compras en un solo archivo y se reparte solo al cargarlo en Facturas emitidas o recibidas).</p>${tablaTiposPorAnio([...S.empresas].sort((a, b) => (idxEmp(a) < 0 ? 99 : idxEmp(a)) - (idxEmp(b) < 0 ? 99 : idxEmp(b))))}` : '<p class="vacio">No hay empresas asignadas.</p>'}`;
}

function vistaUsuarios() {
  const filas = S.usuarios.map((u) => {
    const yo = u.id === S.perfil.id;
    const n = S.asign.filter((a) => a.user_id === u.id).length;
    return `<tr><td>${esc(u.nombre)}<br><small>${esc(u.email)}</small></td>
      <td>${yo ? esc(ROLES[u.rol]) + ' (usted)' : `<select data-rol="${esc(u.id)}">${opts(ROLES_ALTA, u.rol)}</select>`}</td>
      <td><input type="checkbox" data-activo="${esc(u.id)}" ${u.activo ? 'checked' : ''} ${yo ? 'disabled' : ''}></td>
      <td>${yo ? 'Las suyas y las compartidas' : `${n} empresa(s) <button class="small" data-act="asig" data-id="${esc(u.id)}">Asignar</button>`}</td></tr>`;
  }).join('');
  return `<div class="bar"><span class="space"></span><button class="primary" data-act="new-user">Nuevo usuario</button></div>
    <div class="wrap"><table class="tabla"><thead><tr><th>Usuario</th><th>Rol</th><th>Activo</th><th>Empresas</th></tr></thead>
    <tbody>${filas}</tbody></table></div>
    <p class="hint">El acceso se da compartiendo la carpeta de cada empresa en Google Drive (Gestor = editor, Consulta = lector). Solo puede dar acceso a las empresas que ha creado usted. Quitar la marca «Activo» retira el acceso. Mientras la aplicación esté en prueba, añada además cada correo en <a href="https://console.cloud.google.com/auth/audience" target="_blank" rel="noopener noreferrer">Google Cloud → Público → Usuarios de prueba</a>.</p>`;
}
// ---------- Formularios ----------
function fieldHtml(f) {
  const v = esc(f.value ?? '');
  if (f.type === 'select') return `<label>${f.label}<select name="${f.name}">${opts(f.options, f.value)}</select></label>`;
  if (f.type === 'textarea') return `<label>${f.label}<textarea name="${f.name}" rows="3">${v}</textarea></label>`;
  if (f.type === 'file') return `<label>${f.label}<input name="${f.name}" type="file"></label>`;
  if (f.type === 'checks') return `<div><b>${f.label}</b><div class="checks">${f.options.map(([id, l]) =>
    `<label><input type="checkbox" name="${f.name}" value="${id}"${(f.value || []).includes(id) ? ' checked' : ''}>${esc(l)}</label>`).join('')}</div></div>`;
  return `<label>${f.label}<input name="${f.name}" type="${f.type || 'text'}" value="${v}"${f.required ? ' required' : ''}${f.minlength ? ` minlength="${f.minlength}"` : ''}${f.step ? ` step="${f.step}"` : ''}></label>`;
}

function openForm(title, fields, onSubmit) {
  const d = document.createElement('dialog');
  d.innerHTML = `<form class="form"><h3>${esc(title)}</h3>${fields.map(fieldHtml).join('')}
    <p class="err"></p><div class="row"><button type="button" class="ghost" data-x>Cancelar</button><button class="primary">Guardar</button></div></form>`;
  document.body.append(d);
  const form = d.querySelector('form');
  const err = d.querySelector('.err');
  d.querySelector('[data-x]').onclick = () => d.close();
  d.onclose = () => d.remove();
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const fd = new FormData(form);
    const v = {};
    fields.forEach((f) => { v[f.name] = f.type === 'checks' ? fd.getAll(f.name)
      : f.type === 'file' ? fd.get(f.name) : (fd.get(f.name) ?? '').toString().trim(); });
    err.textContent = '';
    const msg = await onSubmit(v);
    if (msg) err.textContent = msg; else d.close();
  };
  d.showModal();
}

const empOpts = () => Object.fromEntries(S.empresas.map((e) => [e.id, e.nombre]));
const nul = (s) => (s === '' ? null : s);

function formEmpresa(e = {}) {
  openForm(e.id ? 'Editar empresa' : 'Nueva empresa', [
    { name: 'nombre', label: 'Nombre', value: e.nombre, required: true },
    { name: 'cif', label: 'CIF', value: e.cif },
    { name: 'siglas', label: 'Siglas', value: e.siglas },
    { name: 'tipo', label: 'Tipo de empresa', type: 'select', options: { '': '—', GE: 'GE', PYME: 'PYME' }, value: e.tipoBase ?? e.tipo ?? '' },
    { name: 'notas', label: 'Notas', type: 'textarea', value: e.notas },
  ], async (v) => {
    const datos = { nombre: v.nombre, cif: nul(v.cif), siglas: nul(v.siglas.toUpperCase()), tipo: nul(v.tipo), notas: nul(v.notas) };
    const q = e.id ? db.from('empresas').update(datos).eq('id', e.id) : db.from('empresas').insert(datos);
    const { error } = await q;
    if (error) return error.message;
    await cargar(); render();
  });
}

function formObligacion(o = {}) {
  openForm(o.id ? 'Editar obligación' : 'Nueva obligación', [
    { name: 'empresa_id', label: 'Empresa', type: 'select', options: empOpts(), value: o.empresa_id || S.sel },
    { name: 'area', label: 'Área', type: 'select', options: AREAS, value: o.area },
    { name: 'nombre', label: 'Obligación (p. ej. Modelo 303, TC1, Cierre mensual)', value: o.nombre, required: true },
    { name: 'periodo', label: 'Periodo (p. ej. 2026-T1)', value: o.periodo },
    { name: 'vencimiento', label: 'Vencimiento', type: 'date', value: o.vencimiento },
    { name: 'estado', label: 'Estado', type: 'select', options: ESTADOS, value: o.estado },
    { name: 'notas', label: 'Notas', type: 'textarea', value: o.notas },
  ], async (v) => {
    const datos = { empresa_id: v.empresa_id, area: v.area, nombre: v.nombre, periodo: nul(v.periodo),
      vencimiento: nul(v.vencimiento), estado: v.estado, notas: nul(v.notas) };
    const q = o.id ? db.from('obligaciones').update(datos).eq('id', o.id) : db.from('obligaciones').insert(datos);
    const { error } = await q;
    if (error) return error.message;
    await cargar(); render();
  });
}

const ROLES_ALTA = { gestor: 'Gestor', consulta: 'Consulta' };
function formUsuario() {
  openForm('Nuevo usuario', [
    { name: 'email', label: 'Correo de Google', type: 'email', required: true },
    { name: 'rol', label: 'Rol', type: 'select', options: ROLES_ALTA, value: 'consulta' },
    { name: 'ids', label: 'Empresas a las que tendrá acceso', type: 'checks', options: S.empresas.map((e) => [e.id, e.nombre]), value: [] },
  ], async (v) => {
    if (!v.ids.length) return 'Marque al menos una empresa.';
    const { error } = await db.usuarios.asignar(v.email, v.ids, v.rol);
    if (error) return error.message;
    await cargar(); render();
  });
}

function formAsignar(uid) {
  const u = S.usuarios.find((x) => x.id === uid);
  openForm(`Empresas de ${u.nombre || u.email}`, [
    { name: 'ids', label: 'Empresas a las que tiene acceso', type: 'checks',
      options: S.empresas.map((e) => [e.id, e.nombre]),
      value: S.asign.filter((a) => a.user_id === uid).map((a) => a.empresa_id) },
  ], async (v) => {
    const { error } = await db.usuarios.asignar(uid, v.ids, u.rol);
    if (error) return error.message;
    await cargar(); render();
  });
}
// ---------- Conciliaciones (grupo 47, 465, 640, 642) ----------
const PERIODOS = {
  '1T': '1T', '2T': '2T', '3T': '3T', '4T': '4T', Anual: 'Anual',
  ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => {
    const m = String(i + 1).padStart(2, '0');
    return [m, 'Mes ' + m];
  })),
};
const PLANTILLAS = [
  ['4700', 'HP deudora por IVA', 'Modelo 303 (a devolver / compensar)'],
  ['4750', 'HP acreedora por IVA', 'Modelo 303 (a ingresar)'],
  ['472', 'HP IVA soportado', 'Libro registro IVA soportado'],
  ['477', 'HP IVA repercutido', 'Libro registro IVA repercutido'],
  ['4751', 'HP acreedora por retenciones practicadas', 'Modelos 111 / 115 / 123'],
  ['4752', 'HP acreedora por Impuesto sobre Sociedades', 'Modelo 200 / 202'],
  ['473', 'HP retenciones y pagos a cuenta', 'Modelo 200'],
  ['474', 'Activos / pasivos por impuesto diferido', 'Cálculo fiscal'],
  ['476', 'Organismos de la Seguridad Social acreedores', 'RLC / RNT (Seguros Sociales)'],
  ['465', 'Remuneraciones pendientes de pago', 'Nóminas (líquido a percibir)'],
  ['640', 'Sueldos y salarios', 'Resumen de nóminas / Modelo 190'],
  ['642', 'Seguridad Social a cargo de la empresa', 'RLC / RNT (cuota empresa)'],
];
const eur = (n) => new Intl.NumberFormat('es-ES', { useGrouping: 'always', style: 'currency', currency: 'EUR' }).format(n ?? 0);
const estadoConc = (c) => (Math.abs(c.diferencia) < 0.005 ? 'Cuadra' : c.justificada ? 'Justificada' : 'Descuadre');
const pad = (n) => String(n).padStart(2, '0');

// cuentas: prefijos de cuenta a mostrar (p. ej. ['4751']); sin argumento, todas.
function vistaConciliaciones(cuentas) {
  const f = { empresa: S.sel };
  if (!f.empresa) return '<p class="vacio">Elija una empresa en el desplegable de la izquierda para ver sus conciliaciones.</p>';
  const lista = S.conciliaciones
    .filter((c) => c.empresa_id === f.empresa && c.ejercicio === Number(S.ejercicio)
      && (!S.periodo || c.periodo === S.periodo || c.periodo === 'Anual')
      && (!cuentas || cuentas.some((p) => c.cuenta.startsWith(p))))
    .sort((a, b) => a.cuenta.localeCompare(b.cuenta) || a.periodo.localeCompare(b.periodo));
  const desc = lista.filter((c) => estadoConc(c) === 'Descuadre').length;
  const filas = lista.map((c) => {
    const est = estadoConc(c);
    return `<tr class="${est === 'Descuadre' ? 'vencida' : est === 'Cuadra' ? 'fila-ok' : ''}">
      <td>${esc(c.periodo)}</td><td><b>${esc(c.cuenta)}</b></td>
      <td>${esc(c.concepto)}<br><small>${esc(c.fuente)}${c.notas ? ' · ' + esc(c.notas) : ''}</small></td>
      <td class="num">${eur(c.saldo_contable)}</td><td class="num">${eur(c.importe_oficial)}</td>
      <td class="num">${eur(c.diferencia)}</td>
      <td>${est === 'Cuadra' ? '<span class="ok">✔ Cuadra</span>' : est}</td>
      <td class="acciones">${puedeEditar()
        ? `<button class="small" data-act="edit-conc" data-id="${c.id}">Editar</button>
           <button class="small danger" data-act="del-conc" data-id="${c.id}">Borrar</button>` : ''}</td></tr>`;
  }).join('');
  return `<div class="bar">
    <span class="space"></span>
    ${lista.length ? `<span class="chip">${desc ? desc + ' con descuadre' : 'Todo cuadra'}</span>` : ''}
    ${puedeEditar() && f.empresa ? '<button class="primary" data-act="new-conc">Nueva conciliación</button>' : ''}</div>
    ${lista.length ? `<div class="wrap"><table class="tabla"><thead><tr><th>Periodo</th><th>Cuenta</th><th>Concepto</th>
      <th class="num">Saldo contable</th><th class="num">Importe oficial</th><th class="num">Diferencia</th><th>Estado</th><th></th></tr></thead>
      <tbody>${filas}</tbody></table></div>`
      : '<p class="vacio">No hay conciliaciones para esta empresa y ejercicio.</p>'}`;
}

function formConciliacion(c = {}) {
  const plantillas = { '': 'Personalizada' };
  PLANTILLAS.forEach((p, i) => { plantillas['p' + i] = `${p[0]} · ${p[1]}`; });
  openForm(c.id ? 'Editar conciliación' : 'Nueva conciliación', [
    { name: 'plantilla', label: 'Cuenta (plantilla)', type: 'select', options: plantillas, value: '' },
    { name: 'periodo', label: 'Periodo', type: 'select', options: PERIODOS, value: c.periodo },
    { name: 'cuenta', label: 'Cuenta (si es personalizada)', value: c.cuenta },
    { name: 'concepto', label: 'Concepto (si es personalizada)', value: c.concepto },
    { name: 'fuente', label: 'Documento oficial', value: c.fuente },
    { name: 'saldo', label: 'Saldo contable (€)', type: 'number', step: '0.01', value: c.saldo_contable ?? 0 },
    { name: 'oficial', label: 'Importe del documento oficial (€)', type: 'number', step: '0.01', value: c.importe_oficial ?? 0 },
    { name: 'justificada', label: 'Diferencia justificada', type: 'select',
      options: { no: 'No', si: 'Sí (explicada en notas)' }, value: c.justificada ? 'si' : 'no' },
    { name: 'notas', label: 'Notas', type: 'textarea', value: c.notas },
  ], async (v) => {
    const p = v.plantilla ? PLANTILLAS[Number(v.plantilla.slice(1))] : null;
    const cuenta = v.cuenta || p?.[0];
    const concepto = v.concepto || p?.[1];
    if (!cuenta || !concepto) return 'Elija una plantilla o indique cuenta y concepto.';
    const datos = {
      empresa_id: c.empresa_id || S.sel, ejercicio: c.ejercicio ?? Number(S.ejercicio), periodo: v.periodo,
      cuenta, concepto, fuente: nul(v.fuente || p?.[2] || ''),
      saldo_contable: parseFloat(v.saldo) || 0, importe_oficial: parseFloat(v.oficial) || 0,
      justificada: v.justificada === 'si', notas: nul(v.notas),
    };
    const q = c.id ? db.from('conciliaciones').update(datos).eq('id', c.id) : db.from('conciliaciones').insert(datos);
    const { error } = await q;
    if (error) return error.message;
    await cargar(); render();
  });
}

// Fechas orientativas para año natural; no ajusta fines de semana ni festivos. Revisar.
function calendarioEstandar(ej) {
  const y1 = ej + 1;
  const o = [];
  for (const [p, d] of [['1T', `${ej}-04-20`], ['2T', `${ej}-07-20`], ['3T', `${ej}-10-20`], ['4T', `${y1}-01-20`]]) {
    o.push(['fiscal', 'Modelo 303 IVA', `${ej}-${p}`, p === '4T' ? `${y1}-01-30` : d]);
    o.push(['fiscal', 'Modelo 111 Retenciones trabajo y profesionales', `${ej}-${p}`, d]);
    o.push(['fiscal', 'Modelo 115 Retenciones alquileres', `${ej}-${p}`, d]);
  }
  o.push(
    ['fiscal', 'Modelo 190 Resumen anual retenciones', `${ej}`, `${y1}-01-31`],
    ['fiscal', 'Modelo 390 Resumen anual IVA', `${ej}`, `${y1}-01-30`],
    ['fiscal', 'Modelo 347 Operaciones con terceros', `${ej}`, `${y1}-02-28`],
    ['fiscal', 'Modelo 200 Impuesto sobre Sociedades', `${ej}`, `${y1}-07-25`],
    ['contable', 'Formulación de cuentas anuales', `${ej}`, `${y1}-03-31`],
    ['contable', 'Aprobación de cuentas por la Junta', `${ej}`, `${y1}-06-30`],
    ['mercantil', 'Legalización de libros contables', `${ej}`, `${y1}-04-30`],
    ['mercantil', 'Depósito de cuentas anuales en el Registro Mercantil', `${ej}`, `${y1}-07-30`],
  );
  for (let m = 1; m <= 12; m++) {
    o.push(['laboral', 'Seguros Sociales (RLC/RNT)', `${ej}-${pad(m)}`, `${ej}-${pad(m)}-${pad(new Date(ej, m, 0).getDate())}`]);
  }
  return o;
}

function formCalendario() {
  openForm('Calendario estándar de obligaciones', [
    { name: 'empresa_id', label: 'Empresa', type: 'select', options: empOpts(), value: S.sel },
    { name: 'ejercicio', label: 'Ejercicio (año natural)', type: 'number', value: S.ejercicio, required: true },
  ], async (v) => {
    const ej = parseInt(v.ejercicio, 10);
    if (!ej) return 'Ejercicio no válido.';
    const existentes = new Set(S.obligaciones.filter((o) => o.empresa_id === v.empresa_id).map((o) => `${o.nombre}|${o.periodo}`));
    const filas = calendarioEstandar(ej)
      .filter(([, nombre, periodo]) => !existentes.has(`${nombre}|${periodo}`))
      .map(([area, nombre, periodo, vencimiento]) => ({ empresa_id: v.empresa_id, area, nombre, periodo, vencimiento, estado: 'pendiente' }));
    if (!filas.length) return 'Ese calendario ya existe para la empresa.';
    const { error } = await db.from('obligaciones').insert(filas);
    if (error) return error.message;
    await cargar(); render();
  });
}

// Bloques 1 y 2 (ver modulos.js): se añaden a las pestañas ya definidas.
const M = crearModulos({ db, S, esc, opts, openForm, fmt, render, cargar, eur, empNombre, PERIODOS, logoHtml, idxEmp, nombreEmp });
Object.assign(TABS, M.tabs);
Object.assign(TABS, crearCopia({ db, S, esc, render }).tabs); // Copia de seguridad (bloque 11): pestaña nueva, solo administradores
Object.assign(TABS, crearTareas({ esc, render }).tabs); // Tareas programadas (bloque 11): pestaña nueva, solo administradores
Object.assign(TABS, crearLanzar({ S, esc, render }).tabs); // Ejecutar tareas ahora (bloque 11): pestaña nueva, solo administradores
// Explicaciones por línea (💬) en las conciliaciones y dossier PDF con todas ellas
activarSubrayadoManual({ S, db }); // artículos de la ley en columnas y subrayado propio
Object.assign(TABS, crearExplicaciones({ S, db, esc, render, root, TABS, conc: CONC_TABS, dossierTabs: () => [...GRUPOS.find((g) => g[0].startsWith('8.'))[1].filter((id) => id !== 'explic'), 'chklib', 'vies', 'camblib', 'plazoded', 'devol'], puede: puedeEditar, esAdmin }).tabs);
Object.assign(TABS, crearReglas({ S, db, esc, render, empresa: () => S.empresas.find((e) => e.id === S.sel), puede: puedeEditar, tituloTab: (id) => TABS[id]?.[0] ?? id, esConciliacion: (id) => CONC_TABS.has(id) }).tabs);
Object.assign(TABS, crearHistorial({ db, S, esc, render, empNombre }).tabs); // Historial de cambios (bloque 11): pestaña nueva, solo administradores

// Buscador de pestañas (Ctrl+K)
// Se busca por nombre, descripción o bloque (valen varias palabras en cualquier orden); flechas para moverse e Intro para abrir.
function paleta() {
  if (document.querySelector('dialog.paleta')) return;
  const d = document.createElement('dialog');
  d.className = 'paleta';
  d.innerHTML = '<form class="form"><h3>Buscar pantalla</h3><input id="q" aria-label="Buscar pantalla" placeholder="p. ej. 303, SII emitidas, socios…" autocomplete="off"><div class="pal"></div><p class="hint">Flechas para elegir · Intro para abrir · Esc para cerrar</p></form>';
  document.body.append(d);
  const q = d.querySelector('#q'), lista = d.querySelector('.pal');
  const sinAcento = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const bloques = new Map(gruposVisibles().flatMap((g) => g.ids.map((id) => [id, g.tit.replace(/^\d+\.-\s*/, '')])));
  let elegida = 0;
  const pinta = () => {
    const palabras = sinAcento(q.value).split(/\s+/).filter(Boolean);
    // primero las que coinciden en el nombre
    const nota = ([id, t]) => (palabras.every((p) => sinAcento(t[0]).includes(p)) ? 0 : 1) + (bloques.has(id) ? 0 : 2);
    const r = Object.entries(TABS).filter(([id, t]) => (!t[3] || esAdmin()) && (!t[4] || t[4]())
      && palabras.every((p) => sinAcento(`${t[0]} ${t[1]} ${bloques.get(id) ?? ''} ${id}`).includes(p)))
      .sort((a, b) => nota(a) - nota(b)).slice(0, 30);
    elegida = Math.max(0, Math.min(elegida, r.length - 1));
    lista.innerHTML = r.map(([id, t], i) => `<button type="button" class="pal-op" data-ir="${id}"${i === elegida ? ' aria-current="true" style="background:#e1f5ee"' : ''}><b>${esc(t[0])}</b><small>${esc([bloques.get(id), t[1]].filter(Boolean).join(' · '))}</small></button>`).join('')
      || '<p class="vacio">Sin resultados</p>';
    lista.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  };
  const ir = (id) => { S.tab = id; S.grp = -1; d.close(); render(); };
  q.oninput = () => { elegida = 0; pinta(); };
  lista.onclick = (ev) => { const b = ev.target.closest('[data-ir]'); if (b) ir(b.dataset.ir); };
  q.onkeydown = (ev) => {
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); elegida += ev.key === 'ArrowDown' ? 1 : -1; pinta(); }
    if (ev.key === 'Enter') { ev.preventDefault(); const b = lista.querySelector('[aria-current]'); if (b) ir(b.dataset.ir); }
  };
  d.onclose = () => d.remove();
  d.querySelector('form').onsubmit = (ev) => ev.preventDefault();
  pinta(); d.showModal(); q.focus();
}
document.addEventListener('keydown', (ev) => {
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k' && S.perfil?.activo) { ev.preventDefault(); paleta(); }
});

// ---------- Eventos ----------
root.addEventListener('click', (ev) => {
  const fuera = (S.menu && !ev.target.closest('.sel')) || (S.grp >= 0 && !menuNuevo() && !ev.target.closest('.tabs-wrap, .bl-wrap'));
  if (fuera) { S.menu = false; if (!ev.target.closest('.tabs-wrap, .bl-wrap') && !menuNuevo()) S.grp = -1; render(); }
  const dz = ev.target.closest('.dropzone');
  if (dz && ev.target.tagName !== 'INPUT') return void dz.querySelector('input').click();
  const filaEsc = ev.target.closest('tr[data-act="m-rg-escsel"]'); // lista de escrituras: un clic en la fila elige esa escritura (el visor y los datos pasan a ser los suyos)
  if (filaEsc && !ev.target.closest('button,input,select,textarea,a')) return void M.accion(filaEsc.dataset);
  if (ev.target.closest('.logo-aside') || (porModulos() && ev.target.closest('header.doc .logo-prog'))) { S.tab = 'ini'; S.grp = -1; return render(); }
  const ds = ev.target.closest('[data-duasel]');
  if (ds && !ev.target.closest('button,input,select')) return void M.duaSeleccionar(ds.dataset.duasel, ev.detail);
  const ir = ev.target.closest('[data-ir]');
  if (ir && !ev.target.closest('button')) { S.tab = ir.dataset.ir; S.grp = -1; return render(); }
  const t = ev.target.closest('button');
  if (!t) return;
  if (t.dataset.talin !== undefined) { // alineación del texto de las píldoras del bloque abierto
    const gs = gruposVisibles(), g = gs.find((x) => x.i === S.grp) ?? gs.find((x) => x.ids.includes(S.tab));
    if (g) { (TP[g.i] ??= {}).a = t.dataset.talin; tpGuarda(); render(); }
    return;
  }
  if (t.dataset.zoom === 'ancho' || t.dataset.zoom === 'pantalla') { // ajustar a pantalla (si ya estaba puesto, se quita)
    if (S.ajustes[S.tab] === t.dataset.zoom) { delete S.ajustes[S.tab]; delete S.zAuto[S.tab]; } else S.ajustes[S.tab] = t.dataset.zoom;
    try { localStorage.setItem('zoom-ajuste', JSON.stringify(S.ajustes)); } catch { /* sin almacenamiento */ }
    return render();
  }
  if (t.dataset.zoom !== undefined) {
    if (S.ajustes[S.tab]) { delete S.ajustes[S.tab]; delete S.zAuto[S.tab]; try { localStorage.setItem('zoom-ajuste', JSON.stringify(S.ajustes)); } catch { /* sin almacenamiento */ } } // tocar − / + / % quita el ajuste automático
    const z = t.dataset.zoom === '0' ? 1 : zoomDe() + (t.dataset.zoom === '+' ? 0.1 : -0.1), v = Math.min(2, Math.max(0.5, Math.round(z * 10) / 10));
    if (v === 1) delete S.zooms[S.tab]; else S.zooms[S.tab] = v;
    try { localStorage.setItem('zoom-pestanas', JSON.stringify(S.zooms)); } catch { /* sin almacenamiento */ }
    return render();
  }
  if (t.dataset.forma !== undefined) {
    const [k, op] = [t.dataset.forma[0], t.dataset.forma.slice(1)], f = { ...formaDe() };
    if (k === 'w') f.w = op === '0' ? 1200 : f.w + (op === '+' ? 100 : -100); else f.t = op === '0' ? 1 : Math.round((f.t + (op === '+' ? 0.1 : -0.1)) * 10) / 10;
    if (f.w === 1200 && f.t === 1 && !f.c1 && !f.c2 && !f.c3) delete S.formas[S.tab]; else S.formas[S.tab] = f;
    try { localStorage.setItem('forma-modelos', JSON.stringify(S.formas)); } catch { /* sin almacenamiento */ }
    return render();
  }
  if (t.dataset.act === 'menu') { S.menu = !S.menu; return render(); }
  if (t.dataset.sel !== undefined) { S.sel = t.dataset.sel; S.menu = false; return render(); }
  if (t.dataset.mod !== undefined) { S.mod = { i: Number(t.dataset.mod), tab: S.tab }; return refrescarTabs(); }
  if (t.dataset.grp !== undefined) { S.grp = Number(t.dataset.grp); return refrescarTabs(); }
  if (t.id === 'out') { limpiarCache(); try { localStorage.removeItem('cg-cache-uid'); } catch { /* sin almacenamiento */ } return void db.auth.signOut(); }
  if (t.dataset.tab) { S.tab = t.dataset.tab; S.grp = -1; return render(); }
  if (t.dataset.act?.startsWith('m-')) return void M.accion(t.dataset);
  const id = t.dataset.id;
  const acciones = {
    'new-emp': () => formEmpresa(),
    'edit-emp': () => formEmpresa(S.empresas.find((e) => e.id === id)),
    'emp-logodel': () => { const e = S.empresas.find((x) => x.id === id); const { logo, ...resto } = e?.datos ?? {}; return e && guardarEmpDatos(e, resto); },
    'del-emp': () => confirm('¿Borrar la empresa y TODAS sus obligaciones?') && run(db.from('empresas').delete().eq('id', id)),
    'new-obl': () => formObligacion({ area: AREA_TAB[S.tab] }),
    'edit-obl': () => formObligacion(S.obligaciones.find((o) => o.id === id)),
    'del-obl': () => confirm('¿Borrar la obligación?') && run(db.from('obligaciones').delete().eq('id', id)),
    calendario: () => formCalendario(),
    inicio: () => { S.tab = 'ini'; S.grp = -1; render(); },
    buscar: () => paleta(),
    plegar: () => { try { localStorage.setItem('cg-menu', menuPlegado() ? '' : 'plegado'); } catch { /* sin almacenamiento */ } render(); },
    'new-conc': () => formConciliacion({ periodo: S.periodo || '1T' }),
    'edit-conc': () => formConciliacion(S.conciliaciones.find((c) => c.id === id)),
    'del-conc': () => confirm('¿Borrar la conciliación?') && run(db.from('conciliaciones').delete().eq('id', id)),
    'new-user': () => formUsuario(),
    asig: () => formAsignar(id),
  };
  acciones[t.dataset.act]?.();
});

// Medidor de subida (botonera izquierda, encima del usuario): % de archivos ya procesados, en tiempo real.
// Se envuelve la lista de archivos: cada vez que el proceso pasa al siguiente archivo, el anterior cuenta como hecho.
const PROG = { total: 0, hecho: 0, activo: false, n: 0 };
function progHtml() {
  if (!PROG.activo) return '';
  const pc = PROG.total ? Math.round((PROG.hecho / PROG.total) * 100) : 100;
  return `<div class="prog-t">${PROG.hecho >= PROG.total ? '✔ Archivos procesados' : `Procesando ${Math.min(PROG.hecho + 1, PROG.total)} de ${PROG.total}`} · <b>${pc} %</b></div><div class="prog-b"><i style="width:${pc}%"></i></div>`;
}
const pintarProg = () => { const el = document.getElementById('progSub'); if (el) el.innerHTML = progHtml(); };
async function conProgreso(fn, files) {
  const base = [...files], arr = [...base], n = ++PROG.n;
  PROG.total = base.length; PROG.hecho = 0; PROG.activo = true; pintarProg();
  const it = function* () { for (const f of base) { yield f; PROG.hecho++; pintarProg(); } };
  arr[Symbol.iterator] = it;
  arr.entries = function* () { let k = 0; for (const f of it()) yield [k++, f]; };
  try { return await fn(arr); } finally { PROG.hecho = PROG.total; pintarProg(); setTimeout(() => { if (PROG.n === n) { PROG.activo = false; pintarProg(); } }, 3000); }
}

root.addEventListener('change', (ev) => {
  const t = ev.target;
  if (t.dataset?.menuvista !== undefined) { try { localStorage.setItem('cg-organizacion', t.dataset.menuvista); } catch { /* sin almacenamiento */ } S.mod = null; return render(); }
  if (t.dataset?.letra !== undefined) { try { localStorage.setItem('imp-letra', t.dataset.letra); } catch { /* sin almacenamiento */ } aplicarLetra(); return render(); }
  if (t.dataset?.tipoano) return void guardarTipoAnio(t.dataset.tipoano, t.value);
  if (t.id === 'carpetaIn') { const fs = [...t.files]; t.value = ''; return void conProgreso(M.cargarPdfs, fs); }
  if (t.dataset.fc) return void M.setFc(t.dataset.fc, t.value);
  if (t.dataset.prs) return void M.guardarPrs(t.dataset.prs, t.value);
  if (t.dataset.nom) return void M.guardarNom(t.dataset.nom, t.value);
  if (t.dataset.cta) return void M.cta(t.dataset.cta, t.dataset.id, t.type === 'checkbox' ? (t.dataset.v ? (t.checked ? t.dataset.v : '') : (t.checked ? '1' : '0')) : t.value);
  if (t.dataset.siifil) return void M.siiFiltro(t.dataset.siifil, t.value);
  if (t.dataset.siitodos) return void M.siiTodosSet(t.dataset.siitodos, t.checked);
  if (t.dataset.fce) return void M.editarFc(t.dataset.fce, t.value);
  if (t.dataset.fcnv) return void M.fcNvCampo(t.dataset.fcnv, t.value);
  if (t.dataset.sie) return void M.editarSii(t.dataset.sie, t.value);
  if (t.dataset.csscta !== undefined) return void M.setCssCta(t.value);
  if (t.dataset.duames !== undefined) return void M.setDuaMes(t.value);
  if (t.dataset.duaanio !== undefined) return void M.setDuaAnio(t.value);
  if (t.dataset.duacampo) return void M.duaCampo(t.dataset.duacampo, t.value);
  if (t.dataset.ilver !== undefined) return void M.setIlVer(t.value);
  if (t.dataset.il) return void M.guardarIl(t.dataset.il, t.value);
  if (t.dataset.lt) return void M.setLt(t.dataset.lt, t.checked);
  if (t.dataset.nomasiento !== undefined) return void M.guardarNomAsiento(t.value);
  if (t.dataset.nomasmes !== undefined) return void M.setNomAsMes(t.value);
  if (t.dataset.calanio !== undefined) return void M.calSetAnio(t.value);
  if (t.dataset.ltmodo) return void M.setLtModo(t.dataset.ltmodo, t.value);
  if (t.dataset.ltfreq) return void M.setLtFreq(t.dataset.ltfreq, t.value);
  if (t.dataset.pgmes !== undefined) return void M.setPgMes(t.value);
  if (t.dataset.pgman) return void M.setPgMan(t.dataset.pgman, t.value);
  if (t.dataset.pgest) return void M.setPgEst(t.dataset.pgest, t.value);
  if (t.dataset.calfemp !== undefined) return void M.setCalEmp(t.checked);
  if (t.dataset.ntver !== undefined) return void M.setNtVer(t.value);
  if (t.dataset.nt) return void M.guardarNt(t.dataset.nt, t.value);
  if (t.dataset.cmgmod !== undefined) return void M.setCmgMod(t.value);
  if (t.dataset.liqver !== undefined) return void M.setLiqVer(t.value);
  if (t.dataset.d365auto !== undefined) return void M.d365Auto(t.checked);
  if (t.dataset.d365liq !== undefined) return void M.toggleLiqIva(t.dataset.d365liq);
  if (t.dataset.empf) return void guardarEmpCampo(t.dataset.empf, t.value);
  if (t.dataset.emplogo) { const f = t.files[0]; t.value = ''; return void subirLogo(t.dataset.emplogo, f); }
  if (t.dataset.asib) return void M.asiCampo(t.dataset.asib, t.value);
  if (t.dataset.asip) return void M.asiPrevCampo(t.dataset.asip, t.value);
  if (t.dataset.retclave) return void M.guardarRetClave(t.dataset.retclave, t.value);
  if (t.dataset.prsver !== undefined) return void M.setPrsVer(t.value);
  if (t.dataset.man) return void M.guardarMan303(t.dataset.man, t.value);
  if (t.dataset.iban !== undefined) return void M.guardarIban(t.value);
  if (t.dataset.rectif !== undefined) return void M.setRectif(t.checked);
  if (t.dataset.dzkind) { const fs = [...t.files]; t.value = ''; return void conProgreso((a) => M.subirComo(t.dataset.dzkind, a), fs); }
  if (t.id === 'aeatIn') { const fs = [...t.files]; t.value = ''; return void conProgreso(M.cargarPdfs, fs); }
  if (t.id === 'archIn') { const fs = [...t.files]; t.value = ''; return void conProgreso(M.subirArchivos, fs); }
  if (t.dataset.glob) {
    S[t.dataset.glob] = t.dataset.glob === 'ejercicio' ? (parseInt(t.value, 10) || S.ejercicio) : t.value;
    return render();
  }
  if (t.dataset.filtro) { S.filtro[t.dataset.filtro] = t.value; return render(); }
  if (t.dataset.estado) return void run(db.from('obligaciones').update({ estado: t.value }).eq('id', t.dataset.estado));
  if (t.dataset.rol) return void run(db.from('profiles').update({ rol: t.value }).eq('id', t.dataset.rol));
  if (t.dataset.activo) return void run(db.from('profiles').update({ activo: t.checked }).eq('id', t.dataset.activo));
});

// Buscador de facturas: filtra mientras se escribe
let tFq;
root.addEventListener('input', (ev) => {
  if (ev.target.dataset.fqf !== undefined) { const k = ev.target.dataset.fqf, v = ev.target.value; clearTimeout(tFq); tFq = setTimeout(() => M.buscarFcCampo(k, v), 250); return; }
  if (ev.target.dataset.fq === undefined) return;
  const v = ev.target.value;
  clearTimeout(tFq);
  tFq = setTimeout(() => M.buscarFc(v), 200); // con miles de filas, se espera a que pares de escribir
});

// Soltar PDF sobre la franja punteada de datos censales
// Menú de bloques: al pasar el ratón por un bloque se abre su panel (superpuesto, sin mover nada); al salir se cierra
// Pestañas de la vista nueva: arrastrar el borde derecho cambia el ancho y el inferior el tamaño del texto, de todas las pestañas del bloque
let tpArr = null, tpUlt = 0;
root.addEventListener('mousedown', (ev) => {
  const h = ev.target.closest?.('[data-tprz]'); if (!h) return;
  ev.preventDefault(); const el = h.closest('.tpills'), i = Number(el.dataset.g), c = tpCfg(i);
  tpArr = { i, k: h.dataset.tprz, x: ev.clientX, y: ev.clientY, w: c.w ?? h.closest('.tpill').offsetWidth, t: c.t, el };
});
document.addEventListener('mousemove', (ev) => {
  if (!tpArr) return;
  const a = tpArr, c = (TP[a.i] ??= {});
  if (a.k === 'w') c.w = Math.round(Math.min(560, Math.max(110, a.w + ev.clientX - a.x)));
  else c.t = Math.round(Math.min(2.4, Math.max(0.7, a.t + (ev.clientY - a.y) / 120)) * 100) / 100;
  if (a.k === 'w') { a.el.classList.add('fijo'); a.el.style.setProperty('--pw', `${tpCfg(a.i).w}px`); }
  a.el.style.setProperty('--pt', tpCfg(a.i).t);
});
document.addEventListener('mouseup', () => { if (!tpArr) return; tpArr = null; tpUlt = Date.now(); tpGuarda(); alinearPanel(); });
root.addEventListener('click', (ev) => { if (ev.target.closest?.('[data-tprz]') || Date.now() - tpUlt < 350) { ev.stopImmediatePropagation(); ev.preventDefault(); } }, true); // soltar tras arrastrar no abre la pestaña
root.addEventListener('dblclick', (ev) => {
  const h = ev.target.closest?.('[data-tprz]'); if (!h) return;
  const i = Number(h.closest('.tpills').dataset.g); if (TP[i]) { delete TP[i][h.dataset.tprz]; tpGuarda(); } refrescarTabs();
});
// Ctrl+V sobre el recuadro de Entrada Información: captura de pantalla o texto copiado de Excel
root.addEventListener('paste', (ev) => { if (ev.target.closest?.('[data-asipega]')) M.asiPegar(ev); });
root.addEventListener('dragover', (ev) => { const dz = ev.target.closest('.dropzone'); if (dz) { ev.preventDefault(); dz.classList.add('over'); } });
root.addEventListener('dragleave', (ev) => ev.target.closest?.('.dropzone')?.classList.remove('over'));
root.addEventListener('drop', (ev) => {
  const dz = ev.target.closest('.dropzone');
  if (!dz) return;
  ev.preventDefault();
  const fs = [...ev.dataTransfer.files];
  return void (dz.dataset.kind ? conProgreso((a) => M.subirComo(dz.dataset.kind, a), fs) : conProgreso(M.cargarPdfs, fs));
});

// Ancho de las columnas de casillas de los formularios de los modelos: se arrastra el borde derecho de la columna (en la separación entre casillas); doble clic = anchos originales
const colForma = (ev) => {
  const row = ev.target.closest?.('.f-row'); if (!row || row.classList.contains('l1')) return null;
  for (const n of [1, 2, 3]) {
    const c = row.querySelector(`:scope > .c${n}`); if (!c) continue;
    const r = c.getBoundingClientRect(), sig = row.querySelector(`:scope > .c${n + 1}`), limite = sig ? sig.getBoundingClientRect().left : r.right + 16;
    if (ev.clientX >= r.right - 3 && ev.clientX < limite && ev.clientX <= r.right + 16) return { row, n, c };
  }
  return null;
};
const escalaForma = (el) => { const s = document.createElement('div'); s.style.cssText = 'position:absolute;visibility:hidden;width:100px;height:1px'; el.appendChild(s); const z = s.getBoundingClientRect().width / 100; s.remove(); return Number.isFinite(z) && z > 0 ? z : 1; };
root.addEventListener('mousemove', (ev) => { if (!document.body.classList.contains('fr-arrastrando')) document.body.classList.toggle('fr-borde', !!colForma(ev)); });
root.addEventListener('mousedown', (ev) => {
  if (ev.button !== 0) return;
  const h = colForma(ev); if (!h) return;
  ev.preventDefault();
  const z = escalaForma(h.row), w0 = h.c.getBoundingClientRect().width / z, x0 = ev.clientX, caja = h.row.closest('.f303') ?? h.row, k = `c${h.n}`;
  let w = Math.round(w0);
  document.body.classList.add('fr-arrastrando');
  const mover = (e) => { w = Math.max(70, Math.round(w0 + (e.clientX - x0) / z)); caja.style.setProperty(`--fc${h.n}`, `${w}px`); };
  const soltar = () => {
    document.removeEventListener('mousemove', mover); document.removeEventListener('mouseup', soltar);
    document.body.classList.remove('fr-arrastrando', 'fr-borde');
    S.formas[S.tab] = { ...formaDe(), [k]: w };
    try { localStorage.setItem('forma-modelos', JSON.stringify(S.formas)); } catch { /* sin almacenamiento */ }
  };
  document.addEventListener('mousemove', mover); document.addEventListener('mouseup', soltar);
});
root.addEventListener('dblclick', (ev) => {
  if (!colForma(ev)) return;
  ev.preventDefault();
  const f = { ...formaDe() }; delete f.c1; delete f.c2; delete f.c3;
  if (f.w === 1200 && f.t === 1) delete S.formas[S.tab]; else S.formas[S.tab] = f;
  try { localStorage.setItem('forma-modelos', JSON.stringify(S.formas)); } catch { /* sin almacenamiento */ }
  root.querySelectorAll('.f303').forEach((b) => ['--fc1', '--fc2', '--fc3'].forEach((v) => b.style.removeProperty(v)));
  render();
});

boot();

// ---- Filtros de Emitidas/Recibidas: ancho ajustable arrastrando el borde derecho de cada campo (se recuerda en el navegador) ----
(() => {
  const BORDE = 9;
  const enBorde = (e) => { const el = e.target?.closest?.('.fc-una [data-fw]'); if (!el) return null; const r = el.getBoundingClientRect(); return e.clientX >= r.right - BORDE && e.clientX <= r.right + 2 ? el : null; };
  document.addEventListener('mousemove', (e) => { if (e.buttons) return; const el = e.target?.closest?.('.fc-una [data-fw]'); if (el) el.style.cursor = enBorde(e) ? 'col-resize' : ''; }, true);
  document.addEventListener('mousedown', (e) => {
    const el = enBorde(e); if (!el) return;
    e.preventDefault(); e.stopPropagation();
    const x0 = e.clientX, w0 = el.getBoundingClientRect().width;
    const mueve = (m) => { const w = Math.max(40, Math.round(w0 + m.clientX - x0)); el.style.flex = 'none'; el.style.width = w + 'px'; };
    const suelta = () => {
      document.removeEventListener('mousemove', mueve, true); document.removeEventListener('mouseup', suelta, true);
      try { const fw = JSON.parse(localStorage.getItem('fcw-v1') || '{}'); fw[el.dataset.fw] = Math.round(el.getBoundingClientRect().width); localStorage.setItem('fcw-v1', JSON.stringify(fw)); } catch { /* sin almacenamiento */ }
    };
    document.addEventListener('mousemove', mueve, true); document.addEventListener('mouseup', suelta, true);
  }, true);
})();
