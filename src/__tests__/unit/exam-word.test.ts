import { inflateRawSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { examFileName, groupExamQuestionsByType } from '@/lib/exam-print';
import {
    buildExamWordBuffer,
    markdownToDocxBlocks,
    parseSvgDimensions,
    preprocessLatexForDocxMath,
} from '@/lib/exam-word';
import type { ExamPaperDetail } from '@/types/api';

// 最小 1x1 像素白色 PNG，用于测试图片写入 .docx 媒体包
const SAMPLE_PNG_1X1 = Uint8Array.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
    0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
    0xde, 0x00, 0x00, 0x00, 0x0c, 0x49, 0x44, 0x41,
    0x54, 0x08, 0xd7, 0x63, 0xf8, 0xff, 0xff, 0x3f,
    0x00, 0x05, 0xfe, 0x02, 0xfe, 0xdc, 0xcc, 0x59,
    0xe7, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
    0x44, 0xae, 0x42, 0x60, 0x82,
]);

/** 从 ZIP Central Directory 解压所有条目，兼容带 data descriptor 的压缩流 */
function readZipEntries(bytes: Uint8Array): Map<string, Uint8Array> {
    const buf = Buffer.from(bytes);
    const eocdOffset = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    if (eocdOffset === -1) {
        throw new Error('Not a valid ZIP archive');
    }
    const totalEntries = buf.readUInt16LE(eocdOffset + 10);
    let cdOffset = buf.readUInt32LE(eocdOffset + 16);

    const files = new Map<string, Uint8Array>();
    for (let i = 0; i < totalEntries; i += 1) {
        if (buf.readUInt32LE(cdOffset) !== 0x02014b50) break;
        const compressionMethod = buf.readUInt16LE(cdOffset + 10);
        const compressedSize = buf.readUInt32LE(cdOffset + 20);
        const fileNameLen = buf.readUInt16LE(cdOffset + 28);
        const extraLen = buf.readUInt16LE(cdOffset + 30);
        const commentLen = buf.readUInt16LE(cdOffset + 32);
        const localHeaderOffset = buf.readUInt32LE(cdOffset + 42);

        const name = buf.toString('utf8', cdOffset + 46, cdOffset + 46 + fileNameLen);
        const localNameLen = buf.readUInt16LE(localHeaderOffset + 26);
        const localExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
        const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
        const compressed = buf.subarray(dataStart, dataStart + compressedSize);

        const content = compressionMethod === 8 ? inflateRawSync(compressed) : compressed;
        files.set(name, new Uint8Array(content));
        cdOffset += 46 + fileNameLen + extraLen + commentLen;
    }
    return files;
}

