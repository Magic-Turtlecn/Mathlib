import fs from "node:fs";
import path from "node:path";
import { getAppVersion } from "./app-version";
import { createLogger } from "./logger";

const logger = createLogger("changelog");

export interface ChangelogSection {
    title: string;
    items: string[];
}

export interface ChangelogRelease {
    version: string;
    date?: string;
    url?: string;
    markdown: string;
    sections: ChangelogSection[];
}

export interface ChangelogResponsePayload {
    version: string;
    seenVersion: string | null;
    shouldShowPopup: boolean;
    currentRelease: ChangelogRelease | null;
    releases: ChangelogRelease[];
}

interface ChangelogStateFile {
    seenVersions?: Record<string, string>;
}

/** 去掉版本号前缀 v 并去除首尾空白 */
export function normalizeVersionString(raw: string | null | undefined): string {
    return (raw ?? "").trim().replace(/^v/i, "");
}

function splitVersionParts(raw: string): { core: number[]; prerelease: string } {
    const clean = normalizeVersionString(raw);
    const dashIndex = clean.indexOf("-");
    const coreStr = dashIndex >= 0 ? clean.slice(0, dashIndex) : clean;
    const prerelease = dashIndex >= 0 ? clean.slice(dashIndex + 1) : "";
    const core = coreStr
        .split(".")
        .map((part) => Number.parseInt(part, 10))
        .map((num) => (Number.isFinite(num) ? num : 0));
    while (core.length > 2 && core[core.length - 1] === 0) {
        core.pop();
    }
    return { core, prerelease };
}

/**
 * 比较两个版本号是否代表同一版本（如 "1.0" 与 "1.0.0" 视为一致，预发布后缀精确比对）
 */
export function versionsMatch(a: string | null | undefined, b: string | null | undefined): boolean {
    const normA = normalizeVersionString(a);
    const normB = normalizeVersionString(b);
    if (!normA || !normB) return false;
    if (normA === normB) return true;

    const pa = splitVersionParts(normA);
    const pb = splitVersionParts(normB);
    if (pa.prerelease !== pb.prerelease) return false;
    if (pa.core.length !== pb.core.length) return false;
    return pa.core.every((val, idx) => val === pb.core[idx]);
}

function parseReleaseSections(bodyMarkdown: string): ChangelogSection[] {
    const sections: ChangelogSection[] = [];
    let currentSection: ChangelogSection | null = null;

    for (const rawLine of bodyMarkdown.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith("**完整变更**")) continue;

        const heading = line.match(/^###\s+(.+)$/);
        if (heading) {
            currentSection = { title: heading[1].trim(), items: [] };
            sections.push(currentSection);
            continue;
        }

        const bullet = line.match(/^[-*]\s+(.+)$/);
        if (bullet) {
            if (!currentSection) {
                currentSection = { title: "更新内容", items: [] };
                sections.push(currentSection);
            }
            currentSection.items.push(bullet[1].trim());
        }
    }
    return sections.filter((s) => s.items.length > 0);
}

/**
 * 解析 CHANGELOG.md 文本为结构化版本列表（按文档顺序从新到旧）
 */
export function parseChangelogMarkdown(markdown: string): ChangelogRelease[] {
    const lines = markdown.split(/\r?\n/);
    const releases: ChangelogRelease[] = [];
    let active: { version: string; date?: string; url?: string; lines: string[] } | null = null;

    const flush = () => {
        if (!active) return;
        const body = active.lines.join("\n").trim();
        releases.push({
            version: active.version,
            date: active.date,
            url: active.url,
            markdown: body,
            sections: parseReleaseSections(body),
        });
        active = null;
    };

    // 支持 "## [1.0](https://...) - 2026-11-24"、"## [1.0.1] - 2026-12-01" 或 "## v1.0.1 - 2026-12-01"
    const headerPattern = /^##\s+(?:\[([^\]]+)\](?:\(([^)]+)\))?|v?([0-9]+(?:\.[0-9]+)+(?:-[0-9A-Za-z.-]+)?))(?:\s*-\s*(\S+))?\s*$/;

    for (const line of lines) {
        const match = line.match(headerPattern);
        if (match) {
            flush();
            const rawVer = match[1] ?? match[3] ?? "";
            active = {
                version: normalizeVersionString(rawVer),
                url: match[2]?.trim() || undefined,
                date: match[4]?.trim() || undefined,
                lines: [],
            };
        } else if (active) {
            active.lines.push(line);
        }
    }
    flush();
    return releases;
}

