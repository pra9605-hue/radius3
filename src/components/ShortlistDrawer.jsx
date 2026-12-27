import { Bookmark, Download, MapPin, Phone, Star, Trash2, X } from 'lucide-react';
import { useEffect } from 'react';
import { CATEGORY_META, downloadJson, downloadPlacesCsv, formatDistance, telHref } from '../utils/format';

export default function ShortlistDrawer({ open, bookmarks, onClose, onRemove, onSelectPlace }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="absolute inset-0 bg-[#14201C]/40 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Saved shortlist"
        className="relative flex h-full w-full max-w-md flex-col bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#E2E6E1] px-5 py-4">
          <div className="flex items-center gap-2">
            <Bookmark className="h-5 w-5 text-[#D95D24]" />
            <h2 className="font-display text-lg font-extrabold text-[#14201C]">
              Saved Shortlist ({bookmarks.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortlist"
            className="rounded-xl border border-[#E2E6E1] p-1.5 text-[#54645E] hover:bg-[#F6F7F4]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {bookmarks.length > 0 && (
          <div className="flex items-center gap-2 border-b border-[#F0F2EE] bg-[#FAFBF9] px-5 py-2.5">
            <button
              type="button"
              onClick={() => downloadPlacesCsv(bookmarks, 'radius3-shortlist.csv')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E6E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#14201C] hover:bg-[#F6F7F4]"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </button>
            <button
              type="button"
              onClick={() => downloadJson(bookmarks, 'radius3-shortlist.json')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E6E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#14201C] hover:bg-[#F6F7F4]"
            >
              <Download className="h-3.5 w-3.5" /> Export JSON
            </button>
          </div>
        )}

        <div className="thin-scroll flex-1 overflow-y-auto p-4">
          {bookmarks.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center px-6 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F4F6F3] text-[#7F8E87]">
                <Bookmark className="h-6 w-6" />
              </div>
              <p className="mt-3 font-display text-sm font-bold text-[#14201C]">No saved spots yet</p>
              <p className="mt-1 text-xs leading-relaxed text-[#6B7A74]">
                Bookmark Food, Stay, or Water spots from any search to compare them here and export
                your shortlist.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {bookmarks.map((place) => {
                const cat = CATEGORY_META[place.category] || CATEGORY_META.food;
                const phoneLink = telHref(place.phone);
                return (
                  <div
                    key={place.uid}
                    onClick={() => {
                      onSelectPlace(place);
                      onClose();
                    }}
                    className="cursor-pointer rounded-2xl border border-[#E2E6E1] bg-white p-3.5 transition hover:border-[#C2CCC5] hover:shadow-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${cat.softBg} ${cat.text} ${cat.border}`}
                        >
                          {cat.label}
                        </span>
                        <h3 className="mt-1 truncate font-display text-sm font-bold text-[#14201C]">
                          {place.name}
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemove(place.uid);
                        }}
                        aria-label="Remove saved place"
                        className="rounded-lg p-1.5 text-[#8E9B95] hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#54645E]">
                      <span className="inline-flex items-center gap-1 font-semibold text-[#14201C]">
                        <MapPin className="h-3 w-3" /> {formatDistance(place.distanceM)}
                      </span>
                      {(place.rating !== null || place.localRatingAvg !== null) && (
                        <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
                          <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                          {(place.rating ?? place.localRatingAvg).toFixed(1)}
                        </span>
                      )}
                      {phoneLink && (
                        <a
                          href={phoneLink}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 font-semibold text-[#086770] hover:underline"
                        >
                          <Phone className="h-3 w-3" /> {place.phone}
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
