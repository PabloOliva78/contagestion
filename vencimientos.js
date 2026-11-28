// Avisos de vencimientos: lo vencido sin presentar y lo que vence pronto, con los mismos plazos que el Calendario Fiscal.
// Se puede descargar un fichero .ics para importarlo en Google Calendar y recibir el aviso allí (correo o móvil), sin servidor.
const DIA = 864e5;

// Texto de un fichero iCalendar: se escapan los separadores y las líneas largas se parten (como máximo 75 bytes).
const escIcs = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/([;,])/g, '\\$1').replace(/\r?\n/g, '\\n');
function plegar(linea) {
  const trozos = [''];
  for (const c of linea) {
    const nuevo = trozos[trozos.length - 1] + c;
    if (new TextEncoder().encode(nuevo).length > 73) trozos.push(c); else trozos[trozos.length - 1] = nuevo;
  }
  return trozos.join('\r\n ');
}
const dia = (ms) => new Date(ms).toISOString().slice(0, 10).replace(/-/g, '');
const huella = (s) => { let h = 0; for (const c of s) h = (Math.imul(h, 31) + c.codePointAt(0)) >>> 0; return h.toString(36); };

// eventos: [{ fecha (ms UTC), t: 'plazo'|'dom', txt, emp }] · un evento de calendario por día, impuesto y tipo, con las empresas dentro
export function crearIcs(eventos, ahora = new Date()) {
  const grupos = new Map();
  for (const o of eventos) {
    const k = `${dia(o.fecha)}|${o.t}|${o.txt}`;
    if (!grupos.has(k)) grupos.set(k, { ...o, empresas: new Set() });
    grupos.get(k).empresas.add(o.emp);
  }
  const sello = ahora.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lineas = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ContaGestion//Vencimientos//ES', 'CALSCALE:GREGORIAN'];
  for (const [k, g] of grupos) {
    const titulo = `${g.t === 'dom' ? 'Domiciliar' : 'Vence'}: ${g.txt} (${g.empresas.size} ${g.empresas.size === 1 ? 'empresa' : 'empresas'})`;
    lineas.push('BEGIN:VEVENT', `UID:${huella(k)}-${dia(g.fecha)}@contagestion`, `DTSTAMP:${sello}`,
      `DTSTART;VALUE=DATE:${dia(g.fecha)}`, `DTEND;VALUE=DATE:${dia(g.fecha + DIA)}`, `SUMMARY:${escIcs(titulo)}`,
      `DESCRIPTION:${escIcs([...g.empresas].sort().join('\n'))}`, 'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escIcs(titulo)}`, 'TRIGGER:-P3D', 'END:VALARM', 'END:VEVENT');
  }
  lineas.push('END:VCALENDAR');
  return lineas.map(plegar).join('\r\n') + '\r\n';
}

// Lo pendiente: vencido en los últimos "atras" días y lo que vence en los próximos "delante".
export function pendientes(eventos, hoy, atras, delante) {
  const vistos = new Set();
  return eventos
    .filter((o) => !o.pres && o.fecha >= hoy - atras * DIA && o.fecha <= hoy + delante * DIA && (o.t === 'plazo' || o.fecha >= hoy))
    .filter((o) => { const k = `${o.t}|${o.fecha}|${o.txt}|${o.id}`; if (vistos.has(k)) return false; vistos.add(k); return true; })
    .sort((a, b) => a.fecha - b.fecha || String(a.emp).localeCompare(String(b.emp)) || a.txt.localeCompare(b.txt));
}

export function crearVencimientos({ S, esc, render, eventosCal, hoyUtc }) {
  const ATRAS = 90;
  const F = { dias: 15, soloEmp: false };
  const fecha = (ms) => new Date(ms).toISOString().slice(0, 10).split('-').reverse().join('/');
  const eur = (n) => (n == null ? '' : Number(n).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const eventos = (soloEmp) => { const y = new Date(hoyUtc()).getUTCFullYear(); return eventosCal([y - 1, y, y + 1], soloEmp); };
  const lista = () => pendientes(eventos(F.soloEmp && !!S.sel), hoyUtc(), ATRAS, F.dias);

  function tabla(titulo, filas, hoy) {
    if (!filas.length) return `<section class="dsec"><h3>${titulo}</h3><p class="hint">Nada pendiente.</p></section>`;
    const cuando = (o) => { const d = Math.round((o.fecha - hoy) / DIA); return d < 0 ? `<span class="d-ko">hace ${-d} día${d === -1 ? '' : 's'}</span>` : d === 0 ? '<span class="d-ko">hoy</span>' : `en ${d} día${d === 1 ? '' : 's'}`; };
    return `<section class="dsec"><h3>${titulo} (${filas.length})</h3><div class="wrap"><table class="tabla" style="width:auto"><thead><tr><th>Fecha</th><th>Cuándo</th><th>Qué</th><th>Impuesto y periodo</th><th>Empresa</th><th>Importe</th></tr></thead><tbody>${filas.map((o) => `<tr><td>${fecha(o.fecha)}</td><td>${cuando(o)}</td><td>${o.t === 'dom' ? '🏦 Domiciliar' : '📄 Presentar'}</td><td>${esc(o.txt)}</td><td>${esc(o.emp)}</td><td class="num">${eur(o.imp)}</td></tr>`).join('')}</tbody></table></div></section>`;
  }
  function vista() {
    const hoy = hoyUtc(), L = lista();
    return `<div class="inicio"><section class="dsec no-print"><label>Próximos <select data-vence="dias" style="width:auto">${[7, 15, 30, 60].map((n) => `<option value="${n}"${n === F.dias ? ' selected' : ''}>${n} días</option>`).join('')}</select></label>
      ${S.sel ? `<label style="margin-left:1rem"><input type="checkbox" data-vence="emp"${F.soloEmp ? ' checked' : ''}> Solo la empresa elegida</label>` : ''}
      <button class="small primary" data-vence-act="ics" style="margin-left:1rem">📅 Descargar para Google Calendar</button>
      <p class="hint">Descarga los vencimientos sin presentar de los próximos 12 meses. En Google Calendar: Configuración › Importar y exportar › Importar. Conviene crear antes un calendario «Impuestos» e importarlos en él, para poder borrarlo y volver a importar cuando cambien. Los avisos al móvil o al correo son los que tenga puestos ese calendario en Google (por ejemplo, tres días antes).</p></section>
      ${tabla(`Vencido sin presentar (últimos ${ATRAS} días)`, L.filter((o) => o.fecha < hoy), hoy)}
      ${tabla(`Vence en los próximos ${F.dias} días`, L.filter((o) => o.fecha >= hoy), hoy)}
      <p class="hint">Son los plazos del Calendario Fiscal. Sale de aquí lo que se marque como presentado.</p></div>`;
  }
  function descargar() {
    const hoy = hoyUtc(), L = pendientes(eventos(F.soloEmp && !!S.sel), hoy, 0, 365);
    if (!L.length) { alert('No hay vencimientos pendientes que exportar.'); return; }
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([crearIcs(L)], { type: 'text/calendar' })), download: 'vencimientos-contagestion.ics' });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  document.addEventListener('change', (ev) => {
    const k = ev.target.dataset?.vence; if (!k) return;
    if (k === 'dias') F.dias = Number(ev.target.value); else F.soloEmp = ev.target.checked;
    render();
  });
  document.addEventListener('click', (ev) => { if (ev.target.closest?.('[data-vence-act="ics"]')) descargar(); });

  // Insignia de la pestaña: lo vencido y lo que vence en una semana.
  function insignia() {
    if (!S.empresas.length) return null;
    const hoy = hoyUtc(), L = pendientes(eventos(false), hoy, ATRAS, 7);
    const vencidos = L.filter((o) => o.fecha < hoy).length;
    return vencidos ? { t: `${vencidos} vencidos`, c: 'rojo' } : L.length ? { t: `${L.length} esta semana`, c: 'amar' } : { t: 'Al día', c: 'verde' };
  }

  return { tabs: { avisos: ['Avisos de vencimientos', 'Vencido y próximo · Google Calendar', vista] }, badges: { avisos: insignia } };
}
