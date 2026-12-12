const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mathlibDesktop', {
    isDesktop: true,
    checkForUpdates: () => ipcRenderer.invoke('desktop:check-updates'),
});
