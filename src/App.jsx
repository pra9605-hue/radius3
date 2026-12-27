import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import CrawlProgress from './components/CrawlProgress';
import FilterBar from './components/FilterBar';
import Header from './components/Header';
import HistoryBar from './components/HistoryBar';
import MapView from './components/MapView';
import PlaceCard from './components/PlaceCard';
import PlaceDrawer from './components/PlaceDrawer';
import ResultsTable from './components/ResultsTable';
import SearchHero from './components/SearchHero';
import SettingsModal from './components/SettingsModal';
import ShortlistDrawer from './components/ShortlistDrawer';
import SummaryStats from './components/SummaryStats';
import { downloadJson, downloadPlacesCsv } from './utils/format';
import {
  IS_STATIC_HOST,
  addStaticReview,
  deleteStaticSearch,
  getStaticConfig,
  getStaticSearchById,
  listStaticBookmarks,
  listStaticHistory,
  removeStaticBookmark,
  reverseGeocodeBrowser,
  runStaticCrawl,
  saveStaticBookmark,
} from './utils/staticMode';

const DEFAULT_FILTERS = {
  category: 'all',
  persona: 'all',
  maxDistanceM: 3000,
  keyword: '',
  hasPhone: false,
  hasRating: false,
  hasWebsite: false,
  freeOnly: false,
  sort: 'distance',
};

