// 사업장 공유: 한 PC(본점)가 데이터를 맡고, 다른 PC(지점)는 가게 네트워크로 본점에 붙어 같은 데이터를 쓴다.
//
// 보안
//  - 암호화: 본점과 지점 사이의 모든 내용은 HTTPS(TLS)로 암호화한다. 본점의 인증서는 처음 연결할 때
//    받아 두고(고정), 그 뒤로는 그 인증서가 아닌 상대와는 말하지 않는다(가짜 본점·엿보기 차단).
//  - 본점의 허용: 초대키가 맞아도 본점 PC 화면에서 '허용'을 눌러야 연결된다. 두 화면에 같은
//    '확인 번호'가 나오므로 중간에 끼어든 가짜가 아닌지 눈으로 확인할 수 있다.
//  - 초대키: 30분 뒤 만료, 한 번 연결에 쓰이면 바로 새 키로 바뀐다(다시 쓸 수 없다).
//  - 마구 넣어 보기 차단: 한 주소에서 1분에 5번, 전체 10분에 10번 틀리면 키를 바꾸고 10분 동안 잠근다.
//    연결 요청은 한 번에 하나만 받는다.
//  - 열쇠(토큰): 본점에는 원본 대신 지문(해시)만 저장한다. 지점은 윈도우 보안 저장소로 암호화해 둔다.
//  - 가게 네트워크(사설 주소)에서 온 요청만 받는다. 표 이름 같은 값은 허용된 모양만 받는다.
const https = require('https');
const os = require('os');
const crypto = require('crypto');
const fs = require('fs');
const dgram = require('dgram');
const { Readable } = require('stream');

const PORT = 47123;
const FIND_PORT = 47124; // 가게 네트워크에서 본점 찾기(주소가 바뀌었을 때)
const APP_ID = 'trade-manager';
const MAX_BODY = 80 * 1024 * 1024;
const INVITE_TTL = 30 * 60 * 1000;
const APPROVE_TIMEOUT = 120 * 1000;
const ENTITY_RE = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const DB_METHODS = ['filter', 'list', 'get', 'create', 'bulkCreate', 'update', 'delete', 'deleteMany', 'aggregate'];
const WRITE_METHODS = ['create', 'bulkCreate', 'update', 'delete', 'deleteMany'];

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const newCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');
const newToken = () => crypto.randomBytes(32).toString('hex');

// ── 설정 파일 ───────────────────────────────────────
// secret: { seal(text) → text, open(text) → text } 지점의 열쇠를 디스크에 암호화해 둘 때 쓴다(없으면 그대로)
function createConfig(file, secret = null) {
  let cfg = { mode: 'off', host: { code: '', clients: [] }, client: null };
  try { cfg = { ...cfg, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch { /* 처음 */ }
  cfg.host = { code: '', clients: [], ...(cfg.host || {}) };
  // 예전 버전(1.0.18~19)의 연결은 암호화되지 않았으므로 다시 연결하게 한다
  if (cfg.client && !cfg.client.cert) cfg.client = { ...cfg.client, token: '', unpairedReason: 'upgrade' };
  cfg.host.clients = cfg.host.clients.filter((c) => c.tokenHash);
  if (cfg.client?.sealedToken && secret) { try { cfg.client.token = secret.open(cfg.client.sealedToken); } catch { cfg.client.token = ''; } }
  const save = () => {
    try {
      const out = JSON.parse(JSON.stringify(cfg));
      if (out.client?.token && secret) { out.client.sealedToken = secret.seal(out.client.token); delete out.client.token; }
      fs.writeFileSync(file, JSON.stringify(out, null, 2), { mode: 0o600 });
    } catch { /* 무시 */ }
  };
  return { get: () => cfg, set: (patch) => { cfg = { ...cfg, ...patch }; save(); return cfg; }, save };
}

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

// 인증서 지문 → 두 화면에 똑같이 나와야 하는 확인 번호(6자리)
const confirmDigits = (fingerprint) => {
  const n = parseInt(sha256(String(fingerprint).replace(/:/g, '').toUpperCase()).slice(0, 12), 16) % 1000000;
  const s = String(n).padStart(6, '0');
  return `${s.slice(0, 3)} ${s.slice(3)}`;
};
const certFingerprint = (pem) => new crypto.X509Certificate(pem).fingerprint256;

// 가게 네트워크(사설 주소)와 이 PC에서 온 요청만 받는다
function isPrivate(addr = '') {
  const a = addr.replace(/^::ffff:/, '');
  if (a === '::1' || a.startsWith('fe80:') || /^f[cd]/i.test(a)) return true;
  const p = a.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n))) return false;
  return p[0] === 10 || p[0] === 127 || (p[0] === 192 && p[1] === 168) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 169 && p[1] === 254);
}

function lanAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const i of list || []) if (i.family === 'IPv4' && !i.internal && isPrivate(i.address)) out.push({ name, address: i.address });
  }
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
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': body.length, 'cache-control': 'no-store' });
  res.end(body);
};
const httpError = (status, message, code) => Object.assign(new Error(message), { status, code });

// ── 본점 ────────────────────────────────────────────
// handlers: { version, name, names, db(method, entity, args), count(), fn(name, body), upload(file), filePath(name),
//             templates: { info(), save(key, bytes), remove(key) }, backup(), tls() → Promise<{key, cert}> }
// askApproval({ name, address, digits }) → Promise<boolean>: 본점 화면에서 허용/거부
function createHost({ config, handlers, askApproval, onClientsChanged = () => {}, onRemoteWrite = () => {}, onAlert = () => {} }) {
  let server = null;
  let finder = null;
  let tls = null;
  const streams = new Set();
  const ipTries = new Map();       // 주소 → { n, at }
  let fails = [];                  // 최근 틀린 시각들(전체)
  let lockedUntil = 0;
  let pending = null;              // 지금 허용을 기다리는 연결 요청(한 번에 하나)

  const cfg = () => config.get();
  const rotate = () => { cfg().host.code = newCode(); cfg().host.codeAt = Date.now(); config.save(); onClientsChanged(); };
  const inviteAlive = () => Boolean(cfg().host.code) && Date.now() - (cfg().host.codeAt || 0) < INVITE_TTL;

  const clientFor = (req) => {
    const token = req.headers['x-tm-token'];
    if (typeof token !== 'string' || token.length < 32) return null;
    const h = Buffer.from(sha256(token));
    return cfg().host.clients.find((c) => c.tokenHash && c.tokenHash.length === h.length && crypto.timingSafeEqual(Buffer.from(c.tokenHash), h)) || null;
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

  function failed(remote) {
    const now = Date.now();
    const t = ipTries.get(remote) || { n: 0, at: now };
    if (now - t.at > 60000) { t.n = 0; t.at = now; }
    t.n += 1; ipTries.set(remote, t);
    fails = fails.filter((x) => now - x < 10 * 60000); fails.push(now);
    if (fails.length >= 10) {
      // 누군가 마구 넣어 보고 있다: 키를 바꾸고 10분 동안 잠근다
      lockedUntil = now + 10 * 60000; fails = [];
      rotate();
      onAlert('초대키를 여러 번 틀린 연결 시도가 있어 초대키를 새로 바꾸고 10분 동안 새 연결을 막았습니다.');
    }
  }

  async function pair(req, remote) {
    const now = Date.now();
    if (now < lockedUntil) throw httpError(429, '틀린 연결 시도가 많아 본점이 잠시 새 연결을 막았습니다. 10분 뒤에 본점에서 새 초대키를 받아 다시 해 주세요.');
    const t = ipTries.get(remote);
    if (t && now - t.at <= 60000 && t.n >= 5) throw httpError(429, '초대키를 여러 번 틀렸습니다. 1분 뒤에 다시 해 주세요.');
    let body;
    try { body = JSON.parse((await readBody(req)).toString() || '{}'); } catch { throw httpError(400, '잘못된 요청입니다.'); }
    const code = String(body.code || '').trim();
    const want = String(cfg().host.code || '');
    if (!/^\d{6}$/.test(code) || want.length !== 6 || !crypto.timingSafeEqual(Buffer.from(code), Buffer.from(want))) {
      failed(remote);
      throw httpError(401, '초대키가 맞지 않습니다. 본점 화면의 초대키를 다시 확인해 주세요.');
    }
    if (!inviteAlive()) throw httpError(401, '초대키가 만료되었습니다(30분). 본점에서 새 초대키를 만들어 주세요.');
    if (pending) throw httpError(429, '본점이 다른 연결 요청을 확인하는 중입니다. 잠시 뒤에 다시 해 주세요.');
    ipTries.delete(remote);

    const name = String(body.name || '이름 없는 PC').replace(/[\r\n\t]/g, ' ').slice(0, 40);
    const address = remote.replace(/^::ffff:/, '');
    pending = { name, address };
    let ok = false;
    let timer = null;
    try {
      ok = await Promise.race([
        Promise.resolve(askApproval({ name, address, digits: confirmDigits(certFingerprint(tls.cert)) })),
        new Promise((r) => { timer = setTimeout(() => r('timeout'), APPROVE_TIMEOUT); }),
      ]);
    } finally { clearTimeout(timer); pending = null; }
    if (ok === 'timeout') throw httpError(408, '본점에서 2분 안에 허용하지 않았습니다. 다시 해 주세요.');
    if (ok !== true) throw httpError(403, '본점에서 연결을 거부했습니다.');

    const token = newToken();
    const client = { id: crypto.randomBytes(6).toString('hex'), name, tokenHash: sha256(token), pairedAt: new Date().toISOString(), lastSeen: new Date().toISOString(), lastSeenMs: Date.now(), address };
    cfg().host.clients.push(client);
    rotate(); // 한 번 쓴 초대키는 다시 쓸 수 없다
    return { id: client.id, token, hostId: cfg().host.id, name: handlers.name(), version: handlers.version() };
  }

  async function handle(req, res) {
    const remote = req.socket.remoteAddress || '';
    if (!isPrivate(remote)) return sendJson(res, 403, { error: '가게 네트워크에서만 연결할 수 있습니다.' });
    const route = new URL(req.url, 'https://x').pathname;

    if (route === '/api/hello') return sendJson(res, 200, { app: APP_ID, version: handlers.version(), name: handlers.name() });
    if (route === '/api/pair' && req.method === 'POST') return sendJson(res, 200, await pair(req, remote));

    const client = clientFor(req);
    if (!client) return sendJson(res, 401, { error: '본점에서 이 PC의 연결이 끊겼습니다. 새 초대키로 다시 연결해 주세요.', code: 'unpaired' });
    touch(client, req);

    if (route === '/api/events') {
      // 한 PC에 알림 통로는 세 개까지
      const mine = [...streams].filter((s) => s.client.id === client.id);
      for (const s of mine.slice(0, Math.max(0, mine.length - 2))) { try { s.res.end(); } catch { /* 무시 */ } streams.delete(s); }
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
      res.write(`data: ${JSON.stringify({ type: 'hello', version: handlers.version() })}\n\n`);
      const s = { res, client };
      streams.add(s);
      const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch { /* 끊김 */ } }, 15000);
      req.on('close', () => { clearInterval(ping); streams.delete(s); });
      return undefined;
    }

    if (route.startsWith('/files/') && req.method === 'GET') {
      const file = handlers.filePath(decodeURIComponent(route.slice('/files/'.length)));
      if (!file || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'cache-control': 'private, max-age=86400' });
      return fs.createReadStream(file).pipe(res);
    }

    if (req.method !== 'POST') { res.writeHead(404); return res.end(); }
    const raw = await readBody(req);
    let body;
    try { body = raw.length ? JSON.parse(raw.toString()) : {}; } catch { throw httpError(400, '잘못된 요청입니다.'); }
    switch (route) {
      case '/api/db': {
        if (!DB_METHODS.includes(body.method) || !ENTITY_RE.test(String(body.entity || '')) || !Array.isArray(body.args || [])) throw httpError(400, '잘못된 요청입니다.');
        const result = handlers.db(body.method, body.entity, body.args || []);
        if (WRITE_METHODS.includes(body.method)) {
          const ev = { type: 'db', entity: body.entity, method: body.method, from: client.id };
          broadcast(ev); onRemoteWrite(ev);
        }
        return sendJson(res, 200, { result });
      }
      // 지점 PC의 매입 받기 함(PhotoDrop 위젯 요청)을 본점에서 넣는다. 덮어쓰기·중복 없음은 본점의 받기 함과 같다
      case '/api/inbox': {
        if (!handlers.inbox || !body.request || typeof body.request !== 'object') throw httpError(400, '잘못된 요청입니다.');
        const result = handlers.inbox(body.request);
        const changedEntities = [];
        if ((result.created || []).length) changedEntities.push('PurchaseItem');
        if ((result.vendors || []).some((v) => !v.existed)) changedEntities.push('Vendor');
        if ((result.nicknames || []).some((n) => n.changed)) changedEntities.push('PartNickname');
        for (const entity of changedEntities) {
          const ev = { type: 'db', entity, method: 'create', from: 'host' };   // 보낸 지점도 화면·복사본을 다시 읽도록 'host'로
          broadcast(ev); onRemoteWrite(ev);
        }
        return sendJson(res, 200, { result });
      }
      case '/api/count': return sendJson(res, 200, { result: handlers.count() });
      case '/api/names': return sendJson(res, 200, { result: handlers.names() });
      case '/api/fn': return sendJson(res, 200, { result: await handlers.fn(String(body.name || ''), body.body || {}) });
      case '/api/upload': return sendJson(res, 200, { result: handlers.upload({ name: String(body.name || 'file').slice(0, 120), type: String(body.type || '').slice(0, 80), bytes: Buffer.from(String(body.base64 || ''), 'base64') }) });
      case '/api/templates/info': return sendJson(res, 200, { result: handlers.templates.info() });
      case '/api/templates/save': handlers.templates.save(String(body.key || ''), Buffer.from(String(body.base64 || ''), 'base64')); return sendJson(res, 200, { result: handlers.templates.info() });
      case '/api/templates/remove': handlers.templates.remove(String(body.key || '')); return sendJson(res, 200, { result: handlers.templates.info() });
      case '/api/backup': {
        const json = handlers.backup(body.settings);
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(json), 'cache-control': 'no-store' });
        return res.end(json);
      }
      default: res.writeHead(404); return res.end();
    }
  }

  function startFinder() {
    try {
      finder = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      finder.on('message', (msg, rinfo) => {
        if (msg.toString() !== 'TM-FIND' || !isPrivate(rinfo.address)) return;
        finder.send(Buffer.from(JSON.stringify({ app: APP_ID, id: cfg().host.id, port: PORT })), rinfo.port, rinfo.address);
      });
      finder.on('error', () => { try { finder.close(); } catch { /* 무시 */ } finder = null; });
      finder.bind(FIND_PORT);
    } catch { finder = null; }
  }

  return {
    async start() {
      if (server) return;
      if (!cfg().host.id) cfg().host.id = crypto.randomBytes(6).toString('hex');
      if (!inviteAlive()) rotate();
      tls = await handlers.tls();
      config.save();
      startFinder();
      await new Promise((resolve, reject) => {
        server = https.createServer({ key: tls.key, cert: tls.cert, minVersion: 'TLSv1.2' }, (req, res) => {
          handle(req, res).catch((err) => { try { sendJson(res, err.status || 500, { error: err.message || '처리하지 못했습니다.', code: err.code }); } catch { /* 이미 보냄 */ } });
        });
        server.headersTimeout = 20000;
        server.requestTimeout = 180000;
        server.on('error', (err) => { server = null; reject(err.code === 'EADDRINUSE' ? new Error(`다른 프로그램이 ${PORT}번 통로를 쓰고 있어 본점을 열지 못했습니다.`) : err); });
        server.listen(PORT, '0.0.0.0', () => resolve());
      });
    },
    stop() {
      for (const s of streams) { try { s.res.end(); } catch { /* 무시 */ } }
      streams.clear();
      server?.close(); server?.closeAllConnections?.(); server = null;
      try { finder?.close(); } catch { /* 무시 */ } finder = null;
    },
    running: () => Boolean(server),
    broadcast,
    online: () => new Set([...streams].map((s) => s.client.id)),
    invite: () => ({ code: cfg().host.code, expiresAt: (cfg().host.codeAt || 0) + INVITE_TTL, alive: inviteAlive(), lockedUntil: lockedUntil > Date.now() ? lockedUntil : 0 }),
    digits: () => (tls ? confirmDigits(certFingerprint(tls.cert)) : ''),
    newCode() {
      if (Date.now() < lockedUntil) throw new Error('틀린 연결 시도가 많아 잠시 막혀 있습니다. 10분 뒤에 다시 만들어 주세요.');
      rotate(); return cfg().host.code;
    },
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
  const [hostPart, port] = a.split(':');
  if (!isPrivate(hostPart) && hostPart !== 'localhost') throw new Error('가게 네트워크의 주소(예: 192.168.0.10)만 쓸 수 있습니다.');
  return `https://${hostPart}:${Number(port) || PORT}`;
}

