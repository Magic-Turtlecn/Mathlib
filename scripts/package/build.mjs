#!/usr/bin/env node
/**
 * Mathlib Windows 桌面端安装包构建脚本
 *
 *   node scripts/package/build.mjs bundle [--skip-build]   构建通用服务端包 dist/bundle
 *   node scripts/package/build.mjs desktop [electron-builder 参数...]
 *                                                          打包 Windows 桌面安装包
 *
 * 版本号依次取 --version、环境变量 PACKAGE_VERSION、package.json。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DIST = path.join(ROOT, 'dist');
const BUNDLE = path.join(DIST, 'bundle');
const WORK = path.join(DIST, '.work');
const PACKAGING = path.join(ROOT, 'packaging');
const rootPkg = readJson(path.join(ROOT, 'package.json'));

const [command, ...rest] = process.argv.slice(2);
const flags = parseFlags(rest);
const version = String(flags.version || process.env.PACKAGE_VERSION || rootPkg.version).replace(/^v/, '');

function parseFlags(args) {
    const out = { _: [] };
    for (let i = 0; i < args.length; i++) {
        const m = /^--(version)(?:=(.*))?$/.exec(args[i]);
        if (m) out[m[1]] = m[2] ?? args[++i];
        else if (args[i] === '--skip-build') out.skipBuild = true;
        else out._.push(args[i]);
    }
    return out;
}

function readJson(file) {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeJson(file, data) {
    fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
}

function log(message) {
    console.log(`\n[package] ${message}`);
}

function buildFallbackReleaseNote(targetVersion) {
    const cleanVer = String(targetVersion || '').replace(/^v/i, '');
    const isPrerelease = cleanVer.includes('-');
    const describeArgs = ['describe', '--tags', '--abbrev=0', '--match', 'v[0-9]*'];
    if (!isPrerelease) describeArgs.push('--exclude', 'v*-*');
    describeArgs.push('HEAD^');

    let range = 'HEAD';
    const prevProbe = spawnSync('git', describeArgs, { cwd: ROOT, encoding: 'utf8' });
    const prevTag = prevProbe.status === 0 ? prevProbe.stdout.trim() : '';
    if (prevTag) {
        range = `${prevTag}..HEAD`;
    }

    const logProbe = spawnSync('git', ['log', range, '--pretty=format:%s', '--no-merges'], { cwd: ROOT, encoding: 'utf8' });
    if (logProbe.status !== 0 || !logProbe.stdout.trim()) return null;

    const lines = logProbe.stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const feats = [];
    const fixes = [];
    const others = [];
    for (const line of lines) {
        if (/^[Mm]erge |bump version|\[skip ci\]/i.test(line)) continue;
        const featMatch = line.match(/^feat(?:\([^)]*\))?:\s*(.+)$/i);
        if (featMatch) { feats.push(featMatch[1]); continue; }
        const fixMatch = line.match(/^fix(?:\([^)]*\))?:\s*(.+)$/i);
        if (fixMatch) { fixes.push(fixMatch[1]); continue; }
        if (!/^(chore|ci|docs|style|refactor|perf|test|build)[:(]/i.test(line)) {
            others.push(line);
        }
    }

    const blocks = [];
    if (feats.length) blocks.push(`### ✨ 新功能\n${feats.map((s) => `- ${s}`).join('\n')}`);
    if (fixes.length) blocks.push(`### 🛠 修复\n${fixes.map((s) => `- ${s}`).join('\n')}`);
    if (others.length) blocks.push(`### 📦 其他变更\n${others.map((s) => `- ${s}`).join('\n')}`);
    const markdown = blocks.length > 0 ? blocks.join('\n\n') : '### 📦 更新说明\n- 常规优化与问题修复';
    return {
        version: cleanVer,
        date: new Date().toISOString().slice(0, 10),
        markdown,
    };
}

function copyPackagedChangelog(targetVersion) {
    const srcChangelog = path.join(ROOT, 'CHANGELOG.md');
    if (fs.existsSync(srcChangelog)) {
        fs.copyFileSync(srcChangelog, path.join(BUNDLE, 'CHANGELOG.md'));
    }
    try {
        const note = buildFallbackReleaseNote(targetVersion);
        if (note) {
            writeJson(path.join(BUNDLE, 'release-notes.json'), note);
        }
    } catch {
        // 无 Git 环境时仅依靠 CHANGELOG.md
    }
}

function run(cmd, args, options = {}) {
    const result = spawnSync(cmd, args, {
        cwd: ROOT,
        stdio: 'inherit',
        shell: process.platform === 'win32' && !path.isAbsolute(cmd),
        ...options,
        env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1', ...options.env },
    });
    if (result.status !== 0) {
        throw new Error(`命令失败（退出码 ${result.status}）：${cmd} ${args.join(' ')}`);
    }
}

function runNodeBin(relPath, args, options) {
    run(process.execPath, [path.join(ROOT, 'node_modules', relPath), ...args], options);
}

function copy(src, dest) {
    fs.cpSync(src, dest, {
        recursive: true,
        force: true,
        dereference: true,
        filter: (file) => {
            if (path.basename(file) === '.bin') return false;
            const rel = path.relative(src, file);
            if (rel === path.join('.next', 'node_modules') || rel.startsWith(path.join('.next', 'node_modules') + path.sep)) {
                return false;
            }
            return true;
        },
    });
}

function rm(target) {
    fs.rmSync(target, { recursive: true, force: true });
}

/** 预置数据库：执行全部迁移并写入标准数学知识点标签库 */
function buildSeedDatabase() {
    log('构建预置数据库');
    const seedDb = path.join(WORK, 'seed.db');
    const scriptsOut = path.join(WORK, 'dist-scripts');
    const env = { DATABASE_URL: `file:${seedDb.split(path.sep).join('/')}` };
    runNodeBin('typescript/bin/tsc', [
        'scripts/rebuild-system-tags.ts', '--outDir', scriptsOut,
        '--esModuleInterop', '--resolveJsonModule', '--skipLibCheck', '--module', 'commonjs', '--target', 'ES2020',
    ]);
    runNodeBin('prisma/build/index.js', ['migrate', 'deploy'], { env });
    run(process.execPath, [path.join(scriptsOut, 'scripts', 'rebuild-system-tags.js')], { env });
    return seedDb;
}

