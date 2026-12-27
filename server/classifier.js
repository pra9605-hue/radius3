import { csvEscape } from './utils/netSafety.js';

const EARTH_RADIUS_M = 6371000;

export function haversineMeters(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_M * c);
}

export function compassBearing(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const toDeg = (rad) => (rad * 180) / Math.PI;
  const dLon = toRad(lon2 - lon1);
  const y = Math.sin(dLon) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLon);
  const deg = (toDeg(Math.atan2(y, x)) + 360) % 360;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}

export function estimateTravelTimes(distanceM) {
  // Average walk ~4.8 km/h (80 m/min), city cab/auto/bike ~22 km/h (367 m/min) + 1 min buffer
  return {
    walkMin: Math.max(1, Math.round(distanceM / 80)),
    rideMin: Math.max(2, Math.round(distanceM / 367) + 1),
  };
}

export function distanceBand(distanceM) {
  if (distanceM <= 500) return 'walkable';
  if (distanceM <= 1500) return 'nearby';
  return 'within_3km';
}

const SUBTYPE_LABELS = {
  restaurant: 'Restaurant',
  cafe: 'Cafe',
  fast_food: 'Fast Food',
  food_court: 'Food Court',
  canteen: 'Canteen / Mess',
  bakery: 'Bakery',
  ice_cream: 'Ice Cream & Desserts',
  biergarten: 'Biergarten / Dining',
  coffee: 'Coffee Shop',
  tea: 'Tea House',
  deli: 'Deli & Ready Meals',
  pastry: 'Pastry Shop',
  convenience: 'Convenience / Snacks',
  hostel: 'Hostel',
  hotel: 'Hotel',
  guest_house: 'Guest House / PG',
  motel: 'Motel / Inn',
  apartment: 'Serviced Apartment',
  chalet: 'Lodge / Chalet',
  camp_site: 'Camp Site',
  dormitory: 'Dormitory / Student Stay',
  student_accommodation: 'Student Accommodation',
  drinking_water: 'Drinking Water Station',
  water_point: 'Water Refill Point',
  water_tap: 'Public Water Tap',
  water_well: 'Water Well',
  spring: 'Natural Spring',
  water_shop: 'Water Supplier / RO Shop',
  water_vending: 'Water ATM / Vending',
};

const WATER_SHOP_VALUES = new Set(['water', 'beverages']);

/**
 * Classifies an OpenStreetMap element's tags into food | stay | water.
 */
