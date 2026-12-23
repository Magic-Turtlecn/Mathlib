import { NextResponse } from "next/server";
import { startGeogebraBundleDownload } from "@/lib/geogebra-bundle";

export const dynamic = "force-dynamic";

/** 触发后台下载并解压 GeoGebra 官方离线包到本地数据目录 */
export async function POST() {
    const status = startGeogebraBundleDownload();
    return NextResponse.json({
        ...status,
        canManage: true,
    });
}
