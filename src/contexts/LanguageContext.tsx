"use client";

import React, { createContext, useContext } from "react";
import { translations, type Language, type Translations } from "@/lib/translations";

interface LanguageContextType {
    language: Language;
    setLanguage: (lang: Language) => void;
    t: Translations;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

const noop = () => undefined;

export function LanguageProvider({ children }: { children: React.ReactNode }) {
    const value: LanguageContextType = {
        language: "zh",
        setLanguage: noop,
        t: translations.zh,
    };

    return (
        <LanguageContext.Provider value={value}>
            {children}
        </LanguageContext.Provider>
    );
}

export function useLanguage() {
    const context = useContext(LanguageContext);
    if (context === undefined) {
        throw new Error("useLanguage must be used within a LanguageProvider");
    }
    return context;
}
