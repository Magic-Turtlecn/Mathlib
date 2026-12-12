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
    parseReleaseNotesToBlocks,
    findObsoleteUpdaterFiles,
    resolveUpdaterFeedConfig,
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
let cleanupRetryTimer = null;
let updaterIpcRegistered = false;
let desktopIpcRegistered = false;
let currentUpdaterChannel = 'github';
let currentUpdaterWindowHeight = 320;
let updaterState = {
    phase: 'idle',
    currentVersion: '',
    targetVersion: '',
    crossVersion: false,
    releaseNotesBlocks: [],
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

function attachContextMenu(targetWin) {
    if (!targetWin || targetWin.isDestroyed()) return;
    targetWin.webContents.on('context-menu', (_event, params) => {
        if (!targetWin || targetWin.isDestroyed()) return;
        if (params.isEditable) {
            const hasClipboardText = clipboard.readText().length > 0;
            const menu = Menu.buildFromTemplate([
                { label: '撤销', role: 'undo', enabled: Boolean(params.editFlags?.canUndo) },
                { label: '重做', role: 'redo', enabled: Boolean(params.editFlags?.canRedo) },
                { type: 'separator' },
                { label: '剪切', role: 'cut', enabled: Boolean(params.editFlags?.canCut) },
                { label: '复制', role: 'copy', enabled: Boolean(params.editFlags?.canCopy) },
                { label: '粘贴', role: 'paste', enabled: Boolean(params.editFlags?.canPaste || hasClipboardText) },
                { label: '删除', role: 'delete', enabled: Boolean(params.editFlags?.canDelete) },
                { type: 'separator' },
                { label: '全选', role: 'selectAll', enabled: Boolean(params.editFlags?.canSelectAll) },
            ]);
            menu.popup({ window: targetWin });
            return;
        }
        if (params.selectionText && params.selectionText.trim().length > 0) {
            const menu = Menu.buildFromTemplate([
                { label: '复制', role: 'copy', enabled: Boolean(params.editFlags?.canCopy) },
                { label: '全选', role: 'selectAll', enabled: Boolean(params.editFlags?.canSelectAll) },
            ]);
            menu.popup({ window: targetWin });
        }
    });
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
            preload: path.join(__dirname, 'desktop-preload.js'),
            contextIsolation: true,
            sandbox: true,
            // 避免等待期间窗口被遮挡时 Chromium 节流渲染导致界面迟滞
            backgroundThrottling: false,
        },
    });
    attachContextMenu(win);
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

