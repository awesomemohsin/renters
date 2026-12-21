export default function Loading() {
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/20 backdrop-blur-md px-4">
      <div className="flex flex-col items-center rounded-3xl border border-white/60 bg-white/80 backdrop-blur-xl px-8 py-6 shadow-2xl shadow-indigo-500/15">
        <div className="relative flex items-center justify-center">
          <div className="size-16 rounded-full border-4 border-indigo-100 border-t-indigo-600 border-r-violet-600 animate-spin" />
          <img
            src="/logo.png"
            alt="Renters loading"
            className="absolute size-9 rounded-xl object-contain"
          />
        </div>
        <p className="mt-3 text-xs font-bold bg-gradient-to-r from-indigo-700 to-violet-700 bg-clip-text text-transparent">
          লোড হচ্ছে...
        </p>
      </div>
    </div>
  )
}
