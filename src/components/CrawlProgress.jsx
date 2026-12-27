import { CheckCircle2, ChevronDown, ChevronUp, Loader2, ShieldCheck, Terminal, XCircle } from 'lucide-react';
import { useState } from 'react';

const STAGES = [
  { key: 'geocoding', label: 'Locate' },
  { key: 'discovering', label: 'Scan 3 km' },
  { key: 'crawling', label: 'Crawl Sites' },
  { key: 'complete', label: 'Organized' },
];

function stageIndex(stage) {
  if (stage === 'geocoding') return 0;
  if (stage === 'discovering' || stage === 'processing') return 1;
  if (stage === 'crawling' || stage === 'google_places') return 2;
  if (stage === 'complete') return 3;
  return 0;
}

export default function CrawlProgress({ isCrawling, stage, percent, logs, error, stats }) {
  const [showLogs, setShowLogs] = useState(isCrawling);
  const currentIdx = stageIndex(stage);

  if (!isCrawling && !error && logs.length === 0) return null;

  return (
    <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-6 lg:px-8">
      <div
        className={`rounded-2xl border p-4 shadow-xs transition ${
          error
            ? 'border-rose-200 bg-rose-50/90'
            : isCrawling
              ? 'border-[#D1DCD5] bg-white'
              : 'border-[#DCE5DF] bg-white'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {error ? (
              <XCircle className="h-5 w-5 shrink-0 text-rose-600" />
            ) : isCrawling ? (
              <Loader2 className="h-5 w-5 shrink-0 animate-spin text-[#0B828C]" />
            ) : (
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
            )}

            <div>
              <p className="font-display text-sm font-bold text-[#14201C]">
                {error
                  ? 'Crawl encountered an error'
                  : isCrawling
                    ? `Live 3 km Crawler running (${percent}%)`
                    : `3 km Crawl Complete${stats?.elapsedMs ? ` in ${(stats.elapsedMs / 1000).toFixed(1)}s` : ''}`}
              </p>
              <p className="text-xs text-[#54645E]">
                {error
                  ? error
                  : logs[logs.length - 1]?.message || 'Preparing request...'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!error && (
              <div className="hidden items-center gap-1.5 sm:flex">
                {STAGES.map((st, idx) => {
                  const done = currentIdx > idx || stage === 'complete';
                  const active = currentIdx === idx && isCrawling;
                  return (
                    <span
                      key={st.key}
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${
                        done
                          ? 'bg-emerald-50 text-emerald-700'
                          : active
                            ? 'bg-[#EAF6F7] text-[#086770] ring-1 ring-[#0B828C]/30'
                            : 'bg-[#F2F4F0] text-[#7F8E87]'
                      }`}
                    >
                      {st.label}
                    </span>
                  );
                })}
              </div>
            )}

            {logs.length > 0 && (
              <button
                type="button"
                onClick={() => setShowLogs((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E2E6E1] bg-[#F6F7F4] px-2.5 py-1 text-xs font-semibold text-[#31423C] transition hover:bg-[#EAEDE8]"
              >
                <Terminal className="h-3.5 w-3.5" />
                <span>Log ({logs.length})</span>
                {showLogs ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
            )}
          </div>
        </div>

        {(isCrawling || stage === 'complete') && !error && (
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#ECEFEB]">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                stage === 'complete' ? 'bg-emerald-500' : 'bg-[#0B828C]'
              }`}
              style={{ width: `${Math.min(100, Math.max(4, percent))}%` }}
            />
          </div>
        )}

        {!isCrawling && !error && stats && (
          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#54645E]">
            {stats.staticMode ? (
              <>
                <span className="inline-flex items-center gap-1 font-medium text-[#086770]">
                  <ShieldCheck className="h-3.5 w-3.5" /> Live browser OpenStreetMap mode (GitHub Pages)
                </span>
                <span>Overpass: {stats.overpassEndpoint || 'cached'}</span>
                <span>Website HTML crawling runs in full Node backend mode</span>
              </>
            ) : stats.crawl ? (
              <>
                <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                  <ShieldCheck className="h-3.5 w-3.5" /> robots.txt &amp; SSRF-safe crawler
                </span>
                <span>Overpass: {stats.overpassEndpoint || 'cached'}</span>
                <span>
                  Websites: {stats.crawl.enriched || 0} enriched / {stats.crawl.completed || 0} checked
                  {stats.crawl.blocked ? ` (${stats.crawl.blocked} protected)` : ''}
                  {stats.crawl.robotsDisallowed ? ` (${stats.crawl.robotsDisallowed} robots skip)` : ''}
                </span>
              </>
            ) : null}
          </div>
        )}

        {showLogs && logs.length > 0 && (
          <div className="thin-scroll mt-3 max-h-44 overflow-y-auto rounded-xl border border-[#E6EBE6] bg-[#F8FAF7] p-3 font-mono text-[11px] leading-relaxed text-[#31423C]">
            {logs.map((entry, idx) => (
              <div key={idx} className="flex gap-2 py-0.5">
                <span className="shrink-0 text-[#7F8E87]">
                  {typeof entry.elapsedMs === 'number'
                    ? `${(entry.elapsedMs / 1000).toFixed(1)}s`
                    : '—'}
                </span>
                <span
                  className={
                    entry.level === 'warn' || entry.status === 'blocked_or_challenge'
                      ? 'text-amber-700'
                      : entry.status === 'enriched'
                        ? 'font-medium text-emerald-700'
                        : entry.status === 'error'
                          ? 'text-rose-600'
                          : 'text-[#31423C]'
                  }
                >
                  {entry.message}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
