import {
  compassBearing,
  computeCompleteness,
  computePersonas,
  distanceBand,
  estimateTravelTimes,
  haversineMeters,
  normalizePhone,
} from '../classifier.js';
import { sanitizeHttpUrl } from '../utils/netSafety.js';

const GOOGLE_NEARBY_URL = 'https://places.googleapis.com/v1/places:searchNearby';

const FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.location',
  'places.nationalPhoneNumber',
  'places.internationalPhoneNumber',
  'places.websiteUri',
  'places.rating',
  'places.userRatingCount',
  'places.priceLevel',
  'places.regularOpeningHours.weekdayDescriptions',
  'places.types',
  'places.primaryTypeDisplayName',
].join(',');

const CATEGORY_QUERIES = [
  { category: 'food', includedTypes: ['restaurant', 'cafe', 'fast_food_restaurant', 'bakery'] },
  { category: 'stay', includedTypes: ['hotel', 'hostel', 'guest_house', 'motel', 'lodging'] },
  { category: 'water', includedTypes: ['drinking_water', 'supermarket', 'convenience_store'] },
];

const PRICE_MAP = {
  PRICE_LEVEL_FREE: 'Free',
  PRICE_LEVEL_INEXPENSIVE: '$',
  PRICE_LEVEL_MODERATE: '$$',
  PRICE_LEVEL_EXPENSIVE: '$$$',
  PRICE_LEVEL_VERY_EXPENSIVE: '$$$$',
};

/**
 * Optional official Google Places API (New) enrichment.
 * Only executes when GOOGLE_PLACES_API_KEY is explicitly configured in the server environment.
 */
export async function enrichWithGooglePlaces(lat, lon, radiusM, existingPlaces, onProgress = () => {}) {
  const apiKey = (process.env.GOOGLE_PLACES_API_KEY || '').trim();
  if (!apiKey) {
    return { enabled: false, enriched: 0, added: 0, places: existingPlaces };
  }

  let enriched = 0;
  let added = 0;
  const places = [...existingPlaces];

  for (const cfg of CATEGORY_QUERIES) {
    onProgress({ message: `Querying Google Places API (${cfg.category}) for ratings & contacts...` });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);

    try {
      const res = await fetch(GOOGLE_NEARBY_URL, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': FIELD_MASK,
        },
        body: JSON.stringify({
          includedTypes: cfg.includedTypes,
          maxResultCount: 20,
          rankPreference: 'POPULARITY',
          locationRestriction: {
            circle: {
              center: { latitude: lat, longitude: lon },
              radius: Math.min(3000, radiusM),
            },
          },
        }),
      });

      if (!res.ok) {
        onProgress({ message: `Google Places (${cfg.category}) returned HTTP ${res.status}`, level: 'warn' });
        continue;
      }

      const data = await res.json();
      const gPlaces = Array.isArray(data.places) ? data.places : [];

      for (const gp of gPlaces) {
        const gLat = gp.location?.latitude;
        const gLon = gp.location?.longitude;
        const name = gp.displayName?.text;
        if (!name || typeof gLat !== 'number' || typeof gLon !== 'number') continue;

        const dist = haversineMeters(lat, lon, gLat, gLon);
        if (dist > radiusM) continue;

        // Skip generic convenience/supermarket unless it matches water explicitly for the water bucket
        if (cfg.category === 'water' && !/water|aqua|ro\b|mineral|spring/i.test(name) && !(gp.types || []).includes('drinking_water')) {
          continue;
        }

        const normName = name.toLowerCase().replace(/[^a-z0-9]/g, '');
        const match = places.find(
          (p) =>
            p.category === cfg.category &&
            haversineMeters(p.lat, p.lon, gLat, gLon) <= 120 &&
            (p.name.toLowerCase().replace(/[^a-z0-9]/g, '').includes(normName.slice(0, 8)) ||
              normName.includes(p.name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8)))
        );

        const gPhone = normalizePhone(gp.internationalPhoneNumber || gp.nationalPhoneNumber || '');
        const gWeb = sanitizeHttpUrl(gp.websiteUri || '');
        const gHours = gp.regularOpeningHours?.weekdayDescriptions?.slice(0, 2).join('; ') || null;
        const gRating = typeof gp.rating === 'number' ? Number(gp.rating.toFixed(1)) : null;

        if (match) {
          if (gRating !== null) {
            match.rating = gRating;
            match.ratingSource = 'google_places';
            match.reviewCount = gp.userRatingCount || match.reviewCount;
          }
          if (gPhone && !match.phone) match.phone = gPhone;
          if (gWeb && !match.website) match.website = gWeb;
          if (gHours && !match.openingHours) match.openingHours = gHours;
          if (gp.priceLevel && !match.priceRange) match.priceRange = PRICE_MAP[gp.priceLevel] || null;
          if (!match.sources.includes('Google Places')) match.sources.push('Google Places');
          match.completenessScore = computeCompleteness(match);
          enriched++;
        } else {
          const { walkMin, rideMin } = estimateTravelTimes(dist);
          const newPlace = {
            uid: `gp_${gp.id}`,
            name,
            category: cfg.category,
            subtype: gp.types?.[0] || cfg.category,
            subtypeLabel: gp.primaryTypeDisplayName?.text || cfg.category.toUpperCase(),
            lat: Number(gLat.toFixed(6)),
            lon: Number(gLon.toFixed(6)),
            distanceM: dist,
            distanceBand: distanceBand(dist),
            direction: compassBearing(lat, lon, gLat, gLon),
            walkMin,
            rideMin,
            address: gp.formattedAddress || 'Coordinates only',
            phone: gPhone,
            email: null,
            whatsapp: null,
            website: gWeb,
            openingHours: gHours,
            description: null,
            imageUrl: null,
            rating: gRating,
            ratingSource: gRating !== null ? 'google_places' : null,
            reviewCount: gp.userRatingCount || null,
            priceRange: PRICE_MAP[gp.priceLevel] || null,
            products: gp.primaryTypeDisplayName?.text ? [gp.primaryTypeDisplayName.text] : [],
            attributes: {},
            sources: ['Google Places'],
            crawlStatus: 'api_enriched',
            crawlNote: 'Retrieved via official Google Places API',
            crawledAt: new Date().toISOString(),
          };
          const pr = computePersonas(newPlace);
          newPlace.personas = pr.personas;
          newPlace.personaReasons = pr.personaReasons;
          newPlace.completenessScore = computeCompleteness(newPlace);
          places.push(newPlace);
          added++;
        }
      }
    } catch (err) {
      onProgress({ message: `Google Places (${cfg.category}) skipped: ${err.message}`, level: 'warn' });
    } finally {
      clearTimeout(timer);
    }
  }

  places.sort((a, b) => a.distanceM - b.distanceM);
  return { enabled: true, enriched, added, places };
}
