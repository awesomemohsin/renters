import { del, get, put } from '@vercel/blob'
import { NextResponse } from 'next/server'

const isVercelBlobUrl = (url: string) =>
  /^https:\/\/[^/]+\.(?:public|private)\.blob\.vercel-storage\.com\//i.test(url)

const unwrapBlobUrl = (url: string): string => {
  if (url.startsWith('/api/upload?')) {
    try {
      const parsed = new URL(url, 'http://localhost')
      return parsed.searchParams.get('blob')?.trim() || ''
    } catch {
      return ''
    }
  }
  return url
}

const getBlobToken = () =>
  process.env.BLOB_READ_WRITE_TOKEN?.trim() || process.env.RENTERS_READ_WRITE_TOKEN?.trim() || ''

export async function GET(request: Request) {
  try {
    const rawBlob = new URL(request.url).searchParams.get('blob')?.trim() || ''
    if (!rawBlob || !isVercelBlobUrl(rawBlob)) {
      return NextResponse.json({ error: 'Invalid blob URL.' }, { status: 400 })
    }

    const blobToken = getBlobToken()
    if (!blobToken) {
      return NextResponse.json({ error: 'Blob storage not configured.' }, { status: 500 })
    }

    const result = await get(rawBlob, {
      access: rawBlob.includes('.private.blob.') ? 'private' : 'public',
      token: blobToken,
    })

    if (!result || result.statusCode !== 200 || !result.stream) {
      return NextResponse.json({ error: 'Image not found.' }, { status: 404 })
    }

    if (result.blob.pathname && !result.blob.pathname.startsWith('renters/')) {
      return NextResponse.json({ error: 'Forbidden blob path.' }, { status: 403 })
    }

    return new Response(result.stream, {
      status: 200,
      headers: {
        'Content-Type': result.blob.contentType || 'image/jpeg',
        'Cache-Control': 'private, max-age=3600, stale-while-revalidate=86400',
      },
    })
  } catch (error) {
    console.error('Image fetch error:', error)
    return NextResponse.json({ error: 'Unable to load image.' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    const formData = await request.formData()
    const file = formData.get('file') as File | null
    if (!file) {
      return NextResponse.json({ error: 'No file provided.' }, { status: 400 })
    }

    if (!file.type.startsWith('image/')) {
      return NextResponse.json({ error: 'Only image files (JPEG, PNG, WEBP, etc.) are permitted.' }, { status: 400 })
    }

    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json({ error: 'Image size exceeds the 10MB limit.' }, { status: 400 })
    }

    const rawRoom = formData.get('roomNumber')
    const roomNum = rawRoom ? Number(String(rawRoom).trim()) : NaN
    const roomFolder =
      Number.isInteger(roomNum) && roomNum >= 1 && roomNum <= 99
        ? String(roomNum).padStart(2, '0')
        : 'general'

    const rawResidentName = String(formData.get('residentName') || '').trim()
    const residentFolder = rawResidentName
      .replace(/[\\/?#%:*"<>|\u0000-\u001f]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60)

    const rawPhotoType = String(formData.get('photoType') || '').trim().toLowerCase()
    const allowedTypes = new Set(['renter-photo', 'spouse-photo', 'nid-front', 'nid-back'])
    const photoPrefix = allowedTypes.has(rawPhotoType) ? rawPhotoType : 'photo'
    const extMatch = file.name.match(/\.([a-zA-Z0-9]+)$/)
    const ext = (extMatch?.[1] || (file.type.includes('png') ? 'png' : file.type.includes('webp') ? 'webp' : 'jpg')).toLowerCase()
    const timestamp = Date.now()
    const fileName =
      roomFolder === 'general'
        ? `${photoPrefix}-${timestamp}.${ext}`
        : `${photoPrefix}-room${roomFolder}-${timestamp}.${ext}`
    const pathname = residentFolder
      ? `renters/${roomFolder}/${residentFolder}/${fileName}`
      : `renters/${roomFolder}/${fileName}`

    const blobToken = getBlobToken()
    if (blobToken) {
      let blob
      try {
        blob = await put(pathname, file, {
          access: 'private',
          addRandomSuffix: false,
          token: blobToken,
        })
      } catch (err) {
        const msg = err instanceof Error ? err.message : ''
        if (/public/i.test(msg)) {
          blob = await put(pathname, file, {
            access: 'public',
            addRandomSuffix: false,
            token: blobToken,
          })
        } else {
          throw err
        }
      }

      const displayUrl = blob.url.includes('.private.blob.')
        ? `/api/upload?blob=${encodeURIComponent(blob.url)}`
        : blob.url

      return NextResponse.json({
        url: displayUrl,
        blobUrl: blob.url,
        pathname: blob.pathname,
        name: file.name,
      })
    } else {
      const arrayBuffer = await file.arrayBuffer()
      const buffer = Buffer.from(arrayBuffer)
      const dataUrl = `data:${file.type};base64,${buffer.toString('base64')}`
      return NextResponse.json({
        url: dataUrl,
        pathname,
        name: file.name,
        localFallback: true,
      })
    }
  } catch (error) {
    console.error('Image upload error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to upload image to Vercel Blob.' },
      { status: 500 },
    )
  }
}

export async function DELETE(request: Request) {
  try {
    let url = new URL(request.url).searchParams.get('url')?.trim() || ''
    if (!url) {
      const body = await request.json().catch(() => ({}))
      if (typeof body.url === 'string') url = body.url.trim()
    }

    if (!url) {
      return NextResponse.json({ error: 'Image URL is required.' }, { status: 400 })
    }

    const rawBlobUrl = unwrapBlobUrl(url)
    const blobToken = getBlobToken()
    if (blobToken && isVercelBlobUrl(rawBlobUrl)) {
      await del(rawBlobUrl, { token: blobToken })
    }

    return NextResponse.json({ deleted: true })
  } catch (error) {
    console.error('Image delete error:', error)
    return NextResponse.json({ error: 'Unable to delete image from Vercel Blob.' }, { status: 500 })
  }
}
