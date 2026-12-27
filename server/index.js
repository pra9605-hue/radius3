import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import { formatPlacesCsv } from './classifier.js';
import { crawlVenues } from './crawler.js';
import { RadiusDatabase } from './db.js';
import { geocodeLocation, reverseGeocode } from './geocoder.js';
import { discoverOsmPlaces } from './overpass.js';
import { enrichWithGooglePlaces } from './providers/googlePlaces.js';

dotenv.config();

const PORT = Number(process.env.PORT || 3001);
const DEFAULT_RADIUS_M = 3000;
const CACHE_TTL_MINUTES = Number(process.env.CACHE_TTL_MINUTES || 60);
const MAX_CRAWL_SITES = Number(process.env.MAX_CRAWL_SITES || 24);

const app = express();
const db = new RadiusDatabase();

app.use(express.json({ limit: '512kb' }));

// Security headers (kept compatible with Leaflet OpenStreetMap tiles & Google Fonts)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

function sseSend(res, event, data) {
  if (res.writableEnded || res.destroyed) return;
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    service: 'Radius3 API',
    timestamp: new Date().toISOString(),
    db: db.getStats(),
  });
});

app.get('/api/config', (req, res) => {
  res.json({
    radiusMeters: DEFAULT_RADIUS_M,
    maxCrawlSites: MAX_CRAWL_SITES,
    cacheTtlMinutes: CACHE_TTL_MINUTES,
    providers: {
      nominatim: { active: true, label: 'OpenStreetMap Nominatim Geocoder' },
      overpass: { active: true, label: 'OpenStreetMap Overpass 3 km API (3 mirrors)' },
      webCrawler: { active: true, label: 'Polite SSRF-safe HTML / JSON-LD Crawler (robots.txt aware)' },
      googlePlaces: {
        active: Boolean((process.env.GOOGLE_PLACES_API_KEY || '').trim()),
        label: 'Google Places API (New) — Optional ratings & phone enrichment',
      },
    },
    stats: db.getStats(),
  });
});

