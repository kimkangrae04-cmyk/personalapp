// 사업장 공유: 암호화 연결 · 본점 허용 · 초대키 만료/한 번만 · 틀린 시도 잠금 · 인증서 고정
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
const share = require('../electron/share.cjs');
const { Store } = require('../electron/store.cjs');
const { applyRequest } = require('../electron/inbox.cjs');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-share-'));
const store = new Store(path.join(dir, 'data'));
const tls = await share.makeTls();
const hostCfg = share.createConfig(path.join(dir, 'host.json'));
hostCfg.set({ mode: 'host' });
const remote = [];
let approve = true;
const asked = [];
const alerts = [];
const handlers = {
  tls: async () => tls, version: () => '1.0.0', name: () => '본점', names: () => store.names(),
  db: (m, e, a) => store[m](e, ...a), count: () => ({}), fn: async () => ({ ok: true }),
  upload: () => ({}), filePath: () => null, templates: { info: () => ({}), save() {}, remove() {} }, backup: () => '{}',
  inbox: (req) => applyRequest(store, req, undefined, { save: () => ({ file_url: 'tmfile://local/share.jpg' }) }),
};
const host = share.createHost({ config: hostCfg, handlers, askApproval: async (r) => { asked.push(r); return approve; }, onRemoteWrite: (ev) => remote.push(ev), onAlert: (t) => alerts.push(t) });
await host.start();
const code = () => hostCfg.get().host.code;
try {
  // 초대키
  const key = share.makeInvite('127.0.0.1', code());
  assert.match(key, /^TM-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{5}$/);
  const parsed = share.parseInvite(key.toLowerCase().replace(/-/g, ' '));
  assert.throws(() => share.parseInvite(key.slice(0, 4) + (key[4] === 'A' ? 'B' : 'A') + key.slice(5)), /초대키/);
  assert.equal(share.isPrivate('192.168.0.5'), true);
  assert.equal(share.isPrivate('100.64.1.1'), false);
  await assert.rejects(share.pair('8.8.8.8', '123456', 'x'), /가게 네트워크/);

  // 본점이 거부하면 연결되지 않는다
  approve = false;
  await assert.rejects(share.pair(parsed.address, parsed.code, '모르는 PC'), /거부/);
  assert.equal(hostCfg.get().host.clients.length, 0);

  // 허용: 확인 번호가 두 쪽에서 같다, 토큰은 해시로만 저장, 초대키는 바로 바뀐다
  approve = true;
  let seen = null;
  const before = code();
  const r = await share.pair(parsed.address, parsed.code, '지점 PC', { onDigits: (d) => { seen = d.digits; } });
  assert.ok(r.token && r.cert && r.hostId);
  assert.equal(seen, asked.at(-1).digits);
  assert.equal(seen, host.digits());
  assert.notEqual(code(), before);
  assert.ok(!JSON.stringify(hostCfg.get()).includes(r.token));
  await assert.rejects(share.pair(parsed.address, parsed.code, '다시'), /맞지 않습니다/); // 한 번 쓴 키

  // 연결된 지점: 저장 → 본점 알림, 표 이름은 허용된 모양만
  const cliCfg = share.createConfig(path.join(dir, 'cli.json'), { seal: (t) => 'x' + Buffer.from(t).toString('base64'), open: (s) => Buffer.from(s.slice(1), 'base64').toString() });
  cliCfg.set({ mode: 'client', client: r });
  assert.ok(!fs.readFileSync(path.join(dir, 'cli.json'), 'utf8').includes(r.token)); // 디스크에는 봉인
  assert.equal(share.createConfig(path.join(dir, 'cli.json'), { seal: (t) => t, open: (s) => Buffer.from(s.slice(1), 'base64').toString() }).get().client.token, r.token);
  const events = [];
  const client = share.createClient({ config: cliCfg, onEvent: (e) => events.push(e) });
  client.start();
  await new Promise((res) => setTimeout(res, 400));
  const rec = await client.call('/api/db', { method: 'create', entity: 'Vendor', args: [{ name: '테스트' }] });
  assert.equal(store.table('Vendor')[0].name, '테스트');
  assert.equal(remote.length, 1);
  await assert.rejects(client.call('/api/db', { method: 'filter', entity: '../../etc', args: [] }), /잘못된/);
  host.broadcast({ type: 'db', entity: 'Vendor', method: 'update', from: 'host' });
  await new Promise((res) => setTimeout(res, 300));
  assert.ok(events.some((e) => e.method === 'update'));
  assert.equal((await client.call('/api/db', { method: 'get', entity: 'Vendor', args: [rec.id] })).name, '테스트');

  // 지점의 받기 함 요청(PhotoDrop 위젯 매입)을 본점이 넣고, 모든 PC에 알림 (보낸 지점도 다시 읽도록 from: 'host')
  events.length = 0; remote.length = 0;
  const ir = await client.call('/api/inbox', { request: { request_id: 'pd-share-1', items: [{ purchase_date: '2026-12-21', vendor_name: '테스트', part_no: 'S1', manufacturer: 'M', quantity: 2, unit_price: 1000 }] } });
  assert.equal(ir.ok, true); assert.equal(ir.created.length, 1);
  assert.equal(store.table('PurchaseItem').filter((r) => r.part_no === 'S1').length, 1);
  await new Promise((res) => setTimeout(res, 300));
  assert.ok(events.some((e) => e.entity === 'PurchaseItem' && e.from === 'host'));
  assert.ok(remote.some((e) => e.entity === 'PurchaseItem'));
  // 같은 요청을 두 번 보내도 한 번만 (중복 없음)
  const ir2 = await client.call('/api/inbox', { request: { request_id: 'pd-share-1', items: [{ purchase_date: '2026-12-21', vendor_name: '테스트', part_no: 'S1', manufacturer: 'M', quantity: 2, unit_price: 1000 }] } });
  assert.equal(ir2.created.length, 0);
  assert.equal(store.table('PurchaseItem').filter((r) => r.part_no === 'S1').length, 1);
  // 지점에서 보낸 부품 사진: 본점에 넣고 모든 PC에 알림
  events.length = 0;
  const ph = await client.call('/api/inbox', { request: { request_id: 'pd-share-photo', photos: [{ part_key: '["part","s1","m"]', ref: 'site#77', base64: Buffer.from([0xff, 0xd8, 0xff, 1]).toString('base64') }] } });
  assert.equal(ph.photos[0].added, true); assert.equal(store.table('PartImage').length, 1);
  await new Promise((res) => setTimeout(res, 300));
  assert.ok(events.some((e) => e.entity === 'PartImage' && e.from === 'host'));
  await assert.rejects(client.call('/api/inbox', { request: 'x' }), /잘못된/);

  // 지점의 위젯용 복사본: 본점 표 전체를 쪽 나눠 받기 (50줄 넘게)
  for (let i = 0; i < 70; i++) store.create('PartOem', { part_key: 'k' + i, oems: ['O' + i] });
  const { pageAll } = require('../electron/mirror.cjs');
  const rows = await pageAll((opts) => client.call('/api/db', { method: 'filter', entity: 'PartOem', args: [{}, opts] }), 30);
  assert.equal(rows.length, 70);

  // 인증서 고정: 다른 인증서를 내미는 본점 행세는 거절
  const fake = await share.makeTls();
  const pinnedOther = share.createConfig(path.join(dir, 'cli2.json'));
  pinnedOther.set({ mode: 'client', client: { ...r, cert: fake.cert } });
  const c2 = share.createClient({ config: pinnedOther });
  await assert.rejects(c2.call('/api/count', {}), /인증서/);

  // 틀린 초대키를 마구 넣으면 잠기고 키가 바뀐다
  const cur = code();
  for (let i = 0; i < 4; i += 1) await assert.rejects(share.pair('127.0.0.1', String((Number(cur) + 1 + i) % 1000000).padStart(6, '0'), 'x'), /맞지 않습니다/);
  await assert.rejects(share.pair('127.0.0.1', '000000', 'x'));
  await assert.rejects(share.pair('127.0.0.1', cur, 'x'), /여러 번/); // 같은 주소 1분 5회
  assert.ok(host.invite().alive);

  // 내보내면 그 PC는 더 쓸 수 없다
  host.removeClient(hostCfg.get().host.clients[0].id);
  await assert.rejects(client.call('/api/db', { method: 'filter', entity: 'Vendor', args: [] }), /끊겼습니다/);
  client.stop();
  console.log('share ok');
} finally { host.stop(); }
