// Lógica contable pura (sin pantalla): se usa en el navegador y en las pruebas.
// Todos los importes se guardan en céntimos (enteros) para evitar errores de redondeo.
(function (global) {
  // ---------- Importes y fechas ----------
  function aCentimos(texto) {
    if (typeof texto === 'number') return Math.round(texto * 100);
    let s = String(texto == null ? '' : texto).trim().replace(/[\s€]/g, '');
    if (!s) return 0;
    if (s.includes(',')) {
      if (!/^-?(\d+|\d{1,3}(\.\d{3})+),\d{0,2}$/.test(s)) return NaN;
      s = s.replace(/\./g, '').replace(',', '.');
    } else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) {
      s = s.replace(/\./g, '');
    } else if (!/^-?\d+(\.\d{1,2})?$/.test(s)) {
      return NaN;
    }
    return Math.round(Number(s) * 100);
  }

  function formato(c) {
    const abs = Math.abs(c);
    const entero = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (c < 0 ? '-' : '') + entero + ',' + String(abs % 100).padStart(2, '0');
  }

  function fechaValida(f) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f || '')) return false;
    const d = new Date(f + 'T00:00:00Z');
    return !isNaN(d) && d.toISOString().slice(0, 10) === f;
  }

  const ejercicioDe = a => Number(a.fecha.slice(0, 4));

  // ---------- Cuentas ----------
  // Nombre de una cuenta: el suyo o el heredado de la cuenta superior más próxima.
  function nombreCuenta(cuentas, codigo) {
    const mapa = cuentas instanceof Map ? cuentas : new Map(cuentas.map(c => [c.codigo, c.nombre]));
    for (let n = codigo.length; n >= 3; n--) {
      const nombre = mapa.get(codigo.slice(0, n));
      if (nombre) return nombre;
    }
    return null;
  }

  // ---------- Asientos ----------
  function validarAsiento(asiento, cuentas) {
    const errores = [];
    if (!fechaValida(asiento.fecha)) errores.push('La fecha no es válida.');
    if (!String(asiento.concepto || '').trim()) errores.push('Falta el concepto.');
    const lineas = asiento.lineas || [];
    if (lineas.length < 2) errores.push('Un asiento necesita al menos dos apuntes.');
    let debe = 0, haber = 0;
    lineas.forEach((l, i) => {
      const n = 'Apunte ' + (i + 1) + ': ';
      if (!/^\d{3,12}$/.test(l.cuenta)) errores.push(n + 'la cuenta debe tener entre 3 y 12 cifras.');
      else if (!nombreCuenta(cuentas, l.cuenta)) errores.push(n + 'la cuenta ' + l.cuenta + ' no está en el plan.');
      if (!Number.isSafeInteger(l.debe) || !Number.isSafeInteger(l.haber)) errores.push(n + 'importe no válido.');
      else {
        if (l.debe !== 0 && l.haber !== 0) errores.push(n + 'indique Debe o Haber, no los dos.');
        if (l.debe === 0 && l.haber === 0) errores.push(n + 'falta el importe.');
        debe += l.debe;
        haber += l.haber;
      }
    });
    if (!errores.length && debe !== haber) {
      errores.push('El asiento no cuadra: diferencia de ' + formato(debe - haber) + '.');
    }
    return errores;
  }

  const ORDEN_TIPO = { apertura: 0, normal: 1, regularizacion: 2, cierre: 3 };

  // Asientos de un ejercicio ordenados y numerados.
  function diario(asientos, ejercicio) {
    return asientos
      .filter(a => ejercicioDe(a) === ejercicio)
      .sort((a, b) =>
        (a.tipo === 'apertura' ? 0 : 1) - (b.tipo === 'apertura' ? 0 : 1) ||
        a.fecha.localeCompare(b.fecha) ||
        ORDEN_TIPO[a.tipo] - ORDEN_TIPO[b.tipo] ||
        a.orden - b.orden)
      .map((a, i) => Object.assign({ numero: i + 1 }, a));
  }

  // Sumas y saldos por cuenta. saldo > 0 es deudor, saldo < 0 acreedor.
  function saldos(asientos, filtro) {
    const mapa = new Map();
    for (const a of asientos) {
      if (filtro && !filtro(a)) continue;
      for (const l of a.lineas) {
        const s = mapa.get(l.cuenta) || { cuenta: l.cuenta, debe: 0, haber: 0, saldo: 0 };
        s.debe += l.debe;
        s.haber += l.haber;
        s.saldo = s.debe - s.haber;
        mapa.set(l.cuenta, s);
      }
    }
    return [...mapa.values()].sort((a, b) => a.cuenta.localeCompare(b.cuenta));
  }

  // Regla con el prefijo más largo que coincide con la cuenta.
  function regla(reglas, cuenta) {
    let mejor = null, largo = 0;
    for (const r of reglas) {
      for (const p of r.prefijos) {
        if (p.length > largo && cuenta.startsWith(p)) { mejor = r; largo = p.length; }
      }
    }
    return mejor;
  }

  // ---------- Cuenta de pérdidas y ganancias ----------
  const p = s => s.split(' ');
  const PYG = [
    { id: 'cifra', bloque: 'explotacion', nombre: 'Importe neto de la cifra de negocios', prefijos: p('70') },
    { id: 'varex', bloque: 'explotacion', nombre: 'Variación de existencias de productos terminados y en curso', prefijos: p('71 6930 7930') },
    { id: 'trab', bloque: 'explotacion', nombre: 'Trabajos realizados por la empresa para su activo', prefijos: p('73') },
    { id: 'aprov', bloque: 'explotacion', nombre: 'Aprovisionamientos', prefijos: p('60 61 6931 6932 6933 7931 7932 7933') },
    { id: 'otrosing', bloque: 'explotacion', nombre: 'Otros ingresos de explotación', prefijos: p('74 75') },
    { id: 'personal', bloque: 'explotacion', nombre: 'Gastos de personal', prefijos: p('64 7950 7957') },
    { id: 'otrosgas', bloque: 'explotacion', nombre: 'Otros gastos de explotación', prefijos: p('62 631 634 636 639 65 694 695 794 7954') },
    { id: 'amort', bloque: 'explotacion', nombre: 'Amortización del inmovilizado', prefijos: p('68') },
    { id: 'subv', bloque: 'explotacion', nombre: 'Imputación de subvenciones de inmovilizado', prefijos: p('746') },
    { id: 'exceso', bloque: 'explotacion', nombre: 'Excesos de provisiones', prefijos: p('7951 7952 7955 7956') },
    { id: 'detinm', bloque: 'explotacion', nombre: 'Deterioro y resultado por enajenaciones del inmovilizado', prefijos: p('670 671 672 690 691 692 770 771 772 790 791 792') },
    { id: 'otrosres', bloque: 'explotacion', nombre: 'Otros resultados', prefijos: p('6 7 678 778') },
    { id: 'ingfin', bloque: 'financiero', nombre: 'Ingresos financieros', prefijos: p('76') },
    { id: 'gasfin', bloque: 'financiero', nombre: 'Gastos financieros', prefijos: p('66') },
    { id: 'razon', bloque: 'financiero', nombre: 'Variación de valor razonable en instrumentos financieros', prefijos: p('663 763') },
    { id: 'cambio', bloque: 'financiero', nombre: 'Diferencias de cambio', prefijos: p('668 768') },
    { id: 'detfin', bloque: 'financiero', nombre: 'Deterioro y resultado de instrumentos financieros', prefijos: p('666 667 673 675 696 697 698 699 766 773 775 796 797 798 799') },
    { id: 'impuesto', bloque: 'impuesto', nombre: 'Impuesto sobre beneficios', prefijos: p('6300 6301 633 638') }
  ];

  function perdidasGanancias(asientos, ejercicio) {
    const lineas = PYG.map(r => ({ id: r.id, bloque: r.bloque, nombre: r.nombre, importe: 0, cuentas: [] }));
    const porId = new Map(lineas.map(l => [l.id, l]));
    const filtro = a => ejercicioDe(a) === ejercicio && a.tipo !== 'regularizacion' && a.tipo !== 'cierre';
    for (const s of saldos(asientos, filtro)) {
      if (!/^[67]/.test(s.cuenta) || !s.saldo) continue;
      const l = porId.get(regla(PYG, s.cuenta).id);
      l.importe -= s.saldo; // ingresos en positivo, gastos en negativo
      l.cuentas.push({ cuenta: s.cuenta, importe: -s.saldo });
    }
    const suma = b => lineas.filter(l => l.bloque === b).reduce((t, l) => t + l.importe, 0);
    const explotacion = suma('explotacion');
    const financiero = suma('financiero');
    const impuesto = suma('impuesto');
    return {
      lineas, explotacion, financiero,
      antesImpuestos: explotacion + financiero,
      resultado: explotacion + financiero + impuesto
    };
  }

  // ---------- Balance de situación ----------
  const SECCIONES = {
    anc: { masa: 'activo', nombre: 'Activo no corriente' },
    exist: { masa: 'activo', nombre: 'Existencias' },
    deud: { masa: 'activo', nombre: 'Deudores comerciales y otras cuentas a cobrar' },
    invcp: { masa: 'activo', nombre: 'Inversiones a corto plazo y otros activos corrientes' },
    efect: { masa: 'activo', nombre: 'Efectivo y equivalentes' },
    pn: { masa: 'patrimonio', nombre: 'Patrimonio neto' },
    pnc: { masa: 'pasivo', nombre: 'Pasivo no corriente' },
    deudcp: { masa: 'pasivo', nombre: 'Deudas a corto plazo y otros pasivos corrientes' },
    acre: { masa: 'pasivo', nombre: 'Acreedores comerciales y otras cuentas a pagar' }
  };

  // "deudor" y "acreedor": sección según el signo del saldo.
  const r = (prefijos, deudor, acreedor) => ({ prefijos: p(prefijos), deudor, acreedor: acreedor || deudor });
  const BALANCE = [
    r('1', 'pn'), r('8 9', 'pn'),
    r('14 15 16 17 18 19', 'pnc'),
    r('2', 'anc'),
    r('3', 'exist'),
    r('4', 'deud', 'acre'),
    r('407', 'exist'),
    r('474', 'anc'), r('479', 'pnc'),
    r('480', 'invcp'), r('485', 'deudcp'),
    r('490 493', 'deud'),
    r('499', 'acre'),
    r('5', 'invcp', 'deudcp'),
    r('57', 'efect', 'deudcp'),
    r('59', 'invcp')
  ];

  function balance(asientos, ejercicio) {
    const secciones = {};
    for (const id in SECCIONES) secciones[id] = Object.assign({ id, total: 0, cuentas: [] }, SECCIONES[id]);
    let resultado = 0;
    const filtro = a => ejercicioDe(a) === ejercicio && a.tipo !== 'cierre';
    for (const s of saldos(asientos, filtro)) {
      if (!s.saldo) continue;
      if (/^[67]/.test(s.cuenta)) { resultado -= s.saldo; continue; }
      const reg = regla(BALANCE, s.cuenta);
      const sec = secciones[s.saldo > 0 ? reg.deudor : reg.acreedor];
      const importe = sec.masa === 'activo' ? s.saldo : -s.saldo;
      sec.total += importe;
      sec.cuentas.push({ cuenta: s.cuenta, importe });
    }
    if (resultado) {
      secciones.pn.total += resultado;
      secciones.pn.cuentas.push({ cuenta: '', nombre: 'Resultado del ejercicio (sin regularizar)', importe: resultado });
    }
    const total = masa => Object.values(secciones).filter(s => s.masa === masa).reduce((t, s) => t + s.total, 0);
    return { secciones, activo: total('activo'), patrimonio: total('patrimonio'), pasivo: total('pasivo') };
  }

  // ---------- Cierre del ejercicio ----------
  // Devuelve los asientos de regularización, cierre y apertura del año siguiente.
  function asientosDeCierre(asientos, ejercicio) {
    const delAnio = asientos.filter(a => ejercicioDe(a) === ejercicio);
    const apunte = (cuenta, saldo) => ({ cuenta, concepto: '', debe: saldo > 0 ? saldo : 0, haber: saldo < 0 ? -saldo : 0 });
    const nuevos = [];

    const gestion = saldos(delAnio).filter(s => /^[67]/.test(s.cuenta) && s.saldo);
    let regularizacion = null;
    if (gestion.length) {
      const lineas = gestion.map(s => apunte(s.cuenta, -s.saldo));
      const neto = gestion.reduce((t, s) => t + s.saldo, 0);
      if (neto) lineas.push(apunte('129', neto));
      regularizacion = { tipo: 'regularizacion', fecha: ejercicio + '-12-31', concepto: 'Regularización de ingresos y gastos', lineas };
      nuevos.push(regularizacion);
    }

    const finales = saldos(regularizacion ? delAnio.concat(regularizacion) : delAnio).filter(s => s.saldo);
    if (finales.length) {
      nuevos.push({ tipo: 'cierre', fecha: ejercicio + '-12-31', concepto: 'Asiento de cierre', lineas: finales.map(s => apunte(s.cuenta, -s.saldo)) });
      nuevos.push({ tipo: 'apertura', fecha: (ejercicio + 1) + '-01-01', concepto: 'Asiento de apertura', lineas: finales.map(s => apunte(s.cuenta, s.saldo)) });
    }
    return nuevos;
  }

  // ---------- CSV (separador ; para Excel en español) ----------
  function csv(filas) {
    return '﻿' + filas.map(f => f.map(v => {
      let s = String(v == null ? '' : v);
      // Evita que Excel interprete un texto como fórmula.
      if (/^[=+@\t\r]/.test(s) || (/^-/.test(s) && !/^-[\d.,]+$/.test(s))) s = "'" + s;
      return /[";\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }).join(';')).join('\r\n');
  }

  // ---------- Copias de seguridad ----------
  // Comprueba y limpia una copia importada; lanza un error si no es válida.
  function leerCopia(datos) {
    const mal = m => { throw new Error('La copia no es válida: ' + m); };
    if (!datos || datos.app !== 'ContaGestion' || !Array.isArray(datos.empresas)) mal('no es un fichero de ContaGestión.');
    const texto = v => (typeof v === 'string' ? v : '');
    const empresas = datos.empresas.map((e, i) => {
      if (!e || !texto(e.nombre) || !Array.isArray(e.cuentas) || !Array.isArray(e.asientos)) mal('empresa ' + (i + 1) + ' incompleta.');
      const cuentas = e.cuentas.map(c => {
        if (!c || !/^\d{3,12}$/.test(c.codigo) || !texto(c.nombre)) mal('hay una cuenta incorrecta.');
        return { codigo: c.codigo, nombre: c.nombre };
      });
      let orden = 0;
      const asientos = e.asientos.map(a => {
        if (!a || !Array.isArray(a.lineas) || !(a.tipo in ORDEN_TIPO)) mal('hay un asiento incorrecto.');
        const limpio = {
          id: 'a' + (++orden), orden, tipo: a.tipo, fecha: texto(a.fecha), concepto: texto(a.concepto),
          documento: texto(a.documento),
          lineas: a.lineas.map(l => ({ cuenta: texto(l && l.cuenta), concepto: texto(l && l.concepto), debe: l && l.debe, haber: l && l.haber }))
        };
        const errores = validarAsiento(limpio, cuentas);
        if (errores.length) mal('asiento del ' + limpio.fecha + ' en ' + e.nombre + '. ' + errores[0]);
        return limpio;
      });
      const cerrados = Array.isArray(e.cerrados) ? e.cerrados.filter(Number.isInteger) : [];
      const documentos = (Array.isArray(e.documentos) ? e.documentos : []).map(d => {
        if (!d || !/^[\w-]+$/.test(d.driveId) || !texto(d.nombre)) mal('hay un documento incorrecto.');
        return {
          driveId: d.driveId, nombre: d.nombre, tipo: texto(d.tipo),
          tamano: Number.isSafeInteger(d.tamano) ? d.tamano : 0,
          ejercicio: Number.isInteger(d.ejercicio) ? d.ejercicio : 0,
          fecha: texto(d.fecha), descripcion: texto(d.descripcion)
        };
      });
      return { id: 'e' + (i + 1), nombre: e.nombre, nif: texto(e.nif), cuentas, asientos, cerrados, documentos };
    });
    return { app: 'ContaGestion', version: 1, empresas };
  }

  const API = {
    aCentimos, formato, fechaValida, ejercicioDe, nombreCuenta, validarAsiento, diario, saldos,
    perdidasGanancias, balance, asientosDeCierre, csv, leerCopia
  };
  if (typeof module !== 'undefined') module.exports = API;
  else global.Core = API;
})(this);
