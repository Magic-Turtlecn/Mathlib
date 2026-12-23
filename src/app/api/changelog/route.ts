import { NextResponse } from "next/server";
import { getAppVersion } from "@/lib/app-version";
import { getChangelogData, markChangelogVersionSeen } from "@/lib/changelog";
import { getLocalUser } from "@/lib/local-user";
import { badRequest } from "@/lib/api-errors";

export const dynamic = "force-dynamic";

export async function GET() {
    const user = await getLocalUser();
    return NextResponse.json(getChangelogData({ userKey: user.id }));
}

export async function POST(req: Request) {
    const user = await getLocalUser();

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
