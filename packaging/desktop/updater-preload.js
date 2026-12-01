const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mathlibUpdater', {
    getState: () => ipcRenderer.invoke('updater:get-state'),
    onState: (handler) => {
        const listener = (_event, state) => handler(state);
        ipcRenderer.on('updater:state', listener);
        return () => ipcRenderer.removeListener('updater:state', listener);
    },
    startDownload: () => ipcRenderer.send('updater:start-download'),
    dismissUpdate: () => ipcRenderer.send('updater:dismiss'),
    openReleasePage: () => ipcRenderer.send('updater:open-releases'),
    hideWindow: () => ipcRenderer.send('updater:hide'),
    installNow: () => ipcRenderer.send('updater:install-now'),
    deferInstall: () => ipcRenderer.send('updater:defer'),
    openDownloadFolder: () => ipcRenderer.send('updater:open-folder'),
    copyDownloadPath: () => ipcRenderer.invoke('updater:copy-path'),
});
