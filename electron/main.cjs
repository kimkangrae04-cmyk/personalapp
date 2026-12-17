// 거래 관리자 — 윈도우 프로그램(Electron) 본체
const { app, BrowserWindow, ipcMain, dialog, protocol, net, shell, Menu } = require('electron');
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
const { createInbox } = require('./inbox.cjs');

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
    if (!store) return;
    store.flush();
    const day = new Date().toISOString().slice(0, 10);
    const target = path.join(backupDir, `자동백업_${day}.json`);
    const data = { format: 'trade-manager-export', version: 1, source: 'local-auto', exported_at: new Date().toISOString(), entities: store.dump(), files: {}, file_urls: [] };
    fs.writeFileSync(target, JSON.stringify(data));
    const list = fs.readdirSync(backupDir).filter((f) => f.startsWith('자동백업_')).sort();
    for (const f of list.slice(0, Math.max(0, list.length - 30))) fs.rmSync(path.join(backupDir, f), { force: true });
  } catch (err) { console.error('auto backup failed', err); }
}

async function fetchBytes(url) {
  const res = await net.fetch(url);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return { mime: (res.headers.get('content-type') || '').split(';')[0], bytes: Buffer.from(await res.arrayBuffer()) };
}

const WRITES = new Set(['create', 'bulkCreate', 'update', 'delete', 'deleteMany']);

