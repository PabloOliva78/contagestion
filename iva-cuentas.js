// Conciliación de las cuentas 472 (IVA soportado) y 477 (IVA repercutido) con los libros de IVA, asiento a asiento y por cuota.
// Solo LEE el extracto contable y los libros; no guarda ni cambia nada.
const r2 = (x) => Math.round(x * 100) / 100 + 0;
const MARGEN = 0.02; // céntimos de redondeo
const RETENCION = /^(R\.)?I\./; // códigos de retención (I.ALQ, R.I.INT, I.PR…): no son IVA y van a las cuentas 473 / 4751
const APERTURA = /^(C\d{4}|C-?\d{2}\b|CIERRE|APERTURA)/i;
// el asiento se compara por su número final, sin la sigla ni los prefijos que pone la aplicación («MAX-110005056» = «110005056»)
export const claveAsiento = (a) => { const t = String(a ?? '').trim().toUpperCase(); return (/(\d+)$/.exec(t)?.[1] ?? t).replace(/^0+(?=.)/, ''); };

// códigos del libro de soportado que van a la 4720.0 (nacional, incluida la inversión del sujeto pasivo)
export const COD_4720 = ['S.NC.NR', 'S.NC.RD', 'S.NC.RDN', 'S.NC.SR', 'S.NC.SRN', 'S.NC.ISP', 'S.ISP.NR', 'S.ISP.RD', 'IN.NR', 'IN.RD'];
// códigos del libro de soportado que van a la 4722.0 (intracomunitario)
export const COD_4722 = ['S.UE.NR', 'S.UE.NR.SR', 'S.UE.RD', 'S.UE.RD.SR', 'S.UE.SR'];
// códigos del libro de soportado que van a la 4722.1 (DUA de importación) y del repercutido que van a la 4770.0 (nacional)
export const COD_47221 = ['DUA', 'DUARED', 'DUALCNR', 'DUALCRED'];
export const COD_4770 = ['R.NC.NR', 'R.NC.RD', 'R.NC.RDN', 'R.NC.SR', 'R.NC.SRN', 'R.RC.NR', 'R.RC.RD', 'R.RC.SR']; // R.RC.*: recargo de equivalencia, se contabiliza en el mismo asiento
// cada cuenta se compara solo con las líneas del libro que le corresponden: nacional (incluida la inversión del sujeto pasivo), intracomunitario y DUA de importación
export const LADOS = {
  4720: { cta: '472000000', corto: '4720.0', nom: 'Soportado nacional e ISP', libro: 'fact-R', nomLibro: 'Libro de IVA soportado', es: (d) => d.startsWith('4720'), cod: (c) => COD_4720.includes(c) },
  4722: { cta: '472200000', corto: '4722.0', nom: 'Soportado intracomunitario', libro: 'fact-R', nomLibro: 'Libro de IVA soportado', es: (d) => d === '472200000', cod: (c) => COD_4722.includes(c) },
  47221: { cta: '472200001', corto: '4722.1', nom: 'Soportado DUA importaciones', libro: 'fact-R', nomLibro: 'Libro de IVA soportado', es: (d) => d === '472200001', cod: (c) => COD_47221.includes(c) },
  477: { cta: '477000000', corto: '4770.0', nom: 'Repercutido nacional', libro: 'fact-E', nomLibro: 'Libro de IVA repercutido', es: (d) => d.startsWith('4770'), cod: (c) => COD_4770.includes(c) },
};
const importe = (lado, l) => (lado === '477' ? (+l.haber || 0) - (+l.debe || 0) : (+l.debe || 0) - (+l.haber || 0));

