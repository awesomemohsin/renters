'use client'

import { useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'

const STORAGE_PREFIX = 'renters_scroll:'

function isDetailPath(pathname: string): boolean {
  return /^\/residents\/[^/]+$/.test(pathname)
}

export function ScrollRestoration() {
  const pathname = usePathname()
  const activePathRef = useRef(pathname)
  const isRestoringRef = useRef(false)

  useEffect(() => {
    activePathRef.current = pathname
  }, [pathname])

  // Continuously save scroll position for non-detail pages (never while restoring or right on route switch)
  useEffect(() => {
    if (isDetailPath(pathname)) return

    let rafId = 0
    const mountedAt = Date.now()

    const saveScroll = () => {
      rafId = 0
      if (isRestoringRef.current) return
      if (Date.now() - mountedAt < 400) return
      if (document.querySelector('[role="dialog"]')) return
      const y = window.scrollY
      try {
        sessionStorage.setItem(`${STORAGE_PREFIX}${pathname}`, String(Math.round(y)))
      } catch {
        // Ignore storage errors
      }
    }

    const onScroll = () => {
      if (isRestoringRef.current || Date.now() - mountedAt < 400) return
      if (!rafId) {
        rafId = window.requestAnimationFrame(saveScroll)
      }
    }

    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      if (rafId) window.cancelAnimationFrame(rafId)
    }
  }, [pathname])

  // Restore saved scroll position when returning to a page (waits for async data render)
  useEffect(() => {
    if (isDetailPath(pathname)) {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
      return
    }

    let savedY = 0
    try {
      savedY = Number(sessionStorage.getItem(`${STORAGE_PREFIX}${pathname}`) || '0')
    } catch {
      savedY = 0
    }
    if (!Number.isFinite(savedY) || savedY <= 0) {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
      return
    }

    let cancelled = false
    let restored = false
    isRestoringRef.current = true

    const finishRestore = () => {
      restored = true
      window.setTimeout(() => {
        isRestoringRef.current = false
      }, 150)
    }

    const cancelOnUserScroll = () => {
      cancelled = true
      isRestoringRef.current = false
    }
    window.addEventListener('wheel', cancelOnUserScroll, { passive: true, once: true })
    window.addEventListener('touchstart', cancelOnUserScroll, { passive: true, once: true })

    const applyScroll = () => {
      window.scrollTo({ top: savedY, behavior: 'instant' as ScrollBehavior })
      // Re-assert on next frame in case Next.js router resets scroll to 0 after mount
      window.requestAnimationFrame(() => {
        if (!cancelled && activePathRef.current === pathname && Math.abs(window.scrollY - savedY) > 20) {
          window.scrollTo({ top: savedY, behavior: 'instant' as ScrollBehavior })
        }
      })
    }

    const tryRestore = () => {
      if (cancelled || restored || activePathRef.current !== pathname) return true
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
      if (maxScroll >= savedY - 24) {
        applyScroll()
        finishRestore()
        return true
      }
      return false
    }

    // Immediate attempt + next animation frame
    const initialRaf = window.requestAnimationFrame(() => {
      tryRestore()
    })

    // Wait for async data load to expand document height (up to 3s)
    const observer = new MutationObserver(() => {
      if (tryRestore()) {
        observer.disconnect()
      }
    })
    observer.observe(document.body, { childList: true, subtree: true })

    const fallbackTimer = window.setTimeout(() => {
      if (!cancelled && !restored && activePathRef.current === pathname) {
        applyScroll()
      }
      finishRestore()
      observer.disconnect()
    }, 3000)

    return () => {
      cancelled = true
      isRestoringRef.current = false
      window.cancelAnimationFrame(initialRaf)
      observer.disconnect()
      window.clearTimeout(fallbackTimer)
      window.removeEventListener('wheel', cancelOnUserScroll)
      window.removeEventListener('touchstart', cancelOnUserScroll)
    }
  }, [pathname])

  return null
}
