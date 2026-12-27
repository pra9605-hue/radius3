import { CheckCircle2, Database, KeyRound, ShieldCheck, X } from 'lucide-react';
import { useEffect } from 'react';

export default function SettingsModal({ open, config, onClose }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const providers = config?.providers || {};

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-[#14201C]/45 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Data sources and settings"
        className="relative w-full max-w-lg rounded-2xl border border-[#E2E6E1] bg-white p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-extrabold text-[#14201C]">
              Data Sources &amp; Crawler Status
            </h2>
            <p className="mt-0.5 text-xs text-[#54645E]">
              Live 3 km discovery configuration, honesty policy, and local storage stats.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-xl border border-[#E2E6E1] p-1.5 text-[#54645E] hover:bg-[#F6F7F4]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-2.5">
          {Object.entries(providers).map(([key, info]) => (
            <div
              key={key}
              className="flex items-center justify-between gap-3 rounded-xl border border-[#E6EBE6] bg-[#FAFBF9] px-3.5 py-2.5 text-xs"
            >
              <span className="font-medium text-[#14201C]">{info.label}</span>
              <span
                className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  info.active
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                <CheckCircle2 className="h-3 w-3" />
                {info.active ? 'Active' : 'Optional'}
              </span>
            </div>
          ))}
        </div>

        {!config?.staticMode && !providers.googlePlaces?.active && (
          <div className="mt-4 rounded-xl border border-indigo-100 bg-indigo-50/70 p-3.5 text-xs text-indigo-900">
            <div className="flex items-center gap-1.5 font-bold">
              <KeyRound className="h-4 w-4" />
              Want live Google star ratings &amp; more phone numbers?
            </div>
            <p className="mt-1 leading-relaxed text-indigo-800/90">
              Radius3 never fabricates ratings. Add{' '}
              <code className="rounded bg-white px-1 py-0.5 font-mono text-[11px]">
                GOOGLE_PLACES_API_KEY
              </code>{' '}
              in your local <code className="rounded bg-white px-1 py-0.5 font-mono text-[11px]">.env</code>{' '}
              file and restart the server to automatically blend official Google Places API (New)
              ratings, reviews, and contact numbers into every 3 km search.
            </p>
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl border border-[#E6EBE6] bg-[#F8FAF7] p-3">
            <div className="flex items-center gap-1.5 font-bold text-[#14201C]">
              <ShieldCheck className="h-4 w-4 text-emerald-600" /> Politeness &amp; Safety
            </div>
            <p className="mt-1 leading-relaxed text-[#54645E]">
              {config?.staticMode
                ? 'Hosted on GitHub Pages in zero-key static browser mode using live OpenStreetMap APIs. Full HTML crawling & Google Places run in the Node backend.'
                : 'Respects robots.txt, blocks private/local IPs (SSRF safe), enforces timeouts, and never bypasses CAPTCHAs.'}
            </p>
          </div>
          <div className="rounded-xl border border-[#E6EBE6] bg-[#F8FAF7] p-3">
            <div className="flex items-center gap-1.5 font-bold text-[#14201C]">
              <Database className="h-4 w-4 text-[#2B59C3]" /> {config?.staticMode ? 'Browser Storage Cache' : 'Local SQLite Cache'}
            </div>
            <p className="mt-1 leading-relaxed text-[#54645E]">
              {config?.stats?.searches || 0} searches · {config?.stats?.places || 0} places ·{' '}
              {config?.stats?.reviews || 0} local notes · TTL {config?.cacheTtlMinutes || 60}m.
            </p>
          </div>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-[#14201C] px-4 py-2 text-xs font-bold text-white hover:bg-[#243832]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
