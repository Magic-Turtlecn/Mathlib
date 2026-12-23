"use client";

import { useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { confirmDialog, toast } from "@/lib/feedback";
import { frontendLogger } from "@/lib/frontend-logger";

/** 维护操作：重建北师大版初中数学标准知识点标签库 */
export function DangerZoneSettings() {
    const { t } = useLanguage();
    const [running, setRunning] = useState(false);

    const handleRebuildTags = async () => {
        if (!(await confirmDialog(t.settings?.migrateTagsConfirm || "此操作将重新同步系统标准知识点标签库，是否继续？", { destructive: true }))) {
            return;
        }
        setRunning(true);
        try {
            const res = await apiClient.post<{ count?: number }>("/api/tags/rebuild", {});
            toast.success(`${t.settings?.clearSuccess || "操作成功"}: ${res.count || 0} 个知识点标签已同步。`);
        } catch (error) {
            frontendLogger.error("[DangerZoneSettings]", "rebuildTags failed", { error });
            toast.error(t.settings?.clearError || "同步知识点标签失败");
        } finally {
            setRunning(false);
        }
    };

    return (
        <div className="p-4 border rounded-lg border-blue-200 bg-blue-50">
            <div className="flex items-center justify-between">
                <span className="text-sm flex items-center gap-2 text-blue-900 font-bold">
                    <RefreshCw className="h-4 w-4" />
                    {t.settings?.migrateTags || "标签系统迁移 (重置标准库)"}
                </span>
                <Button
                    variant="outline"
                    size="sm"
                    onClick={handleRebuildTags}
                    disabled={running}
                    className="bg-blue-100 hover:bg-blue-200 text-blue-900 border-blue-300"
                >
                    {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                </Button>
            </div>
            <p className="text-xs mt-2 text-blue-800 font-medium">
                {t.settings?.migrateTagsDesc || "从系统配置文件重新导入初中数学标准知识树大纲。"}
            </p>
        </div>
    );
}
