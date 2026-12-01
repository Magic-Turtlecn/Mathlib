/**
 * Mathlib 桌面壳（Electron）
 *
 *   - 启动时用 Electron 自带的 Node（ELECTRON_RUN_AS_NODE）运行 resources/server/launcher.js，
 *     服务只监听 127.0.0.1，端口被占用时自动顺延
 *   - 数据目录为系统的应用数据目录（userData/data），卸载或升级不会删除
 *   - 外部链接用系统浏览器打开；退出时结束服务进程
 *   - 集成 electron-updater 自动更新机制，支持 GitHub Releases 更新检测与覆盖安装
 */
const { app, BrowserWindow, Menu, Notification, clipboard, dialog, ipcMain, shell } = require('electron');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const {
    isCrossVersionUpgrade,
    resolveUpdaterDownloadDir,
    formatReleaseNotes,
} = require('./updater-utils');

let autoUpdater = null;
try {
    ({ autoUpdater } = require('electron-updater'));
} catch (e) {
    console.error('[desktop] electron-updater 未能加载:', e);
}

const PREFERRED_PORT = 39300;
const HOST = '127.0.0.1';

const serverRoot = app.isPackaged
    ? path.join(process.resourcesPath, 'server')
    : path.join(__dirname, 'server');

let win = null;
let updateWin = null;
let server = null;
let baseUrl = '';
let serverReady = false;
let startupHistoryCleared = false;
let quitting = false;
let isManualCheck = false;
let installCountdownTimer = null;
let updaterIpcRegistered = false;
let updaterState = {
    phase: 'idle',
    currentVersion: '',
    targetVersion: '',
    crossVersion: false,
    percent: 0,
    transferredMB: '0.0',
    totalMB: '0.0',
    speedMBps: '0.0',
    downloadDir: '',
    downloadedFile: '',
    countdown: 0,
    message: '',
};

function findFreePort(port, attempts = 50) {
    return new Promise((resolve, reject) => {
        const probe = net.createServer();
        probe.unref();
        probe.once('error', () => {
            if (attempts <= 1) reject(new Error('没有可用端口'));
            else resolve(findFreePort(port + 1, attempts - 1));
        });
        probe.listen(port, HOST, () => probe.close(() => resolve(port)));
    });
}

async function waitForHealthy(url, timeoutMs) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        if (!server || server.exitCode !== null) throw new Error('服务进程已退出');
        try {
            const res = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(1000) });
            if (res.ok) return;
        } catch {
            // 服务尚未监听
        }
        await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error('等待服务启动超时');
}

