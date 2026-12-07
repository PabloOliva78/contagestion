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
export const idsDe = (items) => items.flatMap((x) => (Array.isArray(x) ? x[1] : [x]));

// Pintado del menú. S.mod = módulo que se está mirando sin haber cambiado de pantalla (deja de valer al abrir otra).
export function crearVistaModulos({ S, TABS, esc, insignia, visible }) {
  const mapa = () => MODULOS.map(([nombre, pest], i) => ({ i, nombre, pest: pest.map(([n, items]) => ({
    n, items: items.map((x) => (Array.isArray(x) ? { n: x[0], ids: x[1].filter(visible) } : visible(x) ? { id: x } : null)).filter((x) => x && (x.id || x.ids.length)),
  })).map((p) => ({ ...p, ids: p.items.flatMap((x) => (x.id ? [x.id] : x.ids)) })).filter((p) => p.ids.length) })).filter((m) => m.pest.length);
  const donde = () => {
    const ms = mapa(), propio = ms.find((m) => m.pest.some((p) => p.ids.includes(S.tab)));
    const mod = (S.mod?.tab === S.tab && ms.find((m) => m.i === S.mod.i)) || propio || ms[0];
    return { ms, mod, pest: mod.pest.find((p) => p.ids.includes(S.tab)) };
  };
  const corto = (id) => TABS[id][0].replace(/^Cuenta /, '');
  const boton = (id) => `<button class="msub${id === S.tab ? ' on' : ''}" data-tab="${id}" title="${esc(`${TABS[id][0]} · ${TABS[id][1]}`)}">${esc(corto(id))}${insignia(id)}</button>`;
  // menú plegado: iniciales de las palabras (o las tres primeras letras si es una sola)
  const iniciales = (n) => { const p = n.split(/[\s-]+/).filter((x) => x.length > 2 && !/^(del?|los|las)$/i.test(x)); return p.length > 1 ? p.slice(0, 3).map((x) => x.replace(/^\W+/, '')[0].toUpperCase()).join('') : n.slice(0, 3); };
  function izquierda() {
    const { mod, pest } = donde();
    return `<nav class="bl-wrap"><div class="bl-nav"><p class="mtit">${esc(mod.nombre)}</p>${mod.pest.map((p) => `<button class="mpest${p === pest ? ' on' : ''}" data-tab="${p === pest ? S.tab : p.ids[0]}" title="${esc(p.n)}" data-ini="${esc(iniciales(p.n))}"><span>${esc(p.n)}</span></button>`).join('')}</div></nav>`;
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
