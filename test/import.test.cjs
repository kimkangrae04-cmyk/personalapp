// 가져오기 · 백업 왕복 테스트(가짜 데이터)
const assert = require('assert');
const os = require('os'), fs = require('fs'), path = require('path');
const { Store } = require('../electron/store.cjs');
const { importData, buildBackup } = require('../electron/importer.cjs');
(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-imp-'));
  const store = new Store(path.join(root, 'data'));
  const filesDir = path.join(root, 'files');
  const url = 'https://base44.app/api/apps/x/files/mp/public/x/abc_photo.png';
  const url2 = 'https://base44.app/api/apps/x/files/mp/public/x/def_missing.jpg';
  const png = Buffer.from('89504e470d0a1a0a', 'hex');
  const data = {
    format: 'trade-manager-export', version: 1,
    entities: {
      PurchaseItem: [{ id: 'a1', purchase_date: '2026-11-01', part_no: '1', gf_purchase_id: 'x', created_by_id: 'u' }],
      PartImage: [{ id: 'i1', part_key: 'k', file_url: url }, { id: 'i2', part_key: 'k2', file_url: url2 }],
      GFPartLink: [{ id: 'g' }],
    },
    settings: { 'tm-cart': '[]' },
    files: { [url]: 'data:image/png;base64,' + png.toString('base64') },
    file_urls: [url, url2],
  };
  const r = await importData(data, { store, filesDir, fetchFn: async (u) => { if (u === url2) return { mime: 'image/jpeg', bytes: Buffer.from('ffd8ff', 'hex') }; throw new Error('x'); } });
  assert.equal(r.counts.PurchaseItem, 1);
  assert.equal(r.counts.GFPartLink, undefined);
  assert.equal(r.images.saved, 1); assert.equal(r.images.downloaded, 1);
  const item = store.filter('PurchaseItem').items[0];
  assert.equal(item.gf_purchase_id, undefined); assert.equal(item.created_by_id, undefined);
  const imgs = store.filter('PartImage').items;
  for (const im of imgs) { assert.ok(im.file_url.startsWith('tmfile://local/')); assert.ok(fs.existsSync(path.join(filesDir, im.file_url.slice('tmfile://local/'.length)))); }
  // 백업 → 다른 곳에 다시 가져오기
  const backup = buildBackup({ store, filesDir, settings: { 'tm-cart': '[1]' } });
  const store2 = new Store(path.join(root, 'data2'));
  const r2 = await importData(JSON.parse(JSON.stringify(backup)), { store: store2, filesDir: path.join(root, 'files2') });
  assert.equal(r2.counts.PartImage, 2); assert.equal(r2.images.saved, 2);
  assert.equal(r2.settings['tm-cart'], '[1]');
  console.log('import ok');
})().catch((e) => { console.error(e); process.exit(1); });
