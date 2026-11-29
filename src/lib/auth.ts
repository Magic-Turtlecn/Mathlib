import { NextAuthOptions } from "next-auth"
import { PrismaAdapter } from "@next-auth/prisma-adapter"
import CredentialsProvider from "next-auth/providers/credentials"
import { prisma } from "@/lib/prisma"
import { compare } from "bcryptjs"
import { createLogger } from "@/lib/logger"

const logger = createLogger('auth');

export const authOptions: NextAuthOptions = {
    adapter: PrismaAdapter(prisma),
    session: {
        strategy: "jwt",
    },
    // @ts-expect-error trustHost is a valid option in newer NextAuth versions but types might be lagging
    trustHost: true,
    pages: {
        signIn: "/login",
    },
    // Force using a single cookie name to avoid HTTP/HTTPS mismatches in proxy environments
    // This allows running without NEXTAUTH_URL behind Cloudflare Tunnel
    cookies: {
        sessionToken: {
            name: "next-auth.session-token",
            options: {
                httpOnly: true,
                sameSite: "lax",
                path: "/",
                // Only use secure cookies if explicitly running on HTTPS (via NEXTAUTH_URL)
                // This enables HTTP local IP access in Docker/Production if NEXTAUTH_URL is unset
                secure: process.env.NODE_ENV === "production" && process.env.NEXTAUTH_URL?.startsWith("https"),
            },
        },
    },
    providers: [
        CredentialsProvider({
            name: "Credentials",
            credentials: {
                email: { label: "Email", type: "email" },
                password: { label: "Password", type: "password" },
                autoLogin: { label: "AutoLogin", type: "text" },
            },
            async authorize(credentials) {
                logger.debug({ email: credentials?.email, autoLogin: credentials?.autoLogin }, 'Authorize called');

                // 单用户免密自动登录支持（仅在显式开启 SINGLE_USER_MODE 时生效）
                if (credentials?.autoLogin === 'true' && process.env.SINGLE_USER_MODE === 'true') {
                    const defaultUser = await prisma.user.findFirst({
                        where: { role: 'admin', isActive: true },
                        orderBy: { createdAt: 'asc' },
                    }) || await prisma.user.findFirst({
                        where: { isActive: true },
                        orderBy: { createdAt: 'asc' },
                    });

                    if (defaultUser) {
                        logger.info({ email: defaultUser.email }, 'Auto-login successful');
                        return {
                            id: defaultUser.id,
                            email: defaultUser.email,
                            name: defaultUser.name,
                            role: defaultUser.role,
                        };
                    }
                }

                if (!credentials?.email || !credentials?.password) {
                    logger.debug('Missing credentials');
                    return null
                }

                const user = await prisma.user.findUnique({
                    where: {
                        email: credentials.email
                    }
                })

                if (!user) {
                    logger.debug('User not found');
                    return null
                }

                // Check if user is active
                if (!user.isActive) {
                    logger.warn('User is disabled');
                    throw new Error("Account is disabled")
                }

                const isPasswordValid = await compare(credentials.password, user.password)

                if (!isPasswordValid) {
                    logger.debug('Invalid password');
                    return null
                }

                logger.info({ email: user.email }, 'Login successful');

                return {
                    id: user.id,
                    email: user.email,
                    name: user.name,
                    role: user.role,
                }
            }
        })
    ],
    // Enable debug messages in the console
    debug: true,
    logger: {
        error(code, metadata) {
            logger.error({ code, metadata }, 'NextAuth error');
        },
        warn(code) {
            logger.warn({ code }, 'NextAuth warning');
        },
        debug(code, metadata) {
            logger.debug({ code, metadata }, 'NextAuth debug');
        }
    },
    callbacks: {
        async session({ session, token }) {
            logger.debug({ userId: token.id }, 'Session callback');
            let userId = token.id as string | undefined;
            let role = token.role as string | undefined;

            if ((!userId || userId === 'admin') && token.email) {
                try {
                    const dbUser = await prisma.user.findUnique({
                        where: { email: token.email as string },
                    }) || await prisma.user.findFirst({
                        where: { role: 'admin', isActive: true },
                        orderBy: { createdAt: 'asc' },
                    });
                    if (dbUser) {
                        userId = dbUser.id;
                        role = dbUser.role;
                    }
                } catch (e) {
                    logger.error({ error: e }, 'Error looking up user for session');
                }
            }

            return {
                ...session,
                user: {
                    ...session.user,
                    id: userId || 'admin',
                    role: role || 'admin',
                }
            }
        },
        async jwt({ token, user }) {
            if (user) {
                logger.debug({ userId: user.id }, 'JWT callback - Initial signin');
                return {
                    ...token,
                    id: user.id,
                    role: user.role,
                }
            }
            if ((!token.id || token.id === 'admin') && token.email) {
                try {
                    const dbUser = await prisma.user.findUnique({
                        where: { email: token.email as string },
                    }) || await prisma.user.findFirst({
                        where: { role: 'admin', isActive: true },
                        orderBy: { createdAt: 'asc' },
                    });
                    if (dbUser) {
                        token.id = dbUser.id;
                        token.role = dbUser.role;
                    }
                } catch (e) {
                    logger.error({ error: e }, 'Error looking up user for jwt');
                }
            }
            logger.debug('JWT callback - Subsequent call');
            return token
        }
    }
}

// Log startup check
logger.info({
    NODE_ENV: process.env.NODE_ENV,
    NEXTAUTH_URL: process.env.NEXTAUTH_URL,
    HAS_SECRET: !!process.env.NEXTAUTH_SECRET,
    AUTH_TRUST_HOST: process.env.AUTH_TRUST_HOST
}, 'AuthConfig loading');
