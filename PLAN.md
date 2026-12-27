# Radius3 — Detailed Build & Verification Plan

A full-stack web application that accepts a location query, runs a live **3 km radius discovery & polite web crawler**, and organizes **Food**, **Stay**, and **Water** places with ratings, contact numbers, locations, products/offerings, opening hours, and persona fit for **Students**, **Office Workers**, and **Travellers**.

---

## Step 1: Skills, Runtime & Dependencies

### Runtime verified
- Node.js `v26.15.0` (includes built-in `node:sqlite` `DatabaseSync` and `node:test`)
- npm `11.21.3`

### Project packages installed
- **Backend & Crawler**: `express`, `cheerio`, `dotenv`
- **Frontend & Visualization**: `react`, `react-dom`, `leaflet`, `lucide-react`
- **Build & Tooling**: `vite`, `@vitejs/plugin-react`, `tailwindcss`, `@tailwindcss/vite`, `concurrently`

### Optional Agent Marketplace Plugins (not auto-installable; offered to user)
- **Google Maps Platform** (`antigravity-plugins-official/plugin/google_maps_platform`) — optional if the user wants Google Places/Maps API skills alongside the built-in optional connector.
- **Firecrawl** (`antigravity-plugins-partners/plugin/firecrawl`) — optional agent-side web crawling MCP.

*(No marketplace plugins are required to build or run Radius3; it runs fully live out-of-the-box with zero API keys.)*

---

## Step 2: Architecture & Detailed Plan

### 2.1 Honest, Live Multi-Stage 3 km Data Pipeline
Instead of fabricating mock ratings or bypassing CAPTCHAs/bot walls, Radius3 uses a real, legal, zero-key-first pipeline with optional official API enrichment:

1. **Location Geocoding (`server/geocoder.js`)**
   - Accepts free-text location info (city, area, landmark, address, PIN/postal code) or direct `lat, lng` coordinates.
   - Resolves coordinates via **OpenStreetMap Nominatim** with compliant `User-Agent`, timeout, and SQLite query cache.
   - Supports **reverse geocoding** for the optional "Use my current location" button inside the search bar.

2. **3 km Radius Discovery (`server/overpass.js`)**
   - Queries **OpenStreetMap Overpass API** using `around:3000,lat,lon` with automatic failover across multiple public Overpass mirror endpoints.
   - Covers 3 structured categories:
     - **Food**: `restaurant`, `cafe`, `fast_food`, `food_court`, `canteen`, `bakery`, `ice_cream`, `biergarten`, `shop=bakery|convenience|deli|coffee|tea|pastry`.
     - **Stay**: `tourism=hostel|hotel|guest_house|motel|apartment|chalet|camp_site`, `building=dormitory`, `amenity=student_accommodation`.
     - **Water**: `amenity=drinking_water`, `amenity=water_point`, `man_made=water_tap`, `shop=water`, `water_well`, `natural=spring`, `vending=water`.
   - Computes exact **Haversine distance**, **compass direction**, **approx walk/drive time**, assembled address, opening hours, cuisines, phone, email, website, fee/free-water tags, Wi-Fi, vegetarian/vegan, wheelchair, AC, and parking metadata.
   - Enforces strict `distanceM <= 3000` filtering and spatial+name deduplication.

3. **Polite, SSRF-Safe Web Crawler (`server/crawler.js` & `server/utils/netSafety.js`)**
   - Visits discovered official venue websites (concurrency-limited, capped at `MAX_CRAWL_SITES`, default 20 per search) to enrich listings with:
     - Schema.org **JSON-LD** (`AggregateRating` → `rating`, `reviewCount`; `telephone`; `priceRange`; `servesCuisine`; `hasMenu`/`MenuItem`; `makesOffer`/`Offer`/`Product`; `amenityFeature`; `description`).
     - Contact info (`tel:` links, sanitized phone patterns, `mailto:` emails, WhatsApp links).
     - Products / menu / room / water service keywords from structured sections, headings, list items, and meta descriptions.
     - Validated OpenGraph image URLs & page descriptions.
   - **Security & politeness**:
     - `http:` / `https:` only.
     - DNS lookup checks every resolved IP to block loopback, RFC1918 private, link-local (`169.254.169.254`), CGNAT, multicast, and IPv6 local addresses.
     - Manual redirect validation (max 3 hops, re-checking IP on every hop).
     - Checks `robots.txt` per origin before fetching.
     - Per-request timeout (`4.5s`) and response size cap (`1.5 MB`).
     - Never attempts to bypass 403/429/CAPTCHA walls — gracefully records status (`enriched`, `no_extra_data`, `robots_disallowed`, `blocked_or_error`, `skipped_cap`).

4. **Optional Official Google Places API (New) Connector (`server/providers/googlePlaces.js`)**
   - Activated only when `GOOGLE_PLACES_API_KEY` is configured in `.env`.
   - Merges live Google star ratings, review counts, phone numbers, websites, price levels, and opening hours within the same 3 km radius, preserving source attribution (`google_places`).

