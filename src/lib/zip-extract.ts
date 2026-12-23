import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const EOCD_SIGNATURE = 0x06054b50;
const CD_HEADER_SIGNATURE = 0x02014b50;
const LOCAL_HEADER_SIGNATURE = 0x04034b50;
const MAX_EOCD_SEARCH = 22 + 65535;
const DEFAULT_MAX_FILE_BYTES = 100 * 1024 * 1024;
const DEFAULT_MAX_TOTAL_BYTES = 450 * 1024 * 1024;

export interface ZipExtractOptions {
    /** 过滤需要解压的条目（接收规范化后的相对路径，返回 true 才解压） */
    filter?: (entryPath: string) => boolean;
    /** 解压时重映射输出相对路径（返回 null 表示跳过） */
    mapPath?: (entryPath: string) => string | null;
    /** 单个文件解压大小上限（字节） */
    maxFileBytes?: number;
    /** 总解压大小上限（字节） */
    maxTotalBytes?: number;
    /** 解压进度回调（已处理文件数，总文件数） */
    onProgress?: (done: number, total: number) => void;
}

export interface ZipExtractResult {
    extractedFiles: number;
    totalBytes: number;
}

interface CentralEntry {
    name: string;
    method: number;
    compressedSize: number;
    uncompressedSize: number;
    localHeaderOffset: number;
    isDirectory: boolean;
    isSymlink: boolean;
}