function registerIpc() {
  // 저장소: 예전 Base44 entities API 와 같은 모양
  ipcMain.handle('db', (_e, method, entity, ...args) => {
    const allowed = ['filter', 'list', 'get', 'create', 'bulkCreate', 'update', 'delete', 'deleteMany', 'aggregate'];
    if (!allowed.includes(method)) throw new Error('지원하지 않는 기능: ' + method);
    const result = store[method](entity, ...args);
    // 다른 창(본 창 ↔ 빠른 매입 위젯)에 바뀐 표를 알린다
    if (WRITES.has(method)) for (const w of BrowserWindow.getAllWindows()) if (w.webContents !== _e.sender && !w.isDestroyed()) w.webContents.send('db:changed', { entity, method });
    return result;
  });
  ipcMain.handle('db:names', () => store.names());
  ipcMain.handle('db:count', () => Object.fromEntries(store.names().map((n) => [n, store.table(n).length])));

  // 서버 기능(엑셀 양식 만들기 등)
  ipcMain.handle('fn', async (_e, name, body) => functions.run(name, body || {}, { store, templates }));

  // 회사 엑셀 양식(이 PC에만 저장)
  ipcMain.handle('templates:info', () => templates.info());
  ipcMain.handle('templates:set', async (_e, key) => {
    const r = await dialog.showOpenDialog(win, { title: `${templates.KINDS[key]?.label || '양식'} 파일 고르기`, filters: [{ name: '엑셀', extensions: ['xlsx'] }], properties: ['openFile'] });
    if (r.canceled || !r.filePaths[0]) return { canceled: true };
    templates.save(key, fs.readFileSync(r.filePaths[0]));
    return templates.info();
  });
  ipcMain.handle('templates:remove', (_e, key) => { templates.remove(key); return templates.info(); });

  // 사진 올리기: PC 폴더에 저장하고 tmfile:// 주소를 돌려준다
  ipcMain.handle('upload', (_e, { name, type, bytes }) => {
    const buf = Buffer.from(bytes);
    const fileName = fileNameFor(`${Date.now()}-${Math.random()}-${name || 'file'}`, type);
    fs.writeFileSync(path.join(filesDir, fileName), buf);
    return { file_url: FILE_SCHEME + fileName };
  });

  // 데이터 가져오기(예전 거래 관리자 "전체 내보내기" 파일 또는 백업 파일)
  ipcMain.handle('import', async (e, opts = {}) => {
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
    result.templates = templates.restore(data.templates);
    return result;
  });

  // 백업 파일로 저장(사진 포함)
  ipcMain.handle('backup', async (_e, { settings } = {}) => {
    const day = new Date().toISOString().slice(0, 10);
    const r = await dialog.showSaveDialog(win, { title: '백업 파일 저장', defaultPath: `거래관리자_백업_${day}.json`, filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (r.canceled || !r.filePath) return { canceled: true };
    store.flush();
    fs.writeFileSync(r.filePath, JSON.stringify({ ...buildBackup({ store, filesDir, settings }), templates: templates.toBackup() }));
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
      const data = await functions.run('purchaseLedgerExport', { mode: 'date', date, colorInk, showUnitPrice }, { store, templates });
      if (data?.empty || !data?.base64) { empty.push(date); continue; }
      const target = single || uniquePath(path.join(folder, data.filename || `매입내역_${date}.xlsx`));
      fs.writeFileSync(target, Buffer.from(data.base64, 'base64'));
      savedPaths.add(target); savedPaths.add(folder);
      files.push({ date, path: target, count: data.count || 0 });
    }
    if (files.length) savedPaths.add(folder);
    return { folder, files, empty };
  });
  // 바로 인쇄: 날짜마다 매입 양식 엑셀을 임시 폴더에 만들어 기본 프린터로 보낸다(엑셀이 인쇄하므로 저장 양식과 똑같이 나온다)
  ipcMain.handle('ledger:printDays', async (_e, { dates, colorInk = true, showUnitPrice = true } = {}) => {
    const days = [...new Set((dates || []).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort();
    if (!days.length) throw new Error('날짜를 하나 이상 골라 주세요.');
    const dir = path.join(app.getPath('userData'), 'print');
    fs.mkdirSync(dir, { recursive: true });
    // 하루 지난 인쇄용 파일은 지운다
    for (const f of fs.readdirSync(dir)) { try { const p = path.join(dir, f); if (Date.now() - fs.statSync(p).mtimeMs > 86400000) fs.rmSync(p, { force: true }); } catch { /* 사용 중 */ } }
    const files = [], empty = [];
    for (const date of days) {
      const data = await functions.run('purchaseLedgerExport', { mode: 'date', date, colorInk, showUnitPrice }, { store, templates });
      if (data?.empty || !data?.base64) { empty.push(date); continue; }
      const target = path.join(dir, `매입내역_${date}_${Date.now()}.xlsx`);
      fs.writeFileSync(target, Buffer.from(data.base64, 'base64'));
      await printFile(target);
      files.push({ date, count: data.count || 0 });
    }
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
  protocol.handle('tmfile', (req) => {
    const name = decodeURIComponent(new URL(req.url).pathname.replace(/^\/+/, ''));
    if (!/^[A-Za-z0-9._-]+$/.test(name)) return new Response('bad', { status: 400 });
    return net.fetch(pathToFileURL(path.join(filesDir, name)).toString());
  });
  registerIpc();
  // 매입 받기 함: PhotoDrop 같은 다른 프로그램이 놓고 간 매입 요청을 받아 넣는다(덮어쓰기·중복 없음)
  createInbox({
    store,
    dir: path.join(app.getPath('userData'), 'inbox'),
    onChanged: () => {
      for (const w of BrowserWindow.getAllWindows()) {
        if (w.isDestroyed()) continue;
        w.webContents.send('db:changed', { entity: 'PurchaseItem', method: 'create' });
        w.webContents.send('db:changed', { entity: 'Vendor', method: 'create' });
        w.webContents.send('db:changed', { entity: 'PartNickname', method: 'update' });
      }
    },
    log: (what, e) => console.error(what, e),
  }).start();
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
app.on('will-quit', () => widgetHost?.dispose());
// 트레이에 남기기가 켜져 있으면 창을 다 닫아도 끝내지 않는다(트레이 → 끝내기로 끝낸다)
app.on('window-all-closed', () => { if (!widgetHost?.keepInTray) app.quit(); });