app.get('/api/geocode', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const loc = await geocodeLocation(q);
    res.json(loc);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/reverse', async (req, res) => {
  try {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    if (Number.isNaN(lat) || Number.isNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      return res.status(400).json({ error: 'Invalid latitude/longitude coordinates.' });
    }
    const loc = await reverseGeocode(lat, lon);
    res.json(loc);
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

/**
 * Live Server-Sent Events endpoint that executes:
 * 1) Geocode -> 2) Overpass 3 km discovery -> 3) Polite website crawl -> 4) Optional Google Places -> 5) SQLite persist
 */
app.get('/api/crawl/stream', async (req, res) => {
  const query = String(req.query.q || '').trim();
  const radiusM = Math.min(3000, Math.max(500, Number(req.query.radius || DEFAULT_RADIUS_M) || DEFAULT_RADIUS_M));
  const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';

  if (!query) {
    return res.status(400).json({ error: 'Query parameter "q" is required.' });
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  let clientClosed = false;
  req.on('close', () => {
    clientClosed = true;
  });

  const startedAt = Date.now();
  const log = (stage, message, extra = {}) => {
    sseSend(res, 'progress', {
      stage,
      message,
      elapsedMs: Date.now() - startedAt,
      ...extra,
    });
  };

  try {
    // Serve cached search if fresh and not explicitly refreshed
    if (!forceRefresh) {
      const cached = db.findRecentSearchByQuery(query, radiusM, CACHE_TTL_MINUTES);
      if (cached) {
        log('complete', `Loaded cached 3 km results for "${cached.search.shortName}" (${cached.places.length} places).`, {
          percent: 100,
          cached: true,
        });
        sseSend(res, 'complete', { ...cached, cached: true });
        return res.end();
      }
    }

    // Stage 1: Geocode
    log('geocoding', `Resolving location coordinates for "${query}"...`, { percent: 10 });
    const location = await geocodeLocation(query);
    if (clientClosed) return res.end();

    log('geocoding', `Locked onto ${location.shortName} (${location.lat.toFixed(4)}, ${location.lon.toFixed(4)}).`, {
      percent: 22,
      location,
    });

    // Stage 2: Overpass 3 km radius discovery
    const discovery = await discoverOsmPlaces(location.lat, location.lon, radiusM, (p) => {
      log('discovering', p.message, { percent: 34, level: p.level || 'info' });
    });
    if (clientClosed) return res.end();

    let places = discovery.places;
    const fCnt = places.filter((p) => p.category === 'food').length;
    const sCnt = places.filter((p) => p.category === 'stay').length;
    const wCnt = places.filter((p) => p.category === 'water').length;

    log(
      'processing',
      `Discovered ${places.length} unique places within ${(radiusM / 1000).toFixed(1)} km — ${fCnt} Food, ${sCnt} Stay, ${wCnt} Water (from ${discovery.stats.rawElements} raw map elements).`,
      { percent: 48, counts: { total: places.length, food: fCnt, stay: sCnt, water: wCnt } }
    );

    // Stage 3: Polite web crawler on official venue websites
    const withWebCount = places.filter((p) => Boolean(p.website)).length;
    log(
      'crawling',
      withWebCount > 0
        ? `Crawling up to ${Math.min(withWebCount, MAX_CRAWL_SITES)} of ${withWebCount} official venue websites for contacts, ratings, and products (robots.txt respected)...`
        : 'No venue websites listed in OpenStreetMap for this area; skipping website enrichment.',
      { percent: 52, crawlCompleted: 0, crawlTotal: Math.min(withWebCount, MAX_CRAWL_SITES) }
    );

    const crawlReport = await crawlVenues(places, { maxSites: MAX_CRAWL_SITES }, (cp) => {
      if (clientClosed) return;
      const pct = 52 + Math.round((cp.completed / Math.max(1, cp.total)) * 34);
      log('crawling', cp.message, {
        percent: pct,
        crawlCompleted: cp.completed,
        crawlTotal: cp.total,
        enriched: cp.enriched,
        host: cp.host,
        status: cp.status,
      });
    });
    if (clientClosed) return res.end();

    // Stage 4: Optional official Google Places API enrichment
    const googleResult = await enrichWithGooglePlaces(location.lat, location.lon, radiusM, places, (gp) => {
      log('google_places', gp.message, { percent: 90, level: gp.level || 'info' });
    });
    places = googleResult.places;

    // Stage 5: Save to SQLite
    const elapsedMs = Date.now() - startedAt;
    const crawlStats = {
      overpassEndpoint: discovery.stats.endpoint,
      rawElements: discovery.stats.rawElements,
      dedupedCount: places.length,
      crawl: crawlReport,
      googlePlaces: {
        enabled: googleResult.enabled,
        enriched: googleResult.enriched,
        added: googleResult.added,
      },
      elapsedMs,
    };

    const { searchId } = db.saveSearchAndPlaces(
      {
        query,
        displayName: location.displayName,
        shortName: location.shortName,
        lat: location.lat,
        lon: location.lon,
        radiusM,
        crawlStats,
      },
      places
    );

    const saved = db.getSearchById(searchId);
    log(
      'complete',
      `Done in ${(elapsedMs / 1000).toFixed(1)}s! Organized ${places.length} places (${crawlReport.enriched} websites enriched).`,
      { percent: 100 }
    );
    sseSend(res, 'complete', { ...saved, cached: false });
  } catch (err) {
    sseSend(res, 'error_event', {
      message: err.message || 'An unexpected error occurred while crawling this location.',
    });
  } finally {
    res.end();
  }
});

app.get('/api/history', (req, res) => {
  const limit = Number(req.query.limit || 15);
  res.json({ searches: db.listSearches(limit) });
});

app.get('/api/results/:searchId', (req, res) => {
  const data = db.getSearchById(req.params.searchId);
  if (!data) {
    return res.status(404).json({ error: 'Search result not found.' });
  }
  res.json(data);
});

app.delete('/api/history/:searchId', (req, res) => {
  const deleted = db.deleteSearch(req.params.searchId);
  if (!deleted) {
    return res.status(404).json({ error: 'Search record not found.' });
  }
  res.json({ deleted: true });
});

app.post('/api/places/:placeUid/reviews', (req, res) => {
  try {
    const placeUid = String(req.params.placeUid || '').trim();
    const { rating, author, note } = req.body || {};
    const result = db.addLocalReview({ placeUid, rating, author, note });
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/bookmarks', (req, res) => {
  res.json({ bookmarks: db.listBookmarks() });
});

app.post('/api/bookmarks', (req, res) => {
  try {
    const result = db.saveBookmark(req.body?.place);
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/bookmarks/:placeUid', (req, res) => {
  const result = db.removeBookmark(String(req.params.placeUid || '').trim());
  res.json(result);
});

app.get('/api/export/:searchId', (req, res) => {
  const data = db.getSearchById(req.params.searchId);
  if (!data) {
    return res.status(404).json({ error: 'Search result not found.' });
  }
  const format = String(req.query.format || 'csv').toLowerCase();
  const slug = data.search.shortName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'radius3-export';

  if (format === 'json') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="radius3-${slug}.json"`);
    return res.send(JSON.stringify(data, null, 2));
  }

  const csv = formatPlacesCsv(data.places);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="radius3-${slug}.csv"`);
  return res.send(`\uFEFF${csv}`);
});

// Serve built frontend if dist/ exists
const distDir = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

// Global error fallback
app.use((err, req, res, _next) => {
  console.error('[Server Error]', err);
  res.status(500).json({ error: 'Internal server error' });
});

const server = app.listen(PORT, '127.0.0.1', () => {
  console.log(`Radius3 API listening at http://127.0.0.1:${PORT}`);
});

const shutdown = () => {
  server.close(() => {
    db.close();
    process.exit(0);
  });
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
