# Radius3 — 3 km Food, Stay & Water Explorer

**Live Preview (GitHub Pages):** https://pra9605-hue.github.io/radius3/

A full-stack web application that accepts a location query, runs a live **3 km radius discovery & polite web crawler**, and organizes **Food**, **Stay**, and **Water** places with contact numbers, ratings, locations, products/offerings, opening hours, and suitability tags for **Students**, **Office Workers**, and **Travellers**.

> **Hosting Modes:**
> - **GitHub Pages (Static Browser Mode):** Queries OpenStreetMap Nominatim + Overpass API (3 mirrors) directly from the browser, and stores history, shortlist bookmarks, and local notes in `localStorage`. *(Third-party website HTML crawling and optional Google Places API server keys require running the Node backend below.)*
> - **Full-Stack Server Mode (`npm start`):** Adds the polite SSRF-safe `robots.txt` HTML/JSON-LD website crawler, SQLite persistence (`data/radius3.sqlite`), and optional server-side Google Places API (New) integration.

## Quick Start

```bash
npm install
npm run build
npm start
```

Open **http://127.0.0.1:3001** in your browser.

For development with hot reload:

```bash
npm run dev
```

*(Runs the Express API on `http://127.0.0.1:3001` and Vite dev server on `http://127.0.0.1:5173`.)*

## Tests

```bash
npm test
```

Runs `node:test` unit tests covering Haversine/3 km radius math, coordinate parsing, SSRF/IP defenses, `robots.txt` parsing, Cheerio JSON-LD/phone/menu extraction, persona classification, CSV formula-injection escaping, and `node:sqlite` persistence.

## Optional Google Places API Enrichment

Radius3 works live out-of-the-box with **zero API keys** using OpenStreetMap Nominatim + Overpass API (with 3-mirror failover) + a polite SSRF-safe website crawler.

To blend official Google star ratings, review counts, phone numbers, and opening hours:

1. Copy `.env.example` to `.env`.
2. Set `GOOGLE_PLACES_API_KEY=your_key`.
3. Restart the server (`npm start`).

Radius3 never fabricates ratings — external ratings are sourced only from Schema.org `AggregateRating`, official Google Places API, or user-submitted local community notes stored separately in SQLite (`data/radius3.sqlite`).

## Architecture & Plan

See [PLAN.md](./PLAN.md) for the complete data pipeline, API endpoints, security rules, and verification checklist.
