// Vista «Por módulos» (se elige en Administración › Vistas): módulos arriba, pestañas a la izquierda y subpestañas sobre el contenido.
// Solo cambia el menú: cada botón abre la misma pantalla de siempre. La vista «Por bloques» sigue igual.
// Fuera de esta vista a petición del usuario (siguen en «Por bloques» y en Ctrl+K): envio, otros, leyask, hist y mod390c.
// Cada pestaña: [nombre, [id de pantalla | [nombre del subgrupo, [ids]]]]
export const MODULOS = [
  ['Agencia Tributaria', [
    ['Datos identificativos censales', ['it']],
    ['Retenciones', ['r111', 'r115', 'r123']],
    ['Impuestos presentados', ['pres']],
    ['Liquidaciones pendientes de presentar', ['liq']],
    ['Calendario fiscal', ['calf', 'avisos', 'plazoded', 'chkf']],
    ['IVA diferido', ['dua', ['CBAM', ['cbamimp', 'cbaminst', 'cbamemi', 'cbamedua', 'cbamcalc', 'cbamaut', 'cbaminf', 'cbamcal', 'cbamdoc']]]],
    ['Umbrales', ['umbr']],
    ['Autoliquidaciones', ['mod111', 'mod115', 'mod123', 'mod200', 'mod202', 'mod303', 'mod349', 'mod583', 'mod592', 'moda22']],
    ['Informativas', ['mod232', 'modintra', 'mod180', 'mod190', 'mod193', 'mod390', 'mod347']],
    ['Libros agregados IVA', ['siie', 'siir', 'siiplazo']],
    ['Notificaciones', ['notif', 'reqres']],
    ['Liquidaciones tributarias', ['lt', 'devol']],
  ]],
  ['Seguridad Social', [
    ['Nóminas', ['nom']],
    ['Nóminas mes en curso', ['nommes']],
    ['Control de nóminas', ['cnom']],
    ['Obligaciones laborales', ['ssobl']],
  ]],
  ['Administración', [
    ['Cuadro de mando del grupo', ['cmg']],
    ['Pagos domiciliados impuestos', ['venc']],
    ['Escrituras - Notaría', ['rmesc']],
    ['Entrada información', ['asi']],
    ['Archivos documentación', ['rev']],
    ['Info empresa', ['opemp', 'ficha', 'chk']],
    ['Documentación oficial', ['leyiva', 'leyrfac', 'leyexen', 'leyrev', 'leyfac']],
    ['Configuración', ['vistas', 'usuarios', 'copia', 'tareas', 'lanzar', 'reglas']],
    ['Certificado de retenciones', ['certret']],
    ['Cierre del mes', ['cierre', 'exped']],
    ['NIF-IVA europeos (VIES)', ['vies']],
    ['Impuestos locales', ['iloc']],
  ]],
  ['Contabilidad', [
    ['Cuentas contables', ['c4650', 'c4700', 'c4709', 'c472000', 'c472200', 'c472201', 'c473000', 'c473001', 'c473002', 'c473003', 'c473004', 'c4730', 'c4745', 'c4750', 'c475010', 'c47511', 'c47512', 'c47513', 'c47514', 'c4752', 'c4760', 'c477000', 'c6400', 'c6420', 'c6310']],
    ['Libros IVA', ['fe', 'fr', 'camblib']],
    ['Estados financieros', ['bsit', 'pyg', 'bss', 'tef']],
    ['Clientes', ['cli']],
    ['Proveedores', ['prov', 'tprov']],
  ]],
  ['Registro Mercantil', [
    ['Info', ['dreg', 'trl', 'acc', 'rmobl']],
    ['Cuentas anuales', ['rmca', 'ca']],
    ['Libros', ['rmactas', 'rmsocios', 'rmlibros']],
  ]],
  ['Auditoría', [
    ['Conciliaciones fiscales', ['au111', 'au115', 'au123', 'au303', 'c200', 'c202', 'c583', 'c592', 'concsiie', 'concsiir', 'c349i', 'c232']],
    ['Conciliaciones contables', ['conc', 'civa', 'ivadif', 'cruce', 'espejo', 'c631', 'cva']],
    ['Conciliaciones laborales', ['cssoc']],
    ['Análisis', ['adif', 'explic', 'cis', 'concall', 'chklib']],
  ]],
];
// Aspecto de cada módulo en la barra de arriba (mismo orden que MODULOS): [icono, color, fondo, qué contiene]
const ASPECTO = [['🏛️', '#1d4ed8', '#e8efff', 'IVA · retenciones · Sociedades'], ['👥', '#0f766e', '#e0f5f2', 'Nóminas y cotizaciones'],
  ['🗂️', '#7c3aed', '#f1eafe', 'Pagos · documentos · empresa'], ['📒', '#b45309', '#fdf0dc', 'Cuentas · libros · estados'],
  ['📜', '#be123c', '#ffe8ee', 'Cuentas anuales y libros'], ['🔎', '#3b6d11', '#e9f5da', 'Conciliaciones y análisis']];
