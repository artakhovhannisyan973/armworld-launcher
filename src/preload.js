const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('launcher', {
  login: (username, password, rememberMe) => ipcRenderer.invoke('launcher:login', { username, password, rememberMe }),
  restoreSession: () => ipcRenderer.invoke('launcher:restore-session'),
  logout: () => ipcRenderer.invoke('launcher:logout'),
  gameStatus: () => ipcRenderer.invoke('launcher:game-status'),
  serverStatus: () => ipcRenderer.invoke('launcher:server-status'),
  openSite: () => ipcRenderer.invoke('launcher:open-site'),
  play: () => ipcRenderer.invoke('launcher:play'),
  onForgeProgress: (callback) => ipcRenderer.on('launcher:forge-progress', (_event, data) => callback(data)),
  onPlayProgress: (callback) => ipcRenderer.on('launcher:play-progress', (_event, data) => callback(data)),
  onLauncherUpdateStatus: (callback) => ipcRenderer.on('launcher:update-status', (_event, data) => callback(data)),
  getLauncherUpdateStatus: () => ipcRenderer.invoke('launcher:update-status'),
  onGameExit: (callback) => ipcRenderer.on('launcher:game-exit', (_event, data) => callback(data))
});
