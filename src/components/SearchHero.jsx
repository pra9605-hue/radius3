import { BedDouble, Droplets, Loader2, LocateFixed, MapPin, RefreshCw, Search, Utensils } from 'lucide-react';

const EXAMPLE_LOCATIONS = [
  'Koramangala, Bengaluru',
  'Connaught Place, New Delhi',
  'Shivajinagar, Pune',
  'Bloomsbury, London',
];

export default function SearchHero({
  query,
  onQueryChange,
  onSearch,
  onUseCurrentLocation,
  locating,
  isCrawling,
  compact,
  activeSearch,
  cached,
  onRefreshLive,
}) {
  const handleSubmit = (e) => {
    e.preventDefault();
    if (!query.trim() || isCrawling) return;
    onSearch(query.trim(), false);
  };

  return (
    <section
      className={`${
        compact
          ? 'border-b border-[#E2E6E1] bg-white py-4'
          : 'atlas-grid-bg border-b border-[#E2E6E1] py-14 sm:py-20'
      }`}
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {!compact && (
          <div className="mx-auto max-w-3xl text-center">
            <div className="mb-5 inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-[#DCE3DC] bg-white/90 px-3.5 py-1.5 text-xs font-semibold text-[#54645E] shadow-xs">
              <span className="inline-flex items-center gap-1 text-[#B94916]">
                <Utensils className="h-3.5 w-3.5" /> Food
              </span>
              <span className="text-[#CBD3CC]">•</span>
              <span className="inline-flex items-center gap-1 text-[#2148A3]">
                <BedDouble className="h-3.5 w-3.5" /> Stay
              </span>
              <span className="text-[#CBD3CC]">•</span>
              <span className="inline-flex items-center gap-1 text-[#086770]">
                <Droplets className="h-3.5 w-3.5" /> Water
              </span>
              <span className="text-[#CBD3CC]">—</span>
              <span>within 3 km</span>
            </div>

            <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#14201C] sm:text-5xl">
              Find food, stay &amp; drinking water around any location.
            </h1>
            <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-[#54645E] sm:text-lg">
              Enter a neighborhood, landmark, address, or coordinates. Our live crawler scans a{' '}
              <strong className="font-semibold text-[#14201C]">3 km radius</strong> and organizes
              verified locations, contact numbers, ratings, products, and audience fit for students,
              office workers, and travellers.
            </p>
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className={`${compact ? 'flex flex-col gap-3 lg:flex-row lg:items-center' : 'mx-auto mt-8 max-w-3xl'}`}
        >
          <div className="relative flex flex-1 items-center rounded-2xl border-2 border-[#D6DDD6] bg-white shadow-sm transition focus-within:border-[#14201C] focus-within:shadow-md">
            <MapPin className="ml-4 h-5 w-5 shrink-0 text-[#54645E]" />
            <input
              type="text"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder="Enter area, landmark, address, city, or lat, lon..."
              aria-label="Location to search within 3 km"
              className="w-full bg-transparent px-3 py-3.5 text-sm font-medium text-[#14201C] placeholder:text-[#7F8E87] focus:outline-none sm:text-base"
            />
            <button
              type="button"
              onClick={onUseCurrentLocation}
              disabled={locating || isCrawling}
              title="Use my current location"
              aria-label="Use my current location"
              className="mr-1.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[#54645E] transition hover:bg-[#F2F4F0] hover:text-[#14201C] disabled:opacity-50"
            >
              {locating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <LocateFixed className="h-4 w-4" />
              )}
            </button>
            <button
              type="submit"
              disabled={!query.trim() || isCrawling}
              className="m-1.5 inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#14201C] px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#233630] disabled:cursor-not-allowed disabled:bg-[#8E9A95]"
            >
              {isCrawling ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Crawling…</span>
                </>
              ) : (
                <>
                  <Search className="h-4 w-4" />
                  <span>Search</span>
                </>
              )}
            </button>
          </div>

          {compact && activeSearch && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#54645E] lg:max-w-xs lg:flex-col lg:items-end lg:justify-center lg:gap-1">
              <div className="flex items-center gap-1.5 font-medium text-[#14201C]">
                <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
                <span className="truncate max-w-[240px]" title={activeSearch.displayName}>
                  {activeSearch.shortName}
                </span>
                <span className="text-[#7F8E87]">· 3 km</span>
              </div>
              <button
                type="button"
                onClick={onRefreshLive}
                disabled={isCrawling}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E2E6E1] bg-[#F6F7F4] px-2.5 py-1 text-[11px] font-semibold text-[#14201C] transition hover:bg-[#EAECE7] disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${isCrawling ? 'animate-spin' : ''}`} />
                {cached ? 'Cached · Refresh Live' : 'Re-crawl Live'}
              </button>
            </div>
          )}
        </form>

        {!compact && (
          <>
            <div className="mx-auto mt-5 flex max-w-3xl flex-wrap items-center justify-center gap-2 text-xs">
              <span className="font-medium text-[#73827C]">Try live search:</span>
              {EXAMPLE_LOCATIONS.map((loc) => (
                <button
                  key={loc}
                  type="button"
                  disabled={isCrawling}
                  onClick={() => {
                    onQueryChange(loc);
                    onSearch(loc, false);
                  }}
                  className="rounded-full border border-[#DCE3DC] bg-white px-3 py-1 font-medium text-[#31423C] transition hover:border-[#14201C] hover:bg-[#14201C] hover:text-white"
                >
                  {loc}
                </button>
              ))}
            </div>

            <div className="mx-auto mt-12 grid max-w-4xl grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-[#E2E6E1] bg-white p-5 shadow-xs">
                <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-[#FDF1EB] text-[#D95D24]">
                  <Utensils className="h-5 w-5" />
                </div>
                <h2 className="font-display text-sm font-bold text-[#14201C]">Food &amp; Daily Meals</h2>
                <p className="mt-1 text-xs leading-relaxed text-[#54645E]">
                  Restaurants, messes, tiffins, canteens, cafes, bakeries &amp; fast food with menu
                  and cuisine clues.
                </p>
              </div>
              <div className="rounded-2xl border border-[#E2E6E1] bg-white p-5 shadow-xs">
                <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-[#EDF2FC] text-[#2B59C3]">
                  <BedDouble className="h-5 w-5" />
                </div>
                <h2 className="font-display text-sm font-bold text-[#14201C]">Stay &amp; Lodging</h2>
                <p className="mt-1 text-xs leading-relaxed text-[#54645E]">
                  Hostels, PGs, guest houses, dormitories, hotels &amp; serviced apartments suited
                  for short or monthly stays.
                </p>
              </div>
              <div className="rounded-2xl border border-[#E2E6E1] bg-white p-5 shadow-xs">
                <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-[#EAF6F7] text-[#0B828C]">
                  <Droplets className="h-5 w-5" />
                </div>
                <h2 className="font-display text-sm font-bold text-[#14201C]">Water &amp; Refill Points</h2>
                <p className="mt-1 text-xs leading-relaxed text-[#54645E]">
                  Free public drinking water stations, water ATMs, taps &amp; RO / 20L water jar
                  suppliers nearby.
                </p>
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
