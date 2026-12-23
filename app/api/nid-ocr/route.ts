import { NextResponse } from 'next/server'

const BANGLA_DIGITS: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
}

const normalizeDigits = (value: unknown): string => {
  if (typeof value !== 'string' && typeof value !== 'number') return ''
  return String(value)
    .replace(/[০-৯]/g, (ch) => BANGLA_DIGITS[ch] ?? ch)
    .replace(/\D/g, '')
}

const normalizeDate = (value: unknown): string => {
  if (typeof value !== 'string') return ''
  const trimmed = value.trim().replace(/[০-৯]/g, (ch) => BANGLA_DIGITS[ch] ?? ch)
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed
  const dmy = trimmed.match(/^(\d{1,2})[\s/\-.](\d{1,2})[\s/\-.](\d{4})$/)
  if (dmy) {
    const day = Number(dmy[1])
    const month = Number(dmy[2])
    const year = Number(dmy[3])
    if (year >= 1900 && year <= 2030 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    }
  }
  const parsed = new Date(trimmed)
  if (!Number.isNaN(parsed.getTime())) {
    const year = parsed.getFullYear()
    if (year >= 1900 && year <= 2030) {
      const m = String(parsed.getMonth() + 1).padStart(2, '0')
      const d = String(parsed.getDate()).padStart(2, '0')
      return `${year}-${m}-${d}`
    }
  }
  return ''
}

const normalizeText = (value: unknown): string =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : ''

const normalizeFaceBox = (value: unknown): [number, number, number, number] | null => {
  let raw: unknown[] | null = null
  if (Array.isArray(value) && value.length === 4) {
    raw = value
  } else if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>
    if ('ymin' in obj && 'xmin' in obj && 'ymax' in obj && 'xmax' in obj) {
      raw = [obj.ymin, obj.xmin, obj.ymax, obj.xmax]
    }
  }
  if (!raw) return null
  const nums = raw.map((n) => Number(n))
  if (nums.some((n) => !Number.isFinite(n))) return null
  const [ymin, xmin, ymax, xmax] = nums.map((n) => Math.max(0, Math.min(1000, n)))
  if (ymax - ymin < 20 || xmax - xmin < 20) return null
  return [ymin, xmin, ymax, xmax]
}

const MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-3.5-flash',
  'gemini-flash-latest',
] as const

async function callGeminiVision(apiKey: string, mimeType: string, base64Data: string, prompt: string) {
  let lastError = 'Gemini request failed'

  for (const model of MODELS) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType,
                  data: base64Data,
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      }),
    })

    if (!res.ok) {
      const errBody = await res.text().catch(() => '')
      lastError = `${model} (${res.status}): ${errBody.slice(0, 200)}`
      if (res.status === 404 || res.status === 429 || res.status >= 500) {
        continue
      }
      throw new Error(lastError)
    }

    const json = await res.json()
    const text = json?.candidates?.[0]?.content?.parts?.[0]?.text
    if (typeof text === 'string' && text.trim()) {
      const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
      return JSON.parse(cleaned)
    }
    lastError = `${model}: Empty response`
  }

  throw new Error(lastError)
}

