import { frontendLogger } from './frontend-logger';
import type { GgbApi } from './geogebra-loader';

const API_PREFIXES = [
    'setcoordsystem', 'setaxesvisible', 'setgridvisible', 'setcolor',
    'setlinethickness', 'setlinestyle', 'setpointsize', 'setpointstyle',
    'setlabelvisible', 'setcaption', 'setvisible', 'setfilling',
    'setvalue', 'setfixed', 'setbackgroundcolor',
];

function isApiCall(cmd: string): boolean {
    const lower = cmd.toLowerCase().trim();
    return API_PREFIXES.some((prefix) => lower.startsWith(`${prefix}(`));
}

function parseApiArgs(cmd: string): { methodName: string; args: unknown[] } | null {
    const match = cmd.match(/^(\w+)\(([\s\S]+)\)$/);
    if (!match) return null;
    try {
        const argsStr = match[2].trim();
        if (argsStr.startsWith('[') && argsStr.endsWith(']')) {
            return { methodName: match[1], args: JSON.parse(argsStr) as unknown[] };
        }
        if (/^-?\d+(\.\d+)?$/.test(argsStr)) {
            return { methodName: match[1], args: [Number(argsStr)] };
        }
        if (argsStr === 'true' || argsStr === 'false') {
            return { methodName: match[1], args: [argsStr === 'true'] };
        }
        if (
            (argsStr.startsWith('"') && argsStr.endsWith('"')) ||
            (argsStr.startsWith("'") && argsStr.endsWith("'"))
        ) {
            return { methodName: match[1], args: [argsStr.slice(1, -1)] };
        }
        const parts = argsStr.split(',').map((s) => s.trim());
        const parsed: unknown[] = parts.map((p) => {
            if (/^-?\d+(\.\d+)?$/.test(p)) return Number(p);
            if (p === 'true' || p === 'false') return p === 'true';
            if (
                (p.startsWith('"') && p.endsWith('"')) ||
                (p.startsWith("'") && p.endsWith("'"))
            ) {
                return p.slice(1, -1);
            }
            return p;
        });
        return { methodName: match[1], args: parsed };
    } catch {
        return null;
    }
}

/** 解析 GeoGebra 命令列表（支持 JSON 字符串数组、换行分隔文本或字符串数组） */
export function parseGeogebraCommands(raw: string | string[] | null | undefined): string[] {
    if (!raw) return [];
    if (Array.isArray(raw)) {
        return raw
            .filter((item): item is string => typeof item === 'string')
            .map((c) => c.trim())
            .filter((c) => c && !c.startsWith('//'));
    }
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
        try {
            const parsed: unknown = JSON.parse(trimmed);
            if (Array.isArray(parsed)) {
                return parsed
                    .filter((item): item is string => typeof item === 'string')
                    .map((c) => c.trim())
                    .filter((c) => c && !c.startsWith('//'));
            }
        } catch {
            // 非合法 JSON 时按换行文本解析
        }
    }
    return trimmed
        .split('\n')
        .map((c) => c.trim())
        .filter((c) => c && !c.startsWith('//'));
}

export interface RunGeogebraCommandsResult {
    total: number;
    succeeded: number;
    failed: string[];
}

/** 在 GeoGebra Applet 上安全执行一组命令并返回执行统计 */
export function runGeogebraCommands(api: GgbApi, commands: string[]): RunGeogebraCommandsResult {
    let succeeded = 0;
    const failed: string[] = [];

    for (const cmd of commands) {
        try {
            if (isApiCall(cmd)) {
                const parsed = parseApiArgs(cmd);
                const method = parsed ? api[parsed.methodName] : undefined;
                if (parsed && typeof method === 'function') {
                    method.apply(api, parsed.args);
                    succeeded++;
                } else {
                    failed.push(cmd);
                }
            } else {
                const sanitized = cmd.trim();
                if (sanitized && !/[<>'"]/.test(sanitized)) {
                    const ok = api.evalCommand(sanitized);
                    if (ok === false) {
                        failed.push(cmd);
                    } else {
                        succeeded++;
                    }
                } else {
                    frontendLogger.warn('[GGB]', 'Blocked potentially unsafe command', {
                        command: cmd.substring(0, 50),
                    });
                    failed.push(cmd);
                }
            }
        } catch (err) {
            frontendLogger.warn('[GGB]', 'Command failed', { command: cmd, error: err });
            failed.push(cmd);
        }
    }

    return { total: commands.length, succeeded, failed };
}