export function conciliarIva(lado, mayor, libro, ej, desde, hasta) {
  const L = LADOS[lado], delEj = (f) => String(f ?? '').slice(0, 4) === String(ej);
  const otras = new Map(); // asiento → cuentas 472 / 477 en las que está contabilizado
  for (const l of mayor) { const d = String(l.digitos ?? ''); if (/^47[27]/.test(d) && delEj(l.fecha)) { const k = claveAsiento(l.asiento); (otras.get(k) ?? otras.set(k, new Set()).get(k)).add(d); } }
  // asientos que además tocan la cuenta del IVA a ingresar o a compensar: son las liquidaciones
  const deLiq = new Set(mayor.filter((l) => delEj(l.fecha) && /^(4700|47500)/.test(String(l.digitos ?? '')) && !/^475000010/.test(l.digitos)).map((l) => claveAsiento(l.asiento)));
  const G = new Map(), grupo = (k) => G.get(k) ?? G.set(k, { k, lib: null, cta: null }).get(k);
  let n = 0, min = '', max = '';
  const aper = { n: 0, imp: 0 };
  for (const l of mayor) {
    if (!L.es(String(l.digitos ?? '')) || !delEj(l.fecha)) continue;
    n++; if (!min || l.fecha < min) min = l.fecha; if (l.fecha > max) max = l.fecha;
    const asi = String(l.asiento ?? '').trim();
    if (APERTURA.test(asi)) { if (l.fecha >= desde && l.fecha <= hasta) { aper.n++; aper.imp = r2(aper.imp + importe(String(lado), l)); } continue; }
    const g = grupo(claveAsiento(asi) || `m:${n}`);
    const c = (g.cta ??= { imp: 0, fecha: l.fecha, asiento: asi, desc: l.desc ?? '', cuentas: new Set() });
    c.imp = r2(c.imp + importe(String(lado), l)); c.cuentas.add(l.digitos);
  }
  libro.forEach((l, i) => {
    const cod = String(l.codigo ?? '');
    if (!delEj(l.fecha) || RETENCION.test(cod) || !L.cod(cod)) return;
    const g = grupo(claveAsiento(l.asiento) || `l:${i}`);
    const b = (g.lib ??= { cuota: 0, base: 0, fecha: l.fecha, asiento: String(l.asiento ?? ''), facturas: new Set(), nombres: new Set(), codigos: new Set() });
    b.cuota = r2(b.cuota + (+l.cuota || 0)); b.base = r2(b.base + (+l.base || 0));
    if (l.factura) b.facturas.add(l.factura); if (l.nombre) b.nombres.add(l.nombre); if (l.codigo) b.codigos.add(l.codigo);
  });
  const filas = [], liq = { n: 0, imp: 0 };
  for (const g of G.values()) {
    const { lib: b, cta: c } = g, fecha = b?.fecha ?? c.fecha;
    if (fecha < desde || fecha > hasta) continue;
    const cuota = b?.cuota ?? 0, imp = c?.imp ?? 0;
    let est;
    if (b && c) {
      est = Math.abs(imp - cuota) <= MARGEN ? 'ok' : 'dif';
    } else if (b) { if (Math.abs(cuota) < 0.005) continue; est = 'libro'; } else {
      const a = c.asiento.toUpperCase();
      if (deLiq.has(g.k) || /^RS|^[A-Z]{2,4}-\d{1,6}$/.test(a) || /LIQ|RECLASIF|MOD\.?\s*303/i.test(c.desc)) { liq.n++; liq.imp = r2(liq.imp + imp); continue; }
      if (Math.abs(imp) < 0.005) continue;
      est = 'cta';
    }
    filas.push({ est, fecha, asiento: b?.asiento || c.asiento, cuota, imp, dif: r2(imp - cuota), base: b?.base ?? null,
      facturas: [...(b?.facturas ?? [])].join(', '), nombre: [...(b?.nombres ?? [])].join(', ') || c?.desc || '', codigos: [...(b?.codigos ?? [])].join(', '), cuentas: [...(c?.cuentas ?? [])].join(', '),
      otra: est === 'libro' || est === 'dif' ? [...(otras.get(g.k) ?? [])].filter((d) => !L.es(d)).join(', ') : '' });
  }
  filas.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.asiento.localeCompare(b.asiento));
  const suma = (f, L2 = filas) => r2(L2.reduce((s, x) => s + x[f], 0));
  const cuenta = (e) => { const x = filas.filter((f) => e.includes(f.est)); return { n: x.length, cuota: suma('cuota', x), imp: suma('imp', x), dif: suma('dif', x) }; };
  const meses = [...new Set(filas.map((f) => f.fecha.slice(0, 7)))].sort().map((m) => { const x = filas.filter((f) => f.fecha.startsWith(m)); return { mes: m, cuota: suma('cuota', x), imp: suma('imp', x), dif: suma('dif', x), mal: x.filter((f) => !f.est === 'ok').length }; });
  return { filas, meses, liq, aper, apuntes: n, min, max,
    tot: { cuota: suma('cuota'), imp: suma('imp'), dif: suma('dif') },
    est: { ok: cuenta(['ok']), dif: cuenta(['dif']), libro: cuenta(['libro']), cta: cuenta(['cta']) } };
}

