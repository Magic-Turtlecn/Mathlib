/** 题目的知识点：优先取标签关联，回退到旧的 knowledgePoints JSON 字段 */
export function getItemTags(item: { tags?: { name: string }[] | null; knowledgePoints?: string | null }): string[] {
    if (item.tags && item.tags.length > 0) {
        return item.tags.map((tag) => tag.name);
    }
    if (!item.knowledgePoints) return [];
    try {
        const parsed: unknown = JSON.parse(item.knowledgePoints);
        return Array.isArray(parsed) ? parsed.filter((tag): tag is string => typeof tag === "string") : [];
    } catch {
        return [];
    }
}

/** 将用户录入时附加的自定义标签与原知识点列表合并去重 */
export function mergeKnowledgeTags(base: string[], custom?: string[]): string[] {
    const cleanedCustom = (custom || []).map((t) => t.trim()).filter(Boolean);
    if (cleanedCustom.length === 0) return base;
    const seen = new Set<string>();
    const merged: string[] = [];
    for (const tag of [...base, ...cleanedCustom]) {
        const trimmed = tag.trim();
        if (trimmed && !seen.has(trimmed)) {
            seen.add(trimmed);
            merged.push(trimmed);
        }
    }
    return merged;
}
