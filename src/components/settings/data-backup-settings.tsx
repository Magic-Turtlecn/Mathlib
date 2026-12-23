"use client";

import { useState } from "react";
import { CheckCircle2, Download, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { confirmDialog, toast } from "@/lib/feedback";
import { frontendLogger } from "@/lib/frontend-logger";

type ImportStats = Record<string, number | boolean | undefined>;

async function downloadExport(url: string, fallbackName: string) {
    const res = await fetch(url);
    if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || "导出失败");
    }
    const blob = await res.blob();
    const objectUrl = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objectUrl;
    const filenameMatch = res.headers.get("Content-Disposition")?.match(/filename="(.+)"/);
    a.download = filenameMatch ? filenameMatch[1] : fallbackName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(objectUrl);
}

/** 本地数据备份：导出 / 导入 JSON */
export function DataBackupSettings() {
    const { t } = useLanguage();
    const [exporting, setExporting] = useState(false);
    const [importing, setImporting] = useState(false);
    const [selectedFile, setSelectedFile] = useState<File | null>(null);

    const handleExport = async () => {
        setExporting(true);
        try {
            await downloadExport("/api/export", "mathlib-export.json");
            toast.success(t.settings?.exportSuccess || "导出成功");
        } catch (error) {
            frontendLogger.error("[DataBackupSettings]", "Export failed", { error });
            toast.error(t.settings?.exportFailed || "导出失败");
        } finally {
            setExporting(false);
        }
    };

    const handleImport = async () => {
        if (!selectedFile) return;
        if (!(await confirmDialog(t.settings?.importConfirm || "确定从所选 JSON 备份文件导入数据吗？重复题目会自动跳过。"))) {
            return;
        }

        setImporting(true);
        try {
            const data = JSON.parse(await selectedFile.text());
            const { stats } = await apiClient.post<{ stats: ImportStats }>("/api/import", data);
            const msg = (t.settings?.importResultDesc || "已导入 {subjects} 个题库、{tags} 个自定义标签、{items} 道题目、{papers} 份试卷（跳过重复 {duplicates} 题）。")
                .replace("{subjects}", String(stats.subjectsCreated ?? 0))
                .replace("{tags}", String(stats.tagsCreated ?? 0))
                .replace("{items}", String(stats.errorItemsCreated ?? 0))
                .replace("{papers}", String(stats.examPapersCreated ?? 0))
                .replace("{duplicates}", String(stats.duplicateErrorItems ?? 0));
            toast.success(msg);
            setSelectedFile(null);
            window.location.reload();
        } catch (error) {
            frontendLogger.error("[DataBackupSettings]", "Import failed", { error });
            toast.error(t.settings?.importFailed || "导入失败");
        } finally {
            setImporting(false);
        }
    };

    return (
        <div className="p-4 border border-blue-200 rounded-lg bg-blue-50">
            <h4 className="text-sm font-bold text-blue-900 mb-3">
                {t.settings?.dataManagement || "数据备份"}
            </h4>

            <div className="mb-4">
                <div className="flex items-center justify-between mb-2">
                    <span className="text-sm text-blue-800 font-medium">
                        {t.settings?.exportData || "导出数据"}
                    </span>
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={handleExport}
                        disabled={exporting}
                        className="bg-blue-100 hover:bg-blue-200 text-blue-900 border-blue-300"
                    >
                        {exporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
                        {t.settings?.exportData || "导出"}
                    </Button>
                </div>
                <p className="text-xs text-blue-700">
                    {t.settings?.exportDataDesc || "将题库、自定义标签和试卷导出为本地 JSON 文件。"}
                </p>
            </div>

            <div>
                <div className="flex items-center justify-between mb-2">
                    <span className="text-sm text-blue-800 font-medium">
                        {t.settings?.importData || "导入数据"}
                    </span>
                    <div className="flex items-center gap-2">
                        <input
                            type="file"
                            accept=".json"
                            onChange={(e) => setSelectedFile(e.target.files?.[0] ?? selectedFile)}
                            className="hidden"
                            id="import-file-input"
                            disabled={importing}
                        />
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => document.getElementById("import-file-input")?.click()}
                            disabled={importing}
                            className="bg-blue-100 hover:bg-blue-200 text-blue-900 border-blue-300"
                        >
                            {importing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
                            {selectedFile?.name || t.settings?.selectFile || "选择文件"}
                        </Button>
                        {selectedFile && (
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={handleImport}
                                disabled={importing}
                                className="bg-green-100 hover:bg-green-200 text-green-900 border-green-300"
                            >
                                {importing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
                                {t.settings?.importData || "导入"}
                            </Button>
                        )}
                    </div>
                </div>
                <p className="text-xs text-blue-700">
                    {t.settings?.importDataDesc || "从 JSON 备份文件恢复数据，重复题目会自动跳过。"}
                </p>
            </div>
        </div>
    );
}
