import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  classifyOsmTags,
  compassBearing,
  computeCompleteness,
  computePersonas,
  formatPlacesCsv,
  haversineMeters,
  normalizePhone,
} from '../classifier.js';
import { extractPageData, isAllowedByRobots, parseRobotsTxt } from '../crawler.js';
import { RadiusDatabase } from '../db.js';
import { parseCoordinateInput } from '../geocoder.js';
import { assertSafePublicUrl, csvEscape, isPrivateIp, sanitizeHttpUrl } from '../utils/netSafety.js';

describe('Geo & distance calculations', () => {
  it('computes accurate Haversine distance and respects 3 km radius math', () => {
    // Same point = 0m
    assert.equal(haversineMeters(12.9352, 77.6245, 12.9352, 77.6245), 0);
    // ~1.11 km per 0.01 deg latitude
    const d = haversineMeters(12.93, 77.62, 12.94, 77.62);
    assert.ok(d >= 1090 && d <= 1130, `Expected ~1112m, got ${d}`);
    assert.equal(compassBearing(12.93, 77.62, 12.94, 77.62), 'N');
    assert.equal(compassBearing(12.93, 77.62, 12.93, 77.63), 'E');
  });

  it('parses valid lat, lon coordinate strings and rejects garbage', () => {
    assert.deepEqual(parseCoordinateInput('12.9352, 77.6245'), { lat: 12.9352, lon: 77.6245 });
    assert.deepEqual(parseCoordinateInput('-33.8688 151.2093'), { lat: -33.8688, lon: 151.2093 });
    assert.equal(parseCoordinateInput('99.0, 12.0'), null);
    assert.equal(parseCoordinateInput('Koramangala Bengaluru'), null);
  });
});

describe('SSRF & URL safety', () => {
  it('blocks private, loopback, metadata, CGNAT, and IPv6 local addresses', () => {
    const blocked = [
      '127.0.0.1',
      '127.10.20.30',
      '10.0.0.5',
      '172.16.0.1',
      '192.168.1.10',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '224.0.0.1',
      '::1',
      '::',
      'fe80::1',
      'fc00::1',
      '::ffff:127.0.0.1',
      '::ffff:169.254.169.254',
    ];
    for (const ip of blocked) {
      assert.equal(isPrivateIp(ip), true, `Expected ${ip} to be blocked`);
    }

    const allowed = ['8.8.8.8', '1.1.1.1', '93.184.216.34', '2606:2800:220:1:248:1893:25c8:1946'];
    for (const ip of allowed) {
      assert.equal(isPrivateIp(ip), false, `Expected ${ip} to be allowed`);
    }
  });

  it('sanitizes HTTP URLs and blocks javascript/data/file schemes', () => {
    assert.equal(sanitizeHttpUrl('javascript:alert(1)'), null);
    assert.equal(sanitizeHttpUrl('file:///etc/passwd'), null);
    assert.equal(sanitizeHttpUrl('data:text/html,hi'), null);
    assert.equal(sanitizeHttpUrl('https://user:pass@example.com'), null);
    assert.equal(sanitizeHttpUrl('www.example.com/menu'), 'https://www.example.com/menu');
    assert.equal(sanitizeHttpUrl('http://example.org/stay'), 'http://example.org/stay');
  });

  it('assertSafePublicUrl blocks localhost & private DNS resolutions', async () => {
    await assert.rejects(() => assertSafePublicUrl('http://localhost:3001/api/health'));
    await assert.rejects(() => assertSafePublicUrl('http://169.254.169.254/latest/meta-data/'));
    await assert.rejects(() =>
      assertSafePublicUrl('https://evil.example.com/', async () => [{ address: '10.0.0.2', family: 4 }])
    );
    const ok = await assertSafePublicUrl('https://good.example.com/menu', async () => [
      { address: '93.184.216.34', family: 4 },
    ]);
    assert.equal(ok, 'https://good.example.com/menu');
  });

  it('neutralizes CSV formula injection', () => {
    assert.equal(csvEscape('=SUM(A1:A2)'), `"'=SUM(A1:A2)"`);
    assert.equal(csvEscape('+12345'), `"'+12345"`);
    assert.equal(csvEscape('@cmd'), `"'@cmd"`);
    assert.equal(csvEscape('Normal "Cafe"'), `"Normal ""Cafe"""`);
  });
});

