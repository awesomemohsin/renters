'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { UnsavedChangesDialog } from '@/components/unsaved-changes-dialog'

const SEARCH_HINT_RE = /search|খুঁজুন|filter|ফিল্টার/i
const CANCEL_TEXT_RE = /^(cancel|close|বাতিল|বন্ধ|বন্ধ করুন|ফিরে যান)$/i
const SAVE_TEXT_RE = /(save|সেভ|update|আপডেট|collect|জমা|add|যোগ|register|generate|তৈরি|apply|প্রয়োগ|confirm|নিশ্চিত)/i

function isIgnoredInput(el: HTMLElement): boolean {
  if (el.closest('[data-unsaved-dialog="true"]')) return true
  if (el.closest('[data-custom-unsaved-guard="true"]')) return true
  if (el.dataset.noDirtyTrack === 'true') return true
  if (el instanceof HTMLInputElement) {
    if (el.type === 'search' || el.type === 'hidden') return true
    if (el.placeholder && SEARCH_HINT_RE.test(el.placeholder)) return true
  }
  return false
}

function findEnclosingModal(el: HTMLElement | null): HTMLElement | null {
  let cur: HTMLElement | null = el
  while (cur && cur !== document.body) {
    if (
      cur.classList.contains('fixed') &&
      cur.classList.contains('inset-0') &&
      !cur.hasAttribute('data-unsaved-dialog') &&
      !cur.hasAttribute('data-custom-unsaved-guard')
    ) {
      return cur
    }
    cur = cur.parentElement
  }
  return null
}

function isCloseButton(btn: HTMLButtonElement): boolean {
  const aria = (btn.getAttribute('aria-label') || '').toLowerCase()
  if (aria.includes('close') || aria.includes('cancel') || aria.includes('বন্ধ')) return true
  const text = (btn.textContent || '').trim()
  if (CANCEL_TEXT_RE.test(text)) return true
  if (text === '' && btn.querySelector('svg.lucide-x')) return true
  return false
}

