// 사업장 공유: 한 PC(본점)가 데이터를 맡고, 다른 PC(지점)는 가게 네트워크로 본점에 붙어 같은 데이터를 쓴다.
//  - 본점: 이 프로그램 안에 가게 네트워크 전용 창구(HTTP)를 연다. 연결 코드(6자리)를 아는 PC만 붙는다.
//  - 지점: 저장·불러오기·엑셀 만들기·사진을 모두 본점에 맡긴다. 이 PC의 원래 데이터는 그대로 두고 쓰지 않는다.
//  - 한쪽에서 저장하면 본점이 모든 PC에 알리고, 각 화면이 다시 불러온다.
// 데이터는 가게 네트워크 밖으로 나가지 않는다(사설 주소에서 온 요청만 받는다).
const http = require('http');
const os = require('os');
const crypto = require('crypto');
const fs = require('fs');

const PORT = 47123;
const APP_ID = 'trade-manager';
const MAX_BODY = 80 * 1024 * 1024;

// ── 설정 파일 ───────────────────────────────────────
function createConfig(file) {
  let cfg = { mode: 'off', host: { code: '', clients: [] }, client: null };
  try { cfg = { ...cfg, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch { /* 처음 */ }
  cfg.host = { code: '', clients: [], ...(cfg.host || {}) };
  const save = () => { try { fs.writeFileSync(file, JSON.stringify(cfg, null, 2)); } catch { /* 무시 */ } };
  return { get: () => cfg, set: (patch) => { cfg = { ...cfg, ...patch }; save(); return cfg; }, save };
}

const newCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');
const newToken = () => crypto.randomBytes(24).toString('hex');

// 가게 네트워크(사설 주소)·이 PC·Tailscale 같은 개인 연결망에서 온 요청만 받는다
function isPrivate(addr = '') {
  const a = addr.replace(/^::ffff:/, '');
  if (a === '::1' || a.startsWith('fe80:') || /^f[cd]/i.test(a)) return true;
  const p = a.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n))) return false;
  return p[0] === 10 || p[0] === 127 || (p[0] === 192 && p[1] === 168) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 169 && p[1] === 254) || (p[0] === 100 && p[1] >= 64 && p[1] <= 127);
}

function lanAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const i of list || []) if (i.family === 'IPv4' && !i.internal && isPrivate(i.address)) out.push({ name, address: i.address });
  }
  // 가게 공유기 주소(192.168.x)를 먼저
  return out.sort((a, b) => (b.address.startsWith('192.168.') ? 1 : 0) - (a.address.startsWith('192.168.') ? 1 : 0));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', (c) => { size += c.length; if (size > MAX_BODY) { reject(Object.assign(new Error('너무 큽니다'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

const sendJson = (res, status, data) => {
  const body = Buffer.from(JSON.stringify(data));
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': body.length });
  res.end(body);
};