describe('robots.txt & HTML JSON-LD crawler extraction', () => {
  it('parses robots.txt rules with Allow/Disallow precedence', () => {
    const robots = `
      User-agent: *
      Disallow: /admin/
      Disallow: /private
      Allow: /private/public
    `;
    const rules = parseRobotsTxt(robots);
    assert.equal(isAllowedByRobots(rules, '/menu'), true);
    assert.equal(isAllowedByRobots(rules, '/admin/panel'), false);
    assert.equal(isAllowedByRobots(rules, '/private/secret'), false);
    assert.equal(isAllowedByRobots(rules, '/private/public/page'), true);
  });

  it('extracts rating, phone, email, WhatsApp, products, hours & description from HTML', () => {
    const html = `
      <!doctype html>
      <html>
        <head>
          <meta name="description" content="Fresh homestyle South Indian tiffin meals and filter coffee for students and offices." />
          <meta property="og:image" content="/assets/banner.jpg" />
          <script type="application/ld+json">
            {
              "@context": "https://schema.org",
              "@type": "Restaurant",
              "name": "Sri Annapurna Mess",
              "telephone": "+91 98765 43210",
              "email": "hello@annapurnamess.in",
              "priceRange": "$",
              "openingHours": "Mo-Su 07:30-22:00",
              "servesCuisine": ["South Indian", "Tiffin"],
              "aggregateRating": {
                "@type": "AggregateRating",
                "ratingValue": "4.6",
                "reviewCount": "148",
                "bestRating": "5"
              },
              "hasMenu": {
                "@type": "Menu",
                "hasMenuSection": [
                  {
                    "@type": "MenuSection",
                    "hasMenuItem": [
                      { "@type": "MenuItem", "name": "Masala Dosa" },
                      { "@type": "MenuItem", "name": "Unlimited Veg Thali" }
                    ]
                  }
                ]
              }
            }
          </script>
        </head>
        <body>
          <a href="https://wa.me/919876543210">WhatsApp</a>
          <div class="menu-list">
            <h3>Idli Vada Combo</h3>
          </div>
        </body>
      </html>
    `;

    const extracted = extractPageData(html, 'https://annapurnamess.in/');
    assert.equal(extracted.rating, 4.6);
    assert.equal(extracted.ratingSource, 'schema.org');
    assert.equal(extracted.reviewCount, 148);
    assert.equal(extracted.phone, '+91 98765 43210');
    assert.equal(extracted.email, 'hello@annapurnamess.in');
    assert.equal(extracted.whatsapp, 'https://wa.me/919876543210');
    assert.equal(extracted.imageUrl, 'https://annapurnamess.in/assets/banner.jpg');
    assert.ok(extracted.products.includes('Masala Dosa'));
    assert.ok(extracted.products.includes('Unlimited Veg Thali'));
    assert.ok(extracted.products.includes('Idli Vada Combo'));
  });
});

describe('Classification, persona tagging & CSV export', () => {
  it('classifies food, stay, and water tags accurately', () => {
    assert.equal(classifyOsmTags({ amenity: 'cafe', cuisine: 'coffee;sandwich' }).category, 'food');
    assert.equal(classifyOsmTags({ tourism: 'hostel', name: 'Zostel' }).category, 'stay');
    assert.equal(classifyOsmTags({ amenity: 'drinking_water' }).category, 'water');
    assert.equal(classifyOsmTags({ shop: 'water', name: 'Aqua RO Plant' }).subtype, 'water_shop');
    assert.equal(classifyOsmTags({ amenity: 'parking' }), null);
  });

  it('normalizes phones and computes completeness & personas', () => {
    assert.equal(normalizePhone('tel:+91 80 4123 4567;+91 9999999999'), '+91 80 4123 4567');
    assert.equal(normalizePhone('123'), null);

    const place = {
      name: 'Campus Hostel & PG',
      category: 'stay',
      subtype: 'hostel',
      subtypeLabel: 'Hostel',
      distanceM: 400,
      address: '12th Main Road',
      phone: '+91 9876543210',
      openingHours: '24/7',
      website: 'https://example.com',
      rating: 4.3,
      products: ['Shared Dorm Beds'],
      attributes: { wifi: true, parking: true },
    };
    const { personas } = computePersonas(place);
    assert.ok(personas.includes('student'));
    assert.ok(personas.includes('traveller'));
    assert.ok(computeCompleteness(place) >= 90);

    const csv = formatPlacesCsv([{ ...place, direction: 'NE', ratingSource: 'schema.org', sources: ['OpenStreetMap'] }]);
    assert.ok(csv.includes('Campus Hostel & PG'));
    assert.ok(csv.includes('Shared Dorm Beds'));
  });
});

describe('SQLite persistence (node:sqlite)', () => {
  it('saves, queries, reviews, bookmarks, and deletes cleanly in memory', () => {
    const db = new RadiusDatabase(':memory:');
    try {
      const samplePlace = {
        uid: 'osm_node_123',
        name: 'Clean RO Water Point',
        category: 'water',
        subtype: 'drinking_water',
        subtypeLabel: 'Drinking Water Station',
        lat: 12.9355,
        lon: 77.6248,
        distanceM: 150,
        direction: 'N',
        address: 'Main Cross Road',
        phone: null,
        rating: null,
        products: ['Drinking Water Refill'],
        attributes: { fee: false },
        personas: ['student', 'office', 'traveller'],
        sources: ['OpenStreetMap'],
        completenessScore: 55,
      };

      const { searchId } = db.saveSearchAndPlaces(
        {
          query: 'Koramangala',
          displayName: 'Koramangala, Bengaluru',
          shortName: 'Koramangala, Bengaluru',
          lat: 12.9352,
          lon: 77.6245,
          radiusM: 3000,
          crawlStats: { elapsedMs: 1200 },
        },
        [samplePlace]
      );

      const recent = db.findRecentSearchByQuery('  koramangala ', 3000, 60);
      assert.ok(recent);
      assert.equal(recent.search.id, searchId);
      assert.equal(recent.places.length, 1);

      const rev = db.addLocalReview({
        placeUid: 'osm_node_123',
        rating: 5,
        author: 'Riya',
        note: 'Clean cold water near bus stop',
      });
      assert.equal(rev.summary.localRatingAvg, 5);

      const afterRev = db.getSearchById(searchId);
      assert.equal(afterRev.places[0].localReviewCount, 1);
      assert.equal(afterRev.places[0].localReviews[0].author, 'Riya');

      db.saveBookmark(samplePlace);
      assert.equal(db.listBookmarks().length, 1);
      assert.equal(db.listBookmarks()[0].localRatingAvg, 5);

      db.removeBookmark('osm_node_123');
      assert.equal(db.listBookmarks().length, 0);

      assert.equal(db.deleteSearch(searchId), true);
      assert.equal(db.getSearchById(searchId), null);
    } finally {
      db.close();
    }
  });
});
