import {
  classifyOsmTags,
  compassBearing,
  computeCompleteness,
  computePersonas,
  distanceBand,
  estimateTravelTimes,
  haversineMeters,
  normalizePhone,
} from './classifier.js';
import { sanitizeHttpUrl } from './utils/netSafety.js';

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

function buildOverpassQuery(lat, lon, radiusM) {
  const r = Math.min(3000, Math.max(500, Math.round(radiusM)));
  return `[out:json][timeout:25];
(
  nwr["amenity"~"^(drinking_water|water_point)$"](around:${r},${lat},${lon});
  nwr["man_made"~"^(water_tap|water_well)$"](around:${r},${lat},${lon});
  nwr["shop"="water"](around:${r},${lat},${lon});
  nwr["amenity"="vending_machine"]["vending"~"water"](around:${r},${lat},${lon});
  nwr["natural"="spring"](around:${r},${lat},${lon});
);
out center tags 300;
(
  nwr["tourism"~"^(hostel|hotel|guest_house|motel|apartment|chalet|camp_site)$"](around:${r},${lat},${lon});
  nwr["amenity"="student_accommodation"](around:${r},${lat},${lon});
  nwr["building"="dormitory"](around:${r},${lat},${lon});
);
out center tags 400;
(
  nwr["amenity"~"^(restaurant|cafe|fast_food|food_court|canteen|ice_cream|biergarten)$"](around:${r},${lat},${lon});
  nwr["shop"~"^(bakery|coffee|tea|deli|pastry|convenience)$"](around:${r},${lat},${lon});
);
out center tags 650;`;
}

function assembleAddress(tags = {}) {
  const full = tags['addr:full'];
  if (full && full.trim()) return full.trim();

  const streetLine = [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' ');
  const parts = [
    streetLine,
    tags['addr:suburb'] || tags['addr:neighbourhood'] || tags['addr:quarter'],
    tags['addr:city'] || tags['addr:town'] || tags['addr:village'],
    tags['addr:state'],
    tags['addr:postcode'],
  ].filter(Boolean);

  if (parts.length > 0) {
    return [...new Set(parts.map((p) => p.trim()))].join(', ');
  }
  return 'Coordinates only';
}

function extractBooleanTag(val) {
  if (!val) return null;
  const v = String(val).toLowerCase();
  if (['yes', 'true', 'only', 'free', 'wlan', 'public'].includes(v)) return true;
  if (['no', 'false', 'none'].includes(v)) return false;
  return null;
}

function parseElementAttributes(tags = {}, category) {
  const wifiVal = (tags.internet_access || tags.wifi || '').toLowerCase();
  const feeVal = (tags.fee || '').toLowerCase();
  const starsRaw = Number(tags.stars);

  let fee = null;
  if (feeVal === 'no' || feeVal === 'free') fee = false;
  else if (feeVal === 'yes') fee = true;
  else if (category === 'water' && (tags.amenity === 'drinking_water' || tags.man_made === 'water_tap')) {
    // Public OSM drinking_water without fee=yes is generally free, but keep explicit if fee=yes
    fee = false;
  }

  return {
    wifi: wifiVal ? !['no', 'none'].includes(wifiVal) : null,
    takeaway: extractBooleanTag(tags.takeaway),
    delivery: extractBooleanTag(tags.delivery),
    vegetarian: extractBooleanTag(tags['diet:vegetarian']),
    vegan: extractBooleanTag(tags['diet:vegan']),
    wheelchair: extractBooleanTag(tags.wheelchair),
    outdoorSeating: extractBooleanTag(tags.outdoor_seating),
    airConditioning: extractBooleanTag(tags.air_conditioning),
    acceptsCards:
      extractBooleanTag(tags['payment:cards']) ??
      extractBooleanTag(tags['payment:credit_cards']) ??
      extractBooleanTag(tags['payment:debit_cards']),
    acceptsUpi: extractBooleanTag(tags['payment:upi']) ?? extractBooleanTag(tags['payment:qr_code']),
    parking: tags.parking ? tags.parking !== 'no' : null,
    bottleRefill: extractBooleanTag(tags.bottle),
    coldWater: tags.drinking_water === 'yes' ? true : null,
    fee,
    stars: !Number.isNaN(starsRaw) && starsRaw >= 1 && starsRaw <= 5 ? starsRaw : null,
    capacity: tags.capacity || tags.beds || tags.rooms || null,
    brand: tags.brand || null,
    operator: tags.operator || null,
  };
}

