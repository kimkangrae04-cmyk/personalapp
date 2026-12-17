// 사업장 공유: 한 PC(본점)가 데이터를 맡고, 다른 PC(지점)는 가게 네트워크로 본점에 붙어 같은 데이터를 쓴다.
//  - 본점: 이 프로그램 안에 가게 네트워크 전용 창구(HTTP)를 연다. 연결 코드(6자리)를 아는 PC만 붙는다.
//  - 지점: 저장·불러오기·엑셀 만들기·사진을 모두 본점에 맡긴다. 이 PC의 원래 데이터는 그대로 두고 쓰지 않는다.
//  - 한쪽에서 저장하면 본점이 모든 PC에 알리고, 각 화면이 다시 불러온다.
// 데이터는 가게 네트워크 밖으로 나가지 않는다(사설 주소에서 온 요청만 받는다).
const http = require('http');
const os = require('os');
const crypto = require('crypto');
const fs = require('fs');

const dgram = require('dgram');

const PORT = 47123;
const FIND_PORT = 47124; // 가게 네트워크에서 본점 찾기(주소가 바뀌었을 때)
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

// ── 초대키: 본점 주소 + 연결 코드를 한 줄로 (예: TM-4K7Q-92XF-B3MDA) ──
const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const check = (b) => b.reduce((h, x, i) => (h * 31 + x + i) & 255, 7);
function makeInvite(ip, code) {
  const p = String(ip || '').split('.').map(Number);
  if (p.length !== 4 || p.some((n) => !(n >= 0 && n <= 255)) || !/^\d{6}$/.test(String(code))) return '';
  const c = Number(code);
  const bytes = [...p, (c >> 16) & 255, (c >> 8) & 255, c & 255];
  bytes.push(check(bytes));
  let bits = '';
  for (const b of bytes) bits += b.toString(2).padStart(8, '0');
  bits = bits.padEnd(65, '0');
  let out = '';
  for (let i = 0; i < 65; i += 5) out += B32[parseInt(bits.slice(i, i + 5), 2)];
  return `TM-${out.slice(0, 4)}-${out.slice(4, 8)}-${out.slice(8)}`;
}
function parseInvite(text) {
  const t = String(text || '').toUpperCase().replace(/^\s*TM/, '').replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (t.length !== 13 || [...t].some((ch) => !B32.includes(ch))) throw new Error('초대키가 맞지 않습니다. 본점 화면의 초대키(TM-로 시작)를 그대로 넣어 주세요.');
  let bits = '';
  for (const ch of t) bits += B32.indexOf(ch).toString(2).padStart(5, '0');
  const bytes = [];
  for (let i = 0; i < 64; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  if (check(bytes.slice(0, 7)) !== bytes[7]) throw new Error('초대키에 틀린 글자가 있습니다. 다시 확인해 주세요.');
  const code = String((bytes[4] << 16) | (bytes[5] << 8) | bytes[6]).padStart(6, '0');
  return { address: bytes.slice(0, 4).join('.'), code };
}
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
      return sendJson(res, 200, { id: client.id, token: client.token, hostId: cfg().host.id, name: handlers.name(), version: handlers.version() });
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

  // 본점 찾기: 같은 네트워크의 지점이 "거래 관리자 본점?" 하고 물으면 대답한다
  let finder = null;
  function startFinder() {
    try {
      finder = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      finder.on('message', (msg, rinfo) => {
        if (msg.toString() !== 'TM-FIND' || !isPrivate(rinfo.address)) return;
        const reply = Buffer.from(JSON.stringify({ app: APP_ID, id: cfg().host.id, port: PORT }));
        finder.send(reply, rinfo.port, rinfo.address);
      });
      finder.on('error', () => { try { finder.close(); } catch { /* 무시 */ } finder = null; });
      finder.bind(FIND_PORT);
    } catch { finder = null; }
  }

  return {
    start() {
      if (server) return Promise.resolve();
      if (!cfg().host.code) cfg().host.code = newCode();
      if (!cfg().host.id) cfg().host.id = crypto.randomBytes(6).toString('hex');
      config.save();
      startFinder();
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
      try { finder?.close(); } catch { /* 무시 */ } finder = null;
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
  let info;
  try { info = await hello(address); }
  catch (err) {
    if (err.code === 'offline') throw new Error(`본점 PC(${url.replace(/^http:\/\//, '')})를 찾지 못했습니다. 본점 PC에서 거래 관리자가 켜져 있고 사업장 공유가 켜져 있는지, 두 PC가 같은 가게 네트워크인지 확인해 주세요. 본점에서 방화벽 허용을 눌렀는지도 확인해 주세요.`);
    throw err;
  }
  const data = await requestJson(`${url}/api/pair`, { body: { code, name } });
  return { address: url, id: data.id, token: data.token, hostId: data.hostId, hostName: data.name || info.name, hostVersion: data.version || info.version };
}

// 가게 네트워크에서 본점 찾기(본점 PC 주소가 바뀌었을 때). 찾으면 'http://주소:포트'
function findHost(hostId, timeout = 1500) {
  return new Promise((resolve) => {
    let sock;
    const done = (v) => { try { sock?.close(); } catch { /* 무시 */ } resolve(v); };
    try {
      sock = dgram.createSocket('udp4');
      sock.on('error', () => done(null));
      sock.on('message', (msg, rinfo) => {
        try {
          const d = JSON.parse(msg.toString());
          if (d.app === APP_ID && (!hostId || d.id === hostId) && isPrivate(rinfo.address)) done(`http://${rinfo.address}:${d.port || PORT}`);
        } catch { /* 무시 */ }
      });
      sock.bind(0, () => {
        sock.setBroadcast(true);
        const msg = Buffer.from('TM-FIND');
        const targets = new Set(['255.255.255.255']);
        for (const { address } of lanAddresses()) { const p = address.split('.'); targets.add(`${p[0]}.${p[1]}.${p[2]}.255`); }
        for (const t of targets) sock.send(msg, FIND_PORT, t);
      });
      setTimeout(() => done(null), timeout);
    } catch { done(null); }
  });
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
  let lastFind = 0;
  async function again() {
    if (stopped) return;
    if (status.connected) setStatus({ connected: false, error: '본점 PC에 연결할 수 없습니다. 본점 PC와 거래 관리자가 켜져 있는지 확인해 주세요.' });
    clearTimeout(retry);
    // 본점 PC의 주소가 바뀌었을 수 있다: 30초에 한 번 가게 네트워크에서 찾아본다
    if (Date.now() - lastFind > 30000 && c()?.hostId) {
      lastFind = Date.now();
      const found = await findHost(c().hostId);
      if (found && found !== c().address) config.set({ client: { ...c(), address: found } });
    }
    retry = setTimeout(listen, 5000);
  }

  return {
    start() { stopped = false; listen(); },
    stop() { stopped = true; clearTimeout(retry); try { req?.destroy(); } catch { /* 무시 */ } setStatus({ connected: false }); },
    status: () => status,
    call, raw, fileResponse,
  };
}

module.exports = { PORT, createConfig, createHost, createClient, hello, pair, lanAddresses, isPrivate, makeInvite, parseInvite, findHost };
