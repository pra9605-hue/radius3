import { Bookmark, Clock, Compass, SlidersHorizontal } from 'lucide-react';

export default function Header({
  bookmarkCount,
  historyCount,
  googleActive,
  staticMode = false,
  onOpenShortlist,
  onOpenSettings,
  onToggleHistory,
  showHistory,
  onGoHome,
}) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#E2E6E1] bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={onGoHome}
          className="group flex items-center gap-2.5 text-left focus:outline-none"
          aria-label="Radius3 Home"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#14201C] text-white shadow-sm transition group-hover:scale-105">
            <Compass className="h-5 w-5" />
          </span>
          <div className="leading-tight">
            <div className="flex items-center gap-1.5 font-display text-lg font-extrabold tracking-tight text-[#14201C]">
              Radius3
              <span className="rounded-full bg-[#EAF6F7] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#086770]">
                3 km
              </span>
            </div>
            <p className="hidden text-[11px] font-medium text-[#54645E] sm:block">
              Food · Stay · Water Explorer
            </p>
          </div>
        </button>

        <nav className="flex items-center gap-2">
          <span
            className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium md:inline-flex ${
              googleActive
                ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                : 'border-emerald-200 bg-emerald-50 text-emerald-700'
            }`}
            title={
              googleActive
                ? 'Using OpenStreetMap + Polite Web Crawler + Google Places API'
                : 'Running live with OpenStreetMap + Polite Web Crawler (Zero API keys required)'
            }
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${googleActive ? 'bg-indigo-500' : 'bg-emerald-500'}`}
            />
            {googleActive
              ? 'OSM + Crawler + Places'
              : staticMode
                ? 'Live OSM · GitHub Pages'
                : 'Live OSM + Web Crawler'}
          </span>

          {historyCount > 0 && (
            <button
              type="button"
              onClick={onToggleHistory}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition sm:text-sm ${
                showHistory
                  ? 'border-[#14201C] bg-[#14201C] text-white'
                  : 'border-[#E2E6E1] bg-white text-[#14201C] hover:border-[#C5CEC7] hover:bg-[#F6F7F4]'
              }`}
            >
              <Clock className="h-4 w-4" />
              <span className="hidden sm:inline">Recent</span>
              <span className="rounded-md bg-black/10 px-1.5 py-0.5 text-[10px] font-bold">
                {historyCount}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenShortlist}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E6E1] bg-white px-3 py-2 text-xs font-semibold text-[#14201C] transition hover:border-[#C5CEC7] hover:bg-[#F6F7F4] sm:text-sm"
          >
            <Bookmark className="h-4 w-4 text-[#D95D24]" />
            <span className="hidden sm:inline">Saved</span>
            <span
              className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                bookmarkCount > 0 ? 'bg-[#FDF1EB] text-[#B94916]' : 'bg-[#F0F2EE] text-[#54645E]'
              }`}
            >
              {bookmarkCount}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center justify-center rounded-xl border border-[#E2E6E1] bg-white p-2 text-[#54645E] transition hover:border-[#C5CEC7] hover:bg-[#F6F7F4] hover:text-[#14201C]"
            aria-label="Data sources and settings"
            title="Data sources & crawler settings"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
        </nav>
      </div>
    </header>
  );
}
