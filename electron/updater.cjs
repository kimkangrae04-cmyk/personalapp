// 프로그램 업데이트: GitHub Releases 에 올라온 새 버전을 찾아 내려받고, 다시 시작할 때 설치한다.
// 데이터(%APPDATA%\거래 관리자)는 건드리지 않는다. 설치 전에 자동 백업을 한 번 한다.
const { app, ipcMain, BrowserWindow } = require('electron');

function setupUpdater({ beforeInstall }) {
  let state = { status: app.isPackaged ? 'idle' : 'dev', version: app.getVersion() };
  const send = (patch) => {
    state = { ...state, ...patch };
    // 본 창과 빠른 매입 위젯 모두에 같은 상태를 알린다
    for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('update:status', state);
  };

  ipcMain.handle('update:state', () => state);

  if (!app.isPackaged) {
    // 개발 중에는 업데이트를 찾지 않는다
    ipcMain.handle('update:check', () => state);
    ipcMain.handle('update:install', () => false);
    return;
  }

  const { autoUpdater } = require('electron-updater');
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = null;

  autoUpdater.on('checking-for-update', () => send({ status: 'checking', error: null }));
  autoUpdater.on('update-not-available', () => send({ status: 'latest', checkedAt: new Date().toISOString() }));
  autoUpdater.on('update-available', (info) => send({ status: 'downloading', next: info.version, percent: 0 }));
  autoUpdater.on('download-progress', (p) => send({ status: 'downloading', percent: Math.round(p.percent || 0) }));
  autoUpdater.on('update-downloaded', (info) => send({ status: 'ready', next: info.version, notes: typeof info.releaseNotes === 'string' ? info.releaseNotes : '' }));
  autoUpdater.on('error', (err) => send({ status: 'error', error: friendly(err) }));

  const check = async () => {
    if (state.status === 'downloading' || state.status === 'ready') return state;
    try { await autoUpdater.checkForUpdates(); } catch (err) { send({ status: 'error', error: friendly(err) }); }
    return state;
  };

  ipcMain.handle('update:check', check);
  ipcMain.handle('update:install', () => {
    if (state.status !== 'ready') return false;
    try { beforeInstall(); } catch { /* 백업 실패해도 설치는 진행 */ }
    setImmediate(() => autoUpdater.quitAndInstall(true, true));
    return true;
  });

  // 켜고 조금 뒤, 그리고 4시간마다 확인
  setTimeout(check, 8000);
  setInterval(check, 4 * 60 * 60 * 1000);
}

function friendly(err) {
  const msg = String(err?.message || err || '');
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|net::ERR|EAI_AGAIN/.test(msg)) return '인터넷에 연결되어 있지 않아 업데이트를 확인하지 못했습니다.';
  if (/404|latest\.yml|Cannot find/.test(msg)) return '올라온 새 버전 정보를 찾지 못했습니다.';
  return '업데이트를 확인하지 못했습니다: ' + msg.split('\n')[0].slice(0, 160);
}

module.exports = { setupUpdater };