export function classifyOsmTags(tags = {}) {
  const amenity = (tags.amenity || '').toLowerCase();
  const tourism = (tags.tourism || '').toLowerCase();
  const shop = (tags.shop || '').toLowerCase();
  const building = (tags.building || '').toLowerCase();
  const manMade = (tags.man_made || '').toLowerCase();
  const natural = (tags.natural || '').toLowerCase();
  const vending = (tags.vending || '').toLowerCase();
  const nameLower = (tags.name || '').toLowerCase();

  // Water priority (explicit water nodes/shops/ATMs)
  if (
    amenity === 'drinking_water' ||
    amenity === 'water_point' ||
    manMade === 'water_tap' ||
    manMade === 'water_well' ||
    natural === 'spring' ||
    (amenity === 'vending_machine' && vending.includes('water')) ||
    shop === 'water' ||
    (WATER_SHOP_VALUES.has(shop) && /water|aqua|ro\b|mineral|jar|can\b/.test(nameLower))
  ) {
    let subtype = 'drinking_water';
    if (shop === 'water' || WATER_SHOP_VALUES.has(shop)) subtype = 'water_shop';
    else if (vending.includes('water')) subtype = 'water_vending';
    else if (amenity === 'water_point') subtype = 'water_point';
    else if (manMade === 'water_tap') subtype = 'water_tap';
    else if (manMade === 'water_well') subtype = 'water_well';
    else if (natural === 'spring') subtype = 'spring';

    const defaults =
      subtype === 'water_shop'
        ? ['Bottled Water', '20L Water Jars', 'Drinking Water']
        : subtype === 'water_vending'
          ? ['Filtered Water', 'RO Water ATM', 'Refill Station']
          : ['Drinking Water Refill'];

    return {
      category: 'water',
      subtype,
      subtypeLabel: SUBTYPE_LABELS[subtype] || 'Drinking Water',
      defaultProducts: defaults,
    };
  }

  // Stay priority
  if (
    ['hostel', 'hotel', 'guest_house', 'motel', 'apartment', 'chalet', 'camp_site'].includes(tourism) ||
    amenity === 'student_accommodation' ||
    building === 'dormitory'
  ) {
    const subtype = tourism || (amenity === 'student_accommodation' ? 'student_accommodation' : 'dormitory');
    const isPgOrHostel = /\b(pg|paying guest|co-?living|coliving|hostel|dorm)\b/i.test(nameLower);
    const defaultProducts =
      subtype === 'hostel' || subtype === 'dormitory' || subtype === 'student_accommodation'
        ? ['Shared & Private Rooms', 'Dorm Beds', 'Monthly / Short Stay']
        : subtype === 'guest_house' || isPgOrHostel
          ? ['Guest Rooms', 'Daily / Monthly Stay']
          : subtype === 'apartment'
            ? ['Furnished Rooms', 'Extended Stay']
            : ['Hotel Rooms', 'Overnight Stay'];

    return {
      category: 'stay',
      subtype: isPgOrHostel && subtype === 'guest_house' ? 'guest_house' : subtype,
      subtypeLabel: isPgOrHostel && subtype === 'guest_house' ? 'PG / Guest House' : (SUBTYPE_LABELS[subtype] || 'Stay'),
      defaultProducts,
    };
  }

  // Food priority
  const foodAmenities = new Set(['restaurant', 'cafe', 'fast_food', 'food_court', 'canteen', 'ice_cream', 'biergarten']);
  const foodShops = new Set(['bakery', 'coffee', 'tea', 'deli', 'pastry', 'convenience']);

  if (foodAmenities.has(amenity) || foodShops.has(shop)) {
    const subtype = foodAmenities.has(amenity) ? amenity : shop;
    let subtypeLabel = SUBTYPE_LABELS[subtype] || 'Food Spot';
    if (/\b(tiffin|mess|thali)\b/i.test(nameLower)) subtypeLabel = 'Mess / Tiffin';
    else if (/\bdhaba\b/i.test(nameLower)) subtypeLabel = 'Dhaba / Eatery';

    const defaults = [];
    if (tags.cuisine) {
      for (const c of tags.cuisine.split(/[;,]/)) {
        const clean = formatTitle(c.replace(/_/g, ' '));
        if (clean && !defaults.includes(clean)) defaults.push(clean);
      }
    }
    if (defaults.length === 0) {
      if (subtype === 'cafe' || subtype === 'coffee') defaults.push('Coffee', 'Light Meals & Snacks');
      else if (subtype === 'tea') defaults.push('Tea / Chai', 'Snacks');
      else if (subtype === 'bakery' || subtype === 'pastry') defaults.push('Bread & Baked Goods', 'Pastries');
      else if (subtype === 'ice_cream') defaults.push('Ice Cream', 'Desserts');
      else if (subtype === 'canteen') defaults.push('Budget Meals', 'Daily Specials');
      else if (subtype === 'fast_food') defaults.push('Quick Bites', 'Takeaway');
      else if (subtype === 'convenience') defaults.push('Snacks', 'Packaged Drinks & Water');
      else defaults.push('Dine-in Meals');
    }

    return {
      category: 'food',
      subtype,
      subtypeLabel,
      defaultProducts: defaults,
    };
  }

  return null;
}

export function formatTitle(str) {
  if (!str) return '';
  return str
    .trim()
    .split(/\s+/)
    .map((w) => (w.length <= 2 ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1).toLowerCase()))
    .join(' ');
}