const SAMPLE_PAPER: ExamPaperDetail = {
    id: 'paper_1',
    title: '八年级期中几何专题练习/测试:A',
    status: 'ready',
    scope: 'all',
    difficulty: 'medium',
    requestedCount: 3,
    resultsRecordedAt: null,
    createdAt: '2026-11-26T00:00:00.000Z',
    questions: [
        {
            id: 'q1',
            order: 1,
            errorItemId: 'err1',
            sourceShortId: 'CH1001',
            questionType: 'choice',
            status: 'ready',
            questionText: '已知 $\\triangle ABC \\cong \\triangle DEF$，若 $\\angle A = 30^\\circ$，则 $\\angle D$ 的度数为（  ）',
            answerText: 'B',
            analysis: '由全等三角形对应角相等可得 $\\angle D = \\angle A = 30^\\circ$。',
            figureSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80"><polygon points="10,70 60,10 110,70" fill="none" stroke="black"/></svg>',
            options: JSON.stringify([
                { label: 'A', text: '$20^\\circ$' },
                { label: 'B', text: '$30^\\circ$', figureSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 60"><circle cx="30" cy="30" r="20" fill="none" stroke="black"/></svg>' },
                { label: 'C', text: '$45^\\circ$' },
                { label: 'D', text: '$60^\\circ$' },
            ]),
            error: null,
            notebookName: '八上几何',
            attempts: [],
        },
        {
            id: 'q2',
            order: 2,
            errorItemId: 'err2',
            sourceShortId: 'FI2002',
            questionType: 'fill_in',
            status: 'ready',
            questionText: '计算：$$\\frac{1}{2} + \\sqrt{9} = \\underline{\\quad}$$',
            answerText: '$\\frac{7}{2}$',
            analysis: '$\\sqrt{9}=3$，故 $\\frac{1}{2}+3=\\frac{7}{2}$。',
            figureSvg: null,
            options: null,
            error: null,
            notebookName: '八上实数',
            attempts: [],
        },
        {
            id: 'q3',
            order: 3,
            errorItemId: 'err3',
            sourceShortId: 'SO3003',
            questionType: 'solution',
            status: 'ready',
            questionText: '下表为某函数对应值：\n\n| $x$ | 1 | 2 |\n| --- | --- | --- |\n| $y$ | 3 | 5 |\n\n求函数解析式，并测试怪异公式 $\\nonexistentcommand{abc}$。',
            answerText: '$y = 2x + 1$',
            analysis: '**待定系数法**：代入两点求解斜率 $k=2$。',
            figureSvg: null,
            options: null,
            error: null,
            notebookName: '一次函数',
            attempts: [],
        },
        {
            id: 'q4',
            order: 4,
            errorItemId: 'err4',
            sourceShortId: 'FA4004',
            questionType: 'solution',
            status: 'failed',
            questionText: '不应出现的失败题',
            answerText: null,
            analysis: null,
            error: 'timeout',
            notebookName: null,
            attempts: [],
        },
    ],
};

describe('exam-word Word 导出工具', () => {
    it('examFileName 按扩展名清洗非法文件名字符并保持向后兼容', () => {
        expect(examFileName('八年级/测试:试卷')).toBe('八年级_测试_试卷.html');
        expect(examFileName('八年级/测试:试卷', 'docx')).toBe('八年级_测试_试卷.docx');
        expect(examFileName('***', '.docx')).toBe('_.docx');
        expect(examFileName('')).toBe('exam.html');
    });

    it('groupExamQuestionsByType 将题目按选择/填空/解答排序并统计数量', () => {
        const ready = SAMPLE_PAPER.questions.filter((q) => q.status === 'ready');
        const groups = groupExamQuestionsByType(ready);
        expect(groups.map((g) => g.title)).toEqual([
            '一、单项选择题（共 1 题）',
            '二、填空题（共 1 题）',
            '三、解答题（共 1 题）',
        ]);
    });

    it('parseSvgDimensions 正确解析 viewBox、width/height 属性与默认值', () => {
        expect(parseSvgDimensions('<svg viewBox="0 0 240 160"><line /></svg>')).toEqual({ width: 240, height: 160 });
        expect(parseSvgDimensions('<svg width="320px" height="180"><circle /></svg>')).toEqual({ width: 320, height: 180 });
        expect(parseSvgDimensions('<svg><circle /></svg>')).toEqual({ width: 300, height: 200 });
    });

    it('preprocessLatexForDocxMath 兼容 \\degree 与排版修饰命令', () => {
        expect(preprocessLatexForDocxMath('60\\degree')).toBe('60^\\circ');
        expect(preprocessLatexForDocxMath('\\displaystyle \\lim\\limits_{x}')).toBe('\\lim_{x}');
    });

    it('markdownToDocxBlocks 支持标题、列表、表格、块级公式与换行', () => {
        const blocks = markdownToDocxBlocks('### 小标题\n- 第一项\n1. 第二项\n> 提示文字\n\n$$a^2+b^2=c^2$$');
        expect(blocks.length).toBe(5);
    });

    it('buildExamWordBuffer 生成合法 .docx，包含原生 OMML 公式、栅格配图与分页答案', async () => {
        const mockRasterizer = vi.fn(async (_svg: string, maxW: number, maxH: number) => ({
            data: SAMPLE_PNG_1X1,
            width: Math.min(maxW, 160),
            height: Math.min(maxH, 100),
        }));

        const bytes = await buildExamWordBuffer(SAMPLE_PAPER, {
            includeAnswers: true,
            svgRasterizer: mockRasterizer,
        });

        expect(bytes[0]).toBe(0x50); // 'P'
        expect(bytes[1]).toBe(0x4b); // 'K'

        // 题干 1 张图 + 选项 B 1 张图 = 共调用 2 次栅格化
        expect(mockRasterizer).toHaveBeenCalledTimes(2);

        const entries = readZipEntries(bytes);
        expect(entries.has('[Content_Types].xml')).toBe(true);
        expect(entries.has('word/document.xml')).toBe(true);

        const mediaFiles = Array.from(entries.keys()).filter((name) => name.startsWith('word/media/'));
        expect(mediaFiles.length).toBeGreaterThanOrEqual(1);

        const docXml = Buffer.from(entries.get('word/document.xml')!).toString('utf8');
        // 题目配图 + 选项 B 配图共插入 2 处图片引用（docx 会对相同图片内容去重）
        expect(docXml.match(/<pic:pic[\s>]/g)?.length).toBe(2);
        expect(docXml).toContain(SAMPLE_PAPER.title);
        expect(docXml).toContain('一、单项选择题（共 1 题）');
        expect(docXml).toContain('二、填空题（共 1 题）');
        expect(docXml).toContain('三、解答题（共 1 题）');
        expect(docXml).toContain('CH1001');
        expect(docXml).toContain('参考答案与解析');
        expect(docXml).toContain('<w:br w:type="page"/>');
        // 原生 Word 公式标签
        expect(docXml).toContain('<m:oMath>');
        expect(docXml).toContain('<m:f>');
        // 无法转 OMML 的怪异公式优雅降级为纯文本保留
        expect(docXml).toContain('\\nonexistentcommand{abc}');
        // 状态为 failed 的题目不得出现在 Word 文档中
        expect(docXml).not.toContain('不应出现的失败题');
    });

    it('includeAnswers 为 false 时不导出答案页分页符与答案内容', async () => {
        const bytes = await buildExamWordBuffer(SAMPLE_PAPER, {
            includeAnswers: false,
            svgRasterizer: async () => null,
        });
        const entries = readZipEntries(bytes);
        const docXml = Buffer.from(entries.get('word/document.xml')!).toString('utf8');

        expect(docXml).not.toContain('参考答案与解析');
        expect(docXml).not.toContain('待定系数法');
        expect(docXml).not.toContain('<w:br w:type="page"/>');
    });
});
