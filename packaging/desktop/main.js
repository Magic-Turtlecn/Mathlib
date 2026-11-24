/**
 * Mathlib 桌面壳（Electron）
 *
 *   - 启动时用 Electron 自带的 Node（ELECTRON_RUN_AS_NODE）运行 resources/server/launcher.js，
 *     服务只监听 127.0.0.1，端口被占用时自动顺延
 *   - 数据目录为系统的应用数据目录（userData/data），卸载或升级不会删除
 *   - 外部链接用系统浏览器打开；退出时结束服务进程
 *   - 集成 electron-updater 自动更新机制，支持 GitHub Releases 更新检测与覆盖安装
 */
const { app, BrowserWindow, Menu, shell, dialog } = require('electron');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');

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
let server = null;
let baseUrl = '';
let serverReady = false;
let startupHistoryCleared = false;
let quitting = false;
let isManualCheck = false;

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

function setupAutoUpdater() {
    if (!autoUpdater) return;

    const isPortable = Boolean(process.env.PORTABLE_EXECUTABLE_DIR);

    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.allowPrerelease = true;

    autoUpdater.on('checking-for-update', () => {
        console.log('[updater] 正在检查新版本...');
    });

    autoUpdater.on('update-available', (info) => {
        console.log('[updater] 发现新版本:', info.version);
        if (isPortable) {
            dialog.showMessageBox(win, {
                type: 'info',
                title: '发现新版本',
                message: `检测到 Mathlib 新版本 v${info.version}！`,
                detail: '便携版（免安装版）不支持自动静默覆盖升级。请前往 GitHub Releases 下载最新便携版压缩包解压使用。',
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

        const rawNotes = info.releaseNotes;
        const releaseNotes = typeof rawNotes === 'string'
            ? rawNotes
            : Array.isArray(rawNotes)
                ? rawNotes.map((n) => n.note).join('\n')
                : '';

        dialog.showMessageBox(win, {
            type: 'info',
            title: '发现新版本',
            message: `检测到 Mathlib 新版本 v${info.version}（当前版本为 v${app.getVersion()}）。`,
            detail: releaseNotes ? `更新说明：\n${releaseNotes.slice(0, 500)}` : '是否立即下载更新？',
            buttons: ['立即下载', '稍后提醒'],
            defaultId: 0,
            cancelId: 1,
        }).then(({ response }) => {
            if (response === 0) {
                autoUpdater.downloadUpdate().catch((err) => {
                    dialog.showErrorBox('下载更新失败', `下载过程出现错误：\n${err.message || err}`);
                });
            }
        });
    });

    autoUpdater.on('update-not-available', (info) => {
        console.log('[updater] 当前已是最新版本:', info?.version);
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
        if (isManualCheck) {
            dialog.showMessageBox(win, {
                type: 'warning',
                title: '检查更新失败',
                message: '无法获取更新信息',
                detail: `检查更新时出错，请检查网络连接或稍后重试。\n错误信息：${err.message || err}`,
                buttons: ['确定'],
            });
        }
    });

    autoUpdater.on('update-downloaded', (info) => {
        dialog.showMessageBox(win, {
            type: 'info',
            title: '更新已就绪',
            message: `Mathlib v${info.version} 安装包已下载完毕。`,
            detail: '软件将在退出时自动完成安装，也可以现在立即重启应用更新。',
            buttons: ['立即重启更新', '下次启动时更新'],
            defaultId: 0,
            cancelId: 1,
        }).then(({ response }) => {
            if (response === 0) {
                quitting = true;
                stopServer();
                setTimeout(() => {
                    autoUpdater.quitAndInstall();
                }, 500);
            }
        });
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
        stopServer();
    });
}