const UPDATER_HTML = `<!doctype html><meta charset="utf-8"><title>Mathlib 软件更新</title>
<style>
  :root{
    --bg:#ffffff;--fg:#0f172a;--muted:#64748b;--card:#f8fafc;--card-2:#f1f5f9;
    --border:#e2e8f0;--primary:#4f46e5;--primary-hover:#4338ca;--primary-fg:#ffffff;
    --primary-soft:rgba(79,70,229,.10);--success:#059669;--warn-bg:#fffbeb;--warn-fg:#92400e;--warn-border:#fde68a
  }
  @media(prefers-color-scheme:dark){:root{
    --bg:#141418;--fg:#f8fafc;--muted:#94a3b8;--card:#1e1e26;--card-2:#272732;
    --border:#2e2e3a;--primary:#6366f1;--primary-hover:#818cf8;--primary-fg:#ffffff;
    --primary-soft:rgba(99,102,241,.16);--success:#10b981;--warn-bg:rgba(245,158,11,.12);--warn-fg:#fcd34d;--warn-border:rgba(245,158,11,.3)
  }}
  *{box-sizing:border-box}
  html,body{margin:0;padding:0;background:var(--bg);color:var(--fg);font-family:system-ui,-apple-system,"Microsoft YaHei UI",sans-serif;font-size:13px;line-height:1.5;user-select:none;overflow:hidden}
  .shell{padding:18px 20px 16px;display:flex;flex-direction:column;gap:12px;height:100vh}
  .header{display:flex;align-items:center;justify-content:space-between;gap:12px}
  .head-left{display:flex;align-items:center;gap:10px;min-width:0}
  .icon-box{width:36px;height:36px;border-radius:10px;background:var(--primary-soft);color:var(--primary);display:flex;align-items:center;justify-content:center;flex-shrink:0}
  .title{font-size:15px;font-weight:700;letter-spacing:-.01em}
  .subtitle{font-size:12px;color:var(--muted);margin-top:1px}
  .badge{font-size:11px;font-weight:600;padding:3px 9px;border-radius:999px;background:var(--primary-soft);color:var(--primary);white-space:nowrap;flex-shrink:0}
  .notes-box{background:var(--card);border:1px solid var(--border);border-radius:10px;padding:10px 12px;flex:1;min-height:96px;max-height:175px;overflow-y:auto;user-select:text}
  .notes-label{font-size:11px;font-weight:600;color:var(--muted);margin-bottom:6px;text-transform:uppercase;letter-spacing:.03em}
  .note-heading{font-size:12.5px;font-weight:700;color:var(--fg);margin:8px 0 4px}
  .note-heading:first-child{margin-top:0}
  .note-item{display:flex;align-items:flex-start;gap:7px;font-size:12.5px;color:var(--fg);margin:3px 0;line-height:1.5}
  .note-dot{color:var(--primary);font-weight:700;flex-shrink:0;line-height:1.4}
  .note-text{font-size:12px;color:var(--muted);margin:6px 0 0;word-break:break-word}
  .progress-section{display:flex;flex-direction:column;gap:6px}
  .bar-wrap{height:8px;border-radius:999px;background:var(--card-2);overflow:hidden;border:1px solid var(--border)}
  .bar{height:100%;width:0%;background:linear-gradient(90deg,var(--primary),var(--success));transition:width .2s ease}
  .meta{display:flex;justify-content:space-between;font-size:12px;color:var(--muted)}
  .path-box{background:var(--card);border:1px solid var(--border);border-radius:10px;padding:9px 11px}
  .path-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px}
  .path-label{font-size:11px;font-weight:600;color:var(--muted)}
  .path-tools{display:flex;gap:6px}
  .mini-btn{border:1px solid var(--border);background:var(--bg);color:var(--fg);border-radius:6px;padding:2px 8px;font-size:11px;font-weight:500;cursor:pointer}
  .mini-btn:hover{background:var(--card-2)}
  .path-val{font-family:Consolas,ui-monospace,monospace;font-size:11.5px;word-break:break-all;user-select:text;color:var(--fg);line-height:1.4}
  .notice-box{background:var(--warn-bg);border:1px solid var(--warn-border);color:var(--warn-fg);border-radius:10px;padding:9px 11px;font-size:12px;line-height:1.5}
  .status-line{font-size:12px;font-weight:600;color:var(--primary);min-height:18px}
  .actions{display:flex;align-items:center;justify-content:flex-end;gap:8px;margin-top:auto;padding-top:2px}
  .btn{border:1px solid var(--border);background:var(--card);color:var(--fg);border-radius:8px;padding:8px 14px;font-size:12.5px;font-weight:600;cursor:pointer;transition:background .15s ease,opacity .15s ease}
  .btn:hover:not(:disabled){background:var(--card-2)}
  .btn.primary{background:var(--primary);color:var(--primary-fg);border-color:transparent}
  .btn.primary:hover:not(:disabled){background:var(--primary-hover)}
  .btn:disabled{opacity:.5;cursor:not-allowed}
  .hidden{display:none !important}
  ::-webkit-scrollbar{width:6px}
  ::-webkit-scrollbar-thumb{background:var(--border);border-radius:999px}
</style>
<div class="shell">
  <div class="header">
    <div class="head-left">
      <div class="icon-box" id="icon-box">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
          <polyline points="7 10 12 15 17 10"/>
          <line x1="12" y1="15" x2="12" y2="3"/>
        </svg>
      </div>
      <div>
        <div class="title" id="title">正在准备更新…</div>
        <div class="subtitle" id="subtitle">Mathlib 桌面端</div>
      </div>
    </div>
    <div class="badge" id="ver-badge"></div>
  </div>

  <div class="notes-box hidden" id="notes-box">
    <div class="notes-label">更新说明</div>
    <div id="notes-list"></div>
  </div>

  <div class="progress-section hidden" id="progress-section">
    <div class="bar-wrap"><div class="bar" id="bar"></div></div>
    <div class="meta"><span id="progress-text">0%</span><span id="speed-text"></span></div>
  </div>

  <div class="path-box hidden" id="path-box">
    <div class="path-head">
      <div class="path-label" id="path-label">更新包下载位置</div>
      <div class="path-tools">
        <button class="mini-btn" id="btn-copy" type="button">复制路径</button>
        <button class="mini-btn" id="btn-folder" type="button">打开文件夹</button>
      </div>
    </div>
    <div class="path-val" id="path-val">—</div>
  </div>

  <div class="notice-box hidden" id="portable-box">
    便携版（免安装版）不支持自动静默覆盖升级。请前往 GitHub Releases 下载最新便携版替换使用，您的数据保存在系统应用数据目录中，不会丢失。
  </div>

  <div class="status-line hidden" id="status-line"></div>

  <div class="actions">
    <button class="btn hidden" id="btn-secondary" type="button"></button>
    <button class="btn primary hidden" id="btn-primary" type="button"></button>
  </div>
</div>
<script>
  const api = window.mathlibUpdater;
  const el = (id) => document.getElementById(id);
  let currentPhase = 'idle';

  function setVisible(id, visible) {
    el(id).classList.toggle('hidden', !visible);
  }

  function renderNotes(blocks) {
    const container = el('notes-list');
    container.textContent = '';
    if (!Array.isArray(blocks) || blocks.length === 0) {
      const p = document.createElement('div');
      p.className = 'note-text';
      p.textContent = '本次更新包含功能优化与稳定性改进。';
      container.appendChild(p);
      return;
    }
    for (const block of blocks) {
      if (!block || !block.text) continue;
      if (block.type === 'heading') {
        const h = document.createElement('div');
        h.className = 'note-heading';
        h.textContent = block.text;
        container.appendChild(h);
      } else if (block.type === 'item') {
        const row = document.createElement('div');
        row.className = 'note-item';
        const dot = document.createElement('span');
        dot.className = 'note-dot';
        dot.textContent = '•';
        const txt = document.createElement('span');
        txt.textContent = block.text;
        row.appendChild(dot);
        row.appendChild(txt);
        container.appendChild(row);
      } else {
        const p = document.createElement('div');
        p.className = 'note-text';
        p.textContent = block.text;
        container.appendChild(p);
      }
    }
  }

  function render(s) {
    if (!s) return;
    currentPhase = s.phase;
    const verRange = s.targetVersion ? 'v' + s.currentVersion + ' → v' + s.targetVersion : '';
    el('subtitle').textContent = verRange ? '版本变化：' + verRange : 'Mathlib 桌面端';
    el('ver-badge').textContent = s.crossVersion ? '跨版本升级' : (s.phase === 'portable' ? '便携版' : '新版本');
    setVisible('ver-badge', Boolean(s.targetVersion));

    const btnPrimary = el('btn-primary');
    const btnSecondary = el('btn-secondary');
    btnPrimary.disabled = false;
    btnSecondary.disabled = false;

    if (s.phase === 'available') {
      el('title').textContent = '发现新版本 v' + s.targetVersion;
      renderNotes(s.releaseNotesBlocks);
      setVisible('notes-box', true);
      setVisible('progress-section', false);
      setVisible('path-box', true);
      setVisible('portable-box', false);
      setVisible('status-line', true);
      el('path-label').textContent = '更新包下载目录';
      el('path-val').textContent = s.downloadDir || '—';
      el('status-line').textContent = '下载完成后将自动静默安装重启，并自动删除安装包。';
      btnSecondary.textContent = '稍后提醒';
      btnPrimary.textContent = '立即下载并自动安装';
      setVisible('btn-secondary', true);
      setVisible('btn-primary', true);
    } else if (s.phase === 'portable') {
      el('title').textContent = '发现新版本 v' + s.targetVersion;
      renderNotes(s.releaseNotesBlocks);
      setVisible('notes-box', true);
      setVisible('progress-section', false);
      setVisible('path-box', false);
      setVisible('portable-box', true);
      setVisible('status-line', false);
      btnSecondary.textContent = '稍后再说';
      btnPrimary.textContent = '前往 Releases 下载';
      setVisible('btn-secondary', true);
      setVisible('btn-primary', true);
    } else if (s.phase === 'downloading') {
      el('title').textContent = '正在下载更新包';
      setVisible('notes-box', false);
      setVisible('progress-section', true);
      setVisible('path-box', true);
      setVisible('portable-box', false);
      setVisible('status-line', true);
      el('bar').style.width = Math.min(100, Math.max(0, s.percent || 0)) + '%';
      el('progress-text').textContent = (s.percent || 0).toFixed(1) + '% (' + s.transferredMB + ' / ' + s.totalMB + ' MB)';
      el('speed-text').textContent = s.speedMBps + ' MB/s';
      el('path-label').textContent = '更新包下载目录';
      el('path-val').textContent = s.downloadDir || '—';
      el('status-line').textContent = '下载完成后将自动安装重启，并清理安装包…';
      btnSecondary.textContent = '后台下载';
      btnPrimary.textContent = '等待下载完成';
      btnPrimary.disabled = true;
      setVisible('btn-secondary', true);
      setVisible('btn-primary', true);
    } else if (s.phase === 'downloaded') {
      el('title').textContent = '更新包已下载完毕';
      setVisible('notes-box', false);
      setVisible('progress-section', true);
      setVisible('path-box', true);
      setVisible('portable-box', false);
      setVisible('status-line', true);
      el('bar').style.width = '100%';
      el('progress-text').textContent = '100% 下载完成';
      el('speed-text').textContent = '';
      el('path-label').textContent = '更新包保存位置（安装后自动删除）';
      el('path-val').textContent = s.downloadedFile || s.downloadDir || '—';
      el('status-line').textContent = s.countdown > 0 ? '将在 ' + s.countdown + ' 秒后自动退出并静默安装…' : '正在准备安装…';
      btnSecondary.textContent = '退出时安装';
      btnPrimary.textContent = '立即安装并重启';
      setVisible('btn-secondary', true);
      setVisible('btn-primary', true);
    } else if (s.phase === 'installing') {
      el('title').textContent = '正在启动安装程序…';
      setVisible('notes-box', false);
      setVisible('progress-section', true);
      setVisible('path-box', true);
      setVisible('portable-box', false);
      setVisible('status-line', true);
      el('bar').style.width = '100%';
      el('progress-text').textContent = '正在覆盖安装';
      el('speed-text').textContent = '';
      el('path-label').textContent = '更新包保存位置（安装后自动删除）';
      el('path-val').textContent = s.downloadedFile || s.downloadDir || '—';
      el('status-line').textContent = s.message || '正在关闭本地服务并静默安装，完成后将自动重启…';
      btnSecondary.textContent = '退出时安装';
      btnPrimary.textContent = '正在安装…';
      btnSecondary.disabled = true;
      btnPrimary.disabled = true;
      setVisible('btn-secondary', true);
      setVisible('btn-primary', true);
    }
  }

  el('btn-primary').addEventListener('click', () => {
    if (!api) return;
    if (currentPhase === 'available') api.startDownload();
    else if (currentPhase === 'portable') api.openReleasePage();
    else if (currentPhase === 'downloaded') api.installNow();
  });

  el('btn-secondary').addEventListener('click', () => {
    if (!api) return;
    if (currentPhase === 'available' || currentPhase === 'portable') api.dismissUpdate();
    else if (currentPhase === 'downloading') api.hideWindow();
    else if (currentPhase === 'downloaded') api.deferInstall();
  });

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

function clearCleanupRetryTimer() {
    if (cleanupRetryTimer) {
        clearTimeout(cleanupRetryTimer);
        cleanupRetryTimer = null;
    }
}

/**
 * 安装完成重启或确认已是最新版后，自动删除缓存目录中的过期/已安装安装包
 */
function cleanupInstalledUpdaterPackages({ forceCleanAll = false, retries = 5 } = {}) {
    if (!app.isPackaged) return;
    clearCleanupRetryTimer();

    const cacheDir = getUpdaterCacheDir();
    if (!cacheDir || !fs.existsSync(cacheDir)) return;

    let entries = [];
    try {
        entries = fs.readdirSync(cacheDir);
    } catch {
        return;
    }
    if (entries.length === 0) return;

    let updateInfo = null;
    if (entries.includes('update-info.json')) {
        try {
            updateInfo = JSON.parse(fs.readFileSync(path.join(cacheDir, 'update-info.json'), 'utf8'));
        } catch {
            updateInfo = null;
        }
    }

    const targets = findObsoleteUpdaterFiles(entries, app.getVersion(), { updateInfo, forceCleanAll });
    if (targets.length === 0) return;

    const removed = [];
    let busyError = false;
    for (const name of targets) {
        const fullPath = path.join(cacheDir, name);
        try {
            fs.rmSync(fullPath, { recursive: true, force: true });
            removed.push(fullPath);
        } catch (err) {
            const code = err && err.code;
            if (code === 'EBUSY' || code === 'EPERM' || code === 'EACCES') {
                busyError = true;
            }
        }
    }

    if (removed.length > 0) {
        console.log('[updater] 已自动删除已安装的更新包:', removed);
        appendUpdaterLog(`已自动删除更新包：${removed.join(', ')}`);
    }

    // Windows 上安装器刚刚退出时文件句柄可能短暂未释放，延迟重试清理
    if (busyError && retries > 0) {
        cleanupRetryTimer = setTimeout(() => {
            cleanupInstalledUpdaterPackages({ forceCleanAll, retries: retries - 1 });
        }, 1500);
    }
}

function getUpdaterWindowHeightForPhase(phase) {
    return phase === 'available' || phase === 'portable' ? 470 : 310;
}

function resizeUpdaterWindowForPhase(phase) {
    if (!updateWin || updateWin.isDestroyed()) return;
    const nextHeight = getUpdaterWindowHeightForPhase(phase);
    if (nextHeight !== currentUpdaterWindowHeight) {
        currentUpdaterWindowHeight = nextHeight;
        updateWin.setContentSize(540, nextHeight);
        updateWin.center();
    }
}

function pushUpdaterState(patch) {
    updaterState = { ...updaterState, ...patch };
    if (updateWin && !updateWin.isDestroyed()) {
        resizeUpdaterWindowForPhase(updaterState.phase);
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
        resizeUpdaterWindowForPhase(updaterState.phase);
        updateWin.show();
        updateWin.focus();
        updateWin.webContents.send('updater:state', updaterState);
        return updateWin;
    }
    currentUpdaterWindowHeight = getUpdaterWindowHeightForPhase(updaterState.phase);
    updateWin = new BrowserWindow({
        width: 540,
        height: currentUpdaterWindowHeight,
        useContentSize: true,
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
    attachContextMenu(updateWin);
    updateWin.once('ready-to-show', () => {
        if (updateWin && !updateWin.isDestroyed()) {
            resizeUpdaterWindowForPhase(updaterState.phase);
            updateWin.show();
            updateWin.webContents.send('updater:state', updaterState);
        }
    });
    updateWin.on('close', () => {
        if (quitting) return;
        if (updaterState.phase === 'available' || updaterState.phase === 'portable') {
            updaterState = { ...updaterState, phase: 'idle' };
        } else if (updaterState.phase === 'downloaded') {
            clearInstallCountdown();
            appendUpdaterLog(`用户关闭更新倒计时窗口，转为退出时自动安装 v${updaterState.targetVersion}`);
        }
    });
    updateWin.on('closed', () => {
        updateWin = null;
    });
    updateWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(UPDATER_HTML)}`);
    return updateWin;
}

