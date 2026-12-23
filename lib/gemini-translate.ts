import type { ResidentEnFields } from '@/lib/resident-i18n'

const TRANSLATE_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-3.5-flash',
] as const

const hasBangla = (s: string) => /[\u0980-\u09FF]/.test(s)
const hasLatin = (s: string) => /[A-Za-z]/.test(s)

type BilingualInput = {
  fullName?: string
  nickname?: string
  fatherName?: string
  motherName?: string
  spouseName?: string
  permanentAddress?: string
  en?: Partial<ResidentEnFields> | null
}

type BilingualResult = {
  bn: Required<ResidentEnFields>
  en: Required<ResidentEnFields>
}

const KEYS: Array<keyof ResidentEnFields> = [
  'fullName',
  'nickname',
  'fatherName',
  'motherName',
  'spouseName',
  'permanentAddress',
]

export async function ensureBilingualResidentFields(
  input: BilingualInput,
): Promise<BilingualResult> {
  const bn: Required<ResidentEnFields> = {
    fullName: (input.fullName || '').trim(),
    nickname: (input.nickname || '').trim(),
    fatherName: (input.fatherName || '').trim(),
    motherName: (input.motherName || '').trim(),
    spouseName: (input.spouseName || '').trim(),
    permanentAddress: (input.permanentAddress || '').trim(),
  }
  const en: Required<ResidentEnFields> = {
    fullName: (input.en?.fullName || '').trim(),
    nickname: (input.en?.nickname || '').trim(),
    fatherName: (input.en?.fatherName || '').trim(),
    motherName: (input.en?.motherName || '').trim(),
    spouseName: (input.en?.spouseName || '').trim(),
    permanentAddress: (input.en?.permanentAddress || '').trim(),
  }

  // Determine which fields still need a Bangla or English counterpart
  const toTranslate: Record<string, string> = {}
  for (const key of KEYS) {
    const bnVal = bn[key]
    const enVal = en[key]
    if (!bnVal && !enVal) continue
    // If bnVal is actually English-only and enVal is empty, copy to enVal and request Bangla
    if (bnVal && !hasBangla(bnVal) && hasLatin(bnVal) && !enVal) {
      en[key] = bnVal
    }
    const needBn = !bn[key] || (!hasBangla(bn[key]) && hasLatin(bn[key]))
    const needEn = !en[key] || (hasBangla(en[key]) && !hasLatin(en[key]))
    if (needBn || needEn) {
      toTranslate[key] = bnVal || enVal
    }
  }

  if (Object.keys(toTranslate).length === 0) {
    return { bn, en }
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim()
  if (!apiKey) {
    for (const key of KEYS) {
      if (!en[key] && bn[key]) en[key] = bn[key]
      if (!bn[key] && en[key]) bn[key] = en[key]
    }
    return { bn, en }
  }

  const prompt = `Transliterate/translate these Bangladeshi person/address fields into BOTH natural Bangla ("bn") and clean Title Case English ("en").
Input JSON:
${JSON.stringify(toTranslate)}

Return ONLY valid JSON with exact shape:
{
  "bn": { "<same keys>": "Bangla string" },
  "en": { "<same keys>": "Title Case English string" }
}`

  for (const model of TRANSLATE_MODELS) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 6000)
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
          },
        }),
      })
      if (!res.ok) {
        if (res.status === 404 || res.status === 429 || res.status >= 500) continue
        break
      }
      const json = await res.json()
      const text = json?.candidates?.[0]?.content?.parts?.[0]?.text
      if (typeof text === 'string' && text.trim()) {
        const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
        const parsed = JSON.parse(cleaned) as {
          bn?: Record<string, unknown>
          en?: Record<string, unknown>
        }
        for (const key of Object.keys(toTranslate) as Array<keyof ResidentEnFields>) {
          const nextBn = typeof parsed?.bn?.[key] === 'string' ? parsed.bn[key].trim() : ''
          const nextEn = typeof parsed?.en?.[key] === 'string' ? parsed.en[key].trim() : ''
          if (nextBn) bn[key] = nextBn
          if (nextEn) en[key] = nextEn
        }
        break
      }
    } catch {
      // Fallback to next model or keep original values gracefully
    } finally {
      clearTimeout(timer)
    }
  }

  // Final safety fallback: never leave a populated field blank in either language
  for (const key of KEYS) {
    if (!en[key] && bn[key]) en[key] = bn[key]
    if (!bn[key] && en[key]) bn[key] = en[key]
  }

  return { bn, en }
}
