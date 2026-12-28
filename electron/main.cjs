// 거래 관리자 — 윈도우 프로그램(Electron) 본체
const { app, BrowserWindow, ipcMain, dialog, protocol, net, shell, Menu, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { execFile } = require('child_process');
const { Store } = require('./store.cjs');
const { importData, buildBackup, fileNameFor, FILE_SCHEME } = require('./importer.cjs');
const functions = require('./functions/index.cjs');
const { createTemplates } = require('./templates.cjs');
const { setupUpdater } = require('./updater.cjs');
const { createWidgetHost } = require('./widget.cjs');
const { createInbox, applyRequest, changedEntities } = require('./inbox.cjs');
const { migrateEmissionSpecs } = require('./migrate.cjs');
const { createMirror, deactivateMirror, pageAll } = require('./mirror.cjs');
const share = require('./share.cjs');

protocol.registerSchemesAsPrivileged([{ scheme: 'tmfile', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

// 시험용: 저장 위치를 바꿔 실행할 수 있다(평소에는 쓰지 않음)
if (process.env.TM_USER_DATA) app.setPath('userData', process.env.TM_USER_DATA);
if (!app.requestSingleInstanceLock()) app.quit();

let win = null;
let store = null;
let filesDir = '';
let dataDir = '';
let backupDir = '';
let templates = null;
let widgetHost = null;
let quitting = false;
// 사업장 공유
let shareConfig = null;
let shareHost = null;   // 본점일 때
let shareClient = null; // 지점일 때
// 지점으로 정해져 있으면(연결이 끊겼거나 다시 연결해야 해도) 이 PC의 데이터 대신 본점을 쓴다. 엉뚱한 데이터에 저장하지 않게
const isClient = () => shareConfig?.get().mode === 'client' && Boolean(shareConfig.get().client);
// 이 세션에서 저장한 엑셀 파일만 열어 준다(아무 경로나 열지 않게)
const savedPaths = new Set();

function paths() {
  const root = app.getPath('userData');
  dataDir = path.join(root, 'data');
  filesDir = path.join(root, 'files');
  backupDir = path.join(root, 'backups');
  for (const d of [dataDir, filesDir, backupDir]) fs.mkdirSync(d, { recursive: true });
  templates = createTemplates(path.join(root, 'templates'));
}

// 하루에 한 번, 끝낼 때 기록만 자동 백업(사진은 files 폴더에 그대로 있다). 최근 30개만 남긴다.
function autoBackup() {
  try {
    if (!store || isClient()) return; // 지점 PC의 데이터는 본점에 있다
    store.flush();
    const day = new Date().toISOString().slice(0, 10);
    const target = path.join(backupDir, `자동백업_${day}.json`);
    const data = { format: 'trade-manager-export', version: 1, source: 'local-auto', exported_at: new Date().toISOString(), entities: store.dump(), files: {}, file_urls: [] };
    fs.writeFileSync(target, JSON.stringify(data));
    const list = fs.readdirSync(backupDir).filter((f) => f.startsWith('자동백업_')).sort();
    for (const f of list.slice(0, Math.max(0, list.length - 30))) fs.rmSync(path.join(backupDir, f), { force: true });
  } catch (err) { console.error('auto backup failed', err); }
}

// 예전 스펙의 '적용 배기 규제' → 적용 차량. 옮기기 전 스펙을 backups 에 남긴다. 실패해도 프로그램은 그대로 켜진다
function moveOldEmissions() {
  try {
    migrateEmissionSpecs(store, { before: (rows) => fs.writeFileSync(path.join(backupDir, `배기규제_옮기기전_${new Date().toISOString().replace(/[:.]/g, '-')}.json`), JSON.stringify(rows, null, 1)) });
  } catch (err) { console.error('emission migrate failed', err); }
}

async function fetchBytes(url) {
  const res = await net.fetch(url);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return { mime: (res.headers.get('content-type') || '').split(';')[0], bytes: Buffer.from(await res.arrayBuffer()) };
}

const WRITES = new Set(['create', 'bulkCreate', 'update', 'delete', 'deleteMany']);
const DB_METHODS = ['filter', 'list', 'get', 'create', 'bulkCreate', 'update', 'delete', 'deleteMany', 'aggregate'];

// ── 이 PC 사용자(닉네임) ── 매입·반품을 새로 적을 때 누가 적었는지 붙인다
const STAMPED = new Set(['PurchaseItem', 'ReturnItem', 'PriceQuote']);
let profile = null;
function profileFile() { return path.join(app.getPath('userData'), 'profile.json'); }
function loadProfile() {
  try { profile = JSON.parse(fs.readFileSync(profileFile(), 'utf8')); } catch { profile = null; }
  if (!profile?.id) { profile = { id: require('crypto').randomBytes(8).toString('hex'), nickname: '', color: '' }; saveProfile(); }
  return profile;
}
function saveProfile() { try { fs.writeFileSync(profileFile(), JSON.stringify(profile, null, 2)); } catch { /* 무시 */ } }
function stamp(entity, method, args) {
  if (!STAMPED.has(entity) || !profile) return args;
  const add = (r) => (r && typeof r === 'object' && !r.entered_by ? { ...r, entered_by: profile.id, entered_by_name: profile.nickname || '', entered_by_color: profile.color || '' } : r);
  if (method === 'create') return [add(args[0]), ...args.slice(1)];
  if (method === 'bulkCreate' && Array.isArray(args[0])) return [args[0].map(add), ...args.slice(1)];
  return args;
}

function notifyWindows(info, except) {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed() && w.webContents !== except) w.webContents.send('db:changed', info);
}
const countAll = () => Object.fromEntries(store.names().map((n) => [n, store.table(n).length]));
const runFn = (name, body) => (isClient() ? shareClient.call('/api/fn', { name, body }, { timeout: 120000 }) : functions.run(name, body, { store, templates }));
function saveUpload({ name, type, bytes }) {
  const fileName = fileNameFor(`${Date.now()}-${Math.random()}-${name || 'file'}`, type);
  fs.writeFileSync(path.join(filesDir, fileName), bytes);
  return { file_url: FILE_SCHEME + fileName };
}
function backupJson(settings) {
  store.flush();
  return JSON.stringify({ ...buildBackup({ store, filesDir, settings }), templates: templates.toBackup() });
}

// ── 사업장 공유 ──
function sendShareStatus() {
  const st = shareState();
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('share:status', st);
}
function shareState() {
  const cfg = shareConfig.get();
  const online = shareHost ? shareHost.online() : new Set();
  return {
    mode: cfg.mode,
    port: share.PORT,
    version: app.getVersion(),
    computerName: require('os').hostname(),
    host: cfg.mode === 'host' ? {
      running: Boolean(shareHost?.running()),
      ...(shareHost ? shareHost.invite() : { code: '', alive: false }),
      digits: shareHost?.digits() || '',
      alert: shareAlert,
      addresses: share.lanAddresses(),
      invites: shareHost?.invite().alive ? share.lanAddresses().map((a) => ({ address: a.address, invite: share.makeInvite(a.address, cfg.host.code) })) : [],
      clients: cfg.host.clients.map((c) => ({ id: c.id, name: c.name, address: c.address, lastSeen: c.lastSeen, online: online.has(c.id) })),
      error: shareHostError,
    } : null,
    client: cfg.mode === 'client' && cfg.client ? { address: cfg.client.address, hostName: cfg.client.hostName, ...(shareClient?.status() || {}) } : null,
  };
}
let shareHostError = '';
let shareAlert = '';
// 본점 보안 인증서: 처음 한 번 만들어 두고 계속 쓴다(열쇠는 윈도우 보안 저장소로 암호화)
async function shareTls() {
  const file = path.join(app.getPath('userData'), 'share-tls.json');
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (saved.cert && saved.sealedKey) return { cert: saved.cert, key: shareSecret.open(saved.sealedKey) };
  } catch { /* 처음 */ }
  const tls = await share.makeTls();
  fs.writeFileSync(file, JSON.stringify({ cert: tls.cert, sealedKey: shareSecret.seal(tls.key) }), { mode: 0o600 });
  return tls;
}
// 지점의 열쇠·본점의 인증서 열쇠를 디스크에 둘 때 암호화(윈도우 사용자 계정으로 잠김)
const shareSecret = {
  seal: (text) => (safeStorage.isEncryptionAvailable() ? 'v1:' + safeStorage.encryptString(text).toString('base64') : 'plain:' + text),
  open: (s) => (String(s).startsWith('v1:') ? safeStorage.decryptString(Buffer.from(String(s).slice(3), 'base64')) : String(s).replace(/^plain:/, '')),
};
// 새 PC의 연결 요청: 본점 화면에서 허용해야 연결된다(기본은 거부)
async function askShareApproval({ name, address, digits }) {
  showMain('/settings');
  const parent = win && !win.isDestroyed() ? win : undefined;
  if (parent) { parent.show(); parent.focus(); parent.flashFrame?.(true); }
  const r = await dialog.showMessageBox(parent, {
    type: 'question',
    title: '사업장 공유 · 새 PC 연결 요청',
    message: `'${name}' PC가 이 본점에 연결하려고 합니다.`,
    detail: `주소: ${address}\n확인 번호: ${digits}\n\n연결하려는 PC 화면에도 같은 확인 번호가 나와야 합니다. 번호가 다르거나 모르는 PC라면 거부를 누르세요.\n허용하면 그 PC가 이 PC의 모든 매입·거래처·단가 기록을 보고 고칠 수 있습니다.`,
    buttons: ['거부', '허용'],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  });
  parent?.flashFrame?.(false);
  return r.response === 1;
}
async function startShareHost() {
  shareHost = share.createHost({
    config: shareConfig,
    askApproval: askShareApproval,
    onAlert: (text) => { shareAlert = text; sendShareStatus(); },
    handlers: {
      tls: shareTls,
      version: () => app.getVersion(),
      name: () => require('os').hostname(),
      db: (method, entity, args) => {
        if (!DB_METHODS.includes(method) || !share.ENTITY_RE.test(String(entity || ''))) throw new Error('지원하지 않는 기능: ' + method);
        return store[method](entity, ...(Array.isArray(args) ? args : []));
      },
      names: () => store.names(),
      count: countAll,
      fn: (name, body) => functions.run(name, body, { store, templates }),
      upload: saveUpload,
      filePath: (name) => (/^[A-Za-z0-9._-]+$/.test(name) ? path.join(filesDir, name) : null),
      templates: { info: () => templates.info(), save: (k, b) => templates.save(k, b), remove: (k) => templates.remove(k) },
      backup: (settings) => backupJson(settings),
      // 지점에서 넘어온 PhotoDrop 위젯 매입 요청: 본점의 받기 함과 똑같이 넣고 디스크에 저장
      inbox: (req) => {
        const r = applyRequest(store, req, undefined, { save: saveUpload });
        if (changedEntities(r).length) store.flush();
        return r;
      },
    },
    onClientsChanged: () => sendShareStatus(),
    // 지점에서 저장하면 본점의 창들도 다시 불러온다
    onRemoteWrite: (ev) => notifyWindows({ entity: ev.entity, method: ev.method, remote: true }),
  });
  try { await shareHost.start(); shareHostError = ''; }
  catch (err) { shareHostError = err.message; shareHost = null; }
  sendShareStatus();
}
function relaunch() {
  quitting = true;
  try { store?.flush(); } catch { /* 무시 */ }
  app.relaunch();
  app.exit(0);
}
function registerShareIpc() {
  ipcMain.handle('share:state', () => shareState());
  ipcMain.handle('share:host', async () => {
    if (isClient()) throw new Error('지점 연결을 먼저 끊어 주세요.');
    shareConfig.set({ mode: 'host' });
    if (!shareHost) await startShareHost();
    return shareState();
  });
  ipcMain.handle('share:off', () => {
    const wasClient = isClient();
    shareHost?.stop(); shareHost = null;
    shareConfig.set({ mode: 'off', client: null });
    // 지점이었다면 이 PC 원래 데이터로 다시 켠다
    if (wasClient) setTimeout(relaunch, 300);
    sendShareStatus();
    return shareState();
  });
  ipcMain.handle('share:newCode', () => { shareAlert = ''; shareHost?.newCode(); sendShareStatus(); return shareState(); });
  ipcMain.handle('share:removeClient', (_e, id) => { shareHost?.removeClient(id); return shareState(); });
  ipcMain.handle('share:test', (_e, address) => share.hello(address));
  let pairing = false;
  ipcMain.handle('share:connect', async (e, { invite, address, code }) => {
    if (shareConfig.get().mode === 'host') throw new Error('이 PC는 본점입니다. 본점 공유를 끄고 연결해 주세요.');
    if (pairing) throw new Error('이미 연결을 시도하는 중입니다.');
    // 초대키 하나(주소 + 코드), 또는 주소와 코드를 따로
    if (invite) ({ address, code } = share.parseInvite(invite));
    pairing = true;
    let r;
    try {
      r = await share.pair(address, code, require('os').hostname(), {
        // 본점에서 허용을 누르는 동안 이 PC 화면에 확인 번호를 보여 준다
        onDigits: (info) => { try { e.sender.send('share:pairing', info); } catch { /* 창 닫힘 */ } },
      });
    } finally { pairing = false; }
    // 이 PC의 원래 데이터는 그대로 두고, 혹시 몰라 한 부 백업해 둔다
    try {
      if (store.names().some((n) => store.table(n).length)) {
        const day = new Date().toISOString().replace(/[:.]/g, '-');
        fs.writeFileSync(path.join(backupDir, `지점연결전_${day}.json`), backupJson());
      }
    } catch { /* 백업 실패해도 연결은 한다 */ }
    shareConfig.set({ mode: 'client', client: r });
    setTimeout(relaunch, 600);
    return { ok: true, hostName: r.hostName, hostVersion: r.hostVersion };
  });
}

function registerIpc() {
  // 저장소: 예전 Base44 entities API 와 같은 모양
  ipcMain.handle('db', async (_e, method, entity, ...args) => {
    if (!DB_METHODS.includes(method) || !share.ENTITY_RE.test(String(entity || ''))) throw new Error('지원하지 않는 기능: ' + method);
    args = stamp(entity, method, args);
    const result = isClient() ? await shareClient.call('/api/db', { method, entity, args }) : store[method](entity, ...args);
    if (WRITES.has(method)) {
      // 다른 창(본 창 ↔ 빠른 매입 위젯)에 바뀐 표를 알린다
      notifyWindows({ entity, method }, _e.sender);
      // 본점이면 지점 PC들에도 알린다
      shareHost?.broadcast({ type: 'db', entity, method, from: 'host' });
    }
    return result;
  });
  ipcMain.handle('profile:get', () => profile);
  ipcMain.handle('profile:set', (_e, { nickname, color } = {}) => {
    profile = { ...profile, nickname: String(nickname || '').trim().slice(0, 12), color: /^#[0-9a-fA-F]{6}$/.test(String(color || '')) ? color : '' };
    saveProfile();
    return profile;
  });
  ipcMain.handle('db:names', () => (isClient() ? shareClient.call('/api/names') : store.names()));
  ipcMain.handle('db:count', () => (isClient() ? shareClient.call('/api/count') : countAll()));

  // 서버 기능(엑셀 양식 만들기 등)
  ipcMain.handle('fn', async (_e, name, body) => runFn(name, body || {}));

  // 회사 엑셀 양식(본점 PC에 저장. 지점은 본점의 양식을 쓴다)
  ipcMain.handle('templates:info', () => (isClient() ? shareClient.call('/api/templates/info') : templates.info()));
  ipcMain.handle('templates:set', async (_e, key) => {
    const r = await dialog.showOpenDialog(win, { title: `${templates.KINDS[key]?.label || '양식'} 파일 고르기`, filters: [{ name: '엑셀', extensions: ['xlsx'] }], properties: ['openFile'] });
    if (r.canceled || !r.filePaths[0]) return { canceled: true };
    const bytes = fs.readFileSync(r.filePaths[0]);
    if (isClient()) return shareClient.call('/api/templates/save', { key, base64: bytes.toString('base64') });
    templates.save(key, bytes);
    return templates.info();
  });
  ipcMain.handle('templates:remove', (_e, key) => {
    if (isClient()) return shareClient.call('/api/templates/remove', { key });
    templates.remove(key); return templates.info();
  });

  // 사진 올리기: PC 폴더에 저장하고 tmfile:// 주소를 돌려준다(지점이면 본점 PC에 저장)
  ipcMain.handle('upload', (_e, { name, type, bytes }) => {
    if (isClient()) return shareClient.call('/api/upload', { name, type, base64: Buffer.from(bytes).toString('base64') }, { timeout: 120000 });
    return saveUpload({ name, type, bytes: Buffer.from(bytes) });
  });

  // 데이터 가져오기(예전 거래 관리자 "전체 내보내기" 파일 또는 백업 파일)
  ipcMain.handle('import', async (e, opts = {}) => {
    if (isClient()) throw new Error('지점 PC에서는 데이터를 가져올 수 없습니다. 본점 PC에서 해 주세요.');
    let file = opts.path;
    if (!file) {
      const r = await dialog.showOpenDialog(win, { title: '가져올 파일 고르기', filters: [{ name: '거래 관리자 데이터', extensions: ['json'] }], properties: ['openFile'] });
      if (r.canceled || !r.filePaths[0]) return { canceled: true };
      file = r.filePaths[0];
    }
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    const send = (text) => { try { e.sender.send('import:progress', text); } catch { /* 창이 닫힘 */ } };
    // 지금 데이터가 있으면 가져오기 전에 한 번 백업해 둔다
    if (store.names().some((n) => store.table(n).length)) {
      const day = new Date().toISOString().replace(/[:.]/g, '-');
      fs.writeFileSync(path.join(backupDir, `가져오기전_${day}.json`), JSON.stringify({ ...buildBackup({ store, filesDir }), templates: templates.toBackup() }));
    }
    const result = await importData(data, { store, filesDir, fetchFn: fetchBytes, onProgress: send });
    moveOldEmissions();
    result.templates = templates.restore(data.templates);
    return result;
  });

  // 백업 파일로 저장(사진 포함)
  ipcMain.handle('backup', async (_e, { settings } = {}) => {
    const day = new Date().toISOString().slice(0, 10);
    const r = await dialog.showSaveDialog(win, { title: '백업 파일 저장', defaultPath: `거래관리자_백업_${day}.json`, filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (r.canceled || !r.filePath) return { canceled: true };
    // 지점이면 본점의 데이터(사진 포함)를 받아 이 PC에 저장한다
    if (isClient()) { fs.writeFileSync(r.filePath, await shareClient.raw('/api/backup', { settings })); return { path: r.filePath }; }
    fs.writeFileSync(r.filePath, backupJson(settings));
    return { path: r.filePath };
  });

  // 엑셀 등 파일 저장(내려받기 대신 저장 위치를 묻는다)
  ipcMain.handle('saveFile', async (_e, { filename, base64 }) => {
    const r = await dialog.showSaveDialog(win, { title: '파일 저장', defaultPath: path.join(app.getPath('downloads'), filename || '파일') });
    if (r.canceled || !r.filePath) return { canceled: true };
    fs.writeFileSync(r.filePath, Buffer.from(base64, 'base64'));
    return { path: r.filePath };
  });

  // ── 빠른 매입 위젯 ──
  ipcMain.handle('widget:state', () => widgetHost.state());
  ipcMain.handle('widget:hide', () => widgetHost.hide());
  ipcMain.handle('widget:show', () => widgetHost.show());
  ipcMain.handle('widget:pin', (_e, on) => widgetHost.setPinned(on));
  ipcMain.handle('widget:update', (_e, patch) => widgetHost.update(patch || {}));
  ipcMain.handle('main:show', (_e, route) => { showMain(typeof route === 'string' ? route : ''); });

  // 일별 매입 양식(매입 내역 엑셀)을 날짜마다 한 파일씩 저장. 하루면 파일 위치를, 여러 날이면 폴더를 묻는다.
  ipcMain.handle('ledger:saveDays', async (e, { dates, colorInk = true, showUnitPrice = true } = {}) => {
    const days = [...new Set((dates || []).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort();
    if (!days.length) throw new Error('날짜를 하나 이상 골라 주세요.');
    const parent = BrowserWindow.fromWebContents(e.sender) || undefined;
    let folder = '', single = '';
    if (days.length === 1) {
      const r = await dialog.showSaveDialog(parent, { title: '매입 양식 저장', defaultPath: path.join(lastLedgerDir || app.getPath('downloads'), `매입내역_${days[0]}.xlsx`), filters: [{ name: '엑셀', extensions: ['xlsx'] }] });
      if (r.canceled || !r.filePath) return { canceled: true };
      single = r.filePath; folder = path.dirname(single);
    } else {
      const r = await dialog.showOpenDialog(parent, { title: `매입 양식 ${days.length}일치를 저장할 폴더`, defaultPath: lastLedgerDir || app.getPath('downloads'), properties: ['openDirectory', 'createDirectory'] });
      if (r.canceled || !r.filePaths[0]) return { canceled: true };
      folder = r.filePaths[0];
    }
    lastLedgerDir = folder;
    const files = [], empty = [];
    for (const date of days) {
      const data = await runFn('purchaseLedgerExport', { mode: 'date', date, colorInk, showUnitPrice });
      if (data?.empty || !data?.base64) { empty.push(date); continue; }
      const target = single || uniquePath(path.join(folder, data.filename || `매입내역_${date}.xlsx`));
      fs.writeFileSync(target, Buffer.from(data.base64, 'base64'));
      savedPaths.add(target); savedPaths.add(folder);
      files.push({ date, path: target, count: data.count || 0 });
    }
    if (files.length) savedPaths.add(folder);
    return { folder, files, empty };
  });
  // 인쇄: 엑셀을 거치지 않고 거래 관리자가 직접 인쇄한다(엑셀 2010 등이 프린터 드라이버에 따라 인쇄 중 꺼져 일부만 나오던 문제).
  // 여러 날이면 한 번에, 날마다 새 쪽에서 시작한다. dialog: true 면 윈도우 인쇄 창(프린터·매수 고르기)을 띄운다.
  ipcMain.handle('ledger:printDays', async (_e, { dates, colorInk = true, showUnitPrice = true, dialog: askPrinter = false } = {}) => {
    const days = [...new Set((dates || []).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort();
    if (!days.length) throw new Error('날짜를 하나 이상 골라 주세요.');
    const files = [], empty = [], htmls = [];
    for (const date of days) {
      const data = await runFn('purchaseLedgerExport', { mode: 'date', date, colorInk, showUnitPrice, format: 'html' });
      if (data?.empty || !data?.html) { empty.push(date); continue; }
      htmls.push(data.html);
      files.push({ date, count: data.count || 0 });
    }
    if (!htmls.length) return { files, empty };
    await printHtml(joinLedgerHtml(htmls), { silent: !askPrinter });
    return { files, empty };
  });
  ipcMain.handle('printSaved', async (_e, p) => { if (!savedPaths.has(p)) return false; await printFile(p); return true; });
  ipcMain.handle('printer:default', async (e) => { try { return (await e.sender.getPrintersAsync()).find((p) => p.isDefault)?.displayName || ''; } catch { return ''; } });

  ipcMain.handle('openSaved', (_e, p, { reveal = false } = {}) => {
    if (!savedPaths.has(p)) return false;
    if (reveal) shell.showItemInFolder(p); else shell.openPath(p);
    return true;
  });

  ipcMain.handle('info', () => ({ dataDir, filesDir, backupDir, version: app.getVersion() }));
  ipcMain.handle('openFolder', (_e, which) => shell.openPath({ data: dataDir, files: filesDir, backups: backupDir }[which] || app.getPath('userData')));
}

let lastLedgerDir = '';

// 엑셀 파일을 윈도우 '인쇄' 명령으로 기본 프린터에 보낸다(엑셀이 열려 인쇄하고 닫힌다). 경로는 환경 변수로 넘겨 따옴표 문제를 피한다.
function printFile(file) {
  if (process.platform !== 'win32') return Promise.reject(new Error('인쇄는 윈도우에서만 할 수 있습니다.'));
  return new Promise((resolve, reject) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command',
      "$ErrorActionPreference='Stop'; Start-Process -FilePath $env:TM_PRINT_FILE -Verb Print -WindowStyle Hidden -Wait"],
    { env: { ...process.env, TM_PRINT_FILE: file }, windowsHide: true, timeout: 120000 }, (err, _out, errText) => {
      if (!err) return resolve();
      const msg = String(errText || err.message || '');
      if (/application|연결된|associated|No application/i.test(msg)) reject(new Error('엑셀(또는 xlsx를 인쇄할 프로그램)이 없어 인쇄하지 못했습니다. 저장한 뒤 파일을 열어 인쇄해 주세요.'));
      else if (err.killed) reject(new Error('인쇄가 너무 오래 걸려 멈췄습니다. 프린터 상태를 확인해 주세요.'));
      else reject(new Error('인쇄하지 못했습니다: ' + msg.split('\n')[0].slice(0, 160)));
    });
  });
}
// 날마다 따로 만든 양식(HTML)을 하나로: 둘째 날부터는 새 쪽에서 시작
function joinLedgerHtml(htmls) {
  const body = (h) => h.slice(h.indexOf('<body>') + 6, h.lastIndexOf('</body>'));
  const head = htmls[0].slice(0, htmls[0].indexOf('<body>') + 6);
  return head + htmls.map((h, i) => `<div${i ? ' style="break-before:page"' : ''}>${body(h)}</div>`).join('') + '</body></html>';
}

// 숨긴 창에 HTML을 열어 인쇄한다. silent: 기본 프린터로 바로, 아니면 윈도우 인쇄 창
function printHtml(html, { silent = true } = {}) {
  const dir = path.join(app.getPath('userData'), 'print');
  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(dir)) { try { const p = path.join(dir, f); if (Date.now() - fs.statSync(p).mtimeMs > 86400000) fs.rmSync(p, { force: true }); } catch { /* 사용 중 */ } }
  const file = path.join(dir, `매입양식_${Date.now()}.html`);
  fs.writeFileSync(file, html);
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false } });
  return new Promise((resolve, reject) => {
    const done = (err) => { try { w.destroy(); } catch { /* 이미 닫힘 */ } if (err) reject(err); else resolve(); };
    w.webContents.once('did-fail-load', (_ev, _code, desc) => done(new Error('인쇄할 양식을 열지 못했습니다: ' + desc)));
    w.webContents.once('did-finish-load', () => {
      w.webContents.print({ silent, printBackground: true, pageSize: 'A4', landscape: false }, (ok, reason) => {
        if (ok || reason === 'cancelled') done();
        else done(new Error('인쇄하지 못했습니다: ' + (reason || '알 수 없는 문제') + '. 프린터가 켜져 있는지 확인해 주세요.'));
      });
    });
    w.loadFile(file).catch((err) => done(err));
  });
}

function uniquePath(p) {
  if (!fs.existsSync(p)) return p;
  const ext = path.extname(p), base = p.slice(0, -ext.length);
  for (let i = 2; i < 1000; i++) if (!fs.existsSync(`${base} (${i})${ext}`)) return `${base} (${i})${ext}`;
  return p;
}

// 화면(dist/index.html 또는 개발 주소)을 #route 로 연다
function loadInto(w, route = '') {
  const devUrl = process.env.TM_DEV_URL;
  if (devUrl) w.loadURL(devUrl + (route ? '#' + route : ''));
  else w.loadFile(path.join(__dirname, '..', 'dist', 'index.html'), route ? { hash: route } : undefined);
}

function showMain(route = '') {
  if (!win || win.isDestroyed()) { createWindow(route); return; }
  if (route) win.webContents.send('navigate', route);
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
}

function createWindow(route = '') {
  win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 1000, minHeight: 640,
    title: '거래 관리자',
    icon: path.join(__dirname, '..', 'dist', 'icon.png'),
    backgroundColor: '#F4F6F9',
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  // 링크는 프로그램 안에서만. 바깥 주소는 기본 브라우저로 연다.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  loadInto(win, route);
  // 트레이에 남기기: 본 창을 닫아도 프로그램(빠른 매입 단축키)은 계속 켜 둔다. 닫을 때 하루 한 번 자동 백업은 그대로 한다.
  win.on('close', () => { if (!quitting && widgetHost?.keepInTray) { try { store?.flush(); autoBackup(); } catch { /* 무시 */ } widgetHost.tellStillRunning(); } });
  win.on('closed', () => { win = null; });
}

app.on('second-instance', (_e, argv) => { if (argv.includes('--widget')) widgetHost?.show(); else showMain(); });

app.whenReady().then(() => {
  paths();
  store = new Store(dataDir);
  loadProfile();
  shareConfig = share.createConfig(path.join(app.getPath('userData'), 'share.json'), shareSecret);
  protocol.handle('tmfile', (req) => {
    const name = decodeURIComponent(new URL(req.url).pathname.replace(/^\/+/, ''));
    if (!/^[A-Za-z0-9._-]+$/.test(name)) return new Response('bad', { status: 400 });
    // 지점이면 사진은 본점에서 받아 온다
    if (isClient()) return shareClient.fileResponse(name);
    return net.fetch(pathToFileURL(path.join(filesDir, name)).toString());
  });
  registerIpc();
  registerShareIpc();
  const mirrorDir = path.join(app.getPath('userData'), 'data-mirror');
  if (isClient()) {
    let mirror = null;
    let wasConnected = false;
    shareClient = share.createClient({
      config: shareConfig,
      // 다른 PC(또는 본점)에서 저장하면 이 PC 화면들을 다시 불러온다. 내가 저장한 것은 이미 알렸다
      onEvent: (ev) => {
        if (ev.type !== 'db') return;
        mirror?.changed(ev.entity);   // 위젯용 복사본은 내가 저장한 것도 다시 받는다
        if (ev.from !== shareConfig.get().client?.id) notifyWindows({ entity: ev.entity, method: ev.method, remote: true });
      },
      onStatus: (st) => {
        sendShareStatus();
        if (st && st.connected && !wasConnected) mirror?.refreshAll();   // 다시 연결되면 복사본 전체를 새로
        wasConnected = Boolean(st && st.connected);
      },
    });
    shareClient.start();
    // PhotoDrop 위젯용: 본점 데이터 복사본(읽기 전용)과, 위젯 매입 요청을 본점으로 넘기는 받기 함
    mirror = createMirror({
      dir: mirrorDir,
      // 표 전체를 쪽 나눠 받는다 (filter는 한 번에 최대 5000줄)
      list: (entity) => pageAll((opts) => shareClient.call('/api/db', { method: 'filter', entity, args: [{}, opts] }, { timeout: 60000 })),
      file: async (name) => {
        const res = await shareClient.fileResponse(name);
        if (res.status === 404) return null;   // 본점에도 없는 사진
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return Buffer.from(await res.arrayBuffer());
      },
      host: () => shareConfig.get().client?.hostName || shareConfig.get().client?.address || '',
      log: (what, e) => console.error(what, e && e.message),
    });
    mirror.start();
    createInbox({
      store,
      dir: path.join(app.getPath('userData'), 'inbox'),
      apply: async (req) => {
        try { return await shareClient.call('/api/inbox', { request: req }, { timeout: 60000 }); }
        catch (e) {
          // 본점에 닿지 못함(꺼짐·연결 끊김): 요청을 두고 나중에 다시. 본점이 받은 뒤 거절한 것은 결과로 남긴다
          // 연결 문제(offline·unpaired·cert 같은 글자 코드)나 인증 거절(401·403)은 나중에 다시, 그 밖의 응답(400·500)은 실패로 남김
          if (e && (typeof e.code === 'string' || e.code === 401 || e.code === 403)) e.retry = true;
          throw e;
        }
      },
      onChanged: (entities) => { for (const e of entities) mirror?.changed(e); },
      log: (what, e) => console.error(what, e),
    }).start();
  } else {
    moveOldEmissions();
    deactivateMirror(mirrorDir);   // 지점이 아니면 예전 복사본을 위젯이 쓰지 않게
    if (shareConfig.get().mode === 'host') startShareHost();
    // 매입 받기 함: PhotoDrop 같은 다른 프로그램이 놓고 간 매입 요청을 받아 넣는다(덮어쓰기·중복 없음).
    // 지점 PC에서는 쓰지 않는다(본점 PC에 놓아야 한다).
    createInbox({
      store,
      dir: path.join(app.getPath('userData'), 'inbox'),
      save: saveUpload,
      // 바뀐 표(매입·거래처·부품 닉네임·부품 사진): 이 PC 화면과 (사업장 공유 중이면) 다른 PC에 모두 알린다
      onChanged: (entities) => {
        for (const entity of entities) {
          const method = 'create';
          notifyWindows({ entity, method });
          shareHost?.broadcast({ type: 'db', entity, method, from: 'host' });
        }
      },
      log: (what, e) => console.error(what, e),
    }).start();
  }
  Menu.setApplicationMenu(null);
  widgetHost = createWidgetHost({
    preload: path.join(__dirname, 'preload.cjs'),
    loadInto,
    iconPath: path.join(__dirname, '..', 'dist', 'icon.png'),
    showMain: () => showMain(),
    quit: () => { quitting = true; app.quit(); },
  });
  widgetHost.setup();
  // 업데이트로 다시 켜졌으면 그 전에 열려 있던 창(본 창·빠른 매입)을 그대로 연다.
  // 윈도우 시작할 때(--widget) 켜졌으면 본 창 없이 빠른 매입만 띄운다.
  const restore = widgetHost.takeRestore();
  if (restore) {
    if (restore.widget) widgetHost.show();
    if (restore.main || !restore.widget) createWindow();
  } else if (process.argv.includes('--widget')) widgetHost.show();
  else createWindow();
  setupUpdater({ beforeInstall: () => { widgetHost.rememberForRestart({ main: Boolean(win && !win.isDestroyed() && win.isVisible()) }); autoBackup(); } });
});

app.on('before-quit', () => { quitting = true; if (store) store.flush(); autoBackup(); });
app.on('will-quit', () => { widgetHost?.dispose(); shareHost?.stop(); shareClient?.stop(); });
// 트레이에 남기기가 켜져 있으면 창을 다 닫아도 끝내지 않는다(트레이 → 끝내기로 끝낸다)
app.on('window-all-closed', () => { if (!widgetHost?.keepInTray) app.quit(); });
