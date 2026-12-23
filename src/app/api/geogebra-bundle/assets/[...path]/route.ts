import fs from 'node:fs';
import { NextResponse } from 'next/server';
import { resolveBundleAssetPath } from '@/lib/geogebra-bundle';

export const dynamic = 'force-dynamic';

/** 提供本地已缓存的 GeoGebra 离线静态资源（仅允许白名单后缀，防路径穿越） */
export async function GET(
    _req: Request,
    { params }: { params: Promise<{ path: string[] }> }
) {
    const { path: segments } = await params;
    const resolved = resolveBundleAssetPath(segments);
    if (!resolved) {
        return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    try {
        const data = fs.readFileSync(resolved.filePath);
        return new NextResponse(new Uint8Array(data), {
            status: 200,
            headers: {
                'Content-Type': resolved.contentType,
                'Cache-Control': 'public, max-age=86400',
                'X-Content-Type-Options': 'nosniff',
            },
        });
    } catch {
        return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
}
