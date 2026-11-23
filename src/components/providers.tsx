"use client";

import { useEffect, useRef } from "react";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { SessionProvider, useSession, signIn } from "next-auth/react";
import { TimeZoneProvider } from "@/contexts/TimeZoneContext";
import { AppShell } from "@/components/app-shell";
import { BackgroundTasksButton } from "@/components/background-tasks-button";
import { FeedbackHost } from "@/components/ui/feedback-host";
import { ServiceWorkerRegister } from "@/components/service-worker-register";

function AutoAuthSync() {
    const { status } = useSession();
    const isAttemptingRef = useRef(false);

    useEffect(() => {
        if (status === "unauthenticated" && !isAttemptingRef.current) {
            isAttemptingRef.current = true;
            signIn("credentials", { autoLogin: "true", redirect: false }).finally(() => {
                isAttemptingRef.current = false;
            });
        }
    }, [status]);

    return null;
}

export function Providers({ children, timeZone }: { children: React.ReactNode; timeZone?: string }) {
    return (
        <SessionProvider>
            <AutoAuthSync />
            <LanguageProvider>
                <TimeZoneProvider initialTimeZone={timeZone}>
                    <AppShell>{children}</AppShell>
                    <BackgroundTasksButton />
                    <FeedbackHost />
                    <ServiceWorkerRegister />
                </TimeZoneProvider>
            </LanguageProvider>
        </SessionProvider>
    );
}
