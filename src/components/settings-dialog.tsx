"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import type { ReactNode } from "react";
import { useSession } from "next-auth/react";
import { AlertTriangle, Bot, Info, Loader2, MessageSquareText, Settings, Sliders } from "lucide-react";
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
import { AiProviderSettings } from "@/components/settings/ai-provider-settings";
import { DangerZoneSettings } from "@/components/settings/danger-zone-settings";
import { DataBackupSettings } from "@/components/settings/data-backup-settings";
import { GeneralSettings } from "@/components/settings/general-settings";
import { PromptSettings } from "@/components/settings/prompt-settings";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { isValidWebdavUrl } from "@/lib/desktop-updater-config";
import { toast } from "@/lib/feedback";
import { frontendLogger } from "@/lib/frontend-logger";
import type { Translations } from "@/lib/translations";
import type { AppConfig } from "@/types/api";

/** 保存前校验当前渠道的必填项，返回错误提示 */
function validateConfig(config: AppConfig, t: Translations): string | null {
    if (config.aiProvider === 'openai') {
        for (const instance of config.openai?.instances || []) {
            if (!instance.name?.trim()) return t.settings?.ai?.validationNameRequired || "Instance name is required";
            if (!instance.apiKey?.trim()) return t.settings?.ai?.validationApiKeyRequired || "API Key is required";
            if (!instance.baseUrl?.trim()) return t.settings?.ai?.validationBaseUrlRequired || "Base URL is required";
            if (!instance.model?.trim()) return t.settings?.ai?.validationModelRequired || "Model name is required";
        }
    }
    if (config.aiProvider === 'azure') {
        if (!config.azure?.endpoint?.trim()) return t.settings?.ai?.validationAzureEndpointRequired || 'Azure Endpoint is required';
        if (!config.azure?.deploymentName?.trim()) return t.settings?.ai?.validationAzureDeploymentRequired || 'Deployment Name is required';
        if (!config.azure?.apiKey?.trim()) return t.settings?.ai?.validationApiKeyRequired || 'API Key is required';
    }
    if (config.desktopUpdater?.channel === 'webdav') {
        const rawUrl = config.desktopUpdater?.webdav?.url?.trim();
        if (!rawUrl) return t.settings?.updater?.validationWebdavUrlRequired || 'WebDAV directory URL is required';
        if (!isValidWebdavUrl(rawUrl)) return t.settings?.updater?.validationWebdavUrlInvalid || 'Enter a valid http:// or https:// WebDAV directory URL';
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
    const { data: session } = useSession();
    const isAdmin = session?.user?.role === 'admin';
    const { t } = useLanguage();
    const [open, setOpen] = useState(false);
    const dialogContentRef = useRef<HTMLDivElement>(null);
    const [saving, setSaving] = useState(false);
    const [loading, setLoading] = useState(false);
    const [config, setConfig] = useState<AppConfig>({ aiProvider: 'minimax' });

    const fetchSettings = useCallback(async () => {
        setLoading(true);
        try {
            setConfig(await apiClient.get<AppConfig>("/api/settings"));
        } catch (error) {
            frontendLogger.error('[SettingsDialog]', 'Failed to fetch settings', { error });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (open) {
            // eslint-disable-next-line react-hooks/set-state-in-effect -- 数据请求：进入页面或条件变化时加载，请求前后更新加载状态和结果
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
            toast.success(t.settings?.messages?.saved || "Settings saved");
            // 保存成功后滚动到顶部，方便关闭对话框
            dialogContentRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
            return true;
        } catch (error) {
            frontendLogger.error('[SettingsDialog]', 'Failed to save settings', { error });
            toast.error(t.settings?.messages?.saveFailed || "Failed to save");
            return false;
        } finally {
            setSaving(false);
        }
    };

    const saveButton = (label: string) => (
        <Button onClick={handleSaveSettings} disabled={saving} className="w-full">
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {label}
        </Button>
    );

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <Button variant="ghost" size="icon" className="rounded-full">
                    <Settings className="h-5 w-5" />
                    <span className="sr-only">{t.settings?.title || "Settings"}</span>
                </Button>
            </DialogTrigger>
            <DialogContent ref={dialogContentRef} className="w-[calc(100vw-2rem)] sm:max-w-[900px] max-h-[85vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>{t.settings?.title || "Settings"}</DialogTitle>
                    <DialogDescription>
                        {t.settings?.desc || 'Manage your preferences and data.'}
                    </DialogDescription>
                </DialogHeader>

                <Tabs defaultValue="general" className="w-full">
                    <TabsList className={`grid w-full ${isAdmin ? 'grid-cols-3 sm:grid-cols-5' : 'grid-cols-3'} gap-1 h-auto`}>
                        <SettingsTab value="general" icon={<Sliders className="h-4 w-4 sm:mr-2" />} label={t.settings?.tabs?.general || "General"} />
                        {isAdmin && (
                            <>
                                <SettingsTab value="ai" icon={<Bot className="h-4 w-4 sm:mr-2" />} label={t.settings?.tabs?.ai || "AI Provider"} />
                                <SettingsTab value="prompts" icon={<MessageSquareText className="h-4 w-4 sm:mr-2" />} label={t.settings?.tabs?.prompts || "Prompts"} />
                            </>
                        )}
                        <SettingsTab value="danger" icon={<AlertTriangle className="h-4 w-4 sm:mr-2" />} label={t.settings?.tabs?.danger || "Danger"} />
                        <SettingsTab value="about" icon={<Info className="h-4 w-4 sm:mr-2" />} label={t.settings?.tabs?.about || "About"} />
                    </TabsList>

                    <TabsContent value="general" className="space-y-4 py-4">
                        <GeneralSettings
                            config={config}
                            setConfig={setConfig}
                            isAdmin={isAdmin}
                            disabled={loading || saving}
                            onSaveAndCheckUpdates={handleSaveSettings}
                        />
                        {isAdmin && saveButton(t.settings?.save || "Save Settings")}
                    </TabsContent>

                    {isAdmin && (
                        <>
                            <TabsContent value="ai" className="space-y-4 py-4">
                                <AiProviderSettings config={config} setConfig={setConfig} loading={loading} saving={saving} onSave={handleSaveSettings} />
                            </TabsContent>

                            <TabsContent value="prompts" className="space-y-4 py-4">
                                <PromptSettings
                                    config={config}
                                    onUpdate={(type, value) => setConfig(prev => ({ ...prev, prompts: { ...prev.prompts, [type]: value } }))}
                                />
                                {saveButton(t.settings?.prompts?.save || "Save Prompt Settings")}
                            </TabsContent>
                        </>
                    )}

                    <TabsContent value="danger" className="space-y-4 py-4">
                        <div className="space-y-3">
                            <DataBackupSettings isAdmin={isAdmin} />
                            <DangerZoneSettings isAdmin={isAdmin} />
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
