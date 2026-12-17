// 사업장 공유: 본점 창구 열기 → 코드로 짝짓기 → 지점에서 저장 → 본점이 알림
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
const share = require('../electron/share.cjs');
const { Store } = require('../electron/store.cjs');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-share-'));
const store = new Store(path.join(dir, 'data'));
const hostCfg = share.createConfig(path.join(dir, 'host.json'));
hostCfg.set({ mode: 'host' });
const remote = [];
const host = share.createHost({
  config: hostCfg,
  handlers: {
    version: () => '1.0.0', name: () => '본점', names: () => store.names(),
    db: (m, e, a) => store[m](e, ...a), count: () => ({}), fn: async () => ({ ok: true }),
    upload: () => ({}), filePath: () => null, templates: { info: () => ({}), save() {}, remove() {} }, backup: () => '{}',
  },
  onRemoteWrite: (ev) => remote.push(ev),
});
await host.start();
try {
  assert.equal(share.isPrivate('192.168.0.5'), true);
  assert.equal(share.isPrivate('8.8.8.8'), false);
  await assert.rejects(share.pair('127.0.0.1', '000000x', 'pc'), /코드/);
  // 초대키: 주소 + 코드를 한 줄로
  const key = share.makeInvite('127.0.0.1', hostCfg.get().host.code);
  assert.match(key, /^TM-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{5}$/);
  const parsed = share.parseInvite(key.toLowerCase().replace(/-/g, ' '));
  // 한 글자 틀리면 알아챈다
  assert.throws(() => share.parseInvite(key.slice(0, 4) + (key[4] === 'A' ? 'B' : 'A') + key.slice(5)), /초대키/);
  const r = await share.pair(parsed.address, parsed.code, '지점 PC');
  assert.ok(r.hostId);
  assert.ok(r.token && r.id);
  const cliCfg = share.createConfig(path.join(dir, 'cli.json'));
  cliCfg.set({ mode: 'client', client: r });
  const events = [];
  const client = share.createClient({ config: cliCfg, onEvent: (e) => events.push(e) });
  client.start();
  await new Promise((res) => setTimeout(res, 300));
  const rec = await client.call('/api/db', { method: 'create', entity: 'Vendor', args: [{ name: '테스트' }] });
  assert.equal(store.table('Vendor')[0].name, '테스트');
  assert.equal(remote.length, 1);
  host.broadcast({ type: 'db', entity: 'Vendor', method: 'update', from: 'host' });
  await new Promise((res) => setTimeout(res, 300));
  assert.ok(events.some((e) => e.method === 'update'));
  assert.equal((await client.call('/api/db', { method: 'get', entity: 'Vendor', args: [rec.id] })).name, '테스트');
  host.removeClient(hostCfg.get().host.clients[0].id);
  await assert.rejects(client.call('/api/db', { method: 'filter', entity: 'Vendor', args: [] }), /연결/);
  client.stop();
  console.log('share ok');
} finally { host.stop(); }
