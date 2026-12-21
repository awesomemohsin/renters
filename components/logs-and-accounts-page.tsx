'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  CheckCircle2,
  Clock,
  History,
  KeyRound,
  RefreshCw,
  Search,
  Shield,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react'
import { useLanguage } from '@/components/language-provider'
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

export function LogsAndAccountsPage() {
  const { lang } = useLanguage()
  const [tab, setTab] = useState<'logs' | 'accounts'>('logs')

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
    const [uRes, meRes] = await Promise.all([fetch('/api/users'), fetch('/api/auth/me')])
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
  }, [])

  useEffect(() => {
    loadLogs()
  }, [loadLogs])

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
    if (resetPassword.length < 4) {
      setAccountMsg({ text: 'Password must be at least 4 characters.', isError: true })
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

        <div className="grid grid-cols-2 sm:inline-flex rounded-2xl border border-indigo-200/80 bg-indigo-50/70 p-1 gap-1">
          <button
            type="button"
            onClick={() => setTab('logs')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              tab === 'logs'
                ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs'
                : 'text-indigo-800/70 hover:text-indigo-950'
            }`}
          >
            <History className="size-3.5" />
            {lang === 'bn' ? `সব লগ (${totalCount})` : `Activity Logs (${totalCount})`}
          </button>
          <button
            type="button"
            onClick={() => setTab('accounts')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              tab === 'accounts'
                ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs'
                : 'text-indigo-800/70 hover:text-indigo-950'
            }`}
          >
            <Users className="size-3.5" />
            {lang === 'bn' ? `অ্যাকাউন্ট (${users.length + 1})` : `Accounts (${users.length + 1})`}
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
            {logs.map((log) => (
              <article
                key={log._id}
                className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-2xs hover:border-indigo-200 transition"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[11px] font-bold text-indigo-800">
                      <UserCheck className="size-3" />
                      {log.actorName} (@{log.actorUsername})
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                        CATEGORY_BADGES[log.category] || 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {log.category}
                    </span>
                    {log.roomNumber ? (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                        Room {String(log.roomNumber).padStart(2, '0')}
                      </span>
                    ) : null}
                  </div>
                  <span className="inline-flex items-center gap-1 text-[10px] text-slate-400 shrink-0">
                    <Clock className="size-3" />
                    {formatTimestamp(log.createdAt)}
                  </span>
                </div>

                <p className="mt-1.5 text-xs sm:text-sm font-medium text-slate-800 leading-snug">
                  {log.summary}
                </p>
              </article>
            ))}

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
                      <option value="manager">Manager (Staff)</option>
                      <option value="owner">Owner (Full Admin)</option>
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
              {lang === 'bn' ? 'সক্রিয় অ্যাকাউন্টসমূহ' : 'Configured Login Accounts'}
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
                      placeholder="New password (min 4 chars)"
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
    </main>
  )
}
