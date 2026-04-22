import { useCallback, useMemo, useRef } from 'react';
import { formatTimeShort } from '../utils/timeFormat.js';

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

/**
 * @param {{
 *   timeline: {
 *     durationSec: number;
 *     tracks: Array<{
 *       id: string;
 *       type: 'video' | 'audio';
 *       name: string;
 *       items: Array<{
 *         id: string;
 *         mediaId: string;
 *         timelineStartSec: number;
 *         timelineEndSec: number;
 *         sourceInSec: number;
 *         sourceOutSec: number;
 *       }>;
 *     }>;
 *   };
 *   assetsById: Record<string, { id: string; name: string; path: string; durationSec?: number | null }>;
 *   zoomPxPerSec: number;
 *   playheadSec: number;
 *   selectedItemId: string | null;
 *   onPlayhead: (sec: number) => void;
 *   onSelectItem: (id: string) => void;
 *   onAddTrack: (type: 'video' | 'audio') => void;
 *   onRemoveTrack: (trackId: string) => void;
 *   busy: boolean;
 * }} props
 */
export default function TimelinePanel({
  timeline,
  assetsById,
  zoomPxPerSec,
  playheadSec,
  selectedItemId,
  onPlayhead,
  onSelectItem,
  onAddTrack,
  onRemoveTrack,
  busy,
}) {
  const scrollRef = useRef(null);

  const durationSec = Math.max(0, Number(timeline?.durationSec) || 0);
  const pxPerSec = Math.max(10, Number(zoomPxPerSec) || 80);
  const widthPx = Math.max(600, Math.ceil(durationSec * pxPerSec) + 160);

  const timeTicks = useMemo(() => {
    const ticks = [];
    if (!durationSec) return ticks;
    const approxTickPx = 100;
    const rawStep = approxTickPx / pxPerSec;
    const candidates = [0.5, 1, 2, 5, 10, 15, 30, 60];
    const step = candidates.find((c) => c >= rawStep) ?? 60;
    for (let t = 0; t <= durationSec + 0.0001; t += step) {
      ticks.push({ t, label: formatTimeShort(t) });
    }
    return ticks;
  }, [durationSec, pxPerSec]);

  const onClickRuler = useCallback(
    (e) => {
      if (!durationSec) return;
      const el = e.currentTarget;
      const rect = el.getBoundingClientRect();
      const x = e.clientX - rect.left + (scrollRef.current?.scrollLeft || 0);
      const sec = clamp(x / pxPerSec, 0, durationSec);
      onPlayhead(sec);
    },
    [durationSec, onPlayhead, pxPerSec]
  );

  return (
    <section className="flex min-w-0 flex-1 flex-col bg-slate-950">
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-4 py-2">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-400">Timeline</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Duration: <span className="font-mono text-slate-300">{formatTimeShort(durationSec)}</span>
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            onClick={() => onAddTrack('video')}
            disabled={busy}
            className="rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100 hover:bg-slate-800 disabled:opacity-40"
          >
            + Video track
          </button>
          <button
            type="button"
            onClick={() => onAddTrack('audio')}
            disabled={busy}
            className="rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100 hover:bg-slate-800 disabled:opacity-40"
          >
            + Audio track
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex shrink-0 border-b border-slate-800">
          <div className="w-[160px] shrink-0 border-r border-slate-800 bg-slate-950/80 px-3 py-2 text-xs text-slate-500">
            Tracks
          </div>
          <div className="relative flex-1 overflow-hidden bg-slate-950/80">
            <div
              role="button"
              tabIndex={0}
              onClick={onClickRuler}
              className="relative h-10 cursor-pointer select-none"
              style={{ width: `${widthPx}px` }}
            >
              {timeTicks.map((tick) => (
                <div
                  key={tick.t}
                  className="absolute top-0 h-full border-l border-slate-800/80"
                  style={{ left: `${tick.t * pxPerSec}px` }}
                >
                  <div className="pl-1 pt-1 text-[10px] text-slate-500">{tick.label}</div>
                </div>
              ))}
              <div
                className="absolute top-0 h-full w-px bg-amber-400"
                style={{ left: `${playheadSec * pxPerSec}px` }}
              />
            </div>
          </div>
        </div>

        <div ref={scrollRef} className="flex min-h-0 flex-1 overflow-auto">
          <div className="w-[160px] shrink-0 border-r border-slate-800 bg-slate-950/60">
            <ul>
              {timeline.tracks.map((tr) => (
                <li key={tr.id} className="flex h-14 items-center justify-between gap-2 border-b border-slate-900 px-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-200">{tr.name}</p>
                    <p className="text-[11px] text-slate-500">{tr.type.toUpperCase()}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveTrack(tr.id)}
                    disabled={busy}
                    className="rounded border border-slate-700 px-2 py-1 text-[11px] text-rose-200 hover:bg-rose-950/30 disabled:opacity-40"
                    title="Remove track"
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="min-w-0 flex-1 bg-slate-950/40">
            <div className="relative" style={{ width: `${widthPx}px` }}>
              <div
                className="absolute top-0 bottom-0 w-px bg-amber-400/70"
                style={{ left: `${playheadSec * pxPerSec}px` }}
              />
              <div className="absolute inset-0">
                {timeTicks.map((tick) => (
                  <div
                    key={`grid-${tick.t}`}
                    className="absolute top-0 bottom-0 border-l border-slate-900/70"
                    style={{ left: `${tick.t * pxPerSec}px` }}
                  />
                ))}
              </div>

              <div className="relative">
                {timeline.tracks.map((tr) => (
                  <div key={tr.id} className="relative h-14 border-b border-slate-900">
                    {tr.items.map((it) => {
                      const left = it.timelineStartSec * pxPerSec;
                      const w = Math.max(8, (it.timelineEndSec - it.timelineStartSec) * pxPerSec);
                      const asset = assetsById[it.mediaId];
                      const selected = it.id === selectedItemId;
                      return (
                        <button
                          key={it.id}
                          type="button"
                          onClick={() => onSelectItem(it.id)}
                          disabled={busy}
                          className={[
                            'absolute top-2 h-10 overflow-hidden rounded border px-2 text-left text-xs',
                            tr.type === 'video'
                              ? 'bg-slate-900/80 text-slate-100'
                              : 'bg-slate-950/80 text-slate-200',
                            selected ? 'border-indigo-500 ring-1 ring-indigo-500/40' : 'border-slate-700 hover:border-slate-500',
                            busy ? 'opacity-60' : '',
                          ].join(' ')}
                          style={{ left: `${left}px`, width: `${w}px` }}
                          title={asset?.path || ''}
                        >
                          <div className="truncate font-medium">{asset?.name || it.mediaId}</div>
                          <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                            {formatTimeShort(it.sourceInSec)} → {formatTimeShort(it.sourceOutSec)}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

