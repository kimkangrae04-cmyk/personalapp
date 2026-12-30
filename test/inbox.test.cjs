const assert = require('assert');
const os = require('os'), fs = require('fs'), path = require('path');
const { Store } = require('../electron/store.cjs');
const { applyRequest, createInbox, changedEntities } = require('../electron/inbox.cjs');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-inbox-'));
const s = new Store(path.join(dir, 'data'));
const old = s.create('PurchaseItem', { purchase_date: '2026-12-09', vendor_name: '원오토', part_no: '81.27120-6198', quantity: 3, unit_price: 140000 });
s.create('Vendor', { name: '원오토' });
s.create('PartHazard', { part_key: JSON.stringify(['part', 'bad-1', '']), reason: '시험용 위험 품목입니다 주문 금지 시험용' });
const req = { v: 1, request_id: 'pd-test-0001', source: 'PhotoDrop', items: [
  { purchase_date: '2026-12-10', vendor_name: '원오토', part_no: '81.27120-6198', product_name: 'ABS 센서(긴)', manufacturer: 'WABCO', quantity: 3, unit_price: 140000 },
  { purchase_date: '2026-12-11', vendor_name: '새거래처', part_no: '81.47501-6079', quantity: 1, unit_price: 25000 },
] };
const r1 = applyRequest(s, req, '2026-12-10');
assert.equal(r1.created.length, 2);
const rows = s.table('PurchaseItem');
assert.equal(rows.length, 3);
assert.deepEqual(s.get('PurchaseItem', old.id).quantity, 3, '기존 기록은 그대로');
assert.equal(rows.find((r) => r.inbox_ref === 'pd-test-0001#0').purchase_status, 'confirmed');
assert.equal(rows.find((r) => r.inbox_ref === 'pd-test-0001#1').purchase_status, 'planned');
assert.ok(s.table('Vendor').some((v) => v.name === '새거래처'));
assert.ok(s.table('Manufacturer').some((m) => m.name === 'WABCO'));
// 같은 요청을 다시 보내도 두 번 들어가지 않는다
const r2 = applyRequest(s, req, '2026-12-10');
assert.equal(r2.created.length, 0); assert.equal(r2.skipped.length, 2);
assert.equal(s.table('PurchaseItem').length, 3);
// 위험 품목, 빈 수량은 넣지 않는다
const r3 = applyRequest(s, { request_id: 'pd-test-0002', items: [{ purchase_date: '2026-12-10', vendor_name: '원오토', part_no: 'BAD-1', quantity: 1 }, { purchase_date: '2026-12-10', vendor_name: '원오토', part_no: 'X1', quantity: 0 }] }, '2026-12-10');
assert.equal(r3.created.length, 0); assert.equal(r3.errors.length, 2); assert.equal(r3.ok, false);
assert.equal(applyRequest(s, { request_id: '../x', items: [{}] }).ok, false);
// 폴더로 받기: 요청 파일 → 결과 파일, 요청은 치워짐, 디스크에 저장됨
const inbox = path.join(dir, 'inbox');
let changed = 0;
const box = createInbox({ store: s, dir: inbox, onChanged: () => changed++ });
fs.writeFileSync(path.join(inbox, 'pd-test-0003.json'), JSON.stringify({ request_id: 'pd-test-0003', items: [{ purchase_date: '2026-12-10', vendor_name: '원오토', part_no: '51.06500-7130', quantity: 1, unit_price: 300000 }] }));
box.run();
assert.ok(!fs.existsSync(path.join(inbox, 'pd-test-0003.json')));
const res = JSON.parse(fs.readFileSync(path.join(inbox, 'done', 'pd-test-0003.json'), 'utf8'));
assert.equal(res.ok, true); assert.equal(res.created.length, 1); assert.equal(changed, 1);
const onDisk = JSON.parse(fs.readFileSync(path.join(dir, 'data', 'PurchaseItem.json'), 'utf8'));
assert.equal(onDisk.length, 4);
// 같은 요청 파일을 다시 놓아도 한 번만, 결과 파일은 덮어쓰지 않고 따로
fs.writeFileSync(path.join(inbox, 'pd-test-0003.json'), JSON.stringify({ request_id: 'pd-test-0003', items: [{ purchase_date: '2026-12-10', vendor_name: '원오토', part_no: '51.06500-7130', quantity: 1, unit_price: 300000 }] }));
box.run();
assert.equal(s.table('PurchaseItem').length, 4);
assert.ok(fs.existsSync(path.join(inbox, 'done', 'pd-test-0003-2.json')));
// 부품명: 등록된 이름이 있으면 그 이름으로, 비어 있으면 채움. 미정은 미래만
const r4 = applyRequest(s, { request_id: 'pd-test-0004', items: [
  { purchase_date: '2026-12-10', vendor_name: '원오토', part_no: '81.27120-6198', manufacturer: 'WABCO', product_name: '다른 이름', quantity: 1 },
  { purchase_date: '2026-12-10', vendor_name: '원오토', part_no: '81.27120-6198', manufacturer: 'WABCO', quantity: 1 },
  { purchase_date: '2026-12-10', vendor_name: '미정', part_no: 'Z9', quantity: 1 },
  { purchase_date: '2026-12-12', vendor_name: '미정', part_no: 'Z9', quantity: 1 },
] }, '2026-12-10');
const got = r4.created.map((id) => s.get('PurchaseItem', id));
assert.equal(got[0].product_name, 'ABS 센서(긴)'); assert.equal(got[1].product_name, 'ABS 센서(긴)');
assert.equal(r4.names.length, 1); assert.equal(r4.errors.length, 1); assert.equal(got[2].vendor_name, '미정');
assert.ok(!s.table('Vendor').some((v) => v.name === '미정'));
// 거래처만 더하기: 새 이름은 추가, 같은 이름(대소문자 무시)은 그대로, 다시 보내도 한 번만
const before = s.table('Vendor').length;
const r5 = applyRequest(s, { request_id: 'pd-test-0005', vendors: [{ name: '디디엠 대덕', memo: '사업자 101-01-84836' }, { name: '원오토' }] }, '2026-12-11');
assert.equal(r5.ok, true); assert.equal(s.table('Vendor').length, before + 1);
assert.deepEqual(r5.vendors.map((v) => v.existed), [false, true]);
assert.equal(s.table('Vendor').find((v) => v.name === '디디엠 대덕').memo, '사업자 101-01-84836');
applyRequest(s, { request_id: 'pd-test-0006', vendors: [{ name: '디디엠 대덕' }] }, '2026-12-11');
assert.equal(s.table('Vendor').length, before + 1);
assert.equal(applyRequest(s, { request_id: 'pd-test-0007', vendors: [{ name: '미정' }] }).ok, false);
// 폴더로 받기에서도 거래처만 더하면 디스크에 저장
fs.writeFileSync(path.join(inbox, 'pd-test-0008.json'), JSON.stringify({ request_id: 'pd-test-0008', vendors: [{ name: '새거래처2' }] }));
box.run();
assert.ok(JSON.parse(fs.readFileSync(path.join(dir, 'data', 'Vendor.json'), 'utf8')).some((v) => v.name === '새거래처2'));
// 부품 닉네임: 더하기·빼기만 반영 (그사이 화면에서 넣은 닉네임은 그대로), 비면 줄을 지움, 화면과 같은 부품 키
const key6198 = JSON.stringify(['part', '81.27120-6198', 'wabco']);
const r9 = applyRequest(s, { request_id: 'pd-test-0009', nicknames: [{ part_no: '81.27120-6198', manufacturer: 'WABCO', add: ['긴 센서', ' 긴  센서 ', 'ABS'] }] });
assert.equal(r9.ok, true);
assert.deepEqual(s.table('PartNickname').find((r) => r.part_key === key6198).nicknames, ['긴 센서', 'ABS']);
s.update('PartNickname', s.table('PartNickname').find((r) => r.part_key === key6198).id, { nicknames: ['긴 센서', 'ABS', '화면에서 넣은 것'] });
applyRequest(s, { request_id: 'pd-test-0010', nicknames: [{ part_no: '81.27120-6198', manufacturer: 'wabco', add: ['뒤 센서'], remove: ['abs'] }] });
assert.deepEqual(s.table('PartNickname').find((r) => r.part_key === key6198).nicknames, ['긴 센서', '화면에서 넣은 것', '뒤 센서']);
applyRequest(s, { request_id: 'pd-test-0011', nicknames: [{ part_no: '81.27120-6198', manufacturer: 'WABCO', remove: ['긴 센서', '화면에서 넣은 것', '뒤 센서'] }] });
assert.ok(!s.table('PartNickname').some((r) => r.part_key === key6198));
// 매입과 함께 보내도 되고, 폴더로 받으면 디스크에 저장
changed = 0;
fs.writeFileSync(path.join(inbox, 'pd-test-0012.json'), JSON.stringify({ request_id: 'pd-test-0012', items: [{ purchase_date: '2026-12-10', vendor_name: '원오토', part_no: 'N1', manufacturer: 'M', quantity: 1, unit_price: 1 }], nicknames: [{ part_no: 'N1', manufacturer: 'M', add: ['별명'] }] }));
box.run();
assert.equal(changed, 1);
assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'data', 'PartNickname.json'), 'utf8')).find((r) => r.part_key === JSON.stringify(['part', 'n1', 'm'])).nicknames, ['별명']);
// part_key를 그대로 주면 그 부품에 (이름으로 만든 부품도)
const nameKey = JSON.stringify(['name', '뒤 브레이크 호스', '']);
applyRequest(s, { request_id: 'pd-test-0013', nicknames: [{ part_key: nameKey, add: ['뒷호스'] }] });
assert.deepEqual(s.table('PartNickname').find((r) => r.part_key === nameKey).nicknames, ['뒷호스']);
assert.equal(applyRequest(s, { request_id: 'pd-test-0014', nicknames: [{ part_key: '["x"]', add: ['a'] }] }).ok, false);

