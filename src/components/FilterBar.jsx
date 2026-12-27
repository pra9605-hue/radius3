import { Download, LayoutGrid, Map as MapIcon, Search, Table2, X } from 'lucide-react';

const PERSONAS = [
  { key: 'all', label: 'All Audiences' },
  { key: 'student', label: 'Student' },
  { key: 'office', label: 'Office Worker' },
  { key: 'traveller', label: 'Traveller' },
];

const DISTANCES = [
  { value: 500, label: '≤ 0.5 km' },
  { value: 1500, label: '≤ 1.5 km' },
  { value: 3000, label: '≤ 3 km' },
];

export default function FilterBar({
  filters,
  onUpdate,
  onReset,
  filteredCount,
  totalCount,
  viewMode,
  onViewModeChange,
  onExportCsv,
  onExportJson,
}) {
  const hasActiveFilter =
    filters.category !== 'all' ||
    filters.persona !== 'all' ||
    filters.maxDistanceM < 3000 ||
    filters.keyword.trim() !== '' ||
    filters.hasPhone ||
    filters.hasRating ||
    filters.hasWebsite ||
    filters.freeOnly;

  return (
    <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-6 lg:px-8">
      <div className="space-y-3 rounded-2xl border border-[#E2E6E1] bg-white p-4 shadow-xs">
        {/* Top row: Audience, Distance, View Mode & Export */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#7F8E87]">
              For
            </span>
            <div className="inline-flex flex-wrap rounded-xl border border-[#E2E6E1] bg-[#F6F7F4] p-0.5">
              {PERSONAS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => onUpdate({ persona: p.key })}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                    filters.persona === p.key
                      ? 'bg-[#14201C] text-white shadow-xs'
                      : 'text-[#4C5C56] hover:text-[#14201C]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <span className="ml-1 hidden text-[11px] font-bold uppercase tracking-wider text-[#7F8E87] sm:inline">
              Within
            </span>
            <div className="inline-flex rounded-xl border border-[#E2E6E1] bg-[#F6F7F4] p-0.5">
              {DISTANCES.map((d) => (
                <button
                  key={d.value}
                  type="button"
                  onClick={() => onUpdate({ maxDistanceM: d.value })}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                    filters.maxDistanceM === d.value
                      ? 'bg-white text-[#14201C] shadow-xs ring-1 ring-[#D4DDD6]'
                      : 'text-[#4C5C56] hover:text-[#14201C]'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-[#E2E6E1] bg-[#F6F7F4] p-0.5">
              {[
                { key: 'split', label: 'Map + List', icon: MapIcon },
                { key: 'cards', label: 'Cards', icon: LayoutGrid },
                { key: 'table', label: 'Table', icon: Table2 },
              ].map((m) => {
                const Icon = m.icon;
                return (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => onViewModeChange(m.key)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                      viewMode === m.key
                        ? 'bg-white text-[#14201C] shadow-xs ring-1 ring-[#D4DDD6]'
                        : 'text-[#4C5C56] hover:text-[#14201C]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{m.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onExportCsv}
                disabled={filteredCount === 0}
                className="inline-flex items-center gap-1 rounded-xl border border-[#E2E6E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#14201C] transition hover:bg-[#F6F7F4] disabled:opacity-40"
                title="Export filtered results to CSV"
              >
                <Download className="h-3.5 w-3.5" />
                CSV
              </button>
              <button
                type="button"
                onClick={onExportJson}
                disabled={filteredCount === 0}
                className="inline-flex items-center gap-1 rounded-xl border border-[#E2E6E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#14201C] transition hover:bg-[#F6F7F4] disabled:opacity-40"
                title="Export filtered results to JSON"
              >
                <Download className="h-3.5 w-3.5" />
                JSON
              </button>
            </div>
          </div>
        </div>

        {/* Bottom row: Keyword, quick attribute toggles, sort, count */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#F0F2EE] pt-3">
          <div className="flex flex-1 flex-wrap items-center gap-2">
            <div className="relative min-w-[210px] flex-1 sm:max-w-[250px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7F8E87]" />
              <input
                type="text"
                value={filters.keyword}
                onChange={(e) => onUpdate({ keyword: e.target.value })}
                placeholder="Filter name, food, street..."
                className="w-full rounded-xl border border-[#E2E6E1] bg-[#F8FAF7] py-1.5 pl-8 pr-7 text-xs font-medium text-[#14201C] placeholder:text-[#7F8E87] focus:border-[#14201C] focus:bg-white focus:outline-none"
              />
              {filters.keyword && (
                <button
                  type="button"
                  onClick={() => onUpdate({ keyword: '' })}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#7F8E87] hover:text-[#14201C]"
                  aria-label="Clear filter text"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {[
              { key: 'hasPhone', label: 'Has Phone' },
              { key: 'hasRating', label: 'Rated' },
              { key: 'hasWebsite', label: 'Has Website' },
              { key: 'freeOnly', label: 'Free Water' },
            ].map((toggle) => (
              <button
                key={toggle.key}
                type="button"
                onClick={() => onUpdate({ [toggle.key]: !filters[toggle.key] })}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                  filters[toggle.key]
                    ? 'border-[#0B828C] bg-[#EAF6F7] text-[#086770]'
                    : 'border-[#E2E6E1] bg-white text-[#54645E] hover:border-[#C5CEC7]'
                }`}
              >
                {toggle.label}
              </button>
            ))}

            {hasActiveFilter && (
              <button
                type="button"
                onClick={onReset}
                className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold text-rose-600 transition hover:bg-rose-50"
              >
                <X className="h-3 w-3" /> Reset
              </button>
            )}
          </div>

          <div className="flex items-center gap-3 text-xs">
            <span className="font-medium text-[#6B7A74]">
              Showing <strong className="font-bold text-[#14201C]">{filteredCount}</strong> of{' '}
              {totalCount}
            </span>
            <select
              value={filters.sort}
              onChange={(e) => onUpdate({ sort: e.target.value })}
              aria-label="Sort results"
              className="rounded-xl border border-[#E2E6E1] bg-[#F8FAF7] px-2.5 py-1.5 text-xs font-semibold text-[#14201C] focus:border-[#14201C] focus:outline-none"
            >
              <option value="distance">Nearest first</option>
              <option value="rating">Highest rated</option>
              <option value="completeness">Most complete info</option>
              <option value="name">Name (A–Z)</option>
            </select>
          </div>
        </div>
      </div>
    </div>
  );
}
