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
  onImportProgress: (cb) => { const h = (_e, text) => cb(text); ipcRenderer.on('import:progress', h); return () => ipcRenderer.removeListener('import:progress', h); },
});