function pruneBundle() {
    const nodeModules = path.join(BUNDLE, 'node_modules');
    const isQueryEngine = (name) => /^(lib)?query_engine[-_.]/.test(name);
    const native = fs.readdirSync(path.join(ROOT, 'node_modules', '@prisma', 'engines')).find(isQueryEngine);
    if (!native) throw new Error('未找到本平台的 Prisma 查询引擎');
    const before = dirSize(nodeModules);

    const clientDir = path.join(nodeModules, '.prisma', 'client');
    for (const name of fs.readdirSync(clientDir)) {
        if ((isQueryEngine(name) && name !== native) || name.startsWith('query_engine_bg.')) rm(path.join(clientDir, name));
    }
    for (const dir of [path.join(nodeModules, 'prisma'), path.join(nodeModules, '@prisma', 'engines')]) {
        for (const name of fs.readdirSync(dir)) if (isQueryEngine(name)) rm(path.join(dir, name));
    }
    const runtimeDir = path.join(nodeModules, '@prisma', 'client', 'runtime');
    for (const name of fs.readdirSync(runtimeDir)) {
        if (/\.wasm$|^(edge|edge-esm|wasm|react-native)\.(js|d\.ts)$/.test(name)) rm(path.join(runtimeDir, name));
    }
    for (const pkg of ['adapter-libsql', 'driver-adapter-utils']) rm(path.join(nodeModules, '@prisma', pkg));

    if (!fs.existsSync(path.join(clientDir, native))) throw new Error(`.prisma/client 中缺少本平台查询引擎 ${native}`);
    const mb = (bytes) => `${(bytes / 1048576).toFixed(0)}MB`;
    log(`精简 node_modules：${mb(before)} → ${mb(dirSize(nodeModules))}`);
}

function dirSize(dir) {
    let total = 0;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) total += dirSize(full);
        else if (entry.isFile()) total += fs.statSync(full).size;
    }
    return total;
}