// ── 본점 ────────────────────────────────────────────
// handlers: { version, name, db(method, entity, args), count(), fn(name, body), upload(file), filePath(name),
//             templates: { info(), save(key, bytes), remove(key) }, backup() }
function createHost({ config, handlers, onClientsChanged = () => {}, onRemoteWrite = () => {} }) {
  let server = null;
  const streams = new Set(); // 알림(SSE) 받는 지점들
  const tries = new Map();   // 주소 → 틀린 코드 횟수(1분)

  const cfg = () => config.get();
  const clientFor = (req) => {
    const token = req.headers['x-tm-token'];
    if (!token) return null;
    return cfg().host.clients.find((c) => c.token === token) || null;
  };
  const touch = (c, req) => {
    const now = Date.now();
    if (now - (c.lastSeenMs || 0) > 30000) {
      c.lastSeenMs = now; c.lastSeen = new Date(now).toISOString(); c.address = (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
      config.save(); onClientsChanged();
    }
  };

  function broadcast(event) {
    const line = `data: ${JSON.stringify(event)}\n\n`;
    for (const s of streams) { try { s.res.write(line); } catch { /* 끊김 */ } }
  }

  async function handle(req, res) {
    const remote = req.socket.remoteAddress || '';
    if (!isPrivate(remote)) return sendJson(res, 403, { error: '가게 네트워크에서만 연결할 수 있습니다.' });
    const url = new URL(req.url, 'http://x');
    const route = url.pathname;

    if (route === '/api/hello') return sendJson(res, 200, { app: APP_ID, version: handlers.version(), name: handlers.name() });

    if (route === '/api/pair' && req.method === 'POST') {
      const key = remote;
      const t = tries.get(key) || { n: 0, at: Date.now() };
      if (Date.now() - t.at > 60000) { t.n = 0; t.at = Date.now(); }
      if (t.n >= 5) return sendJson(res, 429, { error: '코드를 여러 번 틀렸습니다. 1분 뒤에 다시 해 주세요.' });
      const body = JSON.parse((await readBody(req)).toString() || '{}');
      if (!cfg().host.code || String(body.code || '').trim() !== cfg().host.code) {
        t.n += 1; tries.set(key, t);
        return sendJson(res, 401, { error: '연결 코드가 맞지 않습니다.' });
      }
      tries.delete(key);
      const client = { id: crypto.randomBytes(6).toString('hex'), name: String(body.name || '이름 없는 PC').slice(0, 60), token: newToken(), pairedAt: new Date().toISOString(), lastSeen: new Date().toISOString(), lastSeenMs: Date.now(), address: remote.replace(/^::ffff:/, '') };
      cfg().host.clients.push(client);
      config.save(); onClientsChanged();
      return sendJson(res, 200, { id: client.id, token: client.token, name: handlers.name(), version: handlers.version() });
    }

    const client = clientFor(req);
    if (!client) return sendJson(res, 401, { error: '본점에서 연결이 끊겼습니다. 다시 연결해 주세요.', code: 'unpaired' });
    touch(client, req);

    if (route === '/api/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
      res.write(`data: ${JSON.stringify({ type: 'hello', version: handlers.version() })}\n\n`);
      const s = { res, client };
      streams.add(s);
      const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch { /* 끊김 */ } }, 15000);
      req.on('close', () => { clearInterval(ping); streams.delete(s); });
      return undefined;
    }

    if (route.startsWith('/files/') && req.method === 'GET') {
      const name = decodeURIComponent(route.slice('/files/'.length));
      const file = handlers.filePath(name);
      if (!file || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'cache-control': 'private, max-age=86400' });
      return fs.createReadStream(file).pipe(res);
    }

    if (req.method !== 'POST') { res.writeHead(404); return res.end(); }
    const raw = await readBody(req);
    const body = raw.length ? JSON.parse(raw.toString()) : {};
    switch (route) {
      case '/api/db': {
        const result = handlers.db(body.method, body.entity, body.args || []);
        if (['create', 'bulkCreate', 'update', 'delete', 'deleteMany'].includes(body.method)) {
          const ev = { type: 'db', entity: body.entity, method: body.method, from: client.id };
          broadcast(ev); onRemoteWrite(ev);
        }
        return sendJson(res, 200, { result });
      }
      case '/api/count': return sendJson(res, 200, { result: handlers.count() });
      case '/api/names': return sendJson(res, 200, { result: handlers.names() });
      case '/api/fn': return sendJson(res, 200, { result: await handlers.fn(body.name, body.body || {}) });
      case '/api/upload': return sendJson(res, 200, { result: handlers.upload({ name: body.name, type: body.type, bytes: Buffer.from(body.base64 || '', 'base64') }) });
      case '/api/templates/info': return sendJson(res, 200, { result: handlers.templates.info() });
      case '/api/templates/save': handlers.templates.save(body.key, Buffer.from(body.base64 || '', 'base64')); return sendJson(res, 200, { result: handlers.templates.info() });
      case '/api/templates/remove': handlers.templates.remove(body.key); return sendJson(res, 200, { result: handlers.templates.info() });
      case '/api/backup': {
        const json = handlers.backup(body.settings);
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(json) });
        return res.end(json);
      }
      default: res.writeHead(404); return res.end();
    }
  }

  return {
    start() {
      if (server) return Promise.resolve();
      if (!cfg().host.code) { cfg().host.code = newCode(); config.save(); }
      return new Promise((resolve, reject) => {
        server = http.createServer((req, res) => {
          handle(req, res).catch((err) => { try { sendJson(res, err.status || 500, { error: err.message || '처리하지 못했습니다.' }); } catch { /* 이미 보냄 */ } });
        });
        server.on('error', (err) => { server = null; reject(err.code === 'EADDRINUSE' ? new Error(`다른 프로그램이 ${PORT}번 통로를 쓰고 있어 본점을 열지 못했습니다.`) : err); });
        server.listen(PORT, '0.0.0.0', () => resolve());
      });
    },
    stop() {
      for (const s of streams) { try { s.res.end(); } catch { /* 무시 */ } }
      streams.clear();
      server?.close(); server = null;
    },
    running: () => Boolean(server),
    broadcast,
    online: () => new Set([...streams].map((s) => s.client.id)),
    newCode() { cfg().host.code = newCode(); config.save(); return cfg().host.code; },
    removeClient(id) {
      cfg().host.clients = cfg().host.clients.filter((c) => c.id !== id);
      config.save();
      for (const s of [...streams]) if (s.client.id === id) { try { s.res.end(); } catch { /* 무시 */ } streams.delete(s); }
      onClientsChanged();
    },
  };
}

// ── 지점 ────────────────────────────────────────────
function baseUrl(address) {
  const a = String(address || '').trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!a) throw new Error('본점 PC 주소를 넣어 주세요.');
  return a.includes(':') && !a.startsWith('[') && a.split(':').length === 2 ? `http://${a}` : `http://${a}:${PORT}`;
}