function startUpdateDownload() {
    if (!autoUpdater || updaterState.phase === 'downloading' || updaterState.phase === 'installing') return;
    isManualCheck = false;
    const downloadDir = updaterState.downloadDir || getUpdaterCacheDir();
    pushUpdaterState({
        phase: 'downloading',
        downloadDir,
        percent: 0,
        transferredMB: '0.0',
        totalMB: '0.0',
        speedMBps: '0.0',
    });
    showUpdaterWindow();
    if (win && !win.isDestroyed()) win.setProgressBar(0);
    appendUpdaterLog(`开始下载更新 v${updaterState.currentVersion} -> v${updaterState.targetVersion}，目标目录：${downloadDir}`);
    autoUpdater.downloadUpdate().catch((err) => {
        if (win && !win.isDestroyed()) win.setProgressBar(-1);
        pushUpdaterState({ phase: 'idle' });
        if (updateWin && !updateWin.isDestroyed()) updateWin.close();
        appendUpdaterLog(`下载更新失败：${err.message || err}`);
        dialog.showErrorBox('下载更新失败', `下载过程出现错误：\n${err.message || err}`);
    });
}

async function installDownloadedUpdate() {
    if (updaterState.phase === 'installing') return;
    clearInstallCountdown();
    pushUpdaterState({
        phase: 'installing',
        countdown: 0,
        message: '正在关闭本地服务并启动静默安装，完成后将自动重启并删除安装包…',
    });
    appendUpdaterLog(`开始自动安装更新 v${updaterState.targetVersion}，安装包：${updaterState.downloadedFile || updaterState.downloadDir}`);
    quitting = true;
    await stopServerAndWait(4000);
    setTimeout(() => {
        // isSilent=true 静默覆盖安装（适配 oneClick:false 的跨版本更新），isForceRunAfter=true 安装后自动拉起新版并清理安装包
        autoUpdater.quitAndInstall(true, true);
    }, 300);
}

