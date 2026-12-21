'use client'

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { translations, type Language, type TranslationKey } from '@/lib/i18n'

type LanguageContextValue = {
  lang: Language
  setLang: (lang: Language) => void
  toggleLang: () => void
  t: (key: TranslationKey) => string
}

const STORAGE_KEY = 'renters_language'

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'bn',
  setLang: () => {},
  toggleLang: () => {},
  t: (key) => translations.bn[key],
})

export function LanguageProvider({ children }: { children: ReactNode }) {
  // Default language is Bangla ('bn') on both SSR and initial client render to avoid hydration mismatch
  const [lang, setLangState] = useState<Language>('bn')

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY)
      if (saved === 'en' || saved === 'bn') {
        setLangState(saved)
      }
    } catch {
      // Ignore storage access errors
    }
  }, [])

  useEffect(() => {
    try {
      document.documentElement.lang = lang
    } catch {
      // Ignore
    }
  }, [lang])

  const setLang = (next: Language) => {
    setLangState(next)
    try {
      window.localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // Ignore
    }
  }

  const toggleLang = () => {
    setLang(lang === 'bn' ? 'en' : 'bn')
  }

  const t = (key: TranslationKey): string => {
    return translations[lang][key] ?? translations.en[key] ?? key
  }

  return (
    <LanguageContext.Provider value={{ lang, setLang, toggleLang, t }}>
      {children}
    </LanguageContext.Provider>
  )
}

export function useLanguage() {
  return useContext(LanguageContext)
}
