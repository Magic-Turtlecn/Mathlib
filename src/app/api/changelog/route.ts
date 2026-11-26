import { NextResponse } from "next/server";
import { getAppVersion } from "@/lib/app-version";
import { getChangelogData, markChangelogVersionSeen } from "@/lib/changelog";
import { getCurrentUser } from "@/lib/current-user";
import { badRequest, unauthorized } from "@/lib/api-errors";

export const dynamic = "force-dynamic";

/**
 * GET /api/changelog
 * 返回当前版本号、对应更新日志、历史更新条目及是否需要自动弹窗一次
 */
export async function GET() {
    const user = await getCurrentUser();
    if (!user) {
        return unauthorized("Authentication required");
    }
    return NextResponse.json(getChangelogData({ userKey: user.id }));
}

/**
 * POST /api/changelog
 * 记录用户已查看当前版本的更新日志，确保同一版本不再自动弹出
 */
export async function POST(req: Request) {
    const user = await getCurrentUser();
    if (!user) {
        return unauthorized("Authentication required");
    }

    let body: { version?: unknown } | null = null;
    try {
        body = await req.json();
    } catch {
        body = null;
    }

    const target = body?.version !== undefined
        ? typeof body.version === "string" ? body.version.trim() : ""
        : getAppVersion();

    if (!target || target.length > 64) {
        return badRequest("Invalid version");
    }

    const seenVersion = markChangelogVersionSeen(target, { userKey: user.id });
    return NextResponse.json({ ok: true, seenVersion });
}
