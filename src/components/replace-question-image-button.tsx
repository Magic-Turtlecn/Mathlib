"use client";

import { useEffect, useRef, useState } from "react";
import { ImageOff, ImagePlus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ImageCropper } from "@/components/image-cropper";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { frontendLogger } from "@/lib/frontend-logger";
import { processImageFile } from "@/lib/image-utils";
import { toast, confirmDialog } from "@/lib/feedback";

interface ReplaceQuestionImageButtonProps {
    errorItemId: string;
    /** 题目已有原图时替换前二次确认 */
    hasImage: boolean;
    onDone: (originalImageUrl: string) => void;
}

/**
 * 替换原题图片：与导入题目一样，先选择图片并截取题目所在区域，再保存截取结果（超过 1MB 时压缩）
 */
export function ReplaceQuestionImageButton({ errorItemId, hasImage, onDone }: ReplaceQuestionImageButtonProps) {
    const { t } = useLanguage();
    const inputRef = useRef<HTMLInputElement>(null);
    const [uploading, setUploading] = useState(false);
    // 待裁剪图片的 object URL，关闭裁剪框或换图时释放
    const [croppingImage, setCroppingImage] = useState<string | null>(null);

    useEffect(() => () => {
        if (croppingImage) URL.revokeObjectURL(croppingImage);
    }, [croppingImage]);

    const handleClick = async () => {
        if (hasImage && !(await confirmDialog(t.replaceImage.confirm))) return;
        inputRef.current?.click();
    };

    const handleFile = (file: File | undefined) => {
        if (!file) return;
        if (!file.type.startsWith("image/")) {
            toast.error(t.replaceImage.invalid);
            return;
        }
        setCroppingImage(URL.createObjectURL(file));
    };

    const handleCropComplete = async (croppedBlob: Blob) => {
        setCroppingImage(null);
        setUploading(true);
        try {
            const file = new File([croppedBlob], "question-image.jpg", { type: croppedBlob.type || "image/jpeg" });
            const imageDataUrl = await processImageFile(file);
            const result = await apiClient.put<{ originalImageUrl: string }>(`/api/error-items/${errorItemId}/image`, { imageDataUrl });
            onDone(result.originalImageUrl);
            toast.success(t.replaceImage.done);
        } catch (error) {
            const code = (error as { data?: { message?: string } })?.data?.message || "";
            frontendLogger.error('[ReplaceImage]', 'Failed to replace original image', { code });
            toast.error(code === "INVALID_IMAGE" ? t.replaceImage.invalid : t.replaceImage.failed);
        } finally {
            setUploading(false);
        }
    };

    return (
        <>
            <input
                ref={inputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                    handleFile(e.target.files?.[0]);
                    e.target.value = "";
                }}
            />
            {croppingImage && (
                <ImageCropper
                    imageSrc={croppingImage}
                    open
                    onClose={() => setCroppingImage(null)}
                    onCropComplete={handleCropComplete}
                />
            )}
            <Button variant="outline" size="sm" onClick={handleClick} disabled={uploading} className="flex items-center gap-2">
                {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
                {uploading ? t.replaceImage.uploading : hasImage ? t.replaceImage.replace : t.replaceImage.add}
            </Button>
        </>
    );
}

interface ConfirmRemoveButtonProps {
    confirmMessage: string;
    label: string;
    busyLabel: string;
    successMessage: string;
    errorMessage: string;
    logTag: string;
    onAction: () => Promise<void>;
}

/** 带二次确认和防连点的破坏性移除按钮（供原题图片与矢量配图移除共用） */
function ConfirmRemoveButton({
    confirmMessage,
    label,
    busyLabel,
    successMessage,
    errorMessage,
    logTag,
    onAction,
}: ConfirmRemoveButtonProps) {
    const [removing, setRemoving] = useState(false);

    const handleClick = async () => {
        if (removing) return;
        if (!(await confirmDialog(confirmMessage, { destructive: true }))) return;
        setRemoving(true);
        try {
            await onAction();
            toast.success(successMessage);
        } catch (error) {
            frontendLogger.error(logTag, "Failed to execute remove action", { error });
            toast.error(errorMessage);
        } finally {
            setRemoving(false);
        }
    };

    return (
        <Button
            variant="outline"
            size="sm"
            onClick={handleClick}
            disabled={removing}
            className="flex items-center gap-2 text-destructive hover:text-destructive hover:bg-destructive/10"
        >
            {removing ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageOff className="h-4 w-4" />}
            {removing ? busyLabel : label}
        </Button>
    );
}

interface RemoveQuestionImageButtonProps {
    errorItemId: string;
    onDone: () => void;
}

/**
 * 移除题目详情中的原题图片（保留题干、解答与已生成的 SVG 配图）
 */
export function RemoveQuestionImageButton({ errorItemId, onDone }: RemoveQuestionImageButtonProps) {
    const { t } = useLanguage();

    return (
        <ConfirmRemoveButton
            confirmMessage={t.replaceImage.removeConfirm}
            label={t.replaceImage.remove}
            busyLabel={t.replaceImage.removing}
            successMessage={t.replaceImage.removeDone}
            errorMessage={t.replaceImage.removeFailed}
            logTag="[RemoveImage]"
            onAction={async () => {
                await apiClient.delete<{ originalImageUrl: string }>(`/api/error-items/${errorItemId}/image`);
                onDone();
            }}
        />
    );
}

/**
 * 移除题目详情中的矢量配图 SVG（保留题干文字与原题图片）
 */
export function RemoveQuestionFigureButton({ onRemove }: { onRemove: () => Promise<void> }) {
    const { t } = useLanguage();

    return (
        <ConfirmRemoveButton
            confirmMessage={t.figure.removeConfirm}
            label={t.figure.remove}
            busyLabel={t.figure.removing}
            successMessage={t.figure.removeDone}
            errorMessage={t.figure.removeFailed}
            logTag="[RemoveFigure]"
            onAction={onRemove}
        />
    );
}
