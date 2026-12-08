// 화면(React)과 프로그램 본체 사이의 통로. 화면에는 이 함수들만 열어 준다.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tmLocal', {
  db: (method, entity, ...args) => ipcRenderer.invoke('db', method, entity, ...args),
  dbNames: () => ipcRenderer.invoke('db:names'),
  dbCount: () => ipcRenderer.invoke('db:count'),
  fn: (name, body) => ipcRenderer.invoke('fn', name, body),
  upload: (file) => ipcRenderer.invoke('upload', file),
  importData: (opts) => ipcRenderer.invoke('import', opts),
  backup: (opts) => ipcRenderer.invoke('backup', opts),
  saveFile: (file) => ipcRenderer.invoke('saveFile', file),
  info: () => ipcRenderer.invoke('info'),
  openFolder: (which) => ipcRenderer.invoke('openFolder', which),
  templates: {
    info: () => ipcRenderer.invoke('templates:info'),
    set: (key) => ipcRenderer.invoke('templates:set', key),
    remove: (key) => ipcRenderer.invoke('templates:remove', key),
  },
  update: {
    state: () => ipcRenderer.invoke('update:state'),
    check: () => ipcRenderer.invoke('update:check'),
    install: () => ipcRenderer.invoke('update:install'),
    onStatus: (cb) => { const h = (_e, s) => cb(s); ipcRenderer.on('update:status', h); return () => ipcRenderer.removeListener('update:status', h); },
  },
  widget: {
    state: () => ipcRenderer.invoke('widget:state'),
    show: () => ipcRenderer.invoke('widget:show'),
    hide: () => ipcRenderer.invoke('widget:hide'),
    pin: (on) => ipcRenderer.invoke('widget:pin', on),
    update: (patch) => ipcRenderer.invoke('widget:update', patch),
    onState: (cb) => { const h = (_e, st) => cb(st); ipcRenderer.on('widget:state', h); return () => ipcRenderer.removeListener('widget:state', h); },
    onShown: (cb) => { const h = () => cb(); ipcRenderer.on('widget:shown', h); return () => ipcRenderer.removeListener('widget:shown', h); },
  },
  showMain: (route) => ipcRenderer.invoke('main:show', route),
  onNavigate: (cb) => { const h = (_e, route) => cb(route); ipcRenderer.on('navigate', h); return () => ipcRenderer.removeListener('navigate', h); },
  onDbChanged: (cb) => { const h = (_e, info) => cb(info); ipcRenderer.on('db:changed', h); return () => ipcRenderer.removeListener('db:changed', h); },
  saveLedgerDays: (opts) => ipcRenderer.invoke('ledger:saveDays', opts),
  openSaved: (p, opts) => ipcRenderer.invoke('openSaved', p, opts),
  printLedgerDays: (opts) => ipcRenderer.invoke('ledger:printDays', opts),
  printSaved: (p) => ipcRenderer.invoke('printSaved', p),
  defaultPrinter: () => ipcRenderer.invoke('printer:default'),
  onImportProgress: (cb) => { const h = (_e, text) => cb(text); ipcRenderer.on('import:progress', h); return () => ipcRenderer.removeListener('import:progress', h); },
});
