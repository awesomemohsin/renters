'use client'

import { useRef, useState } from 'react'
import { Eye, Image as ImageIcon, ImagePlus, Loader2, RotateCw, Trash2, X } from 'lucide-react'
import { useLanguage } from '@/components/language-provider'
import { useModalBackHandler } from '@/lib/use-modal-back-handler'

type PhotoUploadFieldProps = {
  label: string
  photoType?: 'renter-photo' | 'spouse-photo' | 'nid-front' | 'nid-back'
  required?: boolean
  value: string | null
  roomNumber?: number | string | null
  residentName?: string | null
  onChange: (nextUrl: string | null) => void | Promise<void>
  deferUpload?: boolean
  onPendingFileChange?: (file: File | null) => void
  onFileProcessed?: (file: File) => void
  deleteBlobImmediatelyOnRemove?: boolean
  disabled?: boolean
}

export function PhotoUploadField({
  label,
  photoType,
  required = false,
  value,
  roomNumber = null,
  residentName = null,
  onChange,
  deferUpload = false,
  onPendingFileChange,
  onFileProcessed,
  deleteBlobImmediatelyOnRemove = false,
  disabled = false,
}: PhotoUploadFieldProps) {
  const { lang } = useLanguage()
  const isBn = lang === 'bn'
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [rotating, setRotating] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState('')
  const [lightboxOpen, setLightboxOpen] = useState(false)

  useModalBackHandler(lightboxOpen, () => setLightboxOpen(false))

  const rotateImageUrl90 = async (src: string): Promise<File> => {
    const res = await fetch(src)
    if (!res.ok) {
      throw new Error('Failed to load image for rotation')
    }
    const sourceBlob = await res.blob()
    const bitmap = await createImageBitmap(sourceBlob)
    try {
      const canvas = document.createElement('canvas')
      canvas.width = bitmap.height
      canvas.height = bitmap.width
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Canvas not available')
      ctx.translate(canvas.width / 2, canvas.height / 2)
      ctx.rotate(Math.PI / 2)
      ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2)
      const rotatedBlob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.88),
      )
      if (!rotatedBlob) throw new Error('Failed to encode rotated image')
      return new File([rotatedBlob], `${photoType || 'photo'}.jpg`, { type: 'image/jpeg' })
    } finally {
      bitmap.close?.()
    }
  }

  const handleRotate = async () => {
    if (!value || uploading || rotating || deleting || disabled) return
    setError('')
    setRotating(true)
    try {
      const rotatedFile = await rotateImageUrl90(value)
      if (deferUpload) {
        if (value.startsWith('blob:')) {
          URL.revokeObjectURL(value)
        }
        const previewUrl = URL.createObjectURL(rotatedFile)
        onPendingFileChange?.(rotatedFile)
        await onChange(previewUrl)
        return
      }
      const formData = new FormData()
      formData.append('file', rotatedFile)
      if (roomNumber !== null && roomNumber !== undefined && String(roomNumber).trim() !== '') {
        formData.append('roomNumber', String(roomNumber))
      }
      if (residentName && residentName.trim()) {
        formData.append('residentName', residentName.trim())
      }
      if (photoType) {
        formData.append('photoType', photoType)
      }
      const res = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      })
      const data = await res.json()
      if (!res.ok || !data.url) {
        setError(data.error || (isBn ? 'ছবি ঘোরানো যায়নি।' : 'Failed to rotate image.'))
        return
      }
      if (deleteBlobImmediatelyOnRemove && value && value !== data.url) {
        fetch('/api/upload', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: value }),
        }).catch(() => {})
      }
      await onChange(data.url)
    } catch {
      setError(isBn ? 'ছবি ঘোরানো যায়নি।' : 'Failed to rotate image.')
    } finally {
      setRotating(false)
    }
  }

  const compressImageFile = async (file: File): Promise<File> => {
    if (!file.type.startsWith('image/') || file.size <= 180 * 1024) return file
    try {
      const bitmap = await createImageBitmap(file)
      const maxDim = 1000
      const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height))
      const width = Math.max(1, Math.round(bitmap.width * scale))
      const height = Math.max(1, Math.round(bitmap.height * scale))
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) return file
      ctx.drawImage(bitmap, 0, 0, width, height)
      bitmap.close?.()
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.78),
      )
      if (!blob || blob.size >= file.size) return file
      const baseName = file.name.replace(/\.[^.]+$/, '') || 'photo'
      return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' })
    } catch {
      return file
    }
  }

  const handleFileSelected = async (file: File | null) => {
    if (!file) return
    setError('')
    setUploading(true)
    try {
      const optimizedFile = await compressImageFile(file)
      if (deferUpload) {
        if (value && value.startsWith('blob:')) {
          URL.revokeObjectURL(value)
        }
        const previewUrl = URL.createObjectURL(optimizedFile)
        onPendingFileChange?.(optimizedFile)
        await onChange(previewUrl)
        onFileProcessed?.(optimizedFile)
        return
      }
      const formData = new FormData()
      formData.append('file', optimizedFile)
      if (roomNumber !== null && roomNumber !== undefined && String(roomNumber).trim() !== '') {
        formData.append('roomNumber', String(roomNumber))
      }
      if (residentName && residentName.trim()) {
        formData.append('residentName', residentName.trim())
      }
      if (photoType) {
        formData.append('photoType', photoType)
      }
      const res = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      })
      const data = await res.json()
      if (!res.ok || !data.url) {
        setError(data.error || (isBn ? 'ছবি আপলোড করা যায়নি।' : 'Failed to upload image.'))
        return
      }
      // If replacing an unsaved blob in a create modal, clean up the previous unsaved blob
      if (deleteBlobImmediatelyOnRemove && value && value !== data.url) {
        fetch('/api/upload', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: value }),
        }).catch(() => {})
      }
      await onChange(data.url)
      onFileProcessed?.(optimizedFile)
    } catch {
      setError(isBn ? 'আপলোড করতে সমস্যা হয়েছে।' : 'Upload failed.')
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const handleDelete = async () => {
    if (!value) return
    setError('')
    setDeleting(true)
    try {
      if (value.startsWith('blob:')) {
        URL.revokeObjectURL(value)
        onPendingFileChange?.(null)
      } else if (deleteBlobImmediatelyOnRemove) {
        await fetch('/api/upload', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: value }),
        }).catch(() => {})
      }
      await onChange(null)
    } finally {
      setDeleting(false)
    }
  }

  const busy = uploading || rotating || deleting || disabled

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-2 sm:p-2.5 flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <span className="text-[11px] sm:text-xs font-bold text-slate-700 truncate">
          {label}
          {required && <span className="text-rose-500 ml-0.5">*</span>}
        </span>
        {value && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={busy}
              onClick={handleRotate}
              aria-label="Rotate image 90 degrees"
              title={isBn ? '৯০° ঘোরান' : 'Rotate 90°'}
              className="rounded-lg border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-50"
            >
              {rotating ? <Loader2 className="size-3 animate-spin" /> : <RotateCw className="size-3" />}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              aria-label="Change or update image"
              title={isBn ? 'ছবি পরিবর্তন করুন' : 'Change / update photo'}
              className="rounded-lg border border-emerald-200 bg-white p-1 text-emerald-600 hover:bg-emerald-50 disabled:opacity-50"
            >
              <ImagePlus className="size-3" />
            </button>
            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              aria-label="View image"
              title={isBn ? 'বড় করে দেখুন' : 'View full size'}
              className="rounded-lg border border-indigo-200 bg-white p-1 text-indigo-600 hover:bg-indigo-50"
            >
              <Eye className="size-3" />
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleDelete}
              aria-label="Delete image"
              title={isBn ? 'মুছে ফেলুন' : 'Delete photo'}
              className="rounded-lg border border-rose-200 bg-white p-1 text-rose-600 hover:bg-rose-50 disabled:opacity-50"
            >
              {deleting ? <Loader2 className="size-3 animate-spin" /> : <Trash2 className="size-3" />}
            </button>
          </div>
        )}
      </div>

      {/* Preview Box */}
      {value ? (
        <button
          type="button"
          onClick={() => setLightboxOpen(true)}
          className="relative h-24 sm:h-28 w-full overflow-hidden rounded-lg border border-slate-200 bg-white group"
        >
          <img
            src={value}
            alt={label}
            className="h-full w-full object-cover transition group-hover:scale-105"
          />
          {(uploading || rotating) && (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs">
              <Loader2 className="size-5 animate-spin text-white" />
            </div>
          )}
        </button>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => fileInputRef.current?.click()}
          className="flex h-20 sm:h-24 w-full flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white text-slate-400 hover:border-indigo-400 hover:bg-indigo-50/30 transition disabled:opacity-50"
        >
          {uploading ? (
            <Loader2 className="size-5 animate-spin text-indigo-600" />
          ) : (
            <>
              <ImageIcon className="size-5 text-slate-300" />
              <span className="mt-1 text-[10px] font-medium">
                {isBn ? 'ছবি দিন' : 'Add photo'}
              </span>
            </>
          )}
        </button>
      )}

      {/* Single Unified File Input (Mobile OS shows Camera + Gallery automatically) */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => handleFileSelected(e.target.files?.[0] ?? null)}
      />

      {error && <p className="text-[10.5px] font-semibold text-rose-600">{error}</p>}

      {/* Fullscreen Lightbox */}
      {lightboxOpen && value && (
        <div
          role="presentation"
          onClick={() => setLightboxOpen(false)}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[90vh] max-w-2xl overflow-hidden rounded-2xl bg-white p-2 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2 px-2 pb-2">
              <span className="text-xs font-bold text-slate-800">{label}</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleRotate}
                  title={isBn ? '৯০° ঘোরান' : 'Rotate 90°'}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  {rotating ? <Loader2 className="size-3.5 animate-spin" /> : <RotateCw className="size-3.5" />}
                  {isBn ? '৯০° ঘোরান' : 'Rotate 90°'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => fileInputRef.current?.click()}
                  title={isBn ? 'ছবি পরিবর্তন করুন' : 'Change photo'}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
                >
                  <ImagePlus className="size-3.5" />
                  {isBn ? 'বদলান' : 'Change'}
                </button>
                <button
                  type="button"
                  onClick={() => setLightboxOpen(false)}
                  className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
                >
                  <X className="size-4" />
                </button>
              </div>
            </div>
            <img
              src={value}
              alt={label}
              className="max-h-[78vh] w-auto rounded-xl object-contain mx-auto"
            />
          </div>
        </div>
      )}
    </div>
  )
}