// Iconos de línea de las pestañas de la izquierda (trazos SVG en 24×24)
const T = {
  ficha: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M6 16c1-3 5-3 6 0M14 10h4M14 14h4"/>',
  porciento: '<path d="M19 5 5 19"/><circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/>',
  hecho: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  reloj: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  calendario: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  barco: '<path d="M3 17c3 3 6-2 9 0s6 3 9 0M5 14l1-5h12l1 5M12 9V4"/>',
  barras: '<path d="M4 20h16M6 20v-6M12 20V5M18 20v-9"/>',
  calculadora: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h1M12 12h1M16 12h0M8 16h1M12 16h1M16 16h0"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.1"/>',
  libro: '<path d="M4 5c3-1 6 0 8 2 2-2 5-3 8-2v13c-3-1-6 0-8 2-2-2-5-3-8-2zM12 7v13"/>',
  campana: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>',
  euro: '<path d="M17 6a7 7 0 1 0 0 12M4 10h9M4 14h8"/>',
  documento: '<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"/>',
  carpeta: '<path d="M3 6h6l2 2h10v11H3z"/>',
  personas: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-4 3-6 6-6s6 2 6 6M16 5a3 3 0 0 1 0 6M18 14c2 1 3 3 3 6"/>',
  subir: '<path d="M12 16V4M7 9l5-5 5 5M4 15v5h16v-5"/>',
  edificio: '<path d="M5 21V4h10v17M15 9h4v12M3 21h18M8 8h4M8 12h4M8 16h4"/>',
  ajustes: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  globo: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  escudo: '<path d="M12 3 5 6v6c0 5 4 8 7 9 3-1 7-4 7-9V6zM9 12l2 2 4-4"/>',
  lupa: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>',
};
const ICONO = {
  'Datos identificativos censales': T.ficha, Retenciones: T.porciento, 'Impuestos presentados': T.hecho, 'Liquidaciones pendientes de presentar': T.reloj,
  'Calendario fiscal': T.calendario, 'IVA diferido': T.barco, Umbrales: T.barras, Autoliquidaciones: T.calculadora, Informativas: T.info, 'Libros agregados IVA': T.libro,
  Notificaciones: T.campana, 'Liquidaciones tributarias': T.euro,
  'Nóminas': T.euro, 'Nóminas mes en curso': T.calendario, 'Control de nóminas': T.hecho, 'Obligaciones laborales': T.escudo,
  'Cuadro de mando del grupo': T.barras, 'Pagos domiciliados impuestos': T.euro, 'Escrituras - Notaría': T.documento, 'Entrada información': T.subir, 'Archivos documentación': T.carpeta,
  'Info empresa': T.edificio, 'Documentación oficial': T.libro, 'Configuración': T.ajustes, 'Certificado de retenciones': T.porciento, 'Cierre del mes': T.calendario,
  'NIF-IVA europeos (VIES)': T.globo, 'Impuestos locales': T.edificio,
  'Cuentas contables': T.calculadora, 'Libros IVA': T.libro, 'Estados financieros': T.barras, Clientes: T.personas, Proveedores: T.personas,
  Info: T.info, 'Cuentas anuales': T.documento, Libros: T.libro,
  'Conciliaciones fiscales': T.escudo, 'Conciliaciones contables': T.hecho, 'Conciliaciones laborales': T.personas, 'Análisis': T.lupa,
};
const icono = (n) => `<i class="mico" aria-hidden="true"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONO[n] ?? T.documento}</svg></i>`;
export const idsDe = (items) => items.flatMap((x) => (Array.isArray(x) ? x[1] : [x]));

