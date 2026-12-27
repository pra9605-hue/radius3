import {
  BedDouble,
  Bookmark,
  Check,
  Clock,
  Copy,
  Droplets,
  ExternalLink,
  Footprints,
  Globe,
  Mail,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  ShieldCheck,
  Star,
  Utensils,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  CATEGORY_META,
  PERSONA_META,
  buildDirectionsUrl,
  buildOsmUrl,
  crawlStatusLabel,
  formatDistance,
  formatRelativeTime,
  mailHref,
  safeHref,
  telHref,
} from '../utils/format';

const CAT_ICON = { food: Utensils, stay: BedDouble, water: Droplets };

const ATTR_LABELS = [
  ['wifi', 'Wi-Fi'],
  ['vegetarian', 'Vegetarian'],
  ['vegan', 'Vegan'],
  ['takeaway', 'Takeaway'],
  ['delivery', 'Delivery'],
  ['airConditioning', 'AC'],
  ['outdoorSeating', 'Outdoor Seating'],
  ['acceptsCards', 'Card Payment'],
  ['acceptsUpi', 'UPI / QR'],
  ['parking', 'Parking'],
  ['wheelchair', 'Wheelchair Access'],
  ['bottleRefill', 'Bottle Refill'],
  ['coldWater', 'Drinking Water'],
];

