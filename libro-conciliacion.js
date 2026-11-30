// Entrada de información · Excel «INFORMACION CONCILIACION IMPUESTOS» completo: se leen sus pestañas de datos
// (libros de IVA, costes salariales y extractos de cuentas), se enseña lo que no está en la aplicación y, al confirmar, se añade solo eso.
// Nunca modifica ni borra lo que ya hay. Las pestañas de cálculo (modelos, auditorías, conciliaciones) no se cargan.
export const HOJAS = (nombre) => /^(ImptoReper|ImptoSopor|CosSal|MovimientosIVA)$/i.test(nombre) || /^ExCta/i.test(nombre);
// Empresas que llevan Business Central (Fertinova): su libro de IVA está en la pestaña MovimientosIVA, con ventas y compras juntas.
export const esBC = (e) => (e?.datos?.programa || (/fertinova/i.test(e?.nombre ?? '') ? 'BC' : 'D365')) === 'BC';
const hojaDe = (hojas, nombre) => [...hojas].find(([n]) => n.toLowerCase() === nombre.toLowerCase())?.[1];
// En Business Central puede haber dos apuntes de IVA idénticos de la misma factura: del segundo en adelante se numeran para que no se pierdan al guardar.
function numerarRepetidas(lineas) {
  const vistas = new Map();
  return lineas.map((l) => { const k = [l.factura, l.nif, l.ff, l.base, l.cuota, l.codigo, l.asiento].join('|'), n = (vistas.get(k) || 0) + 1; vistas.set(k, n); return n > 1 ? { ...l, rep: n } : l; });
}

const dos = (x) => (Math.round((Number(x) || 0) * 100) / 100 + 0).toFixed(2);
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100 + 0;
const nifN = (n) => String(n ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^ES(?=[A-Z0-9]{9}$)/, '');
const fechaDe = (v) => {
  if (typeof v === 'number') return v > 20000 && v < 80000 ? new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10) : null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ''));
  return m ? m[0] : null;
};
const texto = (v) => String(v ?? '').trim();
const llano = (v) => texto(v).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').toUpperCase();

// Empresa del libro: el primer NIF de las primeras filas que sea de una empresa de la aplicación.
export function empresaDelLibro(hojas, empresas) {
  const porNif = new Map(empresas.filter((e) => e.cif).map((e) => [nifN(e.cif), e]));
  const vistos = new Set();
  for (const filas of hojas.values()) for (const f of filas.slice(0, 4)) for (const v of f ?? []) { const e = porNif.get(nifN(v)); if (e) vistos.add(e); }
  return vistos.size === 1 ? [...vistos][0] : null;
}

// De una lista, lo que no está en otra (si algo viene dos veces y solo hay una, entra el que falta).
function queFalta(nuevas, hay, clave) {
  const cuantos = new Map(), uso = new Map();
  hay.forEach((x) => { const k = clave(x); cuantos.set(k, (cuantos.get(k) || 0) + 1); });
  return nuevas.filter((x) => { const k = clave(x), u = (uso.get(k) || 0) + 1; uso.set(k, u); return u > (cuantos.get(k) || 0); });
}

function analizarIva(hojas, actual, leerLibroIVA, leerLibroBC, completarNumeroMov) {
  const movimientos = leerLibroBC && hojaDe(hojas, 'MovimientosIVA'); // solo llega el lector cuando la empresa es de Business Central
  const lineas = movimientos ? numerarRepetidas(leerLibroBC(movimientos) ?? []) : ['ImptoReper', 'ImptoSopor'].flatMap((n) => leerLibroIVA(hojas.get(n) ?? []) ?? []);
  // las líneas corregidas a mano en la aplicación se comparan también con lo que decían antes (orig)
  const guardadas = [...actual.factE, ...actual.factR];
  // Business Central: las ya cargadas sin asiento reciben su «Nº mov.» y, las que ya lo tienen, se reconocen por él
  const completar = movimientos && completarNumeroMov ? completarNumeroMov(guardadas, lineas) : new Map();
  const hay = guardadas.map((l) => completar.get(l) ?? l);
  const delExcel = new Set(movimientos ? lineas.map((l) => l.asiento).filter(Boolean) : []);
  const conMov = new Set(hay.map((l) => l.asiento).filter((a) => delExcel.has(a)));
  const originales = new Set(hay.map((l) => l.orig).filter(Boolean));
  const clave = (l) => [texto(l.factura).toUpperCase(), nifN(l.nif), dos(l.base), dos(l.cuota), texto(l.codigo)].join('|');
  // un mismo «Nº mov.» puede traer varias líneas con distinto código (factura y retención): se mira cada código por separado
  const porMov = (l) => `${l.asiento}|${texto(l.codigo)}`, de = (L, si) => L.filter((l) => conMov.has(l.asiento) === si);
  const faltan = [...queFalta(de(lineas, false), de(hay, false), clave), ...queFalta(de(lineas, true), de(hay, true), porMov)].filter((l) => !originales.has([l.factura, l.nif, l.ff, l.base, l.cuota, l.codigo, l.asiento].join('|')));
  return { leidas: lineas.length, lineas, completar: completar.size, E: faltan.filter((l) => l.sentido === 'E'), R: faltan.filter((l) => l.sentido === 'R') };
}

