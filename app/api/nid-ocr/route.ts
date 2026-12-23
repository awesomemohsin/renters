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
Read the BACK side of this Bangladesh NID card image and extract the permanent address.
Return ONLY valid JSON with this exact schema:
{
  "permanentAddress": "Full address written after 'ঠিকানা:' in clean Bangla text (remove the 'ঠিকানা:' label itself). Empty string if unreadable."
}`
      const parsed = await callGeminiVision(apiKey, mimeType, base64Data, prompt)
      const address = normalizeText(parsed?.permanentAddress).replace(/^ঠিকানা\s*[:：\-]?\s*/i, '')
      return NextResponse.json({
        configured: true,
        side: 'back',
        data: {
          permanentAddress: address,
        },
      })
    }

    const prompt = `You are an expert OCR reader for Bangladesh National ID (NID) cards (both Smart NID and old laminated NID).
Read the FRONT side of this Bangladesh NID card image carefully and return ONLY valid JSON with this exact schema:
{
  "fullName": "The person's full name in BANGLA (from the 'নাম:' line). Only use English Name if Bangla name is completely unreadable. Empty string if not found.",
  "fatherName": "Father's name in BANGLA (from 'পিতা:' line). Empty string if not found.",
  "motherName": "Mother's name in BANGLA (from 'মাতা:' line). Empty string if not found.",
  "nidNumber": "The NID / ID number in English digits only (no spaces, 10, 13, or 17 digits). Empty string if not found.",
  "dateOfBirth": "Date of birth formatted strictly as YYYY-MM-DD (e.g. 1995-08-14). Empty string if not found.",
  "faceBox": [ymin, xmin, ymax, xmax]
}
Rules for faceBox:
- Locate the rectangular portrait photo of the cardholder printed on the NID card (include head and shoulders inside the portrait rectangle).
- Coordinates must be integers in the 0 to 1000 normalized range: [ymin, xmin, ymax, xmax].
- Return null for faceBox if no portrait photo is visible.`

    const parsed = await callGeminiVision(apiKey, mimeType, base64Data, prompt)

    return NextResponse.json({
      configured: true,
      side: 'front',
      data: {
        fullName: normalizeText(parsed?.fullName),
        fatherName: normalizeText(parsed?.fatherName),
        motherName: normalizeText(parsed?.motherName),
        nidNumber: normalizeDigits(parsed?.nidNumber),
        dateOfBirth: normalizeDate(parsed?.dateOfBirth),
        faceBox: normalizeFaceBox(parsed?.faceBox),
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
