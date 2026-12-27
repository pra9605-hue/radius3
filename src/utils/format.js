export const CATEGORY_META = {
  food: {
    label: 'Food',
    plural: 'Food & Dining',
    color: '#D95D24',
    softBg: 'bg-[#FDF1EB]',
    text: 'text-[#B94916]',
    border: 'border-[#F3D1C1]',
    dot: 'bg-[#D95D24]',
    activeBg: 'bg-[#D95D24] text-white border-[#D95D24]',
  },
  stay: {
    label: 'Stay',
    plural: 'Stay & Lodging',
    color: '#2B59C3',
    softBg: 'bg-[#EDF2FC]',
    text: 'text-[#2148A3]',
    border: 'border-[#C9D8F6]',
    dot: 'bg-[#2B59C3]',
    activeBg: 'bg-[#2B59C3] text-white border-[#2B59C3]',
  },
  water: {
    label: 'Water',
    plural: 'Drinking Water',
    color: '#0B828C',
    softBg: 'bg-[#EAF6F7]',
    text: 'text-[#086770]',
    border: 'border-[#BDE2E5]',
    dot: 'bg-[#0B828C]',
    activeBg: 'bg-[#0B828C] text-white border-[#0B828C]',
  },
};

export const PERSONA_META = {
  student: {
    label: 'Student',
    short: 'Students',
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  office: {
    label: 'Office Worker',
    short: 'Office Workers',
    badge: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  traveller: {
    label: 'Traveller',
    short: 'Travellers',
    badge: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
};

export function formatDistance(meters) {
  if (typeof meters !== 'number' || Number.isNaN(meters)) return '—';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

export function safeHref(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return null;
}

export function telHref(phone) {
  if (!phone) return null;
  const clean = String(phone).replace(/[^\d+]/g, '');
  if (clean.replace(/\D/g, '').length < 7) return null;
  return `tel:${clean}`;
}

export function mailHref(email) {
  if (!email) return null;
  if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email.trim())) return null;
  return `mailto:${email.trim()}`;
}

export function buildDirectionsUrl(place, origin) {
  const dest = `${place.lat},${place.lon}`;
  if (origin && typeof origin.lat === 'number' && typeof origin.lon === 'number') {
    return `https://www.google.com/maps/dir/?api=1&origin=${origin.lat},${origin.lon}&destination=${dest}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${dest}`;
}

export function buildOsmUrl(place) {
  return `https://www.openstreetmap.org/?mlat=${place.lat}&mlon=${place.lon}#map=17/${place.lat}/${place.lon}`;
}

export function crawlStatusLabel(status) {
  switch (status) {
    case 'enriched':
      return { text: 'Web Enriched', tone: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    case 'api_enriched':
      return { text: 'Places API', tone: 'bg-indigo-50 text-indigo-700 border-indigo-200' };
    case 'crawled_no_extra':
      return { text: 'Site Checked', tone: 'bg-slate-100 text-slate-600 border-slate-200' };
    case 'robots_disallowed':
      return { text: 'robots.txt Skip', tone: 'bg-amber-50 text-amber-700 border-amber-200' };
    case 'blocked_or_challenge':
      return { text: 'Protected Site', tone: 'bg-amber-50 text-amber-700 border-amber-200' };
    case 'skipped_cap':
      return { text: 'Map Verified', tone: 'bg-slate-100 text-slate-600 border-slate-200' };
    case 'error':
      return { text: 'Site Unreachable', tone: 'bg-rose-50 text-rose-700 border-rose-200' };
    default:
      return { text: 'OSM Map Data', tone: 'bg-slate-100 text-slate-600 border-slate-200' };
  }
}

export function formatRelativeTime(iso) {
  if (!iso) return '';
  const diffSec = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

function csvCell(val) {
  if (val === null || val === undefined) return '""';
  let str = Array.isArray(val) ? val.join(' | ') : String(val);
  str = str.replace(/\r?\n/g, ' ').trim();
  if (/^[=+\-@\t\r]/.test(str)) str = `'${str}`;
  return `"${str.replace(/"/g, '""')}"`;
}

export function downloadPlacesCsv(places, filename = 'radius3-places.csv') {
  const headers = [
    'Category',
    'Subtype',
    'Name',
    'Distance (m)',
    'Direction',
    'Public Rating',
    'Rating Source',
    'Local Rating',
    'Contact',
    'Email',
    'Address',
    'Products / Offerings',
    'Opening Hours',
    'Suitable For',
    'Website',
    'Crawl Status',
  ];
  const rows = [
    headers.map(csvCell).join(','),
    ...places.map((p) =>
      [
        p.category,
        p.subtypeLabel,
        p.name,
        p.distanceM,
        p.direction,
        p.rating ?? '',
        p.ratingSource ?? '',
        p.localRatingAvg ?? '',
        p.phone ?? '',
        p.email ?? '',
        p.address ?? '',
        (p.products || []).join('; '),
        p.openingHours ?? '',
        (p.personas || []).join(', '),
        p.website ?? '',
        p.crawlStatus ?? '',
      ]
        .map(csvCell)
        .join(',')
    ),
  ];
  const blob = new Blob([`\uFEFF${rows.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, filename);
}

export function downloadJson(data, filename = 'radius3-places.json') {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8;' });
  triggerDownload(blob, filename);
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