function extractEmail(tags = {}) {
  const raw = tags.email || tags['contact:email'] || '';
  const match = String(raw).match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  return match ? match[0].toLowerCase() : null;
}

function extractWhatsapp(tags = {}) {
  const raw = tags['contact:whatsapp'] || tags.whatsapp || '';
  if (!raw) return null;
  const trimmed = String(raw).trim();
  const safe = sanitizeHttpUrl(trimmed);
  if (safe && /wa\.me|whatsapp\.com/i.test(safe)) return safe;
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length >= 8 && digits.length <= 15) {
    return `https://wa.me/${digits}`;
  }
  return null;
}

function mergePlaceRecords(existing, incoming) {
  const mergedProducts = [...new Set([...(existing.products || []), ...(incoming.products || [])])].slice(0, 12);
  const mergedSources = [...new Set([...(existing.sources || []), ...(incoming.sources || [])])];

  const merged = {
    ...existing,
    phone: existing.phone || incoming.phone,
    email: existing.email || incoming.email,
    whatsapp: existing.whatsapp || incoming.whatsapp,
    website: existing.website || incoming.website,
    openingHours: existing.openingHours || incoming.openingHours,
    address:
      existing.address !== 'Coordinates only' ? existing.address : incoming.address,
    description: existing.description || incoming.description,
    products: mergedProducts,
    sources: mergedSources,
    attributes: {
      ...incoming.attributes,
      ...Object.fromEntries(
        Object.entries(existing.attributes || {}).filter(([, v]) => v !== null && v !== undefined)
      ),
    },
  };
  merged.completenessScore = computeCompleteness(merged);
  return merged;
}

/**
 * Fetches live 3 km radius Food, Stay, and Water data from OpenStreetMap Overpass mirrors.
 */
