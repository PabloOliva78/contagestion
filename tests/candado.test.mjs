import test from 'node:test';
import assert from 'node:assert/strict';
import { ponerCandado } from '../candado.js';

// base de datos de mentira con la misma forma de uso que la app
function base(filas) {
  const from = () => {
    const f = []; let op = 'select', val = null, uno = false;
    const q = {
      select: () => q, eq: (k, v) => { f.push((r) => r[k] === v); return q; }, maybeSingle: () => { uno = true; return q; },
      insert: (v) => { op = 'insert'; val = v; return q; }, update: (v) => { op = 'update'; val = v; return q; }, delete: () => { op = 'delete'; return q; },
      then: (ok, no) => {
        const hit = filas.filter((r) => f.every((x) => x(r)));
        if (op === 'insert') filas.push(...[val].flat().map((x) => structuredClone(x)));
        if (op === 'update') hit.forEach((r) => Object.assign(r, structuredClone(val)));
        if (op === 'delete') hit.forEach((r) => filas.splice(filas.indexOf(r), 1));
        const data = structuredClone(hit);
        return Promise.resolve({ data: uno ? data[0] ?? null : data, error: null }).then(ok, no);
      },
    };
    return q;
  };
  const avisos = [];
  const db = ponerCandado({ from }, (emp) => new Set(emp === 'e1' ? ['2026-10'] : []), (t) => avisos.push(t));
  return { db, filas, avisos };
}
const libro = () => ({ id: 'a', empresa_id: 'e1', tipo: 'fact-E', datos: { filas: [{ fecha: '2026-10-05', base: 1 }, { fecha: '2026-11-05', base: 2 }] } });

test('libro: el mes cerrado se queda como estaba y el abierto se guarda', async () => {
  const { db, filas, avisos } = base([libro()]);
  const nuevas = [{ fecha: '2026-10-05', base: 99 }, { fecha: '2026-11-05', base: 3 }];
  await db.from('registros').update({ datos: { filas: nuevas } }).eq('id', 'a');
  assert.deepEqual(filas[0].datos.filas.map((x) => x.base).sort(), [1, 3]);
  assert.deepEqual(nuevas.map((x) => x.base).sort(), [1, 3]);
  assert.equal(avisos.length, 1);
});

test('libro: no se borra si tiene un mes cerrado', async () => {
  const { db, filas } = base([libro()]);
  const { error } = await db.from('registros').delete().eq('id', 'a');
  assert.match(error.message, /bloqueados/);
  assert.equal(filas.length, 1);
});

test('SII recibidas y descarga completa de un mes cerrado', async () => {
  const { db, filas } = base([]);
  await db.from('registros').insert({ id: 'r', empresa_id: 'e1', tipo: 'sii-R', datos: { filas: [{ ej: 2026, per: '10' }, { ej: 2026, per: '11' }] } });
  await db.from('registros').insert({ id: 'w', empresa_id: 'e1', tipo: 'sii-raw-R-2026-10', datos: { filas: [{ k: 'x' }] } });
  assert.deepEqual(filas[0].datos.filas, [{ ej: 2026, per: '11' }]);
  assert.deepEqual(filas[1].datos.filas, []);
});

test('modelos: casillas del mes y del trimestre cerrados no cambian; otra empresa sí', async () => {
  const { db, filas } = base([{ id: 'm', empresa_id: 'e1', tipo: 'm303', ejercicio: 2026, datos: { 10: { c42: 1 } } }, { id: 'n', empresa_id: 'e2', tipo: 'm303', ejercicio: 2026, datos: { 10: { c42: 1 } } }]);
  await db.from('registros').update({ datos: { 10: { c42: 5 }, 11: { c42: 6 }, '4T': { c42: 7 } } }).eq('id', 'm');
  await db.from('registros').update({ datos: { 10: { c42: 5 } } }).eq('id', 'n');
  assert.deepEqual(filas[0].datos, { 10: { c42: 1 }, 11: { c42: 6 } });
  assert.deepEqual(filas[1].datos, { 10: { c42: 5 } });
});

test('desmarcar la liquidación y otros registros no se tocan', async () => {
  const { db, filas, avisos } = base([{ id: 'l', empresa_id: 'e1', tipo: 'liqiva', datos: { meses: ['2026-10'] } }]);
  await db.from('registros').update({ datos: { meses: [] } }).eq('id', 'l');
  assert.deepEqual(filas[0].datos.meses, []);
  assert.equal(avisos.length, 0);
});