// Número de asiento sin prefijo ni ceros: «PN-01000487», «PN1000487» y «01000487» son el mismo.
const numAsiento = (a) => texto(a).toUpperCase().replace(/^[A-Z]{1,4}-?(?=\d)/, '').replace(/^0+(?=\d)/, '');
const cuentaDe = (c) => texto(c).split('-')[0].replace(/\D/g, '');

export function leerExtractos(hojas) {
  const out = [];
  for (const [nombre, filas] of hojas) {
    if (!/^ExCta/i.test(nombre)) continue;
    const c = filas.findIndex((f) => f && Array.from(f, llano).includes('ASIENTO') && Array.from(f, llano).includes('DEBE'));
    const conCuenta = filas.find((f) => f && Array.from(f, llano).some((x) => x.startsWith('CUENTA CONTABLE')));
    if (c < 0 || !conCuenta) continue;
    const desde = Array.from(conCuenta, llano).findIndex((x) => x.startsWith('CUENTA CONTABLE'));
    const cuenta = cuentaDe(Array.from(conCuenta).slice(desde + 1).find((v) => /^\d{4,}/.test(texto(v))));
    if (!cuenta) continue;
    const cab = Array.from(filas[c], llano), col = (t) => cab.indexOf(t);
    for (const f of filas.slice(c + 1)) {
      const fecha = fechaDe(f?.[col('FECHA')]), asiento = texto(f?.[col('ASIENTO')]), debe = r2(f?.[col('DEBE')]), haber = r2(f?.[col('HABER')]);
      if (!fecha || !asiento || (!debe && !haber)) continue;
      out.push({ cuenta, digitos: cuenta, fecha, asiento, desc: texto(f[col('CONCEPTO')]), debe, haber });
    }
  }
  return out;
}

function analizarExtractos(hojas, actual) {
  const leidos = leerExtractos(hojas);
  const hay = [...actual.movs, ...actual.manuales];
  const clave = (l) => [cuentaDe(l.cuenta), String(l.fecha).slice(0, 10), numAsiento(l.asiento), dos(l.debe), dos(l.haber)].join('|');
  // Lo anterior al primer apunte de la aplicación (su saldo de arranque o cierre) no se añade: contaría dos veces los saldos de ejercicios anteriores.
  const arranque = actual.movs.reduce((a, l) => (l.fecha && (!a || l.fecha < a) ? l.fecha : a), '');
  const faltan = queFalta(leidos, hay, clave);
  return { leidos: leidos.length, arranque, nuevos: faltan.filter((l) => !arranque || l.fecha > arranque), anteriores: faltan.filter((l) => arranque && l.fecha <= arranque).length };
}

const NOMINA = [['salarios', 'SALARIOS'], ['km', 'KILOMETRAJE'], ['indem', 'INDEMNIZACIONES'], ['ssEmp', 'SS EMPRESA'], ['ssTot', 'SS EMP + TRAB'], ['ret', 'RETENCIONES'], ['anticipos', 'ANTICIPOS'], ['embargos', 'EMBARGOS'], ['seguro', 'SEGURO'], ['liquido', 'LIQUIDO']];
export function leerNominas(filas) {
  const c = filas.findIndex((f) => f && Array.from(f, llano).includes('FECHA') && Array.from(f, llano).includes('SALARIOS'));
  if (c < 0) return [];
  const cab = Array.from(filas[c], llano), out = [];
  for (const f of filas.slice(c + 1)) {
    const fecha = fechaDe(f?.[cab.indexOf('FECHA')]);
    if (!fecha) continue;
    const v = Object.fromEntries(NOMINA.map(([k, t]) => [k, r2(f[cab.indexOf(t)])]));
    if (!Object.values(v).some(Boolean)) continue;
    const { ssTot, ...mes } = v;
    mes.ssTrab = ssTot ? r2(ssTot - v.ssEmp) : 0; // el Excel da el total; la aplicación guarda la parte del trabajador
    out.push({ anio: Number(fecha.slice(0, 4)), mes: fecha.slice(5, 7), datos: mes });
  }
  return out;
}

