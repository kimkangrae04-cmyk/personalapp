import assert from 'node:assert/strict';
import { monthPeriod, quarterPeriod, customPeriod, previousPeriod, currentQuarter, summarize, foldOthers, changeRate, compactWon, niceTicks } from '../src/lib/purchase-stats.js';

assert.deepEqual([monthPeriod(2026, 2).from, monthPeriod(2026, 2).to], ['2026-02-01', '2026-02-28']);
assert.deepEqual([monthPeriod(2024, 2).to], ['2024-02-29']);
assert.equal(previousPeriod(monthPeriod(2026, 1)).label, '2025년 12월');
assert.deepEqual([quarterPeriod(2026, 4).from, quarterPeriod(2026, 4).to], ['2026-10-01', '2026-12-31']);
assert.equal(previousPeriod(quarterPeriod(2026, 1)).label, '2025년 4분기');
assert.equal(currentQuarter('2026-12-08').q, 4);
const c = customPeriod('2026-12-10', '2026-12-01');
assert.deepEqual([c.from, c.to], ['2026-12-01', '2026-12-10']);
const pc = previousPeriod(c);
assert.deepEqual([pc.from, pc.to], ['2026-11-21', '2026-11-30']);

const items = [
  { purchase_date: '2026-12-01', vendor_name: '대종', quantity: 2, unit_price: 1000 },
  { purchase_date: '2026-12-05', vendor_name: '아라', quantity: 1, unit_price: 5000 },
  { purchase_date: '2026-12-31', vendor_name: '대종', quantity: 1, unit_price: 500 },
  { purchase_date: '2027-01-01', vendor_name: '대종', quantity: 9, unit_price: 9999 },
  { purchase_date: '2026-12-02', vendor_name: '', quantity: 1, unit_price: 100 },
];
const s = summarize(items, monthPeriod(2026, 12), (i) => i.quantity * i.unit_price);
assert.equal(s.total, 7600); assert.equal(s.lines, 4);
assert.deepEqual(s.vendors.map((v) => [v.vendor, v.amount, v.lines]), [['아라', 5000, 1], ['대종', 2500, 2], ['거래처 미정', 100, 1]]);
const f = foldOthers(s.vendors, 2);
assert.equal(f.length, 2); assert.equal(f[1].vendor, '기타 2곳'); assert.equal(f[1].amount, 2600);
assert.equal(changeRate(150, 100), 50); assert.equal(changeRate(5, 0), null);
assert.equal(compactWon(3_120_000), '312만'); assert.equal(compactWon(85_000), '8.5만'); assert.equal(compactWon(123_000_000), '1억 2,300만'); assert.equal(compactWon(8500), '8,500');
assert.deepEqual(niceTicks(3_120_000), [0, 1_000_000, 2_000_000, 3_000_000, 4_000_000]);
console.log('purchase stats ok');
