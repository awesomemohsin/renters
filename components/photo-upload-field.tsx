'use client'

import { useRef, useState } from 'react'
import { Camera, Eye, Image as ImageIcon, Loader2, Trash2, X } from 'lucide-react'
import { useLanguage } from '@/components/language-provider'

type PhotoUploadFieldProps = {
  label: string
  required?: boolean
  value: string | null
  roomNumber?: number | string | null
  onChange: (nextUrl: string | null) => void | Promise<void>
  deleteBlobImmediatelyOnRemove?: boolean
  disabled?: boolean
}

export function PhotoUploadField({
  label,
  required = false,
  value,
  roomNumber = null,
  onChange,
  deleteBlobImmediatelyOnRemove = false,
  disabled = false,
}: PhotoUploadFieldProps) {
  const { lang } = useLanguage()
  const isBn = lang === 'bn'
  const cameraInputRef = useRef<HTMLInputElement>(null)
  const galleryInputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState('')
  const [lightboxOpen, setLightboxOpen] = useState(false)

  const handleFileSelected = async (file: File | null) => {
    if (!file) return
    setError('')
    setUploading(true)
    try {
      const formData = new FormData()
      formData.append('file', file)
      if (roomNumber !== null && roomNumber !== undefined && String(roomNumber).trim() !== '') {
        formData.append('roomNumber', String(roomNumber))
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
    } catch {
      setError(isBn ? 'আপলোড করতে সমস্যা হয়েছে।' : 'Upload failed.')
    } finally {
      setUploading(false)
      if (cameraInputRef.current) cameraInputRef.current.value = ''
      if (galleryInputRef.current) galleryInputRef.current.value = ''
    }
  }

  const handleDelete = async () => {
    if (!value) return
    setError('')
    setDeleting(true)
    try {
      if (deleteBlobImmediatelyOnRemove) {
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

  const busy = uploading || deleting || disabled

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-2 sm:p-2.5 flex flex-col gap-2">
      <div className="flex items-center justify-between gap-1">
        <span className="text-[11px] sm:text-xs font-bold text-slate-700 truncate">
          {label}
          {required && <span className="text-rose-500 ml-0.5">*</span>}
        </span>
        {value && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              aria-label="View image"
              className="rounded-lg border border-indigo-200 bg-white p-1 text-indigo-600 hover:bg-indigo-50"
            >
              <Eye className="size-3" />
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleDelete}
              aria-label="Delete image"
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
          {uploading && (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs">
              <Loader2 className="size-5 animate-spin text-white" />
            </div>
          )}
        </button>
      ) : (
        <div className="flex h-20 sm:h-24 w-full flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white text-slate-400">
          {uploading ? (
            <Loader2 className="size-5 animate-spin text-indigo-600" />
          ) : (
            <>
              <ImageIcon className="size-5 text-slate-300" />
              <span className="mt-1 text-[10px] font-medium">
                {isBn ? 'ছবি নেই' : 'No photo'}
              </span>
            </>
          )}
        </div>
      )}

      {/* Hidden Inputs: Camera & Gallery */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => handleFileSelected(e.target.files?.[0] ?? null)}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => handleFileSelected(e.target.files?.[0] ?? null)}
      />

      {/* Camera & Gallery Action Buttons */}
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => cameraInputRef.current?.click()}
          className="inline-flex items-center justify-center gap-1 rounded-lg border border-indigo-200 bg-white px-2 py-1.5 text-[10.5px] sm:text-xs font-bold text-indigo-700 hover:bg-indigo-50 transition disabled:opacity-50"
        >
          <Camera className="size-3 shrink-0" />
          <span>{isBn ? 'ক্যামেরা' : 'Camera'}</span>
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => galleryInputRef.current?.click()}
          className="inline-flex items-center justify-center gap-1 rounded-lg border border-emerald-200 bg-white px-2 py-1.5 text-[10.5px] sm:text-xs font-bold text-emerald-700 hover:bg-emerald-50 transition disabled:opacity-50"
        >
          <ImageIcon className="size-3 shrink-0" />
          <span>{isBn ? 'গ্যালারি' : 'Gallery'}</span>
        </button>
      </div>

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
            <div className="flex items-center justify-between px-2 pb-2">
              <span className="text-xs font-bold text-slate-800">{label}</span>
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="size-4" />
              </button>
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