export function crearIvaCuentas({ S, esc, render, empresa, grande, rangoPeriodo, cargandoTxt, sinEmpresa, manuales, faltan }) {
  const E = { lado: '4720', todos: false, mas: 300, ult: null };
  const num = (v) => (Number(v) || 0).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' });
  const fecha = (f) => String(f ?? '').split('-').reverse().join('/');
  const sit = (f) => TXT[f.est] + (f.otra ? ` · el asiento está también en la ${f.otra}` : '');
  const TXT = { ok: 'Cuadra', dif: 'Cuota distinta', libro: 'En el libro y no en la cuenta', cta: 'En la cuenta y no en el libro' };
  const fer = () => empresa()?.cif === 'B18546614';

  function vista() {
    if (!S.sel) return sinEmpresa;
    if (fer()) return '<p class="vacio">Esta conciliación no aplica a la empresa elegida.</p>';
    const M0 = grande('may-mov'), R = grande('fact-R'), F = grande('fact-E');
    if (!M0 || !R || !F) return cargandoTxt;
    const Mx = manuales ? M0.concat(manuales()) : M0; // también las líneas metidas a mano o desde imagen / texto pegado (Información empresa)
    const puestos = faltan ? faltan(Mx, R) : [], M = Mx.concat(puestos); // lo que D365 deja a 0,00 (ISP e intracomunitarias): la cuota del libro, igual que en la cuenta
    const ej = Number(S.ejercicio), rg = rangoPeriodo(ej, S.periodo), lib = { 'fact-R': R, 'fact-E': F };
    const D = Object.fromEntries(Object.entries(LADOS).map(([k, L]) => [k, conciliarIva(k, M, lib[L.libro], ej, rg.desde, rg.hasta)]));
    // líneas del libro con cuota que no entran en ninguna cuenta, y subcuentas 472 / 477 que no se comparan: se avisa para que no se pierdan
    const rep = E.lado === '477', grupos = rep ? ['477'] : ['4720', '4722', '47221'], raiz = rep ? '477' : '472';
    const sueltas = [...new Set(M.filter((l) => String(l.fecha ?? '').startsWith(String(ej)) && String(l.digitos ?? '').startsWith(raiz) && !Object.values(LADOS).some((L) => L.es(String(l.digitos)))).map((l) => l.digitos))];
    const rgFuera = new Map();
    for (const l of (rep ? F : R)) { const c = String(l.codigo ?? ''), f = String(l.fecha ?? ''); if (f >= rg.desde && f <= rg.hasta && Math.abs(+l.cuota || 0) > 0.004 && !RETENCION.test(c) && !grupos.some((x) => LADOS[x].cod(c))) { const v = rgFuera.get(c) ?? rgFuera.set(c, [0, 0]).get(c); v[0]++; v[1] = r2(v[1] + +l.cuota); } }
    const fuera = [...rgFuera].map(([c, [q, s]]) => `${c || '(sin código)'}: ${q} línea(s), cuota ${num(s)}`);
    const k = E.lado, L = LADOS[k], X = D[k], e = empresa(), n = L.corto;
    E.ult = { X, k, e, ej };
    const vis = E.todos ? X.filas : X.filas.filter((f) => f.est !== 'ok');
    const tarjeta = (c) => {
      const x = D[c], cuadra = x.apuntes && Math.abs(x.tot.dif) <= MARGEN && !x.est.dif.n && !x.est.libro.n && !x.est.cta.n;
      return `<button class="small${c === k ? ' primary' : ''}" data-civa="lado" data-v="${c}">${LADOS[c].corto} · ${LADOS[c].nom} ${!x.apuntes && !x.filas.length ? '⚪' : cuadra ? '🟢' : '🔴'}</button>`;
    };
    const fila = (t, a, b, c, d) => `<tr><td>${t}</td><td class="num">${a}</td><td class="num">${b}</td><td class="num">${c}</td><td class="num${Math.abs(d) > MARGEN ? ' dif-ko' : ''}">${num(d)}</td></tr>`;
    const aviso = !X.apuntes ? `El extracto contable no tiene movimientos de ${ej} de la cuenta ${L.cta}. Cárgalo (Excel, o PDF «Lista de transacciones contables»).`
      : X.min > rg.desde.slice(0, 8) + '31' || X.max < rg.hasta.slice(0, 8) + '01' ? `El extracto de la cuenta ${n} va del ${fecha(X.min)} al ${fecha(X.max)}: lo que quede fuera de esas fechas sale como «en el libro y no en la cuenta».` : '';
    return `<section class="dsec"><h3>Conciliación cuentas 472 / 477 con los libros de IVA · ${esc(e.nombre)}</h3>
      <p class="dash-s" style="font-size:.8rem">Del ${fecha(rg.desde)} al ${fecha(rg.hasta)} (ejercicio y periodo elegidos arriba). Se compara, por número de asiento, la cuota del libro con el importe contabilizado en la cuenta. Las retenciones del libro no cuentan; las liquidaciones del IVA y los asientos de apertura se apartan.</p>
      <p>${['4720', '4722', '47221', '477'].map(tarjeta).join(' ')}</p>
      <p class="hint">Códigos del libro que se comparan con la ${n}: ${{ 4720: COD_4720.join(', '), 4722: COD_4722.join(', '), 47221: COD_47221.join(', '), 477: COD_4770.join(', ') }[k]}.</p>
      ${sueltas.length ? `<p class="aviso-cierre">⚠ Hay apuntes en otras subcuentas ${raiz} que no se comparan: ${esc(sueltas.join(', '))}</p>` : ''}
      ${fuera.length ? `<p class="aviso-cierre">⚠ Líneas del ${rep ? 'repercutido' : 'soportado'} con cuota que no se comparan con ninguna cuenta ${raiz}: ${esc(fuera.join(' · '))}</p>` : ''}
      ${aviso ? `<p class="aviso-cierre">⚠ ${esc(aviso)}</p>` : ''}
      <div class="wrap"><table class="tabla"><thead><tr><th>Situación</th><th>Asientos</th><th>Cuota ${L.nomLibro.toLowerCase()}</th><th>Cuenta ${n}</th><th>Diferencia (cuenta − libro)</th></tr></thead><tbody>
      ${fila('🟢 Cuadran', X.est.ok.n, num(X.est.ok.cuota), num(X.est.ok.imp), X.est.ok.dif)}
      ${['dif', 'libro', 'cta'].map((s) => fila(`${X.est[s].n ? '🔴' : '⚪'} ${TXT[s]}`, X.est[s].n, num(X.est[s].cuota), num(X.est[s].imp), X.est[s].dif)).join('')}
      <tr class="totano"><td><b>Total</b></td><td class="num"><b>${X.filas.length}</b></td><td class="num"><b>${num(X.tot.cuota)}</b></td><td class="num"><b>${num(X.tot.imp)}</b></td><td class="num${Math.abs(X.tot.dif) > MARGEN ? ' dif-ko' : ''}"><b>${num(X.tot.dif)}</b></td></tr></tbody></table></div>
      ${(() => { const q = puestos.filter((l) => l.debe && L.es(String(l.digitos)) && l.fecha >= rg.desde && l.fecha <= rg.hasta); return q.length ? `<p class="hint">${q.length} asiento(s) de esta cuenta vienen a 0,00 de D365: la cuota (${num(q.reduce((s, l) => s + l.debe, 0))}) se ha traído del libro.</p>` : ''; })()}
      ${X.liq.n || X.aper.n ? `<p class="hint">Apartados de la comparación: ${X.liq.n} asiento(s) de liquidación del IVA (${num(X.liq.imp)}) y ${X.aper.n} apunte(s) de apertura o cierre (${num(X.aper.imp)}).</p>` : ''}</section>
      ${X.meses.length > 1 ? `<section class="dsec"><h3>Por meses · cuenta ${n}</h3><div class="wrap"><table class="tabla"><thead><tr><th>Mes</th><th>Cuota libro</th><th>Cuenta ${n}</th><th>Diferencia</th><th>Asientos a revisar</th></tr></thead><tbody>
        ${X.meses.map((m) => `<tr><td>${m.mes.slice(5)}/${m.mes.slice(0, 4)}</td><td class="num">${num(m.cuota)}</td><td class="num">${num(m.imp)}</td><td class="num${Math.abs(m.dif) > MARGEN ? ' dif-ko' : ''}">${num(m.dif)}</td><td class="num">${m.mal}</td></tr>`).join('')}</tbody></table></div></section>` : ''}
      <section class="dsec"><h3>${E.todos ? 'Todos los asientos' : 'Asientos que no cuadran'} (${vis.length})</h3>
      <p><label><input type="checkbox" data-civa="todos"${E.todos ? ' checked' : ''}> Ver también los que cuadran</label> <button class="small" data-civa="excel"${X.filas.length ? '' : ' disabled'}>⬇ Descargar Excel</button></p>
      <div class="wrap"><table class="tabla"><thead><tr><th>Fecha</th><th>Asiento</th><th>Factura</th><th>Nombre / concepto</th><th>Código</th><th>Cuenta</th><th>Cuota libro</th><th>Contabilizado</th><th>Diferencia</th><th>Situación</th></tr></thead><tbody>
      ${vis.slice(0, E.mas).map((f) => `<tr><td>${fecha(f.fecha)}</td><td>${esc(f.asiento)}</td><td>${esc(f.facturas)}</td><td>${esc(f.nombre)}</td><td>${esc(f.codigos)}</td><td>${esc(f.cuentas)}</td><td class="num">${f.est === 'cta' ? '-' : num(f.cuota)}</td><td class="num">${f.est === 'libro' ? '-' : num(f.imp)}</td><td class="num${f.est === 'ok' ? '' : ' dif-ko'}">${num(f.dif)}</td><td>${esc(sit(f))}</td></tr>`).join('') || '<tr><td colspan="10" class="vacio">Nada que mostrar</td></tr>'}</tbody></table></div>
      ${vis.length > E.mas ? `<button class="small" data-civa="mas">Ver más (${E.mas} de ${vis.length})</button>` : ''}</section>`;
  }

  function excel() {
    const { X, k, e, ej } = E.ult ?? {};
    if (!X || !window.XLSX) return;
    const cab = ['Fecha', 'Asiento', 'Factura', 'Nombre / concepto', 'Código', 'Cuenta', 'Cuota libro', 'Contabilizado', 'Diferencia', 'Situación'];
    const hoja = window.XLSX.utils.aoa_to_sheet([cab, ...X.filas.map((f) => [fecha(f.fecha), f.asiento, f.facturas, f.nombre, f.codigos, f.cuentas, f.cuota, f.imp, f.dif, sit(f)])]);
    const wb = window.XLSX.utils.book_new(); window.XLSX.utils.book_append_sheet(wb, hoja, `Cuenta ${LADOS[k].corto}`);
    window.XLSX.writeFile(wb, `Conciliacion_${LADOS[k].cta}_${e.siglas || e.cif}_${ej}.xlsx`);
  }
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest?.('[data-civa]'); if (!b) return;
    const a = b.dataset.civa;
    if (a === 'lado') { E.lado = b.dataset.v; E.mas = 300; render(); } else if (a === 'mas') { E.mas += 300; render(); } else if (a === 'excel') excel();
  });
  document.addEventListener('change', (ev) => { if (ev.target.dataset?.civa === 'todos') { E.todos = ev.target.checked; E.mas = 300; render(); } });

  return { tabs: { civa: ['Conc. 472 / 477 · Libro IVA', 'Cuentas del IVA frente al libro, asiento a asiento', vista, false, () => !fer()] } };
}
