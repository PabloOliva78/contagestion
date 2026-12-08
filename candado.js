// Periodo con «Liquidación de IVA hecha»: sus libros de IVA, su SII y sus modelos (303, 111, 115, 123) no cambian.
// Se vigila en un único sitio, las escrituras en la tabla «registros»: lo de los meses cerrados se queda como estaba y lo de los demás meses se guarda.
const MODELOS = new Set(['m303', 'm111', 'm115', 'm123']);
const mesesDe = (ej, per) => (/^\d\d$/.test(per) ? [`${ej}-${per}`] : /^[1-4]T$/.test(per) ? [0, 1, 2].map((i) => `${ej}-${String((+per[0] - 1) * 3 + i + 1).padStart(2, '0')}`) : []);
const enCerrado = (C, ej, per) => mesesDe(ej, per).find((m) => C.has(m));

// qué mes cerrado toca cada línea de un libro (null: ninguno; undefined: ese tipo de registro no es un libro)
function filtroLibro(tipo, C) {
  if (tipo === 'fact-E' || tipo === 'fact-R' || tipo === 'sii-E') return (x) => { const m = String(x?.fecha ?? '').slice(0, 7); return C.has(m) ? m : null; };
  if (tipo === 'sii-R') return (x) => enCerrado(C, x?.ej, String(x?.per ?? '')) ?? null;
  const raw = /^sii-raw-[ER]-(\d{4})-(\w\w)$/.exec(tipo);
  if (raw) { const m = enCerrado(C, raw[1], raw[2]) ?? null; return () => m; }
  return undefined;
}

// Deja en «datos» lo de los meses cerrados tal como estaba (en la misma lista, para que la pantalla vea lo mismo que se guarda). Devuelve los meses protegidos.
export function proteger(C, tipo, ejercicio, antes, datos) {
  const tocados = new Set();
  if (!C.size || !datos) return tocados;
  const f = filtroLibro(tipo, C);
  if (f && Array.isArray(datos.filas)) {
    const viejas = (antes?.filas ?? []).filter((x) => f(x)), nuevas = datos.filas.filter((x) => f(x));
    const firma = (L) => L.map((x) => JSON.stringify(x)).sort().join('\n');
    if (firma(viejas) === firma(nuevas)) return tocados;
    [...viejas, ...nuevas].forEach((x) => tocados.add(f(x)));
    const final = datos.filas.filter((x) => !f(x)).concat(viejas);
    datos.filas.length = 0; for (const x of final) datos.filas.push(x);
  } else if (MODELOS.has(tipo)) {
    for (const per of new Set([...Object.keys(datos), ...Object.keys(antes ?? {})])) {
      const m = enCerrado(C, ejercicio, per);
      if (!m || JSON.stringify(datos[per]) === JSON.stringify(antes?.[per])) continue;
      tocados.add(m);
      if (antes?.[per] === undefined) delete datos[per]; else datos[per] = antes[per];
    }
  }
  return tocados;
}

// ¿Este registro guarda algo de un mes cerrado? (no se puede borrar)
export function tieneCerrado(C, r) {
  if (!C.size) return [];
  const f = filtroLibro(r.tipo, C);
  if (f) return [...new Set((r.datos?.filas ?? []).map(f).filter(Boolean))];
  if (MODELOS.has(r.tipo)) return Object.keys(r.datos ?? {}).map((per) => enCerrado(C, r.ejercicio, per)).filter(Boolean);
  return [];
}

export function ponerCandado(db, cerrados, avisar) {
  const desde = db.from.bind(db), vigilado = (t) => filtroLibro(t, new Set()) !== undefined || MODELOS.has(t);
  const txt = (ms) => `Liquidación de IVA hecha (${[...ms].sort().map((m) => m.split('-').reverse().join('/')).join(', ')}): libros de IVA, SII y modelos de ese periodo están bloqueados. No se ha modificado. Para cambiarlo, desmarca la casilla en Inicio.`;
  const aplicar = (b, pasos) => pasos.reduce((q, [m, a]) => q[m](...a), b);
  async function ejecutar(op, arg, pasos) {
    const protegidos = new Set();
    if (op === 'insert') {
      for (const r of [arg].flat()) if (vigilado(r.tipo)) proteger(cerrados(r.empresa_id), r.tipo, r.ejercicio, null, r.datos).forEach((m) => protegidos.add(m));
    } else if (op === 'delete' || (arg?.datos && (!arg.tipo || vigilado(arg.tipo)))) {
      const filtros = pasos.filter(([m]) => m === 'eq' || m === 'in' || m === 'is');
      const { data, error } = await aplicar(desde('registros').select('id,empresa_id,tipo,ejercicio'), filtros);
      if (error) return { data: null, error };
      for (const c of (data ?? []).filter((r) => vigilado(r.tipo))) {
        const C = cerrados(c.empresa_id);
        if (!C.size) continue;
        const { data: v, error: e2 } = await desde('registros').select('datos').eq('id', c.id).maybeSingle();
        if (e2) return { data: null, error: e2 };
        if (op === 'delete') {
          const ms = tieneCerrado(C, { ...c, datos: v?.datos });
          if (ms.length) return { data: null, error: { message: txt(new Set(ms)) } };
        } else proteger(C, c.tipo, c.ejercicio, v?.datos, arg.datos).forEach((m) => protegidos.add(m));
      }
    }
    const res = await aplicar(desde('registros')[op](...(op === 'delete' ? [] : [arg])), pasos);
    if (protegidos.size) avisar(txt(protegidos));
    return res;
  }
  const diferida = (op, arg) => {
    const pasos = [];
    const p = new Proxy({}, {
      get(_, m) {
        if (m === 'then') return (ok, no) => ejecutar(op, arg, pasos).then(ok, no);
        return (...a) => { pasos.push([m, a]); return p; };
      },
    });
    return p;
  };
  db.from = (tabla) => {
    const b = desde(tabla);
    if (tabla !== 'registros') return b;
    return new Proxy(b, {
      get(o, m) {
        if (m === 'insert' || m === 'update' || m === 'delete') return (arg) => diferida(m, arg);
        const v = o[m];
        return typeof v === 'function' ? v.bind(o) : v;
      },
    });
  };
  return db;
}
