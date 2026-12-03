// 거래 관리자 — 윈도우 프로그램(Electron) 본체
const { app, BrowserWindow, ipcMain, dialog, protocol, net, shell, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { Store } = require('./store.cjs');
const { importData, buildBackup, fileNameFor, FILE_SCHEME } = require('./importer.cjs');
const functions = require('./functions/index.cjs');
const { createTemplates } = require('./templates.cjs');
const { setupUpdater } = require('./updater.cjs');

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

function registerIpc() {
  // 저장소: 예전 Base44 entities API 와 같은 모양
  ipcMain.handle('db', (_e, method, entity, ...args) => {
    const allowed = ['filter', 'list', 'get', 'create', 'bulkCreate', 'update', 'delete', 'deleteMany', 'aggregate'];
    if (!allowed.includes(method)) throw new Error('지원하지 않는 기능: ' + method);
    return store[method](entity, ...args);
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

  ipcMain.handle('info', () => ({ dataDir, filesDir, backupDir, version: app.getVersion() }));
  ipcMain.handle('openFolder', (_e, which) => shell.openPath({ data: dataDir, files: filesDir, backups: backupDir }[which] || app.getPath('userData')));
}

function createWindow() {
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
  const devUrl = process.env.TM_DEV_URL;
  if (devUrl) win.loadURL(devUrl);
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

app.whenReady().then(() => {
  paths();
  store = new Store(dataDir);
  protocol.handle('tmfile', (req) => {
    const name = decodeURIComponent(new URL(req.url).pathname.replace(/^\/+/, ''));
    if (!/^[A-Za-z0-9._-]+$/.test(name)) return new Response('bad', { status: 400 });
    return net.fetch(pathToFileURL(path.join(filesDir, name)).toString());
  });
  registerIpc();
  Menu.setApplicationMenu(null);
  createWindow();
  setupUpdater({ getWindow: () => win, beforeInstall: () => autoBackup() });
});

app.on('before-quit', () => { if (store) store.flush(); autoBackup(); });
app.on('window-all-closed', () => app.quit());
