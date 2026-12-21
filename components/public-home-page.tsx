'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  ArrowRight,
  Banknote,
  Building2,
  CheckCircle2,
  Download,
  Gauge,
  Globe,
  History,
  Home,
  KeyRound,
  Lock,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Users,
  Wifi,
  Zap,
} from 'lucide-react'
import { useLanguage } from '@/components/language-provider'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const TECH_STACK = [
  'Next.js 16 (App Router)',
  'TypeScript',
  'MongoDB & Mongoose',
  'Tailwind CSS',
  'Vercel Blob Storage',
  'scrypt + TOTP 2FA',
  'Rate-Limit Lockout',
  'Installable PWA',
]

export function PublicHomePage() {
  const { lang, setLang } = useLanguage()
  const isBn = lang === 'bn'
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [installed, setInstalled] = useState(false)

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault()
      setInstallPrompt(e as BeforeInstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', handler)
    window.addEventListener('appinstalled', () => setInstalled(true))
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  const handleInstallApp = async () => {
    if (!installPrompt) return
    await installPrompt.prompt()
    const choice = await installPrompt.userChoice
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null)
      setInstalled(true)
    }
  }

  const features = [
    {
      icon: Building2,
      gradient: 'from-indigo-500 to-violet-600',
      border: 'border-indigo-100 hover:border-indigo-300',
      bg: 'from-white to-indigo-50/40',
      title: isBn ? '২৬ রুম ও ভাড়াটিয়া ম্যানেজমেন্ট' : '26-Room & Resident Lifecycle',
      desc: isBn
        ? 'ডাকনাম, NID ও ছবি আপলোড (Vercel Blob), রুম শিফটিং, রানিং বা পোস্টপেইড ভাড়া এবং সম্পূর্ণ পুরনো ভাড়াটিয়া ইতিহাস।'
        : 'Nicknames, Vercel Blob photo & NID storage, mid-month room shifting, running/postpaid rent modes, and full tenant archive.',
    },
    {
      icon: Zap,
      gradient: 'from-amber-500 to-orange-600',
      border: 'border-amber-100 hover:border-amber-300',
      bg: 'from-white to-amber-50/40',
      title: isBn ? '১৩ মিটার বিদ্যুৎ ও ইউনিট বণ্টন' : '13-Meter Electricity Engine',
      desc: isBn
        ? '১০টি রুম মেইন মিটার ও ৩টি নিজস্ব মিটার (IPS, Kitchen, Motor), সিরিয়াল ট্র্যাকিং (#1596), সাব-মিটার রিডিং ও ম্যানুয়াল অ্যাডজাস্টমেন্ট।'
        : '10 room main meters + 3 owner meters (IPS, Kitchen, Motor) with serial tracking (#1596), 26 sub-meters, and per-room adjustments.',
    },
    {
      icon: Wifi,
      gradient: 'from-sky-500 to-indigo-600',
      border: 'border-sky-100 hover:border-sky-300',
      bg: 'from-white to-sky-50/40',
      title: isBn ? 'ওয়াইফাই ও ডিভাইস MAC ট্র্যাকিং' : 'WiFi & Device MAC Desk',
      desc: isBn
        ? 'রুম অনুযায়ী ইউজার, ডিভাইস সংখ্যা, শর্ট MAC রেফারেন্স (যেমন fc-ed) এবং সম্পূর্ণ আলাদা মাসিক ওয়াইফাই বিল আদায়।'
        : 'Room-wise subscribers, device count limits, short MAC references (e.g. fc-ed), and independent 1-tap monthly WiFi billing.',
    },
    {
      icon: Banknote,
      gradient: 'from-emerald-500 to-teal-600',
      border: 'border-emerald-100 hover:border-emerald-300',
      bg: 'from-white to-emerald-50/40',
      title: isBn ? '১-ট্যাপ বিল, আংশিক ও অ্যাডভান্স' : '1-Tap Billing & Advance Ledger',
      desc: isBn
        ? 'রুম চিপে ট্যাপ করেই ভাড়া বা বিদ্যুৎ বিল জমা নিন। আংশিক পেমেন্ট, অ্যাডভান্স ক্রেডিট সমন্বয় ও অটোমেটিক বকেয়া হিসাব।'
        : 'Tap any room chip to collect rent or electricity in seconds. Supports partial payments, advance credit adjustments, and auto dues.',
    },
    {
      icon: ShieldCheck,
      gradient: 'from-rose-500 to-pink-600',
      border: 'border-rose-100 hover:border-rose-300',
      bg: 'from-white to-rose-50/40',
      title: isBn ? '২-ধাপ যাচাই ও সম্পূর্ণ অডিট লগ' : '2FA, Lockout & Audit Trail',
      desc: isBn
        ? 'একাধিক স্টাফ অ্যাকাউন্ট, Google Authenticator (TOTP 2FA), scrypt হ্যাশিং, IP ও অ্যাকাউন্ট লকআউট এবং প্রতিটি কাজের স্থায়ী লগ।'
        : 'Multi-user accounts, Google Authenticator (TOTP 2FA), OWASP scrypt hashing, IP + account lockout, and permanent MongoDB audit logs.',
    },
    {
      icon: Smartphone,
      gradient: 'from-violet-500 to-purple-600',
      border: 'border-violet-100 hover:border-violet-300',
      bg: 'from-white to-violet-50/40',
      title: isBn ? 'মোবাইল অ্যাপ অভিজ্ঞতা (PWA)' : 'Native-Like Mobile App (PWA)',
      desc: isBn
        ? 'সাইড স্ক্রল ছাড়া মোবাইল-ফার্স্ট ডিজাইন, বটম নেভিগেশন বার, বাংলা ও ইংরেজি ভাষা এবং ফোনে সরাসরি ইনস্টলযোগ্য অ্যাপ।'
        : 'Zero-horizontal-scroll mobile layouts, bottom app navigation, bilingual Bangla/English UI, and installable directly as a mobile app.',
    },
  ]

  return (
    <div className="min-h-screen bg-gradient-to-b from-indigo-50/70 via-[#f8fafc] to-white text-slate-950 selection:bg-indigo-200 selection:text-indigo-950">
      {/* Sticky Glass Header */}
      <header className="sticky top-0 z-40 border-b border-indigo-100/80 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 sm:h-16 max-w-7xl items-center justify-between px-3 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center gap-2.5">
            <img
              src="/logo.png"
              alt="Renters logo"
              className="size-8 sm:size-9 rounded-xl object-contain shadow-xs"
            />
            <div>
              <span className="block text-sm sm:text-base font-extrabold tracking-tight bg-gradient-to-r from-indigo-700 to-violet-700 bg-clip-text text-transparent leading-none">
                Renters
              </span>
              <span className="hidden sm:block text-[10px] font-semibold text-slate-400 mt-0.5">
                {isBn ? 'স্মার্ট প্রোপার্টি ও বিলিং ডেস্ক' : 'Smart Property & Utility Desk'}
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2">
            {/* Language Switcher */}
            <div className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50/70 p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setLang('bn')}
                className={`rounded-full px-2.5 py-1 transition ${
                  isBn ? 'bg-indigo-600 text-white shadow-2xs' : 'text-indigo-700 hover:text-indigo-950'
                }`}
              >
                বাংলা
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`rounded-full px-2.5 py-1 transition ${
                  !isBn ? 'bg-indigo-600 text-white shadow-2xs' : 'text-indigo-700 hover:text-indigo-950'
                }`}
              >
                EN
              </button>
            </div>

            {installPrompt && !installed && (
              <button
                type="button"
                onClick={handleInstallApp}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-50 transition"
              >
                <Download className="size-3.5" />
                {isBn ? 'অ্যাপ ইনস্টল' : 'Install App'}
              </button>
            )}

            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-bold text-white shadow-md shadow-indigo-500/25 transition hover:from-indigo-700 hover:to-violet-700 hover:-translate-y-0.5 active:scale-95"
            >
              <Lock className="size-3.5" />
              {isBn ? 'লগইন করুন' : 'Sign In'}
            </Link>
          </div>
        </div>
      </header>

      {/* HERO SECTION */}
      <section className="relative overflow-hidden">
        {/* Soft decorative radial blobs */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 -z-10 h-80 w-[36rem] -translate-x-1/2 rounded-full bg-gradient-to-r from-indigo-300/30 via-violet-300/25 to-sky-300/30 blur-3xl"
        />

        <div className="mx-auto max-w-7xl px-3.5 pt-8 pb-12 sm:px-6 sm:pt-14 sm:pb-16 lg:px-8 lg:pt-16">
          <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-10">
            {/* Left Copy */}
            <div className="lg:col-span-6 text-center lg:text-left">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200/90 bg-white/90 px-3 py-1 text-[11px] sm:text-xs font-bold text-indigo-700 shadow-2xs">
                <Sparkles className="size-3.5 text-amber-500" />
                {isBn
                  ? 'ফুল-স্ট্যাক প্রোডাকশন অ্যাপ · মোবাইল PWA রেডি'
                  : 'Production Full-Stack App · Installable Mobile PWA'}
              </div>

              <h1 className="mt-4 text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight text-slate-950 leading-[1.12]">
                {isBn ? (
                  <>
                    বাড়ি ভাড়া, বিদ্যুৎ ও ওয়াইফাই —{' '}
                    <span className="bg-gradient-to-r from-indigo-600 via-violet-600 to-sky-600 bg-clip-text text-transparent">
                      একটি স্মার্ট অ্যাপে
                    </span>
                  </>
                ) : (
                  <>
                    Rental, Electricity &amp; WiFi —{' '}
                    <span className="bg-gradient-to-r from-indigo-600 via-violet-600 to-sky-600 bg-clip-text text-transparent">
                      Engineered for Speed
                    </span>
                  </>
                )}
              </h1>

              <p className="mt-3.5 text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl mx-auto lg:mx-0">
                {isBn
                  ? '৫ তলা, ২৬টি রুম, ১৩টি মেইন মিটার (IPS, Kitchen, Motor সহ), ওয়াইফাই ডিভাইস ট্র্যাকিং এবং ২-ধাপ নিরাপত্তাসহ সম্পূর্ণ আধুনিক প্রোপার্টি ম্যানেজমেন্ট সিস্টেম।'
                  : 'A real-world multi-floor building workspace managing 26 rooms, 13 main electricity meters (including IPS, Kitchen & Motor), standalone WiFi device MAC billing, and 2FA-protected audit logs.'}
              </p>

              {/* CTA Buttons */}
              <div className="mt-6 flex flex-wrap items-center justify-center lg:justify-start gap-2.5 sm:gap-3">
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 via-violet-600 to-indigo-700 px-5 sm:px-6 py-3 text-sm font-extrabold text-white shadow-lg shadow-indigo-500/30 transition hover:shadow-xl hover:-translate-y-0.5 active:scale-95"
                >
                  {isBn ? 'ওয়ার্কস্পেসে লগইন করুন' : 'Open Workspace'}
                  <ArrowRight className="size-4" />
                </Link>

                <a
                  href="#features"
                  className="inline-flex items-center gap-1.5 rounded-2xl border border-indigo-200 bg-white px-5 py-3 text-sm font-bold text-slate-800 shadow-2xs transition hover:border-indigo-400 hover:bg-indigo-50/50"
                >
                  {isBn ? 'ফিচারসমূহ দেখুন' : 'Explore Features'}
                </a>

                {installPrompt && !installed && (
                  <button
                    type="button"
                    onClick={handleInstallApp}
                    className="inline-flex sm:hidden items-center gap-1.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800"
                  >
                    <Download className="size-4" />
                    {isBn ? 'অ্যাপ ইনস্টল' : 'Install App'}
                  </button>
                )}
              </div>

              {/* 4 Compact Stat Badges */}
              <div className="mt-7 grid grid-cols-4 gap-2 max-w-lg mx-auto lg:mx-0">
                {[
                  { value: '26', label: isBn ? 'রুম · ৫ তলা' : 'Rooms · 5F' },
                  { value: '13', label: isBn ? 'মেইন মিটার' : 'Main Meters' },
                  { value: '2FA', label: isBn ? 'scrypt লগ' : 'scrypt + Logs' },
                  { value: 'PWA', label: isBn ? 'মোবাইল অ্যাপ' : 'Mobile App' },
                ].map((stat) => (
                  <div
                    key={stat.value}
                    className="rounded-2xl border border-indigo-100 bg-white/90 px-2 py-2.5 text-center shadow-2xs"
                  >
                    <p className="text-base sm:text-lg font-black text-indigo-700 leading-none">
                      {stat.value}
                    </p>
                    <p className="mt-1 text-[10px] font-semibold text-slate-500 truncate">
                      {stat.label}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Right Interactive Product Preview Mockup */}
            <div className="lg:col-span-6">
              <div className="relative mx-auto max-w-md lg:max-w-none">
                <div className="rounded-3xl border border-indigo-200/80 bg-white p-3.5 sm:p-5 shadow-2xl shadow-indigo-500/15">
                  {/* Mockup Top Bar */}
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2">
                      <img src="/logo.png" alt="" className="size-7 rounded-lg object-contain" />
                      <div>
                        <p className="text-xs sm:text-sm font-extrabold text-slate-900 leading-tight">
                          {isBn ? '২৬ রুমের হিসাব' : '26 Rooms Hub'}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          {isBn ? 'লাইভ প্রিভিউ · ডেমো ডাটা' : 'Live UI Preview · Demo Snapshot'}
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">
                      <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      {isBn ? 'সুরক্ষিত' : '2FA Secured'}
                    </span>
                  </div>

                  {/* Mockup 3 Daily Quick Actions */}
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <div className="rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50 to-white p-2.5 text-center">
                      <span className="mx-auto flex size-8 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-xs">
                        <Home className="size-4" />
                      </span>
                      <p className="mt-1.5 text-[11px] font-extrabold text-slate-800">
                        {isBn ? 'ভাড়া নিন' : 'Collect Rent'}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-amber-200/80 bg-gradient-to-br from-amber-50 to-white p-2.5 text-center">
                      <span className="mx-auto flex size-8 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-xs">
                        <Zap className="size-4" />
                      </span>
                      <p className="mt-1.5 text-[11px] font-extrabold text-slate-800">
                        {isBn ? 'বিদ্যুৎ বিল' : 'Electricity'}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50 to-white p-2.5 text-center">
                      <span className="mx-auto flex size-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-xs">
                        <Banknote className="size-4" />
                      </span>
                      <p className="mt-1.5 text-[11px] font-extrabold text-slate-800">
                        {isBn ? 'সব বিল' : 'All Bills'}
                      </p>
                    </div>
                  </div>

                  {/* Mockup 2x2 KPI Grid */}
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <div className="rounded-2xl border border-emerald-100 bg-emerald-50/40 px-3 py-2">
                      <p className="text-[10px] font-semibold text-emerald-800/80">
                        {isBn ? 'মোট আদায়' : 'Collected'}
                      </p>
                      <p className="text-base sm:text-lg font-black text-emerald-700">৳1,84,500</p>
                    </div>
                    <div className="rounded-2xl border border-amber-100 bg-amber-50/40 px-3 py-2">
                      <p className="text-[10px] font-semibold text-amber-800/80">
                        {isBn ? 'মোট বিদ্যুৎ ইউনিট' : 'Electricity Units'}
                      </p>
                      <p className="text-base sm:text-lg font-black text-amber-700">1,420 kWh</p>
                    </div>
                  </div>

                  {/* Mockup Sample Room Cards */}
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-slate-900">Room 01</span>
                        <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700">
                          {isBn ? 'পরিশোধ' : 'Paid'}
                        </span>
                      </div>
                      <p className="mt-1 text-[10.5px] font-semibold text-slate-600 truncate">
                        #1596 · 58 kWh
                      </p>
                      <p className="mt-0.5 text-xs font-extrabold text-indigo-700">৳8,500</p>
                    </div>
                    <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-slate-900">Room 13</span>
                        <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">
                          {isBn ? 'বকেয়া' : 'Due'}
                        </span>
                      </div>
                      <p className="mt-1 text-[10.5px] font-semibold text-slate-600 truncate">
                        #1522 · 42 kWh
                      </p>
                      <p className="mt-0.5 text-xs font-extrabold text-rose-600">৳6,240</p>
                    </div>
                  </div>

                  {/* Mockup Bottom App Nav Preview */}
                  <div className="mt-3 grid grid-cols-5 gap-1 rounded-2xl border border-slate-200/80 bg-white px-2 py-2 text-center">
                    {[
                      { icon: Home, label: isBn ? 'হোম' : 'Home', active: true },
                      { icon: Users, label: isBn ? 'ভাড়াটিয়া' : 'Tenants', active: false },
                      { icon: Gauge, label: isBn ? 'বিদ্যুৎ' : 'Meters', active: false },
                      { icon: Wifi, label: isBn ? 'ওয়াইফাই' : 'WiFi', active: false },
                      { icon: History, label: isBn ? 'লগ' : 'Logs', active: false },
                    ].map((nav) => {
                      const Icon = nav.icon
                      return (
                        <div
                          key={nav.label}
                          className={`flex flex-col items-center gap-0.5 ${
                            nav.active ? 'text-indigo-600' : 'text-slate-400'
                          }`}
                        >
                          <Icon className="size-3.5" />
                          <span className="text-[9px] font-bold">{nav.label}</span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* CORE FEATURES SHOWCASE */}
      <section id="features" className="mx-auto max-w-7xl px-3.5 py-10 sm:px-6 sm:py-16 lg:px-8">
        <div className="text-center max-w-2xl mx-auto">
          <p className="text-xs font-extrabold uppercase tracking-widest text-indigo-600">
            {isBn ? 'সম্পূর্ণ সিস্টেম আর্কিটেকচার' : 'Complete System Capabilities'}
          </p>
          <h2 className="mt-1.5 text-2xl sm:text-3xl font-black tracking-tight text-slate-950">
            {isBn ? 'বাস্তব সমস্যার জন্য তৈরি প্রতিটি মডিউল' : 'Built for Real-World Property Operations'}
          </h2>
          <p className="mt-2 text-xs sm:text-sm text-slate-500">
            {isBn
              ? 'দ্রুত ডেটা এন্ট্রি, নির্ভুল মিটার বিল বণ্টন এবং মোবাইল-ফার্স্ট অভিজ্ঞতার জন্য ডিজাইন করা।'
              : 'Every screen is crafted for zero-scroll mobile speed, accurate utility math, and strict financial auditability.'}
          </p>
        </div>

        <div className="mt-7 sm:mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-5">
          {features.map((item) => {
            const Icon = item.icon
            return (
              <article
                key={item.title}
                className={`rounded-3xl border bg-gradient-to-br p-4 sm:p-6 shadow-2xs transition-all hover:shadow-lg hover:-translate-y-0.5 ${item.border} ${item.bg}`}
              >
                <div
                  className={`flex size-10 sm:size-11 items-center justify-center rounded-2xl bg-gradient-to-br ${item.gradient} text-white shadow-md`}
                >
                  <Icon className="size-5" />
                </div>
                <h3 className="mt-3.5 text-sm sm:text-base font-extrabold text-slate-950">
                  {item.title}
                </h3>
                <p className="mt-1.5 text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {item.desc}
                </p>
              </article>
            )
          })}
        </div>
      </section>

      {/* SECURITY + MOBILE APP (PWA) HIGHLIGHT BAND */}
      <section className="mx-auto max-w-7xl px-3.5 py-6 sm:px-6 sm:py-10 lg:px-8">
        <div className="rounded-3xl bg-gradient-to-br from-indigo-700 via-violet-700 to-indigo-900 p-5 sm:p-8 lg:p-10 text-white shadow-xl shadow-indigo-900/20">
          <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-7 space-y-3">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold text-indigo-100">
                <KeyRound className="size-3.5" />
                {isBn ? 'সিকিউরিটি ও মোবাইল অ্যাপ রেডি' : 'Security-Hardened & App Ready'}
              </div>
              <h2 className="text-xl sm:text-3xl font-black tracking-tight leading-tight">
                {isBn
                  ? 'ফোনে অ্যাপ হিসেবে ইনস্টল করুন — সম্পূর্ণ নিরাপদ'
                  : 'Installable on Android & iOS — Protected End-to-End'}
              </h2>
              <p className="text-xs sm:text-sm text-indigo-100/90 leading-relaxed">
                {isBn
                  ? 'ক্রোম বা সাফারি থেকে "Add to Home Screen" চাপলেই এটি নেটিভ মোবাইল অ্যাপের মতো চালু হবে। প্রতিটি লগইন scrypt পাসওয়ার্ড হ্যাশিং, Google Authenticator 2FA এবং রেট-লিমিট দ্বারা সুরক্ষিত।'
                  : 'Install directly via Chrome or Safari "Add to Home Screen" for full-screen standalone app mode, and ready for Capacitor / Play Store wrapping. Backed by scrypt hashing, TOTP 2FA, IP + account lockout, and full audit logging.'}
              </p>

              <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                {[
                  isBn ? 'OWASP scrypt পাসওয়ার্ড হ্যাশিং' : 'OWASP scrypt Password Hashing',
                  isBn ? 'Google Authenticator 2FA' : 'Google Authenticator 2FA',
                  isBn ? 'IP + ইউজারনেম ব্রুট-ফোর্স লক' : 'IP + Username Brute-Force Lock',
                  isBn ? 'PWA স্ট্যান্ডঅ্যালোন মোবাইল মোড' : 'PWA Standalone App Mode',
                ].map((point) => (
                  <div key={point} className="flex items-center gap-1.5 font-semibold text-white/95">
                    <CheckCircle2 className="size-3.5 text-emerald-300 shrink-0" />
                    <span className="truncate">{point}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 flex flex-col items-stretch sm:items-end justify-center gap-3">
              <div className="w-full rounded-2xl border border-white/15 bg-white/10 backdrop-blur-sm p-4 space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-indigo-200 flex items-center gap-1.5">
                  <Globe className="size-3.5" />
                  {isBn ? 'ব্যবহৃত টেকনোলজি' : 'Engineering Stack'}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {TECH_STACK.map((tech) => (
                    <span
                      key={tech}
                      className="rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-bold text-white"
                    >
                      {tech}
                    </span>
                  ))}
                </div>
                <div className="pt-1 flex flex-wrap gap-2">
                  <Link
                    href="/login"
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-xs sm:text-sm font-extrabold text-indigo-700 shadow-md transition hover:bg-indigo-50"
                  >
                    {isBn ? 'লগইন পেজে যান' : 'Go to Sign In'}
                    <ArrowRight className="size-4" />
                  </Link>
                  {installPrompt && !installed && (
                    <button
                      type="button"
                      onClick={handleInstallApp}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/30 bg-white/10 px-4 py-2.5 text-xs sm:text-sm font-bold text-white hover:bg-white/20"
                    >
                      <Download className="size-4" />
                      {isBn ? 'ইনস্টল' : 'Install'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="mt-8 border-t border-slate-200/80 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-center justify-between gap-3 px-4 py-6 sm:px-6 lg:px-8 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <img src="/logo.png" alt="Renters" className="size-6 rounded-lg object-contain" />
            <span className="font-bold text-slate-800">Renters</span>
            <span>·</span>
            <span>{isBn ? 'নির্মাতা: মহসিন' : 'Designed & Built by Mohsin'}</span>
          </div>
          <div className="flex items-center gap-4">
            <a href="#features" className="hover:text-indigo-600 font-semibold">
              {isBn ? 'ফিচারসমূহ' : 'Features'}
            </a>
            <Link href="/login" className="font-bold text-indigo-600 hover:underline">
              {isBn ? 'ওয়ার্কস্পেস লগইন →' : 'Workspace Login →'}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
