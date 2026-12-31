const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('tarazDesktop', {
  isDesktop: true,
  platform: process.platform,
  updateApp: () => ipcRenderer.invoke('app:update'),
  getVersion: () => ipcRenderer.invoke('app:version'),
  onUpdateStatus: (cb) => { ipcRenderer.on('update:status', (_e, s) => cb(s)) },
})
