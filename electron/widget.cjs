// 빠른 매입 위젯: 작은 창(항상 위 고정 가능) + 전역 단축키 + 트레이 아이콘.
// 같은 저장소(store)를 쓰므로 위젯에서 적은 노트·반영한 매입은 거래 관리자 본 창과 같은 기록이다.
const { app, BrowserWindow, Tray, Menu, globalShortcut, screen, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');

// 고를 수 있는 단축키. 다른 프로그램이 이미 쓰고 있으면 등록이 안 되므로 바꿀 수 있게 한다.
const SHORTCUTS = {
  'Control+Alt+M': 'Ctrl+Alt+M',
  'Control+Shift+Space': 'Ctrl+Shift+Space',
  'Control+Alt+Space': 'Ctrl+Alt+Space',
  'Control+Shift+Q': 'Ctrl+Shift+Q',
  'Alt+Q': 'Alt+Q',
  'F9': 'F9',
};
const DEFAULTS = { bounds: null, pinned: true, keepInTray: true, toldTray: false, restore: null, shortcut: 'Control+Alt+M' };

function createWidgetHost({ preload, loadInto, iconPath, showMain, quit }) {
  const settingsFile = path.join(app.getPath('userData'), 'widget.json');
  let settings = { ...DEFAULTS };
  try { settings = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(settingsFile, 'utf8')) }; } catch { /* 처음 */ }
  const save = () => { try { fs.writeFileSync(settingsFile, JSON.stringify(settings)); } catch { /* 저장 실패는 무시 */ } };

  let widget = null;
  let tray = null;
  let shortcutOk = false;
  let lastFired = null; // 단축키가 실제로 눌려 프로그램에 닿은 마지막 시각(문제 확인용)

  function defaultBounds() {
    const area = screen.getPrimaryDisplay().workArea;
    const width = 400, height = 640;
    return { width, height, x: area.x + area.width - width - 16, y: area.y + area.height - height - 16 };
  }

  // 저장된 위치가 지금 화면들 밖이면(모니터를 뗀 경우) 기본 위치로
  function visibleBounds(b) {
    if (!b) return defaultBounds();
    const ok = screen.getAllDisplays().some(({ workArea: a }) => b.x + 40 < a.x + a.width && b.x + b.width - 40 > a.x && b.y >= a.y - 10 && b.y + 40 < a.y + a.height);
    return ok ? b : defaultBounds();
  }

  function create() {
    widget = new BrowserWindow({
      ...visibleBounds(settings.bounds),
      minWidth: 340, minHeight: 420,
      frame: false, resizable: true, maximizable: false, fullscreenable: false,
      skipTaskbar: true, show: false,
      alwaysOnTop: settings.pinned,
      title: '빠른 매입',
      icon: iconPath,
      backgroundColor: '#F5F6F8',
      webPreferences: { preload, contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    widget.setAlwaysOnTop(settings.pinned, 'floating');
    widget.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    const remember = () => { if (widget && !widget.isDestroyed() && !widget.isMinimized()) { settings.bounds = widget.getBounds(); save(); } };
    widget.on('moved', remember);
    widget.on('resized', remember);
    widget.on('closed', () => { widget = null; });
    loadInto(widget, '/widget');
    widget.once('ready-to-show', () => { widget.show(); widget.focus(); });
  }

  function show() {
    if (!widget || widget.isDestroyed()) { create(); return; }
    if (widget.isMinimized()) widget.restore();
    // 저장된 위치가 화면 밖이면(모니터를 뗀 경우) 보이는 곳으로
    const b = widget.getBounds(), vb = visibleBounds(b);
    if (vb !== b) widget.setBounds(vb);
    widget.show();
    // 윈도우는 뒤에 있는 프로그램이 창을 앞으로 가져오는 것을 막을 때가 있다: 잠깐 맨 위로 올렸다가 원래대로
    widget.setAlwaysOnTop(true, 'screen-saver');
    widget.moveTop();
    widget.focus();
    widget.webContents.focus();
    setTimeout(() => { if (widget && !widget.isDestroyed()) widget.setAlwaysOnTop(settings.pinned, 'floating'); }, 400);
    widget.webContents.send('widget:shown');
  }

  function hide() { if (widget && !widget.isDestroyed()) widget.hide(); }

  function onShortcut() {
    lastFired = new Date().toISOString();
    toggle();
    broadcast();
  }

  function toggle() {
    if (widget && !widget.isDestroyed() && widget.isVisible() && widget.isFocused()) hide();
    else show();
  }

  function setPinned(on) {
    settings.pinned = Boolean(on); save();
    if (widget && !widget.isDestroyed()) widget.setAlwaysOnTop(settings.pinned, 'floating');
    refreshTray();
    return settings.pinned;
  }

  const openAtLogin = () => { try { return app.getLoginItemSettings({ args: ['--widget'] }).openAtLogin; } catch { return false; } };
  const setOpenAtLogin = (on) => { try { app.setLoginItemSettings({ openAtLogin: Boolean(on), args: ['--widget'] }); } catch { /* 지원하지 않는 환경 */ } refreshTray(); };

  function refreshTray() {
    if (!tray) return;
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: '빠른 매입 열기' + (shortcutOk ? `  (${SHORTCUTS[settings.shortcut]})` : ''), click: show },
      { label: '거래 관리자 열기', click: () => showMain() },
      { type: 'separator' },
      { label: '빠른 매입 창 항상 위에', type: 'checkbox', checked: settings.pinned, click: (i) => { setPinned(i.checked); broadcast(); } },
      { label: '창을 닫아도 트레이에 남기기', type: 'checkbox', checked: settings.keepInTray, click: (i) => { settings.keepInTray = i.checked; save(); broadcast(); } },
      { label: '윈도우 시작할 때 빠른 매입 켜기', type: 'checkbox', checked: openAtLogin(), click: (i) => { setOpenAtLogin(i.checked); broadcast(); } },
      { type: 'separator' },
      { label: '끝내기', click: () => quit() },
    ]));
  }

  function setup() {
    try {
      let img = nativeImage.createFromPath(iconPath);
      if (!img.isEmpty()) img = img.resize({ width: 16, height: 16 });
      tray = new Tray(img);
      tray.setToolTip('거래 관리자 · 빠른 매입');
      tray.on('click', toggle);
      tray.on('double-click', () => showMain());
    } catch (err) { console.error('tray failed', err); tray = null; }
    registerShortcut(settings.shortcut);
    refreshTray();
  }

  function registerShortcut(acc) {
    if (!SHORTCUTS[acc]) acc = DEFAULTS.shortcut;
    try { if (settings.shortcut && globalShortcut.isRegistered(settings.shortcut)) globalShortcut.unregister(settings.shortcut); } catch { /* 없음 */ }
    let ok = false;
    try { ok = globalShortcut.register(acc, onShortcut); } catch { ok = false; }
    shortcutOk = ok;
    settings.shortcut = acc; save();
    refreshTray();
    return ok;
  }

  // 화면(본 창 설정·위젯)에 지금 상태를 알린다
  function broadcast() {
    for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('widget:state', state());
  }

  function state() {
    return {
      pinned: settings.pinned, keepInTray: settings.keepInTray, openAtLogin: openAtLogin(),
      shortcut: shortcutOk ? SHORTCUTS[settings.shortcut] : '', shortcutKey: settings.shortcut, shortcutOk,
      shortcuts: Object.entries(SHORTCUTS).map(([key, label]) => ({ key, label })), lastFired,
    };
  }

  // 화면에서 바꾸는 설정. 같은 단축키를 다시 고르면 등록을 다시 시도한다.
  function update(patch = {}) {
    if (patch.shortcut !== undefined) registerShortcut(patch.shortcut);
    if (patch.pinned !== undefined) setPinned(patch.pinned);
    if (patch.keepInTray !== undefined) { settings.keepInTray = Boolean(patch.keepInTray); save(); }
    if (patch.openAtLogin !== undefined) setOpenAtLogin(patch.openAtLogin);
    refreshTray();
    broadcast();
    return state();
  }

  // 본 창을 처음 닫았을 때 한 번만: 트레이에 남아 있다고 알린다(윈도우 알림 풍선)
  function tellStillRunning() {
    if (!tray || settings.toldTray) return;
    settings.toldTray = true; save();
    try { tray.displayBalloon({ title: '거래 관리자는 트레이에서 계속 실행 중입니다', content: 'Ctrl+Alt+M으로 빠른 매입을 열 수 있습니다. 완전히 끝내려면 트레이 아이콘 → 끝내기.' }); } catch { /* 지원하지 않는 환경 */ }
  }

  // 업데이트 설치(다시 시작) 직전에 열려 있던 창을 적어 두고, 다시 켜졌을 때 그대로 연다
  function rememberForRestart({ main }) {
    settings.restore = { widget: Boolean(widget && !widget.isDestroyed() && widget.isVisible()), main: Boolean(main) };
    save();
  }
  function takeRestore() {
    const r = settings.restore;
    if (r) { settings.restore = null; save(); }
    return r;
  }

  function dispose() {
    try { globalShortcut.unregisterAll(); } catch { /* 이미 해제 */ }
    if (tray) { tray.destroy(); tray = null; }
  }

  return {
    setup, dispose, tellStillRunning, rememberForRestart, takeRestore, show, hide, toggle, setPinned,
    get window() { return widget && !widget.isDestroyed() ? widget : null; },
    get keepInTray() { return Boolean(tray) && settings.keepInTray; },
    state, update,
  };
}

module.exports = { createWidgetHost };
