import crypto from 'node:crypto'

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function base32Encode(buffer: Buffer): string {
  let bits = 0
  let value = 0
  let output = ''

  for (let i = 0; i < buffer.length; i++) {
    value = (value << 8) | buffer[i]
    bits += 8
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31]
  }
  return output
}

export function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, '')
  let bits = 0
  let value = 0
  const bytes: number[] = []

  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i])
    if (idx === -1) continue
    value = (value << 5) | idx
    bits += 5
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return Buffer.from(bytes)
}

export function generateTotpSecret(): string {
  return base32Encode(crypto.randomBytes(20))
}

export function buildOtpAuthUrl(username: string, secret: string, issuer = 'Renters'): string {
  const label = encodeURIComponent(`${issuer}:${username}`)
  const encIssuer = encodeURIComponent(issuer)
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encIssuer}&algorithm=SHA1&digits=6&period=30`
}

function generateHotp(secretBuffer: Buffer, counter: number): string {
  const counterBuf = Buffer.alloc(8)
  counterBuf.writeUInt32BE(Math.floor(counter / 0x100000000), 0)
  counterBuf.writeUInt32BE(counter >>> 0, 4)

  const hmac = crypto.createHmac('sha1', secretBuffer).update(counterBuf).digest()
  const offset = hmac[hmac.length - 1] & 0x0f
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff)

  return String(code % 1_000_000).padStart(6, '0')
}

/**
 * Verifies a 6-digit TOTP code against a Base32 secret with ±1 time-step (30s) clock drift tolerance.
 */
export function verifyTotpCode(secret: string, code: string, windowSteps = 1): boolean {
  const cleanCode = code.replace(/\s+/g, '').trim()
  if (!/^\d{6}$/.test(cleanCode) || !secret) {
    return false
  }

  const secretBuffer = base32Decode(secret)
  if (secretBuffer.length === 0) return false

  const currentStep = Math.floor(Date.now() / 1000 / 30)
  const codeBuf = Buffer.from(cleanCode, 'utf8')

  for (let offset = -windowSteps; offset <= windowSteps; offset++) {
    const candidate = generateHotp(secretBuffer, currentStep + offset)
    const candBuf = Buffer.from(candidate, 'utf8')
    if (crypto.timingSafeEqual(codeBuf, candBuf)) {
      return true
    }
  }
  return false
}
