import { describe, expect, it } from 'vitest';
import {
    fuzzyMatchTag,
    flattenTagTree,
    filterFlattenedTags,
    filterTagTree,
    collectExpandableNodeIds,
    type TagTreeNode,
} from '@/lib/tag-search';

describe('tag-search utils', () => {
    describe('fuzzyMatchTag', () => {
        it('空查询始终匹配', () => {
            expect(fuzzyMatchTag('三角形', '')).toBe(true);
            expect(fuzzyMatchTag('三角形', '   ')).toBe(true);
        });

        it('精确与前缀匹配', () => {
            expect(fuzzyMatchTag('勾股定理的逆定理', '勾股')).toBe(true);
            expect(fuzzyMatchTag('勾股定理的逆定理', '定理')).toBe(true);
            expect(fuzzyMatchTag('勾股定理的逆定理', '逆定理')).toBe(true);
        });

        it('大小写不敏感匹配', () => {
            expect(fuzzyMatchTag('全等三角形的判定 (SAS)', 'sas')).toBe(true);
            expect(fuzzyMatchTag('正切 (tan) 的概念与坡度', 'TAN')).toBe(true);
            expect(fuzzyMatchTag('直角三角形全等判定定理 (HL) 的证明', 'hl')).toBe(true);
        });

        it('子序列容错匹配', () => {
            expect(fuzzyMatchTag('全等三角形的判定 (SAS)', '全等SAS')).toBe(true);
            expect(fuzzyMatchTag('角平分线的概念与计算', '角平分')).toBe(true);
            expect(fuzzyMatchTag('七年级上册', '七上')).toBe(true);
            expect(fuzzyMatchTag('九年级下册', '九下')).toBe(true);
        });

        it('多词联合匹配（空格分隔）', () => {
            expect(fuzzyMatchTag('直角三角形相似判定 (HL/射影定理)', '直角 射影')).toBe(true);
            expect(fuzzyMatchTag('直角三角形相似判定 (HL/射影定理)', '相似 HL')).toBe(true);
            expect(fuzzyMatchTag('直角三角形相似判定 (HL/射影定理)', '直角 圆')).toBe(false);
        });

        it('不匹配情况正确返回 false', () => {
            expect(fuzzyMatchTag('勾股定理', '二次函数')).toBe(false);
        });
    });

    describe('flattenTagTree & filterFlattenedTags', () => {
        const mockTree: TagTreeNode[] = [
            {
                id: 'grade-8-1',
                name: '八年级上',
                code: null,
                isSystem: true,
                children: [
                    {
                        id: 'chap-1',
                        name: '第一章 勾股定理',
                        code: null,
                        isSystem: true,
                        children: [
                            {
                                id: 'tag-1',
                                name: '探索勾股定理',
                                code: null,
                                isSystem: true,
                                children: [],
                            },
                            {
                                id: 'tag-2',
                                name: '勾股定理的逆定理',
                                code: null,
                                isSystem: true,
                                children: [],
                            },
                        ],
                    },
                ],
            },
        ];

        it('能正确拍平并附加路径', () => {
            const flattened = flattenTagTree(mockTree, [{ tag: '探索勾股定理', count: 5 }]);
            expect(flattened).toHaveLength(2);
            expect(flattened[0].name).toBe('探索勾股定理');
            expect(flattened[0].pathString).toBe('八年级上 > 第一章 勾股定理');
            expect(flattened[0].count).toBe(5);
        });

        it('能够按名称或路径进行过滤', () => {
            const flattened = flattenTagTree(mockTree);
            expect(filterFlattenedTags(flattened, '逆定理')).toHaveLength(1);
            expect(filterFlattenedTags(flattened, '逆定理')[0].name).toBe('勾股定理的逆定理');
            // 按路径搜索
            expect(filterFlattenedTags(flattened, '八年级上')).toHaveLength(2);
        });
    });

    describe('filterTagTree & collectExpandableNodeIds', () => {
        const mockTree: TagTreeNode[] = [
            {
                id: 'g1',
                name: '七年级上',
                code: null,
                isSystem: true,
                children: [
                    {
                        id: 'c1',
                        name: '第一章 有理数',
                        code: null,
                        isSystem: true,
                        children: [
                            { id: 't1', name: '相反数', code: null, isSystem: true, children: [] },
                            { id: 't2', name: '绝对值', code: null, isSystem: true, children: [] },
                        ],
                    },
                ],
            },
            {
                id: 'g2',
                name: '八年级上',
                code: null,
                isSystem: true,
                children: [
                    {
                        id: 'c2',
                        name: '第一章 勾股定理',
                        code: null,
                        isSystem: true,
                        children: [
                            { id: 't3', name: '勾股数', code: null, isSystem: true, children: [] },
                        ],
                    },
                ],
            },
        ];

        it('能够过滤出命中分支并保持层级', () => {
            const filtered = filterTagTree(mockTree, '绝对值');
            expect(filtered).toHaveLength(1);
            expect(filtered[0].name).toBe('七年级上');
            expect(filtered[0].children[0].name).toBe('第一章 有理数');
            expect(filtered[0].children[0].children[0].name).toBe('绝对值');
        });

        it('能够收集所有可展开节点 ID', () => {
            const ids = collectExpandableNodeIds(mockTree);
            expect(ids['g1']).toBe(true);
            expect(ids['c1']).toBe(true);
            expect(ids['g2']).toBe(true);
            expect(ids['t1']).toBeUndefined(); // 叶子节点无 children
        });
    });
});
