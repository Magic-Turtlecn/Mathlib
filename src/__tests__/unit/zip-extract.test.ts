// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { extractZipFile } from '@/lib/zip-extract';

const tempDirs: string[] = [];

function createTempDir(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mathlib-zip-test-'));
    tempDirs.push(dir);
    return dir;
}

/** 构造最小合法 ZIP 字节（支持 STORE / DEFLATE） */
function buildZip(entries: Array<{ name: string; content: string; method?: 0 | 8 }>): Buffer {
    const localParts: Buffer[] = [];
    const centralParts: Buffer[] = [];
    let offset = 0;

    for (const entry of entries) {
        const nameBuf = Buffer.from(entry.name, 'utf8');
        const rawBuf = Buffer.from(entry.content, 'utf8');
        const method = entry.method ?? 8;
        const dataBuf = method === 8 ? zlib.deflateRawSync(rawBuf) : rawBuf;

        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(20, 4);
        local.writeUInt16LE(0, 6);
        local.writeUInt16LE(method, 8);
        local.writeUInt32LE(0, 14);
        local.writeUInt32LE(dataBuf.length, 18);
        local.writeUInt32LE(rawBuf.length, 22);
        local.writeUInt16LE(nameBuf.length, 26);
        local.writeUInt16LE(0, 28);
        localParts.push(local, nameBuf, dataBuf);

        const central = Buffer.alloc(46);
        central.writeUInt32LE(0x02014b50, 0);
        central.writeUInt16LE(20, 4);
        central.writeUInt16LE(20, 6);
        central.writeUInt16LE(0, 8);
        central.writeUInt16LE(method, 10);
        central.writeUInt32LE(0, 16);
        central.writeUInt32LE(dataBuf.length, 20);
        central.writeUInt32LE(rawBuf.length, 24);
        central.writeUInt16LE(nameBuf.length, 28);
        central.writeUInt16LE(0, 30);
        central.writeUInt16LE(0, 32);
        central.writeUInt16LE(0, 34);
        central.writeUInt16LE(0, 36);
        central.writeUInt32LE(0, 38);
        central.writeUInt32LE(offset, 42);
        centralParts.push(central, nameBuf);

        offset += local.length + nameBuf.length + dataBuf.length;
    }

    const cdBuf = Buffer.concat(centralParts);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(entries.length, 8);
    eocd.writeUInt16LE(entries.length, 10);
    eocd.writeUInt32LE(cdBuf.length, 12);
    eocd.writeUInt32LE(offset, 16);
    eocd.writeUInt16LE(0, 20);

    return Buffer.concat([...localParts, cdBuf, eocd]);
}

afterEach(() => {
    while (tempDirs.length > 0) {
        const dir = tempDirs.pop();
        if (dir) fs.rmSync(dir, { recursive: true, force: true });
    }
});

describe('extractZipFile', () => {
    it('支持 STORE 与 DEFLATE 解压并正确重映射路径', () => {
        const dir = createTempDir();
        const zipPath = path.join(dir, 'sample.zip');
        const outDir = path.join(dir, 'out');
        fs.writeFileSync(
            zipPath,
            buildZip([
                { name: 'GeoGebra/deployggb.js', content: 'console.log("ok");', method: 8 },
                { name: 'GeoGebra/HTML5/5.0/web3d/info.txt', content: 'hello', method: 0 },
                { name: 'GeoGebra/docs/ignore.md', content: 'skip', method: 8 },
            ])
        );

        const result = extractZipFile(zipPath, outDir, {
            filter: (p) => !p.includes('/docs/'),
            mapPath: (p) => p.replace(/^GeoGebra\//, ''),
        });

        expect(result.extractedFiles).toBe(2);
        expect(fs.readFileSync(path.join(outDir, 'deployggb.js'), 'utf8')).toBe('console.log("ok");');
        expect(fs.readFileSync(path.join(outDir, 'HTML5/5.0/web3d/info.txt'), 'utf8')).toBe('hello');
        expect(fs.existsSync(path.join(outDir, 'docs/ignore.md'))).toBe(false);
    });

    it('拒绝包含路径穿越（..）的条目', () => {
        const dir = createTempDir();
        const zipPath = path.join(dir, 'evil.zip');
        const outDir = path.join(dir, 'out');
        fs.writeFileSync(
            zipPath,
            buildZip([{ name: '../escaped.txt', content: 'nope', method: 0 }])
        );

        const result = extractZipFile(zipPath, outDir);
        expect(result.extractedFiles).toBe(0);
        expect(fs.existsSync(path.join(dir, 'escaped.txt'))).toBe(false);
    });

    it('超过单文件限制时抛出异常', () => {
        const dir = createTempDir();
        const zipPath = path.join(dir, 'big.zip');
        const outDir = path.join(dir, 'out');
        fs.writeFileSync(zipPath, buildZip([{ name: 'a.txt', content: 'x'.repeat(200), method: 8 }]));

        expect(() => extractZipFile(zipPath, outDir, { maxFileBytes: 50 })).toThrow('ZIP_ENTRY_TOO_LARGE');
    });
});