// ── 지점 PC: 받기 함 요청을 본점으로 넘김 (apply) ──
// 부품 사진: 대표가 없으면 대표로, 있으면 추가 사진으로. 같은 사진(ref)은 사람이 지운 뒤에도 다시 넣지 않는다
{
  const ps = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'tm-photo-'))); let n = 0; const saved = [];
  const save = (f) => { saved.push(f); return { file_url: 'tmfile://local/s' + (++n) + '.jpg' }; };
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('사진')]).toString('base64');
  const k1 = JSON.stringify(['part', 'a-1', 'wabco']), k2 = JSON.stringify(['part', 'b-2', '']);
  const mine = ps.create('PartImage', { part_key: k2, file_url: 'tmfile://local/mine.jpg' });
  const send = (id, photos, opt = { save }) => applyRequest(ps, { request_id: id, source: 'PhotoDrop', photos }, undefined, opt);
  const p1 = send('pd-photo-1', [{ part_key: k1, ref: 'site#1', base64: jpg }, { part_key: k2, ref: 'site#2', base64: jpg }]);
  assert.equal(p1.ok, true); assert.deepEqual(p1.photos.map((x) => [x.added, x.extra]), [[true, false], [true, true]]);
  assert.deepEqual(changedEntities(p1), ['PartImage']); assert.equal(saved[0].type, 'image/jpeg');
  assert.deepEqual(ps.get('PartImage', mine.id).file_url, 'tmfile://local/mine.jpg', '기존 대표 사진은 그대로');
  assert.equal(ps.table('PartImage').filter((r) => r.part_key === k2 && !r.extra).length, 1);
  for (const r of [...ps.table('PartImage')]) if (r.inbox_ref === 'site#1') ps.delete('PartImage', r.id);
  const p2 = send('pd-photo-2', [{ part_key: k1, ref: 'site#1', base64: jpg }]);
  assert.equal(p2.ok, true); assert.equal(p2.photos[0].added, false); assert.equal(ps.table('PartImage').length, 2); assert.equal(n, 2);
  // 사진이 아닌 것·부품이 이상한 것·저장할 수 없을 때는 넣지 않고 사유를 남긴다 (ref도 적지 않아 다음에 다시 할 수 있다)
  for (const bad of [[{ part_key: k1, ref: 'x1', base64: Buffer.from('<script>').toString('base64') }], [{ part_key: 'a', ref: 'x2', base64: jpg }], [{ part_key: k1, base64: jpg }]]) { const r = send('pd-photo-3', bad); assert.equal(r.ok, false); assert.equal(r.errors.length, 1); }
  assert.equal(send('pd-photo-4', [{ part_key: k1, ref: 'x5', base64: jpg }], {}).ok, false);
  assert.equal(ps.table('InboxPhoto').length, 2);
}
// 매입 기록의 거래처만 바꾸기: 나머지 칸은 그대로, 그사이 바뀐 기록은 고치지 않는다
{
  const vs = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'tm-vend-')));
  vs.create('Vendor', { name: '원오토' }); vs.create('Vendor', { name: '대덕' });
  const a = vs.create('PurchaseItem', { purchase_date: '2026-12-24', vendor_name: '대덕', part_no: 'A-1', product_name: '센서', manufacturer: 'WABCO', quantity: 3, unit_price: 1000, memo: '택배', oem_part_nos: ['1'] });
  const b = vs.create('PurchaseItem', { purchase_date: '2026-12-24', vendor_name: '오토만', part_no: 'B-2', quantity: 1, unit_price: 5 });
  const move = (list) => applyRequest(vs, { request_id: 'pd-vendor-1', source: 'PhotoDrop', vendor_changes: list }, '2026-12-24');
  const r1 = move([{ id: a.id, from: '대덕', to: ' 원오토 ' }]);
  assert.equal(r1.ok, true); assert.deepEqual(changedEntities(r1), ['PurchaseItem']);
  const { updated_date: u1, ...after } = vs.get('PurchaseItem', a.id), { updated_date: u0, ...before } = a;
  assert.ok(u1 && u0); assert.deepEqual(after, { ...before, vendor_name: '원오토' });
  assert.equal(move([{ id: a.id, from: '대덕', to: '원오토' }]).vendor_changes[0].changed, false, '같은 요청을 다시 해도 괜찮다');
  const r2 = move([{ id: b.id, from: '대덕', to: '원오토' }, { id: 'none', from: 'x', to: '원오토' }, { id: b.id, from: '오토만', to: '' }, { id: b.id, from: '오토만', to: '미정' }]);
  assert.equal(r2.ok, false); assert.equal(r2.errors.length, 4); assert.equal(vs.get('PurchaseItem', b.id).vendor_name, '오토만'); assert.deepEqual(changedEntities(r2), []);
  const r3 = move([{ id: a.id, from: '원오토', to: '새상사' }, { id: b.id, from: '오토만', to: '새상사' }]);
  assert.deepEqual(changedEntities(r3), ['PurchaseItem', 'Vendor']); assert.equal(vs.table('Vendor').filter((v) => v.name === '새상사').length, 1);
}
(async () => {
  const cdir = fs.mkdtempSync(path.join(os.tmpdir(), 'inbox-client-'));
  const seen = []; let mode = 'ok';
  const cbox = createInbox({
    store: null, dir: cdir,
    apply: async (req) => {
      if (mode === 'offline') throw Object.assign(new Error('본점 꺼짐'), { retry: true });
      if (mode === 'reject') throw Object.assign(new Error('본점이 거절'), { code: 400 });
      seen.push(req.request_id);
      return { request_id: req.request_id, ok: true, created: [{ id: 'x' }], skipped: [] };
    },
    onChanged: () => {},
  });
  fs.writeFileSync(path.join(cdir, 'c-1.json'), JSON.stringify({ request_id: 'c-1', items: [] }));
  await cbox.run();
  assert.deepEqual(seen, ['c-1']);
  assert.ok(!fs.existsSync(path.join(cdir, 'c-1.json')));
  assert.equal(JSON.parse(fs.readFileSync(path.join(cdir, 'done', 'c-1.json'), 'utf8')).ok, true);
  // 본점이 꺼져 있으면 요청 파일을 그대로 두고 결과도 쓰지 않는다
  mode = 'offline';
  fs.writeFileSync(path.join(cdir, 'c-2.json'), JSON.stringify({ request_id: 'c-2', items: [] }));
  await cbox.run();
  assert.ok(fs.existsSync(path.join(cdir, 'c-2.json')));
  assert.ok(!fs.existsSync(path.join(cdir, 'done', 'c-2.json')));
  // 다시 켜지면 넣는다
  mode = 'ok';
  await cbox.run();
  assert.deepEqual(seen, ['c-1', 'c-2']);
  assert.ok(!fs.existsSync(path.join(cdir, 'c-2.json')));
  // 본점이 받고 거절한 것은 실패 결과로 남기고 치운다 (무한 반복 없음)
  mode = 'reject';
  fs.writeFileSync(path.join(cdir, 'c-3.json'), JSON.stringify({ request_id: 'c-3', items: [] }));
  await cbox.run();
  assert.ok(!fs.existsSync(path.join(cdir, 'c-3.json')));
  const r3 = JSON.parse(fs.readFileSync(path.join(cdir, 'done', 'c-3.json'), 'utf8'));
  assert.equal(r3.ok, false); assert.match(r3.errors[0], /거절/);

  // ── 위젯용 복사본 ──
  const { createMirror, deactivateMirror } = require('../electron/mirror.cjs');
  const mdir = fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-'));
  const host = { PurchaseItem: [{ id: 'p1', part_no: 'A' }], Vendor: [{ id: 'v1', name: '원오토' }] };
  let offline = false; const asked = [];
  const m = createMirror({ dir: mdir, entities: ['PurchaseItem', 'Vendor'], host: () => '본점', delay: 5, every: 1e9,
    list: async (e) => { asked.push(e); if (offline) throw new Error('off'); return host[e] || []; } });
  m.refreshAll(); await new Promise((r) => setTimeout(r, 30));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(mdir, 'PurchaseItem.json'), 'utf8')), host.PurchaseItem);
  assert.equal(JSON.parse(fs.readFileSync(path.join(mdir, '.mirror.json'), 'utf8')).active, true);
  // 위젯과 상관없는 표는 받지 않고, 바뀐 표만 다시 받는다
  asked.length = 0;
  m.changed('Settings'); m.changed('Vendor'); m.changed('Vendor');
  await new Promise((r) => setTimeout(r, 30));
  assert.deepEqual(asked, ['Vendor']);
  // 본점이 꺼져 있으면 다음에 다시 (기존 파일은 그대로)
  offline = true; host.PurchaseItem.push({ id: 'p2', part_no: 'B' });
  m.changed('PurchaseItem'); await new Promise((r) => setTimeout(r, 30));
  assert.equal(JSON.parse(fs.readFileSync(path.join(mdir, 'PurchaseItem.json'), 'utf8')).length, 1);
  assert.ok(m._pending.has('PurchaseItem'));
  offline = false; await m.flush();
  assert.equal(JSON.parse(fs.readFileSync(path.join(mdir, 'PurchaseItem.json'), 'utf8')).length, 2);
  // 실제 store.filter로 쪽 나눠 받기: 50줄 넘게 있어도 전부 (기본 50줄에서 끊기면 안 됨)
  const { pageAll } = require('../electron/mirror.cjs');
  const big = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-store-')));
  for (let i = 0; i < 123; i++) big.create('PurchaseItem', { part_no: 'P' + i });
  const got = await pageAll((opts) => Promise.resolve(big.filter('PurchaseItem', {}, opts)), 50);
  assert.equal(got.length, 123);
  assert.equal(new Set(got.map((r) => r.id)).size, 123);
  assert.equal((await pageAll((opts) => Promise.resolve(big.filter('PurchaseItem', {}, opts)))).length, 123);
  assert.deepEqual(await pageAll((opts) => Promise.resolve(big.filter('Nothing', {}, opts))), []);
  // 목록이 아닌 답(예: list의 { items } 그대로)이면 기존 복사본을 지우지 않는다
  const m2 = createMirror({ dir: mdir, entities: ['PurchaseItem'], delay: 5, every: 1e9, list: async () => ({ items: [] }) });
  m2.refreshAll(); await new Promise((r) => setTimeout(r, 30)); m2.stop();
  assert.equal(JSON.parse(fs.readFileSync(path.join(mdir, 'PurchaseItem.json'), 'utf8')).length, 2);
  // 부품 사진: 표에 적힌 사진 파일도 받는다 (이미 있는 것·이상한 이름은 건너뜀)
  const got2 = [];
  const m3 = createMirror({ dir: mdir, entities: ['PartImage'], delay: 5, every: 1e9,
    list: async () => [{ part_key: 'k', file_url: 'tmfile://local/a.jpg' }, { part_key: 'k', file_url: 'tmfile://local/../x.jpg' }, { part_key: 'k', file_url: 'https://x/y.jpg' }, { part_key: 'k2', file_url: 'tmfile://local/none.jpg' }],
    file: async (n) => { got2.push(n); return n === 'none.jpg' ? null : Buffer.from('사진'); } });
  m3.refreshAll(); await new Promise((r) => setTimeout(r, 60));
  assert.deepEqual(got2, ['a.jpg', 'none.jpg']);
  assert.equal(fs.readFileSync(path.join(mdir, 'files', 'a.jpg'), 'utf8'), '사진');
  assert.ok(!fs.existsSync(path.join(mdir, 'files', 'none.jpg')));
  m3.changed('PartImage'); await new Promise((r) => setTimeout(r, 60)); m3.stop();
  assert.deepEqual(got2, ['a.jpg', 'none.jpg', 'none.jpg']);   // 받은 사진은 다시 받지 않는다
  // 지점 연결을 끊으면 위젯이 쓰지 않게
  m.stop(); deactivateMirror(mdir);
  assert.equal(JSON.parse(fs.readFileSync(path.join(mdir, '.mirror.json'), 'utf8')).active, false);
  // 폴더로 온 부품 사진 요청: 저장하고 화면에 알린다. 위젯이 볼 기능 표시도 남긴다
  const fdir = fs.mkdtempSync(path.join(os.tmpdir(), 'inbox-f-')), fst = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'inbox-fs-'))); const told = [];
  const box = createInbox({ store: fst, dir: fdir, save: () => ({ file_url: 'tmfile://local/z.jpg' }), onChanged: (e) => told.push(...e) });
  assert.match(fs.readFileSync(path.join(fdir, 'features.txt'), 'utf8'), /part-photos/);
  fs.writeFileSync(path.join(fdir, 'pd-photo-9.json'), JSON.stringify({ request_id: 'pd-photo-9', photos: [{ part_key: '["part","a",""]', ref: 'r9', base64: Buffer.from([0xff, 0xd8, 0xff, 1]).toString('base64') }] }));
  await box.run();
  assert.deepEqual(told, ['PartImage']); assert.equal(JSON.parse(fs.readFileSync(path.join(fst.dir, 'PartImage.json'), 'utf8')).length, 1);
  assert.equal(JSON.parse(fs.readFileSync(path.join(fdir, 'done', 'pd-photo-9.json'), 'utf8')).photos[0].added, true);
  // 반품: 매입 기록에서 그대로 옮겨 적고, 여러 번·여러 PC에서 보내도 한 줄만
