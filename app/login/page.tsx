'use client'

import { Suspense, useEffect, useRef, useState, useTransition } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Eye, EyeOff, KeyRound, Lock, ShieldAlert, ShieldCheck, User } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { sanitizeRedirectPath } from '@/lib/redirect'

const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || ''

declare global {
  interface Window {
    turnstile?: {
      render: (
        el: HTMLElement,
        options: {
          sitekey: string
          callback: (token: string) => void
          'expired-callback'?: () => void
          'error-callback'?: () => void
          theme?: 'light' | 'dark' | 'auto'
        },
      ) => string
      reset: (widgetId?: string) => void
      remove: (widgetId?: string) => void
    }
  }
}

function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(true)
  const [requires2FA, setRequires2FA] = useState(false)
  const [totpCode, setTotpCode] = useState('')
  const [turnstileToken, setTurnstileToken] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [isPending, startTransition] = useTransition()
  const totpInputRef = useRef<HTMLInputElement>(null)
  const turnstileRef = useRef<HTMLDivElement>(null)
  const turnstileWidgetId = useRef<string | undefined>(undefined)

  const destination = sanitizeRedirectPath(searchParams.get('from'))

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY || !turnstileRef.current) return

    const renderWidget = () => {
      if (!window.turnstile || !turnstileRef.current) return
      if (turnstileWidgetId.current) return
      turnstileWidgetId.current = window.turnstile.render(turnstileRef.current, {
        sitekey: TURNSTILE_SITE_KEY,
        theme: 'light',
        callback: (token: string) => setTurnstileToken(token),
        'expired-callback': () => setTurnstileToken(''),
        'error-callback': () => setTurnstileToken(''),
      })
    }

    if (window.turnstile) {
      renderWidget()
      return
    }

    const script = document.createElement('script')
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    script.async = true
    script.defer = true
    script.onload = renderWidget
    document.head.appendChild(script)

    return () => {
      if (turnstileWidgetId.current && window.turnstile) {
        window.turnstile.remove(turnstileWidgetId.current)
        turnstileWidgetId.current = undefined
      }
    }
  }, [])

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault()
    setErrorMessage('')

    if (!password) {
      setErrorMessage('Please enter your password.')
      return
    }

    if (requires2FA && totpCode.trim().length !== 6) {
      setErrorMessage('Please enter the 6-digit code from your Authenticator app.')
      return
    }

    if (TURNSTILE_SITE_KEY && !turnstileToken) {
      setErrorMessage('Please complete the human verification check.')
      return
    }

    startTransition(async () => {
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: username.trim(),
            password,
            rememberMe,
            totpCode: requires2FA ? totpCode.trim() : undefined,
            turnstileToken: TURNSTILE_SITE_KEY ? turnstileToken : undefined,
          }),
        })

        const data = await res.json()

        if (!res.ok) {
          setErrorMessage(data.error || 'Authentication failed. Please check your credentials.')
          if (turnstileWidgetId.current && window.turnstile) {
            window.turnstile.reset(turnstileWidgetId.current)
            setTurnstileToken('')
          }
          return
        }

        if (data.requires2FA) {
          setRequires2FA(true)
          setTotpCode('')
          setTimeout(() => totpInputRef.current?.focus(), 60)
          return
        }

        router.push(destination)
        router.refresh()
      } catch {
        setErrorMessage('Unable to connect to authentication service. Please try again.')
      }
    })
  }

  return (
    <div className="rounded-3xl border border-indigo-100 bg-white p-5 sm:p-8 shadow-lg shadow-indigo-500/5">
      <div>
        <h2 className="text-lg font-bold tracking-tight text-slate-900">Sign in to workspace</h2>
        <p className="mt-1 text-xs text-slate-500">
          Enter your account username and password. Every login and entry is saved to the activity log.
        </p>
      </div>

      {errorMessage && (
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50/80 p-3 text-xs text-rose-800">
          <ShieldAlert aria-hidden="true" className="size-4 shrink-0 text-rose-600" />
          <p className="leading-5">{errorMessage}</p>
        </div>
      )}

      <form onSubmit={handleLogin} className="mt-5 space-y-4">
        <div>
          <label htmlFor="login-username" className="block text-xs font-bold uppercase tracking-wider text-slate-600">
            Username
          </label>
          <div className="relative mt-1.5">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-indigo-400">
              <User aria-hidden="true" className="size-4" />
            </div>
            <input
              id="login-username"
              name="username"
              type="text"
              autoComplete="username"
              autoFocus
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. owner, manager1 (or leave blank for owner)"
              className="block w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600"
            />
          </div>
        </div>

        <div>
          <label htmlFor="admin-password" className="block text-xs font-bold uppercase tracking-wider text-slate-600">
            Password *
          </label>
          <div className="relative mt-1.5">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-indigo-400">
              <Lock aria-hidden="true" className="size-4" />
            </div>
            <input
              id="admin-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              className="block w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600"
            />
            <button
              type="button"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword(!showPassword)}
              className="absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400 hover:text-slate-600"
            >
              {showPassword ? (
                <EyeOff aria-hidden="true" className="size-4" />
              ) : (
                <Eye aria-hidden="true" className="size-4" />
              )}
            </button>
          </div>
        </div>

        <label className="flex items-center justify-between gap-2 rounded-xl border border-indigo-100 bg-indigo-50/40 px-3 py-2 cursor-pointer select-none">
          <span className="flex items-center gap-2 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="size-4 rounded border-indigo-300 accent-indigo-600"
            />
            Remember me
          </span>
          <span className="text-[10.5px] font-semibold text-indigo-600">
            {rememberMe ? 'Stay signed in (90 days)' : '24 hours'}
          </span>
        </label>

        {requires2FA && (
          <div className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="totp-code" className="flex items-center gap-1.5 text-xs font-bold text-indigo-900">
                <ShieldCheck className="size-4 text-indigo-600" />
                2FA Authenticator Code (6 digits) *
              </label>
              <button
                type="button"
                onClick={() => {
                  setRequires2FA(false)
                  setTotpCode('')
                  setErrorMessage('')
                }}
                className="text-[11px] font-semibold text-indigo-600 hover:underline"
              >
                Cancel
              </button>
            </div>
            <div className="relative">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-indigo-400">
                <KeyRound aria-hidden="true" className="size-4" />
              </div>
              <input
                ref={totpInputRef}
                id="totp-code"
                type="text"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                autoComplete="one-time-code"
                required
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                className="block w-full rounded-xl border-2 border-indigo-300 bg-white py-2.5 pl-9 pr-3 text-center text-lg font-extrabold tracking-[0.35em] text-slate-900 placeholder:tracking-normal placeholder:text-slate-300 focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <p className="text-[11px] text-indigo-700/80">
              Open Google Authenticator or Authy and enter the current 6-digit code.
            </p>
          </div>
        )}

        {TURNSTILE_SITE_KEY && (
          <div className="flex justify-center pt-1">
            <div ref={turnstileRef} />
          </div>
        )}

        <Button
          type="submit"
          disabled={isPending}
          className="mt-2 w-full rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 py-2.5 text-sm font-bold text-white shadow-md shadow-indigo-500/20 transition hover:from-indigo-700 hover:to-violet-700 disabled:opacity-50"
        >
          {isPending
            ? 'Verifying credentials...'
            : requires2FA
              ? 'Verify 2FA & Sign in'
              : 'Sign in to workspace'}
        </Button>
      </form>

      <div className="mt-5 border-t border-slate-100 pt-4 text-center">
        <p className="text-[11px] leading-5 text-slate-400">
          Multi-user property desk access. All logins and entries are permanently recorded.
        </p>
      </div>
    </div>
  )
}

export default function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-indigo-50/70 via-[#f8fafc] to-sky-50/60 px-3.5 py-8 text-slate-950 sm:px-6">
      <div className="w-full max-w-md">
        {/* Header branding */}
        <div className="mb-7 flex flex-col items-center text-center">
          <img
            src="/logo.png"
            alt="Renters logo"
            className="size-16 rounded-2xl object-contain shadow-md"
          />
          <h1 className="mt-3.5 text-2xl font-extrabold tracking-tight bg-gradient-to-r from-indigo-700 to-violet-700 bg-clip-text text-transparent">
            Renters
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">Property desk workspace</p>
        </div>

        <Suspense
          fallback={
            <div className="flex h-64 items-center justify-center rounded-2xl border border-slate-200 bg-white p-8">
              <p className="text-sm text-slate-400">Loading sign-in desk...</p>
            </div>
          }
        >
          <LoginForm />
        </Suspense>
      </div>
    </div>
  )
}
