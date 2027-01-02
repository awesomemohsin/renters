'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { PushNotificationToggle } from './push-notification-toggle'
import { SignOutButton } from './sign-out-button'
import { TaskRemindersBanner } from './task-reminders-banner'
import { useLanguage } from './language-provider'
import type { TranslationKey } from '@/lib/i18n'
import { useModalBackHandler } from '@/lib/use-modal-back-handler'
import {
  ArrowUpRight,
  BarChart3,
  Building2,
  CalendarDays,
  CircleDollarSign,
  ClipboardList,
  Droplets,
  History,
  Home,
  LayoutDashboard,
  MoreHorizontal,
  ShieldCheck,
  Wifi,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'

type NavItem = {
  labelKey: TranslationKey
  icon: LucideIcon
  href: string
}

const navigation: NavItem[] = [
  { labelKey: 'navOverview', icon: LayoutDashboard, href: '/' },
  { labelKey: 'navRooms', icon: Home, href: '/rooms' },
  { labelKey: 'navResidents', icon: ClipboardList, href: '/residents' },
  { labelKey: 'navBills', icon: CalendarDays, href: '/monthly-records' },
  { labelKey: 'navUtilities', icon: Zap, href: '/utilities' },
  { labelKey: 'navWifi', icon: Wifi, href: '/wifi' },
  { labelKey: 'navReports', icon: BarChart3, href: '/reports' },
  { labelKey: 'navLogs', icon: History, href: '/logs' },
]

const pageTitleKeys: Record<string, TranslationKey> = {
  '/': 'titleOverview',
  '/rooms': 'titleRooms',
  '/residents': 'titleResidents',
  '/utilities': 'titleUtilities',
  '/wifi': 'titleWifi',
  '/monthly-records': 'titleBills',
  '/reports': 'titleReports',
  '/logs': 'titleLogs',
}

const foundationCards: { label: string; value: string; detail: string; icon: LucideIcon }[] = [
  { label: 'Rental rooms', value: '26', detail: 'Across 5 floors', icon: Home },
  { label: 'Building structure', value: '5', detail: 'Floors configured', icon: Building2 },
  { label: 'Monthly records', value: 'Ready', detail: 'Historical-first design', icon: CalendarDays },
]

const moduleStatusCards = [
  { label: 'Rooms & floors', status: 'Configured', href: '/rooms' },
  { label: 'Resident details', status: 'Configured', href: '/residents' },
  { label: 'Utility meters', status: 'Configured', href: '/utilities' },
  { label: 'WiFi & devices', status: 'Configured', href: '/wifi' },
  { label: 'Reports & analytics', status: 'Ready', href: '/reports' },
]

export function RentersShell({
  children,
  currentPath = '/',
  title,
}: {
  children?: ReactNode
  currentPath?: string
  title?: string
}) {
  const pathname = usePathname() || currentPath
  const [showMoreSheet, setShowMoreSheet] = useState(false)
  useModalBackHandler(showMoreSheet, () => setShowMoreSheet(false))
  const { lang, setLang, t } = useLanguage()
  const titleKey = pageTitleKeys[pathname]
  const headerTitle = titleKey ? t(titleKey) : title ?? t('titleOverview')

  // Primary mobile tabs (5 core destinations + 1 dynamic/more tab)
  const isSecondaryActive =
    pathname === '/rooms' || pathname === '/reports' || pathname === '/logs'

  const secondaryActiveItem = isSecondaryActive
    ? navigation.find((n) => n.href === pathname)
    : null

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-50/50 via-[#f8fafc] to-sky-50/40 text-slate-950">
      {/* Desktop Sidebar */}
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-indigo-100/80 bg-white/95 backdrop-blur-md lg:flex z-30">
        <div className="flex h-20 items-center gap-3 border-b border-indigo-100/60 px-7">
          <img
            src="/logo.png"
            alt="Renters logo"
            className="size-10 rounded-xl object-contain shadow-xs shrink-0"
          />
          <div>
            <p className="text-base font-bold tracking-tight bg-gradient-to-r from-indigo-700 to-violet-700 bg-clip-text text-transparent">{t('appName')}</p>
            <p className="text-xs text-slate-500">{t('appSubtitle')}</p>
          </div>
        </div>

        <nav aria-label="Main navigation" className="flex-1 px-4 py-6">
          <p className="px-3 pb-3 text-[10px] font-bold uppercase tracking-[0.18em] text-indigo-400">{t('workspace')}</p>
          <div className="flex flex-col gap-1">
            {navigation.map((item) => {
              const Icon = item.icon
              const isActive = item.href === pathname
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  scroll={false}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-all ${
                    isActive
                      ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/25'
                      : 'text-slate-600 hover:bg-indigo-50/70 hover:text-indigo-700'
                  }`}
                >
                  <Icon aria-hidden="true" className={`size-[17px] ${isActive ? 'text-white' : 'text-indigo-500/75'}`} />
                  {t(item.labelKey)}
                </Link>
              )
            })}
          </div>
        </nav>

        <div className="border-t border-indigo-100/60 p-4 space-y-2.5">
          <PushNotificationToggle compact />
          <div className="rounded-2xl bg-gradient-to-br from-indigo-50 to-violet-50/80 border border-indigo-100 p-3.5">
            <div className="mb-2 flex size-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm">
              <ShieldCheck aria-hidden="true" className="size-4" />
            </div>
            <p className="text-sm font-semibold text-indigo-950">{t('privateWorkspace')}</p>
            <p className="mt-0.5 text-xs leading-5 text-indigo-700/75">{t('privateWorkspaceDesc')}</p>
          </div>
          <div>
            <SignOutButton className="w-full justify-center border border-slate-200 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700" />
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="lg:pl-64 min-h-screen pb-18 lg:pb-10">
        {/* Top Header - Vibrant, crisp app bar */}
        <header className="sticky top-0 z-30 flex flex-col border-b border-indigo-100/80 bg-white/90 backdrop-blur-xl shadow-[0_1px_12px_rgba(79,70,229,0.05)]">
          <div className="flex h-13 sm:h-16 lg:h-20 items-center justify-between px-3 sm:px-6 lg:px-8 gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src="/logo.png"
                alt="Renters logo"
                className="size-8 rounded-xl object-contain lg:hidden shadow-xs shrink-0"
              />
              <div className="min-w-0">
                <p className="text-[10px] font-semibold text-indigo-500 uppercase tracking-wider hidden sm:block">
                  {t('appSubtitle')}
                </p>
                <h1 className="text-base sm:text-lg lg:text-xl font-bold tracking-tight text-slate-900 leading-tight">
                  {headerTitle}
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {/* Desktop 1-Tap Bangla / English Toggle (on mobile/tablet it lives inside More) */}
              <div
                role="group"
                aria-label="Language switcher"
                className="hidden lg:inline-flex items-center rounded-xl border border-indigo-200/80 bg-indigo-50/70 p-0.5 shadow-2xs"
              >
                <button
                  type="button"
                  onClick={() => setLang('bn')}
                  className={`rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                    lang === 'bn'
                      ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs'
                      : 'text-indigo-700/70 hover:text-indigo-900'
                  }`}
                >
                  বাংলা
                </button>
                <button
                  type="button"
                  onClick={() => setLang('en')}
                  className={`rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                    lang === 'en'
                      ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs'
                      : 'text-indigo-700/70 hover:text-indigo-900'
                  }`}
                >
                  EN
                </button>
              </div>
            </div>
          </div>
        </header>

        <TaskRemindersBanner />

        {children ?? (
          <main className="mx-auto max-w-7xl px-3.5 py-5 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
            <section className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
              <div>
                <div className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600">
                  <span className="size-1.5 rounded-full bg-emerald-500" />
                  Foundation ready
                </div>
                <h2 className="max-w-xl text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight text-slate-950">
                  A clearer way to run your building.
                </h2>
                <p className="mt-2 max-w-xl text-xs sm:text-sm leading-relaxed text-slate-500">
                  Renters is the private workspace for keeping rooms, residents, utilities, and monthly records organized in one place.
                </p>
              </div>
              <Link
                href="/residents"
                scroll={false}
                className="inline-flex h-8 w-fit items-center gap-1.5 rounded-lg bg-slate-950 px-3 text-xs sm:text-sm font-semibold text-white transition-colors hover:bg-slate-800"
              >
                Manage residents
                <ArrowUpRight aria-hidden="true" className="size-3.5" />
              </Link>
            </section>

            <section aria-label="Building foundation summary" className="mt-6 sm:mt-9 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4">
              {foundationCards.map((card) => {
                const Icon = card.icon
                return (
                  <article
                    key={card.label}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex size-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                        <Icon aria-hidden="true" className="size-5" />
                      </div>
                      <span className="text-xs font-medium text-emerald-600">Configured</span>
                    </div>
                    <p className="mt-7 text-sm text-slate-500">{card.label}</p>
                    <div className="mt-1 flex items-baseline gap-2">
                      <p className="text-2xl font-semibold tracking-tight">{card.value}</p>
                      <p className="text-xs text-slate-400">{card.detail}</p>
                    </div>
                  </article>
                )
              })}
            </section>

            <section className="mt-6 grid gap-6 xl:grid-cols-[1.35fr_0.65fr]">
              <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-7">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold">The foundation is in place</p>
                    <p className="mt-1 text-sm leading-6 text-slate-500">
                      The application is intentionally starting small. Core modules are added one at a time without compromising historical records.
                    </p>
                  </div>
                  <div className="hidden size-10 items-center justify-center rounded-xl bg-slate-100 sm:flex">
                    <BarChart3 aria-hidden="true" className="size-5 text-slate-700" />
                  </div>
                </div>
                <div className="mt-8 grid gap-3 sm:grid-cols-3">
                  {moduleStatusCards.map((item, index) => {
                    const content = (
                      <>
                        <p className="text-xs font-semibold text-slate-800">0{index + 1}</p>
                        <p className="mt-7 text-sm font-medium text-slate-700">{item.label}</p>
                        <p className={`mt-1 text-xs ${item.href ? 'text-emerald-600' : 'text-slate-400'}`}>
                          {item.status}
                        </p>
                      </>
                    )
                    return item.href ? (
                      <Link
                        key={item.label}
                        href={item.href}
                        scroll={false}
                        className="rounded-xl border border-slate-200 p-4 transition hover:border-slate-300 hover:bg-slate-50"
                      >
                        {content}
                      </Link>
                    ) : (
                      <div key={item.label} className="rounded-xl border border-dashed border-slate-200 p-4">
                        {content}
                      </div>
                    )
                  })}
                </div>
              </article>

              <article className="rounded-2xl border border-slate-200 bg-slate-950 p-6 text-white shadow-[0_1px_2px_rgba(15,23,42,0.08)] sm:p-7">
                <div className="flex size-10 items-center justify-center rounded-xl bg-white/10">
                  <CircleDollarSign aria-hidden="true" className="size-5" />
                </div>
                <p className="mt-8 text-sm font-semibold">Monthly records, preserved</p>
                <p className="mt-2 text-sm leading-6 text-slate-300">
                  Every future rent and utility entry will be stored as a permanent monthly record. Nothing will be overwritten.
                </p>
                <div className="mt-8 flex items-center gap-2 text-xs font-medium text-slate-300">
                  <Droplets aria-hidden="true" className="size-4" /> Server-side calculations planned
                </div>
              </article>
            </section>
          </main>
        )}
      </div>

      {/* ----------------- MOBILE APP BOTTOM NAVIGATION BAR ----------------- */}
      <nav
        aria-label="Mobile application navigation"
        className="fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-xl border-t border-indigo-100 shadow-[0_-4px_24px_rgba(79,70,229,0.08)] lg:hidden pb-[max(env(safe-area-inset-bottom),0.4rem)] pt-1 px-0.5 sm:px-3"
      >
        {/* On Phone Screens (< sm): 6 Vibrant Native App Tabs — No Cut-Off Labels */}
        <div className="grid grid-cols-6 items-center sm:hidden">
          {/* 1. Overview */}
          <Link
            href="/"
            scroll={false}
            aria-current={pathname === '/' ? 'page' : undefined}
            className={`flex flex-col items-center justify-center py-1 rounded-xl transition active:scale-95 ${
              pathname === '/'
                ? 'text-indigo-700 font-bold'
                : 'text-slate-500 hover:text-indigo-600'
            }`}
          >
            <div
              className={`flex items-center justify-center size-7 rounded-full transition ${
                pathname === '/' ? 'bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-500/30' : ''
              }`}
            >
              <LayoutDashboard className="size-3.5" />
            </div>
            <span className="text-[10px] mt-0.5 leading-tight whitespace-nowrap">{t('navOverview')}</span>
          </Link>

          {/* 2. Residents */}
          <Link
            href="/residents"
            scroll={false}
            aria-current={pathname === '/residents' || pathname.startsWith('/residents/') ? 'page' : undefined}
            className={`flex flex-col items-center justify-center py-1 rounded-xl transition active:scale-95 ${
              pathname === '/residents' || pathname.startsWith('/residents/')
                ? 'text-emerald-700 font-bold'
                : 'text-slate-500 hover:text-emerald-600'
            }`}
          >
            <div
              className={`flex items-center justify-center size-7 rounded-full transition ${
                pathname === '/residents' || pathname.startsWith('/residents/')
                  ? 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm shadow-emerald-500/30'
                  : ''
              }`}
            >
              <ClipboardList className="size-3.5" />
            </div>
            <span className="text-[10px] mt-0.5 leading-tight whitespace-nowrap">{t('navResidents')}</span>
          </Link>

          {/* 3. Bills */}
          <Link
            href="/monthly-records"
            scroll={false}
            aria-current={pathname === '/monthly-records' ? 'page' : undefined}
            className={`flex flex-col items-center justify-center py-1 rounded-xl transition active:scale-95 ${
              pathname === '/monthly-records'
                ? 'text-violet-700 font-bold'
                : 'text-slate-500 hover:text-violet-600'
            }`}
          >
            <div
              className={`flex items-center justify-center size-7 rounded-full transition ${
                pathname === '/monthly-records'
                  ? 'bg-gradient-to-br from-violet-600 to-purple-600 text-white shadow-sm shadow-violet-500/30'
                  : ''
              }`}
            >
              <CalendarDays className="size-3.5" />
            </div>
            <span className="text-[10px] mt-0.5 leading-tight whitespace-nowrap">{t('navBills')}</span>
          </Link>

          {/* 4. Utilities */}
          <Link
            href="/utilities"
            scroll={false}
            aria-current={pathname === '/utilities' ? 'page' : undefined}
            className={`flex flex-col items-center justify-center py-1 rounded-xl transition active:scale-95 ${
              pathname === '/utilities'
                ? 'text-amber-700 font-bold'
                : 'text-slate-500 hover:text-amber-600'
            }`}
          >
            <div
              className={`flex items-center justify-center size-7 rounded-full transition ${
                pathname === '/utilities'
                  ? 'bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-sm shadow-amber-500/30'
                  : ''
              }`}
            >
              <Zap className="size-3.5" />
            </div>
            <span className="text-[10px] mt-0.5 leading-tight whitespace-nowrap">{t('navUtilities')}</span>
          </Link>

          {/* 5. WiFi */}
          <Link
            href="/wifi"
            scroll={false}
            aria-current={pathname === '/wifi' ? 'page' : undefined}
            className={`flex flex-col items-center justify-center py-1 rounded-xl transition active:scale-95 ${
              pathname === '/wifi'
                ? 'text-sky-700 font-bold'
                : 'text-slate-500 hover:text-sky-600'
            }`}
          >
            <div
              className={`flex items-center justify-center size-7 rounded-full transition ${
                pathname === '/wifi'
                  ? 'bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-sm shadow-sky-500/30'
                  : ''
              }`}
            >
              <Wifi className="size-3.5" />
            </div>
            <span className="text-[10px] mt-0.5 leading-tight whitespace-nowrap">{t('navWifi')}</span>
          </Link>

          {/* 6. More (Rooms / Reports) */}
          <button
            type="button"
            onClick={() => setShowMoreSheet(true)}
            aria-expanded={showMoreSheet}
            aria-label="More options"
            className={`flex flex-col items-center justify-center py-1 rounded-xl transition active:scale-95 ${
              isSecondaryActive || showMoreSheet
                ? 'text-indigo-700 font-bold'
                : 'text-slate-500 hover:text-indigo-600'
            }`}
          >
            <div
              className={`relative flex items-center justify-center size-7 rounded-full transition ${
                isSecondaryActive || showMoreSheet
                  ? 'bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-500/30'
                  : ''
              }`}
            >
              {secondaryActiveItem ? (
                <secondaryActiveItem.icon className="size-3.5" />
              ) : (
                <MoreHorizontal className="size-3.5" />
              )}
              {isSecondaryActive && (
                <span className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-emerald-400 ring-2 ring-white" />
              )}
            </div>
            <span className="text-[10px] mt-0.5 leading-tight whitespace-nowrap">
              {secondaryActiveItem ? t(secondaryActiveItem.labelKey) : t('navMore')}
            </span>
          </button>
        </div>

        {/* On Tablet Screens (sm to lg): All 8 Apps Laid Out */}
        <div className="hidden sm:grid sm:grid-cols-8 items-center gap-1">
          {navigation.map((item) => {
            const Icon = item.icon
            const isActive = item.href === pathname || (item.href === '/residents' && pathname.startsWith('/residents/'))
            return (
              <Link
                key={item.href}
                href={item.href}
                scroll={false}
                aria-current={isActive ? 'page' : undefined}
                className={`flex flex-col items-center justify-center py-1.5 px-2 rounded-xl transition active:scale-95 ${
                  isActive
                    ? 'text-indigo-700 font-semibold'
                    : 'text-slate-500 hover:text-indigo-600'
                }`}
              >
                <div
                  className={`flex items-center justify-center size-8 rounded-full transition ${
                    isActive ? 'bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-500/25' : ''
                  }`}
                >
                  <Icon className="size-4" />
                </div>
                <span className="text-[10px] mt-0.5 leading-tight whitespace-nowrap">
                  {t(item.labelKey)}
                </span>
              </Link>
            )
          })}
        </div>
      </nav>

      {/* ----------------- NATIVE APP "MORE" BOTTOM SHEET ----------------- */}
      {showMoreSheet && (
        <div
          role="presentation"
          onClick={() => setShowMoreSheet(false)}
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/40 backdrop-blur-xs transition-opacity lg:hidden"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="more-sheet-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-t-3xl bg-white p-5 shadow-2xl border-t border-slate-200 max-h-[85vh] overflow-y-auto pb-[max(env(safe-area-inset-bottom),1.5rem)] animate-in slide-in-from-bottom duration-200"
          >
            {/* Grab Handle */}
            <div className="w-12 h-1 bg-slate-300 rounded-full mx-auto mb-3" />

            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 id="more-sheet-title" className="text-base font-bold text-slate-950">
                  {t('moreTitle')}
                </h3>
                <p className="text-xs text-slate-500">{t('moreSubtitle')}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowMoreSheet(false)}
                className="p-1.5 rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition"
              >
                <X className="size-4" />
              </button>
            </div>

            {/* Menu options grid */}
            <div className="mt-3.5 space-y-2">
              {[
                {
                  label: t('moreRoomsTitle'),
                  href: '/rooms',
                  icon: Home,
                  iconColor: 'bg-emerald-100 text-emerald-700',
                  desc: t('moreRoomsDesc'),
                },
                {
                  label: t('moreReportsTitle'),
                  href: '/reports',
                  icon: BarChart3,
                  iconColor: 'bg-indigo-100 text-indigo-700',
                  desc: t('moreReportsDesc'),
                },
                {
                  label: t('moreLogsTitle'),
                  href: '/logs',
                  icon: History,
                  iconColor: 'bg-violet-100 text-violet-700',
                  desc: t('moreLogsDesc'),
                },
              ].map((item) => {
                const Icon = item.icon
                const isActive = pathname === item.href
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    scroll={false}
                    onClick={() => setShowMoreSheet(false)}
                    className={`flex items-center gap-3.5 p-3 rounded-2xl transition border ${
                      isActive
                        ? 'border-slate-950 bg-slate-50'
                        : 'border-slate-200/80 hover:bg-slate-50 hover:border-slate-300'
                    }`}
                  >
                    <div className={`flex size-10 items-center justify-center rounded-xl shrink-0 ${item.iconColor}`}>
                      <Icon className="size-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-semibold text-slate-900">{item.label}</p>
                        {isActive && (
                          <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                            {t('currentBadge')}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 truncate mt-0.5">{item.desc}</p>
                    </div>
                  </Link>
                )
              })}
            </div>

            {/* Monthly Push Reminder Notification Toggle */}
            <div className="mt-3">
              <PushNotificationToggle />
            </div>

            {/* Quick summary, Language Switcher & Sign out */}
            <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <img
                  src="/logo.png"
                  alt="Renters logo"
                  className="size-7 rounded-lg object-contain shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-800 truncate">{t('buildingSummary')}</p>
                  <p className="text-[10px] text-slate-400 truncate">{t('appSubtitle')}</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <div
                  role="group"
                  aria-label="Language switcher"
                  className="inline-flex items-center rounded-xl border border-indigo-200/80 bg-indigo-50/70 p-0.5 shadow-2xs"
                >
                  <button
                    type="button"
                    onClick={() => setLang('bn')}
                    className={`rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                      lang === 'bn'
                        ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs'
                        : 'text-indigo-700/70 hover:text-indigo-900'
                    }`}
                  >
                    বাংলা
                  </button>
                  <button
                    type="button"
                    onClick={() => setLang('en')}
                    className={`rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                      lang === 'en'
                        ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs'
                        : 'text-indigo-700/70 hover:text-indigo-900'
                    }`}
                  >
                    EN
                  </button>
                </div>
                <SignOutButton className="h-8 px-2.5 text-xs border border-slate-200 rounded-xl hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700" />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