// Pintado del menú. S.mod = módulo que se está mirando sin haber cambiado de pantalla (deja de valer al abrir otra).
export function crearVistaModulos({ S, TABS, esc, visible }) {
  const mapa = () => MODULOS.map(([nombre, pest], i) => ({ i, nombre, pest: pest.map(([n, items]) => ({
    n, items: items.map((x) => (Array.isArray(x) ? { n: x[0], ids: x[1].filter(visible) } : visible(x) ? { id: x } : null)).filter((x) => x && (x.id || x.ids.length)),
  })).map((p) => ({ ...p, ids: p.items.flatMap((x) => (x.id ? [x.id] : x.ids)) })).filter((p) => p.ids.length) })).filter((m) => m.pest.length);
  const donde = () => {
    const ms = mapa(), propio = ms.find((m) => m.pest.some((p) => p.ids.includes(S.tab)));
    const mod = (S.mod?.tab === S.tab && ms.find((m) => m.i === S.mod.i)) || propio || ms[0];
    return { ms, mod, pest: mod.pest.find((p) => p.ids.includes(S.tab)) };
  };
  const corto = (id) => TABS[id][0].replace(/^Cuenta /, '');
  const boton = (id) => `<button class="msub${id === S.tab ? ' on' : ''}" data-tab="${id}" title="${esc(`${TABS[id][0]} · ${TABS[id][1]}`)}">${esc(corto(id))}</button>`;
  function izquierda() {
    const { mod, pest } = donde();
    return `<nav class="bl-wrap"><div class="bl-nav"><p class="mtit">${esc(mod.nombre)}</p>${mod.pest.map((p) => `<button class="mpest${p === pest ? ' on' : ''}" data-tab="${p === pest ? S.tab : p.ids[0]}" title="${esc(p.n)}" >${icono(p.n)}<span>${esc(p.n)}</span></button>`).join('')}</div></nav>`;
  }
  function arriba() {
    const { ms, mod, pest } = donde();
    const modulos = `<div class="mods"><button class="mmod mini${S.tab === 'ini' ? ' on' : ''}" data-act="inicio">🏠 Inicio</button>${ms.map((m) => `<button class="mmod${m === mod && S.tab !== 'ini' ? ' on' : ''}" data-mod="${m.i}" style="--c:${ASPECTO[m.i][1]};--f:${ASPECTO[m.i][2]}"><span class="mic" aria-hidden="true">${ASPECTO[m.i][0]}</span><span class="mtxt"><b>${esc(m.nombre)}</b><small>${esc(ASPECTO[m.i][3])}</small></span></button>`).join('')}</div>`;
    let subs = '';
    if (pest && pest.ids.length > 1) {
      const grupo = pest.items.find((x) => x.ids?.includes(S.tab));
      subs = `<div class="msubs">${pest.items.map((x) => (x.id ? boton(x.id) : `<button class="msub grupo${x === grupo ? ' on' : ''}" data-tab="${x === grupo ? S.tab : x.ids[0]}">${esc(x.n)} ▾</button>`)).join('')}</div>${grupo ? `<div class="msubs nivel3">${grupo.ids.map(boton).join('')}</div>` : ''}`;
    } else if (!pest && S.tab !== 'ini') subs = '<p class="mhint">Elija una pestaña de la izquierda.</p>';
    return `<div class="tabs-wrap tw-nuevo tw-mod" style="--c:${ASPECTO[mod.i][1]}">${modulos}${subs}</div>`;
  }
  return { izquierda, arriba };
}