function getConfigDir(overrideDir?: string): string {
    return overrideDir || process.env.CONFIG_DIR || path.join(process.cwd(), "config");
}

function getStateFilePath(configDir?: string): string {
    return path.join(getConfigDir(configDir), "changelog-state.json");
}

function readChangelogState(statePath: string): ChangelogStateFile {
    try {
        const raw = fs.readFileSync(statePath, "utf8");
        const parsed: unknown = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            return parsed as ChangelogStateFile;
        }
    } catch (error) {
        if ((error as NodeJS.ErrnoException)?.code !== "ENOENT") {
            logger.warn({ error }, "Failed to read changelog state");
        }
    }
    return {};
}

function writeChangelogState(statePath: string, state: ChangelogStateFile): void {
    fs.mkdirSync(path.dirname(statePath), { recursive: true });
    const tmp = `${statePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), "utf8");
    fs.renameSync(tmp, statePath);
}

function readPackagedReleaseNote(rootDir: string, currentVersion: string): ChangelogRelease | null {
    const candidate = process.env.RELEASE_NOTES_FILE || path.join(rootDir, "release-notes.json");
    try {
        const raw = fs.readFileSync(candidate, "utf8");
        const parsed = JSON.parse(raw) as Partial<ChangelogRelease>;
        if (!parsed || typeof parsed.markdown !== "string" || !parsed.markdown.trim()) return null;
        const noteVersion = normalizeVersionString(parsed.version || currentVersion);
        if (parsed.version && !versionsMatch(noteVersion, currentVersion)) return null;
        return {
            version: noteVersion,
            date: typeof parsed.date === "string" ? parsed.date : undefined,
            url: typeof parsed.url === "string" ? parsed.url : undefined,
            markdown: parsed.markdown.trim(),
            sections: parseReleaseSections(parsed.markdown),
        };
    } catch {
        return null;
    }
}

/** 读取本地 CHANGELOG.md 与打包发版说明，结合当前版本与已读状态返回弹窗决策 */
export function getChangelogData(options?: {
    rootDir?: string;
    configDir?: string;
    userKey?: string;
    currentVersion?: string;
}): ChangelogResponsePayload {
    const rootDir = options?.rootDir || process.cwd();
    const currentVersion = normalizeVersionString(options?.currentVersion || getAppVersion());
    const userKey = options?.userKey || "default";

    const changelogPath = process.env.CHANGELOG_FILE || path.join(rootDir, "CHANGELOG.md");
    let releases: ChangelogRelease[] = [];
    try {
        const content = fs.readFileSync(changelogPath, "utf8");
        releases = parseChangelogMarkdown(content);
    } catch (error) {
        if ((error as NodeJS.ErrnoException)?.code !== "ENOENT") {
            logger.warn({ error, changelogPath }, "Failed to read CHANGELOG.md");
        }
    }

    const packagedNote = readPackagedReleaseNote(rootDir, currentVersion);
    if (packagedNote && !releases.some((r) => versionsMatch(r.version, packagedNote.version))) {
        releases = [packagedNote, ...releases];
    }

    const currentRelease =
        releases.find((r) => versionsMatch(r.version, currentVersion))
        ?? packagedNote
        ?? null;

    const state = readChangelogState(getStateFilePath(options?.configDir));
    const seenVersion = typeof state.seenVersions?.[userKey] === "string" ? state.seenVersions[userKey] : null;
    const shouldShowPopup = Boolean(currentRelease) && !versionsMatch(seenVersion, currentVersion);

    return {
        version: currentVersion,
        seenVersion,
        shouldShowPopup,
        currentRelease,
        releases,
    };
}

/** 持久化记录某个版本已经被当前用户确认查看 */
export function markChangelogVersionSeen(
    version: string,
    options?: { configDir?: string; userKey?: string },
): string {
    const normalized = normalizeVersionString(version) || normalizeVersionString(getAppVersion());
    const userKey = options?.userKey || "default";
    const statePath = getStateFilePath(options?.configDir);
    const current = readChangelogState(statePath);
    const next: ChangelogStateFile = {
        ...current,
        seenVersions: {
            ...(current.seenVersions ?? {}),
            [userKey]: normalized,
        },
    };
    writeChangelogState(statePath, next);
    return normalized;
}