export async function POST(request: Request) {
  try {
    const apiKey = process.env.GEMINI_API_KEY?.trim()
    if (!apiKey) {
      return NextResponse.json(
        { configured: false, error: 'GEMINI_API_KEY is not configured.' },
        { status: 503 },
      )
    }

    const formData = await request.formData()
    const file = formData.get('file') as File | null
    const side = String(formData.get('side') || 'front').toLowerCase()

    if (!file || !file.type.startsWith('image/')) {
      return NextResponse.json({ error: 'Valid image file is required.' }, { status: 400 })
    }

    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json({ error: 'Image is too large.' }, { status: 400 })
    }

    const buffer = Buffer.from(await file.arrayBuffer())
    const base64Data = buffer.toString('base64')
    const mimeType = file.type || 'image/jpeg'

    if (side === 'imei') {
      const prompt = `You are an expert OCR reader for mobile phone IMEI numbers (from a phone screen showing *#06#, Settings > About Phone, or a phone box sticker).
Extract all IMEI numbers visible in the image (usually 1 or 2 numbers, each 15 digits long; ignore serial numbers, MEID, EID, or barcodes that are not IMEI).
Return ONLY valid JSON with this exact schema:
{
  "imeis": ["15-digit IMEI 1", "15-digit IMEI 2"]
}`
      const parsed = await callGeminiVision(apiKey, mimeType, base64Data, prompt)
      const rawList = Array.isArray(parsed?.imeis) ? parsed.imeis : []
      const seen = new Set<string>()
      const imeis: string[] = []
      for (const item of rawList) {
        const digits = normalizeDigits(item)
        if (digits.length >= 14 && digits.length <= 16 && !seen.has(digits)) {
          seen.add(digits)
          imeis.push(digits)
          if (imeis.length >= 2) break
        }
      }
      return NextResponse.json({
        configured: true,
        side: 'imei',
        data: {
          imeis,
          imei: imeis.join(', '),
        },
      })
    }

    if (side === 'back') {
      const prompt = `You are an expert OCR reader for Bangladesh National ID (NID) cards (both Smart NID and old laminated NID).
Read the BACK side of this Bangladesh NID card image and extract the permanent address in BOTH Bangla and clean English.
Return ONLY valid JSON with this exact schema:
{
  "permanentAddress": "Full address written after 'ঠিকানা:' in clean Bangla text (without 'ঠিকানা:'). Empty string if unreadable.",
  "permanentAddressEn": "Same permanent address translated/transliterated into clean Title Case English. Empty string if unreadable."
}`
      const parsed = await callGeminiVision(apiKey, mimeType, base64Data, prompt)
      const address = normalizeText(parsed?.permanentAddress).replace(/^ঠিকানা\s*[:：\-]?\s*/i, '')
      const addressEn = normalizeText(parsed?.permanentAddressEn).replace(/^Address\s*[:：\-]?\s*/i, '')
      return NextResponse.json({
        configured: true,
        side: 'back',
        data: {
          permanentAddress: address,
          permanentAddressEn: addressEn,
        },
      })
    }

    const prompt = `You are an expert OCR reader for Bangladesh identity documents:
1) Bangladesh National ID (NID) Front (Smart NID or old laminated NID)
2) Bangladesh Birth Registration Certificate (জন্ম নিবন্ধন সনদ — old English UPBD Form 3A, old Bangla জন্মনি ফরম-৩, old English BDR Form-3, or new bilingual BDRIS certificate with QR/barcode).

Read this document image carefully and return ONLY valid JSON with BOTH Bangla and clean Title Case English for every name/address field (transliterate if the document only has one language):
{
  "docType": "nid" or "birth_certificate",
  "fullName": "Person's full name in natural BANGLA (use exact Bangla if printed; transliterate if English-only). Empty string if not found.",
  "fullNameEn": "Person's full name in clean Title Case ENGLISH (use exact English if printed; transliterate if Bangla-only). Empty string if not found.",
  "fatherName": "Father's name in natural BANGLA. Empty string if not found.",
  "fatherNameEn": "Father's name in clean Title Case ENGLISH. Empty string if not found.",
  "motherName": "Mother's name in natural BANGLA. Empty string if not found.",
  "motherNameEn": "Mother's name in clean Title Case ENGLISH. Empty string if not found.",
  "nidNumber": "For NID: 10, 13, or 17-digit NID/ID number. For Birth Certificate: 17-digit Birth Registration Number (English digits only, no spaces). Empty string if not found.",
  "dateOfBirth": "Date of birth strictly as YYYY-MM-DD (convert DD-MM-YYYY, DD/MM/YYYY, or boxed DD MM YYYY). Empty string if not found.",
  "permanentAddress": "If Permanent Address / স্থায়ী ঠিকানা is printed on this image (e.g. Birth Certificate), return it in natural BANGLA. Empty string if not printed.",
  "permanentAddressEn": "Same Permanent Address in clean Title Case ENGLISH if printed on this image. Empty string if not printed.",
  "faceBox": [ymin, xmin, ymax, xmax] or null
}
Rules for faceBox:
- ONLY for an NID card with a printed portrait photo of the person: return [ymin, xmin, ymax, xmax] integers in 0..1000 range.
- For a Birth Certificate (which has no person photo — ignore government seals, logos, or QR codes): ALWAYS return null.`

    const parsed = await callGeminiVision(apiKey, mimeType, base64Data, prompt)
    const docType = parsed?.docType === 'birth_certificate' ? 'birth_certificate' : 'nid'

    return NextResponse.json({
      configured: true,
      side: 'front',
      docType,
      data: {
        fullName: normalizeText(parsed?.fullName),
        fullNameEn: normalizeText(parsed?.fullNameEn),
        fatherName: normalizeText(parsed?.fatherName),
        fatherNameEn: normalizeText(parsed?.fatherNameEn),
        motherName: normalizeText(parsed?.motherName),
        motherNameEn: normalizeText(parsed?.motherNameEn),
        nidNumber: normalizeDigits(parsed?.nidNumber),
        dateOfBirth: normalizeDate(parsed?.dateOfBirth),
        permanentAddress: normalizeText(parsed?.permanentAddress).replace(/^ঠিকানা\s*[:：\-]?\s*/i, ''),
        permanentAddressEn: normalizeText(parsed?.permanentAddressEn).replace(/^Address\s*[:：\-]?\s*/i, ''),
        faceBox: docType === 'birth_certificate' ? null : normalizeFaceBox(parsed?.faceBox),
      },
    })
  } catch (error) {
    console.error('NID OCR error:', error)
    return NextResponse.json(
      { error: 'Unable to read NID details automatically.' },
      { status: 500 },
    )
  }
}
