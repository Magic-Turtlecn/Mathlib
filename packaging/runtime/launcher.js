#!/usr/bin/env node
/**
 * Mathlib 桌面端内置服务启动器
 *
 *   1. 准备数据目录：数据库、配置文件都放在 userData/data
 *   2. 首次运行时复制打包时预置的数据库（含标准数学知识点标签）
 *   3. 每次启动按需执行 prisma migrate deploy，只做增量迁移，保留已有数据
 *   4. 在当前进程内启动 Next.js standalone 服务
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const APP_DIR = __dirname;
const DEFAULT_PORT = 3000;

function parseArgs(argv) {
    const opts = {};
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        const [key, inline] = arg.split('=', 2);
        const next = () => (inline !== undefined ? inline : argv[++i]);
        if (key === '--port' || key === '-p') opts.port = next();
        else if (key === '--host' || key === '-H') opts.host = next();
        else if (key === '--data-dir' || key === '-d') opts.dataDir = next();
    }
    return opts;
}

function defaultDataDir() {
    if (process.env.WRONG_NOTEBOOK_HOME) return process.env.WRONG_NOTEBOOK_HOME;
    return path.join(os.homedir(), '.mathlib');
}

function appVersion() {
    try {
        return JSON.parse(fs.readFileSync(path.join(APP_DIR, 'package.json'), 'utf8')).version || 'unknown';
    } catch {
        return 'unknown';
    }
}

function sqliteUrl(file) {
    return `file:${file.split(path.sep).join('/')}`;
}

function runPrisma(args, env) {
    const cli = require.resolve('prisma/build/index.js', { paths: [APP_DIR] });
    const result = spawnSync(process.execPath, [cli, ...args], {
        cwd: APP_DIR,
        env,
        stdio: 'inherit',
        windowsHide: true,
    });
    if (result.error) throw result.error;
    return result.status === 0;
}

function ensurePrismaClient(env) {
    let clientDir;
    try {
        clientDir = path.dirname(require.resolve('.prisma/client/index.js', { paths: [APP_DIR] }));
    } catch {
        clientDir = null;
    }
    if (clientDir && fs.existsSync(path.join(clientDir, 'schema.prisma'))) return;
    console.log('[mathlib] 正在生成 Prisma Client...');
    if (!runPrisma(['generate', '--schema', path.join(APP_DIR, 'prisma', 'schema.prisma')], env)) {
        throw new Error('Prisma Client 生成失败，请检查安装目录是否可写');
    }
}

function installExternalAliasResolver() {
    const Module = require('node:module');
    if (typeof Module.registerHooks !== 'function') {
        throw new Error(`需要 Node.js 22.15 或更高版本（当前 ${process.version}）`);
    }
    const alias = /^((?:@[^/]+\/)?[^/]+)-[0-9a-f]{16}(\/.*)?$/;
    Module.registerHooks({
        resolve(specifier, context, nextResolve) {
            try {
                return nextResolve(specifier, context);
            } catch (error) {
                const match = alias.exec(specifier);
                if (!match) throw error;
                return nextResolve(match[1] + (match[2] || ''), context);
            }
        },
    });
}

function useBundledQueryEngine(env) {
    if (env.PRISMA_QUERY_ENGINE_LIBRARY) return;
    try {
        const clientDir = path.dirname(require.resolve('.prisma/client/index.js', { paths: [APP_DIR] }));
        const engine = fs.readdirSync(clientDir).find((name) => /^(lib)?query_engine-.*\.node$/.test(name));
        if (engine) env.PRISMA_QUERY_ENGINE_LIBRARY = path.join(clientDir, engine);
    } catch {
        // 交由 Prisma 自行查找
    }
}

function listMigrationNames(migrationsDir) {
    if (!fs.existsSync(migrationsDir)) return [];
    return fs.readdirSync(migrationsDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(migrationsDir, entry.name, 'migration.sql')))
        .map((entry) => entry.name)
        .sort();
}

function hasPendingMigrations(dbFile, migrationsDir) {
    const expectedNames = listMigrationNames(migrationsDir);
    if (expectedNames.length === 0) return false;
    if (!fs.existsSync(dbFile) || fs.statSync(dbFile).size === 0) return true;

    let db = null;
    try {
        const { DatabaseSync } = require('node:sqlite');
        db = new DatabaseSync(dbFile, { readOnly: true });
        const table = db
            .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = '_prisma_migrations'")
            .get();
        if (!table) return true;

        const rows = db
            .prepare('SELECT migration_name, finished_at, rolled_back_at FROM _prisma_migrations')
            .all();
        const appliedNames = new Set();
        for (const row of rows) {
            if (row.finished_at == null && row.rolled_back_at == null) return true;
            if (row.finished_at != null && row.rolled_back_at == null) appliedNames.add(row.migration_name);
        }
        return expectedNames.some((name) => !appliedNames.has(name));
    } catch {
        return true;
    } finally {
        if (db) {
            try { db.close(); } catch { /* ignore */ }
        }
    }
}

