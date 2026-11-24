/**
 * 安装包启动器单元测试
 * 覆盖命令行参数解析、SQLite 地址转换和会话密钥生成
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite') as {
    DatabaseSync: new (file: string) => {
        exec: (sql: string) => void;
        prepare: (sql: string) => { run: (...args: unknown[]) => void };
        close: () => void;
    };
};
const launcher = require('../../../packaging/runtime/launcher.js') as {
    parseArgs: (argv: string[]) => { port?: string; host?: string; dataDir?: string };
    sqliteUrl: (file: string) => string;
    ensureSecret: (dataDir: string) => string;
    listMigrationNames: (migrationsDir: string) => string[];
    hasPendingMigrations: (dbFile: string, migrationsDir: string) => boolean;
};

describe('package launcher', () => {
    it('解析长短参数和等号写法', () => {
        expect(launcher.parseArgs(['--port', '8080', '-H', '127.0.0.1', '--data-dir=/srv/data'])).toEqual({
            port: '8080',
            host: '127.0.0.1',
            dataDir: '/srv/data',
        });
        expect(launcher.parseArgs(['-p=3001', '-d', 'data'])).toEqual({ port: '3001', dataDir: 'data' });
    });

    it('忽略未知参数', () => {
        expect(launcher.parseArgs(['--verbose', 'start'])).toEqual({});
    });

    it('SQLite 地址使用正斜杠', () => {
        const file = ['data', 'wrong-notebook.db'].join(path.sep);
        expect(launcher.sqliteUrl(file)).toBe('file:data/wrong-notebook.db');
    });

    it('会话密钥首次生成后保持不变，空文件会被重新生成', () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'launcher-secret-'));
        try {
            const first = launcher.ensureSecret(dir);
            expect(first).toMatch(/^[A-Za-z0-9+/]{43}=$/);
            expect(launcher.ensureSecret(dir)).toBe(first);

            fs.writeFileSync(path.join(dir, '.nextauth_secret'), '');
            const regenerated = launcher.ensureSecret(dir);
            expect(regenerated).not.toBe('');
            expect(fs.readFileSync(path.join(dir, '.nextauth_secret'), 'utf8')).toBe(regenerated);
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    });

    it('仅在缺少迁移、存在未完成记录或新增迁移目录时返回需要迁移', () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'launcher-migrations-'));
        const migDir = path.join(dir, 'migrations');
        const dbFile = path.join(dir, 'test.db');
        try {
            fs.mkdirSync(path.join(migDir, '20260101_init'), { recursive: true });
            fs.writeFileSync(path.join(migDir, '20260101_init', 'migration.sql'), '-- init');
            fs.writeFileSync(path.join(migDir, 'migration_lock.toml'), 'provider = "sqlite"\n');

            expect(launcher.listMigrationNames(migDir)).toEqual(['20260101_init']);
            // 数据库不存在或为空文件时需要执行迁移
            expect(launcher.hasPendingMigrations(dbFile, migDir)).toBe(true);

            const db = new DatabaseSync(dbFile);
            db.exec(`
                CREATE TABLE _prisma_migrations (
                    id TEXT PRIMARY KEY,
                    migration_name TEXT NOT NULL,
                    finished_at TEXT,
                    rolled_back_at TEXT
                );
            `);
            db.prepare('INSERT INTO _prisma_migrations (id, migration_name, finished_at, rolled_back_at) VALUES (?, ?, ?, ?)')
                .run('1', '20260101_init', '2026-01-01T00:00:00Z', null);
            db.close();

            // 全部迁移均已完成时直接跳过
            expect(launcher.hasPendingMigrations(dbFile, migDir)).toBe(false);

            // 新增迁移目录后需要重新迁移
            fs.mkdirSync(path.join(migDir, '20260201_next'), { recursive: true });
            fs.writeFileSync(path.join(migDir, '20260201_next', 'migration.sql'), '-- next');
            expect(launcher.hasPendingMigrations(dbFile, migDir)).toBe(true);

            // 若存在未完成迁移记录，同样不能跳过
            const db2 = new DatabaseSync(dbFile);
            db2.prepare('INSERT INTO _prisma_migrations (id, migration_name, finished_at, rolled_back_at) VALUES (?, ?, ?, ?)')
                .run('2', '20260201_next', null, null);
            db2.close();
            expect(launcher.hasPendingMigrations(dbFile, migDir)).toBe(true);
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    });
});
