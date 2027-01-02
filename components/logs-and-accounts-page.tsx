'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  CheckCircle2,
  Clock,
  Copy,
  History,
  KeyRound,
  Lock,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react'
import { useLanguage } from '@/components/language-provider'
import { PageLoadingOverlay } from '@/components/page-loading-overlay'
import { Button } from '@/components/ui/button'

type ActivityLogItem = {
  _id: string
  actorUsername: string
  actorName: string
  actorRole: string
  action: string
  category: string
  summary: string
  roomNumber?: number | null
  amount?: number | null
  billingMonth?: string
  ipAddress?: string
  createdAt: string
}

type UserAccount = {
  _id: string
  username: string
  displayName: string
  role: 'owner' | 'manager'
  status: 'active' | 'disabled'
  lastLoginAt?: string | null
  createdAt: string
}

const CATEGORY_BADGES: Record<string, string> = {
  auth: 'bg-violet-50 text-violet-700 border-violet-200',
  payment: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  resident: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  electricity: 'bg-amber-50 text-amber-800 border-amber-200',
  bill: 'bg-sky-50 text-sky-700 border-sky-200',
  wifi: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  room: 'bg-slate-100 text-slate-700 border-slate-200',
  account: 'bg-rose-50 text-rose-700 border-rose-200',
}

const CATEGORY_LABELS_BN: Record<string, string> = {
  auth: 'লগইন',
  payment: 'পেমেন্ট',
  resident: 'ভাড়াটিয়া',
  electricity: 'বিদ্যুৎ',
  bill: 'বিল',
  wifi: 'ওয়াইফাই',
  room: 'রুম',
  account: 'অ্যাকাউন্ট',
}

function localizeLogSummary(summary: string, isBn: boolean): string {
  if (!isBn) return summary
  let s = summary
  // Auth
  if (/\bsigned in\b/i.test(s)) {
    return s.replace(/\bsigned in\b/i, 'লগইন করেছেন')
  }
  if (/\bsigned out\b/i.test(s)) {
    return s.replace(/\bsigned out\b/i, 'লগআউট করেছেন')
  }
  if (/^Failed login attempt for\s+/i.test(s)) {
    return s.replace(/^Failed login attempt for\s+/i, 'ব্যর্থ লগইন চেষ্টা: ')
  }
  // Electricity
  const mainBillMatch = s.match(/^Saved\s+(\d+)\s+main meter electricity bill\(s\)\s+for\s+(.+)$/i)
  if (mainBillMatch) {
    return `${mainBillMatch[2]} মাসের ${mainBillMatch[1]}টি মেইন মিটারের বিদ্যুৎ বিল সেভ করা হয়েছে`
  }
  const readingMatch = s.match(/^Saved\s+(\d+)\s+sub-meter reading\(s\)\s+for\s+(.+)$/i)
  if (readingMatch) {
    return `${readingMatch[2]} মাসের ${readingMatch[1]}টি সাব-মিটার রিডিং সেভ করা হয়েছে`
  }
  if (/^Finalized electricity cycle for\s+/i.test(s)) {
    return s.replace(/^Finalized electricity cycle for\s+/i, 'বিদ্যুৎ বিল ফাইনাল করা হয়েছে: ')
  }
  // Bulk rent
  const bulkRentMatch = s.match(/^Bulk collected rent for\s+(\d+)\s+room\(s\)\s+\(([^)]+)\)\s+—\s+total\s+(৳[\d,]+)\s+via\s+(.+)$/i)
  if (bulkRentMatch) {
    return `${bulkRentMatch[2]} মাসের ${bulkRentMatch[1]}টি রুমের মোট ${bulkRentMatch[3]} ভাড়া একসাথে আদায় (${bulkRentMatch[4]})`
  }
  // WiFi
  const wifiPayMatch = s.match(/^Collected\s+(৳[\d,.]+)\s+WiFi bill from\s+(.+?)\s+\(Room\s+(\d+)\)\s+for\s+(\S+)\s+via\s+(.+)$/i)
  if (wifiPayMatch) {
    return `${wifiPayMatch[4]} মাসের ${wifiPayMatch[1]} ওয়াইফাই বিল আদায় — ${wifiPayMatch[2]} (রুম ${wifiPayMatch[3]}, ${wifiPayMatch[5]})`
  }
  const wifiAddMatch = s.match(/^Added WiFi user\s+(.+?)\s+\(Room\s+(\d+)\)\s+—\s+(\d+)\s+device\(s\),\s+(৳[\d,.]+)\/mo$/i)
  if (wifiAddMatch) {
    return `নতুন ওয়াইফাই ইউজার যুক্ত: ${wifiAddMatch[1]} (রুম ${wifiAddMatch[2]}) — ${wifiAddMatch[3]}টি ডিভাইস, ${wifiAddMatch[4]}/মাস`
  }
  const wifiUpdMatch = s.match(/^Updated WiFi user\s+(.+?)\s+\(Room\s+(\d+)\)/i)
  if (wifiUpdMatch) {
    return `ওয়াইফাই ইউজার আপডেট: ${wifiUpdMatch[1]} (রুম ${wifiUpdMatch[2]})`
  }
  // Residents & Bills & Payments (generic clean phrase replacements)
  s = s
    .replace(/^Added resident\s+/i, 'নতুন ভাড়াটিয়া যুক্ত: ')
    .replace(/^Updated resident\s+/i, 'ভাড়াটিয়ার তথ্য আপডেট: ')
    .replace(/^Vacated resident\s+/i, 'ভাড়াটিয়া রুম ছেড়েছেন: ')
    .replace(/^Generated\s+(\d+)\s+monthly bill\(s\)\s+for\s+/i, '$1টি মাসিক বিল তৈরি করা হয়েছে: ')
    .replace(/^Collected\s+/i, 'আদায় করা হয়েছে: ')
    .replace(/^Recorded advance payment of\s+/i, 'অগ্রিম পেমেন্ট জমা: ')
    .replace(/^Reversed payment of\s+/i, 'পেমেন্ট বাতিল করা হয়েছে: ')
    .replace(/\bRoom\s+(\d+)\b/g, 'রুম $1')
  return s
}