function registerUpdaterIpc() {
    if (updaterIpcRegistered) return;
    updaterIpcRegistered = true;
    ipcMain.handle('updater:get-state', () => updaterState);
    ipcMain.on('updater:start-download', () => {
        startUpdateDownload();
    });
    ipcMain.on('updater:dismiss', () => {
        pushUpdaterState({ phase: 'idle' });
        if (updateWin && !updateWin.isDestroyed()) updateWin.close();
    });
    ipcMain.on('updater:open-releases', () => {
        shell.openExternal('https://github.com/Magic-Turtlecn/Mathlib/releases');
        pushUpdaterState({ phase: 'idle' });
        if (updateWin && !updateWin.isDestroyed()) updateWin.close();
    });
    ipcMain.on('updater:hide', () => {
        if (updateWin && !updateWin.isDestroyed()) updateWin.hide();
    });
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
                detail: `更新包位置：${updaterState.downloadedFile || updaterState.downloadDir}\n安装完成后将在下次启动时自动删除安装包。`,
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

function getDesktopConfigPath() {
    return path.join(app.getPath('userData'), 'data', 'config', 'app-config.json');
}

function readDesktopAppConfig() {
    try {
        const raw = fs.readFileSync(getDesktopConfigPath(), 'utf8');
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
        return {};
    }
}

function applyUpdaterSourceConfig() {
    if (!autoUpdater) return { ok: false, error: 'UPDATER_UNAVAILABLE' };
    const resolved = resolveUpdaterFeedConfig(readDesktopAppConfig(), {
        owner: 'Magic-Turtlecn',
        repo: 'Mathlib',
    });
    currentUpdaterChannel = resolved.channel;
    if (resolved.error || !resolved.feedOptions) {
        return { ok: false, channel: resolved.channel, error: resolved.error || 'INVALID_UPDATER_CONFIG' };
    }
    autoUpdater.setFeedURL(resolved.feedOptions);
    autoUpdater.requestHeaders = resolved.requestHeaders || null;
    return { ok: true, channel: resolved.channel };
}

function registerDesktopIpc() {
    if (desktopIpcRegistered) return;
    desktopIpcRegistered = true;
    ipcMain.handle('desktop:check-updates', () => {
        checkForUpdates(true);
    });
}

function setupAutoUpdater() {
    cleanupInstalledUpdaterPackages();
    registerDesktopIpc();
    if (!autoUpdater) return;
    registerUpdaterIpc();

    const isPortable = Boolean(process.env.PORTABLE_EXECUTABLE_DIR);

    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.allowPrerelease = true;
    autoUpdater.allowDowngrade = false;
    // 禁用差分块下载：跨版本升级时跳过中间版本 blockmap 校验，直接下载完整安装包以保证成功率
    autoUpdater.disableDifferentialDownload = true;
    applyUpdaterSourceConfig();

    autoUpdater.on('checking-for-update', () => {
        console.log('[updater] 正在检查新版本...');
        if (updaterState.phase !== 'downloading' && updaterState.phase !== 'downloaded' && updaterState.phase !== 'installing') {
            pushUpdaterState({ phase: 'checking' });
        }
    });

    autoUpdater.on('update-available', (info) => {
        console.log('[updater] 发现新版本:', info.version);
        const currentVersion = app.getVersion();
        const crossVersion = isCrossVersionUpgrade(currentVersion, info.version);
        const downloadDir = getUpdaterCacheDir();
        const releaseNotesBlocks = parseReleaseNotesToBlocks(info.releaseNotes);

        pushUpdaterState({
            phase: isPortable ? 'portable' : 'available',
            currentVersion,
            targetVersion: info.version,
            crossVersion,
            releaseNotesBlocks,
            downloadDir,
            downloadedFile: '',
            percent: 0,
        });
        showUpdaterWindow();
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
        cleanupInstalledUpdaterPackages({ forceCleanAll: true });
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
        const channelLabel = currentUpdaterChannel === 'webdav' ? 'WebDAV（国内）' : 'GitHub（海外）';
        appendUpdaterLog(`更新异常（${channelLabel}）：${err.message || err}`);
        if (isManualCheck) {
            const hint = currentUpdaterChannel === 'webdav'
                ? '请检查 WebDAV 目录地址、账号、第三方应用密码以及目录中是否存在 latest.yml。'
                : '若国内网络无法连接 GitHub，可前往「设置 → 通用 → 桌面端更新源」切换为 WebDAV 更新。';
            dialog.showMessageBox(win, {
                type: 'warning',
                title: '检查更新失败',
                message: '无法获取或下载更新',
                detail: `当前更新源：${channelLabel}\n${hint}\n错误信息：${err.message || err}`,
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
                body: `保存位置：${downloadedFile}\n即将自动安装重启并清理安装包`,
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
    if (
        updaterState.phase === 'available'
        || updaterState.phase === 'portable'
        || updaterState.phase === 'downloading'
        || updaterState.phase === 'downloaded'
        || updaterState.phase === 'installing'
    ) {
        if (manual) showUpdaterWindow();
        return;
    }
    if (updaterState.phase === 'checking') {
        isManualCheck = isManualCheck || manual;
        return;
    }
    isManualCheck = manual;
    const sourceResult = applyUpdaterSourceConfig();
    if (!sourceResult.ok) {
        appendUpdaterLog(`跳过检查更新：WebDAV 更新源配置无效（${sourceResult.error}）`);
        if (manual && win && !win.isDestroyed()) {
            dialog.showMessageBox(win, {
                type: 'warning',
                title: '检查更新失败',
                message: 'WebDAV 更新源配置无效',
                detail: '当前已选择 WebDAV（国内）更新，但未填写有效的 WebDAV 目录地址。\n请前往「设置 → 通用 → 桌面端更新源」检查并保存配置后再试。',
                buttons: ['确定'],
            });
        }
        return;
    }
    appendUpdaterLog(`开始检查更新（通道：${sourceResult.channel === 'webdav' ? 'WebDAV' : 'GitHub'}）`);
    autoUpdater.checkForUpdates().catch((err) => {
        console.error('[updater] checkForUpdates 异常:', err);
    });
}

async function boot() {
    registerDesktopIpc();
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
        clearCleanupRetryTimer();
        stopServer();
    });
}