export default function PlaceDrawer({
  place,
  origin,
  isBookmarked,
  onClose,
  onToggleBookmark,
  onSubmitReview,
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const [copied, setCopied] = useState('');
  const [rating, setRating] = useState(5);
  const [author, setAuthor] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [reviewMsg, setReviewMsg] = useState('');

  useEffect(() => {
    setImgFailed(false);
    setReviewMsg('');
    setNote('');
    setRating(5);
  }, [place?.uid]);

  useEffect(() => {
    if (!place) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [place, onClose]);

  if (!place) return null;

  const cat = CATEGORY_META[place.category] || CATEGORY_META.food;
  const Icon = CAT_ICON[place.category] || Utensils;
  const status = crawlStatusLabel(place.crawlStatus);
  const safeWeb = safeHref(place.website);
  const safeWa = safeHref(place.whatsapp);
  const safeImg = safeHref(place.imageUrl);
  const phoneLink = telHref(place.phone);
  const emailLink = mailHref(place.email);

  const copyText = (key, text) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(key);
    setTimeout(() => setCopied(''), 1500);
  };

  const handleReviewSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setReviewMsg('');
    try {
      await onSubmitReview(place.uid, { rating, author: author.trim() || 'Visitor', note: note.trim() });
      setNote('');
      setReviewMsg('Saved your local rating & note.');
    } catch (err) {
      setReviewMsg(err.message || 'Could not save review.');
    } finally {
      setSubmitting(false);
    }
  };

  const activeAttrs = ATTR_LABELS.filter(([key]) => place.attributes?.[key] === true);
  if (place.attributes?.fee === false) activeAttrs.unshift(['_free', 'Free Access']);
  if (place.attributes?.fee === true) activeAttrs.unshift(['_paid', 'Paid Access']);
  if (place.attributes?.capacity) {
    activeAttrs.push(['_cap', `Capacity: ${place.attributes.capacity}`]);
  }
  if (place.attributes?.stars) {
    activeAttrs.push(['_stars', `${place.attributes.stars}-Star Class`]);
  }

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
        aria-label={place.name}
        className="thin-scroll relative flex h-full w-full max-w-lg flex-col overflow-y-auto bg-white shadow-2xl"
      >
        {/* Top bar */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-[#E2E6E1] bg-white/95 px-5 py-3.5 backdrop-blur-sm">
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase ${cat.softBg} ${cat.text} ${cat.border}`}
            >
              <Icon className="h-3.5 w-3.5" />
              {cat.label}
            </span>
            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${status.tone}`}>
              {status.text}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onToggleBookmark(place)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                isBookmarked
                  ? 'border-[#F3D1C1] bg-[#FDF1EB] text-[#B94916]'
                  : 'border-[#E2E6E1] bg-white text-[#14201C] hover:bg-[#F6F7F4]'
              }`}
            >
              <Bookmark className="h-3.5 w-3.5" fill={isBookmarked ? 'currentColor' : 'none'} />
              {isBookmarked ? 'Saved' : 'Save'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close details"
              className="rounded-xl border border-[#E2E6E1] p-1.5 text-[#54645E] transition hover:bg-[#F6F7F4] hover:text-[#14201C]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="space-y-6 p-5">
          {safeImg && !imgFailed && (
            <div className="overflow-hidden rounded-2xl border border-[#E2E6E1] bg-[#F2F4F0]">
              <img
                src={safeImg}
                alt={place.name}
                onError={() => setImgFailed(true)}
                className="h-44 w-full object-cover"
                loading="lazy"
                referrerPolicy="no-referrer"
              />
            </div>
          )}

          {/* Title & metrics */}
          <div>
            <p className="text-xs font-semibold text-[#6B7A74]">{place.subtypeLabel}</p>
            <h2 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-[#14201C]">
              {place.name}
            </h2>
            {place.description && (
              <p className="mt-2 text-sm leading-relaxed text-[#4C5C56]">{place.description}</p>
            )}

            <div className="mt-4 grid grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-[#E6EBE6] bg-[#F8FAF7] p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#7F8E87]">
                  Distance
                </p>
                <p className="mt-0.5 font-display text-base font-extrabold text-[#14201C]">
                  {formatDistance(place.distanceM)}
                </p>
                <p className="inline-flex items-center gap-1 text-[11px] text-[#54645E]">
                  <Footprints className="h-3 w-3" /> {place.direction} · ~{place.walkMin}m
                </p>
              </div>

              <div className="rounded-xl border border-[#E6EBE6] bg-[#F8FAF7] p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#7F8E87]">
                  Public Rating
                </p>
                {place.rating !== null ? (
                  <>
                    <p className="mt-0.5 inline-flex items-center gap-1 font-display text-base font-extrabold text-amber-800">
                      <Star className="h-4 w-4 fill-amber-500 text-amber-500" />
                      {place.rating.toFixed(1)}
                    </p>
                    <p className="truncate text-[10px] text-[#6B7A74]">
                      {place.reviewCount ? `${place.reviewCount} reviews · ` : ''}
                      {place.ratingSource}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="mt-0.5 text-sm font-bold text-[#7F8E87]">Not listed</p>
                    <p className="text-[10px] text-[#8E9B95]">
                      {place.localRatingAvg ? `Local: ${place.localRatingAvg}★` : 'Rate below'}
                    </p>
                  </>
                )}
              </div>

              <div className="rounded-xl border border-[#E6EBE6] bg-[#F8FAF7] p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#7F8E87]">
                  Info Score
                </p>
                <p className="mt-0.5 font-display text-base font-extrabold text-[#086770]">
                  {place.completenessScore || 0}%
                </p>
                <p className="text-[10px] text-[#6B7A74]">
                  {place.priceRange ? `Price: ${place.priceRange}` : 'Field coverage'}
                </p>
              </div>
            </div>
          </div>

          {/* Primary Action Links */}
          <div className="flex flex-wrap gap-2">
            <a
              href={buildDirectionsUrl(place, origin)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#14201C] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#243832]"
            >
              <Navigation className="h-4 w-4" /> Directions
            </a>
            {phoneLink && (
              <a
                href={phoneLink}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0B828C] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#096E77]"
              >
                <Phone className="h-4 w-4" /> Call Now
              </a>
            )}
            {safeWeb && (
              <a
                href={safeWeb}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#D6DDD6] bg-white px-3.5 py-2.5 text-xs font-bold text-[#14201C] transition hover:bg-[#F6F7F4]"
              >
                <ExternalLink className="h-4 w-4" /> Website
              </a>
            )}
            {safeWa && (
              <a
                href={safeWa}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100"
              >
                <MessageCircle className="h-4 w-4" /> WhatsApp
              </a>
            )}
          </div>

          {/* Contact & Location details */}
          <section className="space-y-2.5 rounded-2xl border border-[#E6EBE6] bg-[#FAFBF9] p-4">
            <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[#54645E]">
              Contact &amp; Location
            </h3>

            <div className="flex items-start justify-between gap-2 text-sm">
              <div className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#54645E]" />
                <div>
                  <p className="font-medium text-[#14201C]">
                    {place.address !== 'Coordinates only'
                      ? place.address
                      : 'Street address not listed on map'}
                  </p>
                  <p className="text-xs text-[#7F8E87]">
                    {place.lat.toFixed(6)}, {place.lon.toFixed(6)} ·{' '}
                    <a
                      href={buildOsmUrl(place)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#086770] hover:underline"
                    >
                      OpenStreetMap
                    </a>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  copyText(
                    'addr',
                    place.address !== 'Coordinates only' ? place.address : `${place.lat}, ${place.lon}`
                  )
                }
                className="rounded-lg p-1.5 text-[#7F8E87] hover:bg-white hover:text-[#14201C]"
                title="Copy address"
              >
                {copied === 'addr' ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 text-sm">
              <div className="flex items-center gap-2.5">
                <Phone className="h-4 w-4 shrink-0 text-[#54645E]" />
                <span className={place.phone ? 'font-semibold text-[#14201C]' : 'text-[#8E9B95]'}>
                  {place.phone || 'Contact number not published'}
                </span>
              </div>
              {place.phone && (
                <button
                  type="button"
                  onClick={() => copyText('phone', place.phone)}
                  className="rounded-lg p-1.5 text-[#7F8E87] hover:bg-white hover:text-[#14201C]"
                  title="Copy phone"
                >
                  {copied === 'phone' ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                </button>
              )}
            </div>

            {place.email && (
              <div className="flex items-center justify-between gap-2 text-sm">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Mail className="h-4 w-4 shrink-0 text-[#54645E]" />
                  {emailLink ? (
                    <a href={emailLink} className="truncate font-medium text-[#086770] hover:underline">
                      {place.email}
                    </a>
                  ) : (
                    <span className="truncate text-[#14201C]">{place.email}</span>
                  )}
                </div>
              </div>
            )}

            {safeWeb && (
              <div className="flex items-center gap-2.5 text-sm min-w-0">
                <Globe className="h-4 w-4 shrink-0 text-[#54645E]" />
                <a
                  href={safeWeb}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="truncate font-medium text-[#2148A3] hover:underline"
                >
                  {place.website}
                </a>
              </div>
            )}

            {place.openingHours && (
              <div className="flex items-start gap-2.5 text-sm">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#54645E]" />
                <span className="text-[#14201C]">{place.openingHours}</span>
              </div>
            )}
          </section>

          {/* Products & Offerings */}
          {place.products && place.products.length > 0 && (
            <section>
              <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[#54645E]">
                Products, Menu &amp; Offerings
              </h3>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {place.products.map((prod) => (
                  <span
                    key={prod}
                    className="rounded-xl border border-[#E2E6E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#14201C]"
                  >
                    {prod}
                  </span>
                ))}
              </div>
            </section>
          )}

          {/* Audience suitability reasons */}
          <section>
            <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[#54645E]">
              Recommended For
            </h3>
            <div className="mt-2.5 space-y-2">
              {(place.personas || []).map((pk) => {
                const reasons = place.personaReasons?.[pk] || [];
                return (
                  <div
                    key={pk}
                    className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E6EBE6] bg-white px-3 py-2 text-xs"
                  >
                    <span
                      className={`rounded-md border px-2 py-0.5 font-bold ${
                        PERSONA_META[pk]?.badge || ''
                      }`}
                    >
                      {PERSONA_META[pk]?.label || pk}
                    </span>
                    <span className="text-[#54645E]">
                      {reasons.length > 0 ? reasons.join(' · ') : 'Fits within 3 km radius'}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Attributes */}
          {activeAttrs.length > 0 && (
            <section>
              <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[#54645E]">
                Amenities &amp; Features
              </h3>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {activeAttrs.map(([k, label]) => (
                  <span
                    key={k}
                    className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800"
                  >
                    {label}
                  </span>
                ))}
              </div>
            </section>
          )}

          {/* Crawl Provenance */}
          <section className="rounded-2xl border border-[#E6EBE6] bg-[#F8FAF7] p-4 text-xs text-[#54645E]">
            <div className="flex items-center gap-1.5 font-bold text-[#14201C]">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Data Provenance
            </div>
            <p className="mt-1.5">
              Sources: <strong className="text-[#14201C]">{(place.sources || []).join(', ')}</strong>
            </p>
            {place.crawlNote && <p className="mt-1">{place.crawlNote}</p>}
            {place.crawledAt && (
              <p className="mt-1 text-[11px] text-[#7F8E87]">
                Collected {formatRelativeTime(place.crawledAt)} ({new Date(place.crawledAt).toLocaleString()})
              </p>
            )}
          </section>

          {/* Local Community Reviews & Add Rating */}
          <section className="border-t border-[#E6EBE6] pt-5">
            <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[#54645E]">
              Local Community Ratings ({place.localReviewCount || 0})
            </h3>
            <p className="mt-1 text-[11px] text-[#7F8E87]">
              Stored locally in your browser&apos;s SQLite database, separate from external web ratings.
            </p>

            <form onSubmit={handleReviewSubmit} className="mt-3 space-y-2.5 rounded-2xl border border-[#E2E6E1] bg-[#FAFBF9] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#14201C]">Your rating</span>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((starVal) => (
                    <button
                      key={starVal}
                      type="button"
                      onClick={() => setRating(starVal)}
                      aria-label={`Rate ${starVal} stars`}
                      className="p-0.5 transition hover:scale-110"
                    >
                      <Star
                        className={`h-5 w-5 ${
                          starVal <= rating ? 'fill-amber-400 text-amber-500' : 'text-[#CBD3CC]'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>
              <input
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="Your name (optional)"
                maxLength={60}
                className="w-full rounded-xl border border-[#E2E6E1] bg-white px-3 py-2 text-xs text-[#14201C] focus:border-[#14201C] focus:outline-none"
              />
              <textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Add a quick note (e.g. Clean drinking water, affordable thali, quiet Wi-Fi)..."
                maxLength={600}
                className="w-full rounded-xl border border-[#E2E6E1] bg-white px-3 py-2 text-xs text-[#14201C] focus:border-[#14201C] focus:outline-none"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-emerald-700">{reviewMsg}</span>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-[#14201C] px-4 py-1.5 text-xs font-bold text-white transition hover:bg-[#243832] disabled:opacity-50"
                >
                  {submitting ? 'Saving...' : 'Save Note'}
                </button>
              </div>
            </form>

            {place.localReviews && place.localReviews.length > 0 && (
              <div className="mt-3 space-y-2">
                {place.localReviews.map((rev) => (
                  <div key={rev.id} className="rounded-xl border border-[#E6EBE6] bg-white p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#14201C]">{rev.author}</span>
                      <span className="inline-flex items-center gap-0.5 font-bold text-amber-700">
                        <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                        {rev.rating}.0
                      </span>
                    </div>
                    {rev.note && <p className="mt-1 text-[#4C5C56]">{rev.note}</p>}
                    <p className="mt-1 text-[10px] text-[#8E9B95]">{formatRelativeTime(rev.createdAt)}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </aside>
    </div>
  );
}