async function requestJson(url, { token, body, timeout = 15000 } = {}) {
  let res;
  try {
    res = await fetch(url, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { 'x-tm-token': token } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    });
  } catch {
    throw Object.assign(new Error('본점 PC에 연결할 수 없습니다. 본점 PC와 거래 관리자가 켜져 있는지, 같은 가게 네트워크인지 확인해 주세요. (저장되지 않았습니다)'), { code: 'offline' });
  }
  const text = await res.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = { error: text }; }
  if (!res.ok) throw Object.assign(new Error(data.error || `본점이 응답하지 않습니다 (${res.status})`), { code: data.code || res.status });
  return data;
}

async function hello(address) {
  const data = await requestJson(`${baseUrl(address)}/api/hello`, { timeout: 5000 });
  if (data.app !== APP_ID) throw new Error('그 주소에는 거래 관리자 본점이 없습니다.');
  return data;
}

async function pair(address, code, name) {
  const url = baseUrl(address);
  const info = await hello(address);
  const data = await requestJson(`${url}/api/pair`, { body: { code, name } });
  return { address: url, id: data.id, token: data.token, hostName: data.name || info.name, hostVersion: data.version || info.version };
}

// 본점에 맡기는 통로 + 알림 받기
function createClient({ config, onEvent = () => {}, onStatus = () => {} }) {
  const c = () => config.get().client;
  let status = { connected: false, hostVersion: '', error: '' };
  let req = null;
  let retry = null;
  let stopped = false;

  const setStatus = (patch) => { status = { ...status, ...patch }; onStatus(status); };

  const call = async (route, body, opts = {}) => {
    const cl = c();
    if (!cl?.token) throw new Error('본점에 연결되어 있지 않습니다.');
    try {
      const data = await requestJson(`${cl.address}${route}`, { token: cl.token, body: body ?? {}, ...opts });
      if (!status.connected) setStatus({ connected: true, error: '' });
      return data.result;
    } catch (err) {
      if (err.code === 'offline') setStatus({ connected: false, error: err.message });
      if (err.code === 'unpaired') setStatus({ connected: false, error: err.message, unpaired: true });
      throw err;
    }
  };

  const raw = async (route, body) => {
    const cl = c();
    const res = await fetch(`${cl.address}${route}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-tm-token': cl.token }, body: JSON.stringify(body || {}), signal: AbortSignal.timeout(120000) });
    if (!res.ok) throw new Error('본점에서 받지 못했습니다.');
    return Buffer.from(await res.arrayBuffer());
  };

  const fileResponse = async (name) => {
    const cl = c();
    try {
      const res = await fetch(`${cl.address}/files/${encodeURIComponent(name)}`, { headers: { 'x-tm-token': cl.token }, signal: AbortSignal.timeout(20000) });
      return new Response(res.body, { status: res.status, headers: { 'content-type': res.headers.get('content-type') || 'application/octet-stream' } });
    } catch { return new Response('offline', { status: 504 }); }
  };

  // 알림(SSE): 끊기면 5초마다 다시 붙는다
  function listen() {
    if (stopped || !c()?.token) return;
    const u = new URL(`${c().address}/api/events`);
    req = http.get({ hostname: u.hostname, port: u.port, path: u.pathname, headers: { 'x-tm-token': c().token, accept: 'text/event-stream' } }, (res) => {
      if (res.statusCode === 401) { setStatus({ connected: false, unpaired: true, error: '본점에서 이 PC의 연결을 끊었습니다. 다시 연결해 주세요.' }); res.resume(); return; }
      if (res.statusCode !== 200) { res.resume(); again(); return; }
      setStatus({ connected: true, error: '', unpaired: false });
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        buf += chunk;
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i); buf = buf.slice(i + 2);
          const line = block.split('\n').find((l) => l.startsWith('data: '));
          if (!line) continue;
          try {
            const ev = JSON.parse(line.slice(6));
            if (ev.type === 'hello') setStatus({ hostVersion: ev.version });
            else onEvent(ev);
          } catch { /* 무시 */ }
        }
      });
      res.on('end', () => again());
      res.on('error', () => again());
    });
    req.setTimeout(45000, () => req.destroy());
    req.on('error', () => again());
  }
  function again() {
    if (stopped) return;
    if (status.connected) setStatus({ connected: false, error: '본점 PC에 연결할 수 없습니다. 본점 PC와 거래 관리자가 켜져 있는지 확인해 주세요.' });
    clearTimeout(retry);
    retry = setTimeout(listen, 5000);
  }

  return {
    start() { stopped = false; listen(); },
    stop() { stopped = true; clearTimeout(retry); try { req?.destroy(); } catch { /* 무시 */ } setStatus({ connected: false }); },
    status: () => status,
    call, raw, fileResponse,
  };
}

module.exports = { PORT, createConfig, createHost, createClient, hello, pair, lanAddresses, isPrivate };
