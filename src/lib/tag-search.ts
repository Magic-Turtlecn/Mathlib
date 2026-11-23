/**
 * 知识点标签搜索与模糊匹配工具
 */

export interface TagTreeNode {
    id: string;
    name: string;
    code: string | null;
    isSystem: boolean;
    children: TagTreeNode[];
}

export interface TagStatItem {
    tag: string;
    count: number;
}

export interface FlattenedTag {
    id: string;
    name: string;
    path: string[];
    pathString: string;
    isSystem: boolean;
    count?: number;
}

/**
 * 知识点模糊匹配算法：
 * 1. 忽略大小写与前后空格
 * 2. 支持空格多词匹配（每个分词都需匹配）
 * 3. 优先连续子串匹配
 * 4. 其次子序列字符顺序匹配（如 "勾股" 匹配 "勾股定理"，"全等SAS" 匹配 "全等三角形的判定 (SAS)"）
 */
export function fuzzyMatchTag(target: string, query: string): boolean {
    const t = target.toLowerCase().trim();
    const q = query.toLowerCase().trim();
    if (!q) return true;

    // 多词联合匹配（以空格分词，各词均需命中）
    const words = q.split(/\s+/).filter(Boolean);
    if (words.length > 1) {
        return words.every(word => fuzzyMatchTag(target, word));
    }

    // 1. 直接包含连续子串
    if (t.includes(q)) return true;

    // 2. 字母数字或汉字子序列顺序匹配（允许跨字符）
    let qIdx = 0;
    for (let i = 0; i < t.length && qIdx < q.length; i++) {
        if (t[i] === q[qIdx]) {
            qIdx++;
        }
    }
    return qIdx === q.length;
}

/**
 * 将多层级的知识点树拍平为包含完整路径的列表
 */
export function flattenTagTree(tree: TagTreeNode[], stats: TagStatItem[] = []): FlattenedTag[] {
    const result: FlattenedTag[] = [];
    const statMap = new Map(stats.map(s => [s.tag, s.count]));

    const traverse = (node: TagTreeNode, currentPath: string[]) => {
        const hasChildren = node.children && node.children.length > 0;
        if (!hasChildren) {
            // 叶子知识点
            result.push({
                id: node.id,
                name: node.name,
                path: currentPath,
                pathString: currentPath.join(" > "),
                isSystem: node.isSystem,
                count: statMap.get(node.name),
            });
        } else {
            node.children.forEach(child => traverse(child, [...currentPath, node.name]));
        }
    };

    tree.forEach(gradeNode => traverse(gradeNode, []));
    return result;
}

/**
 * 过滤拍平后的知识点列表（匹配名称或路径）
 */
export function filterFlattenedTags(tags: FlattenedTag[], query: string): FlattenedTag[] {
    const trimmed = query.trim();
    if (!trimmed) return tags;

    return tags.filter(tag => {
        // 匹配知识点自身名称或所在章节路径
        return fuzzyMatchTag(tag.name, trimmed) || fuzzyMatchTag(tag.pathString, trimmed);
    });
}

/**
 * 过滤树结构，保留自身命中或子孙命中的节点
 */
export function filterTagTree(nodes: TagTreeNode[], query: string): TagTreeNode[] {
    const trimmed = query.trim();
    if (!trimmed) return nodes;

    const filtered: TagTreeNode[] = [];

    for (const node of nodes) {
        const nameMatches = fuzzyMatchTag(node.name, trimmed);
        const filteredChildren = filterTagTree(node.children, trimmed);

        if (nameMatches || filteredChildren.length > 0) {
            filtered.push({
                ...node,
                children: nameMatches ? node.children : filteredChildren,
            });
        }
    }

    return filtered;
}

/**
 * 递归收集所有包含子节点的 ID，用于在搜索时自动展开树
 */
export function collectExpandableNodeIds(nodes: TagTreeNode[]): Record<string, boolean> {
    const result: Record<string, boolean> = {};

    const traverse = (node: TagTreeNode) => {
        if (node.children && node.children.length > 0) {
            result[node.id] = true;
            node.children.forEach(traverse);
        }
    };

    nodes.forEach(traverse);
    return result;
}