5. **Classification & Persona Tagging (`server/classifier.js`)**
   - Assigns transparent suitability tags (`student`, `office`, `traveller`) based on real attributes (subtype, cuisine, budget/price tags, fee/free water, Wi-Fi, 24/7 or late/early hours, luggage/parking, hostel/dormitory, canteen/tiffin/fast food, etc.) — with visible match reasons!
   - Computes **Completeness Score (0–100)** based on populated fields (phone, hours, website, rating, products, address, email/description).
   - Never fabricates star ratings: `rating` is `null` unless sourced from `schema.org`, `google_places`, or a user's clearly labeled `local_user` review.

6. **SQLite Persistence (`server/db.js`)**
   - Uses built-in `node:sqlite` (`DatabaseSync`) storing `data/radius3.sqlite`:
     - `searches` (query, coordinates, radius, timestamps, summary counts, crawl stats)
     - `places` (normalized venue JSON + indexed category/distance/rating/completeness)
     - `local_reviews` (user-submitted local ratings & notes keyed by `place_uid`)
     - `bookmarks` (shortlisted places synced with UI)
   - Instant reopening of cached searches with an explicit "Refresh Live" option.

### 2.2 Real-Time Streaming API (`server/index.js`)
- `GET /api/health` — server & DB health + mode summary
- `GET /api/config` — active data providers (never exposes API keys), radius & crawl limits
- `GET /api/geocode?q=...` / `GET /api/reverse?lat=...&lon=...` — location lookup helpers
- `GET /api/crawl/stream?q=...&lat=...&lon=...&radius=3000&refresh=0` — **SSE stream** emitting live stages (`geocoding`, `discovering`, `processing`, `crawling`, `google_places`, `complete`, `error`) with per-site crawl telemetry
- `GET /api/history` — recent cached searches
- `GET /api/results/:searchId` — fetch full persisted search + places + merged local reviews
- `DELETE /api/history/:searchId` — remove a cached search
- `POST /api/places/:placeUid/reviews` — submit a local community rating (1–5) & note
- `GET /api/bookmarks` / `POST /api/bookmarks` / `DELETE /api/bookmarks/:placeUid` — shortlist sync
- `GET /api/export/:searchId?format=csv|json` — formula-injection-safe CSV & clean JSON export

### 2.3 Frontend UI (`src/`) — *Civic Atlas / Urban Field Guide* Aesthetic
- Airy warm-porcelain daylight theme (`#F6F7F4`), crisp white cards (`#FFFFFF`), high-contrast slate ink (`#14201C`), distinct semantic accents:
  - Food: Terracotta `#D95D24`
  - Stay: Deep Indigo `#2B59C3`
  - Water: Crisp Teal `#0B828C`
- **Single clear Search button**: Clean hero search bar accepting location info, subtle GPS icon inside the input, and one prominent **`Search 3 km`** button. Quick example location pills below execute real live searches.
- **Live Crawl Progress Panel**: Animated progress bar, stage pills, live counter (`N/M sites crawled`), and expandable crawl log showing every domain crawled, `robots.txt` skips, or errors.
- **Summary KPI Strip**: Total places in 3 km, Food count, Stay count, Water count (with phone/rating coverage stats, clickable to filter).
- **Rich Filter & Organization Bar**: Category tabs, Audience selector (`All`, `Student`, `Office Worker`, `Traveller`), Distance filter (`≤ 0.5 km`, `≤ 1.5 km`, `≤ 3 km` + slider), Attribute toggles (`Has Phone`, `Has Rating`, `Has Products`, `Free Water`, `Has Website`), keyword search within results, Sort selector, View switcher (`Cards`, `Split Map`, `Table`), and `CSV` / `JSON` export buttons.
- **Interactive Leaflet 3 km Map**: Centered pin, dashed 3 km boundary circle, subtle 1 km walkable ring, color-coded markers with popups, bidirectional sync with cards.
- **Place Detail Drawer**: Complete collected details, product/menu list, copyable phone/email/address, Directions links, attributes matrix, crawl provenance (`sources` & timestamp), and Local Community Rating/Note form.
- **Shortlist Drawer**: Saved Food/Stay/Water places across searches with side-by-side comparison and CSV/JSON export.
- **Data Sources Modal**: Explains live providers, optional Google Places API setup, cache statistics, and privacy/politeness policy.

---

## Step 3: Build, Verification & Error-Correction Plan
1. Install all packages cleanly with `npm install`.
2. Build backend modules (`netSafety`, `classifier`, `geocoder`, `overpass`, `crawler`, `googlePlaces`, `db`, `index`).
3. Build frontend components & responsive styling with Leaflet + Lucide + Tailwind v4.
4. Write & run automated unit tests (`npm test`) covering Haversine/3 km filter, SSRF defense, `robots.txt` parser, Cheerio JSON-LD/phone/menu extraction, persona classification, CSV formula escaping, and SQLite persistence.
5. Run production Vite build (`npm run build`) and verify zero build warnings/errors.
6. Start production server locally and run live API smoke tests (including a real 3 km crawl query, SSE stream check, DB persistence, review creation, CSV export).
7. Inspect the live website in a real browser (`browser` subagent) across desktop & mobile viewports: run a real location search, inspect live progress, map pins & 3 km circle, category/persona/distance filters, cards/split/table views, detail drawer, local review form, shortlist drawer, and console errors.
8. Fix any errors or visual/UX issues discovered, re-verify, and present final summary.
