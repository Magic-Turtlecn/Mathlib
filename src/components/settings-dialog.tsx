"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import type { ReactNode } from "react";
import { AlertTriangle, Info, Loader2, Settings, Sliders } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AboutSettings } from "@/components/settings/about-settings";
import { DangerZoneSettings } from "@/components/settings/danger-zone-settings";
import { DataBackupSettings } from "@/components/settings/data-backup-settings";
import { GeneralSettings } from "@/components/settings/general-settings";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { isValidWebdavUrl } from "@/lib/desktop-updater-config";
import { toast } from "@/lib/feedback";
import { frontendLogger } from "@/lib/frontend-logger";
import type { Translations } from "@/lib/translations";
import type { AppConfig } from "@/types/api";

function validateConfig(config: AppConfig, t: Translations): string | null {
    if (config.desktopUpdater?.channel === "webdav") {
        const rawUrl = config.desktopUpdater?.webdav?.url?.trim();
        if (!rawUrl) return t.settings?.updater?.validationWebdavUrlRequired || "请输入 WebDAV 目录地址";
        if (!isValidWebdavUrl(rawUrl)) return t.settings?.updater?.validationWebdavUrlInvalid || "请输入有效的 http:// 或 https:// WebDAV 目录地址";
    }
    return null;
}

interface SettingsTabProps {
    value: string;
    icon: ReactNode;
    label: string;
}

function SettingsTab({ value, icon, label }: SettingsTabProps) {
    return (
        <TabsTrigger value={value} className="px-2 sm:px-3">
            {icon}
            <span className="hidden sm:inline">{label}</span>
        </TabsTrigger>
    );
}

export function SettingsDialog() {
    const { t } = useLanguage();
    const [open, setOpen] = useState(false);
    const dialogContentRef = useRef<HTMLDivElement>(null);
    const [saving, setSaving] = useState(false);
    const [loading, setLoading] = useState(false);
    const [config, setConfig] = useState<AppConfig>({});

    const fetchSettings = useCallback(async () => {
        setLoading(true);
        try {
            setConfig(await apiClient.get<AppConfig>("/api/settings"));
        } catch (error) {
            frontendLogger.error("[SettingsDialog]", "Failed to fetch settings", { error });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (open) {
            // eslint-disable-next-line react-hooks/set-state-in-effect -- 数据请求：打开设置弹窗时加载最新配置
            fetchSettings();
        }
    }, [open, fetchSettings]);

    const handleSaveSettings = async (): Promise<boolean> => {
        const validationError = validateConfig(config, t);
        if (validationError) {
            toast.error(validationError);
            return false;
        }

        setSaving(true);
        try {
            const updated = await apiClient.post<AppConfig>("/api/settings", config);
            setConfig(updated);
            toast.success(t.settings?.messages?.saved || "设置已保存");
            dialogContentRef.current?.scrollTo({ top: 0, behavior: "smooth" });
            return true;
        } catch (error) {
            frontendLogger.error("[SettingsDialog]", "Failed to save settings", { error });
            toast.error(t.settings?.messages?.saveFailed || "保存失败");
            return false;
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <Button variant="ghost" size="icon" className="rounded-full">
                    <Settings className="h-5 w-5" />
                    <span className="sr-only">{t.settings?.title || "设置"}</span>
                </Button>
            </DialogTrigger>
            <DialogContent ref={dialogContentRef} className="w-[calc(100vw-2rem)] sm:max-w-[900px] max-h-[85vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>{t.settings?.title || "设置"}</DialogTitle>
                    <DialogDescription>
                        {t.settings?.desc || "管理本地偏好、数据备份与桌面端更新源。"}
                    </DialogDescription>
                </DialogHeader>

                <Tabs defaultValue="general" className="w-full">
                    <TabsList className="grid w-full grid-cols-3 gap-1 h-auto">
                        <SettingsTab value="general" icon={<Sliders className="h-4 w-4 sm:mr-2" />} label={t.settings?.tabs?.general || "常规"} />
                        <SettingsTab value="danger" icon={<AlertTriangle className="h-4 w-4 sm:mr-2" />} label={t.settings?.tabs?.danger || "数据"} />
                        <SettingsTab value="about" icon={<Info className="h-4 w-4 sm:mr-2" />} label={t.settings?.tabs?.about || "关于"} />
                    </TabsList>

                    <TabsContent value="general" className="space-y-4 py-4">
                        <GeneralSettings
                            config={config}
                            setConfig={setConfig}
                            disabled={loading || saving}
                            onSaveAndCheckUpdates={handleSaveSettings}
                        />
                        <Button onClick={handleSaveSettings} disabled={saving} className="w-full">
                            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            {t.settings?.save || "保存设置"}
                        </Button>
                    </TabsContent>

                    <TabsContent value="danger" className="space-y-4 py-4">
                        <div className="space-y-3">
                            <DataBackupSettings />
                            <DangerZoneSettings />
                        </div>
                    </TabsContent>

                    <TabsContent value="about" className="space-y-4 py-4">
                        <AboutSettings />
                    </TabsContent>
                </Tabs>
            </DialogContent>
        </Dialog>
    );
}
