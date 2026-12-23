import { NextResponse } from "next/server";
import { getGeogebraBundleStatus } from "@/lib/geogebra-bundle";

export const dynamic = "force-dynamic";

/** 获取 GeoGebra 离线包缓存状态与下载进度 */
export async function GET() {
    const status = getGeogebraBundleStatus();
    return NextResponse.json({
        ...status,
        canManage: true,
    });
}