export async function discoverOsmPlaces(lat, lon, radiusM = 3000, onProgress = () => {}) {
  const query = buildOverpassQuery(lat, lon, radiusM);
  const body = `data=${encodeURIComponent(query)}`;
  let rawData = null;
  let usedEndpoint = null;
  const errors = [];

  for (let i = 0; i < OVERPASS_ENDPOINTS.length; i++) {
    const endpoint = OVERPASS_ENDPOINTS[i];
    const host = new URL(endpoint).hostname;
    onProgress({
      message: `Querying OpenStreetMap Overpass (${host}) for ${radiusM / 1000} km radius...`,
      endpoint: host,
      attempt: i + 1,
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 28000);

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          'User-Agent': 'Radius3LocationExplorer/1.0 (+http://localhost:3001)',
          Accept: 'application/json',
        },
        body,
      });

      if (!res.ok) {
        const msg = `${host} returned HTTP ${res.status}`;
        errors.push(msg);
        onProgress({ message: `${msg}; trying backup mirror...`, level: 'warn' });
        continue;
      }

      const json = await res.json();
      if (json && Array.isArray(json.elements)) {
        rawData = json;
        usedEndpoint = host;
        break;
      }
      errors.push(`${host} returned unexpected JSON payload`);
    } catch (err) {
      const msg =
        err.name === 'AbortError'
          ? `${host} timed out after 28s`
          : `${host} failed: ${err.message}`;
      errors.push(msg);
      if (i < OVERPASS_ENDPOINTS.length - 1) {
        onProgress({ message: `${msg}; switching to fallback mirror...`, level: 'warn' });
      }
    } finally {
      clearTimeout(timer);
    }
  }

  if (!rawData) {
    throw new Error(
      `All OpenStreetMap Overpass mirrors are currently busy or unreachable (${errors.join('; ')}). Please retry shortly.`
    );
  }

  const seenOsmIds = new Set();
  const dedupMap = new Map();
  let rawCount = 0;

  for (const el of rawData.elements) {
    const osmKey = `${el.type}/${el.id}`;
    if (seenOsmIds.has(osmKey)) continue;
    seenOsmIds.add(osmKey);
    rawCount++;

    const elLat = el.lat ?? el.center?.lat;
    const elLon = el.lon ?? el.center?.lon;
    if (typeof elLat !== 'number' || typeof elLon !== 'number') continue;

    const tags = el.tags || {};
    const classified = classifyOsmTags(tags);
    if (!classified) continue;

    const distanceM = haversineMeters(lat, lon, elLat, elLon);
    if (distanceM > radiusM) continue;

    const rawName = (tags.name || tags['name:en'] || tags.brand || tags.operator || '').trim();
    // Keep unnamed water stations (very common & useful!); skip completely anonymous food/stay points lacking contact/addr/site
    const hasExtraContact = Boolean(
      tags.phone || tags['contact:phone'] || tags.website || tags['contact:website'] || tags['addr:street']
    );
    if (!rawName && classified.category !== 'water' && !hasExtraContact) {
      continue;
    }

    const name =
      rawName ||
      (classified.category === 'water'
        ? tags.operator
          ? `${tags.operator} ${classified.subtypeLabel}`
          : classified.subtypeLabel
        : `Unnamed ${classified.subtypeLabel}`);

    const website = sanitizeHttpUrl(
      tags.website || tags['contact:website'] || tags['menu:url'] || tags.url || ''
    );
    const phone = normalizePhone(
      tags.phone || tags['contact:phone'] || tags['contact:mobile'] || ''
    );
    const email = extractEmail(tags);
    const whatsapp = extractWhatsapp(tags);
    const address = assembleAddress(tags);
    const attributes = parseElementAttributes(tags, classified.category);
    const { walkMin, rideMin } = estimateTravelTimes(distanceM);
    const products = [...classified.defaultProducts];
    if (tags.description && tags.description.length <= 160 && !products.includes(tags.description)) {
      // Keep description separate, don't pollute short product chips
    }

    const basePlace = {
      uid: `osm_${el.type}_${el.id}`,
      name,
      category: classified.category,
      subtype: classified.subtype,
      subtypeLabel: classified.subtypeLabel,
      lat: Number(elLat.toFixed(6)),
      lon: Number(elLon.toFixed(6)),
      distanceM,
      distanceBand: distanceBand(distanceM),
      direction: compassBearing(lat, lon, elLat, elLon),
      walkMin,
      rideMin,
      address,
      phone,
      email,
      whatsapp,
      website,
      openingHours: tags.opening_hours || null,
      description: tags.description || null,
      imageUrl: null,
      rating: null,
      ratingSource: null,
      reviewCount: null,
      priceRange: tags['price_range'] || null,
      products,
      attributes,
      sources: ['OpenStreetMap'],
      crawlStatus: website ? 'pending_crawl' : 'osm_only',
      crawlNote: website ? null : 'No official website listed on OpenStreetMap',
      crawledAt: new Date().toISOString(),
    };

    const { personas, personaReasons } = computePersonas(basePlace);
    basePlace.personas = personas;
    basePlace.personaReasons = personaReasons;
    basePlace.completenessScore = computeCompleteness(basePlace);

    // Deduplicate same-name + same-category places within ~60m grid bucket
    const nameKey = name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 28);
    const latBucket = Math.round(elLat * 1800);
    const lonBucket = Math.round(elLon * 1800);
    const dedupKey = `${classified.category}:${nameKey || osmKey}:${latBucket}:${lonBucket}`;

    if (dedupMap.has(dedupKey)) {
      dedupMap.set(dedupKey, mergePlaceRecords(dedupMap.get(dedupKey), basePlace));
    } else {
      dedupMap.set(dedupKey, basePlace);
    }
  }

  const places = [...dedupMap.values()].sort((a, b) => a.distanceM - b.distanceM);

  return {
    places,
    stats: {
      rawElements: rawCount,
      dedupedCount: places.length,
      endpoint: usedEndpoint,
    },
  };
}
