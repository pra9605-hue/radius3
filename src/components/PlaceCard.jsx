import {
  BedDouble,
  Bookmark,
  Check,
  Clock,
  Copy,
  Droplets,
  ExternalLink,
  Footprints,
  MapPin,
  Navigation,
  Phone,
  Star,
  Utensils,
} from 'lucide-react';
import { useState } from 'react';
import {
  CATEGORY_META,
  PERSONA_META,
  buildDirectionsUrl,
  crawlStatusLabel,
  formatDistance,
  safeHref,
  telHref,
} from '../utils/format';

const CAT_ICON = {
  food: Utensils,
  stay: BedDouble,
  water: Droplets,
};

export default function PlaceCard({
  place,
  origin,
  isSelected,
  isBookmarked,
  onSelect,
  onLocate,
  onToggleBookmark,
}) {
  const [copiedPhone, setCopiedPhone] = useState(false);
  const cat = CATEGORY_META[place.category] || CATEGORY_META.food;
  const Icon = CAT_ICON[place.category] || Utensils;
  const status = crawlStatusLabel(place.crawlStatus);
  const safeWeb = safeHref(place.website);
  const phoneLink = telHref(place.phone);

  const handleCopyPhone = (e) => {
    e.stopPropagation();
    if (!place.phone) return;
    navigator.clipboard?.writeText(place.phone).catch(() => {});
    setCopiedPhone(true);
    setTimeout(() => setCopiedPhone(false), 1500);
  };

  return (
    <article
      onClick={() => onSelect(place)}
      className={`group flex cursor-pointer flex-col rounded-2xl border bg-white p-4 transition ${
        isSelected
          ? 'border-[#14201C] shadow-md ring-1 ring-[#14201C]/15'
          : 'border-[#E2E6E1] shadow-xs hover:border-[#C2CCC5] hover:shadow-sm'
      }`}
    >
      {/* Header row */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${cat.softBg} ${cat.text} ${cat.border}`}
            >
              <Icon className="h-3 w-3" />
              {cat.label}
            </span>
            <span className="truncate text-[11px] font-medium text-[#6B7A74]">
              {place.subtypeLabel}
            </span>
            {place.attributes?.fee === false && place.category === 'water' && (
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                Free
              </span>
            )}
          </div>

          <h3 className="mt-1.5 line-clamp-1 font-display text-base font-bold text-[#14201C] group-hover:text-[#086770]">
            {place.name}
          </h3>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleBookmark(place);
          }}
          aria-label={isBookmarked ? 'Remove from shortlist' : 'Save to shortlist'}
          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition ${
            isBookmarked
              ? 'border-[#F3D1C1] bg-[#FDF1EB] text-[#D95D24]'
              : 'border-[#E6EBE6] bg-[#F8FAF7] text-[#7F8E87] hover:border-[#C5CEC7] hover:text-[#14201C]'
          }`}
        >
          <Bookmark className="h-4 w-4" fill={isBookmarked ? 'currentColor' : 'none'} />
        </button>
      </div>

      {/* Distance & Rating row */}
      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
        <span className="inline-flex items-center gap-1 font-bold text-[#14201C]">
          <MapPin className="h-3.5 w-3.5 text-[#54645E]" />
          {formatDistance(place.distanceM)}
          <span className="font-normal text-[#7F8E87]">{place.direction}</span>
        </span>
        <span className="inline-flex items-center gap-1 text-[#6B7A74]">
          <Footprints className="h-3.5 w-3.5" />
          ~{place.walkMin} min walk
        </span>

        {place.rating !== null ? (
          <span
            className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-1.5 py-0.5 font-bold text-amber-800 ring-1 ring-amber-200/80"
            title={`Source: ${place.ratingSource || 'public web'}`}
          >
            <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
            {place.rating.toFixed(1)}
            {place.reviewCount ? (
              <span className="font-normal text-amber-700/80">({place.reviewCount})</span>
            ) : null}
          </span>
        ) : place.localRatingAvg !== null ? (
          <span
            className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 font-bold text-emerald-800 ring-1 ring-emerald-200"
            title="Local community rating added on this site"
          >
            <Star className="h-3 w-3 fill-emerald-500 text-emerald-500" />
            {place.localRatingAvg.toFixed(1)}
            <span className="font-normal">local ({place.localReviewCount})</span>
          </span>
        ) : (
          <span className="text-[11px] text-[#8E9B95]" title="No public star rating published on crawled source">
            No public rating
          </span>
        )}
      </div>

      {/* Location / Address */}
      <p className="mt-2 line-clamp-1 text-xs text-[#54645E]">
        {place.address && place.address !== 'Coordinates only'
          ? place.address
          : `Lat ${place.lat.toFixed(4)}, Lon ${place.lon.toFixed(4)}`}
      </p>

      {/* Contact + Hours */}
      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        {place.phone ? (
          <div className="inline-flex items-center gap-1">
            {phoneLink ? (
              <a
                href={phoneLink}
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 font-semibold text-[#086770] hover:underline"
              >
                <Phone className="h-3.5 w-3.5" />
                {place.phone}
              </a>
            ) : (
              <span className="inline-flex items-center gap-1 font-semibold text-[#14201C]">
                <Phone className="h-3.5 w-3.5" />
                {place.phone}
              </span>
            )}
            <button
              type="button"
              onClick={handleCopyPhone}
              className="rounded p-0.5 text-[#7F8E87] hover:bg-[#F0F2EE] hover:text-[#14201C]"
              aria-label="Copy phone number"
              title="Copy number"
            >
              {copiedPhone ? (
                <Check className="h-3 w-3 text-emerald-600" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
            </button>
          </div>
        ) : (
          <span className="inline-flex items-center gap-1 text-[#8E9B95]">
            <Phone className="h-3 w-3" /> Phone unlisted
          </span>
        )}

        {place.openingHours && (
          <span className="inline-flex max-w-[200px] items-center gap-1 truncate text-[#54645E]" title={place.openingHours}>
            <Clock className="h-3 w-3 shrink-0" />
            <span className="truncate">{place.openingHours}</span>
          </span>
        )}
      </div>

      {/* Products / Offerings */}
      {place.products && place.products.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {place.products.slice(0, 4).map((prod) => (
            <span
              key={prod}
              className="rounded-lg bg-[#F4F6F3] px-2 py-0.5 text-[11px] font-medium text-[#31423C]"
            >
              {prod}
            </span>
          ))}
          {place.products.length > 4 && (
            <span className="rounded-lg bg-[#F4F6F3] px-2 py-0.5 text-[11px] font-medium text-[#7F8E87]">
              +{place.products.length - 4}
            </span>
          )}
        </div>
      )}

      {/* Footer: Audience tags + Source + quick actions */}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-[#F0F2EE] pt-3 text-[11px]">
        <div className="flex flex-wrap items-center gap-1">
          {(place.personas || []).map((pk) => (
            <span
              key={pk}
              className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${
                PERSONA_META[pk]?.badge || 'bg-slate-100 text-slate-600 border-slate-200'
              }`}
            >
              {PERSONA_META[pk]?.label || pk}
            </span>
          ))}
          <span className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${status.tone}`}>
            {status.text}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {onLocate && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onLocate(place);
              }}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-[#54645E] transition hover:bg-[#F2F4F0] hover:text-[#14201C]"
              title="Highlight on map"
            >
              <MapPin className="h-3 w-3" /> Map
            </button>
          )}
          <a
            href={buildDirectionsUrl(place, origin)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-[#2148A3] transition hover:bg-[#EDF2FC]"
          >
            <Navigation className="h-3 w-3" /> Go
          </a>
          {safeWeb && (
            <a
              href={safeWeb}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center justify-center rounded-lg p-1 text-[#54645E] transition hover:bg-[#F2F4F0] hover:text-[#14201C]"
              aria-label="Open website"
              title="Open official website"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      </div>
    </article>
  );
}
