/**
 * 安卓 versionCode 必须随版本单调递增：
 *   支持语义化版本号（如 v1.0, 1.0, 1.0.0）与历史日历版本号（如 2026.10.22, 2026.10.22-1）
 */
export function androidVersionCode(version) {
    const str = String(version).trim();
    // 兼容历史日历版本号形如 2026.10.22 或 2026.10.22-1
    const calMatch = /^v?(\d{4})\.(\d{1,2})\.(\d{1,2})(?:-(\d+))?/.exec(str);
    if (calMatch) {
        const [, year, month, day, seq] = calMatch;
        if (seq !== undefined && (Number(seq) < 1 || Number(seq) > 98)) {
            throw new Error(`预览版序号需在 1–98 之间：${version}`);
        }
        const n = seq === undefined ? 99 : Number(seq);
        return Number(year) * 1_000_000 + Number(month) * 10_000 + Number(day) * 100 + n;
    }

    // 支持语义化版本号形如 v1.0, 1.0, 1.0.0, 1.0-1
    const semMatch = /^v?(\d+)\.(\d+)(?:\.(\d+))?(?:-(\d+))?/.exec(str);
    if (semMatch) {
        const [, major, minor, patch = '0', seq] = semMatch;
        if (seq !== undefined && (Number(seq) < 1 || Number(seq) > 98)) {
            throw new Error(`预览版序号需在 1–98 之间：${version}`);
        }
        const n = seq === undefined ? 99 : Number(seq);
        // 基数设为 2030000000，确保高于历史日历版本号（2026xxxxxx），且不超过 Android 上限 2147483647
        return 2_030_000_000 + (Number(major) * 10_000 + Number(minor) * 100 + Number(patch)) * 100 + n;
    }

    throw new Error(`无法从版本号 ${version} 计算安卓 versionCode，需形如 v1.0 或 2026.10.22`);
}
