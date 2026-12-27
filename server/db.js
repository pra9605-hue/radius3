import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DEFAULT_DB_DIR = path.resolve(process.cwd(), 'data');
const DEFAULT_DB_PATH = path.join(DEFAULT_DB_DIR, 'radius3.sqlite');

export class RadiusDatabase {
  constructor(dbPath = DEFAULT_DB_PATH) {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();
  }

  initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS searches (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        query TEXT NOT NULL,
        normalized_query TEXT NOT NULL,
        display_name TEXT NOT NULL,
        short_name TEXT NOT NULL,
        lat REAL NOT NULL,
        lon REAL NOT NULL,
        radius_m INTEGER NOT NULL,
        total_count INTEGER NOT NULL DEFAULT 0,
        food_count INTEGER NOT NULL DEFAULT 0,
        stay_count INTEGER NOT NULL DEFAULT 0,
        water_count INTEGER NOT NULL DEFAULT 0,
        crawl_stats_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_searches_norm_query
        ON searches (normalized_query, radius_m, created_at DESC);

      CREATE TABLE IF NOT EXISTS places (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        search_id INTEGER NOT NULL,
        uid TEXT NOT NULL,
        category TEXT NOT NULL,
        subtype TEXT NOT NULL,
        name TEXT NOT NULL,
        distance_m INTEGER NOT NULL,
        rating REAL,
        completeness_score INTEGER NOT NULL DEFAULT 0,
        data_json TEXT NOT NULL,
        FOREIGN KEY (search_id) REFERENCES searches(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_places_search_id ON places (search_id);
      CREATE INDEX IF NOT EXISTS idx_places_uid ON places (uid);

      CREATE TABLE IF NOT EXISTS local_reviews (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        place_uid TEXT NOT NULL,
        rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
        author TEXT NOT NULL DEFAULT 'Visitor',
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_reviews_uid ON local_reviews (place_uid);

      CREATE TABLE IF NOT EXISTS bookmarks (
        place_uid TEXT PRIMARY KEY,
        place_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `);
  }

  saveSearchAndPlaces(searchMeta, places) {
    const now = new Date().toISOString();
    const normQuery = searchMeta.query.trim().toLowerCase().replace(/\s+/g, ' ');
    const foodCount = places.filter((p) => p.category === 'food').length;
    const stayCount = places.filter((p) => p.category === 'stay').length;
    const waterCount = places.filter((p) => p.category === 'water').length;

    const insertSearch = this.db.prepare(`
      INSERT INTO searches (
        query, normalized_query, display_name, short_name, lat, lon, radius_m,
        total_count, food_count, stay_count, water_count, crawl_stats_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertPlace = this.db.prepare(`
      INSERT INTO places (
        search_id, uid, category, subtype, name, distance_m, rating, completeness_score, data_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    this.db.exec('BEGIN');
    let searchId;
    try {
      const info = insertSearch.run(
        searchMeta.query,
        normQuery,
        searchMeta.displayName,
        searchMeta.shortName || searchMeta.displayName,
        searchMeta.lat,
        searchMeta.lon,
        searchMeta.radiusM,
        places.length,
        foodCount,
        stayCount,
        waterCount,
        JSON.stringify(searchMeta.crawlStats || {}),
        now
      );
      searchId = Number(info.lastInsertRowid);

      for (const place of places) {
        insertPlace.run(
          searchId,
          place.uid,
          place.category,
          place.subtype,
          place.name,
          place.distanceM,
          place.rating ?? null,
          place.completenessScore ?? 0,
          JSON.stringify(place)
        );
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    return { searchId, createdAt: now };
  }

  findRecentSearchByQuery(query, radiusM, maxAgeMinutes = 60) {
    const normQuery = query.trim().toLowerCase().replace(/\s+/g, ' ');
    const cutoff = new Date(Date.now() - maxAgeMinutes * 60_000).toISOString();
    const row = this.db
      .prepare(`
        SELECT * FROM searches
        WHERE normalized_query = ? AND radius_m = ? AND created_at >= ?
        ORDER BY created_at DESC LIMIT 1
      `)
      .get(normQuery, radiusM, cutoff);

    if (!row) return null;
    return this.getSearchById(row.id);
  }

  getSearchById(searchId) {
    const row = this.db.prepare('SELECT * FROM searches WHERE id = ?').get(Number(searchId));
    if (!row) return null;

    const placeRows = this.db
      .prepare('SELECT data_json FROM places WHERE search_id = ? ORDER BY distance_m ASC')
      .all(row.id);

    const places = placeRows.map((r) => JSON.parse(r.data_json));
    const enrichedPlaces = this.mergeLocalReviews(places);

    return {
      search: {
        id: row.id,
        query: row.query,
        displayName: row.display_name,
        shortName: row.short_name,
        lat: row.lat,
        lon: row.lon,
        radiusM: row.radius_m,
        totalCount: row.total_count,
        foodCount: row.food_count,
        stayCount: row.stay_count,
        waterCount: row.water_count,
        crawlStats: JSON.parse(row.crawl_stats_json || '{}'),
        createdAt: row.created_at,
      },
      places: enrichedPlaces,
    };
  }

  listSearches(limit = 15) {
    const rows = this.db
      .prepare(`
        SELECT id, query, display_name, short_name, lat, lon, radius_m,
               total_count, food_count, stay_count, water_count, created_at
        FROM searches
        ORDER BY created_at DESC
        LIMIT ?
      `)
      .all(Math.min(50, Math.max(1, Number(limit) || 15)));

    return rows.map((r) => ({
      id: r.id,
      query: r.query,
      displayName: r.display_name,
      shortName: r.short_name,
      lat: r.lat,
      lon: r.lon,
      radiusM: r.radius_m,
      totalCount: r.total_count,
      foodCount: r.food_count,
      stayCount: r.stay_count,
      waterCount: r.water_count,
      createdAt: r.created_at,
    }));
  }

  deleteSearch(searchId) {
    const info = this.db.prepare('DELETE FROM searches WHERE id = ?').run(Number(searchId));
    return info.changes > 0;
  }

  addLocalReview({ placeUid, rating, author = 'Visitor', note = '' }) {
    const r = Math.min(5, Math.max(1, Math.round(Number(rating))));
    if (!placeUid || Number.isNaN(r)) {
      throw new Error('Valid placeUid and rating (1-5) are required.');
    }
    const cleanAuthor = String(author || 'Visitor').trim().slice(0, 60) || 'Visitor';
    const cleanNote = String(note || '').trim().slice(0, 600);
    const now = new Date().toISOString();

    const info = this.db
      .prepare(`
        INSERT INTO local_reviews (place_uid, rating, author, note, created_at)
        VALUES (?, ?, ?, ?, ?)
      `)
      .run(placeUid, r, cleanAuthor, cleanNote, now);

    return {
      review: {
        id: Number(info.lastInsertRowid),
        placeUid,
        rating: r,
        author: cleanAuthor,
        note: cleanNote,
        createdAt: now,
      },
      summary: this.getReviewSummaryForUid(placeUid),
    };
  }

  getReviewSummaryForUid(placeUid) {
    const rows = this.db
      .prepare('SELECT id, rating, author, note, created_at FROM local_reviews WHERE place_uid = ? ORDER BY created_at DESC')
      .all(placeUid);
    if (rows.length === 0) {
      return { localRatingAvg: null, localReviewCount: 0, localReviews: [] };
    }
    const sum = rows.reduce((acc, r) => acc + r.rating, 0);
    return {
      localRatingAvg: Number((sum / rows.length).toFixed(1)),
      localReviewCount: rows.length,
      localReviews: rows.map((r) => ({
        id: r.id,
        rating: r.rating,
        author: r.author,
        note: r.note,
        createdAt: r.created_at,
      })),
    };
  }

  mergeLocalReviews(places) {
    if (!places || places.length === 0) return [];
    const uids = [...new Set(places.map((p) => p.uid))];
    const byUid = new Map();

    // Chunk to stay safely below SQLite parameter limits
    const chunkSize = 200;
    for (let i = 0; i < uids.length; i += chunkSize) {
      const slice = uids.slice(i, i + chunkSize);
      const placeholders = slice.map(() => '?').join(',');
      const rows = this.db
        .prepare(`
          SELECT id, place_uid, rating, author, note, created_at
          FROM local_reviews
          WHERE place_uid IN (${placeholders})
          ORDER BY created_at DESC
        `)
        .all(...slice);

      for (const r of rows) {
        if (!byUid.has(r.place_uid)) byUid.set(r.place_uid, []);
        byUid.get(r.place_uid).push({
          id: r.id,
          rating: r.rating,
          author: r.author,
          note: r.note,
          createdAt: r.created_at,
        });
      }
    }

    return places.map((place) => {
      const reviews = byUid.get(place.uid) || [];
      if (reviews.length === 0) {
        return {
          ...place,
          localRatingAvg: null,
          localReviewCount: 0,
          localReviews: [],
        };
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

  listBookmarks() {
    const rows = this.db
      .prepare('SELECT place_json, created_at FROM bookmarks ORDER BY created_at DESC')
      .all();
    const places = rows.map((r) => ({
      ...JSON.parse(r.place_json),
      bookmarkedAt: r.created_at,
    }));
    return this.mergeLocalReviews(places);
  }

  saveBookmark(place) {
    if (!place || !place.uid) {
      throw new Error('Invalid place payload for bookmark');
    }
    const now = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO bookmarks (place_uid, place_json, created_at)
        VALUES (?, ?, ?)
        ON CONFLICT(place_uid) DO UPDATE SET place_json = excluded.place_json
      `)
      .run(place.uid, JSON.stringify(place), now);
    return { saved: true, uid: place.uid, createdAt: now };
  }

  removeBookmark(placeUid) {
    const info = this.db.prepare('DELETE FROM bookmarks WHERE place_uid = ?').run(placeUid);
    return { removed: info.changes > 0, uid: placeUid };
  }

  getStats() {
    const searches = this.db.prepare('SELECT COUNT(*) AS count FROM searches').get().count;
    const places = this.db.prepare('SELECT COUNT(*) AS count FROM places').get().count;
    const reviews = this.db.prepare('SELECT COUNT(*) AS count FROM local_reviews').get().count;
    const bookmarks = this.db.prepare('SELECT COUNT(*) AS count FROM bookmarks').get().count;
    return { searches, places, reviews, bookmarks };
  }

  close() {
    this.db.close();
  }
}
