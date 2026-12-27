const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org';

function buildUserAgent() {
  const email = (process.env.NOMINATIM_EMAIL || '').trim();
  return email
    ? `Radius3LocationExplorer/1.0 (${email})`
    : 'Radius3LocationExplorer/1.0 (+http://localhost:3001)';
}

/**
 * Parses direct coordinate strings such as "12.9352, 77.6245" or "12.9352 77.6245".
 */
export function parseCoordinateInput(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const match = raw.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (!match) return null;
  const lat = Number(match[1]);
  const lon = Number(match[2]);
  if (Number.isNaN(lat) || Number.isNaN(lon)) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return { lat, lon };
}

/**
 * Geocodes a free-text location string using OpenStreetMap Nominatim.
 */
export async function geocodeLocation(query) {
  const cleaned = (query || '').trim();
  if (!cleaned) {
    throw new Error('Please enter a location, landmark, address, or coordinates.');
  }

  const coords = parseCoordinateInput(cleaned);
  if (coords) {
    try {
      const rev = await reverseGeocode(coords.lat, coords.lon);
      return {
        lat: coords.lat,
        lon: coords.lon,
        displayName: rev.displayName || `${coords.lat.toFixed(5)}, ${coords.lon.toFixed(5)}`,
        shortName: rev.shortName || `${coords.lat.toFixed(4)}, ${coords.lon.toFixed(4)}`,
        source: 'coordinates+nominatim',
      };
    } catch {
      return {
        lat: coords.lat,
        lon: coords.lon,
        displayName: `${coords.lat.toFixed(5)}, ${coords.lon.toFixed(5)}`,
        shortName: `${coords.lat.toFixed(4)}, ${coords.lon.toFixed(4)}`,
        source: 'coordinates',
      };
    }
  }

  const url = new URL(`${NOMINATIM_BASE}/search`);
  url.searchParams.set('q', cleaned);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('limit', '5');
  url.searchParams.set('addressdetails', '1');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);

  try {
    const res = await fetch(url.toString(), {
      signal: controller.signal,
      headers: {
        'User-Agent': buildUserAgent(),
        'Accept-Language': 'en',
        Accept: 'application/json',
      },
    });

    if (!res.ok) {
      throw new Error(`Geocoding service responded with status ${res.status}. Please retry in a moment.`);
    }

    const data = await res.json();
    if (!Array.isArray(data) || data.length === 0) {
      throw new Error(`Could not locate "${cleaned}". Try adding a city, state, or postal code.`);
    }

    const best = data[0];
    const addr = best.address || {};
    const shortParts = [
      best.name || addr.suburb || addr.neighbourhood || addr.road,
      addr.city || addr.town || addr.village || addr.state_district || addr.state,
    ].filter(Boolean);
    const shortName = [...new Set(shortParts)].join(', ') || cleaned;

    return {
      lat: Number(best.lat),
      lon: Number(best.lon),
      displayName: best.display_name || shortName,
      shortName,
      boundingBox: best.boundingbox || null,
      alternatives: data.slice(1, 4).map((d) => ({
        displayName: d.display_name,
        lat: Number(d.lat),
        lon: Number(d.lon),
      })),
      source: 'nominatim',
    };
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('Location lookup timed out. Please try again.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Reverse-geocodes lat/lon into a readable place name.
 */
export async function reverseGeocode(lat, lon) {
  const url = new URL(`${NOMINATIM_BASE}/reverse`);
  url.searchParams.set('lat', String(lat));
  url.searchParams.set('lon', String(lon));
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('addressdetails', '1');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(url.toString(), {
      signal: controller.signal,
      headers: {
        'User-Agent': buildUserAgent(),
        'Accept-Language': 'en',
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      throw new Error(`Reverse geocoding failed (${res.status})`);
    }
    const data = await res.json();
    const addr = data.address || {};
    const shortParts = [
      addr.neighbourhood || addr.suburb || addr.road || data.name,
      addr.city || addr.town || addr.village || addr.state,
    ].filter(Boolean);
    const shortName = [...new Set(shortParts)].join(', ') || `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
    return {
      lat: Number(lat),
      lon: Number(lon),
      displayName: data.display_name || shortName,
      shortName,
    };
  } finally {
    clearTimeout(timer);
  }
}
