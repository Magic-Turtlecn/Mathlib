"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { confirmDialog, toast } from "@/lib/feedback";
import { frontendLogger } from "@/lib/frontend-logger";

type DangerAction = 'migrateTags';

interface DangerZoneSettingsProps {
    isAdmin: boolean;
}

interface ActionCardProps {
    title: ReactNode;
    description: string;
    tone: 'info';
    busy: boolean;
    icon: ReactNode;
    onClick: () => void;
}

const TONES = {
    info: { card: "border-blue-200 bg-blue-50", title: "text-blue-900 font-bold", desc: "text-blue-800 font-medium", button: "bg-blue-100 hover:bg-blue-200 text-blue-900 border-blue-300" },
};

function ActionCard({ title, description, tone, busy, icon, onClick }: ActionCardProps) {
    const style = TONES[tone];
    return (
        <div className={`p-4 border rounded-lg ${style.card}`}>
            <div className="flex items-center justify-between">
                <span className={`text-sm flex items-center gap-2 ${style.title}`}>{title}</span>
                <Button
                    variant="outline"
                    size="sm"
                    onClick={onClick}
                    disabled={busy}
                    className={style.button}
                >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : icon}
                </Button>
            </div>
            <p className={`text-xs mt-2 ${style.desc}`}>{description}</p>
        </div>
    );
}

/** 维护操作：管理员重置标准知识点标签库 */
export function DangerZoneSettings({ isAdmin }: DangerZoneSettingsProps) {
    const { t } = useLanguage();
    const [running, setRunning] = useState<DangerAction | null>(null);

    if (!isAdmin) return null;

    /** 执行操作，成功后提示；reload 为 true 时刷新页面 */
    const run = async (action: DangerAction, request: () => Promise<string>, failedText: string, reload: boolean) => {
        setRunning(action);
        try {
            toast.success(await request());
            if (reload) window.location.reload();
        } catch (error) {
            frontendLogger.error('[DangerZoneSettings]', `${action} failed`, { error });
            toast.error(failedText);
        } finally {
            setRunning(null);
        }
    };

    const success = t.settings?.clearSuccess || "操作成功";

    const handleMigrateTags = async () => {
        if (!(await confirmDialog(t.settings?.migrateTagsConfirm || "此操作将重新同步系统标准知识点标签库，是否继续？", { destructive: true }))) return;
        await run('migrateTags', async () => {
            const res = await apiClient.post<{ count?: number }>("/api/admin/migrate-tags", {});
            return `${success}: ${res.count || 0} 个知识点标签已同步。`;
        }, t.settings?.clearError || "同步知识点标签失败", false);
    };

    return (
        <ActionCard
            tone="info"
            title={<><RefreshCw className="h-4 w-4" />{t.settings?.migrateTags || "标签系统迁移 (重置标准库)"}</>}
            description={t.settings?.migrateTagsDesc || '从系统配置文件重新导入初中数学标准知识树大纲。'}
            busy={running === 'migrateTags'}
            icon={<RefreshCw className="h-4 w-4" />}
            onClick={handleMigrateTags}
        />
    );
}