const OFFLINE = '본점 PC에 연결할 수 없습니다. 본점 PC와 거래 관리자가 켜져 있는지, 같은 가게 네트워크인지 확인해 주세요. (저장되지 않았습니다)';
const pemOf = (raw) => `-----BEGIN CERTIFICATE-----\n${raw.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;

// cert: 고정해 둔 본점 인증서(PEM). 없으면(처음 연결) 인증서를 받아 둔다.
function request(url, { method = 'GET', token, body, cert, timeout = 15000, raw = false } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const req = https.request({
      hostname: u.hostname, port: u.port, path: u.pathname + u.search, method,
      headers: { ...(payload ? { 'content-type': 'application/json', 'content-length': payload.length } : {}), ...(token ? { 'x-tm-token': token } : {}) },
      ...(cert ? { ca: cert, checkServerIdentity: () => undefined } : { rejectUnauthorized: false }),
      minVersion: 'TLSv1.2',
      agent: false,
      timeout,
    }, (res) => {
      const peer = res.socket.getPeerCertificate?.();
      const peerPem = peer?.raw ? pemOf(peer.raw) : '';
      if (raw) return resolve({ res, peerPem });
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString();
        let data = {};
        try { data = text ? JSON.parse(text) : {}; } catch { data = { error: text }; }
        if (res.statusCode >= 400) return reject(Object.assign(new Error(data.error || `본점이 응답하지 않습니다 (${res.statusCode})`), { code: data.code || res.statusCode }));
        resolve({ data, peerPem });
      });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', (err) => {
      // 인증서가 바뀌었다 = 다른 PC가 본점 행세를 하거나, 본점을 새로 설치했다
      if (cert && /certificate|self.signed|CERT|unable to verify/i.test(String(err.code || '') + ' ' + String(err.message || ''))) {
        reject(Object.assign(new Error('본점의 보안 인증서가 처음 연결할 때와 다릅니다. 본점을 새로 설치했다면 새 초대키로 다시 연결해 주세요. 그렇지 않다면 누군가 본점 행세를 하고 있을 수 있으니 연결하지 마세요.'), { code: 'cert' }));
      } else reject(Object.assign(new Error(OFFLINE), { code: 'offline' }));
    });
    if (payload) req.write(payload);
    req.end();
  });
}

async function hello(address) {
  const { data, peerPem } = await request(`${baseUrl(address)}/api/hello`, { timeout: 5000 });
  if (data.app !== APP_ID) throw new Error('그 주소에는 거래 관리자 본점이 없습니다.');
  return { ...data, cert: peerPem };
}

// 처음 연결: 본점 인증서를 받고, 확인 번호를 보여 준 뒤(onDigits), 본점의 허용을 기다린다
async function pair(address, code, name, { onDigits = () => {} } = {}) {
  const url = baseUrl(address);
  let info;
  try { info = await hello(address); }
  catch (err) {
    if (err.code === 'offline') throw new Error(`본점 PC(${url.replace(/^https:\/\//, '')})를 찾지 못했습니다. 본점 PC에서 거래 관리자와 사업장 공유가 켜져 있는지, 두 PC가 같은 가게 네트워크인지, 본점에서 방화벽 허용을 눌렀는지 확인해 주세요.`);
    throw err;
  }
  if (!info.cert) throw new Error('본점의 보안 인증서를 받지 못했습니다.');
  onDigits({ digits: confirmDigits(certFingerprint(info.cert)), hostName: info.name });
  // 받아 둔 인증서로 고정해서 보낸다(그 사이 바뀌면 거절)
  const { data } = await request(`${url}/api/pair`, { method: 'POST', body: { code, name }, cert: info.cert, timeout: APPROVE_TIMEOUT + 10000 });
  return { address: url, id: data.id, token: data.token, hostId: data.hostId, hostName: data.name || info.name, hostVersion: data.version || info.version, cert: info.cert };
}

// 가게 네트워크에서 본점 찾기(본점 PC 주소가 바뀌었을 때). 찾으면 'https://주소:포트'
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
          if (d.app === APP_ID && hostId && d.id === hostId && isPrivate(rinfo.address)) done(`https://${rinfo.address}:${Number(d.port) || PORT}`);
        } catch { /* 무시 */ }
      });
      sock.bind(0, () => {
        sock.setBroadcast(true);
        const msg = Buffer.from('TM-FIND');
        const targets = new Set(['255.255.255.255']);
        for (const { address } of lanAddresses()) { const p = address.split('.'); targets.add(`${p[0]}.${p[1]}.${p[2]}.255`); }
        for (const t of targets) sock.send(msg, FIND_PORT, t);
      });
      setTimeout(() => done(null), timeout).unref?.();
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
  const ready = () => {
    const cl = c();
    if (!cl?.token || !cl?.cert) throw Object.assign(new Error(cl?.unpairedReason === 'upgrade' ? '보안이 강화되어 본점과 다시 연결해야 합니다. 설정 → 사업장 공유에서 새 초대키로 연결해 주세요.' : '본점에 연결되어 있지 않습니다.'), { code: 'unpaired' });
    return cl;
  };

  const call = async (route, body, opts = {}) => {
    const cl = ready();
    try {
      const { data } = await request(`${cl.address}${route}`, { method: 'POST', token: cl.token, body: body ?? {}, cert: cl.cert, ...opts });
      if (!status.connected) setStatus({ connected: true, error: '' });
      return data.result;
    } catch (err) {
      if (err.code === 'offline') setStatus({ connected: false, error: err.message });
      if (err.code === 'unpaired' || err.code === 'cert') setStatus({ connected: false, error: err.message, unpaired: true });
      throw err;
    }
  };

  const raw = async (route, body) => {
    const cl = ready();
    const { res } = await request(`${cl.address}${route}`, { method: 'POST', token: cl.token, body: body || {}, cert: cl.cert, timeout: 120000, raw: true });
    if (res.statusCode >= 400) { res.resume(); throw new Error('본점에서 받지 못했습니다.'); }
    const chunks = [];
    for await (const ch of res) chunks.push(ch);
    return Buffer.concat(chunks);
  };

  const fileResponse = async (name) => {
    try {
      const cl = ready();
      const { res } = await request(`${cl.address}/files/${encodeURIComponent(name)}`, { token: cl.token, cert: cl.cert, timeout: 20000, raw: true });
      return new Response(Readable.toWeb(res), { status: res.statusCode, headers: { 'content-type': res.headers['content-type'] || 'application/octet-stream' } });
    } catch { return new Response('offline', { status: 504 }); }
  };

  function listen() {
    let cl;
    try { cl = ready(); } catch (err) { setStatus({ connected: false, unpaired: true, error: err.message }); return; }
    if (stopped) return;
    request(`${cl.address}/api/events`, { token: cl.token, cert: cl.cert, timeout: 45000, raw: true }).then(({ res }) => {
      req = res;
      if (res.statusCode === 401) { setStatus({ connected: false, unpaired: true, error: '본점에서 이 PC의 연결을 끊었습니다. 새 초대키로 다시 연결해 주세요.' }); res.resume(); return; }
      if (res.statusCode !== 200) { res.resume(); again(); return; }
      setStatus({ connected: true, error: '', unpaired: false });
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        buf += chunk;
        if (buf.length > 1e6) buf = '';
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i); buf = buf.slice(i + 2);
          const line = block.split('\n').find((l) => l.startsWith('data: '));
          if (!line) continue;
          try {
            const ev = JSON.parse(line.slice(6));
            if (ev.type === 'hello') setStatus({ hostVersion: String(ev.version || '') });
            else if (ev.type === 'db' && ENTITY_RE.test(String(ev.entity || ''))) onEvent(ev);
          } catch { /* 무시 */ }
        }
      });
      res.on('end', () => again());
      res.on('error', () => again());
    }).catch((err) => {
      if (err.code === 'cert') { setStatus({ connected: false, unpaired: true, error: err.message }); return; }
      again();
    });
  }
  let lastFind = 0;
  async function again() {
    if (stopped) return;
    if (status.connected) setStatus({ connected: false, error: '본점 PC에 연결할 수 없습니다. 본점 PC와 거래 관리자가 켜져 있는지 확인해 주세요.' });
    clearTimeout(retry);
    // 본점 PC의 주소가 바뀌었을 수 있다: 30초에 한 번 가게 네트워크에서 찾아본다(인증서가 같아야 붙는다)
    if (Date.now() - lastFind > 30000 && c()?.hostId) {
      lastFind = Date.now();
      const found = await findHost(c().hostId);
      if (found && found !== c().address) config.set({ client: { ...c(), address: found } });
    }
    if (stopped) return;
    retry = setTimeout(listen, 5000);
  }

  return {
    start() { stopped = false; listen(); },
    stop() { stopped = true; clearTimeout(retry); try { req?.destroy(); } catch { /* 무시 */ } setStatus({ connected: false }); },
    status: () => status,
    call, raw, fileResponse,
  };
}

// 본점 보안 인증서 만들기(처음 한 번)
async function makeTls() {
  const selfsigned = require('selfsigned');
  // 스스로 서명한 인증서를 지점이 '믿는 뿌리'로 고정해 쓰므로 CA 표시가 있어야 한다(윈도우의 BoringSSL이 요구)
  const pems = await selfsigned.generate([{ name: 'commonName', value: 'trade-manager-host' }], {
    keyType: 'ec', days: 3650, algorithm: 'sha256',
    extensions: [
      { name: 'basicConstraints', cA: true, critical: true },
      { name: 'keyUsage', keyCertSign: true, digitalSignature: true, critical: true },
      { name: 'extKeyUsage', serverAuth: true },
    ],
  });
  return { key: pems.private, cert: pems.cert };
}

module.exports = { PORT, ENTITY_RE, createConfig, createHost, createClient, hello, pair, lanAddresses, isPrivate, makeInvite, parseInvite, findHost, confirmDigits, certFingerprint, makeTls };