function findPrimarySaveButton(modal: HTMLElement): HTMLButtonElement | null {
  const submitBtn = modal.querySelector<HTMLButtonElement>('button[type="submit"]:not(:disabled)')
  if (submitBtn) return submitBtn

  const buttons = Array.from(modal.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'))
  for (let i = buttons.length - 1; i >= 0; i--) {
    const btn = buttons[i]
    if (isCloseButton(btn)) continue
    const text = (btn.textContent || '').trim()
    if (SAVE_TEXT_RE.test(text)) return btn
  }
  return null
}

function findCloseTrigger(modal: HTMLElement): HTMLButtonElement | null {
  const buttons = Array.from(modal.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'))
  return buttons.find(isCloseButton) ?? null
}

export function GlobalUnsavedGuard() {
  const [dialogOpen, setDialogOpen] = useState(false)
  const dirtyModalRef = useRef<HTMLElement | null>(null)
  const pendingDiscardRef = useRef<(() => void) | null>(null)
  const pointerDownTargetRef = useRef<EventTarget | null>(null)
  const bypassingRef = useRef(false)
  const historyPushedRef = useRef(false)
  const observerRef = useRef<MutationObserver | null>(null)

  const clearDirty = useCallback((popHistory = false) => {
    dirtyModalRef.current = null
    pendingDiscardRef.current = null
    setDialogOpen(false)
    if (observerRef.current) {
      observerRef.current.disconnect()
      observerRef.current = null
    }
    if (popHistory && historyPushedRef.current) {
      historyPushedRef.current = false
      // Remove the dummy guard state silently if we pushed it
      if (window.history.state?.__unsavedGuard) {
        window.history.back()
      }
    } else if (!popHistory) {
      historyPushedRef.current = false
    }
  }, [])

  const markDirty = useCallback((modal: HTMLElement) => {
    if (dirtyModalRef.current === modal) return
    dirtyModalRef.current = modal

    if (!historyPushedRef.current) {
      window.history.pushState({ ...(window.history.state || {}), __unsavedGuard: true }, '')
      historyPushedRef.current = true
    }

    if (observerRef.current) observerRef.current.disconnect()
    observerRef.current = new MutationObserver(() => {
      if (dirtyModalRef.current && !document.body.contains(dirtyModalRef.current)) {
        clearDirty(true)
      }
    })
    observerRef.current.observe(document.body, { childList: true, subtree: true })
  }, [clearDirty])

  const triggerCloseWithBypass = useCallback((action: () => void) => {
    bypassingRef.current = true
    try {
      action()
    } finally {
      setTimeout(() => {
        bypassingRef.current = false
      }, 60)
    }
  }, [])

  useEffect(() => {
    const onInput = (e: Event) => {
      const target = e.target
      if (!(target instanceof HTMLElement)) return
      if (isIgnoredInput(target)) return
      if (
        !(target instanceof HTMLInputElement) &&
        !(target instanceof HTMLTextAreaElement)
      ) {
        return
      }
      const modal = findEnclosingModal(target)
      if (modal) markDirty(modal)
    }

    const onChange = (e: Event) => {
      const target = e.target
      if (!(target instanceof HTMLElement)) return
      if (isIgnoredInput(target)) return
      const modal = findEnclosingModal(target)
      if (!modal) return
      // For <select> / checkbox / date / file, track inside <form> so top-level switcher dropdowns don't false-trigger
      if (target instanceof HTMLSelectElement && !target.closest('form')) return
      if (
        target instanceof HTMLSelectElement ||
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement
      ) {
        markDirty(modal)
      }
    }

    const onPointerDownCapture = (e: PointerEvent) => {
      pointerDownTargetRef.current = e.target
    }

    const onClickCapture = (e: MouseEvent) => {
      if (bypassingRef.current) return
      const dirtyModal = dirtyModalRef.current
      if (!dirtyModal || !document.body.contains(dirtyModal)) return

      const target = e.target
      if (!(target instanceof HTMLElement)) return
      if (target.closest('[data-unsaved-dialog="true"]')) return

      // 1. Backdrop click on the modal overlay itself (ONLY if pointerdown also started on backdrop, not drag-selecting text from inside a field!)
      if (target === dirtyModal && pointerDownTargetRef.current === dirtyModal) {
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
        pendingDiscardRef.current = () => {
          const closeBtn = findCloseTrigger(dirtyModal)
          if (closeBtn) {
            triggerCloseWithBypass(() => closeBtn.click())
          } else {
            triggerCloseWithBypass(() => dirtyModal.click())
          }
        }
        setDialogOpen(true)
        return
      }

      // 2. Close (X) or Cancel button inside the dirty modal
      const btn = target.closest('button')
      if (btn && dirtyModal.contains(btn) && isCloseButton(btn)) {
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
        pendingDiscardRef.current = () => {
          triggerCloseWithBypass(() => btn.click())
        }
        setDialogOpen(true)
      }
    }

    const onKeyDown = (e: KeyboardEvent) => {
      const dirtyModal = dirtyModalRef.current
      if (!dirtyModal || !document.body.contains(dirtyModal)) return

      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
        if (!dialogOpen) {
          pendingDiscardRef.current = () => {
            const closeBtn = findCloseTrigger(dirtyModal)
            if (closeBtn) {
              triggerCloseWithBypass(() => closeBtn.click())
            } else {
              triggerCloseWithBypass(() => dirtyModal.click())
            }
          }
          setDialogOpen(true)
        }
      }
    }

    const onPopState = () => {
      const dirtyModal = dirtyModalRef.current
      if (!dirtyModal || !document.body.contains(dirtyModal)) {
        historyPushedRef.current = false
        return
      }
      // Block going back until user picks Save, Edit More, or Discard
      window.history.pushState({ ...(window.history.state || {}), __unsavedGuard: true }, '')
      historyPushedRef.current = true
      pendingDiscardRef.current = () => {
        const closeBtn = findCloseTrigger(dirtyModal)
        if (closeBtn) {
          triggerCloseWithBypass(() => closeBtn.click())
        } else {
          triggerCloseWithBypass(() => dirtyModal.click())
        }
      }
      setDialogOpen(true)
    }

    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirtyModalRef.current && document.body.contains(dirtyModalRef.current)) {
        e.preventDefault()
        e.returnValue = ''
      }
    }

    document.addEventListener('input', onInput, true)
    document.addEventListener('change', onChange, true)
    document.addEventListener('pointerdown', onPointerDownCapture, true)
    document.addEventListener('click', onClickCapture, true)
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('popstate', onPopState)
    window.addEventListener('beforeunload', onBeforeUnload)

    return () => {
      document.removeEventListener('input', onInput, true)
      document.removeEventListener('change', onChange, true)
      document.removeEventListener('pointerdown', onPointerDownCapture, true)
      document.removeEventListener('click', onClickCapture, true)
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('popstate', onPopState)
      window.removeEventListener('beforeunload', onBeforeUnload)
      if (observerRef.current) observerRef.current.disconnect()
    }
  }, [dialogOpen, markDirty, triggerCloseWithBypass])

  const handleSave = () => {
    const dirtyModal = dirtyModalRef.current
    setDialogOpen(false)
    if (!dirtyModal || !document.body.contains(dirtyModal)) {
      clearDirty(false)
      return
    }
    const form = dirtyModal.querySelector<HTMLFormElement>('form')
    if (form) {
      form.requestSubmit()
      return
    }
    const saveBtn = findPrimarySaveButton(dirtyModal)
    if (saveBtn) {
      saveBtn.click()
    }
  }

  const handleDiscard = () => {
    const action = pendingDiscardRef.current
    clearDirty(true)
    if (action) action()
  }

  const handleEditMore = () => {
    pendingDiscardRef.current = null
    setDialogOpen(false)
  }

  return (
    <UnsavedChangesDialog
      open={dialogOpen}
      onSave={handleSave}
      onDiscard={handleDiscard}
      onCancel={handleEditMore}
    />
  )
}
