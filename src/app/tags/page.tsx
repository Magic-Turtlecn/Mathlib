"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePageTitle } from "@/lib/page-title";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TrendingUp, Plus, Trash2, ChevronDown, ChevronRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiClient } from "@/lib/api-client";
import { TagStats, TagStatsResponse } from "@/types/api";
import { toast, confirmDialog } from "@/lib/feedback";
import { frontendLogger } from "@/lib/frontend-logger";
import { getErrorMessage } from "@/lib/error-message";
import { TagSearchBar } from "@/components/tags/tag-search-bar";
import { TagSearchResults } from "@/components/tags/tag-search-results";
import { TagQuestionsDialog } from "@/components/tags/tag-questions-dialog";
import {
    flattenTagTree,
    filterFlattenedTags,
    filterTagTree,
    fuzzyMatchTag,
    type TagTreeNode,
} from "@/lib/tag-search";

// 学科配置（知识点体系只保留数学）
const SUBJECTS = [
    { key: 'math', name: '数学' },
] as const;

type SubjectKey = typeof SUBJECTS[number]['key'];

export default function TagsPage() {
    const { t } = useLanguage();
    usePageTitle(t.tags.title);
    const [stats, setStats] = useState<TagStats[]>([]);
    const [typeStats, setTypeStats] = useState<{ choice: number; fill_in: number; solution: number; total: number } | null>(null);
    const [loading, setLoading] = useState(true);

    // 标签数据 (按学科) - null 表示未加载，[] 表示已加载但无数据
    const [tagsBySubject, setTagsBySubject] = useState<Record<SubjectKey, TagTreeNode[] | null>>({
        math: null,
    });

    // 自定义标签 (扁平列表，仅用于显示)
    const [customTags, setCustomTags] = useState<Array<{ id: string; name: string; subject: string; parentName?: string }>>([]);

    // 新建标签表单
    const newTagSubject: SubjectKey = "math";
    const [newTagGrade, setNewTagGrade] = useState<string>(""); // 年级ID
    const [newTagSection, setNewTagSection] = useState<string>(""); // 可选章节ID
    const [gradeOptions, setGradeOptions] = useState<Array<{ id: string; name: string }>>([]);
    const [newTagName, setNewTagName] = useState("");
    const [submitting, setSubmitting] = useState(false);

    // 展开状态
    const [expandedNodes, setExpandedNodes] = useState<Record<string, boolean>>({});

    // 点击标签查看错题弹窗状态
    const [selectedTagForQuestions, setSelectedTagForQuestions] = useState<string | null>(null);
    const [questionsDialogOpen, setQuestionsDialogOpen] = useState(false);

    const handleOpenQuestions = (tagName: string) => {
        setSelectedTagForQuestions(tagName);
        setQuestionsDialogOpen(true);
    };

    // 知识点模糊搜索词
    const [searchQuery, setSearchQuery] = useState("");

    // 拍平标准知识点树，附带层级路径与题数统计
    const flattenedStandardTags = useMemo(() => {
        const tree = tagsBySubject.math;
        if (!tree) return [];
        return flattenTagTree(tree, stats);
    }, [tagsBySubject.math, stats]);

    // 拍平自定义标签
    const flattenedCustomTags = useMemo(() => {
        const mathCustomTags = customTags.filter(t => t.subject === "math" || !t.subject);
        const statMap = new Map(stats.map(s => [s.tag, s.count]));
        return mathCustomTags.map(tag => ({
            id: tag.id,
            name: tag.name,
            path: ["自定义", tag.parentName || "通用"],
            pathString: `自定义 > ${tag.parentName || "通用"}`,
            isSystem: false,
            count: statMap.get(tag.name),
        }));
    }, [customTags, stats]);

    // 搜索过滤匹配项
    const standardMatches = useMemo(() => {
        return filterFlattenedTags(flattenedStandardTags, searchQuery);
    }, [flattenedStandardTags, searchQuery]);

    const customMatches = useMemo(() => {
        return filterFlattenedTags(flattenedCustomTags, searchQuery);
    }, [flattenedCustomTags, searchQuery]);

    const isSearching = searchQuery.trim().length > 0;
    const totalMatches = isSearching ? standardMatches.length + customMatches.length : undefined;

    // 获取标签树
    const fetchTags = useCallback(async (subject: SubjectKey) => {
        try {
            const data = await apiClient.get<{ tags: TagTreeNode[] }>(`/api/tags?subject=${subject}`);
            setTagsBySubject(prev => ({ ...prev, [subject]: data.tags }));
        } catch (error) {
            frontendLogger.error('[Tags]', 'Failed to fetch tags', { subject, error });
        }
    }, []);

    // 获取自定义标签
    const fetchCustomTags = useCallback(async () => {
        try {
            // 获取所有学科的扁平标签，过滤非系统标签
            const allCustom: Array<{ id: string; name: string; subject: string; parentName?: string }> = [];
            for (const { key } of SUBJECTS) {
                const data = await apiClient.get<{ tags: Array<{ id: string; name: string; isSystem: boolean; parentName?: string }> }>(
                    `/api/tags?subject=${key}&flat=true`
                );
                const custom = data.tags.filter(t => !t.isSystem).map(t => ({ ...t, subject: key }));
                allCustom.push(...custom);
            }
            setCustomTags(allCustom);
        } catch (error) {
            frontendLogger.error('[Tags]', 'Failed to fetch custom tags', { error });
        }
    }, []);

    // 获取统计
    const fetchStats = async () => {
        try {
            const data = await apiClient.get<TagStatsResponse>("/api/tags/stats");
            setStats(data.stats);
            if (data.typeStats) {
                setTypeStats(data.typeStats);
            }
        } catch (error) {
            frontendLogger.error('[Tags]', 'Failed to fetch tag stats', { error });
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        // 初始加载
        // eslint-disable-next-line react-hooks/set-state-in-effect -- 数据请求：进入页面或条件变化时加载，请求前后更新加载状态和结果
        fetchStats();
        fetchCustomTags();
        // 默认加载数学标签
        fetchTags('math');
    }, [fetchTags, fetchCustomTags]);

    // 当学科变化时，获取对应的年级列表
    useEffect(() => {
        const fetchGrades = async () => {
            try {
                const data = await apiClient.get<{ tags: TagTreeNode[] }>(`/api/tags?subject=${newTagSubject}`);
                // 顶级节点就是年级，只取系统标签
                const grades = data.tags
                    .filter(t => t.isSystem)
                    .map(t => ({ id: t.id, name: t.name }));
                setGradeOptions(grades);
                setNewTagGrade(""); // 重置选择
                setNewTagSection("");
            } catch (error) {
                frontendLogger.error('[Tags]', 'Failed to fetch grades', { error });
                setGradeOptions([]);
            }
        };
        fetchGrades();
    }, [newTagSubject]);

    // 可选章节/小节列表（随所选年级联动）
    const sectionOptions = useMemo(() => {
        if (!newTagGrade || newTagGrade === "none" || !tagsBySubject.math) return [];
        const gradeNode = tagsBySubject.math.find((g) => g.id === newTagGrade);
        if (!gradeNode) return [];
        const opts: Array<{ id: string; name: string }> = [];
        for (const ch of gradeNode.children.filter((c) => c.isSystem)) {
            opts.push({ id: ch.id, name: ch.name });
            for (const sec of ch.children.filter((s) => s.isSystem && s.children.some((k) => k.isSystem))) {
                opts.push({ id: sec.id, name: `　${sec.name}` });
            }
        }
        return opts;
    }, [newTagGrade, tagsBySubject.math]);

    // 添加自定义标签
    const handleAddCustomTag = async () => {
        const trimmed = newTagName.trim();
        if (!trimmed) {
            toast.warning(t.tags?.custom?.enterName || "Please enter tag name");
            return;
        }

        // 若与教材现有标准标签同名，提示用户无需重复创建为自定义标签
        if (flattenedStandardTags.some((std) => std.name === trimmed)) {
            toast.warning(`「${trimmed}」已是教材现有标准标签，使用题目标签搜索即可直接关联，无需重复建为自定义标签`);
            return;
        }

        const resolvedParentId =
            newTagSection && newTagSection !== "none"
                ? newTagSection
                : newTagGrade && newTagGrade !== "none"
                ? newTagGrade
                : undefined;

        setSubmitting(true);
        try {
            await apiClient.post('/api/tags', {
                name: trimmed,
                subject: newTagSubject,
                parentId: resolvedParentId,
            });
            setNewTagName("");
            // 刷新
            await fetchCustomTags();
            await fetchTags(newTagSubject);
            toast.success(t.tags?.custom?.success || "Tag added successfully!");
        } catch (error) {
            if (getErrorMessage(error).includes('409')) {
                toast.warning(t.tags?.custom?.exists || "Tag already exists");
            } else {
                toast.error("Failed to add tag");
            }
        } finally {
            setSubmitting(false);
        }
    };

    // 删除自定义标签
    const handleRemoveCustomTag = async (tagId: string, tagName: string, subject: SubjectKey) => {
        if (!(await confirmDialog((t.tags?.custom?.deleteConfirm || "Are you sure you want to delete tag \"{tag}\"?").replace("{tag}", tagName), { destructive: true }))) {
            return;
        }

        try {
            await apiClient.delete(`/api/tags?id=${tagId}`);
            await fetchCustomTags();
            await fetchTags(subject);
        } catch (error) {
            frontendLogger.error('[Tags]', 'Failed to delete tag', { error });
            toast.error("Failed to delete tag");
        }
    };

    // 切换节点展开
    const toggleNode = (nodeId: string) => {
        setExpandedNodes(prev => ({ ...prev, [nodeId]: !prev[nodeId] }));
    };

    // 渲染标签树节点
    const renderTreeNode = (node: TagTreeNode, depth: number = 0, isLeafContext: boolean = false): React.ReactNode => {
        const hasChildren = node.children.length > 0;
        const isExpanded = isSearching ? (expandedNodes[node.id] !== false) : !!expandedNodes[node.id];
        const paddingLeft = depth * 16;

        if (!hasChildren) {
            // 叶子节点 - 显示为可点击的 Badge，点击查看包含该标签的题目
            return (
                <Badge
                    key={node.id}
                    variant="outline"
                    role="button"
                    tabIndex={0}
                    className="cursor-pointer hover:bg-accent hover:border-primary/50 transition-colors"
                    onClick={() => handleOpenQuestions(node.name)}
                    onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            handleOpenQuestions(node.name);
                        }
                    }}
                    title={t.tags?.viewQuestions || "View related questions"}
                    style={{ marginLeft: isLeafContext ? 0 : paddingLeft }}
                >
                    <span>{node.name}</span>
                    {(() => {
                        const stat = stats.find(s => s.tag === node.name);
                        return stat ? <span className="ml-1 text-xs text-muted-foreground">({stat.count})</span> : null;
                    })()}
                </Badge>
            );
        }



        // 过滤出系统标签子节点
        const visibleChildren = node.children.filter(child => child.isSystem);

        if (visibleChildren.length === 0) {
            // 如果没有可见子节点，且当前节点非叶子（但所有子节点都被过滤了），也显示为 Badge？
            // 原逻辑: !hasChildren -> Badge. 
            // 这里我们保持原样，如果不显示子节点，它仍然是一个展开的Folder但内容为空。
            // 或者我们可以返回 null? 不，父节点是系统节点，应该显示。
            return (
                <div key={node.id} className="space-y-2" style={{ paddingLeft }}>
                    <div
                        className="flex items-center gap-2 cursor-pointer hover:bg-muted/50 rounded px-2 py-1 -mx-2"
                        onClick={() => toggleNode(node.id)}
                    >
                        {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                        <span className="font-medium text-sm">{node.name}</span>
                        <span className="text-xs text-muted-foreground">({visibleChildren.length})</span>
                    </div>
                </div>
            );
        }

        // 判断可见子节点是否都是叶子节点
        const allChildrenAreLeaves = visibleChildren.every(child => child.children.filter(c => c.isSystem).length === 0);

        // 有子节点 - 可展开
        return (
            <div key={node.id} className="space-y-2" style={{ paddingLeft }}>
                <div
                    className="flex items-center gap-2 cursor-pointer hover:bg-muted/50 rounded px-2 py-1 -mx-2"
                    onClick={() => toggleNode(node.id)}
                >
                    {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                    <span className="font-medium text-sm">{node.name}</span>
                    <span className="text-xs text-muted-foreground">({visibleChildren.length})</span>
                </div>
                {isExpanded && (
                    allChildrenAreLeaves ? (
                        // 如果所有子节点都是叶子，使用 flex-wrap 布局
                        <div className="flex flex-wrap gap-2 pl-6">
                            {visibleChildren.map(child => renderTreeNode(child, 0, true))}
                        </div>
                    ) : (
                        // 如果有非叶子子节点，使用垂直堆叠布局
                        <div className="space-y-2 pl-6">
                            {visibleChildren.map(child => renderTreeNode(child, 0, false))}
                        </div>
                    )
                )}
            </div>
        );
    };

    // 渲染标准标签库
    const renderStandardTags = () => {
        const tags = tagsBySubject.math;

        if (tags === null) {
            return (
                <div className="text-center py-8 text-muted-foreground">
                    <Loader2 className="h-6 w-6 animate-spin mx-auto mb-2" />
                    {t.common?.loading || "Loading..."}
                </div>
            );
        }

        const systemNodes = tags.filter(t => t.isSystem);
        const displayNodes = isSearching ? filterTagTree(systemNodes, searchQuery) : systemNodes;

        if (displayNodes.length === 0) {
            return (
                <div className="text-center py-8 text-muted-foreground">
                    {isSearching ? `未找到与 “${searchQuery}” 匹配的标准知识点` : (t.tags?.stats?.empty || "No tag usage records yet")}
                </div>
            );
        }

        return (
            <div className="space-y-4">
                {displayNodes.map((gradeNode) => {
                    const isExpanded = isSearching ? (expandedNodes[gradeNode.id] !== false) : (expandedNodes[gradeNode.id] ?? true);
                    const visibleChildren = gradeNode.children.filter(c => c.isSystem);

                    return (
                        <Card key={gradeNode.id}>
                            <CardHeader
                                className="cursor-pointer hover:bg-muted/50 transition-colors flex flex-row items-center justify-between py-4"
                                onClick={() => toggleNode(gradeNode.id)}
                            >
                                <CardTitle className="text-base font-semibold flex items-center gap-2">
                                    {isExpanded ? (
                                        <ChevronDown className="h-4 w-4" />
                                    ) : (
                                        <ChevronRight className="h-4 w-4" />
                                    )}
                                    <span>{gradeNode.name}</span>
                                    <span className="text-xs font-normal text-muted-foreground">
                                        ({visibleChildren.length} 个章节)
                                    </span>
                                </CardTitle>
                                <span className="text-xs text-muted-foreground">
                                    {isExpanded ? (t.common?.collapse || "收起") : (t.common?.expand || "展开")}
                                </span>
                            </CardHeader>
                            {isExpanded && (
                                <CardContent className="space-y-4 pt-0">
                                    {visibleChildren.map(chapterNode => renderTreeNode(chapterNode, 1))}
                                </CardContent>
                            )}
                        </Card>
                    );
                })}
            </div>
        );
    };

    // 渲染自定义标签
    const renderCustomTags = () => {
        const baseMathCustomTags = customTags.filter(t => t.subject === "math" || !t.subject);
        const mathCustomTags = isSearching
            ? baseMathCustomTags.filter(t => fuzzyMatchTag(t.name, searchQuery) || fuzzyMatchTag(t.parentName || "", searchQuery))
            : baseMathCustomTags;

        // Group by parentName (or "General")
        const groupedByParent = mathCustomTags.reduce((acc, tag) => {
            const groupName = tag.parentName || "通用";
            if (!acc[groupName]) acc[groupName] = [];
            acc[groupName].push(tag);
            return acc;
        }, {} as Record<string, typeof customTags>);

        const groupKeys = Object.keys(groupedByParent).sort((a, b) => {
            if (a === "通用") return 1;
            if (b === "通用") return -1;
            return a.localeCompare(b, "zh");
        });

        return (
            <div className="space-y-6">
                <Card>
                    <CardHeader><CardTitle>{t.tags?.custom?.addTitle || "Add Custom Tag"}</CardTitle></CardHeader>
                    <CardContent>
                        <div className="flex gap-3 flex-wrap">
                            <Select
                                value={newTagGrade}
                                onValueChange={(val) => {
                                    setNewTagGrade(val);
                                    setNewTagSection("");
                                }}
                            >
                                <SelectTrigger className="w-[150px]">
                                    <SelectValue placeholder={t.tags?.custom?.selectGrade || "Select Grade"} />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="none">{t.tags?.custom?.noGrade || "No Grade"}</SelectItem>
                                    {gradeOptions.map((grade) => (
                                        <SelectItem key={grade.id} value={grade.id}>{grade.name}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>

                            {sectionOptions.length > 0 && (
                                <Select value={newTagSection} onValueChange={setNewTagSection}>
                                    <SelectTrigger className="w-[200px]">
                                        <SelectValue placeholder="挂载到教材章节（可选）" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="none">直接挂在当前年级下</SelectItem>
                                        {sectionOptions.map((sec) => (
                                            <SelectItem key={sec.id} value={sec.id}>{sec.name}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            )}

                            <Input
                                placeholder={t.tags?.custom?.placeholder || "Enter tag name..."}
                                value={newTagName}
                                onChange={(e) => setNewTagName(e.target.value)}
                                onKeyDown={(e) => e.key === 'Enter' && handleAddCustomTag()}
                                className="flex-1 min-w-[200px]"
                            />
                            <Button onClick={handleAddCustomTag} disabled={submitting}>
                                {submitting ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Plus className="h-4 w-4 mr-1" />}
                                {t.tags?.custom?.add || "Add"}
                            </Button>
                        </div>
                        <p className="text-xs text-muted-foreground mt-2">
                            {t.tags?.custom?.hint || "💡 Custom tags will automatically appear in tag suggestions"}
                        </p>
                    </CardContent>
                </Card>

                {mathCustomTags.length === 0 ? (
                    <Card><CardContent className="py-12 text-center text-muted-foreground">
                        {t.tags?.custom?.empty || "No custom tags yet, click above to add!"}
                    </CardContent></Card>
                ) : (
                    <Card>
                        <CardHeader>
                            <CardTitle className="text-base font-semibold">
                                自定义知识点 ({mathCustomTags.length})
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            {groupKeys.map(groupName => (
                                <div key={groupName} className="space-y-2">
                                    {groupName !== "通用" && (
                                        <h4 className="text-sm font-semibold text-muted-foreground border-b pb-1 mb-2">{groupName}</h4>
                                    )}
                                    {groupName === "通用" && groupKeys.length > 1 && (
                                        <h4 className="text-sm font-semibold text-muted-foreground border-b pb-1 mb-2">{t.tags?.otherGroup || "Other"}</h4>
                                    )}
                                    <div className="flex flex-wrap gap-2">
                                        {groupedByParent[groupName].map((tag) => (
                                            <Badge key={tag.id} variant="secondary" className="px-3 py-1.5 text-sm flex items-center gap-1">
                                                <span
                                                    className="cursor-pointer hover:underline"
                                                    onClick={() => handleOpenQuestions(tag.name)}
                                                    title={t.tags?.viewQuestions || "View related questions"}
                                                >
                                                    {tag.name}
                                                </span>
                                                {(() => {
                                                    const stat = stats.find(s => s.tag === tag.name);
                                                    return stat ? <span className="ml-1 text-xs text-muted-foreground">({stat.count})</span> : null;
                                                })()}
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleRemoveCustomTag(tag.id, tag.name, "math");
                                                    }}
                                                    className="ml-2 hover:text-destructive transition-colors"
                                                    title={t.common?.delete || "Delete"}
                                                >
                                                    <Trash2 className="h-3 w-3" />
                                                </button>
                                            </Badge>
                                        ))}
                                    </div>
                                </div>
                            ))}
                        </CardContent>
                    </Card>
                )}
            </div>
        );
    };

    // 渲染统计
    const renderStats = () => {
        if (loading) return <div className="text-center py-8">{t.tags?.stats?.loading || "Loading..."}</div>;
        if (stats.length === 0 && (!typeStats || typeStats.total === 0)) return <div className="text-center py-8 text-muted-foreground">{t.tags?.stats?.empty || "No tag usage records yet"}</div>;
        const maxCount = stats[0]?.count || 1;
        return (
            <div className="space-y-6">
                {typeStats && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                        <Card>
                            <CardHeader className="p-4 pb-2">
                                <CardTitle className="text-xs text-muted-foreground font-medium">题库总量</CardTitle>
                            </CardHeader>
                            <CardContent className="p-4 pt-0">
                                <div className="text-2xl font-bold">{typeStats.total} <span className="text-xs font-normal text-muted-foreground">题</span></div>
                            </CardContent>
                        </Card>
                        <Card>
                            <CardHeader className="p-4 pb-2">
                                <CardTitle className="text-xs text-muted-foreground font-medium">{t.editor?.questionTypeChoice || "选择题"}</CardTitle>
                            </CardHeader>
                            <CardContent className="p-4 pt-0">
                                <div className="text-2xl font-bold text-blue-600 dark:text-blue-400">{typeStats.choice} <span className="text-xs font-normal text-muted-foreground">题</span></div>
                            </CardContent>
                        </Card>
                        <Card>
                            <CardHeader className="p-4 pb-2">
                                <CardTitle className="text-xs text-muted-foreground font-medium">{t.editor?.questionTypeFillIn || "填空题"}</CardTitle>
                            </CardHeader>
                            <CardContent className="p-4 pt-0">
                                <div className="text-2xl font-bold text-amber-600 dark:text-amber-400">{typeStats.fill_in} <span className="text-xs font-normal text-muted-foreground">题</span></div>
                            </CardContent>
                        </Card>
                        <Card>
                            <CardHeader className="p-4 pb-2">
                                <CardTitle className="text-xs text-muted-foreground font-medium">{t.editor?.questionTypeSolution || "解答题"}</CardTitle>
                            </CardHeader>
                            <CardContent className="p-4 pt-0">
                                <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">{typeStats.solution} <span className="text-xs font-normal text-muted-foreground">题</span></div>
                            </CardContent>
                        </Card>
                    </div>
                )}

                <Card>
                    <CardHeader><CardTitle className="flex items-center gap-2"><TrendingUp className="h-5 w-5" />{t.tags?.stats?.frequency || "Tag Usage Frequency (Top 20)"}</CardTitle></CardHeader>
                    <CardContent className="space-y-3">
                        {stats.slice(0, 20).map((stat) => {
                            const percentage = (stat.count / maxCount) * 100;
                            return (
                                <div
                                    key={stat.tag}
                                    role="button"
                                    tabIndex={0}
                                    className="space-y-1 p-2 -mx-2 rounded-lg hover:bg-muted/50 cursor-pointer transition-colors group"
                                    onClick={() => handleOpenQuestions(stat.tag)}
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter" || e.key === " ") {
                                            e.preventDefault();
                                            handleOpenQuestions(stat.tag);
                                        }
                                    }}
                                    title={t.tags?.viewQuestions || "View related questions"}
                                >
                                    <div className="flex justify-between items-center text-sm">
                                        <div className="flex items-center gap-2">
                                            <span className="font-medium group-hover:text-primary transition-colors">{stat.tag}</span>
                                            {(stat.choiceCount !== undefined || stat.fillInCount !== undefined || stat.solutionCount !== undefined) && (
                                                <span className="text-[11px] text-muted-foreground">
                                                    (选 {stat.choiceCount || 0} · 填 {stat.fillInCount || 0} · 解 {stat.solutionCount || 0})
                                                </span>
                                            )}
                                        </div>
                                        <span className="text-muted-foreground">{stat.count} {t.tags?.stats?.count || "times"}</span>
                                    </div>
                                    <div className="h-2 bg-muted rounded-full overflow-hidden">
                                        <div className="h-full bg-primary transition-all" style={{ width: `${percentage}%` }} />
                                    </div>
                                </div>
                            );
                        })}
                    </CardContent>
                </Card>
            </div>
        );
    };

    return (
        <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 md:px-8 md:py-8">
            <PageHeader
                title={t.tags?.title || "Tag Management"}
                description={t.tags?.subtitle || "View and manage knowledge point tags"}
            />

            {/* 知识点搜索框 */}
            <TagSearchBar
                value={searchQuery}
                onChange={setSearchQuery}
                totalMatches={totalMatches}
                placeholder={t.tags?.search?.placeholder}
            />

            {/* 搜索结果即时卡片 */}
            {isSearching && (
                <TagSearchResults
                    query={searchQuery}
                    standardMatches={standardMatches}
                    customMatches={customMatches}
                    onDeleteCustomTag={(id, name) => handleRemoveCustomTag(id, name, "math")}
                    onClearQuery={() => setSearchQuery("")}
                    onTagClick={handleOpenQuestions}
                />
            )}

            <Tabs defaultValue="standard" className="w-full">
                <TabsList className="grid w-full grid-cols-3 mb-6">
                    <TabsTrigger value="standard">{t.tags?.tabs?.standard || "Standard Tags"}</TabsTrigger>
                    <TabsTrigger value="custom">{t.tags?.tabs?.custom || "Custom Tags"}</TabsTrigger>
                    <TabsTrigger value="stats">{t.tags?.tabs?.stats || "Usage Statistics"}</TabsTrigger>
                </TabsList>

                <TabsContent value="standard" className="space-y-4">{renderStandardTags()}</TabsContent>
                <TabsContent value="custom">{renderCustomTags()}</TabsContent>
                <TabsContent value="stats">{renderStats()}</TabsContent>
            </Tabs>

            {/* 点击标签查看错题弹窗 */}
            <TagQuestionsDialog
                tagName={selectedTagForQuestions}
                open={questionsDialogOpen}
                onOpenChange={setQuestionsDialogOpen}
                onSelectTag={(nextTag) => setSelectedTagForQuestions(nextTag)}
            />
        </main>
    );
}