const rs = new Store(path.join(dir, 'returns'));
const buy = rs.create('PurchaseItem', { purchase_date: '2026-12-20', purchase_status: 'confirmed', vendor_name: '원오토', part_no: '81.27120-6198', manufacturer: 'WABCO', product_name: 'ABS 센서', quantity: 3, unit_price: 140000 });
const later = rs.create('PurchaseItem', { purchase_date: '2027-01-20', purchase_status: 'planned', vendor_name: '원오토', part_no: 'P1', quantity: 3 });
const ret = (n, ...list) => applyRequest(rs, { request_id: 'pd-ret-' + String(n).padStart(4, '0'), source: 'PhotoDrop', returns: list }, '2026-12-30');
const one = { job: 'job-0001', ref: 'job-0001:a', source_purchase_id: buy.id, return_date: '2026-12-30', quantity: 2, memo: '불량' };
const q1 = ret(1, one); const line = rs.table('ReturnItem')[0];
assert.equal(q1.ok, true); assert.deepEqual(changedEntities(q1), ['ReturnItem']);
assert.deepEqual([line.vendor_name, line.part_no, line.manufacturer, line.quantity, line.unit_price, line.source_purchase_date, line.memo, line.part_key], ['원오토', '81.27120-6198', 'WABCO', 2, 140000, '2026-12-20', '불량', '["part","81.27120-6198","wabco"]']);
const q2 = ret(2, one); assert.equal(rs.table('ReturnItem').length, 1); assert.deepEqual(changedEntities(q2), []);
// 수량을 고치면 바꿔 적고, 남은 수량을 넘으면 적지 않고 까닭을 알린다
ret(3, { ...one, ref: 'job-0001:b', quantity: 1 }); assert.deepEqual(rs.table('ReturnItem').map((r) => r.quantity), [1]);
const q4 = ret(4, { ...one, job: 'job-0002', ref: 'job-0002:a', quantity: 3 }); assert.equal(q4.ok, false); assert.ok(q4.errors[0].reason.includes('2개')); assert.equal(q4.errors[0].job, 'job-0002');
assert.equal(rs.table('ReturnItem').length, 1);
// 매입 기록 번호가 없으면 부품·거래처·매입일로 찾는다. 매입 예정·매입일보다 앞선 날짜·없는 매입은 안 된다
const q5 = ret(5, { job: 'job-0002', ref: 'job-0002:b', part_key: '["part","81.27120-6198","wabco"]', vendor_name: '원오토', purchase_date: '2026-12-20', return_date: '2026-12-29', quantity: 2 });
assert.equal(q5.ok, true); assert.equal(rs.table('ReturnItem').length, 2);
for (const bad of [{ source_purchase_id: later.id }, { source_purchase_id: 'none' }, { return_date: '2026-12-01' }, { return_date: '어제' }, { quantity: 0 }, { ref: '' }, { job: '../x' }]) assert.equal(ret(6, { ...one, job: 'job-0003', ref: 'job-0003:a', quantity: 1, ...bad }).ok, false);
assert.equal(rs.table('ReturnItem').length, 2);
// 되돌리기: 이 반품이 적은 줄만 지운다. 늦게 온 예전 요청은 다시 넣지 않는다
const q7 = ret(7, { job: 'job-0001', cancel: true }); assert.equal(q7.returns[0].cancelled, 1); assert.equal(rs.table('ReturnItem').length, 1);
ret(8, one); assert.equal(rs.table('ReturnItem').length, 1);
ret(9, { ...one, ref: 'job-0001:c', quantity: 1 }); assert.equal(rs.table('ReturnItem').length, 2);
// 사람이 이미 적은 같은 반품이 있으면 더 적지 않고, 되돌려도 그것은 지우지 않는다
const buy2 = rs.create('PurchaseItem', { purchase_date: '2026-12-21', vendor_name: '원오토', part_no: 'H1', quantity: 1, unit_price: 5 });
rs.create('ReturnItem', { return_date: '2026-12-30', source_purchase_id: buy2.id, vendor_name: '원오토', quantity: 1 });
const q10 = ret(10, { job: 'job-0009', ref: 'job-0009:a', source_purchase_id: buy2.id, return_date: '2026-12-30', quantity: 1 });
assert.equal(q10.ok, true); assert.equal(q10.returns[0].existed, true); assert.equal(rs.table('ReturnItem').filter((r) => r.source_purchase_id === buy2.id).length, 1);
ret(11, { job: 'job-0009', cancel: true }); assert.equal(rs.table('ReturnItem').filter((r) => r.source_purchase_id === buy2.id).length, 1);
assert.equal(rs.table('PurchaseItem').length, 3, '매입 기록은 그대로');
console.log('inbox ok');
})().catch((e) => { console.error(e); process.exit(1); });