export function normalizePhone(raw) {
  if (!raw || typeof raw !== 'string') return null;
  // Take first phone number if multiple separated by ; or /
  const cleaned = raw.trim().replace(/^tel:/i, '').split(/[;,]/)[0].trim();
  const digits = cleaned.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return null;
  return cleaned;
}

/**
 * Transparent rule-based persona suitability tagging based solely on real OSM & crawled attributes.
 */
export function computePersonas(place) {
  const scores = { student: 0, office: 0, traveller: 0 };
  const reasons = { student: [], office: [], traveller: [] };

  const text = `${place.name} ${place.subtype} ${place.subtypeLabel} ${(place.products || []).join(' ')} ${place.description || ''}`.toLowerCase();
  const hours = (place.openingHours || '').toLowerCase();
  const attrs = place.attributes || {};
  const is24h = hours.includes('24/7');
  const priceLevel = (place.priceRange || '').toString();
  const budgetHint = priceLevel === '$' || priceLevel === 'PRICE_LEVEL_INEXPENSIVE' || /budget|cheap|affordable|mess|tiffin|canteen|dhaba|thali|hostel|pg\b|dorm/.test(text);

  if (place.category === 'food') {
    if (['canteen', 'fast_food', 'bakery', 'tea', 'ice_cream'].includes(place.subtype) || budgetHint) {
      scores.student += 3;
      reasons.student.push(budgetHint ? 'Budget-friendly meal format' : 'Quick casual eatery');
    }
    if (/mess|tiffin|thali|maggi|momos|roll|sandwich|pizza|burger|south indian|noodles/.test(text)) {
      scores.student += 2;
      reasons.student.push('Popular student meal options');
    }
    if (['cafe', 'coffee', 'restaurant', 'food_court', 'deli', 'tea'].includes(place.subtype)) {
      scores.office += 3;
      reasons.office.push('Good for lunch breaks or coffee');
    }
    if (attrs.wifi) {
      scores.student += 2;
      scores.office += 2;
      reasons.student.push('Wi-Fi available');
      reasons.office.push('Wi-Fi friendly for work');
    }
    if (attrs.takeaway || attrs.delivery) {
      scores.office += 1;
      scores.student += 1;
      reasons.office.push('Takeaway / delivery available');
    }
    if (is24h || place.distanceM <= 1200 || place.subtype === 'restaurant' || place.subtype === 'cafe' || place.subtype === 'food_court') {
      scores.traveller += 2;
      reasons.traveller.push(is24h ? 'Open 24/7' : 'Accessible dining stop');
    }
    if (attrs.acceptsCards) {
      scores.office += 1;
      scores.traveller += 1;
      reasons.traveller.push('Card payments supported');
    }
    if (attrs.wheelchair) {
      scores.traveller += 1;
      reasons.traveller.push('Wheelchair accessible');
    }
    if (attrs.vegetarian || attrs.vegan) {
      scores.student += 1;
      scores.office += 1;
      reasons.student.push(attrs.vegan ? 'Vegan options noted' : 'Vegetarian options noted');
    }
  } else if (place.category === 'stay') {
    if (['hostel', 'dormitory', 'student_accommodation'].includes(place.subtype) || /\b(pg|paying guest|hostel|dorm|co-?living|student)\b/.test(text)) {
      scores.student += 4;
      reasons.student.push('Hostel / PG / student stay type');
    }
    if (budgetHint) {
      scores.student += 2;
      scores.traveller += 1;
      reasons.student.push('Budget-oriented stay');
    }
    if (['hotel', 'apartment'].includes(place.subtype) || attrs.wifi || attrs.airConditioning) {
      scores.office += 3;
      reasons.office.push('Business/extended stay comfort');
    }
    if (attrs.wifi) {
      scores.student += 1;
      scores.office += 1;
      scores.traveller += 1;
      reasons.office.push('Wi-Fi listed');
      reasons.traveller.push('Wi-Fi listed');
    }
    if (['hotel', 'guest_house', 'hostel', 'motel', 'apartment', 'camp_site', 'chalet'].includes(place.subtype)) {
      scores.traveller += 3;
      reasons.traveller.push('Short-stay traveller accommodation');
    }
    if (attrs.parking) {
      scores.traveller += 1;
      scores.office += 1;
      reasons.traveller.push('Parking available');
    }
  } else if (place.category === 'water') {
    const isFree = attrs.fee === false;
    const isShop = place.subtype === 'water_shop';
    if (isFree || place.subtype === 'drinking_water' || place.subtype === 'water_tap' || place.subtype === 'water_point' || place.subtype === 'water_vending') {
      scores.student += 3;
      scores.traveller += 3;
      scores.office += 2;
      const lbl = isFree ? 'Free drinking water access' : 'Quick refill drinking water point';
      reasons.student.push(lbl);
      reasons.traveller.push(lbl);
      reasons.office.push(lbl);
    }
    if (isShop) {
      scores.office += 3;
      scores.student += 2;
      scores.traveller += 2;
      reasons.office.push('20L jars / packaged water supply');
      reasons.student.push('Packaged drinking water shop');
      reasons.traveller.push('Sealed bottled water nearby');
    }
    if (attrs.wheelchair) {
      scores.traveller += 1;
      reasons.traveller.push('Accessible refill location');
    }
  }

  // Ensure every place gets at least the top relevant persona(s)
  const personas = [];
  if (scores.student >= 2) personas.push('student');
  if (scores.office >= 2) personas.push('office');
  if (scores.traveller >= 2) personas.push('traveller');

  if (personas.length === 0) {
    const best = Object.entries(scores).sort((a, b) => b[1] - a[1])[0]?.[0] || 'traveller';
    personas.push(best);
    if (reasons[best].length === 0) {
      reasons[best].push('General 3 km utility listing');
    }
  }

  return { personas, personaReasons: reasons };
}

