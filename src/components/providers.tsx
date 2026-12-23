"use client";

import { LanguageProvider } from "@/contexts/LanguageContext";
import { TimeZoneProvider } from "@/contexts/TimeZoneContext";
import { AppShell } from "@/components/app-shell";
import { FeedbackHost } from "@/components/ui/feedback-host";

export function Providers({ children, timeZone }: { children: React.ReactNode; timeZone?: string }) {
    return (
        <LanguageProvider>
            <TimeZoneProvider initialTimeZone={timeZone}>
                <AppShell>{children}</AppShell>
                <FeedbackHost />
            </TimeZoneProvider>
        </LanguageProvider>
    );
}
