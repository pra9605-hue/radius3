import { parseCoordinateInput } from '../../shared/classifier.js';
import { OVERPASS_ENDPOINTS, buildOverpassQuery, normalizeOverpassElements } from '../../shared/osm.js';

const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org';
const STORAGE_KEYS = {
  history: 'radius3_history_v1',
  bookmarks: 'radius3_bookmarks_v1',
  reviews: 'radius3_reviews_v1',
};

export const IS_STATIC_HOST =
  import.meta.env.VITE_STATIC_MODE === 'true' ||
  (typeof window !== 'undefined' && /\.github\.io$/i.test(window.location.hostname));

function readJson(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function getStaticConfig() {
  const history = readJson(STORAGE_KEYS.history, []);
  const bookmarks = readJson(STORAGE_KEYS.bookmarks, []);
  const reviewsMap = readJson(STORAGE_KEYS.reviews, {});
  const totalReviews = Object.values(reviewsMap).reduce((sum, arr) => sum + (arr?.length || 0), 0);
  const totalPlaces = history.reduce((sum, item) => sum + (item.search?.totalCount || 0), 0);

  return {
    staticMode: true,
    radiusMeters: 3000,
    maxCrawlSites: 0,
    cacheTtlMinutes: 60,
    providers: {
      nominatim: { active: true, label: 'OpenStreetMap Nominatim Geocoder (Browser Live)' },
      overpass: { active: true, label: 'OpenStreetMap Overpass 3 km API (3 mirrors)' },
      webCrawler: {
        active: false,
        label: 'Website HTML / JSON-LD Crawler (requires Node backend; blocked by CORS on static Pages)',
      },
      googlePlaces: {
        active: false,
        label: 'Google Places API (requires Node backend with server-side API key)',
      },
    },
    stats: {
      searches: history.length,
      places: totalPlaces,
      reviews: totalReviews,
      bookmarks: bookmarks.length,
    },
  };
}

export function mergeStaticReviews(places) {
  const reviewsMap = readJson(STORAGE_KEYS.reviews, {});
  return (places || []).map((place) => {
    const reviews = reviewsMap[place.uid] || [];
    if (reviews.length === 0) {
      return { ...place, localRatingAvg: null, localReviewCount: 0, localReviews: [] };
    }
    const avg = Number((reviews.reduce((a, r) => a + r.rating, 0) / reviews.length).toFixed(1));
    return {
      ...place,
      localRatingAvg: avg,
      localReviewCount: reviews.length,
      localReviews: reviews,
    };
  });
}

export function listStaticHistory() {
  const history = readJson(STORAGE_KEYS.history, []);
  return history.map((entry) => entry.search);
}

export function getStaticSearchById(searchId) {
  const history = readJson(STORAGE_KEYS.history, []);
  const found = history.find((entry) => String(entry.search.id) === String(searchId));
  if (!found) return null;
  return {
    search: found.search,
    places: mergeStaticReviews(found.places || []),
  };
}

export function deleteStaticSearch(searchId) {
  const history = readJson(STORAGE_KEYS.history, []);
  const next = history.filter((entry) => String(entry.search.id) !== String(searchId));
  writeJson(STORAGE_KEYS.history, next);
  return true;
}

export function listStaticBookmarks() {
  return mergeStaticReviews(readJson(STORAGE_KEYS.bookmarks, []));
}

export function saveStaticBookmark(place) {
  const bookmarks = readJson(STORAGE_KEYS.bookmarks, []);
  const filtered = bookmarks.filter((b) => b.uid !== place.uid);
  writeJson(STORAGE_KEYS.bookmarks, [{ ...place, bookmarkedAt: new Date().toISOString() }, ...filtered]);
}

export function removeStaticBookmark(uid) {
  const bookmarks = readJson(STORAGE_KEYS.bookmarks, []);
  writeJson(STORAGE_KEYS.bookmarks, bookmarks.filter((b) => b.uid !== uid));
}

export function addStaticReview(placeUid, { rating, author = 'Visitor', note = '' }) {
  const r = Math.min(5, Math.max(1, Math.round(Number(rating))));
  const cleanAuthor = String(author || 'Visitor').trim().slice(0, 60) || 'Visitor';
  const cleanNote = String(note || '').trim().slice(0, 600);
  const reviewsMap = readJson(STORAGE_KEYS.reviews, {});
  const list = reviewsMap[placeUid] || [];
  const nextRev = {
    id: Date.now(),
    rating: r,
    author: cleanAuthor,
    note: cleanNote,
    createdAt: new Date().toISOString(),
  };
  const updated = [nextRev, ...list];
  reviewsMap[placeUid] = updated;
  writeJson(STORAGE_KEYS.reviews, reviewsMap);

  const avg = Number((updated.reduce((a, item) => a + item.rating, 0) / updated.length).toFixed(1));
  return {
    review: nextRev,
    summary: {
      localRatingAvg: avg,
      localReviewCount: updated.length,
      localReviews: updated,
    },
  };
}

export async function reverseGeocodeBrowser(lat, lon) {
  const url = `${NOMINATIM_BASE}/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&format=jsonv2&addressdetails=1`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Reverse geocoding failed (${res.status})`);
  const data = await res.json();
  const addr = data.address || {};
  const shortParts = [
    addr.neighbourhood || addr.suburb || addr.road || data.name,
    addr.city || addr.town || addr.village || addr.state,
  ].filter(Boolean);
  const shortName = [...new Set(shortParts)].join(', ') || `${Number(lat).toFixed(4)}, ${Number(lon).toFixed(4)}`;
  return {
    lat: Number(lat),
    lon: Number(lon),
    displayName: data.display_name || shortName,
    shortName,
  };
}

async function geocodeBrowser(query) {
  const coords = parseCoordinateInput(query);
  if (coords) {
    try {
      const rev = await reverseGeocodeBrowser(coords.lat, coords.lon);
      return rev;
    } catch {
      return {
        lat: coords.lat,
        lon: coords.lon,
        displayName: `${coords.lat.toFixed(5)}, ${coords.lon.toFixed(5)}`,
        shortName: `${coords.lat.toFixed(4)}, ${coords.lon.toFixed(4)}`,
      };
    }
  }

  const url = `${NOMINATIM_BASE}/search?q=${encodeURIComponent(query)}&format=jsonv2&limit=3&addressdetails=1`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) {
    throw new Error(`Geocoding service responded with status ${res.status}. Please retry.`);
  }
  const data = await res.json();
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error(`Could not locate "${query}". Try adding a city, state, or postal code.`);
  }
  const best = data[0];
  const addr = best.address || {};
  const shortParts = [
    best.name || addr.suburb || addr.neighbourhood || addr.road,
    addr.city || addr.town || addr.village || addr.state_district || addr.state,
  ].filter(Boolean);
  const shortName = [...new Set(shortParts)].join(', ') || query;

  return {
    lat: Number(best.lat),
    lon: Number(best.lon),
    displayName: best.display_name || shortName,
    shortName,
  };
}

export async function runStaticCrawl(query, { radiusM = 3000, forceRefresh = false } = {}, onProgress = () => {}) {
  const startedAt = Date.now();
  const emit = (stage, message, extra = {}) =>
    onProgress({ stage, message, elapsedMs: Date.now() - startedAt, ...extra });

  const normQuery = query.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!forceRefresh) {
    const history = readJson(STORAGE_KEYS.history, []);
    const cached = history.find(
      (h) =>
        h.search.query.trim().toLowerCase().replace(/\s+/g, ' ') === normQuery &&
        Date.now() - new Date(h.search.createdAt).getTime() < 60 * 60 * 1000
    );
    if (cached) {
      emit('complete', `Loaded cached 3 km results for "${cached.search.shortName}" (${cached.places.length} places).`, {
        percent: 100,
      });
      return {
        search: cached.search,
        places: mergeStaticReviews(cached.places),
        cached: true,
      };
    }
  }

  emit('geocoding', `Resolving location coordinates for "${query}"...`, { percent: 15 });
  const location = await geocodeBrowser(query);
  emit('geocoding', `Locked onto ${location.shortName} (${location.lat.toFixed(4)}, ${location.lon.toFixed(4)}).`, {
    percent: 32,
  });

  const ql = buildOverpassQuery(location.lat, location.lon, radiusM);
  const body = `data=${encodeURIComponent(ql)}`;
  let rawData = null;
  let usedEndpoint = null;
  const errors = [];

  for (let i = 0; i < OVERPASS_ENDPOINTS.length; i++) {
    const endpoint = OVERPASS_ENDPOINTS[i];
    const host = new URL(endpoint).hostname;
    emit('discovering', `Querying OpenStreetMap Overpass (${host}) for ${radiusM / 1000} km radius...`, {
      percent: 45 + i * 10,
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 28000);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          Accept: 'application/json',
        },
        body,
      });
      if (!res.ok) {
        errors.push(`${host} HTTP ${res.status}`);
        emit('discovering', `${host} returned HTTP ${res.status}; trying backup mirror...`, {
          percent: 55,
          level: 'warn',
        });
        continue;
      }
      const json = await res.json();
      if (json && Array.isArray(json.elements)) {
        rawData = json;
        usedEndpoint = host;
        break;
      }
    } catch (err) {
      errors.push(`${host}: ${err.name === 'AbortError' ? 'timed out' : err.message}`);
      if (i < OVERPASS_ENDPOINTS.length - 1) {
        emit('discovering', `${host} unavailable; switching to backup mirror...`, {
          percent: 55,
          level: 'warn',
        });
      }
    } finally {
      clearTimeout(timer);
    }
  }

  if (!rawData) {
    throw new Error(
      `OpenStreetMap Overpass mirrors are busy or unreachable (${errors.join('; ')}). Please retry shortly.`
    );
  }

  const { places, rawCount } = normalizeOverpassElements(rawData.elements, location.lat, location.lon, radiusM, {
    isStaticMode: true,
  });
  const foodCount = places.filter((p) => p.category === 'food').length;
  const stayCount = places.filter((p) => p.category === 'stay').length;
  const waterCount = places.filter((p) => p.category === 'water').length;

  emit(
    'processing',
    `Discovered ${places.length} unique places within ${(radiusM / 1000).toFixed(1)} km — ${foodCount} Food, ${stayCount} Stay, ${waterCount} Water (from ${rawCount} raw map elements).`,
    { percent: 82 }
  );

  emit(
    'crawling',
    'Static GitHub Pages mode: third-party website HTML crawling is skipped due to browser CORS (full crawler works locally with npm start).',
    { percent: 94, level: 'warn' }
  );

  const elapsedMs = Date.now() - startedAt;
  const search = {
    id: Date.now(),
    query,
    displayName: location.displayName,
    shortName: location.shortName,
    lat: location.lat,
    lon: location.lon,
    radiusM,
    totalCount: places.length,
    foodCount,
    stayCount,
    waterCount,
    crawlStats: {
      overpassEndpoint: usedEndpoint,
      rawElements: rawCount,
      dedupedCount: places.length,
      staticMode: true,
      crawl: { completed: 0, enriched: 0, blocked: 0, robotsDisallowed: 0 },
      elapsedMs,
    },
    createdAt: new Date().toISOString(),
  };

  // Persist up to 8 most recent searches in localStorage safely (trimming oldest if quota hit)
  const history = readJson(STORAGE_KEYS.history, []);
  const nextHistory = [{ search, places }, ...history.slice(0, 5)];
  writeJson(STORAGE_KEYS.history, nextHistory);

  emit('complete', `Done in ${(elapsedMs / 1000).toFixed(1)}s! Organized ${places.length} live OpenStreetMap places.`, {
    percent: 100,
  });

  return { search, places: mergeStaticReviews(places), cached: false };
}
