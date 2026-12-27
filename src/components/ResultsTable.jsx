import { Bookmark, ExternalLink, Navigation, Phone, Star } from 'lucide-react';
import {
  CATEGORY_META,
  PERSONA_META,
  buildDirectionsUrl,
  crawlStatusLabel,
  formatDistance,
  safeHref,
  telHref,
} from '../utils/format';

export default function ResultsTable({
  places,
  origin,
  bookmarks,
  onSelectPlace,
  onToggleBookmark,
}) {
  return (
    <div className="overflow-hidden rounded-2xl border border-[#E2E6E1] bg-white shadow-xs">
      <div className="flex items-center justify-between border-b border-[#EEF1EC] bg-[#FAFBF9] px-3 py-1.5 text-[11px] font-medium text-[#6B7A74] xl:hidden">
        <span>Showing {places.length} rows</span>
        <span>Scroll right for Products, Best For &amp; Actions &rarr;</span>
      </div>
      <div className="thin-scroll max-h-[640px] overflow-auto">
        <table className="w-full min-w-[920px] border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 bg-[#F6F7F4] shadow-[inset_0_-1px_0_#E2E6E1]">
            <tr className="text-[11px] font-bold uppercase tracking-wider text-[#54645E]">
              <th className="px-2.5 py-2.5 w-9"></th>
              <th className="px-2.5 py-2.5">Category</th>
              <th className="px-2.5 py-2.5">Name &amp; Type</th>
              <th className="px-2.5 py-2.5">Distance</th>
              <th className="px-2.5 py-2.5">Rating</th>
              <th className="px-2.5 py-2.5">Contact</th>
              <th className="px-2.5 py-2.5">Location</th>
              <th className="px-2.5 py-2.5">Products / Offerings</th>
              <th className="px-2.5 py-2.5">Best For</th>
              <th className="px-2.5 py-2.5">Source</th>
              <th className="px-2.5 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EEF1EC]">
            {places.map((place) => {
              const cat = CATEGORY_META[place.category] || CATEGORY_META.food;
              const status = crawlStatusLabel(place.crawlStatus);
              const saved = bookmarks.has(place.uid);
              const safeWeb = safeHref(place.website);
              const phoneLink = telHref(place.phone);

              return (
                <tr
                  key={place.uid}
                  onClick={() => onSelectPlace(place)}
                  className="cursor-pointer transition hover:bg-[#F9FAF8]"
                >
                  <td className="px-2.5 py-2.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleBookmark(place);
                      }}
                      aria-label="Toggle save"
                      className={saved ? 'text-[#D95D24]' : 'text-[#B2BDB7] hover:text-[#14201C]'}
                    >
                      <Bookmark className="h-4 w-4" fill={saved ? 'currentColor' : 'none'} />
                    </button>
                  </td>
                  <td className="px-2.5 py-2.5 whitespace-nowrap">
                    <span
                      className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${cat.softBg} ${cat.text} ${cat.border}`}
                    >
                      {cat.label}
                    </span>
                  </td>
                  <td className="px-2.5 py-2.5 max-w-[190px]">
                    <div className="truncate font-display font-bold text-[#14201C]">
                      {place.name}
                    </div>
                    <div className="truncate text-[11px] text-[#6B7A74]">{place.subtypeLabel}</div>
                  </td>
                  <td className="px-2.5 py-2.5 whitespace-nowrap">
                    <div className="font-bold text-[#14201C]">{formatDistance(place.distanceM)}</div>
                    <div className="text-[11px] text-[#7F8E87]">
                      {place.direction} · ~{place.walkMin}m walk
                    </div>
                  </td>
                  <td className="px-2.5 py-2.5 whitespace-nowrap">
                    {place.rating !== null ? (
                      <span className="inline-flex items-center gap-1 font-bold text-amber-800">
                        <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                        {place.rating.toFixed(1)}
                      </span>
                    ) : place.localRatingAvg !== null ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                        <Star className="h-3 w-3 fill-emerald-500 text-emerald-500" />
                        {place.localRatingAvg.toFixed(1)} (L)
                      </span>
                    ) : (
                      <span className="text-[#96A39D]">—</span>
                    )}
                  </td>
                  <td className="px-2.5 py-2.5 whitespace-nowrap">
                    {phoneLink ? (
                      <a
                        href={phoneLink}
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 font-semibold text-[#086770] hover:underline"
                      >
                        <Phone className="h-3 w-3" />
                        {place.phone}
                      </a>
                    ) : (
                      <span className="text-[#96A39D]">Unlisted</span>
                    )}
                  </td>
                  <td className="px-2.5 py-2.5 max-w-[175px]">
                    <div className="truncate text-[#4C5C56]">
                      {place.address !== 'Coordinates only'
                        ? place.address
                        : `${place.lat.toFixed(4)}, ${place.lon.toFixed(4)}`}
                    </div>
                  </td>
                  <td className="px-2.5 py-2.5 max-w-[190px]">
                    <div className="truncate text-[#31423C]">
                      {(place.products || []).slice(0, 3).join(', ') || '—'}
                    </div>
                  </td>
                  <td className="px-2.5 py-2.5">
                    <div className="flex flex-wrap gap-1">
                      {(place.personas || []).map((pk) => (
                        <span
                          key={pk}
                          className={`rounded border px-1 py-0.5 text-[10px] font-semibold ${
                            PERSONA_META[pk]?.badge || ''
                          }`}
                        >
                          {pk === 'office' ? 'Office' : PERSONA_META[pk]?.label || pk}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-2.5 py-2.5 whitespace-nowrap">
                    <span className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${status.tone}`}>
                      {status.text}
                    </span>
                  </td>
                  <td className="px-2.5 py-2.5 whitespace-nowrap text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <a
                        href={buildDirectionsUrl(place, origin)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="rounded-lg p-1 text-[#2148A3] hover:bg-[#EDF2FC]"
                        title="Directions"
                      >
                        <Navigation className="h-3.5 w-3.5" />
                      </a>
                      {safeWeb && (
                        <a
                          href={safeWeb}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="rounded-lg p-1 text-[#54645E] hover:bg-[#F0F2EE]"
                          title="Open website"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
