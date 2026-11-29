import { NextResponse } from "next/server";
import { getToken, encode } from "next-auth/jwt";
import type { NextRequest } from "next/server";
import { createLogger } from "@/lib/logger";

const logger = createLogger('middleware');

export const DEFAULT_ADMIN_TOKEN = {
    id: "admin",
    email: "admin@localhost",
    name: "Admin",
    role: "admin",
};

export function isSingleUserMode(): boolean {
    return process.env.SINGLE_USER_MODE === 'true';
}

export async function middleware(req: NextRequest) {
    // Debug logging for middleware
    logger.debug({ method: req.method, path: req.nextUrl.pathname }, 'Processing request');

    try {
        const isSingleUser = isSingleUserMode();
        const secret = process.env.NEXTAUTH_SECRET
            || (process.env.NODE_ENV !== "production" ? "supersecret-dev-secret" : undefined);
        const token = secret
            ? await getToken({
                req,
                secret,
                cookieName: "next-auth.session-token", // Explicitly look for the standardized cookie
            })
            : null;

        const isAuth = !!token;
        const isAuthPage = req.nextUrl.pathname.startsWith("/login") || req.nextUrl.pathname.startsWith("/register");
        const isAdminPage = req.nextUrl.pathname.startsWith("/admin");

        logger.debug({
            path: req.nextUrl.pathname,
            isAuth,
            isAuthPage,
            isSingleUser,
            hasToken: !!token,
            cookies: req.cookies.getAll().map(c => c.name)
        }, 'Auth status');

        // 单用户免登录模式逻辑
        if (isSingleUser) {
            // 访问登录或注册页直接重定向到首页
            if (isAuthPage) {
                return NextResponse.redirect(new URL("/", req.url));
            }

            // 未登录时自动签发 admin 会话 Cookie 并放行
            if (!isAuth && secret) {
                const sessionToken = await encode({
                    token: DEFAULT_ADMIN_TOKEN,
                    secret,
                    maxAge: 30 * 24 * 60 * 60,
                });

                req.cookies.set("next-auth.session-token", sessionToken);
                const response = NextResponse.next({
                    request: {
                        headers: req.headers,
                    },
                });

                response.cookies.set("next-auth.session-token", sessionToken, {
                    httpOnly: true,
                    sameSite: "lax",
                    path: "/",
                    secure: process.env.NODE_ENV === "production" && process.env.NEXTAUTH_URL?.startsWith("https"),
                    maxAge: 30 * 24 * 60 * 60,
                });

                return response;
            }

            return undefined;
        }

        if (isAuthPage) {
            if (isAuth) {
                logger.debug('Redirecting authenticated user to /');
                return NextResponse.redirect(new URL("/", req.url));
            }
            return null;
        }

        if (!isAuth) {
            let from = req.nextUrl.pathname;
            if (req.nextUrl.search) {
                from += req.nextUrl.search;
            }

            logger.debug({ callbackUrl: from }, 'Redirecting unauthenticated user to login');
            return NextResponse.redirect(
                new URL(`/login?callbackUrl=${encodeURIComponent(from)}`, req.url)
            );
        }

        // Admin route protection: only allow users with admin role
        if (isAdminPage && token?.role !== "admin") {
            logger.warn({ userId: token?.id, path: req.nextUrl.pathname }, 'Non-admin user attempting to access admin area');
            return NextResponse.redirect(new URL("/", req.url));
        }
    } catch (e) {
        logger.error({ error: e }, 'Error processing token');
        return NextResponse.next();
    }
}

export const config = {
    matcher: [
        /*
         * Match all request paths except for the ones starting with:
         * - api (API routes)
         * - _next/static (static files)
         * - _next/image (image optimization files)
         * - favicon.ico (favicon file)
         * - icons/、manifest.webmanifest（PWA 图标与清单，登录页也要能加载）
         * - sw.js、offline.html（Service Worker 与离线页，未登录时也要能加载）
         */
        "/((?!api|_next/static|_next/image|favicon.ico|icons/|manifest.webmanifest|sw.js|offline.html).*)",
    ],
};
