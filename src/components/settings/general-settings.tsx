"use client";

import type { Dispatch, SetStateAction } from "react";
import { DesktopUpdaterSetting } from "@/components/settings/desktop-updater-setting";
import { DuplicateThresholdSetting } from "@/components/settings/duplicate-threshold-setting";
import { GeogebraBundleSetting } from "@/components/settings/geogebra-bundle-setting";
import type { AppConfig } from "@/types/api";

interface GeneralSettingsProps {
    config: AppConfig;
    setConfig: Dispatch<SetStateAction<AppConfig>>;
    disabled: boolean;
    onSaveAndCheckUpdates?: () => Promise<boolean>;
}

/** 常规设置：查重阈值、GeoGebra 离线包与桌面端更新源 */
export function GeneralSettings({ config, setConfig, disabled, onSaveAndCheckUpdates }: GeneralSettingsProps) {
    return (
        <div className="space-y-4 border rounded-lg p-4 bg-muted/30">
            <DuplicateThresholdSetting />
            <GeogebraBundleSetting />
            <DesktopUpdaterSetting
                config={config}
                setConfig={setConfig}
                disabled={disabled}
                onSaveAndCheck={onSaveAndCheckUpdates}
            />
        </div>
    );
}