export function LogsAndAccountsPage() {
  const { lang } = useLanguage()
  const [tab, setTab] = useState<'logs' | 'accounts' | 'security'>('logs')

  // Logs state
  const [logs, setLogs] = useState<ActivityLogItem[]>([])
  const [totalCount, setTotalCount] = useState(0)
  const [actors, setActors] = useState<string[]>([])
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [actorFilter, setActorFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [loadingLogs, setLoadingLogs] = useState(true)

  // Accounts state
  const [users, setUsers] = useState<UserAccount[]>([])
  const [me, setMe] = useState<{ username: string; displayName: string; role: string } | null>(null)
  const [newUsername, setNewUsername] = useState('')
  const [newDisplayName, setNewDisplayName] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [newRole, setNewRole] = useState<'manager' | 'owner'>('manager')
  const [savingUser, setSavingUser] = useState(false)
  const [accountMsg, setAccountMsg] = useState<{ text: string; isError: boolean } | null>(null)

  // Quick password reset per user
  const [resetUserId, setResetUserId] = useState<string | null>(null)
  const [resetPassword, setResetPassword] = useState('')

  // Security tab state (Change Own Password + 2FA TOTP)
  const [curPw, setCurPw] = useState('')
  const [nextPw, setNextPw] = useState('')
  const [confirmPw, setConfirmPw] = useState('')
  const [pwSaving, setPwSaving] = useState(false)
  const [pwMsg, setPwMsg] = useState<{ text: string; isError: boolean } | null>(null)

  const [totpEnabled, setTotpEnabled] = useState(false)
  const [canConfigure2FA, setCanConfigure2FA] = useState(false)
  const [setupSecret, setSetupSecret] = useState('')
  const [setupOtpAuth, setSetupOtpAuth] = useState('')
  const [verifyCode, setVerifyCode] = useState('')
  const [disablePw, setDisablePw] = useState('')
  const [twoFaBusy, setTwoFaBusy] = useState(false)
  const [twoFaMsg, setTwoFaMsg] = useState<{ text: string; isError: boolean } | null>(null)
  const [copiedSecret, setCopiedSecret] = useState(false)

  const loadLogs = useCallback(async () => {
    try {
      setLoadingLogs(true)
      const params = new URLSearchParams()
      if (categoryFilter !== 'all') params.set('category', categoryFilter)
      if (actorFilter !== 'all') params.set('actor', actorFilter)
      if (search.trim()) params.set('search', search.trim())
      params.set('limit', '150')

      const res = await fetch(`/api/logs?${params.toString()}`)
      const data = await res.json()
      if (res.ok) {
        setLogs(data.logs ?? [])
        setTotalCount(data.totalCount ?? 0)
        setActors(data.actors ?? [])
      }
    } finally {
      setLoadingLogs(false)
    }
  }, [categoryFilter, actorFilter, search])

  const loadAccounts = useCallback(async () => {
    const [uRes, meRes, tfaRes] = await Promise.all([
      fetch('/api/users'),
      fetch('/api/auth/me'),
      fetch('/api/auth/2fa'),
    ])
    if (uRes.ok) {
      const d = await uRes.json()
      setUsers(d.users ?? [])
    }
    if (meRes.ok) {
      const m = await meRes.json()
      if (m.authenticated) {
        setMe({ username: m.username, displayName: m.displayName, role: m.role })
      }
    }
    if (tfaRes.ok) {
      const t = await tfaRes.json()
      setTotpEnabled(Boolean(t.totpEnabled))
      setCanConfigure2FA(Boolean(t.canConfigure2FA))
    }
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadLogs()
    }, search.trim() ? 350 : 0)
    return () => clearTimeout(timer)
  }, [loadLogs, search])

  useEffect(() => {
    loadAccounts()
  }, [loadAccounts])

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault()
    setAccountMsg(null)
    setSavingUser(true)
    try {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: newUsername.trim(),
          displayName: newDisplayName.trim(),
          password: newPassword,
          role: newRole,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setAccountMsg({ text: data.error || 'Unable to create account.', isError: true })
      } else {
        setAccountMsg({
          text:
            lang === 'bn'
              ? `নতুন অ্যাকাউন্ট "@${data.user.username}" সফলভাবে তৈরি হয়েছে!`
              : `Account "@${data.user.username}" created successfully!`,
          isError: false,
        })
        setNewUsername('')
        setNewDisplayName('')
        setNewPassword('')
        await Promise.all([loadAccounts(), loadLogs()])
      }
    } finally {
      setSavingUser(false)
    }
  }

  const handleToggleStatus = async (user: UserAccount) => {
    const nextStatus = user.status === 'active' ? 'disabled' : 'active'
    const res = await fetch('/api/users', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: user._id, status: nextStatus }),
    })
    if (res.ok) {
      await Promise.all([loadAccounts(), loadLogs()])
    }
  }

  const handleResetPassword = async (userId: string) => {
    if (resetPassword.length < 8) {
      setAccountMsg({
        text: lang === 'bn' ? 'পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।' : 'Password must be at least 8 characters.',
        isError: true,
      })
      return
    }
    const res = await fetch('/api/users', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, password: resetPassword }),
    })
    const data = await res.json()
    if (!res.ok) {
      setAccountMsg({ text: data.error || 'Failed to reset password.', isError: true })
    } else {
      setAccountMsg({ text: `Password updated for @${data.user.username}.`, isError: false })
      setResetUserId(null)
      setResetPassword('')
      await loadLogs()
    }
  }

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setPwMsg(null)
    if (nextPw.length < 8) {
      setPwMsg({
        text: lang === 'bn' ? 'নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।' : 'New password must be at least 8 characters.',
        isError: true,
      })
      return
    }
    if (nextPw !== confirmPw) {
      setPwMsg({
        text: lang === 'bn' ? 'নতুন পাসওয়ার্ড দুটি মিলছে না।' : 'New passwords do not match.',
        isError: true,
      })
      return
    }
    setPwSaving(true)
    try {
      const res = await fetch('/api/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'change_own_password',
          currentPassword: curPw,
          newPassword: nextPw,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setPwMsg({ text: data.error || 'Unable to change password.', isError: true })
      } else {
        setPwMsg({
          text: lang === 'bn' ? 'পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে!' : 'Password changed successfully!',
          isError: false,
        })
        setCurPw('')
        setNextPw('')
        setConfirmPw('')
        await loadLogs()
      }
    } finally {
      setPwSaving(false)
    }
  }

  const handleStart2FASetup = async () => {
    setTwoFaMsg(null)
    setTwoFaBusy(true)
    try {
      const res = await fetch('/api/auth/2fa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'setup' }),
      })
      const data = await res.json()
      if (!res.ok) {
        setTwoFaMsg({ text: data.error || 'Unable to start 2FA setup.', isError: true })
      } else {
        setSetupSecret(data.secret)
        setSetupOtpAuth(data.otpauthUrl)
        setVerifyCode('')
      }
    } finally {
      setTwoFaBusy(false)
    }
  }

  const handleEnable2FA = async (e: React.FormEvent) => {
    e.preventDefault()
    setTwoFaMsg(null)
    setTwoFaBusy(true)
    try {
      const res = await fetch('/api/auth/2fa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'enable', code: verifyCode.trim() }),
      })
      const data = await res.json()
      if (!res.ok) {
        setTwoFaMsg({ text: data.error || 'Invalid 6-digit code.', isError: true })
      } else {
        setTotpEnabled(true)
        setSetupSecret('')
        setSetupOtpAuth('')
        setVerifyCode('')
        setTwoFaMsg({
          text:
            lang === 'bn'
              ? '২-ধাপ যাচাই (Google Authenticator) সফলভাবে চালু হয়েছে!'
              : '2FA (Authenticator app) enabled successfully!',
          isError: false,
        })
        await loadLogs()
      }
    } finally {
      setTwoFaBusy(false)
    }
  }

  const handleDisable2FA = async (e: React.FormEvent) => {
    e.preventDefault()
    setTwoFaMsg(null)
    setTwoFaBusy(true)
    try {
      const res = await fetch('/api/auth/2fa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'disable', password: disablePw }),
      })
      const data = await res.json()
      if (!res.ok) {
        setTwoFaMsg({ text: data.error || 'Unable to disable 2FA.', isError: true })
      } else {
        setTotpEnabled(false)
        setDisablePw('')
        setTwoFaMsg({
          text: lang === 'bn' ? '২-ধাপ যাচাই বন্ধ করা হয়েছে।' : '2FA has been disabled.',
          isError: false,
        })
        await loadLogs()
      }
    } finally {
      setTwoFaBusy(false)
    }
  }

  const isOwner = me?.role === 'owner' || me?.role === 'admin'

  const formatTimestamp = (iso: string) => {
    try {
      const d = new Date(iso)
      return d.toLocaleString(lang === 'bn' ? 'bn-BD' : 'en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    } catch {
      return iso
    }
  }

  if (loadingLogs && logs.length === 0 && !me) {
    return <PageLoadingOverlay />
  }

  return (
    <main className="mx-auto max-w-7xl px-2.5 py-3 sm:px-6 sm:py-8 lg:px-8">
      {/* Header & Tab Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div>
          <h2 className="text-base sm:text-2xl font-extrabold tracking-tight text-slate-950">
            {lang === 'bn' ? 'লগ ইতিহাস ও লগইন অ্যাকাউন্ট' : 'Activity Logs & Login Accounts'}
          </h2>
          <p className="hidden sm:block text-xs sm:text-sm text-slate-500 mt-0.5">
            {lang === 'bn'
              ? 'কে কখন কোন এন্ট্রি করেছে সব ডাটাবেজে সংরক্ষিত থাকে। একাধিক মানুষের জন্য আলাদা অ্যাকাউন্ট তৈরি করুন।'
              : 'Every login, payment, and update is saved permanently in MongoDB. Manage multiple staff/owner accounts here.'}
          </p>
        </div>

        <div className="grid grid-cols-3 sm:inline-flex rounded-2xl border border-indigo-200/80 bg-indigo-50/70 p-1 gap-1">
          <button
            type="button"
            onClick={() => setTab('logs')}
            className={`inline-flex items-center justify-center gap-1 rounded-xl px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold transition ${
              tab === 'logs'
                ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs'
                : 'text-indigo-800/70 hover:text-indigo-950'
            }`}
          >
            <History className="size-3.5 shrink-0" />
            <span className="truncate">{lang === 'bn' ? `লগ (${totalCount})` : `Logs (${totalCount})`}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('accounts')}
            className={`inline-flex items-center justify-center gap-1 rounded-xl px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold transition ${
              tab === 'accounts'
                ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs'
                : 'text-indigo-800/70 hover:text-indigo-950'
            }`}
          >
            <Users className="size-3.5 shrink-0" />
            <span className="truncate">{lang === 'bn' ? `অ্যাকাউন্ট (${users.length})` : `Users (${users.length})`}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('security')}
            className={`inline-flex items-center justify-center gap-1 rounded-xl px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold transition ${
              tab === 'security'
                ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs'
                : 'text-indigo-800/70 hover:text-indigo-950'
            }`}
          >
            <ShieldCheck className="size-3.5 shrink-0" />
            <span className="truncate">{lang === 'bn' ? 'নিরাপত্তা' : 'Security'}</span>
          </button>
        </div>
      </div>

      {/* TAB 1: ACTIVITY LOGS */}
      {tab === 'logs' && (
        <section className="mt-3 sm:mt-5 space-y-3">
          {/* Filter Bar */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-indigo-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={lang === 'bn' ? 'লগ বা নাম খুঁজুন...' : 'Search logs or user...'}
                className="h-8 sm:h-9 w-full rounded-xl border border-indigo-100 bg-white pl-7 pr-2.5 text-xs focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <select
              value={actorFilter}
              onChange={(e) => setActorFilter(e.target.value)}
              className="h-8 sm:h-9 rounded-xl border border-indigo-100 bg-white px-2 text-xs font-semibold text-slate-700 shrink-0"
            >
              <option value="all">{lang === 'bn' ? 'সব ইউজার' : 'All Users'}</option>
              {actors.map((a) => (
                <option key={a} value={a}>
                  @{a}
                </option>
              ))}
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-8 sm:h-9 rounded-xl border border-indigo-100 bg-white px-2 text-xs font-semibold text-slate-700 shrink-0"
            >
              <option value="all">{lang === 'bn' ? 'সব ধরন' : 'All Types'}</option>
              <option value="payment">{lang === 'bn' ? 'পেমেন্ট' : 'Payments'}</option>
              <option value="resident">{lang === 'bn' ? 'ভাড়াটিয়া' : 'Residents'}</option>
              <option value="electricity">{lang === 'bn' ? 'বিদ্যুৎ' : 'Electricity'}</option>
              <option value="bill">{lang === 'bn' ? 'বিল' : 'Bills'}</option>
              <option value="auth">{lang === 'bn' ? 'লগইন/আউট' : 'Login/Out'}</option>
              <option value="account">{lang === 'bn' ? 'অ্যাকাউন্ট' : 'Accounts'}</option>
            </select>

            <button
              type="button"
              onClick={loadLogs}
              aria-label="Refresh logs"
              className="flex size-8 sm:size-9 items-center justify-center rounded-xl border border-indigo-100 bg-white text-indigo-600 hover:bg-indigo-50 shrink-0"
            >
              <RefreshCw className={`size-3.5 ${loadingLogs ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {/* Log Feed Cards */}
          <div className="space-y-2">
            {logs.map((log) => {
              const isFailedLogin = log.action === 'login_failed'
              return (
              <article
                key={log._id}
                className={`rounded-2xl border p-3 shadow-2xs transition ${
                  isFailedLogin
                    ? 'border-rose-200 bg-rose-50/40 hover:border-rose-300'
                    : 'border-slate-200/80 bg-white hover:border-indigo-200'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${
                        isFailedLogin
                          ? 'bg-rose-100 border-rose-200 text-rose-800'
                          : 'bg-indigo-50 border-indigo-200 text-indigo-800'
                      }`}
                    >
                      {isFailedLogin ? <ShieldAlert className="size-3" /> : <UserCheck className="size-3" />}
                      {log.actorName} (@{log.actorUsername})
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                        lang === 'bn' ? '' : 'uppercase'
                      } ${
                        isFailedLogin
                          ? 'bg-rose-600 text-white border-rose-600'
                          : CATEGORY_BADGES[log.category] || 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {isFailedLogin
                        ? lang === 'bn'
                          ? 'ব্যর্থ লগইন'
                          : 'FAILED LOGIN'
                        : lang === 'bn'
                          ? CATEGORY_LABELS_BN[log.category] || log.category
                          : log.category}
                    </span>
                    {log.ipAddress && isFailedLogin && (
                      <span className="rounded-full bg-white border border-rose-200 px-2 py-0.5 text-[10px] font-mono font-semibold text-rose-700">
                        IP: {log.ipAddress}
                      </span>
                    )}
                    {log.roomNumber ? (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                        {lang === 'bn' ? 'রুম' : 'Room'} {String(log.roomNumber).padStart(2, '0')}
                      </span>
                    ) : null}
                  </div>
                  <span className="inline-flex items-center gap-1 text-[10px] text-slate-400 shrink-0">
                    <Clock className="size-3" />
                    {formatTimestamp(log.createdAt)}
                  </span>
                </div>

                <p className="mt-1.5 text-xs sm:text-sm font-medium text-slate-800 leading-snug">
                  {localizeLogSummary(log.summary, lang === 'bn')}
                </p>
              </article>
              )
            })}

            {!loadingLogs && logs.length === 0 && (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-white py-10 text-center text-xs text-slate-400">
                {lang === 'bn' ? 'কোনো লগ পাওয়া যায়নি।' : 'No activity logs recorded yet.'}
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB 2: ACCOUNTS MANAGER */}
      {tab === 'accounts' && (
        <section className="mt-3 sm:mt-5 grid gap-4 lg:grid-cols-2">
          {/* Create New Account Card */}
          <div className="rounded-2xl border border-indigo-200/80 bg-white p-4 shadow-xs">
            <div className="flex items-center gap-2 mb-3">
              <div className="flex size-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white">
                <UserPlus className="size-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {lang === 'bn' ? 'নতুন লগইন অ্যাকাউন্ট তৈরি করুন' : 'Create New Login Account'}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {lang === 'bn'
                    ? 'ম্যানেজার বা কেয়ারটেকারের জন্য আলাদা আইডি ও পাসওয়ার্ড দিন'
                    : 'Add 2, 3, or more separate logins for family/managers'}
                </p>
              </div>
            </div>

            {!isOwner ? (
              <p className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800">
                {lang === 'bn'
                  ? 'শুধুমাত্র Owner অ্যাকাউন্ট নতুন ইউজার তৈরি করতে পারবে।'
                  : 'Only an Owner account can create or edit login accounts.'}
              </p>
            ) : (
              <form onSubmit={handleCreateAccount} className="space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      {lang === 'bn' ? 'ইউজারনেম *' : 'Username *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={newUsername}
                      onChange={(e) => setNewUsername(e.target.value)}
                      placeholder="e.g. manager1"
                      className="h-9 w-full rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      {lang === 'bn' ? 'পূর্ণ নাম *' : 'Display Name *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={newDisplayName}
                      onChange={(e) => setNewDisplayName(e.target.value)}
                      placeholder="e.g. Rahim Manager"
                      className="h-9 w-full rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      {lang === 'bn' ? 'পাসওয়ার্ড *' : 'Password *'}
                    </label>
                    <input
                      type="password"
                      required
                      minLength={4}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Min 4 characters"
                      className="h-9 w-full rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      {lang === 'bn' ? 'রোল' : 'Role'}
                    </label>
                    <select
                      value={newRole}
                      onChange={(e) => setNewRole(e.target.value as 'manager' | 'owner')}
                      className="h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-indigo-600 focus:outline-none"
                    >
                      <option value="manager">{lang === 'bn' ? 'ম্যানেজার (স্টাফ)' : 'Manager (Staff)'}</option>
                      <option value="owner">{lang === 'bn' ? 'মালিক (ফুল অ্যাডমিন)' : 'Owner (Full Admin)'}</option>
                    </select>
                  </div>
                </div>

                {accountMsg && (
                  <div
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                      accountMsg.isError
                        ? 'border-rose-200 bg-rose-50 text-rose-700'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {!accountMsg.isError && <CheckCircle2 className="size-3.5 shrink-0" />}
                    <span>{accountMsg.text}</span>
                  </div>
                )}

                <Button
                  type="submit"
                  disabled={savingUser}
                  className="w-full rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white font-bold hover:from-indigo-700 hover:to-violet-700"
                >
                  {savingUser
                    ? 'Creating...'
                    : lang === 'bn'
                      ? 'নতুন অ্যাকাউন্ট যোগ করুন'
                      : 'Create Login Account'}
                </Button>
              </form>
            )}
          </div>

          {/* Existing Accounts List */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-2.5">
            <h3 className="text-sm font-bold text-slate-900">
              {lang === 'bn' ? 'লগইন অ্যাকাউন্টগুলো' : 'Configured Login Accounts'}
            </h3>

            {/* Built-in Master Owner Account */}
            <div className="flex items-center justify-between rounded-xl border border-indigo-100 bg-indigo-50/50 p-3">
              <div className="flex items-center gap-2.5">
                <div className="flex size-8 items-center justify-center rounded-xl bg-indigo-600 text-white">
                  <Shield className="size-4" />
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-900">Master Owner (@owner)</p>
                  <p className="text-[10.5px] text-slate-500">Environment master password · Always active</p>
                </div>
              </div>
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                Owner
              </span>
            </div>

            {users.map((u) => (
              <div
                key={u._id}
                className="rounded-xl border border-slate-200 p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <p className="text-xs font-bold text-slate-900">{u.displayName}</p>
                      <span className="text-[11px] font-mono text-indigo-600">@{u.username}</span>
                    </div>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      {u.role === 'owner' ? 'Owner' : 'Manager'} ·{' '}
                      {u.lastLoginAt
                        ? `Last login: ${formatTimestamp(u.lastLoginAt)}`
                        : 'Never signed in'}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {isOwner && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setResetUserId(resetUserId === u._id ? null : u._id)
                            setResetPassword('')
                          }}
                          title="Reset password"
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 hover:text-indigo-600"
                        >
                          <KeyRound className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(u)}
                          className={`rounded-lg px-2 py-1 text-[10.5px] font-bold border transition ${
                            u.status === 'active'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200'
                              : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-emerald-50 hover:text-emerald-700'
                          }`}
                        >
                          {u.status === 'active' ? 'Active' : 'Disabled'}
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {resetUserId === u._id && (
                  <div className="flex items-center gap-1.5 pt-1 border-t border-slate-100">
                    <input
                      type="password"
                      value={resetPassword}
                      onChange={(e) => setResetPassword(e.target.value)}
                      placeholder={lang === 'bn' ? 'নতুন পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)' : 'New password (min 8 chars)'}
                      className="h-8 flex-1 rounded-lg border border-slate-200 px-2.5 text-xs focus:border-indigo-500 focus:outline-none"
                    />
                    <Button size="xs" onClick={() => handleResetPassword(u._id)}>
                      Save
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 3: SECURITY, 2FA & CHANGE PASSWORD */}
      {tab === 'security' && (
        <section className="mt-3 sm:mt-5 grid gap-4 lg:grid-cols-2">
          {/* Card 1: Change My Password */}
          <div className="rounded-2xl border border-indigo-200/80 bg-white p-4 shadow-xs space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shrink-0">
                <Lock className="size-4" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  {lang === 'bn' ? 'নিজের পাসওয়ার্ড পরিবর্তন করুন' : 'Change My Password'}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {me ? `@${me.username}` : ''} · {lang === 'bn' ? 'কমপক্ষে ৮ অক্ষরের শক্তিশালী পাসওয়ার্ড দিন' : 'Use a strong password (8+ chars)'}
                </p>
              </div>
            </div>

            <form onSubmit={handleChangeOwnPassword} className="space-y-2.5">
              <input
                type="password"
                required
                value={curPw}
                onChange={(e) => setCurPw(e.target.value)}
                placeholder={lang === 'bn' ? 'বর্তমান পাসওয়ার্ড *' : 'Current password *'}
                className="h-9 w-full rounded-xl border border-slate-200 px-3 text-xs focus:border-indigo-500 focus:outline-none"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="password"
                  required
                  minLength={8}
                  value={nextPw}
                  onChange={(e) => setNextPw(e.target.value)}
                  placeholder={lang === 'bn' ? 'নতুন পাসওয়ার্ড (৮+) *' : 'New password (8+) *'}
                  className="h-9 w-full rounded-xl border border-slate-200 px-3 text-xs focus:border-indigo-500 focus:outline-none"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPw}
                  onChange={(e) => setConfirmPw(e.target.value)}
                  placeholder={lang === 'bn' ? 'পুনরায় লিখুন *' : 'Confirm password *'}
                  className="h-9 w-full rounded-xl border border-slate-200 px-3 text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>

              {pwMsg && (
                <p
                  className={`rounded-xl px-3 py-2 text-xs font-semibold ${
                    pwMsg.isError ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'
                  }`}
                >
                  {pwMsg.text}
                </p>
              )}

              <Button type="submit" size="sm" disabled={pwSaving} className="w-full">
                {pwSaving
                  ? lang === 'bn'
                    ? 'আপডেট হচ্ছে...'
                    : 'Updating...'
                  : lang === 'bn'
                    ? 'পাসওয়ার্ড আপডেট করুন'
                    : 'Update Password'}
              </Button>
            </form>
          </div>

          {/* Card 2: Google Authenticator 2FA */}
          <div className="rounded-2xl border border-emerald-200/80 bg-white p-4 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shrink-0">
                  <Smartphone className="size-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    {lang === 'bn' ? '২-ধাপ যাচাই (Google Authenticator)' : 'Two-Factor Auth (2FA)'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {lang === 'bn'
                      ? 'লগইনের সময় ৬ সংখ্যার কোড লাগবে'
                      : 'Require a 6-digit authenticator code on sign-in'}
                  </p>
                </div>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-extrabold shrink-0 ${
                  totpEnabled
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {totpEnabled ? (lang === 'bn' ? 'চালু আছে' : 'Enabled') : lang === 'bn' ? 'বন্ধ আছে' : 'Off'}
              </span>
            </div>

            {twoFaMsg && (
              <p
                className={`rounded-xl px-3 py-2 text-xs font-semibold ${
                  twoFaMsg.isError ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'
                }`}
              >
                {twoFaMsg.text}
              </p>
            )}

            {!canConfigure2FA ? (
              <p className="text-xs text-slate-500">
                {lang === 'bn'
                  ? '২-ধাপ যাচাই চালু করতে আপনার ইউজারনেম দিয়ে লগইন করুন।'
                  : 'Sign in with a database username account to configure 2FA.'}
              </p>
            ) : totpEnabled ? (
              <form onSubmit={handleDisable2FA} className="space-y-2.5 pt-1">
                <p className="text-xs text-emerald-700 font-medium">
                  {lang === 'bn'
                    ? 'আপনার অ্যাকাউন্টটি Google Authenticator দ্বারা সুরক্ষিত আছে।'
                    : 'Your account is protected with 2FA. Enter your password below only if you want to disable it.'}
                </p>
                <div className="flex items-center gap-2">
                  <input
                    type="password"
                    required
                    value={disablePw}
                    onChange={(e) => setDisablePw(e.target.value)}
                    placeholder={lang === 'bn' ? 'বন্ধ করতে পাসওয়ার্ড দিন' : 'Current password to disable'}
                    className="h-9 flex-1 rounded-xl border border-slate-200 px-3 text-xs focus:border-rose-500 focus:outline-none"
                  />
                  <Button type="submit" size="sm" variant="outline" disabled={twoFaBusy}>
                    {lang === 'bn' ? 'বন্ধ করুন' : 'Disable'}
                  </Button>
                </div>
              </form>
            ) : setupSecret ? (
              <form onSubmit={handleEnable2FA} className="space-y-3 pt-1">
                <div className="flex flex-col sm:flex-row items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <img
                    src={`https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(setupOtpAuth)}`}
                    alt="2FA QR Code"
                    className="size-32 rounded-xl border border-white bg-white p-1 shadow-xs shrink-0"
                  />
                  <div className="space-y-1.5 text-center sm:text-left min-w-0">
                    <p className="text-xs font-bold text-slate-800">
                      {lang === 'bn'
                        ? '১. Google Authenticator অ্যাপে QR কোড স্ক্যান করুন'
                        : '1. Scan QR in Google Authenticator / Authy'}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {lang === 'bn' ? 'অথবা ম্যানুয়াল কী কপি করুন:' : 'Or copy setup key manually:'}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(setupSecret)
                        setCopiedSecret(true)
                        setTimeout(() => setCopiedSecret(false), 1800)
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-mono font-bold text-indigo-700 hover:bg-indigo-50"
                    >
                      <Copy className="size-3" />
                      {copiedSecret ? (lang === 'bn' ? 'কপি হয়েছে!' : 'Copied!') : setupSecret}
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={verifyCode}
                    onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder={lang === 'bn' ? '৬ সংখ্যার কোড লিখুন' : 'Enter 6-digit code'}
                    className="h-9 flex-1 rounded-xl border-2 border-emerald-300 px-3 text-center text-sm font-extrabold tracking-widest focus:border-emerald-600 focus:outline-none"
                  />
                  <Button type="submit" size="sm" disabled={twoFaBusy || verifyCode.length !== 6}>
                    {lang === 'bn' ? 'চালু করুন' : 'Verify & Enable'}
                  </Button>
                </div>
              </form>
            ) : (
              <Button size="sm" onClick={handleStart2FASetup} disabled={twoFaBusy} className="w-full">
                <ShieldCheck className="size-4 mr-1.5" />
                {lang === 'bn' ? 'Google Authenticator সেটআপ করুন' : 'Set up Google Authenticator'}
              </Button>
            )}
          </div>

          {/* Card 3: Active Login Protections Summary */}
          <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-50 to-indigo-50/40 p-4 space-y-2.5">
            <div className="flex items-center gap-2">
              <Shield className="size-4 text-indigo-600" />
              <h3 className="text-sm font-extrabold text-slate-900">
                {lang === 'bn' ? 'চালু লগইন নিরাপত্তা ব্যবস্থা' : 'Active Login Protections'}
              </h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
              <div className="rounded-xl border border-emerald-200 bg-white p-2.5">
                <p className="font-bold text-emerald-700 flex items-center gap-1">
                  <CheckCircle2 className="size-3.5" /> {lang === 'bn' ? 'IP রেট-লিমিট' : 'IP Rate Limit'}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {lang === 'bn' ? '৫ বার ভুল করলে ১৫ মিনিট লক' : '5 failed tries → 15m IP lock'}
                </p>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-white p-2.5">
                <p className="font-bold text-emerald-700 flex items-center gap-1">
                  <CheckCircle2 className="size-3.5" /> {lang === 'bn' ? 'অ্যাকাউন্ট লকআউট' : 'Account Lockout'}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {lang === 'bn' ? '৮+ বার ভুল করলে ১৫→৬০ মিনিট লক' : '8+ tries → 15m/30m/60m lock'}
                </p>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-white p-2.5">
                <p className="font-bold text-emerald-700 flex items-center gap-1">
                  <CheckCircle2 className="size-3.5" /> {lang === 'bn' ? 'ব্যর্থ লগইন লগ' : 'Failed Login Logs'}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {lang === 'bn' ? 'সব ভুল চেষ্টার IP ও সময় সংরক্ষিত' : 'Every failed attempt & IP logged'}
                </p>
              </div>
              <div className="rounded-xl border border-indigo-200 bg-white p-2.5">
                <p className="font-bold text-indigo-700 flex items-center gap-1">
                  <ShieldCheck className="size-3.5" /> Cloudflare Turnstile
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
                    ? lang === 'bn'
                      ? 'চালু আছে ✓'
                      : 'Active on /login ✓'
                    : lang === 'bn'
                      ? 'চালু করতে env-এ Turnstile key দিন'
                      : 'Set NEXT_PUBLIC_TURNSTILE_SITE_KEY & TURNSTILE_SECRET_KEY'}
                </p>
              </div>
            </div>
          </div>
        </section>
      )}
    </main>
  )
}
