"use client";

import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { ShortIdLocator } from "@/components/short-id-locator";
import { ErrorList } from "@/components/error-list";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePageTitle } from "@/lib/page-title";

export default function NotebooksPage() {
    const { t } = useLanguage();
    usePageTitle(t.nav?.notebooks || "题库");

    return (
        <main className="mx-auto min-h-screen max-w-6xl px-4 py-6 md:px-8 md:py-8">
            <div className="space-y-6">
                <PageHeader
                    title={t.nav?.notebooks || "题库"}
                    description="浏览、检索和管理全部数学题目"
                    actions={
                        <Link href="/">
                            <Button aria-label={t.home?.uploadTitle || "录入题目"}>
                                <Plus className="h-4 w-4" />
                                <span className="hidden sm:inline">{t.home?.uploadTitle || "录入题目"}</span>
                            </Button>
                        </Link>
                    }
                />

                <ShortIdLocator />

                <ErrorList />
            </div>
        </main>
    );
}