function analizarNominas(hojas, actual) {
  const leidos = leerNominas(hojas.get('CosSal') ?? []);
  // un mes que ya tiene algo en la aplicación no se toca
  return { leidos: leidos.length, nuevos: leidos.filter((n) => !Object.keys(actual.nominas[n.anio]?.[n.mes] ?? {}).some((k) => !k.startsWith('c_'))) };
}

export function analizar(hojas, actual, leerLibroIVA, leerLibroBC, completarNumeroMov) {
  return { iva: analizarIva(hojas, actual, leerLibroIVA, leerLibroBC, completarNumeroMov), extractos: analizarExtractos(hojas, actual), nominas: analizarNominas(hojas, actual) };
}

export function crearLibroConciliacion({ db, S, esc, render, cargar, puede, leerLibroIVA, leerLibroBC, completarNumeroMov, completarAsientos, leerXlsx, guardarGrande, guardarRegistro, ordenarIva }) {
  const E = { ocupado: false, msg: '', error: '', nombre: '', empresa: null, hojas: null, plan: null, hecho: '' };
  const eur = (n) => Number(n || 0).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fdia = (s) => String(s ?? '').split('-').reverse().join('/');
  const paso = (t) => { E.msg = t; render(); };
  const comparar = async () => analizar(E.hojas, await loQueHay(E.empresa.id), leerLibroIVA, esBC(E.empresa) ? leerLibroBC : null, completarNumeroMov);

  const registros = async (empresaId, tipo) => {
    const { data, error } = await db.from('registros').select('id,ejercicio,datos').eq('empresa_id', empresaId).eq('tipo', tipo).order('id');
    if (error) throw new Error(`no se ha podido leer ${tipo}: ${error.message}`);
    return data ?? [];
  };
  async function loQueHay(empresaId) {
    const filas = async (t) => (await registros(empresaId, t)).flatMap((r) => r.datos?.filas ?? []);
    const nominas = {};
    for (const r of await registros(empresaId, 'nominas')) nominas[r.ejercicio] = { ...(nominas[r.ejercicio] ?? {}), ...r.datos };
    return { factE: await filas('fact-E'), factR: await filas('fact-R'), movs: await filas('may-mov'), manuales: (await registros(empresaId, 'ctacfg')).flatMap((r) => r.datos?.lineas ?? []), nominas };
  }

  async function abrir(fichero) {
    if (E.ocupado) return;
    Object.assign(E, { ocupado: true, error: '', hecho: '', plan: null, nombre: fichero.name });
    try {
      if (!window.JSZip) throw new Error('No se cargó la librería de compresión (JSZip). Recarga la página.');
      paso('Abriendo el Excel…');
      const buffer = await fichero.arrayBuffer(), zip = await window.JSZip.loadAsync(buffer);
      const libro = await zip.file('xl/workbook.xml')?.async('string');
      if (!libro) throw new Error('No es un Excel .xlsx.');
      const nombres = [...libro.matchAll(/<(?:\w+:)?sheet\b[^>]*?\bname="([^"]*)"/g)].map((m) => m[1]).filter(HOJAS);
      if (!nombres.length) throw new Error('No encuentro las pestañas ImptoReper, ImptoSopor, MovimientosIVA, CosSal ni ExCta….');
      E.hojas = new Map();
      for (const [i, n] of nombres.entries()) { paso(`Leyendo la pestaña ${n} (${i + 1} de ${nombres.length})…`); E.hojas.set(n, await leerXlsx(buffer, window.JSZip, n)); }
      E.empresa = empresaDelLibro(E.hojas, S.empresas);
      if (!E.empresa) throw new Error('No sé de qué empresa es: el NIF de la cabecera de las pestañas no coincide con una sola empresa de la aplicación.');
      paso('Comparando con lo que ya hay…');
      E.plan = await comparar();
    } catch (err) { E.error = err.message; }
    E.ocupado = false; E.msg = ''; render();
  }

  async function guardar() {
    if (E.ocupado || !E.plan || !puede()) return;
    E.ocupado = true; E.error = ''; E.hecho = '';
    const id = E.empresa.id, src = E.nombre;
    try {
      paso('Comparando otra vez con lo que hay…');
      const plan = await comparar();
      if (plan.iva.completar) { paso('Poniendo el asiento en las facturas que ya estaban…'); await completarAsientos(id, plan.iva.lineas); }
      for (const s of ['E', 'R']) {
        if (!plan.iva[s].length) continue;
        paso(`Guardando el libro de IVA ${s === 'E' ? 'repercutido' : 'soportado'}…`);
        await guardarGrande(`fact-${s}`, id, plan.iva[s].map((l) => ({ ...l, src })), (l) => [l.factura, l.nif, l.ff, l.base, l.cuota, l.codigo, l.asiento].join('|') + (l.rep ? `#${l.rep}` : ''));
      }
      if (plan.iva.E.length + plan.iva.R.length) await ordenarIva(id);
      if (plan.extractos.nuevos.length) {
        paso('Guardando los extractos…');
        const inicio = Date.now();
        await guardarGrande('may-mov', id, plan.extractos.nuevos.map((l, i) => ({ ...l, n: inicio + i, centro: '', tipoReg: '', src })), (l) => `${l.cuenta}|${l.fecha}|${l.asiento}|${l.debe}|${l.haber}|${l.desc}#${l.n}`);
      }
      const anios = [...new Set(plan.nominas.nuevos.map((n) => n.anio))];
      for (const anio of anios) {
        paso(`Guardando las nóminas de ${anio}…`);
        const regs = await registros(id, 'nominas');
        const reg = regs.filter((r) => r.ejercicio === anio).sort((a, b) => Object.keys(b.datos ?? {}).length - Object.keys(a.datos ?? {}).length)[0];
        const datos = { ...(reg?.datos ?? {}) };
        for (const n of plan.nominas.nuevos) if (n.anio === anio) datos[n.mes] = { ...(datos[n.mes] ?? {}), ...n.datos };
        const err = await guardarRegistro(reg ? { id: reg.id } : null, { ...(reg ? {} : { id: crypto.randomUUID() }), empresa_id: id, tipo: 'nominas', ejercicio: anio, datos });
        if (err) throw new Error(err);
      }
      await cargar();
      E.hecho = `${plan.iva.completar ? `Asiento puesto en ${plan.iva.completar} facturas que ya estaban. ` : ''}Cargado en ${E.empresa.nombre}: ${plan.iva.E.length} líneas de IVA repercutido, ${plan.iva.R.length} de soportado, ${plan.extractos.nuevos.length} movimientos de cuentas y ${plan.nominas.nuevos.length} meses de nóminas.`;
      E.plan = await comparar();
    } catch (err) { E.error = `${err.message}. Puede volver a pulsar «Cargar»: lo ya guardado no se repite.`; }
    E.ocupado = false; E.msg = ''; render();
  }

  function resumen() {
    const P = E.plan, nuevos = P.iva.E.length + P.iva.R.length + P.extractos.nuevos.length + P.nominas.nuevos.length, total = nuevos + P.iva.completar;
    const fila = (q, leidas, nuevas, nota = '') => `<tr><td>${q}</td><td class="num">${leidas}</td><td class="num"><b>${nuevas}</b></td><td>${nota}</td></tr>`;
    const detalle = (titulo, cab, filas) => (filas.length ? `<details style="margin:.4rem 0"><summary>${titulo} (${filas.length})</summary><div class="wrap alto"><table class="tabla" style="width:auto"><thead><tr>${cab.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${filas.map((f) => `<tr>${f.map((v) => `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>` : '');
    const iva = (l) => [fdia(l.fecha), l.factura, l.nombre, eur(l.base), eur(l.cuota), l.codigo];
    const sinCodigo = [...P.iva.E, ...P.iva.R].filter((l) => l.codigo === 'SIN.DATOS').length;
    return `<p><b>${esc(E.empresa.nombre)}</b> · ${esc(E.nombre)}</p>
      ${sinCodigo ? `<p class="d-ko">⚠ ${sinCodigo} líneas de IVA nuevas sin código de impuesto (SIN.DATOS): revíselas después de cargar.</p>` : ''}
      ${P.iva.completar ? `<p><b>${P.iva.completar}</b> facturas ya cargadas no tienen asiento: se les pondrá su «Nº mov.» (no se duplican).</p>` : ''}
      <div class="wrap"><table class="tabla" style="width:auto"><thead><tr><th>Información</th><th>En el Excel</th><th>Nuevo</th><th></th></tr></thead><tbody>
      ${fila('Libro de IVA repercutido y soportado', P.iva.leidas, P.iva.E.length + P.iva.R.length, `${P.iva.E.length} repercutidas · ${P.iva.R.length} soportadas`)}
      ${fila('Extractos de cuentas', P.extractos.leidos, P.extractos.nuevos.length, P.extractos.anteriores ? `${P.extractos.anteriores} anteriores al ${fdia(P.extractos.arranque)} no se cargan (contarían dos veces los saldos)` : '')}
      ${fila('Nóminas (meses)', P.nominas.leidos, P.nominas.nuevos.length)}</tbody></table></div>
      ${detalle('Ver las facturas emitidas nuevas', ['Fecha', 'Factura', 'Nombre', 'Base', 'Cuota', 'Código'], P.iva.E.map(iva))}
      ${detalle('Ver las facturas recibidas nuevas', ['Fecha', 'Factura', 'Nombre', 'Base', 'Cuota', 'Código'], P.iva.R.map(iva))}
      ${detalle('Ver los movimientos de cuentas nuevos', ['Fecha', 'Cuenta', 'Asiento', 'Concepto', 'Debe', 'Haber'], P.extractos.nuevos.map((l) => [fdia(l.fecha), l.cuenta, l.asiento, l.desc, eur(l.debe), eur(l.haber)]))}
      ${detalle('Ver los meses de nóminas nuevos', ['Mes', 'Salarios', 'SS empresa', 'SS trabajador', 'Retenciones', 'Líquido'], P.nominas.nuevos.map((n) => [`${n.mes}/${n.anio}`, eur(n.datos.salarios), eur(n.datos.ssEmp), eur(n.datos.ssTrab), eur(n.datos.ret), eur(n.datos.liquido)]))}
      <p>${total ? `<button class="small primary" data-libro-act="cargar"${E.ocupado ? ' disabled' : ''}>Cargar en ${esc(E.empresa.siglas || E.empresa.nombre)} (${nuevos} datos nuevos${P.iva.completar ? ` y ${P.iva.completar} asientos` : ''})</button> ` : '<span class="d-ok">✓ No hay nada nuevo que cargar.</span> '}<button class="small" data-libro-act="cerrar"${E.ocupado ? ' disabled' : ''}>Cerrar</button></p>`;
  }
  function panel() {
    if (!puede()) return '';
    return `<section class="dsec no-print"><h3>Excel de conciliación completo</h3>
      <p class="hint">El libro «INFORMACION CONCILIACION IMPUESTOS» de una empresa: se cargan sus libros de IVA (ImptoReper, ImptoSopor), los costes salariales (CosSal) y los extractos (ExCta…). Primero se enseña lo que es nuevo; lo que ya está en la aplicación no se duplica ni se cambia.${esBC(S.empresas.find((x) => x.id === S.sel)) ? ' En esta empresa (Business Central) el IVA se toma de la pestaña MovimientosIVA.' : ''}</p>
      <input type="file" accept=".xlsx,.xlsm" data-libro="fichero"${E.ocupado ? ' disabled' : ''}>
      ${E.msg ? `<p class="dash-s">⏳ ${esc(E.msg)}</p>` : ''}${E.error ? `<p class="d-ko">✖ ${esc(E.error)}</p>` : ''}${E.hecho ? `<p class="d-ok">✓ ${esc(E.hecho)}</p>` : ''}
      ${E.plan ? resumen() : ''}</section>`;
  }
  document.addEventListener('change', (ev) => { if (ev.target.dataset?.libro === 'fichero' && ev.target.files[0]) abrir(ev.target.files[0]); });
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest?.('[data-libro-act]'); if (!b) return;
    if (b.dataset.libroAct === 'cargar') guardar(); else { Object.assign(E, { plan: null, hojas: null, hecho: '', error: '' }); render(); }
  });
  return { panel };
}