export default function App() {
  const [query, setQuery] = useState('');
  const [config, setConfig] = useState(null);
  const [history, setHistory] = useState([]);
  const [bookmarks, setBookmarks] = useState([]);
  const [activeSearch, setActiveSearch] = useState(null);
  const [places, setPlaces] = useState([]);
  const [cached, setCached] = useState(false);

  const [isCrawling, setIsCrawling] = useState(false);
  const [crawlStage, setCrawlStage] = useState('idle');
  const [crawlPercent, setCrawlPercent] = useState(0);
  const [crawlLogs, setCrawlLogs] = useState([]);
  const [crawlError, setCrawlError] = useState('');

  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [viewMode, setViewMode] = useState('split');
  const [selectedUid, setSelectedUid] = useState(null);
  const [drawerPlaceUid, setDrawerPlaceUid] = useState(null);
  const [visibleLimit, setVisibleLimit] = useState(36);

  const [showHistory, setShowHistory] = useState(false);
  const [showShortlist, setShowShortlist] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [locating, setLocating] = useState(false);
  const [toast, setToast] = useState('');

  const eventSourceRef = useRef(null);

  const notify = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? '' : prev));
    }, 2800);
  }, []);

  const refreshMeta = useCallback(async () => {
    if (IS_STATIC_HOST) {
      setConfig(getStaticConfig());
      setHistory(listStaticHistory());
      setBookmarks(listStaticBookmarks());
      return;
    }
    try {
      const [cfgRes, histRes, bmRes] = await Promise.all([
        fetch('/api/config'),
        fetch('/api/history?limit=15'),
        fetch('/api/bookmarks'),
      ]);
      if (cfgRes.ok) setConfig(await cfgRes.json());
      if (histRes.ok) {
        const d = await histRes.json();
        setHistory(d.searches || []);
      }
      if (bmRes.ok) {
        const d = await bmRes.json();
        setBookmarks(d.bookmarks || []);
      }
    } catch {
      // Initial server check silently ignored if unreachable yet
    }
  }, []);

  useEffect(() => {
    refreshMeta();
    return () => {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }
    };
  }, [refreshMeta]);

  const bookmarkSet = useMemo(() => new Set(bookmarks.map((b) => b.uid)), [bookmarks]);

  const startCrawl = useCallback(
    (rawQuery, forceRefresh = false) => {
      const trimmed = (rawQuery || '').trim();
      if (!trimmed) return;

      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }

      setQuery(trimmed);
      setIsCrawling(true);
      setCrawlStage('geocoding');
      setCrawlPercent(6);
      setCrawlLogs([{ elapsedMs: 0, message: `Starting 3 km crawl for "${trimmed}"...` }]);
      setCrawlError('');
      setShowHistory(false);
      setVisibleLimit(36);
      setSelectedUid(null);

      if (IS_STATIC_HOST) {
        runStaticCrawl(
          trimmed,
          { radiusM: 3000, forceRefresh },
          (payload) => {
            if (payload.stage) setCrawlStage(payload.stage);
            if (typeof payload.percent === 'number') setCrawlPercent(payload.percent);
            setCrawlLogs((prev) => [...prev.slice(-80), payload]);
          }
        )
          .then((payload) => {
            setActiveSearch(payload.search);
            setPlaces(payload.places || []);
            setCached(Boolean(payload.cached));
            setCrawlStage('complete');
            setCrawlPercent(100);
            setFilters(DEFAULT_FILTERS);
            refreshMeta();
          })
          .catch((err) => {
            setCrawlError(err.message || 'Live OpenStreetMap search failed.');
          })
          .finally(() => {
            setIsCrawling(false);
          });
        return;
      }

      const url = `/api/crawl/stream?q=${encodeURIComponent(trimmed)}&radius=3000&refresh=${forceRefresh ? '1' : '0'}`;
      const es = new EventSource(url);
      eventSourceRef.current = es;

      es.addEventListener('progress', (event) => {
        try {
          const payload = JSON.parse(event.data);
          if (payload.stage) setCrawlStage(payload.stage);
          if (typeof payload.percent === 'number') setCrawlPercent(payload.percent);
          setCrawlLogs((prev) => [...prev.slice(-80), payload]);
        } catch {
          // Ignore malformed event
        }
      });

      es.addEventListener('complete', (event) => {
        try {
          const payload = JSON.parse(event.data);
          setActiveSearch(payload.search);
          setPlaces(payload.places || []);
          setCached(Boolean(payload.cached));
          setCrawlStage('complete');
          setCrawlPercent(100);
          setFilters(DEFAULT_FILTERS);
          refreshMeta();
        } catch {
          setCrawlError('Failed to parse crawl completion payload.');
        } finally {
          setIsCrawling(false);
          es.close();
          eventSourceRef.current = null;
        }
      });

      es.addEventListener('error_event', (event) => {
        try {
          const payload = JSON.parse(event.data);
          setCrawlError(payload.message || 'Crawl failed.');
        } catch {
          setCrawlError('Crawl failed unexpectedly.');
        } finally {
          setIsCrawling(false);
          es.close();
          eventSourceRef.current = null;
        }
      });

      es.onerror = () => {
        if (es.readyState === EventSource.CLOSED) return;
        setCrawlError('Connection lost to the crawler API. Make sure the backend server is running.');
        setIsCrawling(false);
        es.close();
        eventSourceRef.current = null;
      };
    },
    [refreshMeta]
  );

  const openCachedSearch = useCallback(
    async (searchId) => {
      try {
        const data = IS_STATIC_HOST
          ? getStaticSearchById(searchId)
          : await (async () => {
              const res = await fetch(`/api/results/${searchId}`);
              if (!res.ok) throw new Error('Search not found.');
              return res.json();
            })();
        if (!data) throw new Error('Search not found.');
        setActiveSearch(data.search);
        setPlaces(data.places || []);
        setQuery(data.search.query);
        setCached(true);
        setCrawlStage('complete');
        setCrawlPercent(100);
        setCrawlError('');
        setCrawlLogs([
          {
            elapsedMs: data.search.crawlStats?.elapsedMs || 0,
            message: `Opened saved 3 km search for ${data.search.shortName} (${data.places.length} places).`,
          },
        ]);
        setFilters(DEFAULT_FILTERS);
        setVisibleLimit(36);
        setSelectedUid(null);
        setShowHistory(false);
      } catch (err) {
        notify(err.message || 'Could not load search.');
      }
    },
    [notify]
  );

  const deleteCachedSearch = useCallback(
    async (searchId) => {
      try {
        if (IS_STATIC_HOST) {
          deleteStaticSearch(searchId);
        } else {
          const res = await fetch(`/api/history/${searchId}`, { method: 'DELETE' });
          if (!res.ok) throw new Error('Failed to delete search');
        }
        setHistory((prev) => prev.filter((s) => s.id !== searchId));
        if (activeSearch?.id === searchId) {
          setActiveSearch(null);
          setPlaces([]);
          setCrawlLogs([]);
        }
        notify('Removed from search history.');
      } catch {
        notify('Could not delete search.');
      }
    },
    [activeSearch?.id, notify]
  );

  const handleUseCurrentLocation = useCallback(() => {
    if (!navigator.geolocation) {
      notify('Geolocation is not supported in this browser.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        try {
          if (IS_STATIC_HOST) {
            const loc = await reverseGeocodeBrowser(lat, lon);
            setQuery(loc.shortName || `${lat.toFixed(5)}, ${lon.toFixed(5)}`);
            startCrawl(`${lat.toFixed(5)}, ${lon.toFixed(5)}`, false);
          } else {
            const res = await fetch(`/api/reverse?lat=${lat}&lon=${lon}`);
            if (res.ok) {
              const loc = await res.json();
              setQuery(loc.shortName || `${lat.toFixed(5)}, ${lon.toFixed(5)}`);
              startCrawl(`${lat.toFixed(5)}, ${lon.toFixed(5)}`, false);
            } else {
              const coordStr = `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
              setQuery(coordStr);
              startCrawl(coordStr, false);
            }
          }
        } catch {
          const coordStr = `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
          setQuery(coordStr);
          startCrawl(coordStr, false);
        } finally {
          setLocating(false);
        }
      },
      () => {
        setLocating(false);
        notify('Location permission denied. Type a location manually instead.');
      },
      { timeout: 10000 }
    );
  }, [notify, startCrawl]);

  const handleToggleBookmark = useCallback(
    async (place) => {
      const exists = bookmarkSet.has(place.uid);
      if (exists) {
        setBookmarks((prev) => prev.filter((b) => b.uid !== place.uid));
        if (IS_STATIC_HOST) {
          removeStaticBookmark(place.uid);
          notify(`Removed "${place.name}" from saved shortlist.`);
          return;
        }
        try {
          const res = await fetch(`/api/bookmarks/${encodeURIComponent(place.uid)}`, {
            method: 'DELETE',
          });
          if (!res.ok) throw new Error();
          notify(`Removed "${place.name}" from saved shortlist.`);
        } catch {
          setBookmarks((prev) => [place, ...prev]);
          notify('Could not update saved shortlist.');
        }
      } else {
        setBookmarks((prev) => [place, ...prev]);
        if (IS_STATIC_HOST) {
          saveStaticBookmark(place);
          notify(`Saved "${place.name}" to shortlist.`);
          return;
        }
        try {
          const res = await fetch('/api/bookmarks', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ place }),
          });
          if (!res.ok) throw new Error();
          notify(`Saved "${place.name}" to shortlist.`);
        } catch {
          setBookmarks((prev) => prev.filter((b) => b.uid !== place.uid));
          notify('Could not save place.');
        }
      }
    },
    [bookmarkSet, notify]
  );

  const handleRemoveBookmark = useCallback(
    async (uid) => {
      const target = bookmarks.find((b) => b.uid === uid);
      setBookmarks((prev) => prev.filter((b) => b.uid !== uid));
      if (IS_STATIC_HOST) {
        removeStaticBookmark(uid);
        return;
      }
      try {
        const res = await fetch(`/api/bookmarks/${encodeURIComponent(uid)}`, { method: 'DELETE' });
        if (!res.ok) throw new Error();
      } catch {
        if (target) setBookmarks((prev) => [target, ...prev]);
        notify('Could not remove bookmark.');
      }
    },
    [bookmarks, notify]
  );

  const handleSubmitReview = useCallback(
    async (placeUid, payload) => {
      let data;
      if (IS_STATIC_HOST) {
        data = addStaticReview(placeUid, payload);
      } else {
        const res = await fetch(`/api/places/${encodeURIComponent(placeUid)}/reviews`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to save review');
      }

      const updateOne = (p) =>
        p.uid === placeUid
          ? {
              ...p,
              localRatingAvg: data.summary.localRatingAvg,
              localReviewCount: data.summary.localReviewCount,
              localReviews: data.summary.localReviews,
            }
          : p;

      setPlaces((prev) => prev.map(updateOne));
      setBookmarks((prev) => prev.map(updateOne));
      refreshMeta();
    },
    [refreshMeta]
  );

  const updateFilters = useCallback((patch) => {
    setFilters((prev) => ({ ...prev, ...patch }));
    setVisibleLimit(36);
  }, []);

  const filteredPlaces = useMemo(() => {
    const kw = filters.keyword.trim().toLowerCase();
    const list = places.filter((p) => {
      if (filters.category !== 'all' && p.category !== filters.category) return false;
      if (filters.persona !== 'all' && !(p.personas || []).includes(filters.persona)) return false;
      if (p.distanceM > filters.maxDistanceM) return false;
      if (filters.hasPhone && !p.phone) return false;
      if (filters.hasRating && p.rating === null && p.localRatingAvg === null) return false;
      if (filters.hasWebsite && !p.website) return false;
      if (filters.freeOnly && !(p.category === 'water' && p.attributes?.fee === false)) return false;
      if (kw) {
        const hay = `${p.name} ${p.subtypeLabel} ${p.address || ''} ${(p.products || []).join(' ')} ${p.description || ''} ${p.phone || ''}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (filters.sort === 'rating') {
        const ra = a.rating ?? a.localRatingAvg ?? -1;
        const rb = b.rating ?? b.localRatingAvg ?? -1;
        if (rb !== ra) return rb - ra;
        return a.distanceM - b.distanceM;
      }
      if (filters.sort === 'completeness') {
        if ((b.completenessScore || 0) !== (a.completenessScore || 0)) {
          return (b.completenessScore || 0) - (a.completenessScore || 0);
        }
        return a.distanceM - b.distanceM;
      }
      if (filters.sort === 'name') {
        return a.name.localeCompare(b.name);
      }
      return a.distanceM - b.distanceM;
    });

    return list;
  }, [places, filters]);

  const drawerPlace = useMemo(() => {
    if (!drawerPlaceUid) return null;
    return (
      places.find((p) => p.uid === drawerPlaceUid) ||
      bookmarks.find((b) => b.uid === drawerPlaceUid) ||
      null
    );
  }, [drawerPlaceUid, places, bookmarks]);

  const hasResultsContext = Boolean(activeSearch || isCrawling || crawlError);
  const visibleSlice = filteredPlaces.slice(0, visibleLimit);

  const handleExportCsv = () => {
    const slug = (activeSearch?.shortName || 'radius3').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadPlacesCsv(filteredPlaces, `radius3-${slug}.csv`);
    notify(`Exported ${filteredPlaces.length} places to CSV.`);
  };

  const handleExportJson = () => {
    const slug = (activeSearch?.shortName || 'radius3').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadJson({ search: activeSearch, places: filteredPlaces }, `radius3-${slug}.json`);
    notify(`Exported ${filteredPlaces.length} places to JSON.`);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#F6F7F4] text-[#14201C]">
      <Header
        bookmarkCount={bookmarks.length}
        historyCount={history.length}
        googleActive={Boolean(config?.providers?.googlePlaces?.active)}
        staticMode={IS_STATIC_HOST}
        showHistory={showHistory}
        onToggleHistory={() => setShowHistory((v) => !v)}
        onOpenShortlist={() => setShowShortlist(true)}
        onOpenSettings={() => setShowSettings(true)}
        onGoHome={() => {
          if (eventSourceRef.current) {
            eventSourceRef.current.close();
            eventSourceRef.current = null;
          }
          setIsCrawling(false);
          setActiveSearch(null);
          setPlaces([]);
          setCrawlLogs([]);
          setCrawlError('');
          setShowHistory(false);
        }}
      />

      {showHistory && (
        <HistoryBar
          searches={history}
          activeId={activeSearch?.id}
          onOpenSearch={openCachedSearch}
          onDeleteSearch={deleteCachedSearch}
        />
      )}

      <main className="flex-1">
        <SearchHero
          query={query}
          onQueryChange={setQuery}
          onSearch={startCrawl}
          onUseCurrentLocation={handleUseCurrentLocation}
          locating={locating}
          isCrawling={isCrawling}
          compact={hasResultsContext}
          activeSearch={activeSearch}
          cached={cached}
          onRefreshLive={() => activeSearch && startCrawl(activeSearch.query, true)}
        />

        {hasResultsContext && (
          <CrawlProgress
            isCrawling={isCrawling}
            stage={crawlStage}
            percent={crawlPercent}
            logs={crawlLogs}
            error={crawlError}
            stats={activeSearch?.crawlStats}
          />
        )}

        {activeSearch && places.length > 0 && (
          <>
            <SummaryStats
              places={places}
              activeCategory={filters.category}
              onSelectCategory={(cat) => updateFilters({ category: cat })}
            />

            <FilterBar
              filters={filters}
              onUpdate={updateFilters}
              onReset={() => setFilters(DEFAULT_FILTERS)}
              filteredCount={filteredPlaces.length}
              totalCount={places.length}
              viewMode={viewMode}
              onViewModeChange={setViewMode}
              onExportCsv={handleExportCsv}
              onExportJson={handleExportJson}
            />

            <section className="mx-auto max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
              {filteredPlaces.length === 0 ? (
                <div className="rounded-2xl border border-[#E2E6E1] bg-white p-12 text-center">
                  <p className="font-display text-base font-bold text-[#14201C]">
                    No places match the current filters
                  </p>
                  <p className="mt-1 text-xs text-[#6B7A74]">
                    Try expanding distance to 3 km or clearing one of your filter toggles.
                  </p>
                  <button
                    type="button"
                    onClick={() => setFilters(DEFAULT_FILTERS)}
                    className="mt-4 rounded-xl bg-[#14201C] px-4 py-2 text-xs font-bold text-white hover:bg-[#243832]"
                  >
                    Reset filters
                  </button>
                </div>
              ) : viewMode === 'table' ? (
                <ResultsTable
                  places={filteredPlaces}
                  origin={activeSearch}
                  bookmarks={bookmarkSet}
                  onSelectPlace={(p) => {
                    setSelectedUid(p.uid);
                    setDrawerPlaceUid(p.uid);
                  }}
                  onToggleBookmark={handleToggleBookmark}
                />
              ) : viewMode === 'cards' ? (
                <>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {visibleSlice.map((place) => (
                      <PlaceCard
                        key={place.uid}
                        place={place}
                        origin={activeSearch}
                        isSelected={selectedUid === place.uid}
                        isBookmarked={bookmarkSet.has(place.uid)}
                        onSelect={(p) => {
                          setSelectedUid(p.uid);
                          setDrawerPlaceUid(p.uid);
                        }}
                        onLocate={(p) => {
                          setSelectedUid(p.uid);
                          setViewMode('split');
                        }}
                        onToggleBookmark={handleToggleBookmark}
                      />
                    ))}
                  </div>
                  {filteredPlaces.length > visibleLimit && (
                    <div className="mt-6 text-center">
                      <button
                        type="button"
                        onClick={() => setVisibleLimit((n) => n + 48)}
                        className="rounded-xl border border-[#D6DDD6] bg-white px-5 py-2.5 text-xs font-bold text-[#14201C] shadow-xs transition hover:bg-[#F6F7F4]"
                      >
                        Load more ({filteredPlaces.length - visibleLimit} remaining)
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                  <div className="order-2 space-y-3 lg:order-1 lg:col-span-5 lg:max-h-[680px] lg:overflow-y-auto lg:pr-1 thin-scroll">
                    {visibleSlice.map((place) => (
                      <PlaceCard
                        key={place.uid}
                        place={place}
                        origin={activeSearch}
                        isSelected={selectedUid === place.uid}
                        isBookmarked={bookmarkSet.has(place.uid)}
                        onSelect={(p) => {
                          setSelectedUid(p.uid);
                          setDrawerPlaceUid(p.uid);
                        }}
                        onLocate={(p) => setSelectedUid(p.uid)}
                        onToggleBookmark={handleToggleBookmark}
                      />
                    ))}
                    {filteredPlaces.length > visibleLimit && (
                      <button
                        type="button"
                        onClick={() => setVisibleLimit((n) => n + 36)}
                        className="w-full rounded-xl border border-[#D6DDD6] bg-white py-2.5 text-xs font-bold text-[#14201C] hover:bg-[#F6F7F4]"
                      >
                        Load more ({filteredPlaces.length - visibleLimit} remaining)
                      </button>
                    )}
                  </div>
                  <div className="order-1 lg:order-2 lg:col-span-7 lg:sticky lg:top-20 lg:self-start">
                    <MapView
                      center={activeSearch}
                      radiusM={activeSearch.radiusM || 3000}
                      places={filteredPlaces}
                      selectedUid={selectedUid}
                      onHighlightUid={(uid) => setSelectedUid(uid)}
                      onSelectPlace={(p) => {
                        setSelectedUid(p.uid);
                        setDrawerPlaceUid(p.uid);
                      }}
                      className="h-[360px] lg:h-[680px]"
                    />
                  </div>
                </div>
              )}
            </section>
          </>
        )}

        {activeSearch && places.length === 0 && !isCrawling && (
          <div className="mx-auto max-w-2xl px-4 py-12 text-center">
            <div className="rounded-2xl border border-[#E2E6E1] bg-white p-8">
              <p className="font-display text-base font-bold text-[#14201C]">
                No mapped Food, Stay, or Water listings found inside 3 km
              </p>
              <p className="mt-2 text-xs text-[#6B7A74]">
                Try a nearby major neighborhood or town center, or configure Google Places API in
                settings to supplement sparse map areas.
              </p>
            </div>
          </div>
        )}
      </main>

      <footer className="mt-auto border-t border-[#E2E6E1] bg-white py-5 text-center text-xs text-[#6B7A74]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 sm:px-6 lg:px-8">
          <p>
            <strong className="font-semibold text-[#14201C]">Radius3</strong> — Live 3 km Food, Stay
            &amp; Water Explorer for Students, Office Workers &amp; Travellers.
          </p>
          <p>
            Map data &copy;{' '}
            <a
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-[#14201C]"
            >
              OpenStreetMap contributors
            </a>{' '}
            · Polite <code className="font-mono text-[11px]">robots.txt</code> crawler
          </p>
        </div>
      </footer>

      <PlaceDrawer
        place={drawerPlace}
        origin={activeSearch}
        isBookmarked={drawerPlace ? bookmarkSet.has(drawerPlace.uid) : false}
        onClose={() => setDrawerPlaceUid(null)}
        onToggleBookmark={handleToggleBookmark}
        onSubmitReview={handleSubmitReview}
      />

      <ShortlistDrawer
        open={showShortlist}
        bookmarks={bookmarks}
        onClose={() => setShowShortlist(false)}
        onRemove={handleRemoveBookmark}
        onSelectPlace={(p) => setDrawerPlaceUid(p.uid)}
      />

      <SettingsModal open={showSettings} config={config} onClose={() => setShowSettings(false)} />

      {toast && (
        <div className="fixed bottom-5 left-1/2 z-[60] -translate-x-1/2 rounded-xl bg-[#14201C] px-4 py-2.5 text-xs font-semibold text-white shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