function buildBundle() {
    rm(WORK);
    fs.mkdirSync(WORK, { recursive: true });
    log('生成 Prisma Client');
    runNodeBin('prisma/build/index.js', ['generate']);
    const seedDb = buildSeedDatabase();

    if (!flags.skipBuild) {
        log('构建 Next.js 应用');
        runNodeBin('next/dist/bin/next', ['build']);
    }
    const standalone = path.join(ROOT, '.next', 'standalone');
    if (!fs.existsSync(path.join(standalone, 'server.js'))) {
        throw new Error('未找到 .next/standalone/server.js，请先执行 npm run build');
    }

    log('组装 dist/bundle');
    rm(BUNDLE);
    copy(standalone, BUNDLE);
    for (const entry of fs.readdirSync(BUNDLE)) {
        if (entry.startsWith('.env') || /\.(db|db-journal|sqlite)$/.test(entry)) rm(path.join(BUNDLE, entry));
    }
    for (const dir of ['config', 'data', 'prisma', 'certs', 'dist-scripts']) rm(path.join(BUNDLE, dir));
    rm(path.join(BUNDLE, '.next', 'node_modules'));

    copy(path.join(ROOT, '.next', 'static'), path.join(BUNDLE, '.next', 'static'));
    copy(path.join(ROOT, 'public'), path.join(BUNDLE, 'public'));
    fs.mkdirSync(path.join(BUNDLE, 'prisma'), { recursive: true });
    fs.copyFileSync(path.join(ROOT, 'prisma', 'schema.prisma'), path.join(BUNDLE, 'prisma', 'schema.prisma'));
    copy(path.join(ROOT, 'prisma', 'migrations'), path.join(BUNDLE, 'prisma', 'migrations'));
    fs.copyFileSync(seedDb, path.join(BUNDLE, 'prisma', 'seed.db'));
    for (const dir of ['.prisma', 'prisma', '@prisma']) {
        copy(path.join(ROOT, 'node_modules', dir), path.join(BUNDLE, 'node_modules', dir));
    }
    pruneBundle();
    fs.copyFileSync(path.join(PACKAGING, 'runtime', 'launcher.js'), path.join(BUNDLE, 'launcher.js'));
    fs.copyFileSync(path.join(ROOT, 'LICENSE'), path.join(BUNDLE, 'LICENSE'));
    copyPackagedChangelog(version);

    const pkg = readJson(path.join(BUNDLE, 'package.json'));
    writeJson(path.join(BUNDLE, 'package.json'), {
        name: pkg.name,
        version,
        private: true,
        description: 'Mathlib 服务端（桌面端运行时）',
    });
    log(`dist/bundle 已就绪（v${version}）：${fs.readdirSync(BUNDLE).join(', ')}`);
}

function requireBundle() {
    if (!fs.existsSync(path.join(BUNDLE, 'launcher.js'))) {
        throw new Error('未找到 dist/bundle，请先执行 node scripts/package/build.mjs bundle');
    }
}

function buildDesktop() {
    requireBundle();
    const stage = path.join(DIST, 'desktop');
    rm(stage);
    log('准备桌面端工程');
    copy(path.join(PACKAGING, 'desktop'), stage);
    copy(BUNDLE, path.join(stage, 'server'));
    fs.copyFileSync(path.join(ROOT, 'public', 'icons', 'icon.png'), path.join(stage, 'icon.png'));
    const desktopVersion = /^\d+\.\d+$/.test(version) ? `${version}.0` : version;
    const pkg = readJson(path.join(stage, 'package.json'));
    pkg.version = desktopVersion;
    writeJson(path.join(stage, 'package.json'), pkg);
    run('npm', ['install', '--no-audit', '--no-fund'], { cwd: stage });
    log('electron-builder 打包');
    const builderCli = path.join(stage, 'node_modules', 'electron-builder', 'cli.js');
    run(process.execPath, [builderCli, '--publish', 'never', `-c.extraMetadata.version=${desktopVersion}`, ...flags._], { cwd: stage });
    verifyDesktopOutput(path.join(stage, 'release'));
}

function verifyDesktopOutput(releaseDir) {
    const required = ['launcher.js', 'server.js', '.next/BUILD_ID', 'node_modules/.prisma/client/index.js', 'prisma/seed.db'];
    const roots = [];
    const walk = (dir, depth) => {
        if (depth > 6 || !fs.existsSync(dir)) return;
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            if (!entry.isDirectory()) continue;
            const full = path.join(dir, entry.name);
            if (entry.name === 'server' && /^resources$/i.test(path.basename(dir))) {
                roots.push(full);
            } else {
                walk(full, depth + 1);
            }
        }
    };
    walk(releaseDir, 0);
    if (roots.length === 0) {
        log('未找到解包目录，跳过安装包内容检查');
        return;
    }
    for (const root of roots) {
        const missing = required.filter((file) => !fs.existsSync(path.join(root, file)));
        if (missing.length > 0) throw new Error(`${root} 缺少文件：${missing.join(', ')}`);
    }
    log(`安装包内容检查通过：${roots.map((r) => path.relative(ROOT, r)).join(', ')}`);
}

const commands = { bundle: buildBundle, desktop: buildDesktop };
if (!commands[command]) {
    console.error('用法：node scripts/package/build.mjs <bundle|desktop> [参数]');
    process.exit(1);
}
try {
    await commands[command]();
} catch (error) {
    console.error(`\n[package] ${error.message}`);
    process.exit(1);
}