async function startServer() {
    const dataDir = path.join(app.getPath('userData'), 'data');
    const logDir = path.join(dataDir, 'logs');
    fs.mkdirSync(logDir, { recursive: true });
    const logFile = path.join(logDir, 'server.log');
    const log = fs.createWriteStream(logFile, { flags: 'a' });
    log.write(`\n===== ${new Date().toISOString()} v${app.getVersion()} =====\n`);

    const port = await findFreePort(PREFERRED_PORT);
    baseUrl = `http://${HOST}:${port}`;
    server = spawn(nodeExecutable(), [
        path.join(serverRoot, 'launcher.js'),
        '--port', String(port),
        '--host', HOST,
        '--data-dir', dataDir,
    ], {
        cwd: serverRoot,
        env: {
            ...process.env,
            ELECTRON_RUN_AS_NODE: '1',
            NEXTAUTH_URL: baseUrl,
            SINGLE_USER_MODE: 'true',
            NEXT_PUBLIC_SINGLE_USER: 'true',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
    });
    server.stdout.pipe(log);
    server.stderr.pipe(log);
    server.on('exit', (code) => {
        log.write(`[desktop] 服务进程退出，退出码 ${code}\n`);
        if (!quitting) {
            dialog.showErrorBox('Mathlib 服务已停止', `服务进程意外退出（退出码 ${code}）。\n日志：${logFile}`);
            app.quit();
        }
    });

    try {
        await waitForHealthy(baseUrl, 180_000);
    } catch (error) {
        throw new Error(`${error.message}\n日志：${logFile}`);
    }
}

/** macOS 上用主程序跑 Node 会在程序坞多出一个图标，改用不显示图标的 Helper 程序 */
function nodeExecutable() {
    if (process.platform !== 'darwin' || !app.isPackaged) return process.execPath;
    const name = `${path.basename(process.execPath)} Helper`;
    const helper = path.join(path.dirname(process.execPath), '..', 'Frameworks', `${name}.app`, 'Contents', 'MacOS', name);
    return fs.existsSync(helper) ? helper : process.execPath;
}

function stopServer() {
    if (server && server.exitCode === null) server.kill();
}

/** 停止服务并等待进程完全退出，避免安装器覆盖 resources/server 时文件被占用 */
function stopServerAndWait(timeoutMs = 4000) {
    return new Promise((resolve) => {
        if (!server || server.exitCode !== null) {
            resolve();
            return;
        }
        const proc = server;
        let done = false;
        const finish = () => {
            if (done) return;
            done = true;
            clearTimeout(hardTimer);
            clearTimeout(killTimer);
            resolve();
        };
        proc.once('exit', finish);
        try {
            proc.kill();
        } catch {
            finish();
            return;
        }
        // Windows 上子进程若未能及时响应 SIGTERM，补发强制结束进程树
        const killTimer = setTimeout(() => {
            if (proc.exitCode === null && proc.pid) {
                if (process.platform === 'win32') {
                    spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
                } else {
                    try { proc.kill('SIGKILL'); } catch { /* 忽略 */ }
                }
            }
        }, Math.min(2500, timeoutMs));
        const hardTimer = setTimeout(finish, timeoutMs);
    });
}

const LOADING_HTML = `<!doctype html><meta charset="utf-8"><title>Mathlib</title>
<style>
  body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;
  font-family:system-ui,-apple-system,"Microsoft YaHei UI",sans-serif;color:#555;background:#fafafa}
  .wrap{display:flex;align-items:center;gap:12px;font-size:15px}
  .spin{width:16px;height:16px;border:2px solid #d4d4d8;border-top-color:#6366f1;
  border-radius:50%;animation:s .8s linear infinite}
  @keyframes s{to{transform:rotate(360deg)}}
  @media(prefers-color-scheme:dark){body{background:#1f1f1f;color:#ccc}.spin{border-color:#3f3f46;border-top-color:#818cf8}}
</style>
<div class="wrap"><div class="spin"></div><span>Mathlib 正在启动，请稍候…</span></div>`;

function clearWindowHistory(targetWin) {
    if (!targetWin || targetWin.isDestroyed()) return;
    const wc = targetWin.webContents;
    if (wc.navigationHistory && typeof wc.navigationHistory.clear === 'function') {
        wc.navigationHistory.clear();
    } else if (typeof wc.clearHistory === 'function') {
        wc.clearHistory();
    }
}

function loadMainApp() {
    if (!win || !baseUrl) return;
    serverReady = true;
    win.loadURL(baseUrl);
}

function createWindow() {
    startupHistoryCleared = false;
    win = new BrowserWindow({
        width: 1280,
        height: 860,
        minWidth: 360,
        minHeight: 560,
        title: 'Mathlib',
        icon: path.join(__dirname, 'icon.png'),
        autoHideMenuBar: true,
        show: false,
        webPreferences: {
            contextIsolation: true,
            sandbox: true,
            // 避免等待期间窗口被遮挡时 Chromium 节流渲染导致界面迟滞
            backgroundThrottling: false,
        },
    });
    win.once('ready-to-show', () => win.show());
    win.on('closed', () => { win = null; });
    // 站内链接留在窗口内，其他链接交给系统浏览器
    win.webContents.setWindowOpenHandler(({ url }) => {
        if (baseUrl && url.startsWith(baseUrl)) return { action: 'allow' };
        shell.openExternal(url);
        return { action: 'deny' };
    });
    win.webContents.on('will-navigate', (event, url) => {
        if (!serverReady && url.startsWith('data:')) return;
        if (baseUrl && url.startsWith(baseUrl)) return;
        event.preventDefault();
        if (!url.startsWith('data:')) shell.openExternal(url);
    });
    win.webContents.on('did-finish-load', () => {
        if (!win || win.isDestroyed()) return;
        const currentUrl = win.webContents.getURL();
        if (serverReady && baseUrl && currentUrl.startsWith('data:')) {
            loadMainApp();
            return;
        }
        if (!startupHistoryCleared && baseUrl && currentUrl.startsWith(baseUrl)) {
            startupHistoryCleared = true;
            // 仅在首次进入主界面时清空启动占位页历史，保留之后页内前进/后退
            clearWindowHistory(win);
            if (!win.isMinimized() && win.isVisible()) {
                win.focus();
            }
        }
    });
    if (serverReady && baseUrl) loadMainApp();
    else win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(LOADING_HTML)}`);
}

function buildAppMenu() {
    const isMac = process.platform === 'darwin';
    const template = [
        ...(isMac ? [{ role: 'appMenu' }] : []),
        { role: 'fileMenu' },
        { role: 'editMenu' },
        { role: 'viewMenu' },
        { role: 'windowMenu' },
        {
            role: 'help',
            submenu: [
                {
                    label: '检查更新...',
                    click: () => {
                        checkForUpdates(true);
                    },
                },
                { type: 'separator' },
                {
                    label: '访问项目主页',
                    click: () => {
                        shell.openExternal('https://github.com/Magic-Turtlecn/Mathlib');
                    },
                },
                {
                    label: '版本发布说明',
                    click: () => {
                        shell.openExternal('https://github.com/Magic-Turtlecn/Mathlib/releases');
                    },
                },
            ],
        },
    ];
    return Menu.buildFromTemplate(template);
}

const UPDATER_HTML = `<!doctype html><meta charset="utf-8"><title>Mathlib 更新</title>
<style>
  :root{--bg:#ffffff;--fg:#18181b;--muted:#71717a;--card:#f4f4f5;--border:#e4e4e7;--primary:#4f46e5;--primary-fg:#ffffff;--success:#059669}
  @media(prefers-color-scheme:dark){:root{--bg:#18181b;--fg:#fafafa;--muted:#a1a1aa;--card:#27272a;--border:#3f3f46;--primary:#6366f1;--success:#10b981}}
  *{box-sizing:border-box}
  body{margin:0;padding:18px 20px;font-family:system-ui,-apple-system,"Microsoft YaHei UI",sans-serif;background:var(--bg);color:var(--fg);font-size:13px;line-height:1.5;user-select:none}
  .header{display:flex;align-items:center;justify-content:space-between;margin-bottom:10px}
  .title{font-size:15px;font-weight:700}
  .badge{font-size:11px;padding:2px 8px;border-radius:999px;background:var(--card);border:1px solid var(--border);color:var(--muted)}
  .bar-wrap{height:8px;border-radius:999px;background:var(--card);overflow:hidden;border:1px solid var(--border);margin:10px 0 6px}
  .bar{height:100%;width:0%;background:linear-gradient(90deg,var(--primary),var(--success));transition:width .2s ease}
  .meta{display:flex;justify-content:space-between;font-size:12px;color:var(--muted);margin-bottom:10px}
  .path-box{background:var(--card);border:1px solid var(--border);border-radius:8px;padding:8px 10px;margin:8px 0 12px}
  .path-label{font-size:11px;color:var(--muted);margin-bottom:3px}
  .path-val{font-family:Consolas,ui-monospace,monospace;font-size:11.5px;word-break:break-all;user-select:text;color:var(--fg)}
  .countdown{font-size:12.5px;font-weight:600;color:var(--primary);margin-bottom:12px;min-height:18px}
  .actions{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}
  button{border:1px solid var(--border);background:var(--card);color:var(--fg);border-radius:8px;padding:7px 12px;font-size:12px;font-weight:600;cursor:pointer}
  button:hover{filter:brightness(.95)}
  button.primary{background:var(--primary);color:var(--primary-fg);border-color:transparent}
  button:disabled{opacity:.5;cursor:not-allowed}
</style>
<div class="header">
  <div class="title" id="title">正在准备更新…</div>
  <div class="badge" id="ver-badge"></div>
</div>
<div class="bar-wrap"><div class="bar" id="bar"></div></div>
<div class="meta"><span id="progress-text">0%</span><span id="speed-text"></span></div>
<div class="path-box">
  <div class="path-label" id="path-label">更新包下载位置</div>
  <div class="path-val" id="path-val">—</div>
</div>
<div class="countdown" id="countdown"></div>
<div class="actions">
  <button id="btn-copy" type="button">复制路径</button>
  <button id="btn-folder" type="button">打开文件夹</button>
  <button id="btn-defer" type="button">退出时安装</button>
  <button id="btn-install" class="primary" type="button" disabled>立即安装</button>
</div>
<script>
  const api = window.mathlibUpdater;
  const el = (id) => document.getElementById(id);
  function render(s) {
    if (!s) return;
    const crossText = s.crossVersion ? '（跨版本升级）' : '';
    el('ver-badge').textContent = s.targetVersion ? 'v' + s.currentVersion + ' → v' + s.targetVersion : '';
    if (s.phase === 'downloading') {
      el('title').textContent = '正在下载更新包' + crossText;
      el('bar').style.width = Math.min(100, Math.max(0, s.percent || 0)) + '%';
      el('progress-text').textContent = (s.percent || 0).toFixed(1) + '% (' + s.transferredMB + ' / ' + s.totalMB + ' MB)';
      el('speed-text').textContent = s.speedMBps + ' MB/s';
      el('path-label').textContent = '更新包下载目录';
      el('path-val').textContent = s.downloadDir || '—';
      el('countdown').textContent = '下载完成后将自动安装并重启应用…';
      el('btn-install').disabled = true;
      el('btn-defer').disabled = true;
    } else if (s.phase === 'downloaded') {
      el('title').textContent = '更新包已下载完毕' + crossText;
      el('bar').style.width = '100%';
      el('progress-text').textContent = '100% 下载完成';
      el('speed-text').textContent = '';
      el('path-label').textContent = '更新包保存位置';
      el('path-val').textContent = s.downloadedFile || s.downloadDir || '—';
      el('countdown').textContent = s.countdown > 0 ? '将在 ' + s.countdown + ' 秒后自动退出并安装更新…' : '正在准备安装…';
      el('btn-install').disabled = false;
      el('btn-defer').disabled = false;
    } else if (s.phase === 'installing') {
      el('title').textContent = '正在启动安装程序…';
      el('bar').style.width = '100%';
      el('path-label').textContent = '更新包保存位置';
      el('path-val').textContent = s.downloadedFile || s.downloadDir || '—';
      el('countdown').textContent = s.message || '正在关闭本地服务并覆盖安装，请稍候…';
      el('btn-install').disabled = true;
      el('btn-defer').disabled = true;
    }
  }
  el('btn-install').addEventListener('click', () => api && api.installNow());
  el('btn-defer').addEventListener('click', () => api && api.deferInstall());
  el('btn-folder').addEventListener('click', () => api && api.openDownloadFolder());
  el('btn-copy').addEventListener('click', async () => {
    if (!api) return;
    await api.copyDownloadPath();
    const old = el('btn-copy').textContent;
    el('btn-copy').textContent = '已复制';
    setTimeout(() => { el('btn-copy').textContent = old; }, 1200);
  });
  if (api) {
    api.getState().then(render);
    api.onState(render);
  }
</script>`;

function getUpdaterCacheDir() {
    if (autoUpdater && autoUpdater.downloadedUpdateHelper && autoUpdater.downloadedUpdateHelper.cacheDir) {
        return autoUpdater.downloadedUpdateHelper.cacheDir;
    }
    return resolveUpdaterDownloadDir({
        appName: app.getName() || 'mathlib-desktop',
        tempDir: app.getPath('temp'),
    });
}

function appendUpdaterLog(message) {
    try {
        const logDir = path.join(app.getPath('userData'), 'data', 'logs');
        fs.mkdirSync(logDir, { recursive: true });
        fs.appendFileSync(path.join(logDir, 'updater.log'), `[${new Date().toISOString()}] ${message}\n`);
    } catch {
        // 写日志失败不影响更新流程
    }
}

function pushUpdaterState(patch) {
    updaterState = { ...updaterState, ...patch };
    if (updateWin && !updateWin.isDestroyed()) {
        updateWin.webContents.send('updater:state', updaterState);
    }
}

function clearInstallCountdown() {
    if (installCountdownTimer) {
        clearInterval(installCountdownTimer);
        installCountdownTimer = null;
    }
}

function showUpdaterWindow() {
    if (updateWin && !updateWin.isDestroyed()) {
        if (updateWin.isMinimized()) updateWin.restore();
        updateWin.show();
        updateWin.focus();
        updateWin.webContents.send('updater:state', updaterState);
        return updateWin;
    }
    updateWin = new BrowserWindow({
        width: 520,
        height: 295,
        resizable: false,
        minimizable: true,
        maximizable: false,
        parent: win && !win.isDestroyed() ? win : undefined,
        title: 'Mathlib 软件更新',
        icon: path.join(__dirname, 'icon.png'),
        autoHideMenuBar: true,
        show: false,
        webPreferences: {
            preload: path.join(__dirname, 'updater-preload.js'),
            contextIsolation: true,
            sandbox: true,
        },
    });
    updateWin.once('ready-to-show', () => {
        if (updateWin && !updateWin.isDestroyed()) {
            updateWin.show();
            updateWin.webContents.send('updater:state', updaterState);
        }
    });
    updateWin.on('closed', () => {
        updateWin = null;
    });
    updateWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(UPDATER_HTML)}`);
    return updateWin;
}

async function installDownloadedUpdate() {
    if (updaterState.phase === 'installing') return;
    clearInstallCountdown();
    pushUpdaterState({
        phase: 'installing',
        countdown: 0,
        message: '正在关闭本地服务并启动静默安装，完成后将自动重启…',
    });
    appendUpdaterLog(`开始自动安装更新 v${updaterState.targetVersion}，安装包：${updaterState.downloadedFile || updaterState.downloadDir}`);
    quitting = true;
    await stopServerAndWait(4000);
    setTimeout(() => {
        // isSilent=true 静默覆盖安装（适配 oneClick:false 的跨版本更新），isForceRunAfter=true 安装后自动拉起新版
        autoUpdater.quitAndInstall(true, true);
    }, 300);
}

function registerUpdaterIpc() {
    if (updaterIpcRegistered) return;
    updaterIpcRegistered = true;
    ipcMain.handle('updater:get-state', () => updaterState);
    ipcMain.on('updater:install-now', () => {
        void installDownloadedUpdate();
    });
    ipcMain.on('updater:defer', () => {
        clearInstallCountdown();
        if (updateWin && !updateWin.isDestroyed()) updateWin.close();
        appendUpdaterLog(`用户选择稍后退出时自动安装 v${updaterState.targetVersion}，位置：${updaterState.downloadedFile}`);
        if (win && !win.isDestroyed()) {
            dialog.showMessageBox(win, {
                type: 'info',
                title: '已推迟自动安装',
                message: '将在您关闭 Mathlib 时自动完成更新安装。',
                detail: `更新包已保存在：\n${updaterState.downloadedFile || updaterState.downloadDir}`,
                buttons: ['确定'],
            });
        }
    });
    ipcMain.on('updater:open-folder', () => {
        const target = updaterState.downloadedFile;
        if (target && fs.existsSync(target)) {
            shell.showItemInFolder(target);
        } else if (updaterState.downloadDir && fs.existsSync(updaterState.downloadDir)) {
            shell.openPath(updaterState.downloadDir);
        }
    });
    ipcMain.handle('updater:copy-path', () => {
        const text = updaterState.downloadedFile || updaterState.downloadDir || '';
        if (text) clipboard.writeText(text);
        return text;
    });
}

function setupAutoUpdater() {
    if (!autoUpdater) return;
    registerUpdaterIpc();

    const isPortable = Boolean(process.env.PORTABLE_EXECUTABLE_DIR);

    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.allowPrerelease = true;
    autoUpdater.allowDowngrade = false;
    // 禁用差分块下载：跨版本升级时跳过中间版本 blockmap 校验，直接下载完整安装包以保证成功率
    autoUpdater.disableDifferentialDownload = true;

    autoUpdater.on('checking-for-update', () => {
        console.log('[updater] 正在检查新版本...');
        if (updaterState.phase !== 'downloading' && updaterState.phase !== 'downloaded') {
            pushUpdaterState({ phase: 'checking' });
        }
    });

    autoUpdater.on('update-available', (info) => {
        console.log('[updater] 发现新版本:', info.version);
        const currentVersion = app.getVersion();
        const crossVersion = isCrossVersionUpgrade(currentVersion, info.version);
        const downloadDir = getUpdaterCacheDir();

        if (isPortable) {
            pushUpdaterState({ phase: 'idle' });
            dialog.showMessageBox(win, {
                type: 'info',
                title: '发现新版本',
                message: `检测到 Mathlib 新版本 v${info.version}（当前版本 v${currentVersion}）${crossVersion ? ' [跨版本]' : ''}！`,
                detail: '便携版（免安装版）不支持自动静默覆盖升级。请前往 GitHub Releases 下载最新便携版文件替换使用（数据目录位于用户数据目录，不会丢失）。',
                buttons: ['前往下载', '稍后再说'],
                defaultId: 0,
                cancelId: 1,
            }).then(({ response }) => {
                if (response === 0) {
                    shell.openExternal('https://github.com/Magic-Turtlecn/Mathlib/releases');
                }
            });
            return;
        }

        const releaseNotes = formatReleaseNotes(info.releaseNotes);
        const detailLines = [
            crossVersion ? `支持跨版本直接升级：v${currentVersion} → v${info.version}` : null,
            `更新包下载位置：${downloadDir}`,
            '下载完成后将显示具体文件路径并自动安装重启。',
            releaseNotes ? `\n更新说明：\n${releaseNotes.slice(0, 500)}` : null,
        ].filter(Boolean);

        pushUpdaterState({
            phase: 'available',
            currentVersion,
            targetVersion: info.version,
            crossVersion,
            downloadDir,
            downloadedFile: '',
            percent: 0,
        });

        dialog.showMessageBox(win, {
            type: 'info',
            title: '发现新版本',
            message: `检测到 Mathlib 新版本 v${info.version}（当前版本为 v${currentVersion}）。`,
            detail: detailLines.join('\n'),
            buttons: ['立即下载并自动安装', '稍后提醒'],
            defaultId: 0,
            cancelId: 1,
        }).then(({ response }) => {
            if (response === 0) {
                pushUpdaterState({
                    phase: 'downloading',
                    currentVersion,
                    targetVersion: info.version,
                    crossVersion,
                    downloadDir,
                    percent: 0,
                    transferredMB: '0.0',
                    totalMB: '0.0',
                    speedMBps: '0.0',
                });
                showUpdaterWindow();
                if (win && !win.isDestroyed()) win.setProgressBar(0);
                appendUpdaterLog(`开始下载更新 v${currentVersion} -> v${info.version}，目标目录：${downloadDir}`);
                autoUpdater.downloadUpdate().catch((err) => {
                    if (win && !win.isDestroyed()) win.setProgressBar(-1);
                    pushUpdaterState({ phase: 'idle' });
                    if (updateWin && !updateWin.isDestroyed()) updateWin.close();
                    appendUpdaterLog(`下载更新失败：${err.message || err}`);
                    dialog.showErrorBox('下载更新失败', `下载过程出现错误：\n${err.message || err}`);
                });
            } else {
                pushUpdaterState({ phase: 'idle' });
            }
        });
    });

    autoUpdater.on('download-progress', (progress) => {
        const percent = Number(progress?.percent || 0);
        const transferredMB = ((progress?.transferred || 0) / 1048576).toFixed(1);
        const totalMB = ((progress?.total || 0) / 1048576).toFixed(1);
        const speedMBps = ((progress?.bytesPerSecond || 0) / 1048576).toFixed(2);
        if (win && !win.isDestroyed()) {
            win.setProgressBar(Math.min(1, Math.max(0, percent / 100)));
        }
        pushUpdaterState({
            phase: 'downloading',
            percent,
            transferredMB,
            totalMB,
            speedMBps,
        });
    });

    autoUpdater.on('update-not-available', (info) => {
        console.log('[updater] 当前已是最新版本:', info?.version);
        pushUpdaterState({ phase: 'idle' });
        if (isManualCheck) {
            dialog.showMessageBox(win, {
                type: 'info',
                title: '检查更新',
                message: '当前已是最新版本',
                detail: `Mathlib v${app.getVersion()} 目前没有任何可用更新。`,
                buttons: ['确定'],
            });
        }
    });

    autoUpdater.on('error', (err) => {
        console.error('[updater] 更新检查或下载异常:', err);
        if (win && !win.isDestroyed()) win.setProgressBar(-1);
        clearInstallCountdown();
        pushUpdaterState({ phase: 'idle' });
        if (updateWin && !updateWin.isDestroyed()) updateWin.close();
        appendUpdaterLog(`更新异常：${err.message || err}`);
        if (isManualCheck) {
            dialog.showMessageBox(win, {
                type: 'warning',
                title: '检查更新失败',
                message: '无法获取或下载更新',
                detail: `更新过程中出错，请检查网络连接或稍后重试。\n错误信息：${err.message || err}`,
                buttons: ['确定'],
            });
        }
    });

    autoUpdater.on('update-downloaded', (info) => {
        if (win && !win.isDestroyed()) win.setProgressBar(-1);
        const downloadDir = getUpdaterCacheDir();
        const downloadedFile = info?.downloadedFile || path.join(downloadDir, `Mathlib-Win-Setup-${info.version}-x64.exe`);
        const currentVersion = app.getVersion();
        const crossVersion = isCrossVersionUpgrade(currentVersion, info.version);

        console.log('[updater] 更新包已下载完成:', downloadedFile);
        appendUpdaterLog(`更新包下载完成 v${info.version}，保存路径：${downloadedFile}`);

        if (Notification.isSupported()) {
            new Notification({
                title: `Mathlib v${info.version} 更新包已下载`,
                body: `保存位置：${downloadedFile}\n即将自动安装并重启`,
            }).show();
        }

        clearInstallCountdown();
        let remaining = 5;
        pushUpdaterState({
            phase: 'downloaded',
            currentVersion,
            targetVersion: info.version,
            crossVersion,
            percent: 100,
            downloadDir: path.dirname(downloadedFile),
            downloadedFile,
            countdown: remaining,
        });
        showUpdaterWindow();

        installCountdownTimer = setInterval(() => {
            remaining -= 1;
            if (remaining <= 0) {
                void installDownloadedUpdate();
            } else {
                pushUpdaterState({ countdown: remaining });
            }
        }, 1000);
    });
}

function checkForUpdates(manual = false) {
    if (!app.isPackaged) {
        if (manual) {
            dialog.showMessageBox(win, {
                type: 'info',
                title: '检查更新',
                message: `当前处于开发/未打包环境，当前版本：v${app.getVersion()}`,
                buttons: ['确定'],
            });
        }
        return;
    }
    if (!autoUpdater) {
        if (manual) {
            dialog.showMessageBox(win, {
                type: 'warning',
                title: '检查更新',
                message: '自动更新模块未加载，无法检查更新。',
                buttons: ['确定'],
            });
        }
        return;
    }
    if (updaterState.phase === 'downloading' || updaterState.phase === 'downloaded' || updaterState.phase === 'installing') {
        if (manual) showUpdaterWindow();
        return;
    }
    if (updaterState.phase === 'checking') {
        isManualCheck = isManualCheck || manual;
        return;
    }
    isManualCheck = manual;
    autoUpdater.checkForUpdates().catch((err) => {
        console.error('[updater] checkForUpdates 异常:', err);
    });
}

async function boot() {
    Menu.setApplicationMenu(buildAppMenu());
    createWindow();
    try {
        await startServer();
    } catch (error) {
        dialog.showErrorBox('Mathlib 启动失败', String(error.message || error));
        quitting = true;
        stopServer();
        app.quit();
        return;
    }
    loadMainApp();

    setupAutoUpdater();
    setTimeout(() => {
        checkForUpdates(false);
    }, 5000);
}

if (!app.requestSingleInstanceLock()) {
    app.quit();
} else {
    app.on('second-instance', () => {
        if (!win) createWindow();
        else {
            if (win.isMinimized()) win.restore();
            win.focus();
        }
    });
    app.whenReady().then(boot);
    app.on('activate', () => {
        if (!win && baseUrl) createWindow();
    });
    app.on('window-all-closed', () => {
        if (process.platform !== 'darwin') app.quit();
    });
    app.on('before-quit', () => {
        quitting = true;
        clearInstallCountdown();
        stopServer();
    });
}
