import { NextResponse } from "next/server";
import { removeGeogebraBundle } from "@/lib/geogebra-bundle";

export const dynamic = "force-dynamic";

/** 取消下载并删除已缓存的 GeoGebra 离线包 */
export async function DELETE() {
    const status = removeGeogebraBundle();
    return NextResponse.json({
        ...status,
        canManage: true,
    });
}
