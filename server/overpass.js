import { OVERPASS_ENDPOINTS, buildOverpassQuery, normalizeOverpassElements } from '../shared/osm.js';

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

  const { places, rawCount } = normalizeOverpassElements(rawData.elements, lat, lon, radiusM);

  return {
    places,
    stats: {
      rawElements: rawCount,
      dedupedCount: places.length,
      endpoint: usedEndpoint,
    },
  };
}
