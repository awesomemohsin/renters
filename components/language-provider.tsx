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
const COOKIE_KEY = 'renters_lang'

function writeLangCookie(value: Language) {
  try {
    document.cookie = `${COOKIE_KEY}=${value}; path=/; max-age=31536000; SameSite=Lax`
  } catch {
    // Ignore cookie errors
  }
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'bn',
  setLang: () => {},
  toggleLang: () => {},
  t: (key) => translations.bn[key],
})

export function LanguageProvider({
  children,
  initialLang = 'bn',
}: {
  children: ReactNode
  initialLang?: Language
}) {
  // Matches server-rendered cookie language immediately — zero reload flash & zero hydration mismatch
  const [lang, setLangState] = useState<Language>(initialLang)

  useEffect(() => {
    try {
      // One-time migration if user previously had localStorage saved before cookie was added
      const hasCookie = document.cookie.includes(`${COOKIE_KEY}=`)
      if (!hasCookie) {
        const saved = window.localStorage.getItem(STORAGE_KEY)
        if (saved === 'en' || saved === 'bn') {
          writeLangCookie(saved)
          if (saved !== lang) setLangState(saved)
        }
      }
    } catch {
      // Ignore storage access errors
    }
  }, [lang])

  useEffect(() => {
    try {
      document.documentElement.lang = lang
    } catch {
      // Ignore
    }
  }, [lang])

  const setLang = (next: Language) => {
    setLangState(next)
    writeLangCookie(next)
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
