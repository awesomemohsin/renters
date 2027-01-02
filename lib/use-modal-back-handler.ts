'use client'

import { useEffect, useRef } from 'react'

type ModalEntry = {
  id: string
  pathname: string
  onClose: () => boolean | void
}

const modalStack: ModalEntry[] = []
let seq = 0
let listenerAttached = false
let pendingProgrammaticPops = 0
let queuedBackSteps = 0
let queuedBackPathname = ''
let backFlushScheduled = false
let lastLinkClickAt = 0

function handleCaptureClick(event: MouseEvent) {
  const target = event.target as Element | null
  if (target && typeof target.closest === 'function' && target.closest('a[href]')) {
    lastLinkClickAt = Date.now()
  }
}

function flushProgrammaticBacks() {
  backFlushScheduled = false
  const steps = queuedBackSteps
  const expectedPath = queuedBackPathname
  queuedBackSteps = 0
  queuedBackPathname = ''
  if (steps <= 0 || typeof window === 'undefined') return
  if (Date.now() - lastLinkClickAt < 300) return
  if (window.location.pathname !== expectedPath) return
  if (!window.history.state || typeof window.history.state !== 'object' || !('__modalId' in window.history.state)) {
    return
  }

  pendingProgrammaticPops += 1
  window.history.go(-steps)
}

function handlePopState() {
  if (pendingProgrammaticPops > 0) {
    pendingProgrammaticPops -= 1
    return
  }
  const top = modalStack.pop()
  if (top) {
    const result = top.onClose()
    if (result === false) {
      modalStack.push(top)
      window.history.pushState(
        {
          ...(window.history.state && typeof window.history.state === 'object' ? window.history.state : {}),
          __modalId: top.id,
        },
        '',
      )
    }
  }
}

function ensureListener() {
  if (listenerAttached || typeof window === 'undefined') return
  window.addEventListener('popstate', handlePopState)
  document.addEventListener('click', handleCaptureClick, true)
  listenerAttached = true
}

/**
 * Intercepts the browser / phone Back button while a modal or drawer is open,
 * closing the topmost open modal instead of navigating to the previous page.
 *
 * Safe with nested modals (LIFO order), programmatic closes (X / backdrop / save),
 * and in-modal `<Link>` navigation.
 */
export function useModalBackHandler(open: boolean, onClose: () => boolean | void) {
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open || typeof window === 'undefined') return
    ensureListener()

    const id = `m_${++seq}_${Date.now()}`
    const pathname = window.location.pathname
    const entry: ModalEntry = {
      id,
      pathname,
      onClose: () => onCloseRef.current(),
    }

    modalStack.push(entry)
    window.history.pushState(
      {
        ...(window.history.state && typeof window.history.state === 'object' ? window.history.state : {}),
        __modalId: id,
      },
      '',
    )

    return () => {
      const idx = modalStack.findIndex((item) => item.id === id)
      if (idx === -1) {
        // Already popped by the user pressing the phone/browser Back button.
        return
      }
      modalStack.splice(idx, 1)

      // Only roll back the synthetic history entry if we are still on the same route,
      // not navigating via an in-modal <Link>, and history is still on a modal entry.
      if (
        Date.now() - lastLinkClickAt >= 300 &&
        window.location.pathname === pathname &&
        window.history.state &&
        typeof window.history.state === 'object' &&
        '__modalId' in window.history.state
      ) {
        queuedBackSteps += 1
        queuedBackPathname = pathname
        if (!backFlushScheduled) {
          backFlushScheduled = true
          queueMicrotask(flushProgrammaticBacks)
        }
      }
    }
  }, [open])
}
