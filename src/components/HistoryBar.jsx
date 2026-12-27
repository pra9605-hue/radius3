import { Clock, Trash2 } from 'lucide-react';
import { formatRelativeTime } from '../utils/format';

export default function HistoryBar({ searches, activeId, onOpenSearch, onDeleteSearch }) {
  if (!searches || searches.length === 0) return null;

  return (
    <div className="border-b border-[#E2E6E1] bg-[#FAFBF9]">
      <div className="mx-auto max-w-7xl px-4 py-3 sm:px-6 lg:px-8">
        <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#6B7A74]">
          <Clock className="h-3.5 w-3.5" />
          Recent 3 km Searches
        </div>
        <div className="thin-scroll flex gap-2.5 overflow-x-auto pb-1">
          {searches.map((item) => {
            const active = activeId === item.id;
            return (
              <div
                key={item.id}
                onClick={() => onOpenSearch(item.id)}
                className={`group flex shrink-0 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-xs transition ${
                  active
                    ? 'border-[#14201C] bg-[#14201C] text-white'
                    : 'border-[#E2E6E1] bg-white text-[#14201C] hover:border-[#C2CCC5]'
                }`}
              >
                <div>
                  <p className="font-bold leading-tight">{item.shortName}</p>
                  <p className={`mt-0.5 text-[10px] ${active ? 'text-white/75' : 'text-[#6B7A74]'}`}>
                    {item.foodCount}F · {item.stayCount}S · {item.waterCount}W ·{' '}
                    {formatRelativeTime(item.createdAt)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteSearch(item.id);
                  }}
                  aria-label={`Delete ${item.shortName}`}
                  className={`rounded-lg p-1 transition ${
                    active
                      ? 'text-white/60 hover:bg-white/15 hover:text-white'
                      : 'text-[#96A39D] hover:bg-rose-50 hover:text-rose-600'
                  }`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
