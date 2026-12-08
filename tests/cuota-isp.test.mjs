import test from 'node:test';
import assert from 'node:assert/strict';
import { ponerCuotaIsp } from '../cuota-isp.js';

const may = (asiento, debe, fecha = '2026-11-10') => ({ fecha, asiento, debe, haber: 0, firma: asiento });
const lib = (asiento, codigo, cuota, fecha = '2026-11-10') => ({ fecha, asiento, codigo, cuota, nombre: 'X' });

test('pone la cuota del libro solo donde no la hay', () => {
  const r = ponerCuotaIsp([may('HER-1', 21), may('HER-2', 0), may('HER-3', 5)], [
    lib('HER-2', 'S.ISP.NR', 80), lib('HER-2', 'S.ISP.RD', 2), lib('HER-3', 'S.ISP.NR', 5), lib('HER-4', 'S.ISP.NR', 4.21),
    lib('HER-5', 'S.NC.NR', 9), lib('HER-6', 'S.ISP.NR', 7, '2026-10-01')]);
  assert.deepEqual(r.map((l) => [l.asiento, l.debe]), [['HER-1', 21], ['HER-3', 5], ['HER-2', 82], ['HER-4', 4.21]]);
});

test('liquidación ficticia por las cuotas puestas, solo en meses liquidados', () => {
  const liq = { fecha: '2026-11-30', asiento: 'HER-4690', debe: 0, haber: 21, firma: 'l' };
  const r = ponerCuotaIsp([may('HER-110000001', 21), liq], [lib('HER-110000002', 'S.ISP.NR', 80), lib('HER-110000003', 'S.ISP.RD', 2)]);
  const f = r.at(-1);
  assert.deepEqual([f.asiento, f.fecha, f.haber, f.firma], ['HER-4690', '2026-11-30', 82, 'isp:liq:2026-11']);
  assert.equal(ponerCuotaIsp([may('HER-110000001', 21)], [lib('HER-110000002', 'S.ISP.NR', 80)]).length, 2);
});

test('intracomunitarias en la 4722.0, aunque la cuenta venga vacía', () => {
  const ext = [may('HER-110000001', 21), { fecha: '2026-11-30', asiento: 'HER-4690', debe: 0, haber: 21, firma: 'l' }];
  const r = ponerCuotaIsp([], [lib('HER-110000002', 'S.UE.NR', 80), lib('HER-110000003', 'S.ISP.NR', 5)], ext, 'c472200');
  assert.deepEqual(r.map((l) => [l.cuenta, l.debe, l.haber, l.firma]), [['472200000', 80, 0, 'isp:ue:110000002'], ['472200000', 0, 80, 'isp:ue:liq:2026-11']]);
});