function normalizeEntryName(rawName: string): string | null {
    const unified = rawName.replace(/\\/g, '/').replace(/^\.\//, '');
    if (!unified || unified.startsWith('/') || /^[A-Za-z]:/.test(unified) || unified.includes('\0')) {
        return null;
    }
    const parts = unified.split('/');
    if (parts.some((p) => p === '..')) {
        return null;
    }
    return parts.filter(Boolean).join('/');
}

function findEocdOffset(fd: number, fileSize: number): number {
    const searchLen = Math.min(fileSize, MAX_EOCD_SEARCH);
    const tail = Buffer.alloc(searchLen);
    fs.readSync(fd, tail, 0, searchLen, fileSize - searchLen);
    for (let i = searchLen - 22; i >= 0; i--) {
        if (tail.readUInt32LE(i) === EOCD_SIGNATURE) {
            return fileSize - searchLen + i;
        }
    }
    throw new Error('INVALID_ZIP_EOCD');
}

function readExact(fd: number, length: number, position: number): Buffer {
    const buf = Buffer.alloc(length);
    let offset = 0;
    while (offset < length) {
        const read = fs.readSync(fd, buf, offset, length - offset, position + offset);
        if (read <= 0) {
            throw new Error('UNEXPECTED_ZIP_EOF');
        }
        offset += read;
    }
    return buf;
}

function parseCentralDirectory(fd: number, eocdOffset: number): CentralEntry[] {
    const eocd = readExact(fd, 22, eocdOffset);
    const totalEntries = eocd.readUInt16LE(10);
    const cdSize = eocd.readUInt32LE(12);
    const cdOffset = eocd.readUInt32LE(16);

    if (totalEntries === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
        throw new Error('UNSUPPORTED_ZIP64');
    }

    const cdBuf = readExact(fd, cdSize, cdOffset);
    const entries: CentralEntry[] = [];
    let cursor = 0;

    for (let i = 0; i < totalEntries; i++) {
        if (cursor + 46 > cdBuf.length || cdBuf.readUInt32LE(cursor) !== CD_HEADER_SIGNATURE) {
            throw new Error('INVALID_ZIP_CENTRAL_DIR');
        }
        const method = cdBuf.readUInt16LE(cursor + 10);
        const compressedSize = cdBuf.readUInt32LE(cursor + 20);
        const uncompressedSize = cdBuf.readUInt32LE(cursor + 24);
        const nameLen = cdBuf.readUInt16LE(cursor + 28);
        const extraLen = cdBuf.readUInt16LE(cursor + 30);
        const commentLen = cdBuf.readUInt16LE(cursor + 32);
        const externalAttrs = cdBuf.readUInt32LE(cursor + 38);
        const localHeaderOffset = cdBuf.readUInt32LE(cursor + 42);
        const rawName = cdBuf.toString('utf8', cursor + 46, cursor + 46 + nameLen);
        cursor += 46 + nameLen + extraLen + commentLen;

        const isDirectory = rawName.endsWith('/') || rawName.endsWith('\\');
        const isSymlink = ((externalAttrs >>> 16) & 0o170000) === 0o120000;
        const normalized = normalizeEntryName(rawName);
        if (!normalized) continue;

        entries.push({
            name: normalized,
            method,
            compressedSize,
            uncompressedSize,
            localHeaderOffset,
            isDirectory,
            isSymlink,
        });
    }

    return entries;
}

/**
 * 轻量跨平台 ZIP 解压工具（零外部依赖，基于 node:zlib 与 Central Directory 解析）。
 * 内置路径穿越（Zip Slip）与解压炸弹（Zip Bomb）防护。
 */
export function extractZipFile(zipPath: string, destDir: string, options: ZipExtractOptions = {}): ZipExtractResult {
    const maxFileBytes = options.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES;
    const maxTotalBytes = options.maxTotalBytes ?? DEFAULT_MAX_TOTAL_BYTES;
    const resolvedDest = path.resolve(destDir);
    fs.mkdirSync(resolvedDest, { recursive: true });

    const stat = fs.statSync(zipPath);
    const fd = fs.openSync(zipPath, 'r');
    try {
        const eocdOffset = findEocdOffset(fd, stat.size);
        const allEntries = parseCentralDirectory(fd, eocdOffset);
        const selected = allEntries.filter((entry) => {
            if (entry.isDirectory || entry.isSymlink) return false;
            return options.filter ? options.filter(entry.name) : true;
        });

        let extractedFiles = 0;
        let totalBytes = 0;

        for (const entry of selected) {
            const mapped = options.mapPath ? options.mapPath(entry.name) : entry.name;
            if (!mapped) continue;
            const safeRel = normalizeEntryName(mapped);
            if (!safeRel) continue;

            if (entry.uncompressedSize > maxFileBytes) {
                throw new Error('ZIP_ENTRY_TOO_LARGE');
            }
            if (totalBytes + entry.uncompressedSize > maxTotalBytes) {
                throw new Error('ZIP_TOTAL_TOO_LARGE');
            }

            const outPath = path.resolve(resolvedDest, safeRel);
            if (!outPath.startsWith(resolvedDest + path.sep)) {
                throw new Error('ZIP_PATH_TRAVERSAL');
            }

            const localHeader = readExact(fd, 30, entry.localHeaderOffset);
            if (localHeader.readUInt32LE(0) !== LOCAL_HEADER_SIGNATURE) {
                throw new Error('INVALID_ZIP_LOCAL_HEADER');
            }
            const localNameLen = localHeader.readUInt16LE(26);
            const localExtraLen = localHeader.readUInt16LE(28);
            const dataOffset = entry.localHeaderOffset + 30 + localNameLen + localExtraLen;
            const compressed = readExact(fd, entry.compressedSize, dataOffset);

            let content: Buffer;
            if (entry.method === 0) {
                content = compressed;
            } else if (entry.method === 8) {
                content = zlib.inflateRawSync(compressed, { maxOutputLength: maxFileBytes });
            } else {
                throw new Error(`UNSUPPORTED_ZIP_METHOD_${entry.method}`);
            }

            totalBytes += content.length;
            if (totalBytes > maxTotalBytes) {
                throw new Error('ZIP_TOTAL_TOO_LARGE');
            }

            fs.mkdirSync(path.dirname(outPath), { recursive: true });
            fs.writeFileSync(outPath, content);
            extractedFiles++;
            options.onProgress?.(extractedFiles, selected.length);
        }

        return { extractedFiles, totalBytes };
    } finally {
        fs.closeSync(fd);
    }
}