function prepare(options = {}) {
    const dataDir = path.resolve(options.dataDir || defaultDataDir());
    const configDir = path.join(dataDir, 'config');
    fs.mkdirSync(configDir, { recursive: true });

    const dbFile = path.join(dataDir, 'wrong-notebook.db');
    const version = appVersion();
    const env = {
        ...process.env,
        NODE_ENV: 'production',
        NEXT_TELEMETRY_DISABLED: '1',
        DATABASE_URL: sqliteUrl(dbFile),
        CONFIG_DIR: configDir,
        PRESERVE_EXISTING_DATA: 'true',
        PRISMA_HIDE_UPDATE_MESSAGE: 'true',
        APP_VERSION: process.env.APP_VERSION || version,
        WRONG_NOTEBOOK_HOME: dataDir,
    };

    ensurePrismaClient(env);
    useBundledQueryEngine(env);

    if (!fs.existsSync(dbFile) || fs.statSync(dbFile).size === 0) {
        const seed = path.join(APP_DIR, 'prisma', 'seed.db');
        if (fs.existsSync(seed)) {
            console.log('[mathlib] 初始化数据库（预置数据结构与系统知识点）');
            fs.copyFileSync(seed, dbFile);
        }
    }

    const migrationsDir = path.join(APP_DIR, 'prisma', 'migrations');
    if (hasPendingMigrations(dbFile, migrationsDir)) {
        console.log('[mathlib] 正在执行数据库迁移...');
        if (!runPrisma(['migrate', 'deploy', '--schema', path.join(APP_DIR, 'prisma', 'schema.prisma')], env)) {
            throw new Error('数据库迁移失败，已停止启动');
        }
    } else {
        console.log('[mathlib] 数据库结构已是最新，跳过重复迁移检查');
    }
    return { dataDir, dbFile, env, version };
}

function start(options = {}) {
    const { dataDir, env, version } = prepare(options);
    const port = String(options.port || process.env.PORT || DEFAULT_PORT);
    const host = options.host || process.env.HOSTNAME || '0.0.0.0';
    Object.assign(process.env, env, { PORT: port, HOSTNAME: host });
    console.log(`[mathlib] v${version} 数据目录：${dataDir}`);
    const shownHost = host === '0.0.0.0' || host === '::' ? '127.0.0.1' : host;
    console.log(`[mathlib] 访问地址：http://${shownHost}:${port}`);
    installExternalAliasResolver();
    require(path.join(APP_DIR, 'server.js'));
}

module.exports = {
    prepare,
    start,
    parseArgs,
    defaultDataDir,
    sqliteUrl,
    listMigrationNames,
    hasPendingMigrations,
};

if (require.main === module) {
    try {
        start(parseArgs(process.argv.slice(2)));
    } catch (error) {
        console.error(`[mathlib] 启动失败：${error.message}`);
        process.exit(1);
    }
}
