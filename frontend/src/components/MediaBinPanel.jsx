import { useCallback, useMemo } from 'react';
import { formatTimeShort } from '../utils/timeFormat.js';

/**
 * @param {{
 *   assets: Array<{ id: string; name: string; path: string; durationSec?: number | null }>;
 *   selectedAssetId: string | null;
 *   onSelect: (id: string) => void;
 *   onImport: () => Promise<void> | void;
 *   busy: boolean;
 }} props
 */
export default function MediaBinPanel({ assets, selectedAssetId, onSelect, onImport, busy }) {
  const count = assets.length;
  const selected = useMemo(() => assets.find((a) => a.id === selectedAssetId) ?? null, [assets, selectedAssetId]);

  const onPick = useCallback(() => {
    void onImport?.();
  }, [onImport]);

  return (
    <section className="flex w-[320px] shrink-0 flex-col border-r border-slate-800 bg-slate-950">
      <div className="border-b border-slate-800 px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-400">Media</h2>
          <button
            type="button"
            onClick={onPick}
            disabled={busy}
            className="rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-40"
          >
            Import…
          </button>
        </div>
        <p className="mt-1 text-xs text-slate-500">{count} item(s)</p>
      </div>

      <div className="flex-1 overflow-y-auto p-3">
        {count === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-800 bg-slate-950/60 px-4 py-8 text-center">
            <p className="text-sm font-medium text-slate-300">No media yet</p>
            <p className="mt-1 text-xs text-slate-500">Import videos (and optionally audio) to start.</p>
            <button
              type="button"
              onClick={onPick}
              disabled={busy}
              className="mt-4 rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-40"
            >
              Import files
            </button>
          </div>
        ) : (
          <ul className="space-y-2">
            {assets.map((a) => {
              const active = a.id === selectedAssetId;
              return (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(a.id)}
                    disabled={busy}
                    className={[
                      'w-full rounded-md border px-3 py-2 text-left transition',
                      active ? 'border-indigo-500 bg-indigo-950/40' : 'border-slate-800 bg-slate-950/40 hover:bg-slate-900/60',
                      busy ? 'opacity-60' : '',
                    ].join(' ')}
                    title={a.path}
                  >
                    <p className="truncate text-sm font-medium text-slate-200">{a.name}</p>
                    <p className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span className="truncate">{a.path}</span>
                      <span className="shrink-0 font-mono">
                        {Number.isFinite(Number(a.durationSec)) ? formatTimeShort(Number(a.durationSec)) : '—'}
                      </span>
                    </p>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="border-t border-slate-800 px-4 py-3 text-xs text-slate-500">
        {selected ? (
          <p className="truncate">
            Selected: <span className="text-slate-300">{selected.name}</span>
          </p>
        ) : (
          <p>Selected: —</p>
        )}
      </div>
    </section>
  );
}

