"use client";

import { useState, useSyncExternalStore } from "react";
import type { Dispatch, SetStateAction } from "react";
import { CheckCircle2, Cloud, Github, Loader2, RefreshCw, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { getDesktopAppBridge } from "@/lib/desktop-app";
import type { DesktopAppBridge } from "@/lib/desktop-app";
import type { DesktopUpdateChannel, DesktopUpdaterConfig } from "@/lib/desktop-updater-config";
import { isValidWebdavUrl } from "@/lib/desktop-updater-config";
import { getApiErrorMessage, getErrorMessage } from "@/lib/error-message";
import type { UpdaterTestResponse } from "@/app/api/settings/updater-test/route";
import type { AppConfig } from "@/types/api";

const subscribeNothing = () => () => undefined;

interface DesktopUpdaterSettingProps {
    config: AppConfig;
    setConfig: Dispatch<SetStateAction<AppConfig>>;
    disabled: boolean;
    onSaveAndCheck?: () => Promise<boolean>;
}

/** 桌面端自动更新源设置：支持在 GitHub（海外）与 WebDAV（国内，如坚果云）之间切换 */
export function DesktopUpdaterSetting({
    config,
    setConfig,
    disabled,
    onSaveAndCheck,
}: DesktopUpdaterSettingProps) {
    const { t } = useLanguage();
    const updaterT = t.settings?.updater;
    const desktopBridge = useSyncExternalStore<DesktopAppBridge | null>(subscribeNothing, getDesktopAppBridge, () => null);
    const [testing, setTesting] = useState(false);
    const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

    const updater: DesktopUpdaterConfig = config.desktopUpdater || {
        channel: 'github',
        webdav: { url: '', username: '', password: '' },
    };
    const channel: DesktopUpdateChannel = updater.channel === 'webdav' ? 'webdav' : 'github';
    const webdav = updater.webdav || {};

    const updateUpdater = (patch: Partial<DesktopUpdaterConfig>) => {
        setTestResult(null);
        setConfig((prev) => ({
            ...prev,
            desktopUpdater: {
                channel: prev.desktopUpdater?.channel === 'webdav' ? 'webdav' : 'github',
                ...prev.desktopUpdater,
                ...patch,
                webdav: {
                    ...prev.desktopUpdater?.webdav,
                    ...patch.webdav,
                },
            },
        }));
    };

    const handleTestConnection = async () => {
        if (channel === 'webdav' && !isValidWebdavUrl(webdav.url)) {
            setTestResult({
                ok: false,
                message: updaterT?.validationWebdavUrlInvalid || "Enter a valid http:// or https:// WebDAV directory URL",
            });
            return;
        }
        setTesting(true);
        setTestResult(null);
        try {
            const res = await apiClient.post<UpdaterTestResponse>("/api/settings/updater-test", {
                channel,
                webdav: channel === 'webdav' ? webdav : undefined,
            });
            if (res.ok && res.version) {
                setTestResult({
                    ok: true,
                    message: (updaterT?.testSuccess || "Connected! Detected latest.yml version v{version}.")
                        .replace("{version}", res.version),
                });
                return;
            }
            if (res.code === 'AUTH_FAILED') {
                setTestResult({
                    ok: false,
                    message: (updaterT?.testAuthFailed || "Authentication failed (HTTP {status}).")
                        .replace("{status}", String(res.status || 401)),
                });
            } else if (res.code === 'MANIFEST_NOT_FOUND') {
                setTestResult({
                    ok: false,
                    message: updaterT?.testNotFound || "Connected, but latest.yml was not found in this directory (HTTP 404).",
                });
            } else if (res.code === 'INVALID_MANIFEST') {
                setTestResult({
                    ok: false,
                    message: updaterT?.testInvalidManifest || "Server returned an unexpected response instead of a valid latest.yml manifest.",
                });
            } else {
                setTestResult({
                    ok: false,
                    message: (updaterT?.testFailed || "Connection failed: {error}").replace("{error}", res.message || "Unknown error"),
                });
            }
        } catch (error) {
            const errorText = getApiErrorMessage(error) || getErrorMessage(error) || "Request failed";
            setTestResult({
                ok: false,
                message: (updaterT?.testFailed || "Connection failed: {error}").replace("{error}", errorText),
            });
        } finally {
            setTesting(false);
        }
    };

    const handleSaveAndCheckUpdates = async () => {
        if (!desktopBridge) return;
        if (onSaveAndCheck) {
            const saved = await onSaveAndCheck();
            if (!saved) return;
        }
        await desktopBridge.checkForUpdates();
    };

    return (
        <div className="space-y-3 pt-4 border-t">
            <div className="space-y-1">
                <Label>{updaterT?.title || "Desktop Auto-Update Source"}</Label>
                <p className="text-xs text-muted-foreground">
                    {updaterT?.desc || "Choose how the Windows desktop app checks for and downloads updates."}
                </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" role="radiogroup" aria-label={updaterT?.channelLabel || "Update Channel"}>
                <button
                    type="button"
                    role="radio"
                    aria-checked={channel === 'github'}
                    disabled={disabled}
                    onClick={() => updateUpdater({ channel: 'github' })}
                    className={`flex items-start gap-3 rounded-lg border p-3 text-left transition-colors ${
                        channel === 'github'
                            ? 'border-primary bg-primary/5 ring-1 ring-primary'
                            : 'border-border bg-background hover:bg-muted/50'
                    } disabled:opacity-50`}
                >
                    <Github className="h-4 w-4 mt-0.5 shrink-0 text-foreground" />
                    <div className="space-y-0.5">
                        <div className="text-sm font-medium">{updaterT?.githubTitle || "GitHub Releases (Global)"}</div>
                        <div className="text-xs text-muted-foreground">{updaterT?.githubDesc || "Download official releases directly from GitHub."}</div>
                    </div>
                </button>

                <button
                    type="button"
                    role="radio"
                    aria-checked={channel === 'webdav'}
                    disabled={disabled}
                    onClick={() => updateUpdater({ channel: 'webdav' })}
                    className={`flex items-start gap-3 rounded-lg border p-3 text-left transition-colors ${
                        channel === 'webdav'
                            ? 'border-primary bg-primary/5 ring-1 ring-primary'
                            : 'border-border bg-background hover:bg-muted/50'
                    } disabled:opacity-50`}
                >
                    <Cloud className="h-4 w-4 mt-0.5 shrink-0 text-primary" />
                    <div className="space-y-0.5">
                        <div className="text-sm font-medium">{updaterT?.webdavTitle || "WebDAV (Mainland China)"}</div>
                        <div className="text-xs text-muted-foreground">{updaterT?.webdavDesc || "Use a custom WebDAV folder such as Jianguoyun."}</div>
                    </div>
                </button>
            </div>

            {channel === 'webdav' && (
                <div className="space-y-3 rounded-lg border bg-background/70 p-3 animate-in fade-in slide-in-from-top-1">
                    <div className="space-y-1.5">
                        <Label htmlFor="desktop-updater-webdav-url">{updaterT?.webdavUrlLabel || "WebDAV Directory URL"}</Label>
                        <Input
                            id="desktop-updater-webdav-url"
                            type="url"
                            value={webdav.url || ''}
                            onChange={(e) => updateUpdater({ webdav: { ...webdav, url: e.target.value } })}
                            disabled={disabled}
                            placeholder={updaterT?.webdavUrlPlaceholder || "https://dav.jianguoyun.com/dav/MathlibUpdate/"}
                        />
                        <p className="text-xs text-muted-foreground">
                            {updaterT?.webdavUrlHint || "Enter the WebDAV directory URL containing latest.yml and the setup installer."}
                        </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                            <Label htmlFor="desktop-updater-webdav-user">{updaterT?.webdavUsernameLabel || "Username (Optional)"}</Label>
                            <Input
                                id="desktop-updater-webdav-user"
                                value={webdav.username || ''}
                                onChange={(e) => updateUpdater({ webdav: { ...webdav, username: e.target.value } })}
                                disabled={disabled}
                                placeholder={updaterT?.webdavUsernamePlaceholder || "example@jianguoyun.com"}
                                autoComplete="username"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="desktop-updater-webdav-pass">{updaterT?.webdavPasswordLabel || "App Password (Optional)"}</Label>
                            <PasswordInput
                                id="desktop-updater-webdav-pass"
                                value={webdav.password || ''}
                                onChange={(e) => updateUpdater({ webdav: { ...webdav, password: e.target.value } })}
                                disabled={disabled}
                                placeholder={updaterT?.webdavPasswordPlaceholder || "App-specific password"}
                                autoComplete="current-password"
                            />
                        </div>
                    </div>
                    <p className="text-xs text-muted-foreground">
                        {updaterT?.webdavPasswordHint || "For Jianguoyun, generate an app password under Account Info -> Security -> Third-party App Management."}
                    </p>
                </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleTestConnection}
                    disabled={disabled || testing}
                >
                    {testing ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
                    {testing ? (updaterT?.testing || "Testing...") : (updaterT?.testConnection || "Test Source")}
                </Button>

                {desktopBridge && (
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleSaveAndCheckUpdates}
                        disabled={disabled || testing}
                    >
                        <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                        {updaterT?.checkNow || "Save & Check for Updates"}
                    </Button>
                )}
            </div>

            {testResult && (
                <div
                    role="status"
                    className={`flex items-start gap-2 rounded-md border px-3 py-2 text-xs ${
                        testResult.ok
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : 'border-destructive/30 bg-destructive/10 text-destructive'
                    }`}
                >
                    {testResult.ok
                        ? <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                        : <XCircle className="h-4 w-4 shrink-0 mt-0.5" />}
                    <span>{testResult.message}</span>
                </div>
            )}
        </div>
    );
}