/**
 * Computes a transparent 0-100 data completeness score based on real populated fields.
 */
export function computeCompleteness(place) {
  let score = 15; // Base: valid name/type + exact coordinates
  if (place.address && place.address !== 'Coordinates only') score += 15;
  if (place.phone) score += 20;
  if (place.rating !== null && place.rating !== undefined) score += 18;
  if (place.openingHours) score += 12;
  if (place.website) score += 8;
  if (place.products && place.products.length > 0) score += 7;
  if (place.email || place.whatsapp || place.description) score += 5;
  return Math.min(100, score);
}

/**
 * Serializes places into a safe, formula-injection-guarded CSV string.
 */
export function formatPlacesCsv(places) {
  const headers = [
    'Category',
    'Subtype',
    'Name',
    'Distance (m)',
    'Distance (km)',
    'Direction',
    'Public Rating',
    'Rating Source',
    'Review Count',
    'Local Rating',
    'Contact Number',
    'Email',
    'WhatsApp',
    'Address',
    'Latitude',
    'Longitude',
    'Products / Offerings',
    'Opening Hours',
    'Suitable For',
    'Free / Fee',
    'Website',
    'Crawl Status',
    'Completeness %',
    'Sources',
  ];

  const lines = [headers.map(csvEscape).join(',')];

  for (const p of places) {
    const feeLabel =
      p.attributes?.fee === false
        ? 'Free'
        : p.attributes?.fee === true
          ? 'Paid'
          : '';
    const row = [
      p.category,
      p.subtypeLabel,
      p.name,
      p.distanceM,
      (p.distanceM / 1000).toFixed(2),
      p.direction,
      p.rating ?? '',
      p.ratingSource ?? '',
      p.reviewCount ?? '',
      p.localRatingAvg ?? '',
      p.phone ?? '',
      p.email ?? '',
      p.whatsapp ?? '',
      p.address ?? '',
      p.lat,
      p.lon,
      (p.products || []).join('; '),
      p.openingHours ?? '',
      (p.personas || []).join(', '),
      feeLabel,
      p.website ?? '',
      p.crawlStatus ?? '',
      p.completenessScore ?? 0,
      (p.sources || []).join('; '),
    ];
    lines.push(row.map(csvEscape).join(','));
  }

  return lines.join('\r\n');
}
