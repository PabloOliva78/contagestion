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
