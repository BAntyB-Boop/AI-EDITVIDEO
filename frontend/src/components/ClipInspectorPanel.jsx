import { useCallback, useMemo, useState } from 'react';
import { formatTimeShort } from '../utils/timeFormat.js';

function toNum(v, fallback) {
  const n = Number.parseFloat(String(v));
  return Number.isFinite(n) ? n : fallback;
}

/**
 * @param {{
 *   selectedItem: any | null;
 *   selectedTrackId: string | null;
 *   assetsById: Record<string, any>;
 *   playheadSec: number;
 *   busy: boolean;
 *   onSelectTrack: (id: string) => void;
 *   tracks: Array<{ id: string; name: string; type: 'video' | 'audio' }>;
 *   onInsertAtPlayhead: () => void;
 *   onUpdateItem: (patch: { timelineStartSec?: number; sourceInSec?: number; sourceOutSec?: number }) => void;
 *   onSplitAtPlayhead: () => void;
 *   onDeleteItem: () => void;
 *   onExportTimeline: () => void;
 *   canExportTimeline: boolean;
 *   error: string | null;
 * }} props
 */
export default function ClipInspectorPanel({
  selectedItem,
  selectedTrackId,
  assetsById,
  playheadSec,
  busy,
  onSelectTrack,
  tracks,
  onInsertAtPlayhead,
  onUpdateItem,
  onSplitAtPlayhead,
  onDeleteItem,
  onExportTimeline,
  canExportTimeline,
  error,
}) {
  const asset = selectedItem ? assetsById[selectedItem.mediaId] : null;

  const [draftStart, setDraftStart] = useState('');
  const [draftIn, setDraftIn] = useState('');
  const [draftOut, setDraftOut] = useState('');

  const canEdit = Boolean(selectedItem);

  useMemo(() => {
    if (!selectedItem) return null;
    setDraftStart(String(selectedItem.timelineStartSec.toFixed(2)));
    setDraftIn(String(selectedItem.sourceInSec.toFixed(2)));
    setDraftOut(String(selectedItem.sourceOutSec.toFixed(2)));
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedItem?.id]);

  const applyTiming = useCallback(() => {
    if (!selectedItem) return;
    const nextStart = toNum(draftStart, selectedItem.timelineStartSec);
    const nextIn = toNum(draftIn, selectedItem.sourceInSec);
    const nextOut = toNum(draftOut, selectedItem.sourceOutSec);
    onUpdateItem({ timelineStartSec: nextStart, sourceInSec: nextIn, sourceOutSec: nextOut });
  }, [draftIn, draftOut, draftStart, onUpdateItem, selectedItem]);

  return (
    <aside className="flex w-[360px] shrink-0 flex-col border-l border-slate-800 bg-slate-900/40">
      <div className="border-b border-slate-800 px-4 py-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-400">Inspector</h2>
        <p className="mt-1 text-xs text-slate-500">
          Playhead: <span className="font-mono text-slate-200">{formatTimeShort(playheadSec)}</span>
        </p>
      </div>

      <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
        <fieldset className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
          <legend className="px-1 text-xs font-medium text-slate-400">Export</legend>
          <button
            type="button"
            onClick={() => void onExportTimeline()}
            disabled={busy || !canExportTimeline}
            className="w-full rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Export timeline (mp4)
          </button>
          <p className="text-[11px] leading-snug text-slate-500">
            Phase 2: renders multi-track overlay to 1280×720 @ 30fps (configurable later).
          </p>
        </fieldset>

        <fieldset className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
          <legend className="px-1 text-xs font-medium text-slate-400">Insert</legend>
          <label className="block text-xs text-slate-500">
            Target track
            <select
              value={selectedTrackId ?? ''}
              disabled={busy}
              onChange={(e) => onSelectTrack(e.target.value)}
              className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-50"
            >
              {tracks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.type})
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => void onInsertAtPlayhead()}
            disabled={busy || !selectedTrackId || tracks.length === 0}
            className="w-full rounded-md bg-indigo-700 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-600 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Insert selected media at playhead
          </button>
          <p className="text-[11px] leading-snug text-slate-500">
            Tip: select a media item in the Media panel first, then insert here.
          </p>
        </fieldset>

        <fieldset className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
          <legend className="px-1 text-xs font-medium text-slate-400">Selected clip</legend>
          {!selectedItem ? (
            <p className="text-xs text-slate-500">No clip selected. Click a block on the timeline.</p>
          ) : (
            <>
              <p className="truncate text-sm font-medium text-slate-200">{asset?.name ?? selectedItem.mediaId}</p>
              <p className="truncate text-[11px] text-slate-500">{asset?.path ?? ''}</p>

              <div className="grid grid-cols-3 gap-2">
                <label className="block text-[11px] text-slate-500">
                  Start (s)
                  <input
                    type="number"
                    step={0.01}
                    value={draftStart}
                    disabled={busy || !canEdit}
                    onChange={(e) => setDraftStart(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-50"
                  />
                </label>
                <label className="block text-[11px] text-slate-500">
                  In (s)
                  <input
                    type="number"
                    step={0.01}
                    value={draftIn}
                    disabled={busy || !canEdit}
                    onChange={(e) => setDraftIn(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-50"
                  />
                </label>
                <label className="block text-[11px] text-slate-500">
                  Out (s)
                  <input
                    type="number"
                    step={0.01}
                    value={draftOut}
                    disabled={busy || !canEdit}
                    onChange={(e) => setDraftOut(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-50"
                  />
                </label>
              </div>

              <button
                type="button"
                onClick={applyTiming}
                disabled={busy || !canEdit}
                className="w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 hover:bg-slate-800 disabled:opacity-40"
              >
                Apply timing
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void onSplitAtPlayhead()}
                  disabled={busy || !canEdit}
                  className="rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 hover:bg-slate-800 disabled:opacity-40"
                >
                  Split at playhead
                </button>
                <button
                  type="button"
                  onClick={() => void onDeleteItem()}
                  disabled={busy || !canEdit}
                  className="rounded-md border border-rose-900/60 bg-rose-950/20 px-3 py-2 text-sm text-rose-200 hover:bg-rose-950/40 disabled:opacity-40"
                >
                  Delete clip
                </button>
              </div>
            </>
          )}
        </fieldset>

        {error ? <p className="text-sm text-rose-300">{error}</p> : null}
      </div>
    </aside>
  );
}

