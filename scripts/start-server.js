#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const STANDALONE = path.join(ROOT, '.next', 'standalone');
const SERVER_JS = path.join(STANDALONE, 'server.js');

if (!fs.existsSync(SERVER_JS)) {
    console.error('\n❌ 未找到生产构建文件，请先执行: npm run build\n');
    process.exit(1);
}

// 确保 static 和 public 资源已同步到 standalone 目录
const staticSrc = path.join(ROOT, '.next', 'static');
const staticDest = path.join(STANDALONE, '.next', 'static');
const publicSrc = path.join(ROOT, 'public');
const publicDest = path.join(STANDALONE, 'public');

if (fs.existsSync(staticSrc) && !fs.existsSync(staticDest)) {
    fs.cpSync(staticSrc, staticDest, { recursive: true, force: true });
}

if (fs.existsSync(publicSrc) && !fs.existsSync(publicDest)) {
    fs.cpSync(publicSrc, publicDest, { recursive: true, force: true });
}

// 启动独立服务端
const port = process.env.PORT || '3000';
const host = process.env.HOSTNAME || '0.0.0.0';

console.log(`\n🚀 启动 Mathlib 生产服务器...`);
console.log(`- 本地访问: http://localhost:${port}`);
console.log(`- 局域网访问: http://${host}:${port}\n`);

const child = spawn(process.execPath, [SERVER_JS], {
    cwd: STANDALONE,
    stdio: 'inherit',
    env: {
        ...process.env,
        PORT: port,
        HOSTNAME: host,
    },
});

child.on('exit', (code) => {
    process.exit(code ?? 0);
});
