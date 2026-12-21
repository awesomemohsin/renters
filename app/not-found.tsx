import Link from 'next/link'
import { ArrowLeft, Home } from 'lucide-react'

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-indigo-50/70 via-[#f8fafc] to-sky-50/60 px-4 text-center">
      <div className="w-full max-w-md rounded-3xl border border-indigo-100 bg-white p-7 sm:p-9 shadow-xl shadow-indigo-500/5">
        <div className="mx-auto flex size-16 items-center justify-center rounded-2xl bg-indigo-50 border border-indigo-100 shadow-xs">
          <img src="/logo.png" alt="Renters" className="size-11 object-contain" />
        </div>

        <p className="mt-5 text-5xl font-extrabold tracking-tight bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-600 bg-clip-text text-transparent">
          404
        </p>
        <h1 className="mt-2 text-lg sm:text-xl font-bold text-slate-900">
          পৃষ্ঠাটি পাওয়া যায়নি · Page not found
        </h1>
        <p className="mt-1.5 text-xs sm:text-sm text-slate-500 leading-relaxed">
          আপনি যে লিংকটি খুঁজছেন তা সরানো হয়েছে অথবা ভুল হতে পারে।
        </p>

        <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-2.5">
          <Link
            href="/"
            className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 py-2.5 text-sm font-bold text-white shadow-md shadow-indigo-500/25 hover:from-indigo-700 hover:to-violet-700 hover:-translate-y-0.5 transition-all"
          >
            <Home className="size-4" />
            হোমে ফিরে যান
          </Link>
          <Link
            href="/residents"
            className="inline-flex w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-4 py-2.5 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 transition-all"
          >
            <ArrowLeft className="size-4" />
            ভাড়াটিয়া তালিকা
          </Link>
        </div>
      </div>
    </div>
  )
}
