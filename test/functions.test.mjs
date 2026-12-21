// 엑셀 만들기 기능이 프로그램 안에서 돌아가는지(가짜 데이터)
import assert from 'node:assert';
import os from 'node:os'; import fs from 'node:fs'; import path from 'node:path';
import { createRequire } from 'node:module';
import { unzipSync, strFromU8 } from 'fflate';
const require = createRequire(import.meta.url);
const { Store } = require('../electron/store.cjs');
const functions = require('../electron/functions/index.cjs');
const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'tm-fn-')));
store.create('PurchaseItem', { purchase_date: '2026-12-01', vendor_name: '오토만', part_no: '81.46610-6836', manufacturer: 'SEM', product_name: '드레그 링크', quantity: 2, unit_price: 100000, oem_part_nos: ['81.46610-6837'] });
const ledger = await functions.run('purchaseLedgerExport', { mode: 'date', date: '2026-12-01' }, { store });
assert.ok(ledger.base64 && ledger.count === 1, JSON.stringify(ledger).slice(0, 200));
const zip = unzipSync(Buffer.from(ledger.base64, 'base64'));
const sheet = strFromU8(zip['xl/worksheets/sheet1.xml']);
const strings = strFromU8(zip['xl/sharedStrings.xml']);
assert.ok(strings.includes('81.46610-6837'));
assert.ok(!sheet.includes('inlineStr'), '옛 엑셀 호환: 글자는 공유 문자열 표로');
// 직접 인쇄용 HTML
const html = await functions.run('purchaseLedgerExport', { mode: 'date', date: '2026-12-01', format: 'html' }, { store });
assert.ok(html.html.includes('81.46610-6836') && html.html.includes('81.46610-6837') && html.count === 1);
// 회사 양식은 저장소에 없다: 양식이 없으면 안내 문구, test/.templates 에 있으면 실제로 만들어 본다
const { createTemplates } = require('../electron/templates.cjs');
const emptyTemplates = createTemplates(fs.mkdtempSync(path.join(os.tmpdir(), 'tm-tpl-')));
const body = { form: 'check', items: [{ part_no: '1', product_name: 'a', quantity: 2, oem_numbers: ['2'] }], header: { date: '2026-12-03' }, title: '점검' };
await assert.rejects(functions.run('cartFormExport', body, { store, templates: emptyTemplates }), /엑셀 양식/);
assert.throws(() => emptyTemplates.save('A', Buffer.from('not xlsx')), /엑셀/);
const privateDir = path.join(path.dirname(new URL(import.meta.url).pathname), '.templates');
if (fs.existsSync(path.join(privateDir, '정비서_양식.xlsx'))) {
  const templates = createTemplates(fs.mkdtempSync(path.join(os.tmpdir(), 'tm-tpl-')));
  for (const [key, file] of [['A', '정비서_양식.xlsx'], ['B', '정기재고점검_양식.xlsx']]) templates.save(key, fs.readFileSync(path.join(privateDir, file)));
  const form = await functions.run('cartFormExport', body, { store, templates });
  assert.ok(form.base64 && form.filename.startsWith('정기재고점검_점검_'));
  const repair = await functions.run('cartFormExport', { ...body, form: 'repair' }, { store, templates });
  assert.ok(repair.base64 && repair.filename.startsWith('정비서_'));
  const restored = createTemplates(fs.mkdtempSync(path.join(os.tmpdir(), 'tm-tpl-')));
  assert.equal(restored.restore(templates.toBackup()), 2);
  console.log('(회사 양식으로도 확인)');
}
await assert.rejects(functions.run('garageFlowSync', {}, { store }));
console.log('functions ok');
