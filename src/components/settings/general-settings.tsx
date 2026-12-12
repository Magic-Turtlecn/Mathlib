"use client";

import type { Dispatch, SetStateAction } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DesktopUpdaterSetting } from "@/components/settings/desktop-updater-setting";
import { DuplicateThresholdSetting } from "@/components/settings/duplicate-threshold-setting";
import { ImportPreferenceSetting } from "@/components/settings/import-preference-setting";
import { useLanguage } from "@/contexts/LanguageContext";
import type { AppConfig } from "@/types/api";

/** AI 识别超时的允许范围（秒） */
const MIN_TIMEOUT_SECONDS = 120;
const MAX_TIMEOUT_SECONDS = 600;

interface GeneralSettingsProps {
    config: AppConfig;
    setConfig: Dispatch<SetStateAction<AppConfig>>;
    isAdmin: boolean;
    /** 配置加载或保存中时禁用全局设置 */
    disabled: boolean;
    onSaveAndCheckUpdates?: () => Promise<boolean>;
}

/** 常规设置：AI 超时、桌面端更新源（管理员）以及导入与查重偏好 */
export function GeneralSettings({ config, setConfig, isAdmin, disabled, onSaveAndCheckUpdates }: GeneralSettingsProps) {
    const { t } = useLanguage();
    const setTimeoutSeconds = (seconds: number) => setConfig(prev => ({ ...prev, timeouts: { ...prev.timeouts, analyze: seconds * 1000 } }));

    return (
        <div className="space-y-4 border rounded-lg p-4 bg-muted/30">
            {/* AI 超时是全局配置，只有管理员可以修改 */}
            {isAdmin && (
                <div className="space-y-2">
                    <Label>{t.settings?.general?.timeoutLabel || "AI 识别超时 (秒)"}</Label>
                    <Input
                        type="number"
                        value={config.timeouts?.analyze ? config.timeouts.analyze / 1000 : ''}
                        onChange={(e) => {
                            const val = e.target.value === '' ? 0 : parseInt(e.target.value);
                            setTimeoutSeconds(isNaN(val) ? 0 : val);
                        }}
                        onBlur={() => {
                            const current = (config.timeouts?.analyze || 0) / 1000;
                            const safe = Math.min(MAX_TIMEOUT_SECONDS, Math.max(MIN_TIMEOUT_SECONDS, current));
                            if (safe !== current) setTimeoutSeconds(safe);
                        }}
                        min={MIN_TIMEOUT_SECONDS}
                        max={MAX_TIMEOUT_SECONDS}
                    />
                    <p className="text-xs text-muted-foreground">
                        {t.settings?.general?.timeoutDesc || "若题目识别分析经常超时，可适当调大该数值。"}
                    </p>
                </div>
            )}

            <ImportPreferenceSetting />
            <DuplicateThresholdSetting />

            {isAdmin && (
                <DesktopUpdaterSetting
                    config={config}
                    setConfig={setConfig}
                    disabled={disabled}
                    onSaveAndCheck={onSaveAndCheckUpdates}
                />
            )}
        </div>
    );
}
