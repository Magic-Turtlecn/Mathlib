import { describe, expect, it, vi } from 'vitest';
import { parseGeogebraCommands, runGeogebraCommands } from '@/lib/geogebra-commands';
import type { GgbApi } from '@/lib/geogebra-loader';

describe('geogebra-commands 工具', () => {
    it('兼容解析 JSON 数组、换行文本与字符串数组并跳过注释', () => {
        expect(parseGeogebraCommands('["A=(0,0)", "// comment", "B=(4,0)"]')).toEqual([
            'A=(0,0)',
            'B=(4,0)',
        ]);
        expect(parseGeogebraCommands('A=(0,0)\n// ignore\nB=(2,3)\n')).toEqual([
            'A=(0,0)',
            'B=(2,3)',
        ]);
        expect(parseGeogebraCommands(['C=(1,1)', '   '])).toEqual(['C=(1,1)']);
        expect(parseGeogebraCommands(null)).toEqual([]);
    });

    it('安全执行普通命令与 API 调用，准确统计成功与失败条数', () => {
        const setAxesVisible = vi.fn();
        const api: GgbApi = {
            evalCommand: vi.fn((cmd) => !cmd.includes('BAD')),
            setSize: vi.fn(),
            resetConstruction: vi.fn(),
            setAxesVisible,
        };

        const result = runGeogebraCommands(api, [
            'A=(0,0)',
            'setAxesVisible(false, false)',
            'BAD_CMD(1)',
            'alert("<script>")',
        ]);

        expect(api.evalCommand).toHaveBeenCalledWith('A=(0,0)');
        expect(setAxesVisible).toHaveBeenCalledWith(false, false);
        expect(result.total).toBe(4);
        expect(result.succeeded).toBe(2);
        expect(result.failed).toEqual(['BAD_CMD(1)', 'alert("<script>")']);
    });
});
